"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card"
import { Badge } from "./ui/badge"
import { Skeleton } from "./ui/skeleton"
import { Shield, AlertTriangle, TrendingDown, Activity, Timer, Target } from "lucide-react"
import { cn } from "@/lib/utils"
import { RISK, LIMITS } from "@/lib/config"

interface RiskDashboardProps {
  stats?: {
    total_trades?: number
    win_count?: number
    loss_count?: number
    win_rate?: number
    active_positions?: number
    max_positions?: number
    tokens_monitored?: number
  }
  wallet?: {
    total_pnl_usd?: number
    total_pnl_percent?: number
    total_usd?: number
    initial_balance_usd?: number
  }
  isLoading?: boolean
}

export function RiskDashboard({ stats, wallet, isLoading }: RiskDashboardProps) {
  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Risk Overview
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-24 rounded-lg" />
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  const totalPnl = wallet?.total_pnl_usd ?? 0
  const totalPnlPct = wallet?.total_pnl_percent ?? 0
  const winRate = (stats?.win_rate ?? 0) * 100
  const activePositions = stats?.active_positions ?? 0
  const maxPositions = stats?.max_positions ?? LIMITS.maxPositionsFallback
  const positionUtilization = maxPositions > 0 ? (activePositions / maxPositions) * 100 : 0

  const initialBalance = wallet?.initial_balance_usd ?? 0
  const currentBalance = wallet?.total_usd ?? 0
  const drawdownPct = initialBalance > 0 && currentBalance < initialBalance
    ? ((initialBalance - currentBalance) / initialBalance) * 100
    : 0

  const maxDrawdownLimit = RISK.maxDrawdownPercent
  const drawdownRatio = maxDrawdownLimit > 0 ? drawdownPct / maxDrawdownLimit : 0

  const winCount = stats?.win_count ?? 0
  const lossCount = stats?.loss_count ?? 0
  const totalTrades = stats?.total_trades ?? 0
  const streak = calculateStreak(winCount, lossCount, totalTrades)

  const overallRisk = getOverallRisk(drawdownRatio, winRate, positionUtilization)

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5" />
              Risk Overview
            </CardTitle>
            <CardDescription>Monitor your trading risk exposure</CardDescription>
          </div>
          <Badge
            className={cn(
              "text-sm",
              overallRisk === 'low' && "bg-green-500 hover:bg-green-600",
              overallRisk === 'medium' && "bg-yellow-500 hover:bg-yellow-600",
              overallRisk === 'high' && "bg-red-500 hover:bg-red-600"
            )}
          >
            {overallRisk === 'low' && '✓ Low Risk'}
            {overallRisk === 'medium' && '⚠ Medium Risk'}
            {overallRisk === 'high' && '🔴 High Risk'}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Drawdown */}
          <div className={cn(
            "p-4 rounded-lg border",
            drawdownRatio >= RISK.drawdownCritical ? "border-red-500 bg-red-500/5" :
            drawdownRatio >= RISK.drawdownWarning ? "border-yellow-500 bg-yellow-500/5" :
            "border-border"
          )}>
            <div className="flex items-center gap-2 mb-2">
              <TrendingDown className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Drawdown</span>
            </div>
            <div className={cn(
              "text-2xl font-bold",
              drawdownPct > RISK.maxDrawdownPercent * RISK.drawdownCritical ? "text-red-500" :
              drawdownPct > RISK.maxDrawdownPercent * RISK.drawdownWarning ? "text-yellow-500" :
              "text-green-500"
            )}>
              {drawdownPct.toFixed(1)}%
            </div>
            <div className="mt-2 h-2 bg-muted rounded-full overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  drawdownRatio >= RISK.drawdownCritical ? "bg-red-500" :
                  drawdownRatio >= RISK.drawdownWarning ? "bg-yellow-500" :
                  "bg-green-500"
                )}
                style={{ width: `${Math.min(drawdownRatio * 100, 100)}%` }}
              />
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              of {maxDrawdownLimit}% limit
            </div>
          </div>

          {/* Win Rate */}
          <div className={cn(
            "p-4 rounded-lg border",
            winRate < RISK.winRateYellow ? "border-red-500 bg-red-500/5" :
            winRate < RISK.winRateGreen ? "border-yellow-500 bg-yellow-500/5" :
            "border-border"
          )}>
            <div className="flex items-center gap-2 mb-2">
              <Target className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Win Rate</span>
            </div>
            <div className={cn(
              "text-2xl font-bold",
              winRate >= RISK.winRateGreen ? "text-green-500" :
              winRate >= RISK.winRateYellow ? "text-yellow-500" :
              "text-red-500"
            )}>
              {winRate.toFixed(1)}%
            </div>
            <div className="mt-2 h-2 bg-muted rounded-full overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full",
                  winRate >= RISK.winRateGreen ? "bg-green-500" :
                  winRate >= RISK.winRateYellow ? "bg-yellow-500" :
                  "bg-red-500"
                )}
                style={{ width: `${Math.min(winRate, 100)}%` }}
              />
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              {winCount}W / {lossCount}L
            </div>
          </div>

          {/* Position Utilization */}
          <div className="p-4 rounded-lg border">
            <div className="flex items-center gap-2 mb-2">
              <Activity className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Positions</span>
            </div>
            <div className="text-2xl font-bold">
              {activePositions}/{maxPositions}
            </div>
            <div className="mt-2 h-2 bg-muted rounded-full overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full",
                  positionUtilization >= RISK.positionUtilCritical ? "bg-red-500" :
                  positionUtilization >= RISK.positionUtilWarning ? "bg-yellow-500" :
                  "bg-blue-500"
                )}
                style={{ width: `${positionUtilization}%` }}
              />
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              {stats?.tokens_monitored ?? 0} tokens monitored
            </div>
          </div>

          {/* Daily P/L */}
          <div className={cn(
            "p-4 rounded-lg border",
            totalPnl < 0 ? "border-red-500/50 bg-red-500/5" : "border-border"
          )}>
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Total P/L</span>
            </div>
            <div className={cn(
              "text-2xl font-bold",
              totalPnl >= 0 ? "text-green-500" : "text-red-500"
            )}>
              ${totalPnl.toFixed(2)}
            </div>
            <div className={cn(
              "text-sm mt-1",
              totalPnlPct >= 0 ? "text-green-500" : "text-red-500"
            )}>
              {totalPnlPct >= 0 ? "+" : ""}{totalPnlPct.toFixed(2)}%
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              {totalTrades} total trades
            </div>
          </div>
        </div>

        {/* Risk Alerts */}
        {(drawdownRatio >= RISK.drawdownWarning || winRate < RISK.winRateYellow) && (
          <div className="mt-4 p-3 rounded-lg border border-yellow-500/50 bg-yellow-500/5">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-yellow-500 mt-0.5 flex-shrink-0" />
              <div className="text-sm">
                {drawdownRatio >= RISK.drawdownCritical && (
                  <p className="text-red-500 font-medium">Drawdown is approaching the limit ({drawdownPct.toFixed(1)}% of {maxDrawdownLimit}%)</p>
                )}
                {drawdownRatio >= RISK.drawdownWarning && drawdownRatio < RISK.drawdownCritical && (
                  <p className="text-yellow-500">Drawdown at {drawdownPct.toFixed(1)}% — monitor closely</p>
                )}
                {winRate < RISK.winRateYellow && winRate > 0 && (
                  <p className="text-yellow-500 mt-1">Win rate is low ({winRate.toFixed(1)}%) — consider adjusting strategy parameters</p>
                )}
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function calculateStreak(wins: number, losses: number, total: number): string {
  if (total === 0) return 'No trades'
  const ratio = total > 0 ? wins / total : 0
  if (ratio >= 0.6) return 'Winning'
  if (ratio <= 0.35) return 'Losing'
  return 'Mixed'
}

function getOverallRisk(drawdownRatio: number, winRate: number, posUtil: number): 'low' | 'medium' | 'high' {
  if (drawdownRatio >= RISK.drawdownCritical || (winRate < RISK.winRateRed && winRate > 0)) return 'high'
  if (drawdownRatio >= RISK.drawdownWarning || winRate < RISK.winRateYellow || posUtil >= RISK.positionUtilCritical) return 'medium'
  return 'low'
}
