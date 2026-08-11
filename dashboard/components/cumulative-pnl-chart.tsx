'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { TrendingUp, TrendingDown } from 'lucide-react'
import { POLL } from '@/lib/config'

type Period = '24h' | '7d' | '30d'

export function CumulativePnLChart() {
  const [period, setPeriod] = useState<Period>('7d')

  const { data, isLoading, error } = useQuery({
    queryKey: ['portfolio-history', period],
    queryFn: () => api.getPortfolioHistory(period),
    refetchInterval: POLL.pnlChart,
  })

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Cumulative P/L</CardTitle>
          <CardDescription>Error loading data</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex h-[300px] items-center justify-center text-muted-foreground">
            Failed to load P/L data
          </div>
        </CardContent>
      </Card>
    )
  }

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Cumulative P/L</CardTitle>
          <CardDescription>Loading...</CardDescription>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-[300px] w-full" />
        </CardContent>
      </Card>
    )
  }

  // Use portfolio snapshots for accurate P/L tracking
  // Filter out invalid snapshots where total_value_usd is 0 (price fetching failed)
  const chartData = data?.snapshots
    ?.filter((snapshot: any) => snapshot.total_value_usd > 0)
    ?.map((snapshot: any, index: number) => {
      return {
        timestamp: new Date(snapshot.timestamp).toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: period === '24h' ? '2-digit' : undefined,
          minute: period === '24h' ? '2-digit' : undefined,
        }),
        pnl: snapshot.cumulative_pnl_usd,
        totalValue: snapshot.total_value_usd,
        snapshotNumber: index + 1,
      }
    }) || []

  const finalPnL = chartData[chartData.length - 1]?.pnl || 0
  const totalTrades = data?.snapshots?.[data.snapshots.length - 1]?.total_trades || 0
  const winCount = data?.snapshots?.[data.snapshots.length - 1]?.win_count || 0
  const lossCount = data?.snapshots?.[data.snapshots.length - 1]?.loss_count || 0
  const isProfit = finalPnL >= 0

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              {isProfit ? (
                <TrendingUp className="h-5 w-5 text-green-500" />
              ) : (
                <TrendingDown className="h-5 w-5 text-red-500" />
              )}
              Cumulative P/L
            </CardTitle>
            <CardDescription>
              Track how your profits accumulate over time
            </CardDescription>
          </div>
          <Tabs value={period} onValueChange={(v) => setPeriod(v as Period)}>
            <TabsList>
              <TabsTrigger value="24h">24H</TabsTrigger>
              <TabsTrigger value="7d">7D</TabsTrigger>
              <TabsTrigger value="30d">30D</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <div className="mt-4">
          <div className={`text-3xl font-bold ${isProfit ? 'text-green-500' : 'text-red-500'}`}>
            ${(finalPnL ?? 0).toFixed(2)}
          </div>
          <p className="text-sm text-muted-foreground">
            {totalTrades} trades • {winCount} wins • {lossCount} losses
          </p>
        </div>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={300}>
          <AreaChart data={chartData}>
            <defs>
              <linearGradient id="colorPnL" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="5%"
                  stopColor={isProfit ? '#22c55e' : '#ef4444'}
                  stopOpacity={0.8}
                />
                <stop
                  offset="95%"
                  stopColor={isProfit ? '#22c55e' : '#ef4444'}
                  stopOpacity={0.1}
                />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
            <XAxis
              dataKey="timestamp"
              className="text-xs"
              tick={{ fill: 'hsl(var(--muted-foreground))' }}
            />
            <YAxis
              className="text-xs"
              tick={{ fill: 'hsl(var(--muted-foreground))' }}
              tickFormatter={(value) => `$${value}`}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: 'hsl(var(--background))',
                border: '1px solid hsl(var(--border))',
                borderRadius: '6px',
              }}
              labelStyle={{ color: 'hsl(var(--foreground))' }}
              formatter={(value: any, name?: string, props?: any) => {
                if (name === 'pnl' && props) {
                  return [
                    <div key="tooltip" className="space-y-1">
                      <div>Cumulative P/L: ${(value ?? 0).toFixed(2)}</div>
                      <div className="text-xs text-muted-foreground">
                        Portfolio Value: ${((props.payload?.totalValue ?? 0)).toFixed(2)}
                      </div>
                    </div>,
                    '',
                  ]
                }
                return [value, name || '']
              }}
            />
            <Area
              type="monotone"
              dataKey="pnl"
              stroke={isProfit ? '#22c55e' : '#ef4444'}
              fill="url(#colorPnL)"
              strokeWidth={2}
            />
          </AreaChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  )
}
