import { createServer, IncomingMessage, ServerResponse } from 'http';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { WebSocketServer } from 'ws';

import { loadConfig } from '../core/config.js';
import { getCandidates, type Candidate } from '../market/scanner.js';
import { tradeHistory } from '../trading/history.js';
import { backfillTradesFromChain, toTradeRecordInput, parseSwapTxForWallet } from '../market/helius-tx.js';

const MIN_LIMIT = 10;
const MAX_LIMIT = 25;
const DEFAULT_LIMIT = 20;
const DEFAULT_TRADES_LIMIT = 100;

export interface CandidatesResponse {
  candidates: { symbol: string; address: string; pairCreatedAt?: number }[];
  limit: number;
}

export interface BotInterface {
  getWallet(): { getBalance: () => Promise<number>; getPublicKey: () => { toString: () => string } };
  getRiskManager(): { getPositions: () => unknown[]; getDailyPnL: () => number; getMaxDrawdown: () => number };
  getRpc(): { healthCheck: () => Promise<boolean> };
  isRunning(): boolean;
  getLastScanResult?(): LastScanResult | null;
}

export interface LastScanResult {
  timestamp: number;
  candidateCount: number;
  analyzedCount: number;
  bestSignal?: {
    symbol: string;
    strength: number;
    confidence: number;
    action: string;
  };
  reasons: string[];
}

let botInstance: BotInterface | null = null;

export type WsMessageType = 'price_update' | 'trade_update' | 'position_update';
export interface WsMessage {
  type: WsMessageType;
  data: unknown;
  timestamp: number;
}

const wsClients = new Set<import('ws').WebSocket>();

export function broadcastWs(type: WsMessageType, payload: unknown): void {
  const msg: WsMessage = { type, data: payload, timestamp: Date.now() };
  const raw = JSON.stringify(msg);
  for (const client of wsClients) {
    if (client.readyState === 1) {
      client.send(raw);
    }
  }
}

// Separate from bot.ts loadWatchlist because API may run without bot context
async function resolveWatchlistOverride(market: { watchlistUrl?: string; watchlistPath?: string }): Promise<string[] | undefined> {
  if (market.watchlistUrl) {
    try {
      const res = await fetch(market.watchlistUrl, { headers: { accept: 'application/json' } });
      if (!res.ok) return undefined;
      const data = (await res.json()) as unknown;
      return Array.isArray(data) ? (data as string[]).filter((s) => typeof s === 'string') : undefined;
    } catch {
      return undefined;
    }
  }
  if (market.watchlistPath) {
    try {
      const path = join(process.cwd(), market.watchlistPath);
      const raw = readFileSync(path, 'utf-8');
      const data = JSON.parse(raw) as unknown;
      return Array.isArray(data) ? (data as string[]).filter((s) => typeof s === 'string') : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

function parseLimit(query: string, configDefault?: number, max?: number): number {
  const params = new URLSearchParams(query);
  const limitStr = params.get('limit');
  const defaultLimit = configDefault != null ? Math.min(max ?? MAX_LIMIT, Math.max(MIN_LIMIT, configDefault)) : DEFAULT_LIMIT;
  if (limitStr == null) return defaultLimit;
  const n = parseInt(limitStr, 10);
  if (Number.isNaN(n)) return defaultLimit;
  return Math.min(max ?? MAX_LIMIT, Math.max(1, n));
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  res.writeHead(statusCode, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(data));
}

function sendCorsPreflight(res: ServerResponse): void {
  res.writeHead(204, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  });
  res.end();
}

async function handleCandidates(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const config = loadConfig();
  const market = config.market;
  const configDefault = market.watchlistLimit ?? market.topGainersCount ?? DEFAULT_LIMIT;
  const limit = parseLimit(req.url?.split('?')[1] ?? '', configDefault);
  try {
    const watchlistOverride = await resolveWatchlistOverride(market);
    const configWithLimit = { ...market, topGainersCount: limit };
    const candidates: Candidate[] = await getCandidates(configWithLimit, watchlistOverride);
    const slice = candidates.slice(0, limit).map((c) => ({
      symbol: c.symbol,
      address: c.address,
      ...(c.pairCreatedAt != null ? { pairCreatedAt: c.pairCreatedAt } : {}),
    }));
    sendJson(res, 200, { candidates: slice, limit } as CandidatesResponse);
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Failed to load candidates',
      candidates: [],
      limit,
    });
  }
}

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const SOL_LOGO = 'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/solana/info/logo.png';

