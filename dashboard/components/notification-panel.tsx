"use client";

import { useState, useEffect } from 'react';
import { useWebSocketAlerts } from '../lib/hooks/useWebSocket';
import { AlertData } from '../lib/types';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { X, AlertCircle, CheckCircle, Info, AlertTriangle } from 'lucide-react';
import { LIMITS } from '@/lib/config';

interface Notification {
  id: string;
  data: AlertData;
  timestamp: Date;
}

export function NotificationPanel() {
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const handleAlert = (data: AlertData) => {
    const notification: Notification = {
      id: `${Date.now()}-${Math.random()}`,
      data,
      timestamp: new Date()
    };
    
    setNotifications(prev => [notification, ...prev].slice(0, LIMITS.notificationsMax)); // Keep only last 10
  };

  useWebSocketAlerts(handleAlert);

  const removeNotification = (id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  };

  const getIcon = (level: string) => {
    switch (level) {
      case 'success':
        return <CheckCircle className="h-4 w-4 text-green-500" />;
      case 'warning':
        return <AlertTriangle className="h-4 w-4 text-yellow-500" />;
      case 'error':
        return <AlertCircle className="h-4 w-4 text-red-500" />;
      default:
        return <Info className="h-4 w-4 text-blue-500" />;
    }
  };

  const getBorderColor = (level: string) => {
    switch (level) {
      case 'success':
        return 'border-green-200';
      case 'warning':
        return 'border-yellow-200';
      case 'error':
        return 'border-red-200';
      default:
        return 'border-blue-200';
    }
  };

  return (
    <Card className="p-4">
      <h3 className="text-lg font-semibold mb-4">Real-time Notifications</h3>
      
      <div className="space-y-2 max-h-96 overflow-y-auto">
        {notifications.length === 0 ? (
          <p className="text-sm text-gray-500 text-center py-4">
            No notifications yet. WebSocket updates will appear here.
          </p>
        ) : (
          notifications.map((notification) => (
            <div
              key={notification.id}
              className={`p-3 rounded-lg border ${getBorderColor(notification.data.level)} bg-white`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-start space-x-2">
                  {getIcon(notification.data.level)}
                  <div className="flex-1">
                    <div className="flex items-center space-x-2">
                      <h4 className="text-sm font-medium">{notification.data.title}</h4>
                      {notification.data.token_symbol && (
                        <span className="text-xs bg-gray-100 px-2 py-1 rounded">
                          {notification.data.token_symbol}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-gray-600 mt-1">
                      {notification.data.message}
                    </p>
                    {notification.data.price && (
                      <p className="text-xs text-gray-500 mt-1">
                        Price: ${(notification.data?.price ?? 0).toFixed(6)}
                      </p>
                    )}
                    <p className="text-xs text-gray-400 mt-2">
                      {notification.timestamp.toLocaleTimeString()}
                    </p>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => removeNotification(notification.id)}
                  className="h-6 w-6 p-0"
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}