/**
 * Per-symbol price history for multi-candidate evaluation.
 * Used so the bot can run indicators on each candidate's series without hardcoding tokens.
 */

import type { PriceData } from '../indicators/base.js';

const DEFAULT_MAX_LENGTH = 100;

export class SeriesStore {
  private series: Map<string, PriceData[]> = new Map();
  private maxLength: number;

  constructor(maxLength: number = DEFAULT_MAX_LENGTH) {
    this.maxLength = maxLength;
  }

  add(symbol: string, point: PriceData): void {
    let list = this.series.get(symbol);
    if (!list) {
      list = [];
      this.series.set(symbol, list);
    }
    list.push(point);
    if (list.length > this.maxLength) {
      list.shift();
    }
  }

  get(symbol: string): PriceData[] {
    return [...(this.series.get(symbol) ?? [])];
  }

  getOrDefault(symbol: string): PriceData[] {
    const list = this.series.get(symbol);
    if (list) return [...list];
    return [];
  }

  hasEnoughData(symbol: string, minPoints: number): boolean {
    const list = this.series.get(symbol);
    return (list?.length ?? 0) >= minPoints;
  }

  /**
   * Merge backfilled OHLCV into existing series. Dedupes by timestamp, sorts by time,
   * keeps most recent up to maxLength. Use when backfilling so indicators see contiguous history.
   */
  mergeBackfill(symbol: string, points: PriceData[]): void {
    if (points.length === 0) return;
    const existing = this.series.get(symbol) ?? [];
    const byTs = new Map<number, PriceData>();
    for (const p of existing) byTs.set(p.timestamp, p);
    for (const p of points) byTs.set(p.timestamp, p);
    const merged = Array.from(byTs.values()).sort((a, b) => a.timestamp - b.timestamp);
    const trimmed = merged.length > this.maxLength ? merged.slice(-this.maxLength) : merged;
    this.series.set(symbol, trimmed);
  }
}