async function fetchSolPrice(): Promise<number> {
  try {
    const res = await fetch('https://api.dexscreener.com/token-pairs/v1/solana/So11111111111111111111111111111111111111112', {
      headers: { accept: 'application/json' },
    });
    if (!res.ok) return 0;
    const pairs = (await res.json()) as { priceUsd?: string }[];
    if (!Array.isArray(pairs) || pairs.length === 0) return 0;
    const price = parseFloat(pairs[0]?.priceUsd ?? '0');
    return Number.isFinite(price) ? price : 0;
  } catch {
    return 0;
  }
}

async function handleWallet(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!botInstance) {
    sendJson(res, 503, {
      error: 'Bot not running',
      address: '',
      tokens: [],
      total_usd: 0,
      total_sol: 0,
      sol_price: 0,
      timestamp: new Date().toISOString(),
    });
    return;
  }
  try {
    const wallet = botInstance.getWallet();
    const [balance, solPrice] = await Promise.all([wallet.getBalance(), fetchSolPrice()]);
    const address = wallet.getPublicKey().toString();
    const usdValue = balance * solPrice;

    const stats = tradeHistory.getStats();
    const totalPnlSol = stats.totalPnl;
    const totalPnlUsd = totalPnlSol * solPrice;
    const totalPnlPercent = balance > 0 ? (totalPnlSol / balance) * 100 : 0;

    sendJson(res, 200, {
      address,
      tokens: [
        {
          symbol: 'SOL',
          name: 'Solana',
          mint: SOL_MINT,
          balance,
          price: solPrice,
          value_usd: usdValue,
          logo_uri: SOL_LOGO,
        },
      ],
      total_usd: usdValue,
      total_sol: balance,
      sol_price: solPrice,
      total_pnl_usd: totalPnlUsd,
      total_pnl_percent: totalPnlPercent,
      total_pnl_sol: totalPnlSol,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Failed to get wallet',
      address: '',
      tokens: [],
      total_usd: 0,
      total_sol: 0,
      sol_price: 0,
      timestamp: new Date().toISOString(),
    });
  }
}

function handleStats(_req: IncomingMessage, res: ServerResponse): void {
  const historyStats = tradeHistory.getStats();
  
  let dailyPnl = 0;
  let maxDrawdown = 0;
  let positionCount = 0;
  const cfg = loadConfig();
  const maxPositions = cfg.trading.riskManagement.maxConcurrentPositions ?? 3;
  
  if (botInstance) {
    const rm = botInstance.getRiskManager();
    dailyPnl = rm.getDailyPnL();
    maxDrawdown = rm.getMaxDrawdown();
    positionCount = rm.getPositions().length;
  }

  const winRate = historyStats.winRate;
  const uptimeSeconds = Math.floor(process.uptime());
  const uptimeHours = Math.floor(uptimeSeconds / 3600);
  const uptimeMins = Math.floor((uptimeSeconds % 3600) / 60);

  sendJson(res, 200, {
    // New field names (qyz format)
    totalTrades: historyStats.totalTrades,
    buyCount: historyStats.buyCount,
    sellCount: historyStats.sellCount,
    winCount: historyStats.winCount,
    lossCount: historyStats.lossCount,
    winRate,
    totalPnl: historyStats.totalPnl,
    averagePnl: historyStats.averagePnl,
    dailyPnl,
    maxDrawdown,
    openPositions: positionCount,
    // Legacy field names (Go backend compat)
    total_trades: historyStats.totalTrades,
    win_count: historyStats.winCount,
    loss_count: historyStats.lossCount,
    win_rate: winRate,
    active_positions: positionCount,
    max_positions: maxPositions,
    tokens_monitored: 0,
    uptime: `${uptimeHours}h ${uptimeMins}m`,
    uptime_seconds: uptimeSeconds,
    poll_interval: 30000,
  });
}

