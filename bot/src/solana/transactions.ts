import {
  Transaction,
  VersionedTransaction,
  SystemProgram,
  PublicKey,
  Keypair,
  LAMPORTS_PER_SOL,
} from '@solana/web3.js';
import { SolanaError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { RPCConnection } from './rpc.js';
import {
  getJupiterOrder,
  executeJupiterOrder,
  type JupiterOrderResponse,
  type JupiterExecuteResponse,
} from './jupiter.js';

export interface TransactionResult {
  signature: string;
  success: boolean;
  error?: string;
}

export interface SwapResult {
  signature: string;
  success: boolean;
  expectedOutAmountRaw: string;
  totalInputAmount?: string;
  totalOutputAmount?: string;
  error?: string;
}

// Legacy type kept for compatibility
export interface SwapTransactionResult {
  transaction: Transaction;
  expectedOutAmountRaw: string;
  quoteResponse: JupiterOrderResponse;
}

export class TransactionBuilder {
  private rpc: RPCConnection;

  constructor(rpc: RPCConnection) {
    this.rpc = rpc;
  }

  async buildTransferTransaction(
    from: PublicKey,
    to: PublicKey,
    amount: number
  ): Promise<Transaction> {
    const transaction = new Transaction();
    const lamports = Math.floor(amount * LAMPORTS_PER_SOL);

    transaction.add(
      SystemProgram.transfer({
        fromPubkey: from,
        toPubkey: to,
        lamports,
      })
    );

    const { blockhash, lastValidBlockHeight } = await this.rpc
      .getConnection()
      .getLatestBlockhash('confirmed');

    transaction.recentBlockhash = blockhash;
    transaction.lastValidBlockHeight = lastValidBlockHeight;

    return transaction;
  }

  /**
   * Execute a swap via Jupiter Ultra API.
   * Flow: getOrder → sign → execute (Jupiter handles landing via Beam).
   */
  async executeSwapUltra(
    inputMint: PublicKey,
    outputMint: PublicKey,
    amountInRaw: number,
    _slippageBps: number,
    signer: Keypair
  ): Promise<SwapResult> {
    const inputStr = inputMint.toBase58();
    const outputStr = outputMint.toBase58();
    const amountStr = String(Math.floor(amountInRaw));
    const takerStr = signer.publicKey.toBase58();

    const order = await getJupiterOrder(inputStr, outputStr, amountStr, takerStr);
    if (!order) {
      throw new SolanaError('Jupiter Ultra order failed - no transaction returned', 'JUPITER_QUOTE_FAILED');
    }

    logger.info('Jupiter Ultra order received', {
      inAmount: order.inAmount,
      outAmount: order.outAmount,
      slippageBps: order.slippageBps,
      requestId: order.requestId,
    });

    const txBuf = Buffer.from(order.transaction, 'base64');
    let signedBase64: string;

    try {
      const versionedTx = VersionedTransaction.deserialize(txBuf);
      versionedTx.sign([signer]);
      signedBase64 = Buffer.from(versionedTx.serialize()).toString('base64');
    } catch {
      const legacyTx = Transaction.from(txBuf);
      legacyTx.sign(signer);
      signedBase64 = Buffer.from(legacyTx.serialize()).toString('base64');
    }

    let executeResult: JupiterExecuteResponse;
    try {
      executeResult = await executeJupiterOrder(signedBase64, order.requestId);
    } catch (err) {
      return {
        signature: '',
        success: false,
        expectedOutAmountRaw: order.outAmount,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    if (executeResult.status !== 'Success') {
      return {
        signature: executeResult.signature ?? '',
        success: false,
        expectedOutAmountRaw: order.outAmount,
        error: `Jupiter execute status: ${executeResult.status} (code ${executeResult.code})`,
      };
    }

    logger.info('Jupiter Ultra swap landed', {
      signature: executeResult.signature,
      slot: executeResult.slot,
      totalInput: executeResult.totalInputAmount,
      totalOutput: executeResult.totalOutputAmount,
    });

    return {
      signature: executeResult.signature,
      success: true,
      expectedOutAmountRaw: order.outAmount,
      totalInputAmount: executeResult.totalInputAmount,
      totalOutputAmount: executeResult.totalOutputAmount,
    };
  }

  /**
   * Legacy buildSwapTransaction - now wraps executeSwapUltra for backward compat.
   * Note: caller should migrate to executeSwapUltra directly.
   */
  async buildSwapTransaction(
    inputMint: PublicKey,
    outputMint: PublicKey,
    amountInRaw: number,
    _slippageBps: number,
    userPublicKey: PublicKey
  ): Promise<SwapTransactionResult> {
    const inputStr = inputMint.toBase58();
    const outputStr = outputMint.toBase58();
    const amountStr = String(Math.floor(amountInRaw));
    const takerStr = userPublicKey.toBase58();

    const order = await getJupiterOrder(inputStr, outputStr, amountStr, takerStr);
    if (!order) {
      throw new SolanaError('Jupiter quote failed', 'JUPITER_QUOTE_FAILED');
    }

    const txBuf = Buffer.from(order.transaction, 'base64');
    let transaction: Transaction;
    try {
      transaction = Transaction.from(txBuf);
    } catch {
      throw new SolanaError('Jupiter returned versioned transaction - use executeSwapUltra instead', 'JUPITER_SWAP_FAILED');
    }

    return {
      transaction,
      expectedOutAmountRaw: order.outAmount,
      quoteResponse: order,
    };
  }

  async signAndSend(
    transaction: Transaction,
    signers: Keypair[],
    skipPreflight: boolean = false
  ): Promise<TransactionResult> {
    try {
      transaction.sign(...signers);
      const connection = this.rpc.getConnection();
      const signature = await connection.sendRawTransaction(transaction.serialize(), {
        skipPreflight,
        maxRetries: 3,
      });

      logger.info('Transaction sent', { signature });

      const confirmed = await this.rpc.confirmTransaction(signature);
      if (!confirmed) {
        return {
          signature,
          success: false,
          error: 'Transaction confirmation failed',
        };
      }

      return {
        signature,
        success: true,
      };
    } catch (error) {
      logger.error('Failed to send transaction', error as Error);
      return {
        signature: '',
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async estimateTransactionFee(transaction: Transaction): Promise<number> {
    try {
      const message = transaction.compileMessage();
      const result = await this.rpc.getConnection().getFeeForMessage(message);
      const fee = result?.value ?? 5000;
      return fee / LAMPORTS_PER_SOL;
    } catch (error) {
      logger.warn('Failed to estimate transaction fee', { error });
      return 0.000005;
    }
  }
}
