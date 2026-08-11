import { config } from 'dotenv';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { SolanaBot } from './core/bot.js';
import { logger } from './utils/logger.js';
import { createApiServer } from './api/server.js';

// Load .env from project root (~/solts/.env)
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
config({ path: join(__dirname, '../../../.env') });

const API_PORT = parseInt(process.env.API_PORT ?? '3000', 10);

function validateEnvironment(): void {
  if (!process.env.BIRDEYE_API_KEY?.trim()) {
    logger.warn('BIRDEYE_API_KEY not set. Top gainers scanning and OHLCV backfill may fail.');
    logger.warn('Get your free API key at: https://birdeye.so/');
  }
}

async function main() {
  try {
    validateEnvironment();
    const bot = new SolanaBot();
    await bot.initialize();

    if (!Number.isNaN(API_PORT) && API_PORT > 0) {
      createApiServer(API_PORT, bot);
    }

    await bot.start(60000);

    process.on('SIGINT', () => {
      logger.info('Received SIGINT, shutting down...');
      bot.stop();
      process.exit(0);
    });

    process.on('SIGTERM', () => {
      logger.info('Received SIGTERM, shutting down...');
      bot.stop();
      process.exit(0);
    });
  } catch (error) {
    logger.error('Failed to start bot', error as Error);
    process.exit(1);
  }
}

main().catch((error) => {
  logger.error('Unhandled error', error as Error);
  process.exit(1);
});
