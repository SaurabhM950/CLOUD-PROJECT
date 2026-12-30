import { createApp } from '../backend/src/app.js';
import { createDbAdapter } from '../backend/src/db/pool.js';
import { createStorageService } from '../backend/src/services/storageService.js';

const db = createDbAdapter();
const storage = createStorageService();
const app = createApp({ db, storage });

export default app;
