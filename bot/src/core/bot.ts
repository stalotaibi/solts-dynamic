import { readFileSync } from 'fs';
import { join } from 'path';
import { Keypair, PublicKey } from '@solana/web3.js';
import { loadConfig, BotConfig } from './config.js';
import { RPCConnection } from '../solana/rpc.js';
import { Wallet } from '../solana/wallet.js';
import { TransactionBuilder } from '../solana/transactions.js';
import { CompositeIndicator } from '../indicators/composite.js';
import { RSI } from '../indicators/rsi.js';
import { RiskManager, ExitResult } from '../trading/risk.js';
import { TradingStrategy, TradeSignal } from '../trading/strategy.js';
import { TradeExecutor } from '../trading/executor.js';
import { PriceFeed } from '../market/price.js';
import { getCandidates, filterByJupiterTradability, type Candidate } from '../market/scanner.js';
import { rankCandidates } from '../market/scoring.js';
import { SeriesStore } from '../market/series-store.js';
import { backfillSymbols } from '../market/backfill.js';
import { logger } from '../utils/logger.js';
import { BotError } from '../utils/errors.js';
import { validatePrivateKey } from '../utils/validation.js';
import { broadcastWs } from '../api/server.js';

export class SolanaBot {
  private config: BotConfig;
  private rpc!: RPCConnection;
  private wallet!: Wallet;
  private transactionBuilder!: TransactionBuilder;
  private indicator!: CompositeIndicator;
  private riskManager!: RiskManager;
  private strategy!: TradingStrategy;
  private executor!: TradeExecutor;
  private priceFeed!: PriceFeed;
  private seriesStore!: SeriesStore;
  private lastKnownPrice: number = 0;
  private lastKnownBalance: number = 0;
  private lastKnownPriceBySymbol: Map<string, number> = new Map();
  private lastLoadedWatchlist: string[] = [];
  private watchlistIntervalId: NodeJS.Timeout | null = null;
  private backfilledSymbols: Set<string> = new Set();
  private failedTokens: Map<string, number> = new Map(); // address -> expiry timestamp (4h)
  private _isRunning: boolean = false;
  private scanning: boolean = false;
  private monitoring: boolean = false;
  private scanIntervalId: NodeJS.Timeout | null = null;
  private monitorIntervalId: NodeJS.Timeout | null = null;
  private priceUnsubscribes: Map<string, () => void> = new Map();
  private lastScanResult: {
    timestamp: number;
    candidateCount: number;
    analyzedCount: number;
    bestSignal?: { symbol: string; strength: number; confidence: number; action: string };
    reasons: string[];
  } | null = null;

  constructor(configPath?: string) {
    this.config = loadConfig(configPath);
    this.initializeComponents();
  }

  private initializeComponents(): void {
    this.rpc = new RPCConnection(this.config.solana);
    this.indicator = new CompositeIndicator(this.config.indicators);
    this.riskManager = new RiskManager(this.config.trading);
    this.strategy = new TradingStrategy(this.indicator, this.riskManager, this.config.trading);
    this.transactionBuilder = new TransactionBuilder(this.rpc);

    const privateKey = process.env.SOLANA_WALLET_PRIVATE_KEY;
    if (!privateKey) {
      throw new BotError('SOLANA_WALLET_PRIVATE_KEY environment variable is required', 'MISSING_WALLET');
    }

    validatePrivateKey(privateKey);

    const keyArray = privateKey.split(',').map(Number);
    const keypair = Keypair.fromSecretKey(Uint8Array.from(keyArray));
    this.wallet = new Wallet(keypair, this.rpc);
    this.executor = new TradeExecutor(this.transactionBuilder, this.wallet, this.config.trading);
    // Provide RPC connection so executor can fetch real token decimals from on-chain mint data
    this.executor.setConnection(this.rpc.getConnection());
    this.priceFeed = new PriceFeed(this.config.market);
    this.seriesStore = new SeriesStore(200);

    logger.setLevel(
      this.config.logLevel === 'DEBUG'
        ? 0
        : this.config.logLevel === 'INFO'
        ? 1
        : this.config.logLevel === 'WARN'
        ? 2
        : 3
    );
  }

