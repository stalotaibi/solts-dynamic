/**
 * Historical OHLCV backfill for indicators. Fetches recent candles from Birdeye
 * and returns PriceData[] so the bot can warm up series without waiting for many live ticks.
 */

import type { PriceData } from '../indicators/base.js';

const BIRDEYE_OHLCV_URL = 'https://public-api.birdeye.so/defi/ohlcv';
const DEFAULT_LIMIT = 100;
const DEFAULT_INTERVAL = '1m';
const DELAY_BETWEEN_SYMBOLS_MS = 300;

interface BirdeyeOhlcvItem {
  c: number;
  o: number;
  h: number;
  l: number;
  v: number;
  unixTime: number;
}

interface BirdeyeOhlcvResponse {
  data?: { items?: BirdeyeOhlcvItem[] };
  items?: BirdeyeOhlcvItem[];
}

export interface BackfillOptions {
  /** Max number of candles to fetch (capped by API, e.g. 1000) */
  limit?: number;
  /** Interval: 1m, 3m, 5m, 15m, 30m, 1H, etc. */
  interval?: string;
  /** Delay in ms between backfill requests when fetching multiple symbols */
  delayBetweenSymbolsMs?: number;
}

function parseIntervalToSeconds(interval: string): number {
  const match = interval.match(/^(\d+)([mHDWM])$/);
  if (!match) return 60;
  const num = parseInt(match[1], 10);
  switch (match[2]) {
    case 'm': return num * 60;
    case 'H': return num * 3600;
    case 'D': return num * 86400;
    case 'W': return num * 604800;
    case 'M': return num * 2592000;
    default: return 60;
  }
}

/**
 * Fetch OHLCV for a token from Birdeye and return as PriceData[] (close price + timestamp in ms).
 * Requires BIRDEYE_API_KEY. Returns [] if no key or on error.
 */
export async function fetchOhlcvBackfill(
  addressOrSymbol: string,
  options: BackfillOptions = {}
): Promise<PriceData[]> {
  const apiKey = process.env.BIRDEYE_API_KEY?.trim();
  if (!apiKey) return [];

  const limit = Math.min(options.limit ?? DEFAULT_LIMIT, 1000);
  const interval = options.interval ?? DEFAULT_INTERVAL;

  const timeTo = Math.floor(Date.now() / 1000);
  const intervalSeconds = parseIntervalToSeconds(interval);
  const timeFrom = timeTo - limit * intervalSeconds;

  const url = new URL(BIRDEYE_OHLCV_URL);
  // If not a full address, try resolving via DexScreener first
  let resolvedAddress = addressOrSymbol;
  if (addressOrSymbol.length < 32) {
    try {
      const searchRes = await fetch(`https://api.dexscreener.com/latest/dex/search/?q=${encodeURIComponent(addressOrSymbol)}`);
      if (searchRes.ok) {
        const searchData = (await searchRes.json()) as { pairs?: { baseToken?: { address?: string } }[] };
        const pair = searchData?.pairs?.[0];
        if (pair?.baseToken?.address) {
          resolvedAddress = pair.baseToken.address;
        }
      }
    } catch { /* fallback to symbol */ }
    if (resolvedAddress.length < 32) return [];
  }
  url.searchParams.set('address', resolvedAddress);
  url.searchParams.set('type', interval);
  url.searchParams.set('time_from', String(timeFrom));
  url.searchParams.set('time_to', String(timeTo));

  try {
    const res = await fetch(url.toString(), {
      headers: { 'X-API-KEY': apiKey, 'x-chain': 'solana', accept: 'application/json' },
    });
    if (!res.ok) return [];

    const json = (await res.json()) as BirdeyeOhlcvResponse;
    const items = json?.data?.items ?? json?.items ?? [];
    if (!Array.isArray(items)) return [];

    return items
      .filter((item) => item?.c != null && item?.unixTime != null)
      .map((item) => ({
        price: item.c,
        timestamp: item.unixTime * 1000,
        volume: item.v,
        high: item.h,
        low: item.l,
      }))
      .sort((a, b) => a.timestamp - b.timestamp);
  } catch {
    return [];
  }
}

/**
 * Backfill multiple symbols with throttling. Returns a map symbol -> PriceData[].
 * Use delayBetweenSymbolsMs to avoid rate limits (default 300ms).
 */
export async function backfillSymbols(
  symbolsAndAddresses: { symbol: string; address: string }[],
  options: BackfillOptions = {}
): Promise<Map<string, PriceData[]>> {
  const result = new Map<string, PriceData[]>();
  const delay = options.delayBetweenSymbolsMs ?? DELAY_BETWEEN_SYMBOLS_MS;

  for (const { symbol, address } of symbolsAndAddresses) {
    const key = address.length >= 32 ? address : symbol;
    const data = await fetchOhlcvBackfill(key, options);
    if (data.length > 0) {
      result.set(symbol, data);
    }
    if (delay > 0 && symbolsAndAddresses.length > 1) {
      await new Promise((r) => setTimeout(r, delay));
    }
  }

  return result;
}
