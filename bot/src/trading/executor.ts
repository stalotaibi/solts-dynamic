import { PublicKey, LAMPORTS_PER_SOL, Connection } from '@solana/web3.js';
import { TradeSignal } from './strategy.js';
import { Position } from './risk.js';
import { TransactionBuilder } from '../solana/transactions.js';
import { Wallet } from '../solana/wallet.js';
import { TradingConfig } from '../core/config.js';
import { TradingError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { tradeHistory } from './history.js';

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const FALLBACK_TOKEN_DECIMALS = 6;

export interface ExecutionResult {
  success: boolean;
  positionId?: string;
  transactionSignature?: string;
  tokenSize?: number;
  error?: string;
}

export class TradeExecutor {
  private transactionBuilder: TransactionBuilder;
  private wallet: Wallet;
  private config: TradingConfig;
  private positionCounter: number = 0;
  private decimalsCache: Map<string, number> = new Map();
  private connection: Connection | null = null;

  constructor(
    transactionBuilder: TransactionBuilder,
    wallet: Wallet,
    config: TradingConfig,
    connection?: Connection
  ) {
    this.transactionBuilder = transactionBuilder;
    this.wallet = wallet;
    this.config = config;
    this.connection = connection ?? null;
  }

  setConnection(connection: Connection): void {
    this.connection = connection;
  }

  private async getTokenDecimals(mintAddress: string): Promise<number> {
    if (this.decimalsCache.has(mintAddress)) {
      return this.decimalsCache.get(mintAddress)!;
    }

    if (!this.connection) {
      return FALLBACK_TOKEN_DECIMALS;
    }

    try {
      const pubkey = new PublicKey(mintAddress);
      const info = await this.connection.getParsedAccountInfo(pubkey);
      const parsed = (info.value?.data as { parsed?: { info?: { decimals?: number } } })?.parsed;
      const decimals = parsed?.info?.decimals;
      if (typeof decimals === 'number') {
        this.decimalsCache.set(mintAddress, decimals);
        return decimals;
      }
    } catch (err) {
      logger.warn('Failed to fetch token decimals, using fallback', {
        mint: mintAddress,
        fallback: FALLBACK_TOKEN_DECIMALS,
        error: (err as Error).message,
      });
    }

    this.decimalsCache.set(mintAddress, FALLBACK_TOKEN_DECIMALS);
    return FALLBACK_TOKEN_DECIMALS;
  }

  async executeBuy(signal: TradeSignal, tokenMint?: PublicKey): Promise<ExecutionResult> {
    try {
      if (signal.action !== 'BUY' || signal.size == null) {
        throw new TradingError('Invalid buy signal', 'INVALID_SIGNAL');
      }

      const balance = await this.wallet.getBalance();
      const solToSpend = signal.size;
      if (balance < solToSpend) {
        throw new TradingError('Insufficient balance', 'INSUFFICIENT_BALANCE');
      }

      const MIN_TRADE_SIZE_SOL = 0.01;
      if (solToSpend < MIN_TRADE_SIZE_SOL) {
        logger.warn('Trade size below minimum, skipping', {
          solToSpend,
          minSol: MIN_TRADE_SIZE_SOL,
          reason: 'Fees would consume most of the position',
        });
        return {
          success: false,
          error: `Trade size ${solToSpend} SOL below minimum ${MIN_TRADE_SIZE_SOL} SOL (fees would eat position)`,
        };
      }

      const paperOnly = this.config.execution.paperOnly ?? true;
      const positionId = this.generatePositionId();
      const slippageBps = Math.round((this.config.execution.slippageTolerance ?? 0.005) * 10000);

      if (paperOnly) {
        const tokenSize = solToSpend / signal.price;
        logger.info('Paper buy (no tx sent)', {
          sizeSol: solToSpend,
          price: signal.price,
          estimatedTokenSize: tokenSize,
        });
        tradeHistory.addTrade({
          symbol: tokenMint?.toBase58().slice(0, 8) ?? 'UNKNOWN',
          address: tokenMint?.toBase58(),
          side: 'BUY',
          size: tokenSize,
          price: signal.price,
          totalValue: solToSpend,
          signature: 'paper-trade',
          reason: signal.reason,
        });
        return {
          success: true,
          positionId,
          transactionSignature: 'paper-trade',
          tokenSize,
        };
      }

      if (!tokenMint) {
        throw new TradingError('Token mint required for live swap', 'INVALID_SIGNAL');
      }

      const mintAddress = tokenMint.toBase58();
      const decimals = await this.getTokenDecimals(mintAddress);
      const solMint = new PublicKey(SOL_MINT);
      const amountInLamports = Math.floor(solToSpend * LAMPORTS_PER_SOL);

      logger.info('Executing buy via Jupiter Ultra', {
        sizeSol: solToSpend,
        token: mintAddress.slice(0, 12),
        amountLamports: amountInLamports,
        tokenDecimals: decimals,
      });

      const result = await this.transactionBuilder.executeSwapUltra(
        solMint,
        tokenMint,
        amountInLamports,
        slippageBps,
        this.wallet.getKeypair()
      );

      if (!result.success) {
        return { success: false, error: result.error };
      }

      const tokenSize = Number(result.expectedOutAmountRaw) / Math.pow(10, decimals);

      tradeHistory.addTrade({
        symbol: mintAddress.slice(0, 8),
        address: mintAddress,
        side: 'BUY',
        size: tokenSize,
        price: signal.price,
        totalValue: solToSpend,
        signature: result.signature,
        reason: signal.reason,
      });

      logger.info('Buy executed via Ultra', {
        signature: result.signature,
        tokenSize,
        tokenDecimals: decimals,
        totalOutput: result.totalOutputAmount,
      });

      return {
        success: true,
        positionId,
        transactionSignature: result.signature,
        tokenSize,
      };
    } catch (error) {
      logger.error('Failed to execute buy order', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async executeSell(position: Position, signal: TradeSignal, sellSize?: number): Promise<ExecutionResult> {
    try {
      if (signal.action !== 'SELL') {
        throw new TradingError('Invalid sell signal', 'INVALID_SIGNAL');
      }

      const sizeToSell = sellSize ?? position.remainingSize;
      const paperOnly = this.config.execution.paperOnly ?? true;

      if (paperOnly) {
        const pnl = (signal.price - position.entryPrice) * sizeToSell;
        const pnlPercent = position.entryPrice > 0 ? (pnl / (position.entryPrice * sizeToSell)) * 100 : 0;
        const totalValue = signal.price * sizeToSell;
        logger.info('Paper sell (no tx sent)', {
          positionId: position.id,
          size: sizeToSell,
          currentPrice: signal.price,
          entryPrice: position.entryPrice,
          pnl,
          partial: sellSize != null,
        });
        tradeHistory.addTrade({
          symbol: position.symbol,
          address: position.address,
          side: 'SELL',
          size: sizeToSell,
          price: signal.price,
          totalValue,
          pnl,
          pnlPercent,
          signature: 'paper-trade',
          reason: signal.reason,
          partial: sellSize != null,
        });
        return {
          success: true,
          positionId: position.id,
          transactionSignature: 'paper-trade',
        };
      }

      const tokenMint = position.address ? new PublicKey(position.address) : null;
      if (!tokenMint) {
        logger.warn('No token address for position; cannot execute live sell');
        return { success: false, positionId: position.id, error: 'No token address for live sell' };
      }

      const mintAddress = tokenMint.toBase58();
      const decimals = await this.getTokenDecimals(mintAddress);
      const solMint = new PublicKey(SOL_MINT);
      const tokenAmountRaw = Math.floor(sizeToSell * Math.pow(10, decimals));
      const slippageBps = Math.round((this.config.execution.slippageTolerance ?? 0.005) * 10000);

      logger.info('Executing sell via Jupiter Ultra', {
        positionId: position.id,
        symbol: position.symbol,
        size: sizeToSell,
        tokenDecimals: decimals,
        tokenAmountRaw,
      });

      const result = await this.transactionBuilder.executeSwapUltra(
        tokenMint,
        solMint,
        tokenAmountRaw,
        slippageBps,
        this.wallet.getKeypair()
      );

      if (!result.success) {
        return { success: false, error: result.error };
      }

      // Compute actual fill price from Jupiter output (SOL received / tokens sold)
      const solReceived = result.totalOutputAmount
        ? Number(result.totalOutputAmount) / LAMPORTS_PER_SOL
        : null;
      const actualFillPrice = solReceived != null && sizeToSell > 0 ? solReceived / sizeToSell : signal.price;

      // Log slippage between expected and actual fill price (observability only — trade already executed)
      const slippage = Math.abs(actualFillPrice - signal.price) / signal.price;
      const slippageTolerance = this.config.execution.slippageTolerance ?? 0.005;
      if (slippage > slippageTolerance) {
        logger.warn('Sell slippage exceeds tolerance', {
          positionId: position.id,
          symbol: position.symbol,
          expectedPrice: signal.price,
          actualFillPrice,
          slippage: (slippage * 100).toFixed(2) + '%',
          tolerance: (slippageTolerance * 100).toFixed(2) + '%',
        });
      }

      // Use actual fill price for PnL to reflect real outcome
      const pnl = (actualFillPrice - position.entryPrice) * sizeToSell;
      const pnlPercent = position.entryPrice > 0 ? (pnl / (position.entryPrice * sizeToSell)) * 100 : 0;
      const totalValue = solReceived ?? signal.price * sizeToSell;

      logger.info('Sell executed via Ultra', {
        positionId: position.id,
        signature: result.signature,
        expectedPrice: signal.price,
        actualFillPrice,
        pnl,
        totalOutput: result.totalOutputAmount,
      });

      tradeHistory.addTrade({
        symbol: position.symbol,
        address: position.address,
        side: 'SELL',
        size: sizeToSell,
        price: actualFillPrice,
        totalValue,
        pnl,
        pnlPercent,
        signature: result.signature,
        reason: signal.reason,
        partial: sellSize != null,
      });

      return {
        success: true,
        positionId: position.id,
        transactionSignature: result.signature,
      };
    } catch (error) {
      logger.error('Failed to execute sell order', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private generatePositionId(): string {
    this.positionCounter++;
    return `pos_${Date.now()}_${this.positionCounter}`;
  }
}
