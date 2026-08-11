// Trading Bot API Types

export interface TokenBalance {
  symbol: string;
  name?: string;
  balance: number;
  usd_value: number;
  price: number;
  mint?: string;
  price_change_24h?: number;
  logo_uri?: string;
}

export interface WalletData {
  address: string;
  sol_balance: number;
  sol_usd: number;
  usdc_balance: number;
  tokens: TokenBalance[];
  total_usd: number;
}

export interface Position {
  symbol: string;
  name: string;
  entry_price: number;
  current_price: number;
  amount_usd: number;
  pnl_percent: number;
  pnl_usd: number;
  entry_time: string;
  duration: string;
  stop_loss: number;
  is_trailing: boolean;
  highest_price?: number;
  rsi?: number;
  database_id?: number;
  is_active_trade?: boolean;
}

export interface Trade {
  id: number;
  timestamp: string;
  type: 'BUY' | 'SELL';
  symbol: string;
  mint?: string;
  signature?: string;
  entry_price: number;
  exit_price: number;
  amount_usd: number;
  amount_tokens: number;
  total_fees_usd: number;
  gross_profit_usd: number;
  net_profit_usd: number;
  profit_percent: number;
  position_id?: number;
  duration_seconds?: number;
  exit_reason?: string;
  rsi_at_entry?: number;
  rsi_at_exit?: number;
}

export interface BotStats {
  uptime: string;
  uptime_seconds: number;
  total_trades: number;
  win_count: number;
  loss_count: number;
  win_rate: number;
  active_positions: number;
  max_positions: number;
  poll_interval: number;
  tokens_monitored: number;
}

export interface TokenMonitor {
  symbol: string;
  name: string;
  mint: string;
  current_price: number;
  rsi: number;
  price_change_24h?: number;
  volatility: 'low' | 'medium' | 'high';
  priority: number;
  last_update: string;
}

export interface LogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'success';
  message: string;
  symbol?: string;
  details?: Record<string, any>;
}

export interface DashboardData {
  wallet: WalletData;
  stats: BotStats;
  positions: Position[];
  recent_trades: Trade[];
  tokens: TokenMonitor[];
  logs: LogEntry[];
  sol_price: number;
  last_updated: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  timestamp: string;
}

// Configuration types
export interface BotConfig {
  max_positions: number;
  trade_amount: number;
  stop_loss_percent: number;
  trailing_stop_percent: number;
  breakeven_threshold: number;
  rsi_oversold: number;
  rsi_overbought: number;
  poll_interval: number;
}

// Chart data types
export interface PriceDataPoint {
  timestamp: string;
  price: number;
  rsi?: number;
}

export interface PerformanceDataPoint {
  date: string;
  total_value: number;
  pnl: number;
}

// Wallet API Response Types
export interface WalletApiResponse {
  address?: string;
  tokens: Array<{
    symbol: string;
    name: string;
    mint: string;
    balance: number;
    price: number;
    value_usd: number;
    price_change_24h?: number;
    logo_uri?: string;
  }>;
  total_usd: number;
  total_sol: number;
  sol_price: number;
  initial_balance_usd?: number;
  initial_balance_sol?: number;
  total_pnl_usd?: number;
  total_pnl_sol?: number;
  total_pnl_percent?: number;
  timestamp: string;
}

export interface PortfolioSnapshot {
  timestamp: string;
  total_value_usd: number;
  sol_balance: number;
  usdc_balance: number;
  cumulative_pnl_usd: number;
  total_trades: number;
  win_count: number;
  loss_count: number;
}

export interface PortfolioHistoryResponse {
  snapshots: PortfolioSnapshot[];
  period: string;
  data_points: number;
}

// Watchlist Types
export interface WatchlistToken {
  address: string;
  symbol: string;
  name: string;
  price: number;
  price_change: number;
  volume_24h: number;
  liquidity: number;
  timeframe: string;
  last_updated: string;
  market_cap_rank?: number;
}

export interface WatchlistResponse {
  tokens: WatchlistToken[];
  total_tokens: number;
  stats: Record<string, number>;
  last_update: string;
  updated_at: string;
}
