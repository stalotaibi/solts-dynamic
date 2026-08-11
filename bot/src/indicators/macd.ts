import { Indicator, Signal, IndicatorResult } from './base.js';

export class MACD extends Indicator {
  private fastPeriod: number;
  private slowPeriod: number;
  private signalPeriod: number;

  constructor(params: Record<string, unknown> = {}) {
    super('MACD', params);
    this.fastPeriod = (params.fastPeriod as number) || 12;
    this.slowPeriod = (params.slowPeriod as number) || 26;
    this.signalPeriod = (params.signalPeriod as number) || 9;

    if (this.fastPeriod >= this.slowPeriod) {
      throw new Error('Fast period must be less than slow period');
    }
  }

  getMinDataPoints(): number {
    return this.slowPeriod + this.signalPeriod;
  }

  private calculateEMA(period: number, prices: number[]): number[] {
    if (prices.length < period) {
      return [];
    }

    const multiplier = 2 / (period + 1);
    const ema: number[] = [];
    let currentEMA = prices.slice(0, period).reduce((a, b) => a + b, 0) / period;
    ema.push(currentEMA);

    for (let i = period; i < prices.length; i++) {
      currentEMA = (prices[i] - currentEMA) * multiplier + currentEMA;
      ema.push(currentEMA);
    }

    return ema;
  }

  calculate(): IndicatorResult | null {
    if (!this.hasEnoughData()) {
      return null;
    }

    const prices = this.data.map((d) => d.price);
    const fastEMA = this.calculateEMA(this.fastPeriod, prices);
    const slowEMA = this.calculateEMA(this.slowPeriod, prices);

    if (fastEMA.length === 0 || slowEMA.length === 0) {
      return null;
    }

    const macdLine: number[] = [];
    const minLength = Math.min(fastEMA.length, slowEMA.length);
    const fastStart = fastEMA.length - minLength;
    const slowStart = slowEMA.length - minLength;

    for (let i = 0; i < minLength; i++) {
      macdLine.push(fastEMA[fastStart + i] - slowEMA[slowStart + i]);
    }

    if (macdLine.length < this.signalPeriod) {
      return null;
    }

    const signalLine = this.calculateEMA(this.signalPeriod, macdLine);
    if (signalLine.length === 0) {
      return null;
    }

    const currentMACD = macdLine[macdLine.length - 1];
    const currentSignal = signalLine[signalLine.length - 1];
    const histogram = currentMACD - currentSignal;
    const previousMACD = macdLine.length > 1 ? macdLine[macdLine.length - 2] : currentMACD;
    const previousSignal = signalLine.length > 1 ? signalLine[signalLine.length - 2] : currentSignal;
    const previousHistogram = previousMACD - previousSignal;

    let signal: Signal = Signal.HOLD;
    let strength = 0;
    let confidence = 0.5;

    if (histogram > 0 && previousHistogram <= 0) {
      signal = Signal.BUY;
      strength = Math.min(Math.abs(histogram) / Math.max(Math.abs(currentSignal), 0.0001), 1.0);
      confidence = 0.8;
    } else if (histogram < 0 && previousHistogram >= 0) {
      signal = Signal.SELL;
      strength = Math.min(Math.abs(histogram) / Math.max(Math.abs(currentSignal), 0.0001), 1.0);
      confidence = 0.8;
    } else if (histogram > 0 && currentMACD > currentSignal) {
      signal = Signal.BUY;
      strength = Math.min(Math.abs(histogram) / Math.max(Math.abs(currentSignal), 0.0001), 0.7);
      confidence = 0.6;
    } else if (histogram < 0 && currentMACD < currentSignal) {
      signal = Signal.SELL;
      strength = Math.min(Math.abs(histogram) / Math.max(Math.abs(currentSignal), 0.0001), 0.7);
      confidence = 0.6;
    }

    return {
      signal,
      strength: Math.min(strength, 1.0),
      value: histogram,
      confidence,
      metadata: {
        macd: currentMACD,
        signal: currentSignal,
        histogram,
        fastEMA: fastEMA[fastEMA.length - 1],
        slowEMA: slowEMA[slowEMA.length - 1],
      },
    };
  }

  reset(): void {
    this.clearData();
  }
}
