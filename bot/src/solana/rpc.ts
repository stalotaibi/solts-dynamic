import { Connection, PublicKey } from '@solana/web3.js';
import { SolanaConfig } from '../core/config.js';
import { SolanaError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export class RPCConnection {
  private connection: Connection;
  private config: SolanaConfig;
  

  constructor(config: SolanaConfig) {
    this.config = config;
    this.connection = new Connection(config.rpcUrl, {
      commitment: config.commitment,
    });
  }

  getConnection(): Connection {
    return this.connection;
  }

  async getBalance(publicKey: PublicKey): Promise<number> {
    try {
      const balance = await this.connection.getBalance(publicKey, this.config.commitment);
      return balance / 1e9;
    } catch (error) {
      logger.error('Failed to get balance', error as Error, { publicKey: publicKey.toString() });
      throw new SolanaError(
        `Failed to get balance: ${error instanceof Error ? error.message : String(error)}`,
        'BALANCE_ERROR',
        error as Error
      );
    }
  }

  async getLatestBlockhash(): Promise<string> {
    try {
      const { blockhash } = await this.connection.getLatestBlockhash(this.config.commitment);
      return blockhash;
    } catch (error) {
      logger.error('Failed to get latest blockhash', error as Error);
      throw new SolanaError(
        `Failed to get latest blockhash: ${error instanceof Error ? error.message : String(error)}`,
        'BLOCKHASH_ERROR',
        error as Error
      );
    }
  }

  async confirmTransaction(signature: string, _timeout: number = 30): Promise<boolean> {
    try {
      const confirmation = await this.connection.confirmTransaction(
        {
          signature,
          blockhash: await this.getLatestBlockhash(),
          lastValidBlockHeight: (await this.connection.getBlockHeight()) + 150,
        },
        this.config.commitment
      );

      if (confirmation.value.err) {
        logger.error('Transaction failed', undefined, { signature, error: confirmation.value.err });
        return false;
      }

      return true;
    } catch (error) {
      logger.error('Failed to confirm transaction', error as Error, { signature });
      return false;
    }
  }

  async getAccountInfo(publicKey: PublicKey): Promise<{ lamports: number; owner: PublicKey } | null> {
    try {
      const accountInfo = await this.connection.getAccountInfo(publicKey, this.config.commitment);
      if (!accountInfo) {
        return null;
      }
      return {
        lamports: accountInfo.lamports,
        owner: accountInfo.owner,
      };
    } catch (error) {
      logger.error('Failed to get account info', error as Error, { publicKey: publicKey.toString() });
      throw new SolanaError(
        `Failed to get account info: ${error instanceof Error ? error.message : String(error)}`,
        'ACCOUNT_INFO_ERROR',
        error as Error
      );
    }
  }

  async estimateFee(_transaction: { signatures: string[] }): Promise<number> {
    return 5000;
  }

  async healthCheck(): Promise<boolean> {
    try {
      const version = await this.connection.getVersion();
      return version !== null;
    } catch (error) {
      logger.error('RPC health check failed', error as Error);
      return false;
    }
  }
}
