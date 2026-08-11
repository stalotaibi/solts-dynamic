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

  calculatePositionSize(
    balance: number,
    entryPrice: number,
    stopLossPrice: number
  ): number {
    if (entryPrice <= 0) {
      throw new RiskManagementError('Invalid entry price', 'INVALID_ENTRY_PRICE');
    }

    const riskAmount = balance * this.config.riskPerTrade;
    const priceRisk = Math.abs(entryPrice - stopLossPrice);

    if (priceRisk === 0) {
      throw new RiskManagementError('Invalid stop loss price', 'INVALID_STOP_LOSS');
    }

    // Position size in SOL: risk budget divided by the fraction of price at risk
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
      logger.warn('Maximum concurrent positions reached', {
        current: currentPositions,
        max: this.config.maxConcurrentPositions,
      });
      return false;
    }

    if (this.dailyPnL <= -this.config.maxDailyLoss * balance) {
      logger.warn('Daily loss limit reached', {
        dailyPnL: this.dailyPnL,
        limit: this.config.maxDailyLoss * balance,
      });
      return false;
    }

    const now = Date.now();
    if (now - this.lastTradeTime < this.cooldownMinutes * 60 * 1000) {
      logger.debug('Cooldown period active', {
        remaining: Math.ceil((this.cooldownMinutes * 60 * 1000 - (now - this.lastTradeTime)) / 1000),
      });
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
        logger.error('Maximum drawdown reached — blocking new entries', undefined, {
          maxDrawdown: this.maxDrawdown,
          limit: this.config.maxDrawdown,
        });
      }
      this.drawdownBreached = true;
    } else {
      this.drawdownBreached = false;
    }
  }

  addPosition(position: Omit<Position, 'remainingSize' | 'partialExits' | 'highWaterMark'>): void {
    const full: Position = {
      ...position,
      remainingSize: position.size,
      partialExits: 0,
      highWaterMark: position.entryPrice,
    };
    this.positions.set(full.id, full);
    this.lastTradeTime = Date.now();
    logger.info('Position added', { positionId: full.id, size: full.size });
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

  updatePositionPrice(positionId: string, currentPrice: number, currentATR?: number): void {
    const position = this.positions.get(positionId);
    if (!position) return;

    position.currentPrice = currentPrice;
    if (currentATR != null && currentATR > 0) position.currentATR = currentATR;
    if (currentPrice > position.highWaterMark) position.highWaterMark = currentPrice;

    // ATR-based trailing stop
    if (position.trailingStop != null || this.exitConfig.trailingStop) {
      const atrMult = this.exitConfig.trailingStopAtrMultiplier ?? 1.5;
      const atr = position.currentATR ?? 0;
      const atrTrail = atr > 0 ? atr * atrMult : 0;
      const fixedTrail = position.trailingStop
        ? position.trailingStop * position.entryPrice
        : this.exitConfig.trailingStopDistance * position.entryPrice;
      const trailDistance = atrTrail > 0 ? Math.max(atrTrail, fixedTrail * 0.5) : fixedTrail;
      const trailingStopPrice = position.highWaterMark - trailDistance;

      if (trailingStopPrice > (position.stopLoss || 0)) {
        position.stopLoss = trailingStopPrice;
      }
    }
  }

  shouldExitPosition(position: Position, indicatorSellStrength?: number): ExitResult {
    const partialPercents = this.exitConfig.partialExitPercents ?? [0.33, 0.33, 0.34];

    // Stop loss
    if (position.stopLoss && position.currentPrice <= position.stopLoss) {
      return { shouldExit: true, reason: 'Stop loss triggered' };
    }

    // Partial take-profit exits
    if (position.takeProfit && position.partialExits < position.takeProfit.length) {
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

    // Indicator-based exit
    if (this.exitConfig.indicatorExitEnabled && indicatorSellStrength != null && indicatorSellStrength > 0.5) {
      const pnlRatio = (position.currentPrice - position.entryPrice) / position.entryPrice;
      if (pnlRatio > 0) {
        return { shouldExit: true, reason: 'Indicator reversal (profitable)' };
      }
      // Losing position: tighten stop instead of immediate exit
      const atr = position.currentATR ?? 0;
      if (atr > 0) {
        const tightStop = position.entryPrice - 0.5 * atr;
        if (tightStop > (position.stopLoss || 0)) {
          position.stopLoss = tightStop;
          logger.info('Stop tightened by indicator signal', {
            positionId: position.id,
            newStop: tightStop,
          });
        }
      }
    }

    // Dynamic hold time
    if (this.exitConfig.maxHoldMinutes != null && this.exitConfig.maxHoldMinutes > 0) {
      const holdMinutes = (Date.now() - position.entryTime) / 60000;
      let effectiveMaxHold = this.exitConfig.maxHoldMinutes;

      if (this.exitConfig.dynamicHoldTime) {
        const pnlRatio = (position.currentPrice - position.entryPrice) / position.entryPrice;
        const trending = position.currentPrice > position.entryPrice;
        if (pnlRatio > 0 && trending) {
          effectiveMaxHold *= 1.5;
        } else if (pnlRatio < 0) {
          effectiveMaxHold *= 0.5;
        }

        // Emergency exit: loss > 1x ATR after half the hold period
        const atr = position.currentATR ?? 0;
        if (atr > 0 && holdMinutes >= effectiveMaxHold * 0.5) {
          const loss = position.entryPrice - position.currentPrice;
          if (loss > atr) {
            return { shouldExit: true, reason: 'Emergency exit: loss exceeds ATR at half-hold' };
          }
        }
      }

      if (holdMinutes >= effectiveMaxHold) {
        return { shouldExit: true, reason: 'Max hold time' };
      }
    }

    return { shouldExit: false };
  }

  getPositions(): Position[] {
    return Array.from(this.positions.values());
  }

  getPosition(positionId: string): Position | undefined {
    return this.positions.get(positionId);
  }

  applyPartialExit(positionId: string, sellPercent: number): number {
    const position = this.positions.get(positionId);
    if (!position) return 0;
    const sellSize = position.remainingSize * sellPercent;
    position.remainingSize -= sellSize;
    position.partialExits += 1;
    const pnl = (position.currentPrice - position.entryPrice) * sellSize;
    this.dailyPnL += pnl;
    logger.info('Partial exit applied', {
      positionId,
      sellSize,
      remaining: position.remainingSize,
      partialExits: position.partialExits,
      pnl,
    });
    return sellSize;
  }

  getLastTradeTime(): number {
    return this.lastTradeTime;
  }

  resetDailyPnL(): void {
    this.dailyPnL = 0;
    logger.info('Daily PnL reset');
  }

  getDailyPnL(): number {
    return this.dailyPnL;
  }

  getMaxDrawdown(): number {
    return this.maxDrawdown;
  }
}
