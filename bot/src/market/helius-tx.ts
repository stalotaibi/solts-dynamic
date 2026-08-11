/**
 * Helius Parse Transaction History client for on-chain Jupiter swap backfill.
 * Fetches enhanced transactions for a wallet address and extracts swap records
 * to merge with TradeHistory (deduplicate by signature).
 */

import { logger } from '../utils/logger.js';
import type { TradeRecord } from '../trading/history.js';

const SOL_MINT = 'So11111111111111111111111111111111111111112';

function getHeliusApiKey(): string {
  const key = process.env.HELIUS_API_KEY?.trim();
  if (key) return key;
  const rpc = process.env.SOLANA_RPC_URL?.trim();
  const match = rpc?.match(/api-key=([^&]+)/);
  if (match) return match[1]!;
  throw new Error('HELIUS_API_KEY or SOLANA_RPC_URL with api-key required');
}

function getParseTxBaseUrl(): string {
  return process.env.HELIUS_PARSE_TX_URL?.trim()
    || 'https://api-mainnet.helius-rpc.com';
}

interface TokenBalanceChange {
  userAccount?: string;
  mint?: string;
  rawTokenAmount?: { tokenAmount: string; decimals?: number };
}

interface SwapEvent {
  nativeInput?: { account: string; amount: string };
  nativeOutput?: { account: string; amount: string };
  tokenInputs?: TokenBalanceChange[];
  tokenOutputs?: TokenBalanceChange[];
}

interface EnhancedTransaction {
  signature: string;
  timestamp?: number;
  type?: string;
  source?: string;
  tokenTransfers?: Array<{
    fromUserAccount: string;
    toUserAccount: string;
    mint: string;
    tokenAmount: number;
  }>;
  accountData?: Array<{
    account: string;
    nativeBalanceChange?: number;
    tokenBalanceChanges?: TokenBalanceChange[];
  }>;
  events?: { swap?: SwapEvent };
}

export interface ParsedSwapRecord {
  signature: string;
  timestamp: number;
  symbol: string;
  address: string;
  side: 'BUY' | 'SELL';
  size: number;
  price: number;
  totalValue: number;
  pnl?: number;
  pnlPercent?: number;
}

/**
 * Fetch Jupiter swap transactions for an address and parse into swap records.
 */
