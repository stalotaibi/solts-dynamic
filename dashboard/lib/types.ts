import type { WatchlistToken } from '@/types';

// WebSocket message types
export type WebSocketMessageType =
  | 'price_update'
  | 'trade_update'
  | 'position_update'
  | 'alert'
  | 'watchlist_update'
  | 'connection_status';

// WebSocket message structure
export interface WebSocketMessage {
  type: WebSocketMessageType;
  timestamp: string;
  data: any;
}

// Price update data
export interface PriceUpdateData {
  token_address: string;
  token_symbol: string;
  price: number;
  price_change: number;
  volume: number;
  timeframe: string;
  timestamp?: string;
}

// Trade update data
export interface TradeUpdateData {
  trade_id: string;
  token_address: string;
  token_symbol: string;
  type: 'buy' | 'sell';
  amount: number;
  price: number;
  status: 'pending' | 'executed' | 'failed';
  tx_hash?: string;
}

// Position update data
export interface PositionUpdateData {
  position_id: string;
  token_address: string;
  token_symbol: string;
  type: 'opened' | 'updated' | 'closed';
  amount: number;
  entry_price: number;
  current_price: number;
  pnl: number;
  pnl_percent: number;
}

// Alert data
export interface AlertData {
  level: 'info' | 'warning' | 'error' | 'success';
  title: string;
  message: string;
  token_symbol?: string;
  price?: number;
}

// Watchlist stats
export interface WatchlistStats {
  total_tokens: number;
  [key: string]: number;
}

// Watchlist update data
export interface WatchlistUpdateData {
  tokens: WatchlistToken[];
  stats: WatchlistStats;
}