function handlePositions(_req: IncomingMessage, res: ServerResponse): void {
  if (!botInstance) {
    sendJson(res, 503, { error: 'Bot not running', positions: [] });
    return;
  }
  const rm = botInstance.getRiskManager();
  const rawPositions = rm.getPositions() as any[];
  const positions = rawPositions.map((p) => ({
    id: p.id,
    symbol: p.symbol,
    address: p.address ?? '',
    entry_price: p.entryPrice,
    current_price: p.currentPrice,
    size: p.size,
    remaining_size: p.remainingSize,
    entry_time: p.entryTime,
    stop_loss: p.stopLoss ?? null,
    take_profit: p.takeProfit ?? [],
    trailing_stop: p.trailingStop ?? null,
    current_atr: p.currentATR ?? null,
    partial_exits: p.partialExits,
    high_water_mark: p.highWaterMark,
    pnl_percent: p.entryPrice > 0 ? ((p.currentPrice - p.entryPrice) / p.entryPrice) * 100 : 0,
    pnl_usd: 0,
    amount_usd: 0,
  }));
  sendJson(res, 200, { positions });
}

function handleTrades(req: IncomingMessage, res: ServerResponse): void {
  const params = new URLSearchParams(req.url?.split('?')[1] ?? '');
  const limit = parseLimit(req.url?.split('?')[1] ?? '', DEFAULT_TRADES_LIMIT, 500);
  const offset = Math.max(0, parseInt(params.get('offset') ?? '0', 10) || 0);
  const typeFilter = params.get('type')?.toUpperCase();
  let trades = tradeHistory.getTrades(limit + offset);
  if (typeFilter === 'BUY' || typeFilter === 'SELL') {
    trades = trades.filter((t) => t.side === typeFilter);
  }
  trades = trades.slice(offset, offset + limit);
  sendJson(res, 200, { trades, count: trades.length, total: tradeHistory.getCount(), offset });
}

async function handleTradesSync(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!botInstance) {
    sendJson(res, 503, { error: 'Bot not running', added: 0 });
    return;
  }
  try {
    const wallet = botInstance.getWallet();
    const address = wallet.getPublicKey().toString();
    const existing = new Set(tradeHistory.getTrades(500).map((t) => t.signature).filter(Boolean) as string[]);
    const newRecords = await backfillTradesFromChain(address, existing);
    for (const rec of newRecords) {
      tradeHistory.addTrade(toTradeRecordInput(rec));
    }
    sendJson(res, 200, { added: newRecords.length, total: tradeHistory.getCount() });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Backfill failed',
      added: 0,
    });
  }
}


async function handleWebhook(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const walletAddress = botInstance?.getWallet?.()?.getPublicKey?.()?.toString?.();
  if (!walletAddress) {
    sendJson(res, 503, { error: 'Bot not running' });
    return;
  }
  try {
    const body = await readBody(req);
    const data = JSON.parse(body) as unknown;
    const txs = Array.isArray(data) ? data : (data && typeof data === 'object' && Array.isArray((data as { transactions?: unknown[] }).transactions) ? (data as { transactions: unknown[] }).transactions : [data]);
    const existingSigs = new Set(tradeHistory.getTrades(500).map((t) => t.signature).filter(Boolean) as string[]);
    let added = 0;
    for (const tx of txs) {
      if (!tx || typeof tx !== 'object') continue;
      const sig = (tx as { signature?: string }).signature;
      if (!sig || existingSigs.has(sig)) continue;
      const record = parseSwapTxForWallet(tx as Parameters<typeof parseSwapTxForWallet>[0], walletAddress);
      if (record) {
        tradeHistory.addTrade(toTradeRecordInput(record));
        existingSigs.add(sig);
        added++;
      }
    }
    sendJson(res, 200, { received: txs.length, added });
  } catch (err) {
    sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid webhook payload' });
  }
}

async function handleHealth(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  let rpcHealthy = false;
  let botRunning = false;

  if (botInstance) {
    botRunning = botInstance.isRunning();
    try {
      rpcHealthy = await botInstance.getRpc().healthCheck();
    } catch {
      rpcHealthy = false;
    }
  }

  sendJson(res, 200, {
    status: botRunning && rpcHealthy ? 'healthy' : 'degraded',
    botRunning,
    rpcHealthy,
    timestamp: Date.now(),
  });
}

function handleScanStatus(_req: IncomingMessage, res: ServerResponse): void {
  if (!botInstance) {
    sendJson(res, 503, { error: 'Bot not running' });
    return;
  }
  
  if (botInstance.getLastScanResult) {
    const result = botInstance.getLastScanResult();
    if (result) {
      sendJson(res, 200, result);
      return;
    }
  }
  
  sendJson(res, 200, {
    timestamp: 0,
    candidateCount: 0,
    analyzedCount: 0,
    bestSignal: null,
    reasons: ['No scan completed yet'],
  });
}


