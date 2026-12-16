import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_EVENTS_JSON = path.resolve(__dirname, '../../data/events.json');
const DEFAULT_KEYS_JSON = path.resolve(__dirname, '../../data/ai-keys.json');

let poolInstance = null;
let migrationPromise = null;

export function isPostgresConfigured() {
  return Boolean(env.databaseUrl);
}

function buildSslConfig(databaseUrl, pgSslMode) {
  if (pgSslMode === 'disable') return false;
  if (pgSslMode === 'require') return { rejectUnauthorized: false };
  const isInternalHost = /@(localhost|127\.0\.0\.1|[^/]*\.railway\.internal)(:|\/|$)/i.test(
    databaseUrl
  );
  return isInternalHost ? false : { rejectUnauthorized: false };
}

export function getPool() {
  if (!env.databaseUrl) return null;
  if (!poolInstance) {
    poolInstance = new Pool({
      connectionString: env.databaseUrl,
      ssl: buildSslConfig(env.databaseUrl, env.pgSslMode),
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    });
    poolInstance.on('error', (err) => {
      console.error('[PostgreSQL] Unexpected idle client error:', err.message);
    });
  }
  return poolInstance;
}

async function seedFromLocalFilesIfEmpty(client) {
  // Non-destructively migrate existing local JSON records into PostgreSQL if tables are empty.
  const evCountRes = await client.query('SELECT COUNT(*)::int AS cnt FROM trio_events');
  if ((evCountRes.rows[0]?.cnt || 0) === 0) {
    try {
      const raw = await fs.readFile(DEFAULT_EVENTS_JSON, 'utf-8');
      const parsed = JSON.parse(raw);
      const records = Object.values(parsed?.events || {});
      for (const rec of records) {
        if (!rec?.id) continue;
        await client.query(
          `INSERT INTO trio_events (id, user_id, data, created_at, updated_at)
           VALUES ($1, $2, $3::jsonb, $4::timestamptz, $5::timestamptz)
           ON CONFLICT (id) DO NOTHING`,
          [
            rec.id,
            rec.userId || null,
            JSON.stringify(rec),
            rec.createdAt || new Date().toISOString(),
            rec.updatedAt || rec.createdAt || new Date().toISOString()
          ]
        );
      }
      if (records.length > 0) {
        console.log(`[PostgreSQL] Migrated ${records.length} existing event(s) from events.json.`);
      }
    } catch (err) {
      if (err.code !== 'ENOENT') {
        console.warn('[PostgreSQL] Skipping events.json seed:', err.message);
      }
    }
  }

  const keyCountRes = await client.query('SELECT COUNT(*)::int AS cnt FROM trio_ai_config');
  if ((keyCountRes.rows[0]?.cnt || 0) === 0) {
    try {
      const raw = await fs.readFile(DEFAULT_KEYS_JSON, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        await client.query(
          `INSERT INTO trio_ai_config (config_key, data, updated_at)
           VALUES ($1, $2::jsonb, NOW())
           ON CONFLICT (config_key) DO NOTHING`,
          ['key_store', JSON.stringify(parsed)]
        );
      }
    } catch (err) {
      if (err.code !== 'ENOENT') {
        console.warn('[PostgreSQL] Skipping ai-keys.json seed:', err.message);
      }
    }
  }
}

export async function initDatabase() {
  if (!isPostgresConfigured()) {
    return { mode: 'json-file', connected: true };
  }
  if (!migrationPromise) {
    migrationPromise = (async () => {
      const pool = getPool();
      const client = await pool.connect();
      try {
        await client.query(`
          CREATE TABLE IF NOT EXISTS trio_events (
            id TEXT PRIMARY KEY,
            user_id TEXT,
            data JSONB NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
          ALTER TABLE trio_events ADD COLUMN IF NOT EXISTS user_id TEXT;
          UPDATE trio_events
            SET user_id = data->>'userId'
            WHERE user_id IS NULL AND data ? 'userId';
          CREATE INDEX IF NOT EXISTS idx_trio_events_created_at
            ON trio_events (created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_trio_events_user_created
            ON trio_events (user_id, created_at DESC);

          CREATE TABLE IF NOT EXISTS trio_ai_config (
            config_key TEXT PRIMARY KEY,
            data JSONB NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
        `);
        await seedFromLocalFilesIfEmpty(client);
      } finally {
        client.release();
      }
      return { mode: 'postgresql', connected: true };
    })().catch((err) => {
      migrationPromise = null;
      throw err;
    });
  }
  return migrationPromise;
}

export async function checkDatabaseHealth() {
  if (!isPostgresConfigured()) {
    return { mode: 'json-file', connected: true };
  }
  try {
    await initDatabase();
    const pool = getPool();
    await pool.query('SELECT 1');
    return { mode: 'postgresql', connected: true };
  } catch (err) {
    return { mode: 'postgresql', connected: false, error: err.message };
  }
}

export async function closeDatabase() {
  if (poolInstance) {
    const p = poolInstance;
    poolInstance = null;
    migrationPromise = null;
    await p.end();
  }
}
