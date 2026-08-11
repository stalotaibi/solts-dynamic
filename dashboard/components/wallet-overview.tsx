"use client"

import { Wallet, AlertCircle, ArrowUpIcon, ArrowDownIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card"
import { Skeleton } from "./ui/skeleton"
import { Alert, AlertDescription, AlertTitle } from "./ui/alert"
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar"
import { cn } from "@/lib/utils"
import { explorerAccountUrl } from "@/lib/config"
import type { WalletApiResponse } from "@/types"

interface WalletOverviewProps {
  walletData: WalletApiResponse | null
  isLoading: boolean
  isError: boolean
  error?: Error | null
}

export function WalletOverview({ walletData, isLoading, isError, error }: WalletOverviewProps) {
  if (isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet className="h-5 w-5" />
            Wallet Overview
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Connection Error</AlertTitle>
            <AlertDescription>
              Failed to load wallet data. {error?.message || 'Please check if the backend server is running.'}
              <br />
              <span className="text-xs mt-2 block">
                Make sure the backend API server is running on port 8080.
              </span>
              <button
                onClick={() => window.location.reload()}
                className="mt-4 px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 text-sm"
              >
                Retry Connection
              </button>
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wallet className="h-5 w-5" />
          Wallet Overview
        </CardTitle>
        <CardDescription>
          {isLoading ? (
            <Skeleton className="h-4 w-[400px]" />
          ) : (
            <a
              href={explorerAccountUrl(walletData?.address ?? "")}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              {walletData?.address}
            </a>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* SOL Balance - Prominent Display */}
        <div className="mb-6 p-4 rounded-lg bg-primary/5 border border-primary/20">
          <p className="text-sm text-muted-foreground mb-2">SOL Balance</p>
          {isLoading ? (
            <>
              <Skeleton className="h-10 w-[200px] mb-2" />
              <Skeleton className="h-6 w-[120px]" />
            </>
          ) : (
            <>
              {(() => {
                const solToken = walletData?.tokens.find(t => t.symbol === 'SOL')
                return (
                  <>
                    <p className="text-4xl font-bold mb-1">
                      {(solToken?.balance ?? 0).toFixed(4)} SOL
                    </p>
                    <p className="text-lg text-muted-foreground">
                      ${(solToken?.value_usd ?? 0).toFixed(2)} USD
                    </p>
                  </>
                )
              })()}
            </>
          )}
        </div>

        {/* Total Portfolio */}
        <div className="mb-6">
          <p className="text-sm text-muted-foreground mb-1">Total Portfolio Value</p>
          {isLoading ? (
            <>
              <Skeleton className="h-8 w-[150px] mb-1" />
              <Skeleton className="h-5 w-[120px]" />
            </>
          ) : (
            <>
              <p className="text-3xl font-bold text-primary">
                ${(walletData?.total_usd ?? 0).toFixed(2)}
              </p>
              <p className="text-lg text-muted-foreground mt-1">
                {(walletData?.total_sol ?? 0).toFixed(4)} SOL
              </p>
            </>
          )}
        </div>

        {/* Token Holdings */}
        {!isLoading && walletData?.tokens && walletData.tokens.length > 0 && (
          <div className="mt-2">
            <p className="text-sm font-medium mb-3">Token Holdings</p>
            <div className="space-y-2">
              {walletData.tokens
                .filter((token) => token.balance > 0)
                .sort((a, b) => b.value_usd - a.value_usd)
                .map((token) => (
                <div key={token.mint || token.symbol} className="flex justify-between items-center p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-10 w-10">
                      <AvatarImage
                        src={token.logo_uri}
                        alt={token.symbol}
                      />
                      <AvatarFallback>{token.symbol.slice(0, 2)}</AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="font-medium">{token.symbol}</p>
                      <p className="text-sm text-muted-foreground">
                        {token.balance.toLocaleString(undefined, { maximumFractionDigits: 4 })}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-medium">${(token.value_usd ?? 0).toFixed(2)}</p>
                    <div className="flex items-center gap-1 justify-end">
                      <p className="text-xs text-muted-foreground">
                        ${(token.price ?? 0).toFixed(6)}
                      </p>
                      {token.price_change_24h !== undefined && token.price_change_24h !== 0 && (
                        <div className={cn(
                          "flex items-center gap-0.5 text-xs font-medium",
                          token.price_change_24h >= 0 ? "text-green-500" : "text-red-500"
                        )}>
                          {token.price_change_24h >= 0 ? (
                            <ArrowUpIcon className="h-3 w-3" />
                          ) : (
                            <ArrowDownIcon className="h-3 w-3" />
                          )}
                          <span>{Math.abs(token.price_change_24h ?? 0).toFixed(2)}%</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {isLoading && (
          <div className="mt-6 space-y-2">
            <Skeleton className="h-4 w-[100px] mb-3" />
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
