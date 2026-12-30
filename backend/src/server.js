import 'dotenv/config';
import { createApp } from './app.js';
import { createDbAdapter, initDatabase } from './db/pool.js';
import { createStorageService } from './services/storageService.js';

const PORT = Number(process.env.PORT || 5000);
const db = createDbAdapter();
const storage = createStorageService();
const app = createApp({ db, storage });

async function start() {
  if (process.env.DATABASE_URL) {
    try {
      await initDatabase();
      console.log('Database schema verified and ready.');
    } catch (err) {
      console.error('Database initialization warning:', err.message);
    }
  } else {
    console.warn('DATABASE_URL is not set yet. /health is active; DB routes will return 503 until configured.');
  }

  app.listen(PORT, () => {
    console.log(`CampusDrive API listening on http://localhost:${PORT}`);
    console.log(`Health endpoint: http://localhost:${PORT}/health`);
    console.log(`Storage provider: ${storage.name}`);
  });
}

start();