function handleLogs(req: IncomingMessage, res: ServerResponse): void {
  const params = new URLSearchParams(req.url?.split('?')[1] ?? '');
  const limit = Math.min(parseInt(params.get('limit') ?? '100', 10), 500);
  // Return in-memory trade history formatted as logs
  const trades = tradeHistory.getTrades(limit);
  const logs = trades.map((t) => ({
    timestamp: new Date(t.timestamp).toISOString(),
    level: t.side === 'BUY' ? 'info' : (t.pnl != null && t.pnl >= 0 ? 'success' : 'warn'),
    message: `${t.side} ${t.symbol} @ $${t.price.toFixed(8)} size=${t.size.toFixed(4)} pnl=${t.pnl?.toFixed(4) ?? 'N/A'}`,
    data: t,
  }));
  sendJson(res, 200, { logs, count: logs.length });
}

function handlePortfolioHistory(_req: IncomingMessage, res: ServerResponse): void {
  const trades = tradeHistory.getTrades(500);
  let cumulativePnl = 0;
  const snapshots = trades
    .filter((t) => t.side === 'SELL' && t.pnl != null)
    .map((t) => {
      cumulativePnl += t.pnl ?? 0;
      return {
        timestamp: t.timestamp,
        total_value_usd: 0,
        cumulative_pnl_usd: cumulativePnl,
        sol_balance: 0,
        pnl: t.pnl,
        symbol: t.symbol,
      };
    });
  sendJson(res, 200, { snapshots });
}

function handleFees(_req: IncomingMessage, res: ServerResponse): void {
  const trades = tradeHistory.getTrades(500);
  const totalTrades = trades.length;
  const estimatedFees = totalTrades * 0.001;
  sendJson(res, 200, { total_fees: estimatedFees, trade_count: totalTrades, avg_fee: 0.001 });
}

function handleTokensPerformance(_req: IncomingMessage, res: ServerResponse): void {
  sendJson(res, 200, { tokens: [] });
}

async function handleDashboard(_req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!botInstance) {
    sendJson(res, 503, { error: 'Bot not running' });
    return;
  }
  try {
    const wallet = botInstance.getWallet();
    const [balance, solPrice] = await Promise.all([wallet.getBalance(), fetchSolPrice()]);
    const address = wallet.getPublicKey().toString();
    const usdValue = balance * solPrice;

    const rm = botInstance.getRiskManager();
    const rawPositions = rm.getPositions() as any[];
    const positions = rawPositions.map((p: any) => ({
      id: p.id, symbol: p.symbol, address: p.address ?? '',
      entry_price: p.entryPrice, current_price: p.currentPrice,
      size: p.size, remaining_size: p.remainingSize, entry_time: p.entryTime,
      stop_loss: p.stopLoss ?? null, take_profit: p.takeProfit ?? [],
      pnl_percent: p.entryPrice > 0 ? ((p.currentPrice - p.entryPrice) / p.entryPrice) * 100 : 0,
    }));

    const stats = tradeHistory.getStats();
    const recentTrades = tradeHistory.getTrades(20);

    sendJson(res, 200, {
      wallet: {
        address, total_usd: usdValue, total_sol: balance, sol_price: solPrice,
      },
      stats: {
        total_trades: stats.totalTrades, win_rate: stats.winRate,
        total_pnl: stats.totalPnl, daily_pnl: rm.getDailyPnL(),
        open_positions: positions.length, max_drawdown: rm.getMaxDrawdown(),
      },
      positions,
      recent_trades: recentTrades,
      sol_price: solPrice,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : 'Dashboard data failed' });
  }
}


