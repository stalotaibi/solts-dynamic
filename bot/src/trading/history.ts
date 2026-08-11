/**
 * In-memory trade history store with file persistence.
 * Records executed trades for API access and dashboard display.
 * Persists to data/trades.json (JSONL) for durability across restarts.
 */

import { appendFileSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join } from 'path';

export interface TradeRecord {
  id: string;
  timestamp: number;
  symbol: string;
  address?: string;
  side: 'BUY' | 'SELL';
  size: number;
  price: number;
  totalValue: number;
  pnl?: number;
  pnlPercent?: number;
  signature?: string;
  reason?: string;
  partial?: boolean;
}

export interface TradeHistoryStats {
  totalTrades: number;
  buyCount: number;
  sellCount: number;
  winCount: number;
  lossCount: number;
  winRate: number;
  totalPnl: number;
  averagePnl: number;
}

const DEFAULT_MAX_TRADES = 500;
const DEFAULT_TRADES_FILE = 'data/trades.jsonl';

export class TradeHistory {
  private trades: TradeRecord[] = [];
  private maxTrades: number;
  private tradesPath: string;
  private onTradeAdded?: (record: TradeRecord) => void;

  constructor(maxTrades: number = DEFAULT_MAX_TRADES, tradesPath?: string) {
    this.maxTrades = maxTrades;
    this.tradesPath = tradesPath ?? join(process.cwd(), DEFAULT_TRADES_FILE);
    this.loadFromFile();
  }

  setOnTradeAdded(callback: (record: TradeRecord) => void): void {
    this.onTradeAdded = callback;
  }

  private loadFromFile(): void {
    try {
      if (!existsSync(this.tradesPath)) return;
      const raw = readFileSync(this.tradesPath, 'utf-8');
      const lines = raw.trim().split('\n').filter(Boolean);
      for (const line of lines) {
        try {
          const record = JSON.parse(line) as TradeRecord;
          if (record.id && record.symbol && record.side) {
            this.trades.push(record);
          }
        } catch {
          // skip malformed lines
        }
      }
      if (this.trades.length > this.maxTrades) {
        this.trades = this.trades.slice(-this.maxTrades);
      }
    } catch {
      // file may not exist yet
    }
  }

  private appendToFile(record: TradeRecord): void {
    try {
      const dir = join(this.tradesPath, '..');
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      appendFileSync(this.tradesPath, JSON.stringify(record) + '\n');
    } catch {
      // best-effort persistence
    }
  }

  private rewriteFile(): void {
    try {
      const lines = this.trades.map((t) => JSON.stringify(t)).join('\n') + '\n';
      writeFileSync(this.tradesPath, lines);
    } catch {
      // best-effort
    }
  }

  addTrade(trade: Omit<TradeRecord, 'id' | 'timestamp'>): TradeRecord {
    const record: TradeRecord = {
      ...trade,
      id: `trade_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      timestamp: Date.now(),
    };

    this.trades.push(record);
    this.appendToFile(record);
    this.onTradeAdded?.(record);

    // Trim to max size and rewrite file to prevent unbounded growth
    if (this.trades.length > this.maxTrades) {
      this.trades = this.trades.slice(-this.maxTrades);
      this.rewriteFile();
    }

    return record;
  }

  getTrades(limit?: number): TradeRecord[] {
    const result = [...this.trades].reverse(); // Most recent first
    return limit ? result.slice(0, limit) : result;
  }

  getTradesBySymbol(symbol: string, limit?: number): TradeRecord[] {
    const filtered = this.trades.filter((t) => t.symbol === symbol).reverse();
    return limit ? filtered.slice(0, limit) : filtered;
  }

  getRecentTrades(sinceMs: number): TradeRecord[] {
    const cutoff = Date.now() - sinceMs;
    return this.trades.filter((t) => t.timestamp >= cutoff).reverse();
  }

  getStats(): TradeHistoryStats {
    const sells = this.trades.filter((t) => t.side === 'SELL');
    const wins = sells.filter((t) => (t.pnl ?? 0) > 0);
    const losses = sells.filter((t) => (t.pnl ?? 0) < 0);
    const totalPnl = sells.reduce((sum, t) => sum + (t.pnl ?? 0), 0);

    return {
      totalTrades: this.trades.length,
      buyCount: this.trades.filter((t) => t.side === 'BUY').length,
      sellCount: sells.length,
      winCount: wins.length,
      lossCount: losses.length,
      winRate: sells.length > 0 ? wins.length / sells.length : 0,
      totalPnl,
      averagePnl: sells.length > 0 ? totalPnl / sells.length : 0,
    };
  }

  clear(): void {
    this.trades = [];
    try {
      writeFileSync(this.tradesPath, '');
    } catch {
      // best-effort
    }
  }

  getCount(): number {
    return this.trades.length;
  }
}

// Singleton instance for global access
export const tradeHistory = new TradeHistory();
