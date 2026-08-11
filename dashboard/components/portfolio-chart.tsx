'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { TrendingUp, DollarSign } from 'lucide-react'
import { POLL } from '@/lib/config'

type Period = '24h' | '7d' | '30d'

export function PortfolioChart() {
  const [period, setPeriod] = useState<Period>('7d')

  const { data, isLoading, error } = useQuery({
    queryKey: ['portfolio-history', period],
    queryFn: () => api.getPortfolioHistory(period),
    refetchInterval: POLL.portfolio,
  })

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Portfolio Value</CardTitle>
          <CardDescription>Error loading chart data</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex h-[300px] items-center justify-center text-muted-foreground">
            Failed to load portfolio data
          </div>
        </CardContent>
      </Card>
    )
  }

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Portfolio Value</CardTitle>
          <CardDescription>Loading chart...</CardDescription>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-[300px] w-full" />
        </CardContent>
      </Card>
    )
  }

  const chartData = data?.snapshots.map((snapshot: any) => ({
    timestamp: new Date(snapshot.timestamp).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: period === '24h' ? '2-digit' : undefined,
      minute: period === '24h' ? '2-digit' : undefined,
    }),
    portfolioValue: snapshot.total_value_usd,
    cumulativePnL: snapshot.cumulative_pnl_usd,
  })) || []

  const latestValue = chartData[chartData.length - 1]?.portfolioValue || 0
  const latestPnL = chartData[chartData.length - 1]?.cumulativePnL || 0

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <TrendingUp className="h-5 w-5" />
              Portfolio Value
            </CardTitle>
            <CardDescription>
              Track your total portfolio value and P/L over time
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
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="flex items-center gap-2">
            <DollarSign className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="text-sm text-muted-foreground">Portfolio Value</p>
              <p className="text-2xl font-bold">${(latestValue ?? 0).toFixed(2)}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="text-sm text-muted-foreground">Cumulative P/L</p>
              <p className={`text-2xl font-bold ${latestPnL >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                ${(latestPnL ?? 0).toFixed(2)}
              </p>
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
            <XAxis
              dataKey="timestamp"
              className="text-xs"
              tick={{ fill: 'hsl(var(--muted-foreground))' }}
            />
            <YAxis
              yAxisId="left"
              className="text-xs"
              tick={{ fill: 'hsl(var(--muted-foreground))' }}
              tickFormatter={(value) => `$${value}`}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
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
              formatter={(value: any) => [`$${(value ?? 0).toFixed(2)}`, '']}
            />
            <Legend />
            <Line
              yAxisId="left"
              type="monotone"
              dataKey="portfolioValue"
              name="Portfolio Value"
              stroke="hsl(var(--primary))"
              strokeWidth={2}
              dot={false}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="cumulativePnL"
              name="Cumulative P/L"
              stroke={latestPnL >= 0 ? '#22c55e' : '#ef4444'}
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  )
}
