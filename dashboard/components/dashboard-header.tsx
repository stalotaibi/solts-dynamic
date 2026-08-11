"use client"

import { Activity, TrendingUp } from "lucide-react"
import { ThemeToggle } from "./theme-toggle"
import { Badge } from "./ui/badge"

interface DashboardHeaderProps {
  isConnected?: boolean
  isLoading?: boolean
  lastUpdate?: string
}

export function DashboardHeader({ isConnected = true, isLoading = false, lastUpdate }: DashboardHeaderProps) {
  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container flex h-16 items-center justify-between px-4">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-6 w-6 text-primary" />
            <h1 className="text-xl font-bold">Solana Trading Bot</h1>
          </div>
          <Badge
            variant={isLoading ? "secondary" : isConnected ? "default" : "destructive"}
            className="gap-1"
          >
            <Activity className={`h-3 w-3 ${isConnected || isLoading ? 'animate-pulse' : ''}`} />
            {isLoading ? "Connecting..." : isConnected ? "Live" : "Offline"}
          </Badge>
        </div>

        <div className="flex items-center gap-4">
          {lastUpdate && (
            <span className="text-sm text-muted-foreground hidden sm:block">
              Updated {lastUpdate}
            </span>
          )}
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
