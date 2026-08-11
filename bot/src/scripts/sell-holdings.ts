/**
 * Sell all token holdings back to SOL via Jupiter.
 * Uses the wallet's private key from SOLANA_WALLET_PRIVATE_KEY env.
 * 
 * Usage: SOLANA_WALLET_PRIVATE_KEY=... npx tsx src/scripts/sell-holdings.ts
 * 
 * Add --dry-run to simulate without sending transactions.
 */
import { config } from 'dotenv';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { Keypair, PublicKey, Connection, LAMPORTS_PER_SOL } from '@solana/web3.js';
import { getJupiterQuote, getJupiterSwapTransaction } from '../solana/jupiter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
config({ path: join(__dirname, '../../../../.env') });

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const RPC_URL = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const DRY_RUN = process.argv.includes('--dry-run');

interface TokenAccount {
  mint: string;
  symbol: string;
  balance: number;
  decimals: number;
  valueUsd: number;
}

async function getTokenAccounts(connection: Connection, owner: PublicKey): Promise<TokenAccount[]> {
  const response = await connection.getParsedTokenAccountsByOwner(owner, {
    programId: new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'),
  });

  const accounts: TokenAccount[] = [];
  for (const { account } of response.value) {
    const parsed = account.data.parsed?.info;
    if (!parsed) continue;
    const balance = parsed.tokenAmount?.uiAmount ?? 0;
    const decimals = parsed.tokenAmount?.decimals ?? 0;
    const mint = parsed.mint ?? '';
    if (balance > 0 && mint !== SOL_MINT) {
      accounts.push({ mint, symbol: mint.slice(0, 6), balance, decimals, valueUsd: 0 });
    }
  }
  return accounts;
}

async function sellToken(
  connection: Connection,
  keypair: Keypair,
  mint: string,
  amountRaw: string,
  slippageBps: number
): Promise<{ success: boolean; solReceived: number; error?: string }> {
  try {
    const quote = await getJupiterQuote(mint, SOL_MINT, amountRaw, slippageBps);
    if (!quote) {
      return { success: false, solReceived: 0, error: 'No quote from Jupiter' };
    }

    const expectedSol = Number(quote.outAmount) / LAMPORTS_PER_SOL;
    console.log(`  Quote: ${amountRaw} raw -> ${expectedSol.toFixed(6)} SOL (impact: ${quote.priceImpactPct}%)`);

    if (DRY_RUN) {
      console.log(`  [DRY RUN] Would sell for ~${expectedSol.toFixed(6)} SOL`);
      return { success: true, solReceived: expectedSol };
    }

    const swapResult = await getJupiterSwapTransaction(keypair.publicKey.toBase58(), quote);
    if (!swapResult?.swapTransaction) {
      return { success: false, solReceived: 0, error: 'Failed to build swap transaction' };
    }

    const { Transaction } = await import('@solana/web3.js');
    const tx = Transaction.from(Buffer.from(swapResult.swapTransaction, 'base64'));
    tx.sign(keypair);

    const signature = await connection.sendRawTransaction(tx.serialize(), {
      skipPreflight: false,
      maxRetries: 3,
    });

    console.log(`  Sent: ${signature}`);

    const confirmation = await connection.confirmTransaction(
      { signature, blockhash: tx.recentBlockhash!, lastValidBlockHeight: swapResult.lastValidBlockHeight },
      'confirmed'
    );

    if (confirmation.value.err) {
      return { success: false, solReceived: 0, error: `TX failed: ${JSON.stringify(confirmation.value.err)}` };
    }

    console.log(`  Confirmed!`);
    return { success: true, solReceived: expectedSol };
  } catch (err) {
    return { success: false, solReceived: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

async function main() {
  const privateKey = process.env.SOLANA_WALLET_PRIVATE_KEY;
  if (!privateKey) {
    console.error('Set SOLANA_WALLET_PRIVATE_KEY in .env');
    process.exit(1);
  }

  const keyArray = privateKey.split(',').map(Number);
  const keypair = Keypair.fromSecretKey(Uint8Array.from(keyArray));
  const connection = new Connection(RPC_URL, 'confirmed');

  console.log(`Wallet: ${keypair.publicKey.toBase58()}`);
  console.log(`RPC: ${RPC_URL}`);
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (no transactions)' : 'LIVE (will send transactions)'}`);
  console.log('');

  const solBalance = await connection.getBalance(keypair.publicKey);
  console.log(`SOL balance: ${(solBalance / LAMPORTS_PER_SOL).toFixed(6)} SOL`);
  console.log('');

  const tokenAccounts = await getTokenAccounts(connection, keypair.publicKey);
  console.log(`Found ${tokenAccounts.length} token accounts with balance`);
  console.log('');

  let totalSolReceived = 0;
  let successCount = 0;
  let failCount = 0;

  for (const token of tokenAccounts) {
    const rawAmount = Math.floor(token.balance * Math.pow(10, token.decimals));
    if (rawAmount <= 0) continue;

    console.log(`Selling ${token.symbol}... (${token.balance} tokens, ${token.decimals} decimals, raw: ${rawAmount})`);

    const result = await sellToken(connection, keypair, token.mint, String(rawAmount), 200);

    if (result.success) {
      totalSolReceived += result.solReceived;
      successCount++;
      console.log(`  OK: +${result.solReceived.toFixed(6)} SOL`);
    } else {
      failCount++;
      console.log(`  FAILED: ${result.error}`);
    }

    // Delay between sells to avoid rate limits
    await new Promise(r => setTimeout(r, 2000));
    console.log('');
  }

  console.log('=== Summary ===');
  console.log(`Sold: ${successCount} tokens`);
  console.log(`Failed: ${failCount} tokens`);
  console.log(`SOL received: ~${totalSolReceived.toFixed(6)} SOL`);

  const newBalance = await connection.getBalance(keypair.publicKey);
  console.log(`New SOL balance: ${(newBalance / LAMPORTS_PER_SOL).toFixed(6)} SOL`);
}

main().catch(console.error);
