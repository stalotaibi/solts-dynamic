import { useEffect, useState, useCallback } from 'react';
import { websocketClient } from '../websocket';
import { WebSocketMessage, WebSocketMessageType } from '../types';

export function useWebSocket(messageType: WebSocketMessageType, handler: (message: WebSocketMessage) => void) {
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    // Set up connection status handler
    const connectionHandler = (connected: boolean) => {
      setIsConnected(connected);
    };

    websocketClient.onConnectionChange(connectionHandler);
    websocketClient.onMessage(messageType, handler);

    // Set initial connection status
    setIsConnected(websocketClient.isConnected());

    return () => {
      websocketClient.offMessage(messageType, handler);
      websocketClient.onConnectionChange(connectionHandler);
    };
  }, [messageType, handler]);

  return { isConnected };
}

export function useWebSocketPriceUpdates(handler: (data: any) => void) {
  const messageHandler = useCallback((message: WebSocketMessage) => {
    handler(message.data);
  }, [handler]);

  return useWebSocket('price_update', messageHandler);
}

export function useWebSocketTradeUpdates(handler: (data: any) => void) {
  const messageHandler = useCallback((message: WebSocketMessage) => {
    handler(message.data);
  }, [handler]);

  return useWebSocket('trade_update', messageHandler);
}

export function useWebSocketPositionUpdates(handler: (data: any) => void) {
  const messageHandler = useCallback((message: WebSocketMessage) => {
    handler(message.data);
  }, [handler]);

  return useWebSocket('position_update', messageHandler);
}

export function useWebSocketAlerts(handler: (data: any) => void) {
  const messageHandler = useCallback((message: WebSocketMessage) => {
    handler(message.data);
  }, [handler]);

  return useWebSocket('alert', messageHandler);
}

export function useWebSocketWatchlistUpdates(handler: (data: any) => void) {
  const messageHandler = useCallback((message: WebSocketMessage) => {
    handler(message.data);
  }, [handler]);

  return useWebSocket('watchlist_update', messageHandler);
}