import 'dotenv/config';
import { initDatabase, closePool } from './pool.js';

try {
  console.log('Initializing CampusDrive database schema...');
  await initDatabase();
  console.log('Database schema initialized successfully.');
} catch (err) {
  console.error('Failed to initialize database:', err.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
