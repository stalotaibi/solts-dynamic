<<<<<<< HEAD
# Solts
=======
# QYZ - Solana Trading Bot

> **PRODUCTION BOT** - This is the sole production trading bot codebase.
> All other bot implementations (Go multibot-v2, tsx, yvi variants) are deprecated.
> Pairs with: `qlf/trading-dashboard-nextjs` (production dashboard)

A Solana trading bot with multi-indicator support and smart entry/exit logic.

## Features

- Multi-indicator system (MACD, Bollinger Bands, RSI, EMA, Volume Spike, ATR)
- Smart entry/exit with ATR-based dynamic stops and partial exits
- Pre-scoring candidates by volume, momentum, liquidity, and age
- Risk management (position sizing, stop-loss, take-profit, trailing stops)
- Trade history tracking and API for dashboard integration
- Configurable trading parameters

See [docs/TRADING_FLOW.md](docs/TRADING_FLOW.md) for detailed trading logic documentation.

## Installation

```bash
npm install
```

## Configuration

1. Copy environment template:
```bash
cp config/.env.example .env
```

2. Edit `.env` and add your credentials:
```env
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
SOLANA_WALLET_PRIVATE_KEY=your_64_comma_separated_numbers
BIRDEYE_API_KEY=your_birdeye_api_key
LOG_LEVEL=INFO
API_PORT=8080
```

**Important:** `BIRDEYE_API_KEY` is required for top gainers scanning and OHLCV data backfill. Get a free key at [birdeye.so](https://birdeye.so/).

3. Adjust trading parameters in `config/default.json`

## Usage

```bash
# Development
npm run dev

# Production
npm run build
npm start
```

## API Endpoints

When `API_PORT` is set (default 8080), the bot serves an HTTP API:

| Endpoint | Description |
|----------|-------------|
| GET /api/wallet | Wallet balance and public key |
| GET /api/stats | Trading statistics and P&L |
| GET /api/positions | Open positions |
| GET /api/trades?limit=N | Trade history (default 100, max 500) |
| GET /api/candidates?limit=N | Current scan candidates (10-25) |
| GET /api/scan/status | Last scan result with reasons |
| GET /api/health | Bot and RPC health status |

All endpoints return JSON with CORS enabled.

## Security

- Never commit private keys
- Test on devnet first
- Set conservative risk limits
- Keep BIRDEYE_API_KEY secure

## License

MIT
>>>>>>> refs/remotes/solts/main-solbot
