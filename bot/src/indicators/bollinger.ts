import { Indicator, Signal, IndicatorResult } from './base.js';

export class BollingerBands extends Indicator {
  private period: number;
  private stdDev: number;

  constructor(params: Record<string, unknown> = {}) {
    super('BollingerBands', params);
    this.period = (params.period as number) || 20;
    this.stdDev = (params.stdDev as number) || 2;
  }

  getMinDataPoints(): number {
    return this.period;
  }

  private calculateSMA(prices: number[]): number {
    if (prices.length < this.period) {
      return 0;
    }
    const recent = prices.slice(-this.period);
    return recent.reduce((a, b) => a + b, 0) / this.period;
  }

  private calculateStdDev(prices: number[], mean: number): number {
    if (prices.length < this.period) {
      return 0;
    }
    const recent = prices.slice(-this.period);
    const variance = recent.reduce((sum, price) => sum + Math.pow(price - mean, 2), 0) / this.period;
    return Math.sqrt(variance);
  }

  calculate(): IndicatorResult | null {
    if (!this.hasEnoughData()) {
      return null;
    }

    const prices = this.data.map((d) => d.price);
    const sma = this.calculateSMA(prices);
    const stdDev = this.calculateStdDev(prices, sma);

    if (sma === 0 || stdDev === 0) {
      return null;
    }

    const upperBand = sma + this.stdDev * stdDev;
    const lowerBand = sma - this.stdDev * stdDev;
    const currentPrice = prices[prices.length - 1];
    const bandwidth = (upperBand - lowerBand) / sma;
    const percentB = (currentPrice - lowerBand) / (upperBand - lowerBand);

    let signal: Signal = Signal.HOLD;
    let strength = 0;
    let confidence = 0.5;

    if (currentPrice <= lowerBand) {
      signal = Signal.BUY;
      const distance = (lowerBand - currentPrice) / lowerBand;
      strength = Math.min(distance * 10, 1.0);
      confidence = 0.75;
    } else if (currentPrice >= upperBand) {
      signal = Signal.SELL;
      const distance = (currentPrice - upperBand) / upperBand;
      strength = Math.min(distance * 10, 1.0);
      confidence = 0.75;
    } else if (percentB < 0.2) {
      signal = Signal.BUY;
      strength = Math.min((0.2 - percentB) * 5, 0.6);
      confidence = 0.6;
    } else if (percentB > 0.8) {
      signal = Signal.SELL;
      strength = Math.min((percentB - 0.8) * 5, 0.6);
      confidence = 0.6;
    }

    return {
      signal,
      strength: Math.min(strength, 1.0),
      value: percentB,
      confidence,
      metadata: {
        upperBand,
        middleBand: sma,
        lowerBand,
        percentB,
        bandwidth,
        currentPrice,
      },
    };
  }

  reset(): void {
    this.clearData();
  }
}
