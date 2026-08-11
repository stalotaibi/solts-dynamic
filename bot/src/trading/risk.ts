import { RiskManagementConfig, TradingConfig, ExitConfig } from '../core/config.js';
import { RiskManagementError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export interface Position {
  id: string;
  symbol: string;
  address?: string;
  entryPrice: number;
  size: number;
  remainingSize: number;
  entryTime: number;
  stopLoss?: number;
  takeProfit?: number[];
  trailingStop?: number;
  currentPrice: number;
  currentATR?: number;
  partialExits: number;
  highWaterMark: number;
}

export interface ExitResult {
  shouldExit: boolean;
  reason?: string;
  partial?: boolean;
  sellPercent?: number;
}

export class RiskManager {
  private config: RiskManagementConfig;
  private exitConfig: ExitConfig;
  private positions: Map<string, Position> = new Map();
  private dailyPnL: number = 0;
  private maxDrawdown: number = 0;
  private peakBalance: number = 0;
  private lastTradeTime: number = 0;
  private cooldownMinutes: number;
  private drawdownBreached: boolean = false;

  constructor(config: TradingConfig) {
    this.config = config.riskManagement;
    this.exitConfig = config.exit;
    this.cooldownMinutes = config.entry.cooldownMinutes;
  }

  calculatePositionSize(balance: number, entryPrice: number, stopLossPrice: number): number {
    if (entryPrice <= 0) throw new RiskManagementError('Invalid entry price', 'INVALID_ENTRY_PRICE');
    const riskAmount = balance * this.config.riskPerTrade;
    const priceRisk = Math.abs(entryPrice - stopLossPrice);
    if (priceRisk === 0) throw new RiskManagementError('Invalid stop loss price', 'INVALID_STOP_LOSS');
    const riskFraction = priceRisk / entryPrice;
    const positionSizeSol = riskAmount / riskFraction;
    const maxPositionSol = balance * this.config.maxPositionSize;
    return Math.min(positionSizeSol, maxPositionSol);
  }

  calculatePositionSizeSol(balance: number): number {
    const riskSol = balance * this.config.riskPerTrade;
    const maxSol = balance * this.config.maxPositionSize;
    return Math.min(riskSol, maxSol);
  }

  canOpenPosition(balance: number, currentPositions: number): boolean {
    if (this.drawdownBreached) {
      logger.warn('Drawdown limit breached — blocking new entries');
      return false;
    }
    if (currentPositions >= this.config.maxConcurrentPositions) {
      logger.warn('Maximum concurrent positions reached', { current: currentPositions, max: this.config.maxConcurrentPositions });
      return false;
    }
    if (this.dailyPnL <= -this.config.maxDailyLoss * balance) {
      logger.warn('Daily loss limit reached', { dailyPnL: this.dailyPnL, limit: this.config.maxDailyLoss * balance });
      return false;
    }
    const now = Date.now();
    if (now - this.lastTradeTime < this.cooldownMinutes * 60 * 1000) {
      logger.debug('Cooldown period active', { remaining: Math.ceil((this.cooldownMinutes * 60 * 1000 - (now - this.lastTradeTime)) / 1000) });
      return false;
    }
    return true;
  }

  updateDrawdown(currentBalance: number): void {
    if (currentBalance > this.peakBalance) {
      this.peakBalance = currentBalance;
      this.maxDrawdown = 0;
    } else if (this.peakBalance > 0) {
      const drawdown = (this.peakBalance - currentBalance) / this.peakBalance;
      this.maxDrawdown = Math.max(this.maxDrawdown, drawdown);
    }
    if (this.maxDrawdown >= this.config.maxDrawdown) {
      if (!this.drawdownBreached) {
        logger.error('Maximum drawdown reached — blocking new entries', undefined, { maxDrawdown: this.maxDrawdown, limit: this.config.maxDrawdown });
      }
      this.drawdownBreached = true;
    } else {
      this.drawdownBreached = false;
    }
  }

  addPosition(position: Omit<Position, 'remainingSize' | 'partialExits' | 'highWaterMark'>): void {
    const full: Position = { ...position, remainingSize: position.size, partialExits: 0, highWaterMark: position.entryPrice };
    this.positions.set(full.id, full);
    this.lastTradeTime = Date.now();
    logger.info('Position added', { positionId: full.id, symbol: full.symbol, entryPrice: full.entryPrice, highWaterMark: full.highWaterMark });
  }

  removePosition(positionId: string): void {
    const position = this.positions.get(positionId);
    if (position) {
      const pnl = (position.currentPrice - position.entryPrice) * position.remainingSize;
      this.dailyPnL += pnl;
      this.positions.delete(positionId);
      logger.info('Position removed', { positionId, pnl });
    }
  }

  // FIXED: Pure 20% from peak trailing logic
  updatePositionPrice(positionId: string, currentPrice: number, currentATR?: number): void {
    const position = this.positions.get(positionId);
    if (!position) return;

    position.currentPrice = currentPrice;
    if (currentATR != null && currentATR > 0) position.currentATR = currentATR;

    // Update high water mark if new peak
    if (currentPrice > position.highWaterMark) {
      position.highWaterMark = currentPrice;
      logger.debug('New ATH for position', { positionId, symbol: position.symbol, highWaterMark: position.highWaterMark });
    }

    // PURE PERCENTAGE TRAILING - 20% from peak
    if (this.exitConfig.trailingStop) {
      const trailingPct = this.exitConfig.trailingStopDistance ?? 0.20;
      const trailingStopPrice = position.highWaterMark * (1 - trailingPct);
      
      // Only move stop up, never down
      if (trailingStopPrice > (position.stopLoss || 0)) {
        const oldStop = position.stopLoss;
        position.stopLoss = trailingStopPrice;
        const dropFromPeak = ((position.highWaterMark - currentPrice) / position.highWaterMark) * 100;
        logger.info('Trailing stop updated (20% logic)', {
          positionId,
          symbol: position.symbol,
          highWaterMark: position.highWaterMark,
          currentPrice,
          dropFromPeak: dropFromPeak.toFixed(2) + '%',
          oldStop,
          newStop: trailingStopPrice,
          trailingPct: (trailingPct * 100) + '%'
        });
      }
    }
  }

  shouldExitPosition(position: Position, indicatorSellStrength?: number): ExitResult {
    // 1. Stop loss / Trailing stop (20% from peak)
    if (position.stopLoss && position.currentPrice <= position.stopLoss) {
      const dropFromPeak = ((position.highWaterMark - position.currentPrice) / position.highWaterMark) * 100;
      return { 
        shouldExit: true, 
        reason: `Trailing stop 20% hit - Peak: ${position.highWaterMark.toFixed(6)} Current: ${position.currentPrice.toFixed(6)} Drop: ${dropFromPeak.toFixed(2)}%` 
      };
    }

    // 2. Partial take-profit - only if configured (disabled in 20% mode)
    const partialPercents = this.exitConfig.partialExitPercents ?? [1.0];
    if (position.takeProfit && position.partialExits < position.takeProfit.length && partialPercents[0] < 1.0) {
      const nextTp = position.takeProfit[position.partialExits];
      if (position.currentPrice >= nextTp) {
        const pctIdx = Math.min(position.partialExits, partialPercents.length - 1);
        const sellPct = partialPercents[pctIdx];
        const isLast = position.partialExits >= position.takeProfit.length - 1;
        return {
          shouldExit: isLast,
          reason: `Take profit ${position.partialExits + 1} at ${nextTp.toFixed(6)}`,
          partial: !isLast,
          sellPercent: sellPct,
        };
      }
    }

    // 3. Indicator exit - disabled in 20% mode via config
    if (this.exitConfig.indicatorExitEnabled && indicatorSellStrength != null && indicatorSellStrength > 0.6) {
      const pnlRatio = (position.currentPrice - position.entryPrice) / position.entryPrice;
      if (pnlRatio > 0) {
        return { shouldExit: true, reason: 'Indicator reversal (profitable)' };
      }
    }

    // 4. Max hold time
    if (this.exitConfig.maxHoldMinutes != null && this.exitConfig.maxHoldMinutes > 0) {
      const holdMinutes = (Date.now() - position.entryTime) / 60000;
      if (holdMinutes >= this.exitConfig.maxHoldMinutes) {
        return { shouldExit: true, reason: `Max hold time ${this.exitConfig.maxHoldMinutes}min reached` };
      }
    }

    return { shouldExit: false };
  }

  getPositions(): Position[] { return Array.from(this.positions.values()); }
  getPosition(positionId: string): Position | undefined { return this.positions.get(positionId); }

  applyPartialExit(positionId: string, sellPercent: number): number {
    const position = this.positions.get(positionId);
    if (!position) return 0;
    const sellSize = position.remainingSize * sellPercent;
    position.remainingSize -= sellSize;
    position.partialExits += 1;
    const pnl = (position.currentPrice - position.entryPrice) * sellSize;
    this.dailyPnL += pnl;
    logger.info('Partial exit applied', { positionId, sellSize, remaining: position.remainingSize, partialExits: position.partialExits, pnl });
    return sellSize;
  }

  getLastTradeTime(): number { return this.lastTradeTime; }
  resetDailyPnL(): void { this.dailyPnL = 0; logger.info('Daily PnL reset'); }
  getDailyPnL(): number { return this.dailyPnL; }
  getMaxDrawdown(): number { return this.maxDrawdown; }
}
