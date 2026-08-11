"use client"

import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import { Label } from "./ui/label"
import { Badge } from "./ui/badge"
import { 
  TrendingUp, 
  TrendingDown, 
  DollarSign,
  AlertCircle,
  CheckCircle,
  Loader2
} from "lucide-react"
import { cn } from "@/lib/utils"
import { TRADING } from "@/lib/config"
import { Alert, AlertDescription } from "./ui/alert"

interface TradingControlsProps {
  tokenAddress?: string
  tokenSymbol?: string
  currentPrice?: number
  onTrade?: (type: 'buy' | 'sell', params: TradeParams) => Promise<void>
}

export interface TradeParams {
  tokenAddress: string
  amount: number
  slippage: number
  stopLoss?: number
  takeProfit?: number
}

export function TradingControls({ 
  tokenAddress, 
  tokenSymbol,
  currentPrice,
  onTrade 
}: TradingControlsProps) {
  const [tradeType, setTradeType] = useState<'buy' | 'sell'>('buy')
  const [amount, setAmount] = useState<string>(TRADING.defaultAmountUsd)
  const [slippage, setSlippage] = useState<string>(TRADING.defaultSlippage)
  const [stopLoss, setStopLoss] = useState<string>('')
  const [takeProfit, setTakeProfit] = useState<string>('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const handleTrade = async () => {
    if (!tokenAddress || !onTrade) {
      setError('No token selected')
      return
    }

    const amountNum = parseFloat(amount)
    const slippageNum = parseFloat(slippage)

    if (isNaN(amountNum) || amountNum <= 0) {
      setError('Invalid amount')
      return
    }

    if (isNaN(slippageNum) || slippageNum < 0 || slippageNum > TRADING.maxSlippage) {
      setError(`Slippage must be between 0 and ${TRADING.maxSlippage}%`)
      return
    }

    setIsLoading(true)
    setError(null)
    setSuccess(null)

    try {
      const params: TradeParams = {
        tokenAddress,
        amount: amountNum,
        slippage: slippageNum,
        stopLoss: stopLoss ? parseFloat(stopLoss) : undefined,
        takeProfit: takeProfit ? parseFloat(takeProfit) : undefined,
      }

      await onTrade(tradeType, params)
      setSuccess(`${tradeType.toUpperCase()} order submitted successfully!`)
      
      // Reset form after successful trade
      setTimeout(() => {
        setSuccess(null)
      }, TRADING.successToastMs)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Trade failed')
    } finally {
      setIsLoading(false)
    }
  }

  const calculateStopLossPrice = () => {
    if (!currentPrice || !stopLoss) return null
    const slPercent = parseFloat(stopLoss)
    if (isNaN(slPercent)) return null
    return currentPrice * (1 - slPercent / 100)
  }

  const calculateTakeProfitPrice = () => {
    if (!currentPrice || !takeProfit) return null
    const tpPercent = parseFloat(takeProfit)
    if (isNaN(tpPercent)) return null
    return currentPrice * (1 + tpPercent / 100)
  }

  const estimatedTokens = () => {
    if (!currentPrice || !amount) return null
    const amountNum = parseFloat(amount)
    if (isNaN(amountNum)) return null
    return amountNum / currentPrice
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <DollarSign className="h-5 w-5" />
          Quick Trade
        </CardTitle>
        <CardDescription>
          {tokenSymbol ? (
            <>
              Trading <Badge variant="outline">{tokenSymbol}</Badge>
              {currentPrice && (
                <span className="ml-2 font-mono text-sm">
                  ${(currentPrice ?? 0).toFixed((currentPrice ?? 0) < 0.01 ? 6 : 4)}
                </span>
              )}
            </>
          ) : (
            'Select a token from the watchlist to trade'
          )}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Trade Type Selector */}
        <div className="flex gap-2">
          <Button
            variant={tradeType === 'buy' ? 'default' : 'outline'}
            className={cn(
              "flex-1",
              tradeType === 'buy' && "bg-green-500 hover:bg-green-600"
            )}
            onClick={() => setTradeType('buy')}
            disabled={!tokenAddress}
          >
            <TrendingUp className="h-4 w-4 mr-2" />
            Buy
          </Button>
          <Button
            variant={tradeType === 'sell' ? 'default' : 'outline'}
            className={cn(
              "flex-1",
              tradeType === 'sell' && "bg-red-500 hover:bg-red-600"
            )}
            onClick={() => setTradeType('sell')}
            disabled={!tokenAddress}
          >
            <TrendingDown className="h-4 w-4 mr-2" />
            Sell
          </Button>
        </div>

        {/* Amount Input */}
        <div className="space-y-2">
          <Label htmlFor="amount">Amount (USD)</Label>
          <Input
            id="amount"
            type="number"
            placeholder="10.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            disabled={!tokenAddress || isLoading}
            min="0"
            step="0.01"
          />
          {estimatedTokens() && (
            <p className="text-xs text-muted-foreground">
              ≈ {estimatedTokens()?.toFixed(4)} {tokenSymbol}
            </p>
          )}
        </div>

        {/* Slippage Input */}
        <div className="space-y-2">
          <Label htmlFor="slippage">Slippage (%)</Label>
          <div className="flex gap-2">
            <Input
              id="slippage"
              type="number"
              placeholder="1.0"
              value={slippage}
              onChange={(e) => setSlippage(e.target.value)}
              disabled={!tokenAddress || isLoading}
              min="0"
              max={String(TRADING.maxSlippage)}
              step="0.1"
              className="flex-1"
            />
            {TRADING.slippagePresets.map((preset) => (
              <Button
                key={preset}
                variant="outline"
                size="sm"
                onClick={() => setSlippage(String(preset))}
                disabled={!tokenAddress || isLoading}
              >
                {preset}%
              </Button>
            ))}
          </div>
        </div>

        {/* Stop Loss (Optional) */}
        <div className="space-y-2">
          <Label htmlFor="stopLoss">Stop Loss (%) - Optional</Label>
          <Input
            id="stopLoss"
            type="number"
            placeholder={TRADING.defaultStopLossPlaceholder}
            value={stopLoss}
            onChange={(e) => setStopLoss(e.target.value)}
            disabled={!tokenAddress || isLoading}
            min="0"
            max={String(TRADING.maxStopLoss)}
            step="0.1"
          />
          {calculateStopLossPrice() && (
            <p className="text-xs text-red-500">
              Stop at: ${calculateStopLossPrice()?.toFixed(currentPrice && currentPrice < 0.01 ? 6 : 4)}
            </p>
          )}
        </div>

        {/* Take Profit (Optional) */}
        <div className="space-y-2">
          <Label htmlFor="takeProfit">Take Profit (%) - Optional</Label>
          <Input
            id="takeProfit"
            type="number"
            placeholder={TRADING.defaultTakeProfitPlaceholder}
            value={takeProfit}
            onChange={(e) => setTakeProfit(e.target.value)}
            disabled={!tokenAddress || isLoading}
            min="0"
            max={String(TRADING.maxTakeProfit)}
            step="0.1"
          />
          {calculateTakeProfitPrice() && (
            <p className="text-xs text-green-500">
              Take profit at: ${calculateTakeProfitPrice()?.toFixed(currentPrice && currentPrice < 0.01 ? 6 : 4)}
            </p>
          )}
        </div>

        {/* Error Alert */}
        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Success Alert */}
        {success && (
          <Alert className="border-green-500 bg-green-500/10">
            <CheckCircle className="h-4 w-4 text-green-500" />
            <AlertDescription className="text-green-500">{success}</AlertDescription>
          </Alert>
        )}

        {/* Execute Button */}
        <Button
          className={cn(
            "w-full",
            tradeType === 'buy' ? "bg-green-500 hover:bg-green-600" : "bg-red-500 hover:bg-red-600"
          )}
          onClick={handleTrade}
          disabled={!tokenAddress || isLoading}
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Processing...
            </>
          ) : (
            <>
              {tradeType === 'buy' ? (
                <TrendingUp className="h-4 w-4 mr-2" />
              ) : (
                <TrendingDown className="h-4 w-4 mr-2" />
              )}
              {tradeType === 'buy' ? 'Buy' : 'Sell'} {tokenSymbol || 'Token'}
            </>
          )}
        </Button>

        {/* Disclaimer */}
        <p className="text-xs text-muted-foreground text-center">
          ⚠️ Trading involves risk. Only trade what you can afford to lose.
        </p>
      </CardContent>
    </Card>
  )
}