export async function fetchSwapTransactions(
  address: string,
  options?: { limit?: number; before?: string }
): Promise<EnhancedTransaction[]> {
  const apiKey = getHeliusApiKey();
  const base = getParseTxBaseUrl();
  const params = new URLSearchParams({
    'api-key': apiKey,
    type: 'SWAP',
    source: 'JUPITER',
    limit: String(options?.limit ?? 100),
  });
  if (options?.before) params.set('before-signature', options.before);

  const url = `${base}/v0/addresses/${encodeURIComponent(address)}/transactions?${params}`;
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`Helius Parse TX ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as EnhancedTransaction[];
  return Array.isArray(data) ? data : [];
}

/**
 * Parse an enhanced transaction into a swap record for our wallet.
 * BUY = we received token (spent SOL). SELL = we spent token (received SOL).
 * Exported for webhook handler to parse Helius enhanced webhook payloads.
 */
export function parseSwapTxForWallet(tx: EnhancedTransaction, walletAddress: string): ParsedSwapRecord | null {
  const swap = tx.events?.swap;
  const sig = tx.signature;
  const ts = tx.timestamp ? tx.timestamp * 1000 : Date.now();

  if (!swap) {
    // Fallback to tokenTransfers
    const transfers = tx.tokenTransfers ?? [];
    if (transfers.length < 2) return null;

    const walletLower = walletAddress.toLowerCase();
    let solOut = 0;
    let tokenIn = 0;
    let tokenOut = 0;
    let solIn = 0;
    let tokenMint = '';

    for (const t of transfers) {
      const from = t.fromUserAccount?.toLowerCase();
      const to = t.toUserAccount?.toLowerCase();
      const amt = t.tokenAmount ?? 0;
      const isWalletFrom = from === walletLower;
      const isWalletTo = to === walletLower;

      if (t.mint === SOL_MINT) {
        if (isWalletFrom) solOut = amt;
        else if (isWalletTo) solIn = amt;
      } else {
        tokenMint = t.mint ?? '';
        if (isWalletTo) tokenIn = amt;
        else if (isWalletFrom) tokenOut = amt;
      }
    }

    // Helius tokenTransfers amounts are already human-readable (SOL, not lamports)
    if (tokenIn > 0 && solOut > 0) {
      const size = tokenIn;
      const totalValue = solOut;
      const price = size > 0 ? totalValue / size : 0;
      return {
        signature: sig,
        timestamp: ts,
        symbol: tokenMint.slice(0, 8),
        address: tokenMint,
        side: 'BUY',
        size,
        price,
        totalValue,
      };
    }
    if (tokenOut > 0 && solIn > 0) {
      const size = tokenOut;
      const totalValue = solIn;
      const price = size > 0 ? totalValue / size : 0;
      return {
        signature: sig,
        timestamp: ts,
        symbol: tokenMint.slice(0, 8),
        address: tokenMint,
        side: 'SELL',
        size,
        price,
        totalValue,
      };
    }
    return null;
  }

  const tokenInputs = swap.tokenInputs ?? [];
  const tokenOutputs = swap.tokenOutputs ?? [];
  const nativeInput = swap.nativeInput;
  const nativeOutput = swap.nativeOutput;

  const walletLower = walletAddress.toLowerCase();
  const lamportsPerSol = 1e9;

  let solIn = 0;
  let solOut = 0;
  let tokenIn = 0;
  let tokenOut = 0;
  let tokenMint = '';

  if (nativeInput?.account?.toLowerCase() === walletLower) {
    solOut = parseInt(nativeInput.amount ?? '0', 10) || 0;
  }
  if (nativeOutput?.account?.toLowerCase() === walletLower) {
    solIn = parseInt(nativeOutput.amount ?? '0', 10) || 0;
  }

  for (const t of tokenInputs) {
    if (t.userAccount?.toLowerCase() === walletLower) {
      const amt = parseFloat(t.rawTokenAmount?.tokenAmount ?? '0') || 0;
      const dec = t.rawTokenAmount?.decimals ?? 6;
      tokenOut += amt / Math.pow(10, dec);
      if (t.mint) tokenMint = t.mint;
    }
  }
  for (const t of tokenOutputs) {
    if (t.userAccount?.toLowerCase() === walletLower) {
      const amt = parseFloat(t.rawTokenAmount?.tokenAmount ?? '0') || 0;
      const dec = t.rawTokenAmount?.decimals ?? 6;
      tokenIn += amt / Math.pow(10, dec);
      if (t.mint) tokenMint = t.mint;
    }
  }

  if (tokenIn > 0 && solOut > 0) {
    const size = tokenIn;
    const totalValue = solOut / lamportsPerSol;
    const price = totalValue / size;
    return {
      signature: sig,
      timestamp: ts,
      symbol: tokenMint.slice(0, 8),
      address: tokenMint,
      side: 'BUY',
      size,
      price,
      totalValue,
    };
  }
  if (tokenOut > 0 && solIn > 0) {
    const size = tokenOut;
    const totalValue = solIn / lamportsPerSol;
    const price = totalValue / size;
    return {
      signature: sig,
      timestamp: ts,
      symbol: tokenMint.slice(0, 8),
      address: tokenMint,
      side: 'SELL',
      size,
      price,
      totalValue,
    };
  }
  return null;
}

/**
 * Backfill trade history from on-chain Jupiter swaps.
 * Fetches transactions, parses them, and returns records not already in history
 * (deduplicate by signature). Caller can add them via tradeHistory.addTrade.
 */
export async function backfillTradesFromChain(
  walletAddress: string,
  existingSignatures: Set<string>
): Promise<ParsedSwapRecord[]> {
  const txs = await fetchSwapTransactions(walletAddress, { limit: 100 });
  const newRecords: ParsedSwapRecord[] = [];

  for (const tx of txs) {
    if (existingSignatures.has(tx.signature)) continue;
    const record = parseSwapTxForWallet(tx, walletAddress);
    if (record) {
      newRecords.push(record);
      existingSignatures.add(tx.signature);
    }
  }

  logger.info('Helius backfill', {
    fetched: txs.length,
    newSwaps: newRecords.length,
  });
  return newRecords;
}

/**
 * Convert a ParsedSwapRecord to TradeRecord format for TradeHistory.
 * Note: addTrade expects Omit<TradeRecord, 'id'|'timestamp'> and generates id/timestamp.
 * For backfill we want to preserve signature and chain timestamp.
 */
export function toTradeRecordInput(record: ParsedSwapRecord): Omit<TradeRecord, 'id' | 'timestamp'> {
  return {
    symbol: record.symbol,
    address: record.address,
    side: record.side,
    size: record.size,
    price: record.price,
    totalValue: record.totalValue,
    pnl: record.pnl,
    pnlPercent: record.pnlPercent,
    signature: record.signature,
    reason: 'on-chain backfill',
  };
}
