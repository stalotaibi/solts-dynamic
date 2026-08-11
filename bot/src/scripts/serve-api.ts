/**
 * Run only the API server (Dynamic Watchlist). No wallet or bot required.
 * Usage: npm run api
 */
import { config } from 'dotenv';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { createApiServer } from '../api/server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
config({ path: join(__dirname, '../../../../.env') });

const port = parseInt(process.env.API_PORT ?? '3000', 10);
if (Number.isNaN(port) || port <= 0) {
  console.error('Set API_PORT (e.g. 3000) in .env');
  process.exit(1);
}

createApiServer(port);
console.log('Dynamic Watchlist API only. GET http://localhost:' + port + '/api/candidates?limit=20');