  async initialize(): Promise<void> {
    logger.info('Initializing Solana bot...');

    const healthCheck = await this.rpc.healthCheck();
    if (!healthCheck) {
      throw new BotError('RPC connection health check failed', 'RPC_ERROR');
    }

    const balance = await this.wallet.getBalance();
    const maskedRpc = this.config.solana.rpcUrl.replace(/api-key=[^&]+/, 'api-key=***');
    logger.info('Bot initialized', {
      publicKey: this.wallet.getPublicKey().toString(),
      balance,
      rpcUrl: maskedRpc,
    });
  }

  async start(updateIntervalMs: number = 60000): Promise<void> {
    if (this._isRunning) {
      logger.warn('Bot is already running');
      return;
    }

    this._isRunning = true;
    const scanMs = this.config.timing?.scanIntervalMs ?? updateIntervalMs;
    const monitorMs = this.config.timing?.monitorIntervalMs ?? 15000;
    logger.info('Starting bot', { scanInterval: scanMs, monitorInterval: monitorMs });

    const market = this.config.market;
    if (market.watchlistUrl || market.watchlistPath) {
      await this.loadWatchlist();
      const mins = market.watchlistRefreshMinutes ?? 15;
      this.watchlistIntervalId = setInterval(() => {
        this.loadWatchlist().catch((err) => logger.error('Watchlist reload failed', err as Error));
      }, mins * 60 * 1000);
    }

    // Initial scan
    await this.scanTick();

    // Scan loop: discover candidates, backfill, rank entries
    this.scanIntervalId = setInterval(() => {
      this.scanTick().catch((error) => {
        logger.error('Error in scan tick', error as Error);
      });
    }, scanMs);

    // Monitor loop: check open positions at faster rate
    this.monitorIntervalId = setInterval(() => {
      this.monitorTick().catch((error) => {
        logger.error('Error in monitor tick', error as Error);
      });
    }, monitorMs);

    // Clear any stale dailyPnL carried over from a previous session (e.g. from days ago)
    this.riskManager.resetDailyPnL();
    logger.info('Daily PnL reset on bot start');

    // Schedule automatic daily PnL reset at UTC midnight so the daily loss circuit-breaker
    // resets every calendar day without needing a bot restart.
    const scheduleMidnightReset = () => {
      const now = new Date();
      const nextMidnight = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
      const msUntilMidnight = nextMidnight.getTime() - Date.now();
      setTimeout(() => {
        this.riskManager.resetDailyPnL();
        logger.info('Daily PnL reset at UTC midnight');
        scheduleMidnightReset();
      }, msUntilMidnight);
    };
    scheduleMidnightReset();
  }

  stop(): void {
    if (!this._isRunning) return;
    this._isRunning = false;
    if (this.scanIntervalId) { clearInterval(this.scanIntervalId); this.scanIntervalId = null; }
    if (this.monitorIntervalId) { clearInterval(this.monitorIntervalId); this.monitorIntervalId = null; }
    if (this.watchlistIntervalId) { clearInterval(this.watchlistIntervalId); this.watchlistIntervalId = null; }
    for (const unsub of this.priceUnsubscribes.values()) unsub();
    this.priceUnsubscribes.clear();
    logger.info('Bot stopped');
  }

  private async loadWatchlist(): Promise<void> {
    const market = this.config.market;
    if (market.watchlistUrl) {
      try {
        const res = await fetch(market.watchlistUrl, { headers: { accept: 'application/json' } });
        if (!res.ok) return;
        const data = (await res.json()) as unknown;
        this.lastLoadedWatchlist = Array.isArray(data) ? (data as string[]).filter((s) => typeof s === 'string') : [];
      } catch (e) {
        logger.warn('Failed to fetch watchlist URL', { error: (e as Error).message });
      }
      return;
    }
    if (market.watchlistPath) {
      try {
        const path = join(process.cwd(), market.watchlistPath);
        const raw = readFileSync(path, 'utf-8');
        const data = JSON.parse(raw) as unknown;
        this.lastLoadedWatchlist = Array.isArray(data) ? (data as string[]).filter((s) => typeof s === 'string') : [];
      } catch (e) {
        logger.warn('Failed to read watchlist path', { error: (e as Error).message });
      }
    }
  }

  // -------- Scan tick: discover + analyze + enter --------

