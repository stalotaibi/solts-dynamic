'use client'

import { useQuery } from '@tanstack/react-query'
import { PieChart, Pie, Cell, ResponsiveContainer, Legend, Tooltip } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { Target } from 'lucide-react'
import { POLL, RISK } from '@/lib/config'

const COLORS = {
  wins: '#22c55e',
  losses: '#ef4444',
}

export function WinLossPieChart() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['stats'],
    queryFn: api.getStats,
    refetchInterval: POLL.winLoss,
  })

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Win/Loss Distribution</CardTitle>
          <CardDescription>Error loading data</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex h-[300px] items-center justify-center text-muted-foreground">
            Failed to load win/loss data
          </div>
        </CardContent>
      </Card>
    )
  }

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Win/Loss Distribution</CardTitle>
          <CardDescription>Loading...</CardDescription>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-[300px] w-full" />
        </CardContent>
      </Card>
    )
  }

  const wins = data?.win_count || 0
  const losses = data?.loss_count || 0
  const winRate = data?.win_rate || 0
  const totalTrades = wins + losses

  const chartData = [
    { name: 'Wins', value: wins, color: COLORS.wins },
    { name: 'Losses', value: losses, color: COLORS.losses },
  ]

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Target className="h-5 w-5" />
          Win/Loss Distribution
        </CardTitle>
        <CardDescription>
          Your trading performance breakdown
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col items-center">
          <ResponsiveContainer width="100%" height={250}>
            <PieChart>
              <Pie
                data={chartData}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={90}
                paddingAngle={5}
                dataKey="value"
              >
                {chartData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  backgroundColor: 'hsl(var(--background))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: '6px',
                }}
                formatter={(value: any, name?: string) => [
                  `${value} trades (${((totalTrades > 0 ? (value / totalTrades) * 100 : 0)).toFixed(1)}%)`,
                  name || '',
                ]}
              />
              <Legend />
            </PieChart>
          </ResponsiveContainer>

          <div className="mt-4 text-center">
            <div className="text-4xl font-bold" style={{ color: winRate >= RISK.winRateGreen ? COLORS.wins : COLORS.losses }}>
              {(winRate ?? 0).toFixed(1)}%
            </div>
            <p className="text-sm text-muted-foreground">Win Rate</p>
            <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-muted-foreground">Total Trades</p>
                <p className="text-lg font-semibold">{totalTrades}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Net P/L</p>
                <p className={`text-lg font-semibold ${(data?.total_net_pnl || 0) >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                  ${(data?.total_net_pnl || 0).toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
