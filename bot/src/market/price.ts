/**
 * Market price feed: fetches current price (and optional 24h change) from DexScreener or Birdeye.
 * Uses in-memory cache to reduce rate limits.
 */

export interface MarketPriceConfig {
  provider: 'dexscreener' | 'birdeye';
  defaultPair: string;
  cacheTtlSeconds: number;
}

export interface PriceWithChange {
  price: number;
  change24h?: number;
}

const DEXSCREENER_SEARCH_URL = 'https://api.dexscreener.com/latest/dex/search';
const DEXSCREENER_TOKEN_PAIRS_URL = (chain: string, address: string) =>
  `https://api.dexscreener.com/token-pairs/v1/${chain}/${address}`;
const BIRDEYE_PRICE_URL = 'https://public-api.birdeye.so/defi/price';
const SOL_MINT = 'So11111111111111111111111111111111111111112';

interface DexScreenerPair {
  chainId: string;
  baseToken: { address: string; symbol: string };
  quoteToken?: { address: string; symbol: string };
  priceUsd?: string;
  priceChange?: { h24?: number };
}

interface DexScreenerSearchResponse {
  pairs?: DexScreenerPair[];
}

interface DexScreenerPairItem {
  chainId?: string;
  baseToken?: { address: string; symbol: string };
  priceUsd?: string;
  priceChange?: { h24?: number };
}

export type PriceUpdateCallback = (price: number, change24h?: number) => void;

export class PriceFeed {
  private config: MarketPriceConfig;
  private cache: Map<string, { price: number; change24h?: number; ts: number }> = new Map();
  private subscriptions: Map<string, { intervalId: ReturnType<typeof setInterval> }> = new Map();
  private subscriptionIntervalMs = 3000;

  constructor(config: MarketPriceConfig) {
    this.config = config;
  }

  /**
   * Subscribe to price updates for a symbol/address. Uses fast polling to emit price changes.
   * Returns unsubscribe function.
   */
  subscribeToPrice(symbolOrAddress: string, callback: PriceUpdateCallback): () => void {
    const key = symbolOrAddress;
    if (this.subscriptions.has(key)) {
      return () => this.unsubscribe(key);
    }

    const tick = async () => {
      try {
        const result = await this.getMarketPriceWithChange(key);
        if (result.price > 0) callback(result.price, result.change24h);
      } catch {
        // ignore
      }
    };

    tick();
    const intervalId = setInterval(tick, this.subscriptionIntervalMs);
    this.subscriptions.set(key, { intervalId });
    return () => this.unsubscribe(key);
  }

  unsubscribe(symbolOrAddress: string): void {
    const sub = this.subscriptions.get(symbolOrAddress);
    if (sub) {
      clearInterval(sub.intervalId);
      this.subscriptions.delete(symbolOrAddress);
    }
  }

  hasSubscription(symbolOrAddress: string): boolean {
    return this.subscriptions.has(symbolOrAddress);
  }

  async getMarketPrice(symbolOrAddress?: string): Promise<number> {
    const result = await this.getMarketPriceWithChange(symbolOrAddress);
    return result.price;
  }

  /** Bypass the cache and always fetch a live price. Use for open-position monitoring. */
  async getMarketPriceFresh(symbolOrAddress?: string): Promise<number> {
    const key = symbolOrAddress ?? this.config.defaultPair;
    try {
      let price: number;
      if (this.config.provider === 'dexscreener') {
        const data = await this.fetchDexScreener(key);
        price = data.price;
      } else {
        const data = await this.fetchBirdeye(key);
        price = data.price;
      }
      if (price > 0) {
        this.cache.set(key, { price, ts: Date.now() });
      }
      return price;
    } catch {
      // On error, return cached value if available
      return this.cache.get(key)?.price ?? 0;
    }
  }

  async getMarketPriceWithChange(symbolOrAddress?: string): Promise<PriceWithChange> {
    const key = symbolOrAddress ?? this.config.defaultPair;
    const now = Date.now();
    const cached = this.cache.get(key);
    if (cached && now - cached.ts < this.config.cacheTtlSeconds * 1000) {
      return { price: cached.price, change24h: cached.change24h };
    }

    try {
      let price: number;
      let change24h: number | undefined;

      if (this.config.provider === 'dexscreener') {
        const data = await this.fetchDexScreener(key);
        price = data.price;
        change24h = data.change24h;
      } else {
        const data = await this.fetchBirdeye(key);
        price = data.price;
        change24h = data.change24h;
      }

      if (price > 0) {
        this.cache.set(key, { price, change24h, ts: now });
      }
      return { price, change24h };
    } catch (error) {
      if (cached) {
        return { price: cached.price, change24h: cached.change24h };
      }
      throw error;
    }
  }

  private async fetchDexScreener(symbolOrAddress: string): Promise<{ price: number; change24h?: number }> {
    const isAddress = symbolOrAddress.length >= 32 && !symbolOrAddress.includes(' ');
    const url = isAddress
      ? DEXSCREENER_TOKEN_PAIRS_URL('solana', symbolOrAddress)
      : `${DEXSCREENER_SEARCH_URL}?q=${encodeURIComponent(symbolOrAddress)}`;

    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (!res.ok) {
      throw new Error(`DexScreener ${res.status}: ${await res.text()}`);
    }

    if (isAddress) {
      const pairs = (await res.json()) as DexScreenerPairItem[];
      if (!Array.isArray(pairs) || pairs.length === 0) {
        throw new Error('DexScreener: no pairs for token');
      }
      const withPrice = pairs.find((p) => p.priceUsd && Number(p.priceUsd) > 0) ?? pairs[0];
      const price = Number(withPrice?.priceUsd) || 0;
      const change24h = withPrice?.priceChange?.h24;
      return { price, change24h };
    }

    const data = (await res.json()) as DexScreenerSearchResponse;
    const pairs = data.pairs ?? [];
    const solanaPair = pairs.find(
      (p) => p.chainId === 'solana' && (p.baseToken?.address === SOL_MINT || p.quoteToken?.address === SOL_MINT || p.baseToken?.symbol === symbolOrAddress)
    ) ?? pairs.find((p) => p.chainId === 'solana');
    if (!solanaPair?.priceUsd) {
      throw new Error('DexScreener: no SOL pair found');
    }
    const price = Number(solanaPair.priceUsd);
    const change24h = solanaPair.priceChange?.h24;
    return { price, change24h };
  }

  private async fetchBirdeye(symbolOrAddress: string): Promise<{ price: number; change24h?: number }> {
    const apiKey = process.env.BIRDEYE_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('BIRDEYE_API_KEY required for Birdeye provider');
    }
    const address = symbolOrAddress === 'SOL' ? SOL_MINT : symbolOrAddress;
    const url = `${BIRDEYE_PRICE_URL}?address=${encodeURIComponent(address)}`;
    const res = await fetch(url, {
      headers: {
        'X-API-KEY': apiKey,
        'x-chain': 'solana',
        accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`Birdeye ${res.status}: ${await res.text()}`);
    }
    const data = (await res.json()) as { data?: { value?: number; value_24h?: number } };
    const price = data?.data?.value ?? 0;
    const change24h = data?.data?.value_24h != null ? ((data.data.value ?? 0) - data.data.value_24h) / (data.data.value_24h || 1) * 100 : undefined;
    return { price, change24h };
  }

  clearCache(): void {
    this.cache.clear();
  }
}
