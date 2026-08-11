"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import { Skeleton } from "./ui/skeleton"
import {
  TrendingUp,
  TrendingDown,
  Search,
  RefreshCw,
  Filter,
  ArrowUpRight,
  Clock,
  DollarSign,
  Droplets
} from "lucide-react"
import { cn } from "@/lib/utils"
import { LIMITS, formatLargeNumber } from "@/lib/config"
import { api } from "@/lib/api"
import { usePriceUpdates } from "@/lib/hooks/usePriceUpdates"
import type { WatchlistToken, WatchlistResponse } from "@/types"

interface WatchlistPanelProps {
  onTokenClick?: (token: WatchlistToken) => void
}

export function WatchlistPanel({
  onTokenClick
}: WatchlistPanelProps) {
  const [watchlistTokens, setWatchlistTokens] = useState<WatchlistToken[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedTimeframe, setSelectedTimeframe] = useState<string | null>(null)
  const [sortBy, setSortBy] = useState<"change" | "volume" | "liquidity">("change")
  const { priceUpdates, isConnected } = usePriceUpdates()

  // Fetch watchlist data (cap to LIMITS.watchlistDisplay for display)
  const fetchWatchlist = async () => {
    try {
      setIsLoading(true)
      const data = await api.getWatchlist()
      const tokens = data.tokens || []
      setWatchlistTokens(tokens.slice(0, LIMITS.watchlistDisplay))
    } catch (error) {
      console.error('Error fetching watchlist:', error)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchWatchlist()
  }, [])

  // Handle refresh
  const handleRefresh = () => {
    fetchWatchlist()
  }

  // Merge real-time price updates with watchlist data
  const getMergedTokens = () => {
    return watchlistTokens.map(token => {
      const priceUpdate = priceUpdates.get(token.address)
      if (priceUpdate) {
        return {
          ...token,
          price: priceUpdate.price,
          price_change: priceUpdate.price_change,
          volume_24h: priceUpdate.volume
        }
      }
      return token
    })
  }

  // Get merged tokens with real-time updates
  const mergedTokens = getMergedTokens()

  // Filter tokens by search and timeframe
  const filteredTokens = mergedTokens.filter(token => {
    const matchesSearch =
      token.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
      token.name.toLowerCase().includes(searchQuery.toLowerCase())

    const matchesTimeframe = !selectedTimeframe || token.timeframe === selectedTimeframe

    return matchesSearch && matchesTimeframe
  })

  // Sort tokens
  const sortedTokens = [...filteredTokens].sort((a, b) => {
    switch (sortBy) {
      case "change":
        return Math.abs(b.price_change) - Math.abs(a.price_change);
      case "volume":
        return b.volume_24h - a.volume_24h;
      case "liquidity":
        return b.liquidity - a.liquidity;
      default:
        return 0;
    }
  });

  // Get unique timeframes
  const timeframes = Array.from(new Set(watchlistTokens.map(t => t.timeframe)))



  // Get timeframe badge color
  const getTimeframeBadge = (timeframe: string) => {
    const colors: Record<string, string> = {
      "m5": "bg-red-500/10 text-red-500 border-red-500/20",
      "h1": "bg-orange-500/10 text-orange-500 border-orange-500/20",
      "h3": "bg-yellow-500/10 text-yellow-500 border-yellow-500/20",
      "h6": "bg-blue-500/10 text-blue-500 border-blue-500/20",
      "h24": "bg-purple-500/10 text-purple-500 border-purple-500/20",
    }
    return colors[timeframe] || "bg-gray-500/10 text-gray-500"
  }

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <TrendingUp className="h-5 w-5" />
            Dynamic Watchlist
          </CardTitle>
          <CardDescription>Loading top gainers...</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center gap-4 p-3 rounded-lg border">
                <Skeleton className="h-10 w-10 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-[120px]" />
                  <Skeleton className="h-3 w-[80px]" />
                  <div className="flex items-center gap-2 mt-1">
                    <Skeleton className="h-2 w-2 rounded-full" />
                    <Skeleton className="h-3 w-[60px]" />
                  </div>
                </div>
                <Skeleton className="h-6 w-[60px]" />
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
              <TrendingUp className="h-5 w-5" />
              Dynamic Watchlist
            </CardTitle>
            <CardDescription>
              {watchlistTokens.length} of {LIMITS.watchlistDisplay} tokens
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isLoading}
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
        </div>

        {/* Search and Filters */}
        <div className="flex flex-col gap-3 mt-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search tokens..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          {/* Timeframe filters */}
          <div className="flex items-center gap-2 flex-wrap">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <Button
              variant={selectedTimeframe === null ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedTimeframe(null)}
            >
              All
            </Button>
            {timeframes.map((tf) => (
              <Button
                key={tf}
                variant={selectedTimeframe === tf ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedTimeframe(tf)}
                className={cn(selectedTimeframe === tf && getTimeframeBadge(tf))}
              >
                {tf.toUpperCase()}
              </Button>
            ))}
          </div>

          {/* Sort options */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Sort by:</span>
            <Button
              variant={sortBy === "change" ? "default" : "ghost"}
              size="sm"
              onClick={() => setSortBy("change")}
            >
              Change
            </Button>
            <Button
              variant={sortBy === "volume" ? "default" : "ghost"}
              size="sm"
              onClick={() => setSortBy("volume")}
            >
              Volume
            </Button>
            <Button
              variant={sortBy === "liquidity" ? "default" : "ghost"}
              size="sm"
              onClick={() => setSortBy("liquidity")}
            >
              Liquidity
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        <div className="space-y-2 max-h-[600px] overflow-y-auto">
          {sortedTokens.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No tokens found
            </div>
          ) : (
            sortedTokens.map((token) => (
              <div
                key={token.address}
                className={cn(
                  "flex items-center gap-3 p-3 rounded-lg border transition-colors",
                  "hover:bg-accent cursor-pointer"
                )}
                onClick={() => onTokenClick?.(token)}
              >
                {/* Token Icon Placeholder */}
                <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <span className="text-sm font-bold text-primary">
                    {token.symbol.slice(0, 2)}
                  </span>
                </div>

                {/* Token Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold truncate">{token.symbol}</span>
                    <Badge 
                      variant="outline" 
                      className={cn("text-xs", getTimeframeBadge(token.timeframe))}
                    >
                      {token.timeframe.toUpperCase()}
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground truncate">
                    {token.name}
                  </div>
                  
                  {/* Stats Row */}
                  <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                    <div className="flex items-center gap-1">
                      <DollarSign className="h-3 w-3" />
                      {formatLargeNumber(token.volume_24h)}
                    </div>
                    <div className="flex items-center gap-1">
                      <Droplets className="h-3 w-3" />
                      {formatLargeNumber(token.liquidity)}
                    </div>
                  </div>
                </div>

                {/* Price and Change */}
                <div className="text-right flex-shrink-0">
                  <div className="font-mono text-sm">
                    {(token.price ?? 0) > 0
                      ? `$${(token.price).toFixed(token.price < 0.01 ? 6 : 4)}`
                      : <span className="text-muted-foreground">--</span>
                    }
                  </div>
                  <div
                    className={cn(
                      "flex items-center gap-1 text-sm font-semibold",
                      token.price_change >= 0 ? "text-green-500" : "text-red-500"
                    )}
                  >
                    {token.price_change >= 0 ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : (
                      <TrendingDown className="h-3 w-3" />
                    )}
                    {Math.abs(token.price_change ?? 0).toFixed(2)}%
                  </div>
                </div>

                {/* Quick Action */}
                <Button
                  size="sm"
                  variant="ghost"
                  className="flex-shrink-0"
                  onClick={(e) => {
                    e.stopPropagation()
                    onTokenClick?.(token)
                  }}
                >
                  <ArrowUpRight className="h-4 w-4" />
                </Button>
              </div>
            ))
          )}
        </div>

        {/* Footer Stats */}
        {sortedTokens.length > 0 && (
          <div className="mt-4 pt-4 border-t flex items-center justify-between text-xs text-muted-foreground">
            <div className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              Updated: {new Date(watchlistTokens[0]?.last_updated).toLocaleTimeString()}
            </div>
            <div>
              Showing {sortedTokens.length} of {LIMITS.watchlistDisplay} tokens
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
