'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, Cell } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { Wallet } from 'lucide-react'
import { POLL } from '@/lib/config'

type Period = '24h' | '7d' | '30d'

export function FeeBreakdownChart() {
  const [period, setPeriod] = useState<Period>('7d')

  const { data, isLoading, error } = useQuery({
    queryKey: ['fee-breakdown', period],
    queryFn: () => api.getFeeBreakdown(period),
    refetchInterval: POLL.fees,
  })

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Fee Breakdown</CardTitle>
          <CardDescription>Error loading data</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex h-[300px] items-center justify-center text-muted-foreground">
            Failed to load fee data
          </div>
        </CardContent>
      </Card>
    )
  }

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Fee Breakdown</CardTitle>
          <CardDescription>Loading...</CardDescription>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-[300px] w-full" />
        </CardContent>
      </Card>
    )
  }

  const chartData = [
    {
      name: 'Jupiter Fees',
      amount: data?.total_jupiter_fees || 0,
      fill: '#8b5cf6',
    },
    {
      name: 'Network Fees',
      amount: data?.total_network_fees || 0,
      fill: '#3b82f6',
    },
    {
      name: 'Priority Fees',
      amount: data?.total_priority_fees || 0,
      fill: '#06b6d4',
    },
  ]

  const totalFees = data?.total_fees || 0
  const tradeCount = data?.trade_count || 0
  const avgFeePerTrade = tradeCount > 0 ? totalFees / tradeCount : 0

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <Wallet className="h-5 w-5" />
              Fee Breakdown
            </CardTitle>
            <CardDescription>
              Understand where your trading fees go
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
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            <p className="text-sm text-muted-foreground">Total Fees</p>
            <p className="text-2xl font-bold text-red-500">${(totalFees ?? 0).toFixed(4)}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Avg per Trade</p>
            <p className="text-2xl font-bold">${(avgFeePerTrade ?? 0).toFixed(4)}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Total Trades</p>
            <p className="text-2xl font-bold">{tradeCount}</p>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={chartData} layout="vertical">
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
            <XAxis
              type="number"
              className="text-xs"
              tick={{ fill: 'hsl(var(--muted-foreground))' }}
              tickFormatter={(value) => `$${(value ?? 0).toFixed(4)}`}
            />
            <YAxis
              type="category"
              dataKey="name"
              className="text-xs"
              tick={{ fill: 'hsl(var(--muted-foreground))' }}
              width={120}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: 'hsl(var(--background))',
                border: '1px solid hsl(var(--border))',
                borderRadius: '6px',
              }}
              labelStyle={{ color: 'hsl(var(--foreground))' }}
              formatter={(value: any, name?: string) => {
                const percentage = totalFees > 0 ? (value / totalFees) * 100 : 0
                return [
                  <div key="tooltip" className="space-y-1">
                    <div>${(value ?? 0).toFixed(4)}</div>
                    <div className="text-xs text-muted-foreground">
                      {(percentage ?? 0).toFixed(1)}% of total
                    </div>
                  </div>,
                  name || '',
                ]
              }}
            />
            <Bar dataKey="amount" radius={[0, 4, 4, 0]}>
              {chartData.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>

        <div className="mt-6 space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="h-3 w-3 rounded-sm bg-[#8b5cf6]" />
              <span>Jupiter Fees</span>
            </div>
            <span className="font-medium">${(data?.total_jupiter_fees || 0).toFixed(4)}</span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="h-3 w-3 rounded-sm bg-[#3b82f6]" />
              <span>Network Fees</span>
            </div>
            <span className="font-medium">${(data?.total_network_fees || 0).toFixed(4)}</span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="h-3 w-3 rounded-sm bg-[#06b6d4]" />
              <span>Priority Fees</span>
            </div>
            <span className="font-medium">${(data?.total_priority_fees || 0).toFixed(4)}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
