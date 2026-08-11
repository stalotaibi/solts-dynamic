export enum Signal {
  BUY = 1,
  HOLD = 0,
  SELL = -1,
}

export interface IndicatorResult {
  signal: Signal;
  strength: number;
  value: number;
  confidence: number;
  metadata?: Record<string, unknown>;
}

export interface PriceData {
  price: number;
  timestamp: number;
  volume?: number;
  /** OHLCV high — used for true range ATR when available */
  high?: number;
  /** OHLCV low — used for true range ATR when available */
  low?: number;
}

export abstract class Indicator {
  protected name: string;
  protected params: Record<string, unknown>;
  protected data: PriceData[] = [];
  protected maxDataPoints: number = 1000;

  constructor(name: string, params: Record<string, unknown> = {}) {
    this.name = name;
    this.params = params;
  }

  getName(): string {
    return this.name;
  }

  getParams(): Record<string, unknown> {
    return { ...this.params };
  }

  updateParams(params: Partial<Record<string, unknown>>): void {
    this.params = { ...this.params, ...params };
    this.data = [];
  }

  addDataPoint(data: PriceData): void {
    this.data.push(data);
    if (this.data.length > this.maxDataPoints) {
      this.data.shift();
    }
  }

  addDataPoints(dataPoints: PriceData[]): void {
    dataPoints.forEach((point) => this.addDataPoint(point));
  }

  getData(): PriceData[] {
    return [...this.data];
  }

  /**
   * Replace internal series with the given data (e.g. for per-symbol analysis).
   * Used when evaluating multiple candidates; data is trimmed to maxDataPoints.
   */
  setData(data: PriceData[]): void {
    this.data =
      data.length > this.maxDataPoints ? data.slice(-this.maxDataPoints) : [...data];
  }

  clearData(): void {
    this.data = [];
  }

  hasEnoughData(): boolean {
    return this.data.length >= this.getMinDataPoints();
  }

  abstract getMinDataPoints(): number;
  abstract calculate(): IndicatorResult | null;
  abstract reset(): void;
}
