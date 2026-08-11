import { Signal, IndicatorResult, PriceData } from '../indicators/base.js';
import { CompositeIndicator } from '../indicators/composite.js';
import { TradingConfig } from '../core/config.js';
import { RiskManager } from './risk.js';
import { logger } from '../utils/logger.js';

export interface TradeSignal {
  action: 'BUY' | 'SELL' | 'HOLD';
  strength: number;
  confidence: number;
  price: number;
  size?: number;
  stopLoss?: number;
  takeProfit?: number[];
  reason: string;
  atr?: number;
}

export class TradingStrategy {
  private indicator: CompositeIndicator;
  private riskManager: RiskManager;
  private config: TradingConfig;
  private lastSignal: TradeSignal | null = null;

  constructor(indicator: CompositeIndicator, riskManager: RiskManager, config: TradingConfig) {
    this.indicator = indicator;
    this.riskManager = riskManager;
    this.config = config;
  }

  updatePriceData(data: PriceData): void {
    this.indicator.addDataPoint(data);
  }

  analyze(): TradeSignal | null {
    return this.analyzeWith(this.indicator);
  }

  analyzeWith(indicator: CompositeIndicator): TradeSignal | null {
    if (!indicator.hasEnoughData()) {
      logger.debug('Not enough data for analysis');
      return null;
    }

    const result = indicator.calculate();
    if (!result) return null;

    const dataPoints = indicator.getData();
    const currentPrice = dataPoints[dataPoints.length - 1].price;

    if (result.strength < this.config.entry.minSignalStrength) {
      logger.debug('Signal strength below threshold', {
        strength: result.strength,
        threshold: this.config.entry.minSignalStrength,
      });
      return {
        action: 'HOLD',
        strength: result.strength,
        confidence: result.confidence,
        price: currentPrice,
        reason: 'Signal strength below threshold',
      };
    }

    if (result.signal === Signal.BUY) {
      return this.generateBuySignal(result, currentPrice, indicator);
    } else if (result.signal === Signal.SELL) {
      return this.generateSellSignal(result, currentPrice);
    }

    return {
      action: 'HOLD',
      strength: result.strength,
      confidence: result.confidence,
      price: currentPrice,
      reason: 'No clear signal',
    };
  }

  private generateBuySignal(result: IndicatorResult, currentPrice: number, indicator: CompositeIndicator = this.indicator): TradeSignal {
    const atr = indicator.getATR()?.getCurrentATR() ?? 0;
    const minAtr = currentPrice * 0.001;
    if (atr < minAtr) {
      return {
        action: 'HOLD',
        strength: result.strength,
        confidence: result.confidence,
        price: currentPrice,
        reason: `ATR too low for reliable stop (${atr.toFixed(8)} < ${minAtr.toFixed(8)})`,
      };
    }

    const atrMult = this.config.exit.stopLossAtrMultiplier ?? 2.0;

    // ATR-based stop: entryPrice - atrMultiplier * ATR, floored by fixed %
    const fixedStop = currentPrice * (1 - this.config.exit.stopLoss);
    const atrStop = atr > 0 ? currentPrice - atrMult * atr : 0;
    const stopLossPrice = atrStop > 0 ? Math.min(Math.max(atrStop, fixedStop), currentPrice * 0.95) : fixedStop;

    const takeProfitLevels = this.config.exit.takeProfit.map((tp) => currentPrice * (1 + tp));

    return {
      action: 'BUY',
      strength: result.strength,
      confidence: result.confidence,
      price: currentPrice,
      stopLoss: stopLossPrice,
      takeProfit: takeProfitLevels,
      reason: `Buy signal (strength: ${result.strength.toFixed(2)}, ATR: ${atr.toFixed(6)})`,
      atr,
    };
  }

  private generateSellSignal(result: IndicatorResult, currentPrice: number): TradeSignal {
    const positions = this.riskManager.getPositions();
    if (positions.length === 0) {
      return {
        action: 'HOLD',
        strength: result.strength,
        confidence: result.confidence,
        price: currentPrice,
        reason: 'Sell signal but no positions to close',
      };
    }

    return {
      action: 'SELL',
      strength: result.strength,
      confidence: result.confidence,
      price: currentPrice,
      reason: `Sell signal (strength: ${result.strength.toFixed(2)})`,
    };
  }

  shouldEnterPosition(signal: TradeSignal, balance: number, currentPositions: number): boolean {
    if (signal.action !== 'BUY') return false;
    if (!this.riskManager.canOpenPosition(balance, currentPositions)) return false;
    if (signal.strength < this.config.entry.minSignalStrength) return false;
    if (this.config.entry.minConfidence != null && signal.confidence < this.config.entry.minConfidence) return false;
    return true;
  }

  calculatePositionSize(signal: TradeSignal, balance: number, entryPrice: number): number {
    if (!signal.stopLoss) {
      throw new Error('Stop loss required for position sizing');
    }
    // Use stop-loss distance so a stop-hit loses exactly riskPerTrade% of balance.
    // Fall back to simple SOL-based sizing if stop equals entry (shouldn't happen after ATR guard).
    try {
      return this.riskManager.calculatePositionSize(balance, entryPrice, signal.stopLoss);
    } catch (err) {
      logger.warn('Position sizing by stop distance failed, using simple sizing', { error: (err as Error).message });
      return this.riskManager.calculatePositionSizeSol(balance);
    }
  }

  getLastSignal(): TradeSignal | null {
    return this.lastSignal;
  }

  setLastSignal(signal: TradeSignal | null): void {
    this.lastSignal = signal;
  }
}
