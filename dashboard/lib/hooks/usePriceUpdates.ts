"use client";

import { useState, useEffect, useCallback } from 'react';
import { websocketClient } from '../websocket';
import { PriceUpdateData } from '../types';

export function usePriceUpdates() {
  const [priceUpdates, setPriceUpdates] = useState<Map<string, PriceUpdateData>>(new Map());
  const [isConnected, setIsConnected] = useState(false);

  const handlePriceUpdate = useCallback((data: PriceUpdateData) => {
    setPriceUpdates(prev => {
      const newMap = new Map(prev);
      newMap.set(data.token_address, data);
      return newMap;
    });
  }, []);

  useEffect(() => {
    const connectionHandler = (connected: boolean) => {
      setIsConnected(connected);
    };

    const messageHandler = (message: { data: PriceUpdateData }) => {
      handlePriceUpdate(message.data);
    };

    websocketClient.onConnectionChange(connectionHandler);
    websocketClient.onMessage('price_update', messageHandler);
    setIsConnected(websocketClient.isConnected());

    return () => {
      websocketClient.offMessage('price_update', messageHandler);
    };
  }, [handlePriceUpdate]);

  return { priceUpdates, isConnected };
}

export function useTokenPrice(tokenAddress: string) {
  const { priceUpdates, isConnected } = usePriceUpdates();
  
  const tokenPrice = priceUpdates.get(tokenAddress);
  
  return {
    price: tokenPrice?.price || 0,
    priceChange: tokenPrice?.price_change || 0,
    volume: tokenPrice?.volume || 0,
    isConnected,
    lastUpdated: tokenPrice?.timestamp ? new Date(tokenPrice.timestamp) : null
  };
}