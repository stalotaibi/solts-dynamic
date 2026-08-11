"use client"

import { useState, useEffect } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import { POLL, RETRY, LIMITS, retryDelay } from "@/lib/config"
import { DashboardHeader } from "@/components/dashboard-header"
import { AccountHealthStrip } from "@/components/account-health-strip"
import { TabNavigation, type TabId } from "@/components/tab-navigation"
import { CompactRiskGauges } from "@/components/compact-risk-gauges"
import { PortfolioChart } from "@/components/portfolio-chart"
import { CumulativePnLChart } from "@/components/cumulative-pnl-chart"
import { WinLossPieChart } from "@/components/win-loss-pie-chart"
import { PositionsTable } from "@/components/positions-table"
import { WatchlistPanel } from "@/components/watchlist-panel"
import { TradingControls, type TradeParams } from "@/components/trading-controls"
import { TokenDetailModal } from "@/components/token-detail-modal"
import { TradeHistory } from "@/components/trade-history"
import { FeeBreakdownChart } from "@/components/fee-breakdown-chart"
import { LiveLogs } from "@/components/live-logs"
import type { WatchlistToken } from "@/types"

export default function DashboardPage() {
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState<TabId>('dashboard')
  const [selectedToken, setSelectedToken] = useState<WatchlistToken | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)

  // --- Data fetching ---

  const { data: walletData, isLoading: isWalletLoading, isError: isWalletError, error: walletError } = useQuery({
    queryKey: ['wallet'],
    queryFn: api.getWalletData,
    refetchInterval: POLL.wallet,
  })

  const { data: statsData, isLoading: isStatsLoading } = useQuery({
    queryKey: ['stats'],
    queryFn: api.getStats,
    refetchInterval: POLL.stats,
  })

  const { data: positionsData, isLoading: isPositionsLoading } = useQuery({
    queryKey: ['positions'],
    queryFn: api.getPositions,
    refetchInterval: POLL.positions,
    retry: RETRY.count,
    retryDelay,
  })

  const { data: logsData, isLoading: isLogsLoading } = useQuery({
    queryKey: ['logs'],
    queryFn: () => api.getLogs(LIMITS.logsDefault),
    refetchInterval: POLL.logs,
    retry: RETRY.count,
    retryDelay,
    enabled: activeTab === 'logs',
  })

  // --- Handlers ---

  const handleTokenClick = (token: WatchlistToken) => {
    setSelectedToken(token)
  }

  const handleTokenDetail = (token: WatchlistToken) => {
    setSelectedToken(token)
    setIsModalOpen(true)
  }

  const handleTrade = async (type: 'buy' | 'sell', params: TradeParams) => {
    const tradeParams = {
      token_address: params.tokenAddress,
      token_symbol: selectedToken?.symbol || '',
      amount_usd: params.amount,
      slippage: params.slippage,
      stop_loss: params.stopLoss,
      take_profit: params.takeProfit,
    }
    if (type === 'buy') await api.executeBuy(tradeParams)
    else await api.executeSell(tradeParams)
    queryClient.invalidateQueries({ queryKey: ['positions'] })
    queryClient.invalidateQueries({ queryKey: ['stats'] })
  }

  // --- Derived values ---

  const solToken = walletData?.tokens?.find((t: any) => t.symbol === 'SOL')
  const pnlUsd = Number(walletData?.total_pnl_usd ?? 0) || 0
  const pnlPct = Number(walletData?.total_pnl_percent ?? 0) || 0
  const drawdownPct = walletData?.initial_balance_usd && walletData.total_usd < walletData.initial_balance_usd
    ? ((walletData.initial_balance_usd - walletData.total_usd) / walletData.initial_balance_usd) * 100
    : 0

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <DashboardHeader
        isLoading={isWalletLoading}
        isConnected={!isWalletLoading && !isWalletError}
        lastUpdate={walletData?.timestamp ? new Date(walletData.timestamp).toLocaleTimeString() : ''}
      />

      {/* Sticky account bar + tabs */}
      <div className="sticky top-0 z-40 bg-background/95 backdrop-blur border-b">
        <div className="container mx-auto px-4 py-2 space-y-2">
          <AccountHealthStrip
            solBalance={solToken?.balance ?? 0}
            solUsd={solToken?.value_usd ?? 0}
            totalUsd={walletData?.total_usd ?? 0}
            totalSol={walletData?.total_sol ?? 0}
            pnlUsd={pnlUsd}
            pnlPercent={pnlPct}
            winRate={statsData?.win_rate ?? 0}
            activePositions={statsData?.active_positions ?? 0}
            maxPositions={statsData?.max_positions ?? LIMITS.maxPositionsFallback}
            tokensMonitored={statsData?.tokens_monitored ?? 0}
            isLoading={isWalletLoading && isStatsLoading}
          />
          <TabNavigation activeTab={activeTab} onTabChange={setActiveTab} />
        </div>
      </div>

      {/* Tab content */}
      <main className="container mx-auto px-4 py-4 flex-1">

        {/* ========== DASHBOARD TAB ========== */}
        {activeTab === 'dashboard' && (
          <div className="space-y-4">
            {/* Risk Gauges */}
            <CompactRiskGauges
              drawdownPct={drawdownPct}
              winRate={statsData?.win_rate ?? 0}
              activePositions={statsData?.active_positions ?? 0}
              maxPositions={statsData?.max_positions ?? LIMITS.maxPositionsFallback}
              totalPnl={pnlUsd}
              totalPnlPct={pnlPct}
              totalTrades={statsData?.total_trades ?? 0}
              isLoading={isStatsLoading}
            />

            {/* Active Trades + Holdings */}
            <PositionsTable
              positions={positionsData?.positions || []}
              isLoading={isPositionsLoading}
            />

            {/* Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <PortfolioChart />
              <CumulativePnLChart />
            </div>
          </div>
        )}

        {/* ========== WATCHLIST TAB ========== */}
        {activeTab === 'watchlist' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Watchlist - 2 columns (renders first on mobile) */}
            <div className="lg:col-span-2 order-1">
              <WatchlistPanel onTokenClick={handleTokenClick} />
            </div>

            {/* Trading Controls - 1 column, sticky on desktop */}
            <div className="order-2 lg:sticky lg:top-[140px] lg:self-start">
              <TradingControls
                tokenAddress={selectedToken?.address}
                tokenSymbol={selectedToken?.symbol}
                currentPrice={selectedToken?.price}
                onTrade={handleTrade}
              />
            </div>
          </div>
        )}

        {/* ========== HISTORY TAB ========== */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            <TradeHistory />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <WinLossPieChart />
              <FeeBreakdownChart />
            </div>
          </div>
        )}

        {/* ========== LOGS TAB ========== */}
        {activeTab === 'logs' && (
          <LiveLogs
            logs={logsData?.logs || []}
            isLoading={isLogsLoading}
            maxHeight="calc(100vh - 220px)"
          />
        )}

      </main>

      {/* Token Detail Modal */}
      {selectedToken && (
        <TokenDetailModal
          token={selectedToken}
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </div>
  )
}
