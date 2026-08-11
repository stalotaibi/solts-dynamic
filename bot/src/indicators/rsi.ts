import { Indicator, Signal, IndicatorResult } from './base.js';

export class RSI extends Indicator {
  private period: number;
  private prevRSI: number = -1;

  constructor(params: Record<string, unknown> = {}) {
    super('RSI', params);
    this.period = (params.period as number) || 7;
  }

  getMinDataPoints(): number {
    return this.period + 1;
  }

  /**
   * Detect overbought reversal: RSI was > 70 and now dropped below 65.
   * Useful for early exit signals on positions.
   */
  isOverboughtReversal(): boolean {
    if (this.prevRSI < 0) return false;
    const savedPrevRSI = this.prevRSI;
    const result = this.calculate();
    if (!result) return false;
    const currentRSI = result.value;
    const wasOverbought = savedPrevRSI > 70;
    const droppedBelow = currentRSI < 65;
    return wasOverbought && droppedBelow;
  }

  calculate(): IndicatorResult | null {
    if (!this.hasEnoughData()) return null;

    const prices = this.data.map((d) => d.price);
    const gains: number[] = [];
    const losses: number[] = [];

    for (let i = 1; i < prices.length; i++) {
      const change = prices[i] - prices[i - 1];
      gains.push(Math.max(change, 0));
      losses.push(Math.max(-change, 0));
    }

    if (gains.length < this.period) return null;

    let avgGain = gains.slice(0, this.period).reduce((a, b) => a + b, 0) / this.period;
    let avgLoss = losses.slice(0, this.period).reduce((a, b) => a + b, 0) / this.period;

    for (let i = this.period; i < gains.length; i++) {
      avgGain = (avgGain * (this.period - 1) + gains[i]) / this.period;
      avgLoss = (avgLoss * (this.period - 1) + losses[i]) / this.period;
    }

    if (avgLoss === 0) {
      const rsi = 100;
      const prev = this.prevRSI;
      this.prevRSI = rsi;
      return {
        signal: Signal.SELL,
        strength: 0.8,
        value: rsi,
        confidence: 0.7,
        metadata: { rsi, avgGain, avgLoss, prevRSI: prev },
      };
    }

    const rs = avgGain / avgLoss;
    const rsi = 100 - 100 / (1 + rs);

    let signal: Signal = Signal.HOLD;
    let strength = 0;
    let confidence = 0.5;

    if (rsi > 70) {
      signal = Signal.SELL;
      strength = Math.min((rsi - 70) / 30, 1.0);
      confidence = 0.7;
    } else if (rsi < 30) {
      signal = Signal.BUY;
      strength = Math.min((30 - rsi) / 30, 1.0);
      confidence = 0.7;
    }

    const prev = this.prevRSI;
    this.prevRSI = rsi;

    return {
      signal,
      strength,
      value: rsi,
      confidence,
      metadata: { rsi, avgGain, avgLoss, rs, prevRSI: prev },
    };
  }

  reset(): void {
    this.prevRSI = -1;
    this.clearData();
  }
}
