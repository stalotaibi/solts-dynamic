"use client"

import { Skeleton } from "./ui/skeleton"
import { Badge } from "./ui/badge"
import { RISK, formatPrice } from "@/lib/config"
import { cn } from "@/lib/utils"
import { Shield, Wallet, TrendingUp, Activity, Target } from "lucide-react"

interface AccountHealthStripProps {
  solBalance?: number
  solUsd?: number
  totalUsd?: number
  totalSol?: number
  pnlUsd?: number
  pnlPercent?: number
  winRate?: number
  activePositions?: number
  maxPositions?: number
  tokensMonitored?: number
  isLoading?: boolean
}

export function AccountHealthStrip({
  solBalance = 0,
  solUsd = 0,
  totalUsd = 0,
  totalSol = 0,
  pnlUsd = 0,
  pnlPercent = 0,
  winRate = 0,
  activePositions = 0,
  maxPositions = 10,
  tokensMonitored = 0,
  isLoading,
}: AccountHealthStripProps) {
  const winRatePct = winRate * 100
  const riskLevel = getRiskLevel(pnlPercent, winRatePct, activePositions, maxPositions)

  if (isLoading) {
    return (
      <div className="flex items-center gap-4 p-3 rounded-lg border bg-card overflow-x-auto">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-8 w-[120px] flex-shrink-0" />
        ))}
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2 p-2 rounded-lg border bg-card overflow-x-auto">
      {/* SOL Balance */}
      <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-muted/50 flex-shrink-0">
        <Wallet className="h-3 w-3 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">SOL</span>
        <span className="text-sm font-semibold">{solBalance.toFixed(4)}</span>
        <span className="text-xs text-muted-foreground">(${solUsd.toFixed(2)})</span>
      </div>

      <div className="w-px h-5 bg-border/50 flex-shrink-0" />

      {/* Portfolio Value */}
      <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-muted/50 flex-shrink-0">
        <TrendingUp className="h-3 w-3 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">Portfolio</span>
        <span className="text-sm font-bold">${totalUsd.toFixed(2)}</span>
      </div>

      <div className="w-px h-5 bg-border/50 flex-shrink-0" />

      {/* P/L */}
      <div className="flex items-center gap-1 px-2 py-1.5 rounded-md flex-shrink-0"
        style={{ backgroundColor: pnlUsd >= 0 ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)' }}
      >
        <span className="text-xs text-muted-foreground">P/L</span>
        <span className={cn("text-sm font-bold", pnlUsd >= 0 ? "text-green-500" : "text-red-500")}>
          ${pnlUsd >= 0 ? "+" : ""}{pnlUsd.toFixed(2)}
        </span>
        <span className={cn("text-xs", pnlPercent >= 0 ? "text-green-500" : "text-red-500")}>
          ({pnlPercent >= 0 ? "+" : ""}{pnlPercent.toFixed(1)}%)
        </span>
      </div>

      <div className="w-px h-5 bg-border/50 flex-shrink-0" />

      {/* Win Rate */}
      <div className="flex items-center gap-1 px-2 py-1.5 rounded-md bg-muted/50 flex-shrink-0">
        <Activity className="h-3 w-3 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">Win</span>
        <span className={cn("text-sm font-semibold",
          winRatePct >= RISK.winRateGreen ? "text-green-500" :
          winRatePct >= RISK.winRateYellow ? "text-yellow-500" : "text-red-500"
        )}>
          {winRatePct.toFixed(1)}%
        </span>
      </div>

      <div className="w-px h-5 bg-border/50 flex-shrink-0" />

      {/* Positions */}
      <div className="flex items-center gap-1 px-2 py-1.5 rounded-md bg-muted/50 flex-shrink-0">
        <Target className="h-3 w-3 text-muted-foreground" />
        <span className="text-xs font-semibold">{activePositions}/{maxPositions}</span>
      </div>

      {/* Risk Badge */}
      <div className="ml-auto flex-shrink-0">
        <Badge className={cn("text-xs",
          riskLevel === 'low' && "bg-green-500 hover:bg-green-600",
          riskLevel === 'medium' && "bg-yellow-500 hover:bg-yellow-600",
          riskLevel === 'high' && "bg-red-500 hover:bg-red-600"
        )}>
          <Shield className="h-3 w-3 mr-1" />
          {riskLevel.toUpperCase()}
        </Badge>
      </div>
    </div>
  )
}

function getRiskLevel(pnlPct: number, winRatePct: number, active: number, max: number): 'low' | 'medium' | 'high' {
  const util = max > 0 ? (active / max) * 100 : 0
  if (Math.abs(pnlPct) > 80 || (winRatePct < RISK.winRateRed && winRatePct > 0)) return 'high'
  if (Math.abs(pnlPct) > 50 || winRatePct < RISK.winRateYellow || util >= RISK.positionUtilCritical) return 'medium'
  return 'low'
}
