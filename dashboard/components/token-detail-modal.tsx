"use client"

import { useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import { Separator } from "./ui/separator"
import { 
  TrendingUp, 
  TrendingDown,
  ExternalLink,
  Copy,
  DollarSign,
  Droplets,
  BarChart3,
  Clock,
  CheckCircle
} from "lucide-react"
import { cn } from "@/lib/utils"
import { formatLargeNumber, explorerTokenUrl, dexscreenerUrl } from "@/lib/config"
import type { WatchlistToken } from "@/types"

interface TokenDetailModalProps {
  token: WatchlistToken | null
  isOpen: boolean
  onClose: () => void
  onTrade?: (token: WatchlistToken) => void
}

export function TokenDetailModal({ 
  token, 
  isOpen, 
  onClose,
  onTrade 
}: TokenDetailModalProps) {
  const [copied, setCopied] = useState(false)

  if (!token) return null

  const handleCopyAddress = () => {
    navigator.clipboard.writeText(token.address)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }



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

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <DialogTitle className="text-2xl flex items-center gap-3">
                <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                  <span className="text-lg font-bold text-primary">
                    {token.symbol.slice(0, 2)}
                  </span>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    {token.symbol}
                    <Badge 
                      variant="outline" 
                      className={cn("text-xs", getTimeframeBadge(token.timeframe))}
                    >
                      {token.timeframe.toUpperCase()}
                    </Badge>
                  </div>
                  <DialogDescription className="text-base mt-1">
                    {token.name}
                  </DialogDescription>
                </div>
              </DialogTitle>
            </div>
            
            {/* Price and Change */}
            <div className="text-right">
              <div className="text-2xl font-bold font-mono">
                ${(token.price ?? 0).toFixed((token.price ?? 0) < 0.01 ? 6 : 4)}
              </div>
              <div
                className={cn(
                  "flex items-center gap-1 text-lg font-semibold justify-end",
                  token.price_change >= 0 ? "text-green-500" : "text-red-500"
                )}
              >
                {token.price_change >= 0 ? (
                  <TrendingUp className="h-4 w-4" />
                ) : (
                  <TrendingDown className="h-4 w-4" />
                )}
                {Math.abs(token.price_change ?? 0).toFixed(2)}%
              </div>
            </div>
          </div>
        </DialogHeader>

        <Separator />

        {/* Token Address */}
        <div className="space-y-2">
          <div className="text-sm font-medium text-muted-foreground">Contract Address</div>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-xs bg-muted p-2 rounded font-mono truncate">
              {token.address}
            </code>
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopyAddress}
            >
              {copied ? (
                <CheckCircle className="h-4 w-4 text-green-500" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>

        <Separator />

        {/* Stats Grid */}
        <div className="grid grid-cols-2 gap-4">
          {/* Volume */}
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <BarChart3 className="h-4 w-4" />
              24h Volume
            </div>
            <div className="text-xl font-semibold">
              {formatLargeNumber(token.volume_24h)}
            </div>
          </div>

          {/* Liquidity */}
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Droplets className="h-4 w-4" />
              Liquidity
            </div>
            <div className="text-xl font-semibold">
              {formatLargeNumber(token.liquidity)}
            </div>
          </div>

          {/* Timeframe */}
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="h-4 w-4" />
              Timeframe
            </div>
            <div className="text-xl font-semibold">
              {token.timeframe.toUpperCase()}
            </div>
          </div>

          {/* Market Cap Rank */}
          {token.market_cap_rank && (
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <TrendingUp className="h-4 w-4" />
                Market Cap Rank
              </div>
              <div className="text-xl font-semibold">
                #{token.market_cap_rank}
              </div>
            </div>
          )}
        </div>

        <Separator />

        {/* Last Updated */}
        <div className="text-xs text-muted-foreground text-center">
          Last updated: {new Date(token.last_updated).toLocaleString()}
        </div>

        <Separator />

        {/* Action Buttons */}
        <div className="flex gap-3">
          <Button
            className="flex-1 bg-green-500 hover:bg-green-600"
            onClick={() => {
              onTrade?.(token)
              onClose()
            }}
          >
            <DollarSign className="h-4 w-4 mr-2" />
            Trade {token.symbol}
          </Button>
          
          <Button
            variant="outline"
            onClick={() => window.open(explorerTokenUrl(token.address), '_blank')}
          >
            <ExternalLink className="h-4 w-4 mr-2" />
            Solscan
          </Button>
          
          <Button
            variant="outline"
            onClick={() => window.open(dexscreenerUrl(token.address), '_blank')}
          >
            <ExternalLink className="h-4 w-4 mr-2" />
            DexScreener
          </Button>
        </div>

        {/* Info Box */}
        <div className="bg-muted/50 p-4 rounded-lg space-y-2">
          <div className="text-sm font-medium">Trading Information</div>
          <ul className="text-xs text-muted-foreground space-y-1">
            <li>• This token is a top gainer in the {token.timeframe.toUpperCase()} timeframe</li>
            <li>• Price change: {token.price_change >= 0 ? '+' : ''}{(token.price_change ?? 0).toFixed(2)}%</li>
            <li>• Always verify token legitimacy before trading</li>
            <li>• Use appropriate slippage and risk management</li>
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  )
}
