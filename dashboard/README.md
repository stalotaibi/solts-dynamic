# Solana Trading Bot - Next.js Dashboard


> **PRODUCTION DASHBOARD** - This is the sole production dashboard codebase.
> All other dashboard implementations (tsx, yvi, solbot/frontend variants) are deprecated.
> Pairs with: `qyz` bot (production trading engine on port 8080)
A modern, real-time dashboard for monitoring your Solana HFT trading bot built with Next.js 15, TypeScript, and shadcn/ui.

## Features

- ✅ **Modern UI** - Built with shadcn/ui components and Tailwind CSS
- ✅ **TypeScript** - Full type safety across the entire application
- ✅ **Dark Mode** - Automatic theme switching with system preference detection
- ✅ **Real-time Updates** - Auto-refresh every 10 seconds
- ✅ **Skeleton Loaders** - Smooth loading states for better UX
- ✅ **Responsive Design** - Works on desktop, tablet, and mobile
- ✅ **Live Logs** - Real-time bot activity monitoring
- ✅ **Position Tracking** - Monitor active trades with P/L
- ✅ **Wallet Overview** - SOL, USDC, and token balances
- ✅ **Performance Stats** - Win rate, total trades, uptime

## Tech Stack

- **Framework**: Next.js 15 (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS v4
- **UI Components**: shadcn/ui
- **Icons**: Lucide React
- **Charts**: Recharts (ready to integrate)
- **HTTP Client**: Axios
- **Theme**: next-themes

## Quick Start

### Development

```bash
cd /home/stalotaibi80/trading-dashboard-nextjs
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

### Production

```bash
npm run build
npm start
```

## Deployment

### Deploy as Systemd Service

```bash
sudo cp nextjs-dashboard.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable nextjs-dashboard
sudo systemctl start nextjs-dashboard
```

Check status:
```bash
sudo systemctl status nextjs-dashboard
journalctl -u nextjs-dashboard -f
```

## Environment Variables

Edit `.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:5000
NEXT_PUBLIC_API_KEY=solana2025
```

## API Integration

The dashboard connects to your Flask backend and expects these endpoints:

- `GET /api/dashboard` - Full dashboard data
- `GET /api/wallet` - Wallet balances
- `GET /api/positions` - Active positions
- `GET /api/logs` - Bot logs
- `GET /api/stats` - Bot statistics

## Customization

### Change Refresh Interval

Edit `app/page.tsx`:
```typescript
const interval = setInterval(fetchData, 10000) // 10 seconds
```

### Add Components

```bash
npx shadcn@latest add [component-name]
```

## Troubleshooting

### Port Already in Use

```bash
lsof -i :3000
kill -9 [PID]
# Or use different port
PORT=3001 npm start
```

### Clear Cache

```bash
rm -rf .next
npm run build
```

## License

MIT

---

**Built for Solana HFT Trading**
