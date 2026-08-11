import { Indicator, Signal, IndicatorResult, PriceData } from './base.js';
import { MACD } from './macd.js';
import { BollingerBands } from './bollinger.js';
import { EMA } from './ema.js';
import { RSI } from './rsi.js';
import { VolumeSpike } from './volume-spike.js';
import { ATR } from './atr.js';
import { MultiIndicatorConfig } from '../core/config.js';

export class CompositeIndicator extends Indicator {
  private indicators: Map<string, Indicator> = new Map();
  private weights: Map<string, number> = new Map();
  private enabledIndicators: Set<string> = new Set();
  private signalThreshold: number;
  private requireConsensus: boolean;
  private atrInstance: ATR | null = null;
  private lastIndividualResults: Map<string, IndicatorResult | null> = new Map();

  constructor(config: MultiIndicatorConfig) {
    super('Composite', {});
    this.signalThreshold = config.signalThreshold;
    this.requireConsensus = config.requireConsensus;

    this.initializeIndicators(config);
  }

  private initializeIndicators(config: MultiIndicatorConfig): void {
    const { indicators } = config;

    if (indicators.volumeSpike?.enabled) {
      const vs = new VolumeSpike(indicators.volumeSpike.params);
      this.indicators.set('volumeSpike', vs);
      this.weights.set('volumeSpike', indicators.volumeSpike.weight);
      this.enabledIndicators.add('volumeSpike');
    }

    if (indicators.macd?.enabled) {
      const macd = new MACD(indicators.macd.params);
      this.indicators.set('macd', macd);
      this.weights.set('macd', indicators.macd.weight);
      this.enabledIndicators.add('macd');
    }

    if (indicators.bollinger?.enabled) {
      const bollinger = new BollingerBands(indicators.bollinger.params);
      this.indicators.set('bollinger', bollinger);
      this.weights.set('bollinger', indicators.bollinger.weight);
      this.enabledIndicators.add('bollinger');
    }

    if (indicators.ema?.enabled) {
      const ema = new EMA(indicators.ema.params);
      this.indicators.set('ema', ema);
      this.weights.set('ema', indicators.ema.weight);
      this.enabledIndicators.add('ema');
    }

    if (indicators.rsi?.enabled) {
      const rsi = new RSI(indicators.rsi.params);
      this.indicators.set('rsi', rsi);
      this.weights.set('rsi', indicators.rsi.weight);
      this.enabledIndicators.add('rsi');
    }

    if (indicators.atr?.enabled) {
      const atr = new ATR(indicators.atr.params);
      this.atrInstance = atr;
      this.indicators.set('atr', atr);
      // ATR weight is 0 — it doesn't vote on direction, just provides volatility data
    }
  }

  getATR(): ATR | null {
    return this.atrInstance;
  }

  getIndicator(name: string): Indicator | undefined {
    return this.indicators.get(name);
  }

  getMinDataPoints(): number {
    let max = 0;
    for (const indicator of this.indicators.values()) {
      max = Math.max(max, indicator.getMinDataPoints());
    }
    return max;
  }

  addDataPoint(data: PriceData): void {
    super.addDataPoint(data);
    for (const indicator of this.indicators.values()) {
      indicator.addDataPoint(data);
    }
  }

  addDataPoints(dataPoints: PriceData[]): void {
    super.addDataPoints(dataPoints);
    for (const indicator of this.indicators.values()) {
      indicator.addDataPoints(dataPoints);
    }
  }

  setData(data: PriceData[]): void {
    super.setData(data);
    this.lastIndividualResults = new Map();
    for (const indicator of this.indicators.values()) {
      indicator.clearData();
      indicator.addDataPoints(data);
    }
  }

