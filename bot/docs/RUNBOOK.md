# Operator Runbook

> Quick reference for operating the qyz bot + qlf dashboard stack

## Quick Commands

### Start Everything
```bash
cd /home/stalotaibi80/.cursor/worktrees/stalotaibi80__SSH__go-prod-01_/qyz
./operator.sh start
```

### Stop Everything
```bash
./operator.sh stop
```

### Check Status
```bash
./operator.sh status
```

### Restart Everything
```bash
./operator.sh restart
```

## Individual Service Control

### Bot (qyz)
```bash
cd /home/stalotaibi80/.cursor/worktrees/stalotaibi80__SSH__go-prod-01_/qyz

# Start in background
./start-bot.sh background

# Start in foreground (for debugging)
./start-bot.sh foreground

# Stop
./start-bot.sh stop

# Check status
./start-bot.sh status

# Tail logs
tail -f bot.log
```

### Dashboard (qlf)
```bash
cd /home/stalotaibi80/.cursor/worktrees/stalotaibi80__SSH__go-prod-01_/qlf/trading-dashboard-nextjs

# Start in background
./start-dashboard.sh background

# Start in foreground (for debugging)
./start-dashboard.sh foreground

# Stop
./start-dashboard.sh stop

# Check status
./start-dashboard.sh status

# Tail logs
tail -f dashboard.log
```

## Health Checks

### API Health
```bash
curl -s http://localhost:8080/api/health | jq
```

Expected response:
```json
{
  "status": "healthy",
  "botRunning": true,
  "rpcHealthy": true,
  "timestamp": 1234567890
}
```

### Scan Status
```bash
curl -s http://localhost:8080/api/scan/status | jq
```

### Dashboard Health
```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000
# Should return 200
```

### Public Access (via Nginx)
```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:80
# Should return 200

curl -s http://localhost:80/api/health | jq
# Should return healthy status
```

## Logs

### Bot Logs
```bash
# Recent logs
tail -100 /home/stalotaibi80/.cursor/worktrees/stalotaibi80__SSH__go-prod-01_/qyz/bot.log

# Follow logs
tail -f /home/stalotaibi80/.cursor/worktrees/stalotaibi80__SSH__go-prod-01_/qyz/bot.log

# Search for errors
grep -i error /home/stalotaibi80/.cursor/worktrees/stalotaibi80__SSH__go-prod-01_/qyz/bot.log | tail -20

# Search for trade attempts
grep -i "BUY\|SELL\|trade" /home/stalotaibi80/.cursor/worktrees/stalotaibi80__SSH__go-prod-01_/qyz/bot.log | tail -20
```

### Dashboard Logs
```bash
tail -f /home/stalotaibi80/.cursor/worktrees/stalotaibi80__SSH__go-prod-01_/qlf/trading-dashboard-nextjs/dashboard.log
```

### Nginx Logs
```bash
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log
```

## Process Inspection

### Check Running Processes
```bash
# Bot process
ps aux | grep "tsx src/index.ts" | grep -v grep

# Dashboard process
ps aux | grep "next start" | grep -v grep

# Port usage
ss -tlnp | grep -E "8080|3000|80"
```

## Troubleshooting

### Bot Not Starting
1. Check if port 8080 is in use: `ss -tlnp | grep 8080`
2. Check logs: `tail -50 bot.log`
3. Verify .env file exists and has required keys
4. Try foreground mode for detailed output: `./start-bot.sh foreground`

### Dashboard Not Loading
1. Check if port 3000 is in use: `ss -tlnp | grep 3000`
2. Check dashboard logs: `tail -50 dashboard.log`
3. Verify .env.local has correct API_URL
4. Check nginx status: `sudo systemctl status nginx`

### 504 Gateway Timeout
1. Verify bot is running: `./start-bot.sh status`
2. Check bot API health: `curl http://localhost:8080/api/health`
3. Check nginx error logs: `sudo tail -20 /var/log/nginx/error.log`

### API Returning Empty Data
1. Check scan status: `curl http://localhost:8080/api/scan/status | jq`
2. Verify BIRDEYE_API_KEY is set in .env
3. Check bot logs for scan errors

## Environment Files

### Bot (.env)
Location: `/home/stalotaibi80/.cursor/worktrees/stalotaibi80__SSH__go-prod-01_/qyz/.env`

Required variables:
- `SOLANA_WALLET_PRIVATE_KEY`
- `SOLANA_RPC_URL`
- `BIRDEYE_API_KEY`
- `API_PORT` (default 8080)
- `LOG_LEVEL` (default INFO)

### Dashboard (.env.local)
Location: `/home/stalotaibi80/.cursor/worktrees/stalotaibi80__SSH__go-prod-01_/qlf/trading-dashboard-nextjs/.env.local`

Required variables:
- `NEXT_PUBLIC_API_URL` (e.g., http://34.186.85.239)
- `NEXT_PUBLIC_API_PORT` (8080)

## Stability Requirements

Before making any strategy changes, confirm:

1. [ ] Bot running for 24h without crashes
2. [ ] Dashboard accessible without errors for 24h
3. [ ] /api/health returns healthy
4. [ ] /api/scan/status updates every scan interval
5. [ ] Bot logs show scan cycle summaries
6. [ ] No 5xx errors in nginx logs
