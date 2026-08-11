/**
 * Token discovery: returns candidate tokens from multiple sources.
 * Supports: watchlist, topGainers, newPairs, earlyMovers (new pairs + volume).
 * Includes liquidity filtering, token age filtering, and graduation checks.
 */

import type { MarketConfig } from '../core/config.js';
import { logger } from '../utils/logger.js';

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const BIRDEYE_TOKENLIST_URL = 'https://public-api.birdeye.so/defi/tokenlist';
const BIRDEYE_TOKEN_CREATION_URL = 'https://public-api.birdeye.so/defi/token_creation_info';
const DEXSCREENER_PROFILES_URL = 'https://api.dexscreener.com/token-profiles/latest/v1';
const DEXSCREENER_TOKEN_PAIRS = (chain: string, address: string) =>
  `https://api.dexscreener.com/token-pairs/v1/${chain}/${address}`;

// DEX IDs that Jupiter can actually route through
const JUPITER_COMPATIBLE_DEXES = new Set(['raydium', 'meteora', 'orca', 'lifinity', 'phoenix']);

export interface Candidate {
  symbol: string;
  address: string;
  pairCreatedAt?: number;
  liquidityUsd?: number;
  volume24h?: number;
  priceChange1h?: number;
  priceChange24h?: number;
  /** Whether the token has a pool on a Jupiter-compatible DEX (Raydium/Meteora/Orca) */
  graduated?: boolean;
}

function isAddressLike(s: string): boolean {
  return s.length >= 32 && !s.includes(' ');
}

interface DexScreenerPair {
  chainId: string;
  dexId?: string;
  baseToken: { address: string; symbol: string };
  priceChange?: { h1?: number; h24?: number };
  pairCreatedAt?: number;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
}

// --------------- Source: Birdeye tokenlist ---------------

const ENRICHMENT_DELAY_MS = 200;

function checkGraduated(pairs: DexScreenerPair[]): boolean {
  return pairs.some((p) => p.dexId != null && JUPITER_COMPATIBLE_DEXES.has(p.dexId));
}

function selectBestPair(pairs: DexScreenerPair[]): DexScreenerPair | undefined {
  const compatible = pairs.filter(
    (p) => p.dexId != null && JUPITER_COMPATIBLE_DEXES.has(p.dexId) && p.liquidity?.usd != null
  );
  return (compatible.length > 0 ? compatible : pairs.filter((p) => p.liquidity?.usd != null))
    .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0] ?? pairs[0];
}

async function enrichCandidatesWithDexScreener(candidates: Candidate[]): Promise<Candidate[]> {
  const enriched: Candidate[] = [];
  for (const candidate of candidates) {
    try {
      const res = await fetch(DEXSCREENER_TOKEN_PAIRS('solana', candidate.address), {
        headers: { accept: 'application/json' },
      });
      if (!res.ok) {
        enriched.push(candidate);
        continue;
      }
      const pairs = (await res.json()) as DexScreenerPair[];
      if (!Array.isArray(pairs) || pairs.length === 0) {
        enriched.push(candidate);
        continue;
      }

      const graduated = checkGraduated(pairs);

      const best = selectBestPair(pairs);

      enriched.push({
        symbol: candidate.symbol,
        address: candidate.address,
        pairCreatedAt: best?.pairCreatedAt ?? candidate.pairCreatedAt,
        liquidityUsd: best?.liquidity?.usd ?? candidate.liquidityUsd,
        volume24h: best?.volume?.h24 ?? candidate.volume24h,
        priceChange1h: best?.priceChange?.h1 ?? candidate.priceChange1h,
        priceChange24h: best?.priceChange?.h24 ?? candidate.priceChange24h,
        graduated,
      });
    } catch {
      enriched.push(candidate);
    }
    if (candidates.length > 1) {
      await new Promise((r) => setTimeout(r, ENRICHMENT_DELAY_MS));
    }
  }
  return enriched;
}

async function enrichWithPairData(profiles: { tokenAddress: string }[]): Promise<Candidate[]> {
  const results: Candidate[] = [];
  for (const profile of profiles) {
    try {
      const res = await fetch(DEXSCREENER_TOKEN_PAIRS('solana', profile.tokenAddress), {
        headers: { accept: 'application/json' },
      });
      if (!res.ok) continue;
      const pairs = (await res.json()) as DexScreenerPair[];
      if (!Array.isArray(pairs) || pairs.length === 0) continue;

      const graduated = checkGraduated(pairs);

      const best = selectBestPair(pairs);
      if (!best?.baseToken) continue;

      results.push({
        symbol: best.baseToken.symbol,
        address: best.baseToken.address,
        pairCreatedAt: best.pairCreatedAt,
        liquidityUsd: best.liquidity?.usd,
        volume24h: best.volume?.h24,
        priceChange1h: best.priceChange?.h1,
        priceChange24h: best.priceChange?.h24,
        graduated,
      });
    } catch {
      // skip
    }
  }
  return results;
}

