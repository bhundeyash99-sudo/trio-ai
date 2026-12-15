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
          `INSERT INTO trio_events (id, data, created_at, updated_at)
           VALUES ($1, $2::jsonb, $3::timestamptz, $4::timestamptz)
           ON CONFLICT (id) DO NOTHING`,
          [
            rec.id,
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
            data JSONB NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
          CREATE INDEX IF NOT EXISTS idx_trio_events_created_at
            ON trio_events (created_at DESC);

          CREATE TABLE IF NOT EXISTS trio_ai_config (
            config_key TEXT PRIMARY KEY,
            data JSONB NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );

          CREATE TABLE IF NOT EXISTS audit_schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );

          CREATE TABLE IF NOT EXISTS audit_users (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'auditor',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );

          CREATE TABLE IF NOT EXISTS audit_projects (
            id TEXT PRIMARY KEY,
            owner_id TEXT NOT NULL,
            name TEXT NOT NULL,
            target_url TEXT DEFAULT '',
            repo_url TEXT DEFAULT '',
            primary_stack JSONB NOT NULL DEFAULT '[]'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
          CREATE INDEX IF NOT EXISTS idx_audit_projects_owner
            ON audit_projects (owner_id, created_at DESC);

          CREATE TABLE IF NOT EXISTS audit_runs (
            id TEXT PRIMARY KEY,
            project_id TEXT DEFAULT '',
            owner_id TEXT NOT NULL,
            mode TEXT NOT NULL,
            selected_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
            status TEXT NOT NULL,
            progress_json JSONB NOT NULL DEFAULT '{}'::jsonb,
            scope_signature TEXT NOT NULL DEFAULT '',
            verified_score NUMERIC(5,2),
            coverage_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
            grade TEXT NOT NULL DEFAULT 'INSUFFICIENT EVIDENCE',
            critical_security_alert BOOLEAN NOT NULL DEFAULT FALSE,
            data JSONB NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            completed_at TIMESTAMPTZ
          );
          CREATE INDEX IF NOT EXISTS idx_audit_runs_owner_created
            ON audit_runs (owner_id, created_at DESC);

          CREATE TABLE IF NOT EXISTS audit_checks (
            id TEXT PRIMARY KEY,
            run_id TEXT NOT NULL REFERENCES audit_runs(id) ON DELETE CASCADE,
            test_id TEXT NOT NULL,
            category TEXT NOT NULL,
            name TEXT NOT NULL,
            severity TEXT NOT NULL,
            weight NUMERIC(6,2) NOT NULL,
            status TEXT NOT NULL,
            earned_points NUMERIC(6,2) NOT NULL DEFAULT 0,
            max_points NUMERIC(6,2) NOT NULL DEFAULT 0,
            evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
            remediation TEXT DEFAULT '',
            source_origin TEXT NOT NULL DEFAULT 'tool_verified'
          );
          CREATE INDEX IF NOT EXISTS idx_audit_checks_run
            ON audit_checks (run_id, category);

          CREATE TABLE IF NOT EXISTS audit_endpoints (
            id TEXT PRIMARY KEY,
            run_id TEXT NOT NULL REFERENCES audit_runs(id) ON DELETE CASCADE,
            method TEXT NOT NULL,
            path TEXT NOT NULL,
            framework TEXT DEFAULT 'unknown',
            auth_required BOOLEAN,
            validation_present BOOLEAN,
            latency_ms NUMERIC(10,2),
            status_codes_json JSONB NOT NULL DEFAULT '[]'::jsonb
          );
          CREATE INDEX IF NOT EXISTS idx_audit_endpoints_run
            ON audit_endpoints (run_id);

          CREATE TABLE IF NOT EXISTS audit_jobs (
            id TEXT PRIMARY KEY,
            run_id TEXT NOT NULL REFERENCES audit_runs(id) ON DELETE CASCADE,
            status TEXT NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            max_attempts INTEGER NOT NULL DEFAULT 2,
            cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
            locked_at TIMESTAMPTZ,
            error_message TEXT,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );

          CREATE TABLE IF NOT EXISTS audit_security_logs (
            id TEXT PRIMARY KEY,
            actor_id TEXT NOT NULL,
            action TEXT NOT NULL,
            target TEXT DEFAULT '',
            metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
          CREATE INDEX IF NOT EXISTS idx_audit_sec_logs_created
            ON audit_security_logs (created_at DESC);

          INSERT INTO audit_schema_migrations (version, name)
          VALUES (1, 'initial_universal_audit_engine_tables')
          ON CONFLICT (version) DO NOTHING;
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
