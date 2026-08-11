import { Indicator, Signal, IndicatorResult } from './base.js';

export class EMA extends Indicator {
  private shortPeriod: number;
  private longPeriod: number;

  constructor(params: Record<string, unknown> = {}) {
    super('EMA', params);
    this.shortPeriod = (params.shortPeriod as number) || 9;
    this.longPeriod = (params.longPeriod as number) || 21;

    if (this.shortPeriod >= this.longPeriod) {
      throw new Error('Short period must be less than long period');
    }
  }

  getMinDataPoints(): number {
    return this.longPeriod;
  }

  private calculateEMA(period: number, prices: number[]): number {
    if (prices.length < period) {
      return 0;
    }

    const multiplier = 2 / (period + 1);
    let ema = prices.slice(0, period).reduce((a, b) => a + b, 0) / period;

    for (let i = period; i < prices.length; i++) {
      ema = (prices[i] - ema) * multiplier + ema;
    }

    return ema;
  }

  calculate(): IndicatorResult | null {
    if (!this.hasEnoughData()) {
      return null;
    }

    const prices = this.data.map((d) => d.price);
    const shortEMA = this.calculateEMA(this.shortPeriod, prices);
    const longEMA = this.calculateEMA(this.longPeriod, prices);

    if (!Number.isFinite(shortEMA) || !Number.isFinite(longEMA) || (shortEMA === 0 && longEMA === 0)) {
      return null;
    }

    const currentPrice = prices[prices.length - 1];
    const emaDiff = ((shortEMA - longEMA) / longEMA) * 100;
    const priceVsShortEMA = ((currentPrice - shortEMA) / shortEMA) * 100;

    let signal: Signal = Signal.HOLD;
    let strength = 0;
    let confidence = 0.5;

    if (shortEMA > longEMA && priceVsShortEMA > 0) {
      signal = Signal.BUY;
      strength = Math.min(Math.abs(emaDiff) / 5, 1.0);
      confidence = 0.7;
    } else if (shortEMA < longEMA && priceVsShortEMA < 0) {
      signal = Signal.SELL;
      strength = Math.min(Math.abs(emaDiff) / 5, 1.0);
      confidence = 0.7;
    }

    return {
      signal,
      strength: Math.min(strength, 1.0),
      value: emaDiff,
      confidence,
      metadata: {
        shortEMA,
        longEMA,
        emaDiff,
        priceVsShortEMA,
        currentPrice,
      },
    };
  }

  reset(): void {
    this.clearData();
  }
}