  private async scanTick(): Promise<void> {
    if (this.scanning) return;
    this.scanning = true;
    const scanReasons: string[] = [];
    const timestamp = Date.now();
    let candidateCount = 0;
    let analyzedCount = 0;
    let bestSignal: { symbol: string; strength: number; confidence: number; action: string } | undefined;

    try {
      const balance = await this.wallet.getBalance(false);
      this.lastKnownBalance = balance;
      this.riskManager.updateDrawdown(balance);

      const watchlistOverride =
        this.config.market.watchlistUrl || this.config.market.watchlistPath
          ? this.lastLoadedWatchlist
          : undefined;
      const scanTimestamp = Date.now();
      // Purge expired failed token entries
      for (const [addr, exp] of this.failedTokens.entries()) {
        if (scanTimestamp > exp) this.failedTokens.delete(addr);
      }

      const rawCandidates = (await getCandidates(this.config.market, watchlistOverride))
        .filter((c) => !this.failedTokens.has(c.address));
      candidateCount = rawCandidates.length;

      if (rawCandidates.length === 0) {
        const source = this.config.market.scanSource ?? 'watchlist';
        logger.info('Scan: no candidates found', { source });
        scanReasons.push(`No candidates from ${source}`);
        this.lastScanResult = { timestamp, candidateCount, analyzedCount, bestSignal, reasons: scanReasons };
        return;
      }

      // Pre-score candidates before expensive indicator analysis
      const threshold = this.config.market.candidateScoreThreshold ?? 0.4;
      const scored = rankCandidates(rawCandidates, threshold);
      const candidates = scored.length > 0 ? scored.map((s) => s.candidate) : rawCandidates.slice(0, 5);

      logger.info('Scan tick', {
        rawCandidates: rawCandidates.length,
        scoredAboveThreshold: scored.length,
        analyzing: candidates.length,
      });

      // Backfill new candidates
      const minDataPoints = this.indicator.getMinDataPoints();
      const needBackfill = candidates.filter(
        (c) => !this.backfilledSymbols.has(c.symbol) && !this.seriesStore.hasEnoughData(c.symbol, minDataPoints)
      );
      if (needBackfill.length > 0) {
        const backfillData = await backfillSymbols(
          needBackfill.map((c) => ({ symbol: c.symbol, address: c.address })),
          { limit: 100, delayBetweenSymbolsMs: 300 }
        );
        for (const [symbol, points] of backfillData) {
          this.seriesStore.mergeBackfill(symbol, points);
          this.backfilledSymbols.add(symbol);
          logger.debug(`Backfilled ${points.length} points for ${symbol}`);
        }
      }

      // Fetch live prices
      for (const candidate of candidates) {
        try {
          const price = await this.priceFeed.getMarketPrice(candidate.address || candidate.symbol);
          if (price > 0) {
            this.seriesStore.add(candidate.symbol, { price, timestamp, volume: 0 });
            this.lastKnownPriceBySymbol.set(candidate.symbol, price);
            this.lastKnownPrice = price;
          }
        } catch {
          // skip
        }
      }

      // Analyze and rank BUY signals
      const buySignals: { candidate: Candidate; signal: TradeSignal }[] = [];
      const candidatesWithoutData: string[] = [];
      const signalsBelowThreshold: { symbol: string; strength: number; confidence: number }[] = [];

      for (const candidate of candidates) {
        if (!this.seriesStore.hasEnoughData(candidate.symbol, minDataPoints)) {
          candidatesWithoutData.push(candidate.symbol);
          continue;
        }
        analyzedCount++;
        const data = this.seriesStore.get(candidate.symbol);
        // Create a fresh CompositeIndicator for each candidate to prevent state bleed between tokens.
        const candidateIndicator = new CompositeIndicator(this.config.indicators);
        candidateIndicator.setData(data);

        const individualResults = candidateIndicator.getIndividualResults();
        const indicatorSummary: Record<string, { signal: string; strength: number }> = {};
        for (const [name, result] of individualResults.entries()) {
          if (result) {
            indicatorSummary[name] = {
              signal: result.signal === 1 ? 'BUY' : result.signal === -1 ? 'SELL' : 'HOLD',
              strength: Math.round(result.strength * 1000) / 1000,
            };
          }
        }
        logger.info('Indicator breakdown', { symbol: candidate.symbol, indicators: JSON.stringify(indicatorSummary), dataPoints: data.length });

        const signal = this.strategy.analyzeWith(candidateIndicator);
        
        if (signal?.action === 'BUY') {
          const minStrength = this.config.trading.entry.minSignalStrength ?? 0;
          const minConfidence = this.config.trading.entry.minConfidence ?? 0;
          
          if (signal.strength < minStrength) {
            signalsBelowThreshold.push({ symbol: candidate.symbol, strength: signal.strength, confidence: signal.confidence });
            continue;
          }
          if (signal.confidence < minConfidence) {
            signalsBelowThreshold.push({ symbol: candidate.symbol, strength: signal.strength, confidence: signal.confidence });
            continue;
          }
          buySignals.push({ candidate, signal });
        }
      }

      if (candidatesWithoutData.length > 0) {
        logger.info('Scan: candidates lack sufficient data', { symbols: candidatesWithoutData, minPoints: minDataPoints });
        scanReasons.push(`${candidatesWithoutData.length} candidates lack ${minDataPoints} data points`);
      }

      if (buySignals.length > 0) {
        buySignals.sort((a, b) => (b.signal.strength * b.signal.confidence) - (a.signal.strength * a.signal.confidence));
        const best = buySignals[0]!;
        bestSignal = {
          symbol: best.candidate.symbol,
          strength: best.signal.strength,
          confidence: best.signal.confidence,
          action: 'BUY',
        };

        logger.info('Best entry opportunity', {
          symbol: best.candidate.symbol,
          strength: best.signal.strength,
          confidence: best.signal.confidence,
          price: best.signal.price,
          atr: best.signal.atr,
        });

        const positions = this.riskManager.getPositions();
        if (!this.strategy.shouldEnterPosition(best.signal, balance, positions.length)) {
          const entryCheckReason = this.getEntryBlockReason(best.signal, balance, positions.length);
          logger.info('Entry blocked by risk check', { symbol: best.candidate.symbol, reason: entryCheckReason });
          scanReasons.push(entryCheckReason);
        } else {
          await this.handleSignal(best.signal, balance, best.candidate);
          scanReasons.push(`Executed BUY on ${best.candidate.symbol}`);
        }
      } else {
        if (signalsBelowThreshold.length > 0) {
          const bestWeak = signalsBelowThreshold.sort((a, b) => b.strength - a.strength)[0];
          logger.info('Scan: best signal below threshold', {
            symbol: bestWeak?.symbol,
            strength: bestWeak?.strength,
            minStrength: this.config.trading.entry.minSignalStrength,
          });
          scanReasons.push(`Best signal (${bestWeak?.symbol}) strength ${bestWeak?.strength?.toFixed(2)} below threshold`);
        } else if (analyzedCount === 0) {
          scanReasons.push('No candidates had enough data for analysis');
        } else {
          scanReasons.push('No BUY signals generated');
        }
      }

      this.lastScanResult = { timestamp, candidateCount, analyzedCount, bestSignal, reasons: scanReasons };
    } catch (error) {
      logger.error('Error in scan tick', error as Error);
      scanReasons.push(`Error: ${(error as Error).message}`);
      this.lastScanResult = { timestamp, candidateCount, analyzedCount, bestSignal, reasons: scanReasons };
    } finally {
      this.scanning = false;
    }
  }

