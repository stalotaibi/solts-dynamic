/**
 * Fetches and prints the top 20 token gainers (last 24h) from Birdeye or DexScreener.
 * Set BIRDEYE_API_KEY in .env for Birdeye (recommended). Get a free key at https://birdeye.so
 */

const BIRDEYE_TRENDING_URL = 'https://public-api.birdeye.so/defi/token_trending';
const DEXSCREENER_PROFILES_URL = 'https://api.dexscreener.com/token-profiles/latest/v1';
const DEXSCREENER_TOKEN_PAIRS = (chain: string, address: string) =>
  `https://api.dexscreener.com/token-pairs/v1/${chain}/${address}`;

const LIMIT = 20;

interface BirdeyeToken {
  address: string;
  symbol?: string;
  name?: string;
  price?: number;
  price_change_24h?: number;
  priceChange24h?: number;
  volume_24h?: number;
  volume24hUSD?: number;
  liquidity?: number;
}

interface BirdeyeResponse {
  data?: { items?: BirdeyeToken[]; tokens?: BirdeyeToken[] };
  items?: BirdeyeToken[];
  tokens?: BirdeyeToken[];
}

interface DexScreenerPair {
  chainId: string;
  baseToken: { address: string; symbol: string; name: string };
  priceUsd?: string;
  priceChange?: { h24?: number };
  liquidity?: { usd?: number };
}

async function fetchTopGainersBirdeye(apiKey: string): Promise<BirdeyeToken[]> {
  const url = new URL(BIRDEYE_TRENDING_URL);
  url.searchParams.set('sort_by', 'price_change_24h');
  url.searchParams.set('sort_type', 'desc');
  url.searchParams.set('offset', '0');
  url.searchParams.set('limit', String(LIMIT));

  const res = await fetch(url.toString(), {
    headers: {
      'X-API-KEY': apiKey,
      'x-chain': 'solana',
      accept: 'application/json',
    },
  });

  if (!res.ok) {
    throw new Error(`Birdeye API ${res.status}: ${await res.text()}`);
  }

  const json = (await res.json()) as BirdeyeResponse;
  const items =
    json?.data?.items ?? json?.data?.tokens ?? json?.items ?? json?.tokens ?? [];
  return Array.isArray(items) ? items.slice(0, LIMIT) : [];
}

async function fetchTopGainersDexScreener(): Promise<
  { symbol: string; name: string; address: string; chainId: string; change24h: number; priceUsd?: string }[]
> {
  const profilesRes = await fetch(DEXSCREENER_PROFILES_URL, {
    headers: { accept: 'application/json' },
  });
  if (!profilesRes.ok) throw new Error(`DexScreener profiles ${profilesRes.status}`);

  const profiles = (await profilesRes.json()) as { chainId: string; tokenAddress: string }[];
  const solanaProfiles = profiles.filter((p) => p.chainId === 'solana').slice(0, 50);

  const pairsWithChange: {
    symbol: string;
    name: string;
    address: string;
    chainId: string;
    change24h: number;
    priceUsd?: string;
  }[] = [];

  for (const profile of solanaProfiles) {
    try {
      const res = await fetch(DEXSCREENER_TOKEN_PAIRS(profile.chainId, profile.tokenAddress), {
        headers: { accept: 'application/json' },
      });
      if (!res.ok) continue;
      const pairs = (await res.json()) as DexScreenerPair[];
      if (!Array.isArray(pairs) || pairs.length === 0) continue;

      const best = pairs
        .filter((p) => p.priceChange?.h24 != null)
        .sort((a, b) => (b.priceChange?.h24 ?? 0) - (a.priceChange?.h24 ?? 0))[0];
      if (!best) continue;

      const change24h = best.priceChange?.h24 ?? 0;
      pairsWithChange.push({
        symbol: best.baseToken.symbol,
        name: best.baseToken.name,
        address: best.baseToken.address,
        chainId: best.chainId,
        change24h,
        priceUsd: best.priceUsd,
      });
    } catch {
      // skip on rate limit or error
    }
  }

  pairsWithChange.sort((a, b) => b.change24h - a.change24h);
  return pairsWithChange.slice(0, LIMIT);
}

function printGainers(
  source: string,
  gainers: { symbol: string; name?: string; address?: string; change24h: number; priceUsd?: string | number }[]
): void {
  console.log(`\n--- Top ${gainers.length} token gainers (last 24h) via ${source} ---\n`);
  gainers.forEach((g, i) => {
    const sym = g.symbol ?? '?';
    const name = g.name ? ` (${g.name})` : '';
    const ch = typeof g.change24h === 'number' ? `${g.change24h >= 0 ? '+' : ''}${g.change24h.toFixed(2)}%` : g.change24h;
    const price = g.priceUsd != null ? ` | $${Number(g.priceUsd).toLocaleString(undefined, { maximumFractionDigits: 8 })}` : '';
    const addr = g.address ? ` | ${g.address}` : '';
    console.log(`${i + 1}. ${sym}${name} | 24h: ${ch}${price}${addr}`);
  });
  console.log('');
}

async function main(): Promise<void> {
  const apiKey = process.env.BIRDEYE_API_KEY?.trim();

  if (apiKey) {
    try {
      const items = await fetchTopGainersBirdeye(apiKey);
      if (items.length > 0) {
        const gainers = items.map((t) => ({
          symbol: t.symbol ?? '?',
          name: t.name,
          address: t.address,
          change24h:
            t.price_change_24h ?? t.priceChange24h ?? 0,
          priceUsd: t.price,
        }));
        printGainers('Birdeye', gainers);
        return;
      }
    } catch (e) {
      console.error('Birdeye request failed:', (e as Error).message);
    }
  } else {
    console.log('No BIRDEYE_API_KEY set. Using DexScreener fallback (featured tokens with 24h change).');
    console.log('For full top gainers, add BIRDEYE_API_KEY to .env (free at https://birdeye.so)\n');
  }

  try {
    const gainers = await fetchTopGainersDexScreener();
    if (gainers.length > 0) {
      printGainers('DexScreener', gainers);
      return;
    }
  } catch (e) {
    console.error('DexScreener fallback failed:', (e as Error).message);
  }

  console.log('Could not fetch top gainers. Try setting BIRDEYE_API_KEY in .env and run again.');
  process.exit(1);
}

main();
