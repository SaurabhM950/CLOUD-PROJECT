import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

let pool = null;

export function getPool() {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    const err = new Error('DATABASE_URL is not configured in environment variables.');
    err.status = 503;
    throw err;
  }

  const useSsl = process.env.DATABASE_SSL !== 'false';
  pool = new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  return pool;
}

export function createDbAdapter(customPool) {
  return {
    async query(text, params = []) {
      const p = customPool || getPool();
      return p.query(text, params);
    },
    async withTransaction(fn) {
      const p = customPool || getPool();
      const client = await p.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

export async function initDatabase(customPool) {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  const p = customPool || getPool();
  await p.query(sql);
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
