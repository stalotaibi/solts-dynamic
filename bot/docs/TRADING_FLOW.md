# Trading Flow Documentation

This document explains how the qyz Solana trading bot discovers, analyzes, and trades tokens.

## High-Level Architecture

```mermaid
flowchart TB
    subgraph Scanning["Scan Tick (every 30s)"]
        A[Get Candidates] --> B[Score & Filter]
        B --> C[Backfill OHLCV Data]
        C --> D[Fetch Live Prices]
        D --> E[Run Indicators]
        E --> F{BUY Signal?}
        F -->|Yes| G[Risk Check]
        G -->|Pass| H[Execute Buy]
        G -->|Fail| I[Log Reason]
        F -->|No| I
    end

    subgraph Monitoring["Monitor Tick (every 10s)"]
        J[Get Open Positions] --> K[Fetch Current Prices]
        K --> L[Update ATR & Trailing Stop]
        L --> M[Check Exit Conditions]
        M -->|Partial Exit| N[Sell Portion]
        M -->|Full Exit| O[Close Position]
        M -->|Hold| P[Continue]
    end

    subgraph API["API Server"]
        Q[/api/wallet]
        R[/api/stats]
        S[/api/positions]
        T[/api/trades]
        U[/api/scan/status]
        V[/api/candidates]
    end

    Scanning --> API
    Monitoring --> API
```

## Trading Flow Steps

### 1. Candidate Discovery

The bot discovers potential tokens from multiple sources:

| Source | Description |
|--------|-------------|
| `topGainers` | Tokens trending on Birdeye, enriched with DexScreener liquidity/volume |
| `earlyMovers` | Newly created tokens with high volume |
| `newPairs` | Recently launched trading pairs |
| `watchlist` | Manual list of token addresses |

**Filters applied:**
- Minimum liquidity (minLiquidityUsd: 50,000 USD)
- Token age limits (minTokenAgeSeconds, maxTokenAgeSeconds)
- Excludes pump.fun tokens (no Jupiter liquidity until graduation)

### 2. Pre-Scoring

Before expensive indicator analysis, candidates are ranked by:

| Factor | Weight | Description |
|--------|--------|-------------|
| Volume | 0.35 | 24h trading volume normalized |
| Momentum | 0.25 | Price change (1h and 24h) |
| Liquidity | 0.20 | USD liquidity depth |
| Age | 0.20 | Token maturity score |

Only candidates scoring above candidateScoreThreshold (default 0.4) proceed.

### 3. OHLCV Backfill

For new candidates lacking historical data:
1. Fetch OHLCV candles from Birdeye API
2. Merge into the SeriesStore
3. Requires BIRDEYE_API_KEY environment variable

### 4. Indicator Analysis

The composite indicator combines:

| Indicator | Period | Weight | Description |
|-----------|--------|--------|-------------|
| MACD | 12/26/9 | 0.30 | Trend momentum |
| Bollinger Bands | 10 | 0.25 | Volatility squeeze/breakout |
| RSI | 7 | 0.25 | Overbought/oversold |
| EMA | 9/21 | 0.10 | Trend direction |
| Volume Spike | 5 | 0.10 | Unusual volume detection |
| ATR | 7 | 0.00 | Used for stop-loss only |

**Signal generation:**
- BUY: MACD crossover + RSI < 70 + price above lower BB
- Signal strength: Weighted average of all indicators
- Confidence: Based on indicator agreement

### 5. Entry Decision

A BUY signal must pass:

1. **Signal threshold**: strength >= minSignalStrength (0.35)
2. **Confidence threshold**: confidence >= minConfidence (0.30)
3. **Position limit**: openPositions < maxConcurrentPositions (3)
4. **Daily loss limit**: dailyPnL > -maxDailyLoss
5. **Cooldown**: Time since last trade > cooldownMinutes
6. **Balance check**: Sufficient SOL for position size + fees

### 6. Position Sizing

```
positionSize = balance * positionSizePct * signalStrength
capped at: maxPositionSize * balance
```

Default: 10% of balance per trade, max 20%

### 7. Trade Execution

1. Get Jupiter swap quote (SOL -> Token)
2. Check slippage tolerance (0.5% default)
3. Build and sign transaction
4. Submit to Solana network
5. Record trade in history

### 8. Exit Management

**Exit conditions checked every 10 seconds:**

| Condition | Action |
|-----------|--------|
| Stop-loss hit | Full exit |
| Take-profit hit | Partial exit (50%) |
| Trailing stop triggered | Full exit |
| Max hold time exceeded | Full exit |
| Indicator sell signal | Partial or full exit |
| RSI overbought reversal | Exit signal boost |

**ATR-based dynamic stops:**
- Stop-loss: entryPrice - (ATR * atrStopMultiplier)
- Trailing stop: Trails at ATR * atrTrailMultiplier from high

**Partial exits:**
- First target: 25% gain -> Sell 25%
- Second target: 50% gain -> Sell 25%
- Trailing stop covers remaining 50%

## Configuration Reference

### Key Settings (config/default.json)

```json
{
  "market": {
    "scanSource": "topGainers",
    "topGainersCount": 15,
    "minLiquidityUsd": 50000,
    "candidateScoreThreshold": 0.4
  },
  "trading": {
    "entry": {
      "signalThreshold": 0.35,
      "minSignalStrength": 0.35,
      "minConfidence": 0.30,
      "requireConsensus": false
    },
    "exit": {
      "stopLoss": 0.03,
      "takeProfit": 0.08,
      "trailingStop": true,
      "atrStopMultiplier": 1.5,
      "atrTrailMultiplier": 1.0
    },
    "risk": {
      "maxConcurrentPositions": 3,
      "maxDailyLoss": 0.05,
      "cooldownMinutes": 5
    },
    "execution": {
      "paperOnly": false,
      "slippageTolerance": 0.005
    }
  },
  "timing": {
    "scanIntervalMs": 30000,
    "monitorIntervalMs": 10000
  }
}
```

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| SOLANA_WALLET_PRIVATE_KEY | Yes | Private key as comma-separated array |
| SOLANA_RPC_URL | Yes | Solana RPC endpoint |
| BIRDEYE_API_KEY | Yes* | Required for topGainers and backfill |
| API_PORT | No | Dashboard API port (default: 3000) |
| LOG_LEVEL | No | DEBUG, INFO, WARN, ERROR |

## API Endpoints

| Endpoint | Description |
|----------|-------------|
| GET /api/wallet | Balance and public key |
| GET /api/stats | Trade statistics and P&L |
| GET /api/positions | Open positions |
| GET /api/trades?limit=N | Trade history |
| GET /api/candidates | Current scan candidates |
| GET /api/scan/status | Last scan result with reasons |
| GET /api/health | Bot and RPC health status |

## Troubleshooting

### Bot not trading

1. Check /api/scan/status for reasons
2. Common causes:
   - No BIRDEYE_API_KEY -> backfill fails -> indicators cannot calculate
   - Signal strength below threshold -> adjust minSignalStrength
   - Max positions reached -> wait for exits
   - Daily loss limit hit -> resets at midnight UTC

### No candidates found

1. Verify BIRDEYE_API_KEY is set
2. Check scanSource in config
3. If using watchlist, ensure file/URL is accessible

### Slippage errors

1. Increase slippageTolerance in config
2. Check token has sufficient Jupiter liquidity
3. Reduce position size