  private getEntryBlockReason(_signal: TradeSignal, balance: number, positionCount: number): string {
    const maxPositions = this.config.trading.riskManagement.maxConcurrentPositions ?? 3;
    if (positionCount >= maxPositions) {
      return `Max positions reached (${positionCount}/${maxPositions})`;
    }
    
    const maxDailyLoss = this.config.trading.riskManagement.maxDailyLoss ?? 0;
    const dailyPnl = this.riskManager.getDailyPnL();
    if (maxDailyLoss > 0 && dailyPnl <= -maxDailyLoss * balance) {
      return `Daily loss limit reached (${dailyPnl.toFixed(4)} SOL, limit ${(maxDailyLoss * balance).toFixed(4)})`;
    }

    if (balance < 0.01) {
      return `Insufficient balance (${balance.toFixed(4)} SOL, minimum 0.01)`;
    }

    const cooldownMs = (this.config.trading.entry.cooldownMinutes ?? 5) * 60 * 1000;
    const timeSinceLastTrade = Date.now() - this.riskManager.getLastTradeTime();
    if (timeSinceLastTrade < cooldownMs) {
      const remaining = Math.ceil((cooldownMs - timeSinceLastTrade) / 1000);
      return `Cooldown active (${remaining}s remaining)`;
    }

    return 'Entry check failed (unknown reason)';
  }

