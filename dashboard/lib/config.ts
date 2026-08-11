/**
 * Centralized dashboard configuration.
 * All thresholds, limits, intervals, and defaults in one place.
 * Override via NEXT_PUBLIC_ environment variables where noted.
 */

function envInt(key: string, fallback: number): number {
  if (typeof window === 'undefined') {
    const v = process.env[key]
    return v ? parseInt(v, 10) : fallback
  }
  const v = (process.env as Record<string, string | undefined>)[key]
  return v ? parseInt(v, 10) : fallback
}

function envFloat(key: string, fallback: number): number {
  if (typeof window === 'undefined') {
    const v = process.env[key]
    return v ? parseFloat(v) : fallback
  }
  const v = (process.env as Record<string, string | undefined>)[key]
  return v ? parseFloat(v) : fallback
}

function envStr(key: string, fallback: string): string {
  if (typeof window === 'undefined') {
    return process.env[key] || fallback
  }
  return (process.env as Record<string, string | undefined>)[key] || fallback
}

// ---------- Network / API ----------
// Direct process.env references so Next.js can inline at build time

export const API_PORT = parseInt(process.env.NEXT_PUBLIC_API_PORT ?? '8080', 10) || 8080

export const API_BASE_URL_OVERRIDE = process.env.NEXT_PUBLIC_API_URL ?? ''

export const API_TIMEOUT_MS = parseInt(process.env.NEXT_PUBLIC_API_TIMEOUT_MS ?? '15000', 10) || 15000

export const WATCHLIST_API_TIMEOUT_MS = parseInt(process.env.NEXT_PUBLIC_WATCHLIST_API_TIMEOUT_MS ?? '30000', 10) || 30000

export const WS_RECONNECT_INTERVAL_MS = parseInt(process.env.NEXT_PUBLIC_WS_RECONNECT_MS ?? '5000', 10) || 5000

export const EXPLORER_BASE_URL = process.env.NEXT_PUBLIC_EXPLORER_URL ?? 'https://solscan.io'

export const DEXSCREENER_BASE_URL = 'https://dexscreener.com/solana'

// ---------- Polling Intervals ----------

export const POLL = {
  wallet: 10000,
  stats: 5000,
  positions: 5000,
  logs: 5000,
  watchlist: 30000,
  trades: 15000,
  portfolio: 60000,
  pnlChart: 30000,
  winLoss: 10000,
  fees: 60000,
}

// ---------- Retry ----------

export const RETRY = {
  count: 3,
  maxDelayMs: 30000,
  baseDelayMs: 1000,
}

// ---------- Display Limits ----------

export const LIMITS = {
  watchlistDisplay: 8,
  watchlistApiLimit: 8,
  logsDefault: 100,
  tradesPageSize: 20,
  tradesApiDefault: 50,
  notificationsMax: 10,
  maxPositionsFallback: 10,
}

// ---------- Trading Defaults ----------

export const TRADING = {
  defaultAmountUsd: '10',
  defaultSlippage: '1',
  maxSlippage: 50,
  slippagePresets: [0.5, 1, 2],
  defaultStopLossPlaceholder: '5.0',
  defaultTakeProfitPlaceholder: '10.0',
  maxStopLoss: 100,
  maxTakeProfit: 1000,
  closeSlippage: 1.0,
  successToastMs: 5000,
}

// ---------- Risk Thresholds ----------

export const RISK = {
  rsiOversold: 30,
  rsiOverbought: 70,

  maxDrawdownPercent: 15,

  drawdownWarning: 0.5,
  drawdownCritical: 0.8,

  winRateGreen: 50,
  winRateYellow: 35,
  winRateRed: 25,

  positionUtilWarning: 60,
  positionUtilCritical: 90,

  stopDistanceRed: 2,
  stopDistanceYellow: 5,

  winRateColorThreshold: 0.5,
}

// ---------- Number Formatting ----------

export const FORMAT = {
  millionThreshold: 1_000_000,
  thousandThreshold: 1_000,
}

// Helper: format large numbers
export function formatLargeNumber(num: number): string {
  if (num >= FORMAT.millionThreshold) return `$${(num / FORMAT.millionThreshold).toFixed(2)}M`
  if (num >= FORMAT.thousandThreshold) return `$${(num / FORMAT.thousandThreshold).toFixed(2)}K`
  return `$${(num ?? 0).toFixed(2)}`
}

// Helper: format price adaptively
export function formatPrice(price: number): string {
  if (price <= 0) return '--'
  if (price < 0.0001) return `$${price.toExponential(2)}`
  if (price < 0.01) return `$${price.toFixed(6)}`
  if (price < 1) return `$${price.toFixed(4)}`
  return `$${price.toFixed(2)}`
}

// Helper: build API base URL dynamically
export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') {
    return API_BASE_URL_OVERRIDE || `http://localhost:${API_PORT}`
  }
  if (API_BASE_URL_OVERRIDE) return API_BASE_URL_OVERRIDE
  const protocol = window.location.protocol
  const hostname = window.location.hostname
  return `${protocol}//${hostname}:${API_PORT}`
}

// Helper: build WS URL dynamically
export function getWsUrl(): string {
  if (typeof window === 'undefined') return `ws://localhost:${API_PORT}/ws`
  const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const hostname = window.location.hostname
  return `${wsProtocol}//${hostname}:${API_PORT}/ws`
}

// Helper: retry delay calculator
export function retryDelay(attemptIndex: number): number {
  return Math.min(RETRY.baseDelayMs * 2 ** attemptIndex, RETRY.maxDelayMs)
}

// Helper: explorer URLs
export function explorerAccountUrl(address: string): string {
  return `${EXPLORER_BASE_URL}/account/${address}`
}

export function explorerTokenUrl(mintOrSymbol: string): string {
  return `${EXPLORER_BASE_URL}/token/${mintOrSymbol}`
}

export function dexscreenerUrl(address: string): string {
  return `${DEXSCREENER_BASE_URL}/${address}`
}
