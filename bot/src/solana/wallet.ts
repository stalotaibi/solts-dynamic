import { Keypair, PublicKey } from '@solana/web3.js';
import { SolanaError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { RPCConnection } from './rpc.js';

export class Wallet {
  private keypair: Keypair;
  private rpc: RPCConnection;
  private cachedBalance: number | null = null;
  private lastBalanceUpdate: number = 0;
  private balanceCacheTTL: number = 5000;

  constructor(keypair: Keypair, rpc: RPCConnection) {
    this.keypair = keypair;
    this.rpc = rpc;
  }

  getPublicKey(): PublicKey {
    return this.keypair.publicKey;
  }

  getKeypair(): Keypair {
    return this.keypair;
  }

  async getBalance(useCache: boolean = true): Promise<number> {
    const now = Date.now();
    if (useCache && this.cachedBalance !== null && now - this.lastBalanceUpdate < this.balanceCacheTTL) {
      return this.cachedBalance;
    }

    try {
      const balance = await this.rpc.getBalance(this.keypair.publicKey);
      this.cachedBalance = balance;
      this.lastBalanceUpdate = now;
      return balance;
    } catch (error) {
      logger.error('Failed to get wallet balance', error as Error);
      if (this.cachedBalance !== null) {
        return this.cachedBalance;
      }
      throw new SolanaError(
        `Failed to get balance: ${error instanceof Error ? error.message : String(error)}`,
        'BALANCE_ERROR',
        error as Error
      );
    }
  }

  async hasEnoughBalance(requiredAmount: number): Promise<boolean> {
    const balance = await this.getBalance();
    const minBalance = 0.01;
    return balance >= requiredAmount + minBalance;
  }

  clearBalanceCache(): void {
    this.cachedBalance = null;
    this.lastBalanceUpdate = 0;
  }

  static fromPrivateKey(privateKey: Uint8Array | string, rpc: RPCConnection): Wallet {
    let keypair: Keypair;
    if (typeof privateKey === 'string') {
      const keyArray = privateKey.split(',').map(Number);
      if (keyArray.length !== 64) {
        throw new SolanaError('Invalid private key format', 'INVALID_KEY');
      }
      keypair = Keypair.fromSecretKey(Uint8Array.from(keyArray));
    } else {
      keypair = Keypair.fromSecretKey(privateKey);
    }
    return new Wallet(keypair, rpc);
  }
}