// --------------- Source: Birdeye top movers (by real volume) ---------------

interface BirdeyeToken {
  address: string;
  symbol?: string;
  v24hChangePercent?: number;
  v24hUSD?: number;
  liquidity?: number;
  mc?: number;
}

async function fetchTopGainersBirdeye(limit: number): Promise<Candidate[]> {
  const apiKey = process.env.BIRDEYE_API_KEY?.trim();
  if (!apiKey) return [];

  const url = new URL(BIRDEYE_TOKENLIST_URL);
  // Sort by real 24h volume to get tokens with actual trading activity
  url.searchParams.set('sort_by', 'v24hUSD');
  url.searchParams.set('sort_type', 'desc');
  url.searchParams.set('offset', '0');
  // Fetch extra because we filter aggressively
  url.searchParams.set('limit', String(Math.min(limit * 5, 50)));

  const res = await fetch(url.toString(), {
    headers: { 'X-API-KEY': apiKey, 'x-chain': 'solana', accept: 'application/json' },
  });
  if (!res.ok) return [];

  const json = (await res.json()) as {
    data?: { tokens?: BirdeyeToken[] };
  };
  const tokens = json?.data?.tokens ?? [];
  if (!Array.isArray(tokens)) return [];

  // Filter: must have positive price change AND real volume
  const movers = tokens.filter((t) => {
    const change = t.v24hChangePercent ?? 0;
    const vol = t.v24hUSD ?? 0;
    const liq = t.liquidity ?? 0;
    // Require: positive price movement, minimum $10k volume, minimum $5k liquidity
    if (change <= 5) return false;
    if (vol < 10_000) return false;
    if (liq < 5_000) return false;
    // Skip stablecoins and major tokens (we want mid/small-cap movers)
    const sym = (t.symbol ?? '').toUpperCase();
    if (['SOL', 'USDC', 'USDT', 'WETH', 'WSOL', 'RAY', 'JUP', 'BONK'].includes(sym)) return false;
    return true;
  });

  const basicCandidates = movers.slice(0, limit).map((t) => ({
    symbol: t.symbol ?? t.address.slice(0, 8),
    address: t.address,
  }));

  return enrichCandidatesWithDexScreener(basicCandidates);
}

// --------------- Source: DexScreener profiles ---------------

async function fetchDexScreenerSolanaProfiles(limit: number): Promise<{ tokenAddress: string }[]> {
  const profilesRes = await fetch(DEXSCREENER_PROFILES_URL, {
    headers: { accept: 'application/json' },
  });
  if (!profilesRes.ok) return [];
  const profiles = (await profilesRes.json()) as { chainId: string; tokenAddress: string }[];
  return profiles.filter((p) => p.chainId === 'solana').slice(0, limit);
}

async function fetchTopGainersDexScreener(limit: number): Promise<Candidate[]> {
  const profiles = await fetchDexScreenerSolanaProfiles(limit);
  const enriched = await enrichWithPairData(profiles);
  enriched.sort((a, b) => (b.priceChange24h ?? 0) - (a.priceChange24h ?? 0));
  return enriched.slice(0, limit);
}

// --------------- Source: new pairs ---------------

async function fetchNewPairsFromUrl(url: string, limit: number): Promise<Candidate[]> {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) return [];
  const data = (await res.json()) as unknown;
  if (!Array.isArray(data)) return [];
  const list = data as { symbol?: string; address?: string; pairCreatedAt?: number }[];
  return list
    .filter((t) => t.address || t.symbol)
    .slice(0, limit)
    .map((t) => ({
      symbol: t.symbol ?? String(t.address).slice(0, 8),
      address: t.address ?? t.symbol ?? '',
      pairCreatedAt: t.pairCreatedAt,
    }));
}

async function fetchNewPairsDexScreener(limit: number): Promise<Candidate[]> {
  const profiles = await fetchDexScreenerSolanaProfiles(Math.max(limit, 30));
  const enriched = await enrichWithPairData(profiles);
  enriched.sort((a, b) => (b.pairCreatedAt ?? 0) - (a.pairCreatedAt ?? 0));
  return enriched.slice(0, limit);
}

// --------------- Source: earlyMovers (new pairs + volume) ---------------

