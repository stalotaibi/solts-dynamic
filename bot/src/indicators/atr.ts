import { Indicator, Signal, IndicatorResult } from './base.js';

/**
 * Average True Range -- measures volatility using close-to-close differences
 * (approximation when only close prices are available).
 */
export class ATR extends Indicator {
  private period: number;
  private currentATR: number = 0;

  constructor(params: Record<string, unknown> = {}) {
    super('ATR', params);
    this.period = (params.period as number) || 14;
  }

  getMinDataPoints(): number {
    return this.period + 1;
  }

  getCurrentATR(): number {
    this.calculate();
    return this.currentATR;
  }

  calculate(): IndicatorResult | null {
    if (!this.hasEnoughData()) return null;

    const trueRanges: number[] = [];
    for (let i = 1; i < this.data.length; i++) {
      const curr = this.data[i];
      const prevClose = this.data[i - 1].price;
      const high = curr.high ?? curr.price;
      const low = curr.low ?? curr.price;
      // True range: max(H-L, |H-prevClose|, |L-prevClose|)
      const tr = Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
      trueRanges.push(tr);
    }

    if (trueRanges.length < this.period) return null;

    let atr = trueRanges.slice(0, this.period).reduce((a, b) => a + b, 0) / this.period;
    for (let i = this.period; i < trueRanges.length; i++) {
      atr = (atr * (this.period - 1) + trueRanges[i]) / this.period;
    }

    this.currentATR = atr;
    const latestPrice = this.data[this.data.length - 1].price;
    const atrPercent = latestPrice > 0 ? (atr / latestPrice) * 100 : 0;

    return {
      signal: Signal.HOLD,
      strength: 0,
      value: atr,
      confidence: 0.5,
      metadata: { atr, atrPercent, period: this.period },
    };
  }

  reset(): void {
    this.currentATR = 0;
    this.clearData();
  }
}