  calculate(): IndicatorResult | null {
    if (!this.hasEnoughData() || this.enabledIndicators.size === 0) {
      return null;
    }

    const results: Map<string, IndicatorResult> = new Map();
    // Use the sum of ALL enabled indicator weights (excluding ATR which has weight 0)
    // so that the composite strength reflects agreement across the full panel.
    let totalWeight = 0;
    for (const [name, w] of this.weights.entries()) {
      if (this.enabledIndicators.has(name) && name !== 'atr') totalWeight += w;
    }

    for (const [name, indicator] of this.indicators.entries()) {
      if (!this.enabledIndicators.has(name)) continue;
      if (name === 'atr') {
        indicator.calculate();
        continue;
      }

      const result = indicator.calculate();
      if (result) {
        results.set(name, result);
      }
    }

    this.lastIndividualResults = results;
    if (results.size === 0) return null;

    let buyScore = 0;
    let sellScore = 0;
    let holdScore = 0;
    let totalConfidence = 0;
    const buySignals: string[] = [];
    const sellSignals: string[] = [];
    const holdSignals: string[] = [];

    for (const [name, result] of results.entries()) {
      const weight = this.weights.get(name) || 0;
      const weightedStrength = result.strength * weight;
      const weightedConfidence = result.confidence * weight;

      totalConfidence += weightedConfidence;

      if (result.signal === Signal.BUY) {
        buyScore += weightedStrength;
        buySignals.push(name);
      } else if (result.signal === Signal.SELL) {
        sellScore += weightedStrength;
        sellSignals.push(name);
      } else {
        holdScore += weightedStrength;
        holdSignals.push(name);
      }
    }

    const normalizedBuyScore = totalWeight > 0 ? buyScore / totalWeight : 0;
    const normalizedSellScore = totalWeight > 0 ? sellScore / totalWeight : 0;
    const normalizedHoldScore = totalWeight > 0 ? holdScore / totalWeight : 0;
    const avgConfidence = totalWeight > 0 ? totalConfidence / totalWeight : 0;

    let signal: Signal = Signal.HOLD;
    let strength = normalizedHoldScore;

    if (this.requireConsensus) {
      const consensusThreshold = Math.ceil(this.enabledIndicators.size / 2);
      if (buySignals.length >= consensusThreshold && normalizedBuyScore >= this.signalThreshold) {
        signal = Signal.BUY;
        strength = normalizedBuyScore;
      } else if (sellSignals.length >= consensusThreshold && normalizedSellScore >= this.signalThreshold) {
        signal = Signal.SELL;
        strength = normalizedSellScore;
      }
    } else {
      if (normalizedBuyScore >= this.signalThreshold && normalizedBuyScore > normalizedSellScore) {
        signal = Signal.BUY;
        strength = normalizedBuyScore;
      } else if (normalizedSellScore >= this.signalThreshold && normalizedSellScore > normalizedBuyScore) {
        signal = Signal.SELL;
        strength = normalizedSellScore;
      }
    }

    const currentPrice = this.data.length > 0 ? this.data[this.data.length - 1].price : 0;

    return {
      signal,
      strength: Math.min(strength, 1.0),
      value: normalizedBuyScore - normalizedSellScore,
      confidence: Math.min(avgConfidence, 1.0),
      metadata: {
        buyScore: normalizedBuyScore,
        sellScore: normalizedSellScore,
        holdScore: normalizedHoldScore,
        buySignals,
        sellSignals,
        holdSignals,
        individualResults: Object.fromEntries(results),
        currentPrice,
        atr: this.atrInstance?.getCurrentATR() ?? 0,
      },
    };
  }

  reset(): void {
    this.data = [];
    this.lastIndividualResults = new Map();
    for (const indicator of this.indicators.values()) {
      indicator.reset();
    }
  }

  getIndividualResults(): Map<string, IndicatorResult | null> {
    if (this.lastIndividualResults.size > 0) return this.lastIndividualResults;
    const results = new Map<string, IndicatorResult | null>();
    for (const [name, indicator] of this.indicators.entries()) {
      results.set(name, indicator.calculate());
    }
    return results;
  }
}
