"use client"

import { RISK, LIMITS } from "@/lib/config"
import { cn } from "@/lib/utils"
import { TrendingDown, Target, Activity, AlertTriangle } from "lucide-react"

interface CompactRiskGaugesProps {
  drawdownPct?: number
  winRate?: number
  activePositions?: number
  maxPositions?: number
  totalPnl?: number
  totalPnlPct?: number
  totalTrades?: number
  isLoading?: boolean
}

function MiniGauge({ label, value, max, color, icon: Icon, suffix, detail }: {
  label: string; value: number; max: number; color: string; icon: React.ElementType; suffix?: string; detail?: string
}) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0
  return (
    <div className="flex flex-col gap-1.5 p-3 rounded-lg border bg-card">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">{label}</span>
        </div>
        <span className={cn("text-sm font-bold", color)}>
          {typeof value === 'number' ? value.toFixed(1) : value}{suffix || ''}
        </span>
      </div>
      <div className="h-1.5 bg-muted rounded-full overflow-hidden">
        <div className={cn("h-full rounded-full transition-all", color.replace('text-', 'bg-'))} style={{ width: `${pct}%` }} />
      </div>
      {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
    </div>
  )
}

export function CompactRiskGauges({
  drawdownPct = 0,
  winRate = 0,
  activePositions = 0,
  maxPositions = LIMITS.maxPositionsFallback,
  totalPnl = 0,
  totalPnlPct = 0,
  totalTrades = 0,
  isLoading,
}: CompactRiskGaugesProps) {
  const winRatePct = winRate * 100
  const posUtil = maxPositions > 0 ? (activePositions / maxPositions) * 100 : 0

  const ddColor = drawdownPct > RISK.maxDrawdownPercent * RISK.drawdownCritical ? "text-red-500"
    : drawdownPct > RISK.maxDrawdownPercent * RISK.drawdownWarning ? "text-yellow-500" : "text-green-500"
  const wrColor = winRatePct >= RISK.winRateGreen ? "text-green-500"
    : winRatePct >= RISK.winRateYellow ? "text-yellow-500" : "text-red-500"
  const posColor = posUtil >= RISK.positionUtilCritical ? "text-red-500"
    : posUtil >= RISK.positionUtilWarning ? "text-yellow-500" : "text-blue-500"
  const pnlColor = totalPnl >= 0 ? "text-green-500" : "text-red-500"

  if (isLoading) {
    return <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 animate-pulse">
      {[1,2,3,4].map(i => <div key={i} className="h-20 rounded-lg bg-muted" />)}
    </div>
  }

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <MiniGauge label="Drawdown" value={drawdownPct} max={RISK.maxDrawdownPercent} color={ddColor} icon={TrendingDown} suffix="%" detail={`of ${RISK.maxDrawdownPercent}% limit`} />
      <MiniGauge label="Win Rate" value={winRatePct} max={100} color={wrColor} icon={Target} suffix="%" detail={`${totalTrades} trades`} />
      <MiniGauge label="Positions" value={activePositions} max={maxPositions} color={posColor} icon={Activity} detail={`${activePositions}/${maxPositions} slots`} />
      <MiniGauge label="Total P/L" value={totalPnl} max={Math.abs(totalPnl) || 1} color={pnlColor} icon={AlertTriangle} suffix="" detail={`${totalPnlPct >= 0 ? '+' : ''}${totalPnlPct.toFixed(1)}%`} />
    </div>
  )
}
