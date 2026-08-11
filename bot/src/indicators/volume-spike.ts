import { Indicator, Signal, IndicatorResult } from './base.js';

/**
 * Detects abnormal volume surges relative to a rolling average.
 * A spike fires BUY when current volume exceeds spikeMultiplier x rolling avg.
 */
export class VolumeSpike extends Indicator {
  private period: number;
  private spikeMultiplier: number;

  constructor(params: Record<string, unknown> = {}) {
    super('VolumeSpike', params);
    this.period = (params.period as number) || 20;
    this.spikeMultiplier = (params.spikeMultiplier as number) || 3.0;
  }

  getMinDataPoints(): number {
    return this.period + 1;
  }

  calculate(): IndicatorResult | null {
    if (!this.hasEnoughData()) return null;

    const volumes = this.data.map((d) => d.volume ?? 0);
    if (volumes.every((v) => v === 0 || !Number.isFinite(v))) return null;

    const recent = volumes.slice(-this.period - 1);
    const avgWindow = recent.slice(0, this.period);
    const avgVolume = avgWindow.reduce((a, b) => a + b, 0) / this.period;
    const currentVolume = recent[recent.length - 1];

    if (avgVolume <= 0) return null;

    const ratio = currentVolume / avgVolume;
    const isSpike = ratio >= this.spikeMultiplier;

    const prevVolume = recent.length >= 2 ? recent[recent.length - 2] : 0;
    const volumeAccelerating = currentVolume > prevVolume;

    let signal: Signal = Signal.HOLD;
    let strength = 0;
    let confidence = 0.4;

    if (isSpike) {
      signal = Signal.BUY;
      strength = Math.min((ratio - this.spikeMultiplier) / this.spikeMultiplier + 0.6, 1.0);
      confidence = volumeAccelerating ? 0.85 : 0.7;
    } else if (ratio >= this.spikeMultiplier * 0.6) {
      signal = Signal.BUY;
      strength = Math.min(ratio / this.spikeMultiplier, 0.5);
      confidence = 0.5;
    }

    return {
      signal,
      strength: Math.min(strength, 1.0),
      value: ratio,
      confidence,
      metadata: {
        currentVolume,
        avgVolume,
        ratio,
        isSpike,
        spikeMultiplier: this.spikeMultiplier,
        volumeAccelerating,
      },
    };
  }

  reset(): void {
    this.clearData();
  }
}
