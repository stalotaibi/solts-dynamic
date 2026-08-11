import { readFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

function getConfigDir(): string {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = dirname(__filename);
  return join(__dirname, '../../config');
}

export interface IndicatorConfig {
  enabled: boolean;
  weight: number;
  params: Record<string, unknown>;
}

export interface MultiIndicatorConfig {
  indicators: {
    macd?: IndicatorConfig;
    bollinger?: IndicatorConfig;
    ema?: IndicatorConfig;
    rsi?: IndicatorConfig;
    volumeSpike?: IndicatorConfig;
    atr?: IndicatorConfig;
  };
  signalThreshold: number;
  requireConsensus: boolean;
}

export interface RiskManagementConfig {
  maxPositionSize: number;
  riskPerTrade: number;
  maxDailyLoss: number;
  maxDrawdown: number;
  maxConcurrentPositions: number;
}

export type ScanSource = 'topGainers' | 'newPairs' | 'watchlist' | 'earlyMovers';

export interface MarketConfig {
  provider: 'dexscreener' | 'birdeye';
  defaultPair: string;
  cacheTtlSeconds: number;
  watchlist?: string[];
  useTopGainers?: boolean;
  topGainersCount?: number;
  scanSource?: ScanSource;
  newPairsUrl?: string;
  watchlistUrl?: string;
  watchlistPath?: string;
  watchlistRefreshMinutes?: number;
  minTokenAgeSeconds?: number;
  maxTokenAgeSeconds?: number;
  watchlistLimit?: number;
  minLiquidityUsd?: number;
  candidateScoreThreshold?: number;
}

export interface EntryConfig {
  minSignalStrength: number;
  minConfidence?: number;
  requireVolumeConfirmation: boolean;
  cooldownMinutes: number;
}

export interface ExitConfig {
  stopLoss: number;
  takeProfit: number[];
  trailingStop: boolean;
  trailingStopDistance: number;
  maxHoldMinutes?: number;
  stopLossAtrMultiplier?: number;
  trailingStopAtrMultiplier?: number;
  partialExitPercents?: number[];
  indicatorExitEnabled?: boolean;
  dynamicHoldTime?: boolean;
}

export interface ExecutionConfig {
  slippageTolerance: number;
  maxRetries: number;
  confirmationTimeout: number;
  paperOnly?: boolean;
}

export interface BotTimingConfig {
  scanIntervalMs?: number;
  monitorIntervalMs?: number;
}

export interface TradingConfig {
  riskManagement: RiskManagementConfig;
  entry: EntryConfig;
  exit: ExitConfig;
  execution: ExecutionConfig;
}

export interface SolanaConfig {
  rpcUrl: string;
  commitment: 'processed' | 'confirmed' | 'finalized';
  maxRetries: number;
  retryDelay: number;
}

export interface BotConfig {
  solana: SolanaConfig;
  market: MarketConfig;
  indicators: MultiIndicatorConfig;
  trading: TradingConfig;
  timing?: BotTimingConfig;
  logLevel?: 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';
}

let config: BotConfig | null = null;

export function loadConfig(configPath?: string): BotConfig {
  if (config) {
    return config;
  }

  try {
    const path = configPath || join(getConfigDir(), 'default.json');
    const configFile = readFileSync(path, 'utf-8');
    const fileConfig = JSON.parse(configFile) as Partial<BotConfig>;

    config = {
      solana: {
        rpcUrl: process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
        commitment: fileConfig.solana?.commitment || 'confirmed',
        maxRetries: fileConfig.solana?.maxRetries || 3,
        retryDelay: fileConfig.solana?.retryDelay || 1000,
      },
      market: {
        provider: fileConfig.market?.provider || 'dexscreener',
        defaultPair: fileConfig.market?.defaultPair || 'SOL',
        cacheTtlSeconds: fileConfig.market?.cacheTtlSeconds ?? 60,
        watchlist: fileConfig.market?.watchlist ?? ['SOL'],
        useTopGainers: fileConfig.market?.useTopGainers ?? true,
        topGainersCount: fileConfig.market?.topGainersCount ?? 20,
        scanSource: fileConfig.market?.scanSource ?? 'topGainers',
        newPairsUrl: fileConfig.market?.newPairsUrl,
        watchlistUrl: fileConfig.market?.watchlistUrl,
        watchlistPath: fileConfig.market?.watchlistPath,
        watchlistRefreshMinutes: fileConfig.market?.watchlistRefreshMinutes ?? 15,
        minTokenAgeSeconds: fileConfig.market?.minTokenAgeSeconds,
        maxTokenAgeSeconds: fileConfig.market?.maxTokenAgeSeconds,
        watchlistLimit: fileConfig.market?.watchlistLimit,
        minLiquidityUsd: fileConfig.market?.minLiquidityUsd ?? 10000,
        candidateScoreThreshold: fileConfig.market?.candidateScoreThreshold ?? 0.4,
      },
      indicators: {
        indicators: {
          volumeSpike: { enabled: true, weight: 0.35, params: { period: 20, spikeMultiplier: 3.0 }, ...fileConfig.indicators?.indicators?.volumeSpike },
          macd: { enabled: true, weight: 0.20, params: { fastPeriod: 8, slowPeriod: 17, signalPeriod: 9 }, ...fileConfig.indicators?.indicators?.macd },
          ema: { enabled: true, weight: 0.20, params: { shortPeriod: 5, longPeriod: 13 }, ...fileConfig.indicators?.indicators?.ema },
          bollinger: { enabled: true, weight: 0.15, params: { period: 14, stdDev: 2 }, ...fileConfig.indicators?.indicators?.bollinger },
          rsi: { enabled: true, weight: 0.10, params: { period: 7 }, ...fileConfig.indicators?.indicators?.rsi },
          atr: { enabled: true, weight: 0, params: { period: 14 }, ...fileConfig.indicators?.indicators?.atr },
        },
        signalThreshold: fileConfig.indicators?.signalThreshold ?? 0.5,
        requireConsensus: fileConfig.indicators?.requireConsensus ?? false,
      },
      trading: {
        riskManagement: {
          maxPositionSize: 0.1,
          riskPerTrade: 0.02,
          maxDailyLoss: 0.05,
          maxDrawdown: 0.15,
          maxConcurrentPositions: 3,
          ...fileConfig.trading?.riskManagement,
        },
        entry: {
          minSignalStrength: 0.5,
          minConfidence: fileConfig.trading?.entry?.minConfidence,
          requireVolumeConfirmation: false,
          cooldownMinutes: 5,
          ...fileConfig.trading?.entry,
        },
        exit: {
          stopLoss: 0.02,
          takeProfit: [0.05, 0.1, 0.15],
          trailingStop: true,
          trailingStopDistance: 0.01,
          maxHoldMinutes: fileConfig.trading?.exit?.maxHoldMinutes,
          stopLossAtrMultiplier: 2.0,
          trailingStopAtrMultiplier: 1.5,
          partialExitPercents: [0.33, 0.33, 0.34],
          indicatorExitEnabled: true,
          dynamicHoldTime: true,
          ...fileConfig.trading?.exit,
        },
        execution: {
          slippageTolerance: 0.005,
          maxRetries: 3,
          confirmationTimeout: 30,
          paperOnly: fileConfig.trading?.execution?.paperOnly ?? true,
          ...fileConfig.trading?.execution,
        },
      },
      timing: {
        scanIntervalMs: fileConfig.timing?.scanIntervalMs ?? 60000,
        monitorIntervalMs: fileConfig.timing?.monitorIntervalMs ?? 15000,
      },
      logLevel: (process.env.LOG_LEVEL as BotConfig['logLevel']) || fileConfig.logLevel || 'INFO',
    };

    return config;
  } catch (error) {
    throw new Error(`Failed to load configuration: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function getConfig(): BotConfig {
  if (!config) {
    return loadConfig();
  }
  return config;
}

export function resetConfig(): void {
  config = null;
}