async function fetchEarlyMovers(limit: number, maxAgeSeconds: number): Promise<Candidate[]> {
  const profiles = await fetchDexScreenerSolanaProfiles(Math.max(limit * 3, 60));
  const enriched = await enrichWithPairData(profiles);

  const now = Date.now();
  const maxAgeMs = maxAgeSeconds * 1000;

  const young = enriched.filter((c) => {
    if (c.pairCreatedAt == null) return false;
    return (now - c.pairCreatedAt) <= maxAgeMs;
  });

  young.sort((a, b) => (b.volume24h ?? 0) - (a.volume24h ?? 0));
  return young.slice(0, limit);
}

// --------------- Watchlist ---------------

function watchlistToCandidates(watchlist: string[]): Candidate[] {
  return watchlist.map((entry) => {
    const trimmed = entry.trim();
    if (!trimmed) return { symbol: 'SOL', address: SOL_MINT };
    if (trimmed.toUpperCase() === 'SOL') return { symbol: 'SOL', address: SOL_MINT };
    if (isAddressLike(trimmed)) return { symbol: trimmed.slice(0, 8), address: trimmed };
    return { symbol: trimmed, address: '' };
  });
}

// --------------- Age filtering ---------------

async function getCreationTimeBirdeye(address: string): Promise<number | undefined> {
  const apiKey = process.env.BIRDEYE_API_KEY?.trim();
  if (!apiKey || address === SOL_MINT) return undefined;
  try {
    const url = `${BIRDEYE_TOKEN_CREATION_URL}?address=${encodeURIComponent(address)}`;
    const res = await fetch(url, {
      headers: { 'X-API-KEY': apiKey, 'x-chain': 'solana', accept: 'application/json' },
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { data?: { create_time?: number } };
    const t = data?.data?.create_time;
    return typeof t === 'number' ? t * 1000 : undefined;
  } catch {
    return undefined;
  }
}

async function filterCandidatesByAge(
  candidates: Candidate[],
  config: MarketConfig
): Promise<Candidate[]> {
  const min = config.minTokenAgeSeconds;
  const max = config.maxTokenAgeSeconds;
  if (min == null && max == null) return candidates;

  const now = Date.now();
  const result: Candidate[] = [];

  for (const c of candidates) {
    let createdMs: number | undefined = c.pairCreatedAt;
    if (createdMs == null && (min != null || max != null)) {
      createdMs = (await getCreationTimeBirdeye(c.address)) ?? undefined;
      if (createdMs != null) c.pairCreatedAt = createdMs;
    }
    if (createdMs == null) { result.push(c); continue; }
    const ageSeconds = (now - createdMs) / 1000;
    if (min != null && ageSeconds < min) continue;
    if (max != null && ageSeconds > max) continue;
    result.push(c);
  }
  return result;
}

// --------------- Token quality filter ---------------

const TOKEN_NAME_BLOCKLIST = [
  'penis', 'dick', 'cum', 'sex', 'onlyfans', 'elon', 'pepe', 'wojak', 'bonk',
  'doge', 'shiba', 'scam', 'rug', 'honeypot', 'fake', 'ponzi',
  'nigga', 'fart', 'poop', 'shit',
];

const MIN_VOLUME_USD = 5_000;

function filterByTokenQuality(candidates: Candidate[]): Candidate[] {
  return candidates.filter((c) => {
    const name = (c.symbol ?? '').toLowerCase();
    const hasBlockedPattern = TOKEN_NAME_BLOCKLIST.some((p) => name.includes(p));
    if (hasBlockedPattern) return false;

    if (c.volume24h != null && c.volume24h < MIN_VOLUME_USD) return false;
    return true;
  });
}

// --------------- Graduation filter ---------------

function filterByGraduation(candidates: Candidate[]): Candidate[] {
  const before = candidates.length;
  const result = candidates.filter((c) => {
    if (c.address === SOL_MINT) return true;
    // If graduation status is known, enforce it
    if (c.graduated === false) return false;
    // If unknown (not enriched), let it through — Jupiter pre-check will catch it later
    return true;
  });
  const dropped = before - result.length;
  if (dropped > 0) {
    logger.info('Graduation filter dropped ungraduated tokens', { dropped, remaining: result.length });
  }
  return result;
}

// --------------- Liquidity filter ---------------

function filterByLiquidity(candidates: Candidate[], minLiquidityUsd: number): Candidate[] {
  return candidates.filter((c) => {
    if (c.liquidityUsd == null) return true;
    return c.liquidityUsd >= minLiquidityUsd;
  });
}

// --------------- Multi-source merge ---------------

function deduplicateByAddress(candidates: Candidate[]): Candidate[] {
  const seen = new Map<string, Candidate>();
  for (const c of candidates) {
    const existing = seen.get(c.address);
    if (!existing || (c.volume24h ?? 0) > (existing.volume24h ?? 0)) {
      seen.set(c.address, c);
    }
  }
  return Array.from(seen.values());
}

async function fetchMultiSource(config: MarketConfig, watchlistOverride?: string[]): Promise<Candidate[]> {
  const perSource = Math.ceil((config.topGainersCount ?? 20) / 3);
  const maxAge = config.maxTokenAgeSeconds ?? 3600;

  const [earlyMovers, topGainers, watchlistCandidates] = await Promise.all([
    fetchEarlyMovers(perSource, maxAge).catch(() => [] as Candidate[]),
    fetchTopGainersBirdeye(perSource)
      .then((r) => (r.length > 0 ? r : fetchTopGainersDexScreener(perSource)))
      .catch(() => [] as Candidate[]),
    Promise.resolve(
      watchlistToCandidates(watchlistOverride ?? config.watchlist ?? []).slice(0, perSource)
    ),
  ]);

  const merged = [...earlyMovers, ...topGainers, ...watchlistCandidates];
  return deduplicateByAddress(merged);
}

// --------------- Jupiter tradability pre-check ---------------

const JUPITER_QUOTE_URL = 'https://lite-api.jup.ag/swap/v1/quote';
const JUPITER_CHECK_DELAY_MS = 300;

const jupiterTradeabilityCache = new Map<string, { tradeable: boolean; expiresAt: number }>();
const JUPITER_CACHE_TTL_MS = 4 * 60 * 60 * 1000;

async function isJupiterTradeable(address: string): Promise<boolean> {
  if (address === SOL_MINT) return false;

  const cached = jupiterTradeabilityCache.get(address);
  if (cached && Date.now() < cached.expiresAt) return cached.tradeable;

  try {
    const url = `${JUPITER_QUOTE_URL}?inputMint=${SOL_MINT}&outputMint=${encodeURIComponent(address)}&amount=10000000&slippageBps=50&swapMode=ExactIn`;
    const headers: Record<string, string> = { accept: 'application/json' };
    const apiKey = process.env.JUPITER_API_KEY?.trim();
    if (apiKey) headers['x-api-key'] = apiKey;

    const res = await fetch(url, { headers });
    const data = res.ok ? (await res.json()) as { errorCode?: string; routePlan?: unknown[] } : null;
    const tradeable = res.ok && data != null && !data.errorCode;

    jupiterTradeabilityCache.set(address, { tradeable, expiresAt: Date.now() + JUPITER_CACHE_TTL_MS });
    return tradeable;
  } catch {
    return false;
  }
}

export async function filterByJupiterTradability(candidates: Candidate[]): Promise<Candidate[]> {
  const result: Candidate[] = [];
  for (const c of candidates) {
    const tradeable = await isJupiterTradeable(c.address);
    if (tradeable) {
      result.push(c);
    }
    if (candidates.length > 1) {
      await new Promise((r) => setTimeout(r, JUPITER_CHECK_DELAY_MS));
    }
  }
  return result;
}

// --------------- Main export ---------------

export async function getCandidates(
  config: MarketConfig,
  watchlistOverride?: string[]
): Promise<Candidate[]> {
  const limit = Math.min(config.topGainersCount ?? 20, 50);
  let candidates: Candidate[] = [];

  const source = config.scanSource ?? (config.useTopGainers ? 'topGainers' : 'watchlist');
  const effectiveWatchlist = watchlistOverride ?? config.watchlist ?? [];

  if (source === 'earlyMovers') {
    candidates = await fetchMultiSource(config, watchlistOverride);
  } else if (source === 'newPairs') {
    if (config.newPairsUrl) {
      candidates = await fetchNewPairsFromUrl(config.newPairsUrl, limit);
    } else {
      candidates = await fetchNewPairsDexScreener(limit);
    }
  } else if (source === 'topGainers' || config.useTopGainers) {
    const fromBirdeye = await fetchTopGainersBirdeye(limit);
    if (fromBirdeye.length > 0) candidates = fromBirdeye;
    else candidates = await fetchTopGainersDexScreener(limit);
  } else if (effectiveWatchlist.length > 0) {
    candidates = watchlistToCandidates(effectiveWatchlist);
  }

  if (candidates.length === 0) {
    const defaultPair = config.defaultPair || 'SOL';
    const address = defaultPair.toUpperCase() === 'SOL' ? SOL_MINT : defaultPair;
    candidates = [{ symbol: defaultPair, address }];
  }

  // Liquidity filter
  const minLiq = config.minLiquidityUsd ?? 0;
  if (minLiq > 0) {
    candidates = filterByLiquidity(candidates, minLiq);
  }

  // Graduation filter: drop tokens that only have pumpswap pools (not tradeable on Jupiter)
  candidates = filterByGraduation(candidates);

  // Token quality filter (scam/meme names, low volume)
  candidates = filterByTokenQuality(candidates);

  // Age filter
  return filterCandidatesByAge(candidates, config);
}
