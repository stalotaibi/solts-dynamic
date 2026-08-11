# API Contract Documentation

> **Frozen API Contract** - These endpoints are required by the qlf dashboard.
> Do not modify response shapes without updating the dashboard.

## Base Configuration

- **Bot API Port**: 8080
- **Dashboard Port**: 3000
- **Nginx Proxy**: Port 80 routes `/api/*` to bot, `/` to dashboard

## Endpoints

### GET /api/wallet

Returns wallet balance and token holdings.

**Response:**
```json
{
  "address": "string",
  "tokens": [
    {
      "symbol": "SOL",
      "name": "Solana",
      "mint": "So11111111111111111111111111111111111111112",
      "balance": 0.123,
      "price": 150.5,
      "value_usd": 18.51,
      "logo_uri": "https://..."
    }
  ],
  "total_usd": 18.51,
  "total_sol": 0.123,
  "sol_price": 150.5,
  "timestamp": "2024-01-01T00:00:00.000Z"
}
```

### GET /api/stats

Returns trading statistics and performance metrics.

**Response:**
```json
{
  "totalTrades": 0,
  "total_trades": 0,
  "buyCount": 0,
  "sellCount": 0,
  "winCount": 0,
  "win_count": 0,
  "lossCount": 0,
  "loss_count": 0,
  "winRate": 0,
  "win_rate": 0,
  "totalPnl": 0,
  "averagePnl": 0,
  "dailyPnl": 0,
  "maxDrawdown": 0,
  "openPositions": 0,
  "active_positions": 0,
  "max_positions": 3,
  "tokens_monitored": 0,
  "uptime": "0h 0m",
  "uptime_seconds": 0,
  "poll_interval": 30000
}
```

### GET /api/positions

Returns current open positions.

**Response:**
```json
{
  "positions": []
}
```

### GET /api/trades

Returns trade history.

**Query params:** `limit` (default 100, max 500)

**Response:**
```json
{
  "trades": [],
  "count": 0,
  "total": 0
}
```

### GET /api/health

Returns bot and RPC health status.

**Response:**
```json
{
  "status": "healthy|degraded",
  "botRunning": true,
  "rpcHealthy": true,
  "timestamp": 1234567890
}
```

### GET /api/watchlist

Returns current token watchlist/candidates.

**Query params:** `limit` (default 20)

**Response:**
```json
{
  "tokens": [
    {
      "address": "string",
      "symbol": "string",
      "name": "string",
      "price": 0,
      "price_change": 0,
      "volume_24h": 0,
      "liquidity": 0,
      "timeframe": "24h",
      "last_updated": "2024-01-01T00:00:00.000Z"
    }
  ],
  "total_tokens": 0,
  "stats": {},
  "last_update": "2024-01-01T00:00:00.000Z",
  "updated_at": "2024-01-01T00:00:00.000Z"
}
```

### GET /api/candidates

Returns raw scan candidates.

**Query params:** `limit` (default 20, max 25)

**Response:**
```json
{
  "candidates": [
    {
      "symbol": "string",
      "address": "string",
      "pairCreatedAt": 1234567890
    }
  ],
  "limit": 20
}
```

### GET /api/logs

Returns recent activity logs.

**Query params:** `limit` (default 100), `level` (optional filter)

**Response:**
```json
{
  "logs": [
    {
      "timestamp": "2024-01-01T00:00:00.000Z",
      "level": "info|warn|success",
      "message": "string",
      "data": {}
    }
  ],
  "count": 0
}
```

### GET /api/scan/status

Returns last scan result with reasons.

**Response:**
```json
{
  "timestamp": 1234567890,
  "candidateCount": 0,
  "analyzedCount": 0,
  "bestSignal": {
    "symbol": "string",
    "strength": 0.5,
    "confidence": 0.5,
    "action": "BUY"
  },
  "reasons": ["string"]
}
```

### GET /api/portfolio/history

Returns portfolio value history snapshots.

**Response:**
```json
{
  "snapshots": []
}
```

### GET /api/fees

Returns fee breakdown.

**Response:**
```json
{
  "total_fees": 0,
  "breakdown": []
}
```

### GET /api/tokens/performance

Returns token-level performance stats.

**Response:**
```json
{
  "tokens": []
}
```

## Not Implemented (Stubbed)

These endpoints return stub responses to prevent 404 errors:

- `POST /api/trade/buy` - Manual trade execution (not automated)
- `POST /api/trade/sell` - Manual trade execution (not automated)
- `POST /api/position/close` - Manual position close
- `PUT /api/position/update` - Position parameter update
- `POST /api/watchlist/refresh` - Force watchlist refresh
- `GET /api/dashboard` - Full dashboard data (use individual endpoints)
