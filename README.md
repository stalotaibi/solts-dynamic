# SOLTS — Solana Trading Bot

Automated Solana token trading bot with real-time Next.js dashboard.

```
solts/
├── bot/          Trading bot (TypeScript + Solana)
├── dashboard/    Real-time dashboard (Next.js)
├── infra/        Nginx + systemd templates
├── .env          Your secrets (gitignored, copy from .env.example)
├── .env.example  Template with all config options
├── setup.sh      One-command server setup
└── operator.sh   Start / stop / status / logs
```

---

## Quick Start

### 1. Clone and configure

```bash
git clone https://github.com/stalotaibi/Solts ~/solts
cd ~/solts
cp .env.example .env
nano .env   # fill in SOLANA_WALLET_PRIVATE_KEY, API keys, etc.
```

### 2. Run setup

```bash
./setup.sh
```

This will:
- Install npm dependencies for bot and dashboard
- Auto-detect your server IP and write `dashboard/.env.local`
- Build the dashboard

### 3. Start everything

```bash
./operator.sh start
./operator.sh status
```

Access the dashboard at `http://YOUR_SERVER_IP` (port 80 via nginx, or port 3000 directly).

---

## Configuration

### `~/solts/.env` — the single config file

| Variable | Required | Description |
|---|---|---|
| `SOLANA_WALLET_PRIVATE_KEY` | Yes | Comma-separated byte array of your wallet private key |
| `SOLANA_RPC_URL` | Yes | Helius or other RPC URL |
| `BIRDEYE_API_KEY` | Yes | Token scanning and OHLCV data |
| `JUPITER_API_KEY` | Yes | Swap execution |
| `HELIUS_API_KEY` | Yes | Transaction history |
| `SERVER_IP` | No | `auto` (default) detects public IP, or set manually |
| `API_PORT` | No | Bot API port, default `8080` |
| `DASHBOARD_PORT` | No | Dashboard port, default `3000` |
| `LOG_LEVEL` | No | `DEBUG \| INFO \| WARN \| ERROR`, default `INFO` |

### `~/solts/bot/config/default.json` — trading parameters

Edit this file to tune indicators, risk management, and market scanning.
No secrets here — only trading strategy parameters.

---

## Operator Commands

```bash
./operator.sh start      # Start bot + dashboard
./operator.sh stop       # Stop both
./operator.sh restart    # Restart both
./operator.sh status     # Show process state + health checks
./operator.sh logs       # Tail bot log (Ctrl+C to exit)
./operator.sh logs-dash  # Tail dashboard log
```

---

## Moving to a New Server

1. On the new server:
   ```bash
   git clone https://github.com/stalotaibi/Solts ~/solts
   cd ~/solts
   cp .env.example .env
   ```
2. Copy your `.env` from the old server (or fill in the values again)
3. Run `./setup.sh`
4. Run `./operator.sh start`

That's it. No code changes needed.

---

## Changing Wallet

1. Edit `SOLANA_WALLET_PRIVATE_KEY` in `~/solts/.env`
2. `./operator.sh restart`

## Changing RPC Provider

1. Edit `SOLANA_RPC_URL` in `~/solts/.env`
2. `./operator.sh restart`

---

## Server Infrastructure (optional)

To install nginx + systemd services for auto-start on reboot:

```bash
./setup.sh --with-infra
```

This installs:
- `/etc/nginx/sites-enabled/solts` — proxies port 80 to bot (8080) and dashboard (3000)
- `/etc/systemd/system/solts-bot.service` — auto-restart bot on crash
- `/etc/systemd/system/solts-dashboard.service` — auto-restart dashboard on crash

---

## Architecture

```
Internet → Nginx (port 80)
            ├── /       → Dashboard (port 3000)
            ├── /api/*  → Bot API   (port 8080)
            └── /ws     → Bot WS    (port 8080)
```

The bot fetches token candidates from Birdeye/DexScreener, applies technical
indicators (MACD, EMA, Bollinger Bands, RSI), and executes trades via Jupiter
Ultra when signals align. Trade history is persisted to `bot/data/trades.jsonl`.

---

## API Keys

| Service | URL | Notes |
|---|---|---|
| Helius (RPC + TX history) | https://helius.dev | Developer plan recommended |
| Birdeye (token data) | https://birdeye.so | Starter plan or higher |
| Jupiter (swaps) | https://jup.ag | Ultra API key |
