import axios from 'axios';
import type { WalletApiResponse, PortfolioHistoryResponse, WatchlistResponse, DashboardData } from '@/types';
import {
  getApiBaseUrl,
  API_TIMEOUT_MS,
  WATCHLIST_API_TIMEOUT_MS,
  LIMITS,
  API_PORT,
} from './config';

const API_BASE_URL = getApiBaseUrl();

if (typeof window !== 'undefined') {
  console.log('API Base URL:', API_BASE_URL);
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT_MS,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config) => {
  const apiKey = process.env.NEXT_PUBLIC_API_KEY;
  if (apiKey) {
    config.params = { ...config.params, key: apiKey };
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.code === 'ECONNREFUSED') {
      console.error(`API Error: Cannot connect to backend at port ${API_PORT}`);
    } else if (error.code === 'ECONNABORTED') {
      console.error(`API Error: timeout of ${error.config?.timeout ?? API_TIMEOUT_MS}ms exceeded`);
    } else if (error.response?.status === 401) {
      console.error('API Error: Unauthorized');
    } else {
      console.error('API Error:', error.message);
    }
    return Promise.reject(error);
  }
);

export const api = {
  getWalletData: async (): Promise<WalletApiResponse> => {
    const response = await apiClient.get<WalletApiResponse>('/api/wallet');
    return response.data;
  },

  getDashboardData: async (): Promise<DashboardData> => {
    const response = await apiClient.get<DashboardData>('/api/dashboard');
    return response.data;
  },

  getStats: async () => {
    const response = await apiClient.get('/api/stats');
    return response.data;
  },

  getPositions: async () => {
    const response = await apiClient.get('/api/positions');
    return response.data;
  },

  getTrades: async (limit = LIMITS.tradesApiDefault, offset = 0, type?: 'BUY' | 'SELL') => {
    const response = await apiClient.get('/api/trades', {
      params: { limit, offset, type }
    });
    return response.data;
  },

  getTradeHistory: async (period: '24h' | '7d' | '30d' = '24h', symbol?: string) => {
    const response = await apiClient.get('/api/trades/history', {
      params: { period, symbol }
    });
    return response.data;
  },

  getPortfolioHistory: async (period: '24h' | '7d' | '30d' = '7d') => {
    const response = await apiClient.get('/api/portfolio/history', {
      params: { period }
    });
    return response.data;
  },

  getTokenPerformance: async () => {
    const response = await apiClient.get('/api/tokens/performance');
    return response.data;
  },

  getFeeBreakdown: async (period: '24h' | '7d' | '30d' = '7d') => {
    const response = await apiClient.get('/api/fees', {
      params: { period }
    });
    return response.data;
  },

  getHealth: async () => {
    const response = await apiClient.get('/api/health');
    return response.data;
  },

  getLogs: async (limit = LIMITS.logsDefault, level?: string) => {
    const response = await apiClient.get('/api/logs', {
      params: { limit, level }
    });
    return response.data;
  },

  getWatchlist: async () => {
    const response = await apiClient.get<WatchlistResponse>('/api/watchlist', {
      params: { limit: LIMITS.watchlistApiLimit },
      timeout: WATCHLIST_API_TIMEOUT_MS,
    });
    return response.data;
  },

  refreshWatchlist: async () => {
    const response = await apiClient.post('/api/watchlist/refresh');
    return response.data;
  },

  executeBuy: async (params: {
    token_address: string;
    token_symbol: string;
    amount_usd: number;
    slippage: number;
    stop_loss?: number;
    take_profit?: number;
  }) => {
    const response = await apiClient.post('/api/trade/buy', params);
    return response.data;
  },

  executeSell: async (params: {
    token_address: string;
    token_symbol: string;
    amount_usd: number;
    slippage: number;
    stop_loss?: number;
    take_profit?: number;
  }) => {
    const response = await apiClient.post('/api/trade/sell', params);
    return response.data;
  },

  closePosition: async (params: {
    position_id: number;
    reason?: string;
    slippage: number;
  }) => {
    const response = await apiClient.post('/api/position/close', params);
    return response.data;
  },

  updatePosition: async (params: {
    position_id: number;
    stop_loss?: number;
    take_profit?: number;
  }) => {
    const response = await apiClient.put('/api/position/update', params);
    return response.data;
  },
};

export default apiClient;