async function handleWatchlistFormatted(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const config = loadConfig();
    const market = config.market;
    const limit = parseLimit(req.url?.split('?')[1] ?? '', market.topGainersCount ?? DEFAULT_LIMIT);
    const watchlistOverride = await resolveWatchlistOverride(market);
    const configWithLimit = { ...market, topGainersCount: limit };
    const candidates: Candidate[] = await getCandidates(configWithLimit, watchlistOverride);
    const now = new Date().toISOString();
    const sliced = candidates.slice(0, limit);
    const tokens = await Promise.all(sliced.map(async (c) => {
      let price = 0;
      if (price === 0 && c.address) {
        try {
          const pRes = await fetch(`https://api.dexscreener.com/token-pairs/v1/solana/${c.address}`, { headers: { accept: 'application/json' } });
          if (pRes.ok) {
            const pairs = (await pRes.json()) as { priceUsd?: string }[];
            if (Array.isArray(pairs) && pairs.length > 0) price = parseFloat(pairs[0]?.priceUsd ?? '0') || 0;
          }
        } catch { /* ignore */ }
      }
      return {
        address: c.address,
        symbol: c.symbol,
        name: c.symbol,
        price,
        price_change: c.priceChange24h ?? 0,
        volume_24h: c.volume24h ?? 0,
        liquidity: c.liquidityUsd ?? 0,
        timeframe: '24h',
        last_updated: now,
      };
    }));
    sendJson(res, 200, {
      tokens,
      total_tokens: tokens.length,
      stats: {},
      last_update: now,
      updated_at: now,
    });
  } catch {
    const now = new Date().toISOString();
    sendJson(res, 200, { tokens: [], total_tokens: 0, stats: {}, last_update: now, updated_at: now });
  }
}

export function createApiServer(port: number, bot?: BotInterface): void {
  if (bot) {
    botInstance = bot;
  }
  tradeHistory.setOnTradeAdded((t) => broadcastWs("trade_update", t));

  const server = createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      sendCorsPreflight(res);
      return;
    }
    const pathRaw = req.url?.split('?')[0] ?? '';
    const path = pathRaw.replace(/\/$/, '') || '/';

    if (req.method === 'GET') {
      switch (path) {
        case '/api/candidates':
          await handleCandidates(req, res);
          return;
        case '/api/watchlist':
          await handleWatchlistFormatted(req, res);
          return;
        case '/api/logs':
          handleLogs(req, res);
          return;
        case '/api/portfolio/history':
        case '/api/trades/history':
          handlePortfolioHistory(req, res);
          return;
        case '/api/wallet':
          await handleWallet(req, res);
          return;
        case '/api/stats':
          handleStats(req, res);
          return;
        case '/api/positions':
          handlePositions(req, res);
          return;
        case '/api/trades':
          handleTrades(req, res);
          return;
        case '/api/trades/sync':
          await handleTradesSync(req, res);
          return;
        case '/api/health':
          await handleHealth(req, res);
          return;
        case '/api/scan/status':
        case '/api/last-scan':
          handleScanStatus(req, res);
          return;
        case '/api/fees':
          handleFees(req, res);
          return;
        case '/api/tokens/performance':
          handleTokensPerformance(req, res);
          return;
        case '/api/dashboard':
          await handleDashboard(req, res);
          return;
        case '/api/webhook':
        case '/webhook':
          res.writeHead(405, { 'Content-Type': 'application/json', Allow: 'POST' });
          res.end(JSON.stringify({ error: 'Method Not Allowed', message: 'Use POST for webhook' }));
          return;
        case '/watchlist':
        case '/':
          const cardPath = join(process.cwd(), 'public', 'watchlist-card.html');
          try {
            if (existsSync(cardPath)) {
              const html = readFileSync(cardPath, 'utf-8');
              res.writeHead(200, { 'Content-Type': 'text/html' });
              res.end(html);
              return;
            }
          } catch {
            // fall through to 404
          }
          break;
      }
    }

    if (req.method === 'POST' || req.method === 'PUT') {
      const pathPost = (req.url?.split('?')[0] ?? '').replace(/\/$/, '') || '/';
      switch (pathPost) {
        case '/api/webhook':
        case '/webhook':
          await handleWebhook(req, res);
          return;
        case '/api/trade/buy':
        case '/api/trade/sell':
        case '/api/position/close':
        case '/api/position/update':
        case '/api/watchlist/refresh':
          sendJson(res, 501, { error: 'Manual trading not implemented - bot handles trading automatically' });
          return;
      }
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (request, socket, head) => {
    const path = request.url?.split('?')[0] ?? '';
    if (path === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wsClients.add(ws);
        ws.on('close', () => wsClients.delete(ws));
        ws.on('error', () => wsClients.delete(ws));
      });
    } else {
      socket.destroy();
    }
  });

  server.listen(port, () => {
    console.info('API server listening on port ' + String(port) + ' (WebSocket /ws)');
  });
}

export function setBotInstance(bot: BotInterface): void {
  botInstance = bot;
}
