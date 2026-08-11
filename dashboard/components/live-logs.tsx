"use client"

import { useEffect, useRef, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card"
import { Badge } from "./ui/badge"
import { Skeleton } from "./ui/skeleton"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import { Terminal, Play, Pause, Search } from "lucide-react"
import type { LogEntry } from "@/types"
import { cn } from "@/lib/utils"

interface LiveLogsProps {
  logs: LogEntry[]
  isLoading?: boolean
  maxHeight?: string
}

const levelStyles: Record<string, string> = {
  success: "bg-green-500/15 text-green-500 border-green-500/30",
  error: "bg-red-500/15 text-red-500 border-red-500/30",
  warn: "bg-yellow-500/15 text-yellow-500 border-yellow-500/30",
  info: "bg-blue-500/15 text-blue-500 border-blue-500/30",
}

const levelTextColor: Record<string, string> = {
  success: "text-green-400",
  error: "text-red-400",
  warn: "text-yellow-400",
  info: "text-muted-foreground",
}

export function LiveLogs({ logs, isLoading, maxHeight = "400px" }: LiveLogsProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [isPaused, setIsPaused] = useState(false)
  const [filterLevel, setFilterLevel] = useState<LogEntry['level'] | 'all'>('all')
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    if (scrollRef.current && !isPaused) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [logs, isPaused])

  const handleScroll = () => {
    if (scrollRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = scrollRef.current
      const isAtBottom = scrollHeight - scrollTop - clientHeight < 50
      if (!isAtBottom && !isPaused) setIsPaused(true)
    }
  }

  const filteredLogs = logs.filter(log => {
    const levelMatch = filterLevel === 'all' || log.level === filterLevel
    const searchMatch = searchQuery === '' ||
      log.message.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.symbol?.toLowerCase().includes(searchQuery.toLowerCase())
    return levelMatch && searchMatch
  })

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Terminal className="h-4 w-4" />
            Live Logs
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-start gap-3">
                <Skeleton className="h-4 w-[80px]" />
                <Skeleton className="h-4 flex-1" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <Terminal className="h-4 w-4" />
              Live Logs
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              {filteredLogs.length} of {logs.length} entries
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant={isPaused ? "default" : "outline"}
            onClick={() => {
              setIsPaused(!isPaused)
              if (isPaused && scrollRef.current) {
                scrollRef.current.scrollTop = scrollRef.current.scrollHeight
              }
            }}
            className="h-8 text-xs"
          >
            {isPaused ? <><Play className="h-3 w-3 mr-1" /> Resume</> : <><Pause className="h-3 w-3 mr-1" /> Pause</>}
          </Button>
        </div>

        <div className="flex gap-2 mt-3 flex-wrap items-center">
          <div className="flex gap-1">
            {(['all', 'success', 'error', 'warn', 'info'] as const).map((level) => (
              <Button
                key={level}
                size="sm"
                variant={filterLevel === level ? 'default' : 'outline'}
                onClick={() => setFilterLevel(level)}
                className={cn(
                  "h-7 text-xs px-2.5",
                  filterLevel === level && level === 'success' && 'bg-green-500 hover:bg-green-600',
                  filterLevel === level && level === 'error' && 'bg-red-500 hover:bg-red-600',
                  filterLevel === level && level === 'warn' && 'bg-yellow-500 hover:bg-yellow-600',
                )}
              >
                {level.charAt(0).toUpperCase() + level.slice(1)}
              </Button>
            ))}
          </div>
          <div className="relative flex-1 min-w-[160px]">
            <Search className="absolute left-2 top-1.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search logs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-7 text-xs pl-7"
            />
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-0">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="rounded-lg border bg-muted/30 overflow-auto"
          style={{ maxHeight }}
        >
          {filteredLogs.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
              {logs.length === 0 ? 'No logs available' : 'No logs match current filters'}
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {filteredLogs.map((log, index) => (
                <div key={index} className="flex items-center gap-2 px-3 py-2 hover:bg-muted/50 transition-colors">
                  <span className="text-[11px] text-muted-foreground whitespace-nowrap font-mono tabular-nums">
                    {log.timestamp?.slice(11, 19) || ''}
                  </span>
                  <span className={cn(
                    "text-[10px] font-medium uppercase px-1.5 py-0.5 rounded border w-[52px] text-center inline-block",
                    levelStyles[log.level] || levelStyles.info
                  )}>
                    {log.level}
                  </span>
                  {log.symbol && (
                    <span className="text-[11px] font-medium text-foreground bg-muted px-1.5 py-0.5 rounded">
                      {log.symbol}
                    </span>
                  )}
                  <span className={cn("text-xs flex-1 truncate", levelTextColor[log.level] || "text-muted-foreground")}>
                    {log.message}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
