/**
 * Helius WebSocket subscriber for real-time Solana account updates.
 * Connects to wss://mainnet.helius-rpc.com/?api-key=... and uses accountSubscribe
 * to watch token/pool accounts. On account change, emits events for consumers
 * (e.g. price feed) to refresh or react.
 */

import WebSocket from 'ws';
import { logger } from '../utils/logger.js';

export interface AccountUpdate {
  subscriptionId: number;
  account: string;
  slot?: number;
  value?: unknown;
}

export type AccountUpdateCallback = (update: AccountUpdate) => void;

function getHeliusWsUrl(): string {
  const env = process.env.HELIUS_WS_URL?.trim();
  if (env) return env;

  const rpc = process.env.SOLANA_RPC_URL?.trim();
  if (rpc) {
    const ws = rpc.replace(/^http:\/\//, 'ws://').replace(/^https:\/\//, 'wss://');
    if (ws.startsWith('ws')) return ws;
  }

  throw new Error('HELIUS_WS_URL or SOLANA_RPC_URL (https) required for Helius WebSocket');
}

interface PendingRequest {
  resolve: (value: number) => void;
  reject: (err: Error) => void;
}

export class HeliusWsSubscriber {
  private url: string;
  private ws: WebSocket | null = null;
  private subscriptionCallbacks: Map<number, AccountUpdateCallback> = new Map();
  private accountToSubscription: Map<string, number> = new Map();
  private pendingRequests: Map<number, PendingRequest> = new Map();
  private nextRequestId = 1;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectDelayMs = 1000;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private _connected = false;

  constructor(wsUrl?: string) {
    this.url = wsUrl ?? getHeliusWsUrl();
  }

  isConnected(): boolean {
    return this._connected && this.ws?.readyState === WebSocket.OPEN;
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.url);

        this.ws.on('open', () => {
          this._connected = true;
          this.reconnectAttempts = 0;
          logger.info('Helius WebSocket connected');
          resolve();
        });

        this.ws.on('message', (raw: Buffer | string) => {
          this.handleMessage(raw.toString());
        });

        this.ws.on('error', (err) => {
          logger.warn('Helius WebSocket error', { error: (err as Error).message });
          if (!this._connected) reject(err as Error);
        });

        this.ws.on('close', (code, reason) => {
          this._connected = false;
          this.ws = null;
          logger.info('Helius WebSocket closed', { code, reason: reason?.toString() });
          this.scheduleReconnect();
        });
      } catch (err) {
        reject(err as Error);
      }
    });
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      logger.error('Helius WebSocket: max reconnect attempts reached');
      return;
    }

    const delay = Math.min(
      this.reconnectDelayMs * Math.pow(2, this.reconnectAttempts),
      60000
    );
    this.reconnectAttempts += 1;
    logger.info('Helius WebSocket reconnecting', {
      attempt: this.reconnectAttempts,
      delayMs: delay,
    });

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect()
        .then(() => this.resubscribeAll())
        .catch((err) => logger.error('Helius WebSocket reconnect failed', err as Error));
    }, delay);
  }

  private pendingSubscriptions: Map<string, AccountUpdateCallback> = new Map();

  private storeSubscription(account: string, subscriptionId: number, callback: AccountUpdateCallback): void {
    this.accountToSubscription.set(account, subscriptionId);
    this.subscriptionCallbacks.set(subscriptionId, callback);
  }

  private async resubscribeAll(): Promise<void> {
    this.accountToSubscription.clear();
    this.subscriptionCallbacks.clear();
    const subs = [...this.pendingSubscriptions.entries()];
    for (const [account, cb] of subs) {
      try {
        await this.subscribeAccount(account, cb);
      } catch (e) {
        logger.warn('Resubscribe failed', { account, error: (e as Error).message });
      }
    }
  }

  private handleMessage(raw: string): void {
    let msg: { id?: number; result?: number; method?: string; params?: { subscription: number; result?: { value?: unknown; context?: { slot?: number } } } };
    try {
      msg = JSON.parse(raw) as typeof msg;
    } catch {
      return;
    }

    if (msg.method === 'accountNotification' && msg.params) {
      const subId = msg.params.subscription;
      const cb = this.subscriptionCallbacks.get(subId);
      if (cb) {
        const value = msg.params.result?.value;
        const slot = msg.params.result?.context?.slot;
        const account = this.getAccountForSubscription(subId);
        cb({
          subscriptionId: subId,
          account: account ?? '',
          slot,
          value,
        });
      }
      return;
    }

    if (msg.id != null && msg.result != null) {
      const pending = this.pendingRequests.get(msg.id);
      if (pending) {
        this.pendingRequests.delete(msg.id);
        pending.resolve(msg.result);
      }
    }

    if (msg.id != null && (msg as { error?: { message?: string } }).error) {
      const err = (msg as { error: { message?: string } }).error;
      const pending = this.pendingRequests.get(msg.id);
      if (pending) {
        this.pendingRequests.delete(msg.id);
        pending.reject(new Error(err?.message ?? 'RPC error'));
      }
    }
  }

  private getAccountForSubscription(subId: number): string | undefined {
    for (const [acc, id] of this.accountToSubscription.entries()) {
      if (id === subId) return acc;
    }
    return undefined;
  }

  private sendRequest(method: string, params: unknown[]): Promise<number> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('WebSocket not connected'));
        return;
      }

      const id = this.nextRequestId++;
      this.pendingRequests.set(id, { resolve, reject });

      this.ws.send(
        JSON.stringify({
          jsonrpc: '2.0',
          id,
          method,
          params,
        })
      );

      const timeout = setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error('accountSubscribe timeout'));
        }
      }, 15000);
      const pending = this.pendingRequests.get(id);
      if (pending) {
        const origResolve = pending.resolve;
        const origReject = pending.reject;
        this.pendingRequests.set(id, {
          resolve: (v) => {
            clearTimeout(timeout);
            origResolve(v);
          },
          reject: (e) => {
            clearTimeout(timeout);
            origReject(e);
          },
        });
      }
    });
  }

  /**
   * Subscribe to account changes. On each change, callback is invoked.
   * Returns subscription ID for unsubscribe.
   */
  async subscribeAccount(account: string, callback: AccountUpdateCallback): Promise<number> {
    this.pendingSubscriptions.set(account, callback);
    const subId = await this.sendRequest('accountSubscribe', [
      account,
      { encoding: 'jsonParsed', commitment: 'confirmed' },
    ]);
    this.storeSubscription(account, subId, callback);
    return subId;
  }

  async unsubscribe(subscriptionId: number): Promise<void> {
    await this.sendRequest('accountUnsubscribe', [subscriptionId]);
    this.subscriptionCallbacks.delete(subscriptionId);
    for (const [acc, id] of this.accountToSubscription.entries()) {
      if (id === subscriptionId) {
        this.accountToSubscription.delete(acc);
        this.pendingSubscriptions.delete(acc);
        break;
      }
    }
  }

  disconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this._connected = false;
    this.subscriptionCallbacks.clear();
    this.accountToSubscription.clear();
    this.pendingSubscriptions.clear();
    this.pendingRequests.forEach((p) => p.reject(new Error('Disconnected')));
    this.pendingRequests.clear();
  }
}