  // -------- Monitor tick: check positions at faster rate --------

  private async monitorTick(): Promise<void> {
    if (this.monitoring) return;
    this.monitoring = true;
    try {
      await this.checkExistingPositions();
    } catch (error) {
      logger.error('Error in monitor tick', error as Error);
    } finally {
      this.monitoring = false;
    }
  }

  private async handleSignal(signal: TradeSignal, balance: number, candidate?: Candidate): Promise<void> {
    const positions = this.riskManager.getPositions();

    if (signal.action === 'BUY') {
      if (this.strategy.shouldEnterPosition(signal, balance, positions.length)) {
        const positionSize = this.strategy.calculatePositionSize(signal, balance, signal.price);
        signal.size = positionSize;

        let tokenMint: PublicKey | undefined;
        if (candidate?.address && candidate.address.length >= 32) {
          try {
            tokenMint = new PublicKey(candidate.address);
          } catch {
            // ignore
          }
        }

        // Quick Jupiter tradability check before attempting swap
        if (candidate?.address) {
          const [tradeable] = await filterByJupiterTradability([candidate]);
          if (!tradeable) {
            const FOUR_HOURS = 4 * 60 * 60 * 1000;
            this.failedTokens.set(candidate.address, Date.now() + FOUR_HOURS);
            logger.warn('Skipping buy — token not tradeable on Jupiter', {
              symbol: candidate.symbol,
              address: candidate.address,
            });
            return;
          }
        }

        const result = await this.executor.executeBuy(signal, tokenMint);
        if (!result.success && candidate?.address && result.error?.includes('Jupiter')) {
          // Blacklist token that can't be traded for 4 hours
          const FOUR_HOURS = 4 * 60 * 60 * 1000;
          this.failedTokens.set(candidate.address, Date.now() + FOUR_HOURS);
          logger.warn('Token blacklisted (not tradeable on Jupiter)', {
            symbol: candidate.symbol,
            address: candidate.address,
            error: result.error,
          });
        }
        if (result.success && result.positionId) {
          const symbol = candidate?.symbol ?? this.config.market.defaultPair;
          const address = candidate?.address;
          const sizeInTokenUnits = result.tokenSize ?? positionSize;
          const position = {
            id: result.positionId,
            symbol,
            address,
            entryPrice: signal.price,
            size: sizeInTokenUnits,
            entryTime: Date.now(),
            stopLoss: signal.stopLoss,
            takeProfit: signal.takeProfit,
            trailingStop: this.config.trading.exit.trailingStop
              ? this.config.trading.exit.trailingStopDistance
              : undefined,
            currentPrice: signal.price,
            currentATR: signal.atr,
          };

          this.riskManager.addPosition(position);
          const key = address ?? symbol;
          const unsub = this.priceFeed.subscribeToPrice(key, (price) => {
            this.lastKnownPriceBySymbol.set(symbol, price);
            this.lastKnownPrice = price;
            broadcastWs('price_update', { token_address: address ?? '', token_symbol: symbol, price, price_change: 0, volume: 0 });
            setImmediate(() => this.checkExistingPositions());
          });
          this.priceUnsubscribes.set(position.id, unsub);
          broadcastWs('position_update', { positions: this.riskManager.getPositions() });
          logger.info('Position opened', { positionId: result.positionId, symbol, atr: signal.atr });
        }
      }
    } else if (signal.action === 'SELL') {
      const targetSymbol = candidate?.symbol;
      for (const position of positions) {
        if (targetSymbol && position.symbol !== targetSymbol) continue;
        const result = await this.executor.executeSell(position, signal);
        if (result.success) {
          this.priceUnsubscribes.get(position.id)?.();
          this.priceUnsubscribes.delete(position.id);
          this.riskManager.removePosition(position.id);
          broadcastWs('position_update', { positions: this.riskManager.getPositions() });
          logger.info('Position closed', { positionId: position.id });
        }
      }
    }
  }

