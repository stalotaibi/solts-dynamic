"use client";

import { useTokenPrice } from "@/lib/hooks/usePriceUpdates"
import { Card } from "./ui/card"
import { TrendingUp, TrendingDown } from "lucide-react"

interface PriceTickerProps {
  tokenAddress: string
  tokenSymbol: string
}

export function PriceTicker({ tokenAddress, tokenSymbol }: PriceTickerProps) {
  const { price, priceChange, isConnected } = useTokenPrice(tokenAddress)

  if (!isConnected) {
    return (
      <Card className="p-3">
        <div className="text-sm text-gray-500">Connecting...</div>
      </Card>
    )
  }

  return (
    <Card className="p-3">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm font-medium">{tokenSymbol}</div>
          <div className="text-lg font-bold">${(price ?? 0).toFixed(6)}</div>
        </div>
        <div className={`flex items-center ${priceChange >= 0 ? 'text-green-500' : 'text-red-500'}`}>
          {priceChange >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
          <span className="ml-1 text-sm">{(priceChange ?? 0).toFixed(2)}%</span>
        </div>
      </div>
    </Card>
  )
}