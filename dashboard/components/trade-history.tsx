"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import { Skeleton } from "./ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table"
import {
  ArrowUpRight,
  ArrowDownRight,
  History,
  ChevronLeft,
  ChevronRight,
  Filter
} from "lucide-react"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"
import { LIMITS, POLL, retryDelay } from "@/lib/config"
import type { Trade } from "@/types"

function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '-'
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`
}

export function TradeHistory() {
  const [page, setPage] = useState(0)
  const [typeFilter, setTypeFilter] = useState<'BUY' | 'SELL' | undefined>(undefined)

  const { data, isLoading } = useQuery({
    queryKey: ['trades', page, typeFilter],
    queryFn: () => api.getTrades(LIMITS.tradesPageSize, page * LIMITS.tradesPageSize, typeFilter),
    refetchInterval: POLL.trades,
  })

  const trades: Trade[] = data?.trades || []
  const totalTrades = data?.total || 0
  const totalPages = Math.max(1, Math.ceil(totalTrades / LIMITS.tradesPageSize))

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <History className="h-5 w-5" />
            Trade History
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center gap-4">
                <Skeleton className="h-8 w-[60px]" />
                <Skeleton className="h-4 w-[100px]" />
                <Skeleton className="h-4 w-[80px]" />
                <Skeleton className="h-4 w-[60px]" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <History className="h-5 w-5" />
              Trade History
            </CardTitle>
            <CardDescription>
              {totalTrades} total trades
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <Button
              variant={typeFilter === undefined ? "default" : "outline"}
              size="sm"
              onClick={() => { setTypeFilter(undefined); setPage(0) }}
            >
              All
            </Button>
            <Button
              variant={typeFilter === 'BUY' ? "default" : "outline"}
              size="sm"
              onClick={() => { setTypeFilter('BUY'); setPage(0) }}
              className={cn("h-7 text-xs", typeFilter === 'BUY' && "bg-green-500 hover:bg-green-600")}
            >
              Buys
            </Button>
            <Button
              variant={typeFilter === 'SELL' ? "default" : "outline"}
              size="sm"
              onClick={() => { setTypeFilter('SELL'); setPage(0) }}
              className={cn("h-7 text-xs", typeFilter === 'SELL' && "bg-red-500 hover:bg-red-600")}
            >
              Sells
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {trades.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <History className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-sm text-muted-foreground">No trades found</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Time</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Token</TableHead>
                    <TableHead>Price</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Net P/L</TableHead>
                    <TableHead>Fees</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Exit Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {trades.map((trade) => {
                    const price = trade.type === 'SELL' ? (trade.exit_price ?? 0) : (trade.entry_price ?? 0)
                    const netPnl = trade.net_profit_usd ?? 0
                    const pnlPct = trade.profit_percent ?? 0
                    return (
                    <TableRow key={trade.id}>
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                        {new Date(trade.timestamp).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <span className={cn(
                            "text-[10px] font-medium uppercase px-1.5 py-0.5 rounded border w-[38px] text-center inline-block",
                            trade.type === 'BUY'
                              ? "bg-green-500/15 text-green-500 border-green-500/30"
                              : "bg-red-500/15 text-red-500 border-red-500/30"
                          )}>
                          {trade.type}
                        </span>
                      </TableCell>
                      <TableCell className="font-semibold">{trade.symbol}</TableCell>
                      <TableCell className="font-mono text-sm">
                        ${(price).toFixed(price < 0.01 ? 6 : 4)}
                      </TableCell>
                      <TableCell className="text-sm">
                        <div className="flex flex-col">
                          <span>${(trade.amount_usd ?? 0).toFixed(4)}</span>
                          <span className="text-xs text-muted-foreground">
                            {(trade.amount_tokens ?? 0).toFixed(2)} tokens
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        {trade.type === 'SELL' ? (
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-center gap-1">
                              {netPnl >= 0 ? (
                                <ArrowUpRight className="h-3 w-3 text-green-500" />
                              ) : (
                                <ArrowDownRight className="h-3 w-3 text-red-500" />
                              )}
                              <span className={cn(
                                "text-sm font-semibold",
                                netPnl >= 0 ? "text-green-500" : "text-red-500"
                              )}>
                                {netPnl >= 0 ? "+" : ""}${netPnl.toFixed(4)}
                              </span>
                            </div>
                            <span className={cn(
                              "text-xs",
                              pnlPct >= 0 ? "text-green-500" : "text-red-500"
                            )}>
                              {pnlPct >= 0 ? "+" : ""}{pnlPct.toFixed(2)}%
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        ${(trade.total_fees_usd ?? 0).toFixed(4)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDuration(trade.duration_seconds)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-[180px] truncate" title={trade.exit_reason}>
                        {trade.exit_reason || '-'}
                      </TableCell>
                    </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between mt-4 pt-4 border-t">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(Math.max(0, page - 1))}
                  disabled={page === 0}
                >
                  <ChevronLeft className="h-4 w-4 mr-1" />
                  Previous
                </Button>
                <span className="text-sm text-muted-foreground">
                  Page {page + 1} of {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
                  disabled={page >= totalPages - 1}
                >
                  Next
                  <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
