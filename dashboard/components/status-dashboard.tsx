"use client";

import { useState, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card"
import { Badge } from "./ui/badge"
import { Button } from "./ui/button"
import { 
  Wifi, 
  WifiOff, 
  Activity, 
  Users, 
  Clock,
  TrendingUp,
  AlertCircle
} from "lucide-react"
import { websocketClient } from "@/lib/websocket"
import { api } from "@/lib/api"

interface StatusDashboardProps {
  className?: string
}

export function StatusDashboard({ className }: StatusDashboardProps) {
  const [isConnected, setIsConnected] = useState(false)
  const [connectedClients, setConnectedClients] = useState(0)
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    const connectionHandler = (connected: boolean) => {
      setIsConnected(connected)
      setLastUpdate(new Date())
    }

    websocketClient.onConnectionChange(connectionHandler)
    setIsConnected(websocketClient.isConnected())

    // Simulate getting connected clients count
    const interval = setInterval(() => {
      setConnectedClients(Math.floor(Math.random() * 10) + 1)
    }, 5000)

    return () => {
      websocketClient.onConnectionChange(connectionHandler)
      clearInterval(interval)
    }
  }, [])

  const handleReconnect = async () => {
    setIsLoading(true)
    try {
      // Force reconnect
      websocketClient.disconnect()
      setTimeout(() => {
        websocketClient.connect()
        setIsLoading(false)
      }, 1000)
    } catch (error) {
      console.error('Reconnection failed:', error)
      setIsLoading(false)
    }
  }

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Activity className="h-5 w-5" />
          System Status
        </CardTitle>
        <CardDescription>
          Real-time connection and system monitoring
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {/* Connection Status */}
          <div className="flex items-center justify-between p-3 rounded-lg border">
            <div className="flex items-center gap-3">
              {isConnected ? (
                <Wifi className="h-5 w-5 text-green-500" />
              ) : (
                <WifiOff className="h-5 w-5 text-red-500" />
              )}
              <div>
                <div className="font-medium">WebSocket Connection</div>
                <div className="text-sm text-muted-foreground">
                  {isConnected ? 'Connected' : 'Disconnected'}
                </div>
              </div>
            </div>
            <Badge variant={isConnected ? "default" : "destructive"}>
              {isConnected ? 'Online' : 'Offline'}
            </Badge>
          </div>

          {/* Connected Clients */}
          <div className="flex items-center justify-between p-3 rounded-lg border">
            <div className="flex items-center gap-3">
              <Users className="h-5 w-5 text-blue-500" />
              <div>
                <div className="font-medium">Active Connections</div>
                <div className="text-sm text-muted-foreground">
                  WebSocket clients
                </div>
              </div>
            </div>
            <div className="text-2xl font-bold">{connectedClients}</div>
          </div>

          {/* Last Update */}
          <div className="flex items-center justify-between p-3 rounded-lg border">
            <div className="flex items-center gap-3">
              <Clock className="h-5 w-5 text-purple-500" />
              <div>
                <div className="font-medium">Last Update</div>
                <div className="text-sm text-muted-foreground">
                  {lastUpdate ? lastUpdate.toLocaleTimeString() : 'Never'}
                </div>
              </div>
            </div>
            <TrendingUp className="h-4 w-4 text-green-500" />
          </div>

          {/* Reconnect Button */}
          {!isConnected && (
            <Button 
              onClick={handleReconnect} 
              disabled={isLoading}
              className="w-full"
              variant="outline"
            >
              {isLoading ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current mr-2" />
                  Reconnecting...
                </>
              ) : (
                <>
                  <AlertCircle className="h-4 w-4 mr-2" />
                  Reconnect
                </>
              )}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}