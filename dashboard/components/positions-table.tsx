"use client"

import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card"
import { Skeleton } from "./ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table"
import {
  ArrowUpRight,
  ArrowDownRight,
  Target,
  XCircle,
  Wallet,
  TrendingUp,
  Activity,
  Clock,
  Shield,
  ExternalLink
} from "lucide-react"
import type { Position } from "@/types"
import { cn } from "@/lib/utils"
import { RISK, TRADING, formatPrice, explorerTokenUrl } from "@/lib/config"
import { api } from "@/lib/api"

interface PositionsTableProps {
  positions: Position[]
  isLoading?: boolean
}

export function PositionsTable({ positions, isLoading }: PositionsTableProps) {
  const activeTrades = positions.filter(p => p.is_active_trade)
  const holdings = positions.filter(p => !p.is_active_trade)
  const totalHoldingsValue = holdings.reduce((sum, p) => sum + (p.amount_usd ?? 0), 0)

  const handleClosePosition = async (position: Position) => {
    if (!position.database_id) return
    try {
      await api.closePosition({
        position_id: position.database_id,
        reason: 'Manual close from dashboard',
        slippage: TRADING.closeSlippage,
      })
    } catch (err) {
      console.error('Failed to close position:', err)
    }
  }

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Activity className="h-5 w-5" />
            Positions & Holdings
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-4">
                <Skeleton className="h-12 w-12 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-[200px]" />
                  <Skeleton className="h-3 w-[150px]" />
                </div>
                <Skeleton className="h-8 w-[80px]" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  if (positions.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Activity className="h-5 w-5" />
            Positions & Holdings
          </CardTitle>
          <CardDescription>Currently held positions</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <Target className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-sm text-muted-foreground">No active positions or holdings</p>
            <p className="text-xs text-muted-foreground mt-1">
              Waiting for buy signals...
            </p>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      {/* Active Trades Section */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <TrendingUp className="h-5 w-5" />
                Active Trades
              </CardTitle>
              <CardDescription>
                {activeTrades.length} active trade{activeTrades.length !== 1 ? 's' : ''}
              </CardDescription>
            </div>
            {activeTrades.length > 0 && (
              <Badge variant="outline" className="text-sm">
                <Activity className="h-3 w-3 mr-1" />
                Live
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {activeTrades.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-6 text-center border border-dashed rounded-lg">
              <Target className="h-8 w-8 text-muted-foreground mb-3" />
              <p className="text-sm text-muted-foreground">No active trades</p>
              <p className="text-xs text-muted-foreground mt-1">
                Bot is scanning for entry signals...
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Token</TableHead>
                    <TableHead>Entry</TableHead>
                    <TableHead>Current</TableHead>
                    <TableHead>RSI</TableHead>
                    <TableHead>Size</TableHead>
                    <TableHead>P/L</TableHead>
                    <TableHead>Stop Loss</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead className="text-right">Close</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeTrades.map((position, index) => {
                    const distPct = position.stop_loss > 0
                      ? ((position.current_price - position.stop_loss) / position.current_price * 100)
                      : 100
                    const riskColor = distPct < RISK.stopDistanceRed ? "border-red-500 bg-red-500/5"
                      : distPct < RISK.stopDistanceYellow ? "border-yellow-500 bg-yellow-500/5"
                      : "border-green-500/20"
                    return (
                    <TableRow key={`trade-${index}`} className={cn("border-l-4", riskColor)}>
                      <TableCell className="font-semibold">
                        <div>
                          <span>{position.symbol}</span>
                          <div className="text-xs text-muted-foreground">{position.name}</div>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-sm">{formatPrice(position.entry_price)}</TableCell>
                      <TableCell className="font-mono text-sm">
                        <div>
                          <span>{formatPrice(position.current_price)}</span>
                          {position.highest_price && position.highest_price > position.entry_price && (
                            <div className="text-xs text-muted-foreground">
                              {(position.highest_price ? ((position.current_price - position.highest_price) / position.highest_price * 100).toFixed(1) : '0')}% from peak
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        {(position.rsi ?? 0) > 0 ? (
                          <Badge
                            className={cn(
                              "font-mono",
                              (position.rsi ?? 0) < RISK.rsiOversold && "bg-red-500",
                              (position.rsi ?? 0) > RISK.rsiOverbought && "bg-green-500",
                              (position.rsi ?? 0) >= RISK.rsiOversold && (position.rsi ?? 0) <= RISK.rsiOverbought && "bg-yellow-500"
                            )}
                          >
                            {(position.rsi ?? 0).toFixed(0)}
                          </Badge>
                        ) : <span className="text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell className="font-mono text-sm">${(position.amount_usd ?? 0).toFixed(4)}</TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className={cn(
                            "font-semibold",
                            (position.pnl_percent ?? 0) >= 0 ? "text-green-500" : "text-red-500"
                          )}>
                            {(position.pnl_percent ?? 0) >= 0 ? "+" : ""}{(position.pnl_percent ?? 0).toFixed(2)}%
                          </span>
                          <span className="text-xs text-muted-foreground">
                            ${(position.pnl_usd ?? 0) >= 0 ? "+" : ""}{(position.pnl_usd ?? 0).toFixed(4)}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-mono text-sm">{formatPrice(position.stop_loss)}</span>
                          {position.is_trailing && (
                            <Badge variant="outline" className="w-fit text-xs gap-1">
                              <Shield className="h-3 w-3" /> Trailing
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        <div className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {position.duration || '-'}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-500 hover:text-red-600 hover:bg-red-500/10"
                          onClick={() => handleClosePosition(position)}
                          title="Close position"
                        >
                          <XCircle className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Token Holdings Section */}
      {holdings.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Wallet className="h-5 w-5" />
                  Token Holdings
                </CardTitle>
                <CardDescription>
                  {holdings.length} token{holdings.length !== 1 ? 's' : ''} in wallet
                  {' '}· Total value: ${totalHoldingsValue.toFixed(4)}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {holdings
                .sort((a, b) => (b.amount_usd ?? 0) - (a.amount_usd ?? 0))
                .map((holding, index) => (
                <div
                  key={`holding-${index}`}
                  className="flex items-center gap-3 p-3 rounded-lg border hover:bg-accent/50 transition-colors"
                >
                  {/* Token Icon */}
                  <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <span className="text-sm font-bold text-primary">
                      {holding.symbol.slice(0, 2)}
                    </span>
                  </div>

                  {/* Token Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold truncate">{holding.symbol}</span>
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      {holding.name}
                    </div>
                  </div>

                  {/* Value */}
                  <div className="text-right flex-shrink-0">
                    <div className="font-semibold text-sm">
                      ${(holding.amount_usd ?? 0).toFixed(4)}
                    </div>
                    <div className="text-xs text-muted-foreground font-mono">
                      {formatPrice(holding.current_price)}
                    </div>
                  </div>

                  {/* Solscan Link */}
                  <a
                    href={explorerTokenUrl(holding.symbol)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground hover:text-primary transition-colors flex-shrink-0"
                    title="View on Solscan"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
