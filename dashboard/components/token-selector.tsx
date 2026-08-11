"use client"

import { useState, useMemo } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card"
import { Input } from "./ui/input"
import { Badge } from "./ui/badge"
import { Search, TrendingUp, TrendingDown, Droplets, DollarSign, Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatLargeNumber } from "@/lib/config"
import type { WatchlistToken } from "@/types"

interface TokenSelectorProps {
  tokens: WatchlistToken[]
  selectedToken: WatchlistToken | null
  onSelect: (token: WatchlistToken) => void
  isLoading?: boolean
}

export function TokenSelector({ tokens, selectedToken, onSelect, isLoading }: TokenSelectorProps) {
  const [search, setSearch] = useState("")

  const filtered = useMemo(() => {
    if (!search) return tokens
    const q = search.toLowerCase()
    return tokens.filter(t =>
      t.symbol.toLowerCase().includes(q) || t.name.toLowerCase().includes(q)
    )
  }, [tokens, search])

  return (
    <Card className="h-full">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Search className="h-4 w-4" />
          Select Token
        </CardTitle>
        <div className="relative mt-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search tokens..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="max-h-[500px] overflow-y-auto">
          {isLoading ? (
            <div className="p-6 text-center text-sm text-muted-foreground">Loading tokens...</div>
          ) : filtered.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">No tokens found</div>
          ) : (
            filtered.map((token) => {
              const isSelected = selectedToken?.address === token.address
              return (
                <button
                  key={token.address}
                  onClick={() => onSelect(token)}
                  className={cn(
                    "w-full flex items-center gap-3 px-4 py-3 text-left transition-colors border-b last:border-b-0",
                    isSelected ? "bg-primary/10 border-l-2 border-l-primary" : "hover:bg-accent"
                  )}
                >
                  <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <span className="text-xs font-bold text-primary">{token.symbol.slice(0, 2)}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm truncate">{token.symbol}</span>
                      {isSelected && <Check className="h-3.5 w-3.5 text-primary" />}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-0.5">
                        <DollarSign className="h-3 w-3" />{formatLargeNumber(token.volume_24h ?? 0)}
                      </span>
                      <span className="flex items-center gap-0.5">
                        <Droplets className="h-3 w-3" />{formatLargeNumber(token.liquidity ?? 0)}
                      </span>
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className={cn(
                      "flex items-center gap-1 text-sm font-semibold",
                      (token.price_change ?? 0) >= 0 ? "text-green-500" : "text-red-500"
                    )}>
                      {(token.price_change ?? 0) >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                      {Math.abs(token.price_change ?? 0).toFixed(2)}%
                    </div>
                  </div>
                </button>
              )
            })
          )}
        </div>
      </CardContent>
    </Card>
  )
}