  private async checkExistingPositions(): Promise<void> {
    const positions = this.riskManager.getPositions();

    for (const position of positions) {
      let price: number;
      try {
        // Use fresh (cache-bypassing) price for accurate stop-loss/take-profit checks
        price = await this.priceFeed.getMarketPriceFresh(position.address ?? position.symbol);
        if (price > 0) {
          this.lastKnownPriceBySymbol.set(position.symbol, price);
          this.lastKnownPrice = price;
        }
      } catch {
        price = this.lastKnownPriceBySymbol.get(position.symbol) ?? this.lastKnownPrice;
      }

      if (price <= 0) continue;

      // Use a fresh ATR instance per position to avoid state bleed
      let currentATR: number | undefined;
      const data = this.seriesStore.get(position.symbol);
      if (data.length > 0) {
        const { ATR } = await import('../indicators/atr.js');
        const posATR = new ATR(this.config.indicators.indicators.atr?.params ?? { period: 14 });
        posATR.addDataPoints(data);
        const atrResult = posATR.calculate();
        if (atrResult) currentATR = atrResult.value;
      }

      this.riskManager.updatePositionPrice(position.id, price, currentATR);

      // Indicator-based exit: re-run composite on position's series
      let indicatorSellStrength: number | undefined;
      if (this.config.trading.exit.indicatorExitEnabled && data.length >= this.indicator.getMinDataPoints()) {
        this.indicator.setData(data);
        const result = this.indicator.calculate();
        if (result) {
          const isSell = result.signal === -1;
          indicatorSellStrength = isSell ? result.strength : 0;

          // RSI overbought reversal check
          const rsiIndicator = this.indicator.getIndicator('rsi');
          if (rsiIndicator && 'isOverboughtReversal' in rsiIndicator) {
            const rsi = rsiIndicator as RSI;
            if (rsi.isOverboughtReversal()) {
              indicatorSellStrength = Math.max(indicatorSellStrength ?? 0, 0.6);
            }
          }
        }
      }

      const exitCheck: ExitResult = this.riskManager.shouldExitPosition(position, indicatorSellStrength);

      if (exitCheck.partial && exitCheck.sellPercent) {
        // Partial exit
        const sellSize = this.riskManager.applyPartialExit(position.id, exitCheck.sellPercent);
        if (sellSize > 0) {
          const sellSignal: TradeSignal = {
            action: 'SELL',
            strength: 0.8,
            confidence: 0.9,
            price,
            reason: exitCheck.reason || 'Partial take profit',
          };
          await this.executor.executeSell(position, sellSignal, sellSize);
          logger.info('Partial exit executed', {
            positionId: position.id,
            symbol: position.symbol,
            reason: exitCheck.reason,
            sellSize,
            remaining: position.remainingSize,
          });
        }
      } else if (exitCheck.shouldExit) {
        // Full exit
        logger.info('Exit condition met', {
          positionId: position.id,
          symbol: position.symbol,
          reason: exitCheck.reason,
        });

        const sellSignal: TradeSignal = {
          action: 'SELL',
          strength: 1.0,
          confidence: 1.0,
          price,
          reason: exitCheck.reason || 'Exit condition',
        };

        const result = await this.executor.executeSell(position, sellSignal);
        if (result.success) {
          this.priceUnsubscribes.get(position.id)?.();
          this.priceUnsubscribes.delete(position.id);
          this.riskManager.removePosition(position.id);
          broadcastWs('position_update', { positions: this.riskManager.getPositions() });
        }
      }
    }
  }

  getStatus(): {
    isRunning: boolean;
    balance: number;
    positions: number;
    dailyPnL: number;
    maxDrawdown: number;
  } {
    const bal = this.lastKnownBalance;
    return {
      isRunning: this._isRunning,
      balance: bal,
      positions: this.riskManager.getPositions().length,
      dailyPnL: this.riskManager.getDailyPnL(),
      maxDrawdown: this.riskManager.getMaxDrawdown(),
    };
  }

  getWallet(): Wallet {
    return this.wallet;
  }

  getRiskManager(): RiskManager {
    return this.riskManager;
  }

  getRpc(): RPCConnection {
    return this.rpc;
  }

  isRunning(): boolean {
    return this._isRunning;
  }

  getLastScanResult(): {
    timestamp: number;
    candidateCount: number;
    analyzedCount: number;
    bestSignal?: { symbol: string; strength: number; confidence: number; action: string };
    reasons: string[];
  } | null {
    return this.lastScanResult;
  }
}
