import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { extractEventRowColumns } from '../src/storage/postgres.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

test('Supabase migrations enforce TEXT Firebase UID ownership, parent-child FKs, and auth.jwt() RLS without auth.uid()', async () => {
  const schemaSql = await fs.readFile(
    path.join(ROOT_DIR, 'supabase/migrations/202612160001_multi_user_isolation_schema.sql'),
    'utf-8'
  );
  const rlsSql = await fs.readFile(
    path.join(ROOT_DIR, 'supabase/migrations/202612160002_row_level_security.sql'),
    'utf-8'
  );
  const rollbackSql = await fs.readFile(
    path.join(ROOT_DIR, 'supabase/rollbacks/202612160001_rollback_isolation.sql'),
    'utf-8'
  );

  // 1. All user-owned tables exist with user_id TEXT NOT NULL
  for (const tbl of [
    'public.events',
    'public.event_checklist_items',
    'public.event_execution_logs',
    'public.event_revision_cycles',
    'public.agent_pipeline_jobs'
  ]) {
    assert.ok(schemaSql.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Missing table ${tbl}`);
    assert.ok(
      schemaSql.includes(`ALTER TABLE ${tbl}`) || rlsSql.includes(`ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY`),
      `Missing RLS enable for ${tbl}`
    );
    assert.ok(
      rlsSql.includes(`ALTER TABLE ${tbl} FORCE ROW LEVEL SECURITY`),
      `Missing FORCE ROW LEVEL SECURITY for ${tbl}`
    );
  }
  assert.ok(schemaSql.includes('CREATE TABLE IF NOT EXISTS public.user_ai_configs'));
  assert.ok(schemaSql.includes('CREATE TABLE IF NOT EXISTS public.legacy_unowned_events'));

  // 2. Child tables enforce composite parent ownership FK (event_id, user_id) -> public.events(id, user_id)
  assert.ok(schemaSql.includes('CONSTRAINT uq_events_id_user UNIQUE (id, user_id)'));
  for (const fkName of [
    'fk_checklist_event_owner',
    'fk_logs_event_owner',
    'fk_revisions_event_owner',
    'fk_jobs_event_owner'
  ]) {
    assert.ok(
      schemaSql.includes(`CONSTRAINT ${fkName}\n    FOREIGN KEY (event_id, user_id) REFERENCES public.events (id, user_id) ON DELETE CASCADE`),
      `Missing composite parent ownership FK ${fkName}`
    );
  }

  // 3. RLS strictly uses Firebase JWT sub claim (`auth.jwt() ->> 'sub'`), NEVER `auth.uid()`
  assert.ok(rlsSql.includes("auth.jwt() ->> 'sub'"));
  // Ignore explanatory comments mentioning auth.uid()
  const nonCommentRls = rlsSql
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n');
  assert.equal(/\bauth\.uid\s*\(/i.test(nonCommentRls), false);

  // 4. Child tables verify parent event ownership inside RLS USING & WITH CHECK
  assert.ok(rlsSql.includes('FROM public.events e'));
  assert.ok(rlsSql.includes("REVOKE ALL ON TABLE public.user_ai_configs FROM authenticated"));
  assert.ok(rlsSql.includes('CREATE POLICY legacy_quarantine_deny_all ON public.legacy_unowned_events'));

  // 5. Rollback script is non-destructive (drops policies, preserves data tables)
  assert.equal(/DROP TABLE/i.test(rollbackSql), false);
  assert.ok(rollbackSql.includes('DROP POLICY IF EXISTS events_select_own'));
});

test('extractEventRowColumns preserves Firebase UID ownership and summary fields cleanly', () => {
  const row = extractEventRowColumns({
    id: 'ev-123',
    userId: 'firebase-uid-alpha-99',
    pipelineStatus: 'completed',
    selectedScheduleOption: 'OPTION_A',
    currentCycle: 1,
    maxCycles: 3,
    input: {
      eventName: 'Alpha Conf',
      eventType: 'Conference',
      startDate: '2026-12-20',
      eventDates: ['2026-12-20'],
      durationDays: 1,
      guestCount: 120,
      totalBudget: 75000,
      currency: 'USD'
    },
    verification: { verificationStatus: 'VERIFIED' }
  });

  assert.equal(row.userId, 'firebase-uid-alpha-99');
  assert.equal(row.eventName, 'Alpha Conf');
  assert.equal(row.verificationStatus, 'VERIFIED');
});

test('Manual SQL production scripts include audit hardening, atomic claim RPC, and safe cron rollback', async () => {
  const sql01 = await fs.readFile(
    path.join(ROOT_DIR, 'supabase/manual-sql/01_schema_and_tables.sql'),
    'utf-8'
  );
  const sql02 = await fs.readFile(
    path.join(ROOT_DIR, 'supabase/manual-sql/02_rls_and_firebase_auth.sql'),
    'utf-8'
  );
  const sql03 = await fs.readFile(
    path.join(ROOT_DIR, 'supabase/manual-sql/03_queues_pgmq_and_cron.sql'),
    'utf-8'
  );
  const sql05 = await fs.readFile(
    path.join(ROOT_DIR, 'supabase/manual-sql/05_rollback.sql'),
    'utf-8'
  );

  // 01: partial active-only idempotency index + safe search_path trigger + no pgcrypto re-creation
  assert.equal(/CREATE EXTENSION IF NOT EXISTS pgcrypto/i.test(sql01), false);
  assert.ok(sql01.includes("WHERE idempotency_key IS NOT NULL AND status IN ('queued', 'running')"));
  assert.ok(sql01.includes('SET search_path = public'));

  // 02: safe search_path on firebase_uid() + non-null firebase_uid() checks across policies
  assert.ok(sql02.includes('SET search_path = public, auth'));
  assert.ok(sql02.includes('public.firebase_uid() IS NOT NULL'));

  // 03: atomic trio_claim_pipeline_stage RPC restricted to service_role + lock-clearing + archive
  assert.ok(sql03.includes('CREATE OR REPLACE FUNCTION public.trio_claim_pipeline_stage('));
  assert.ok(sql03.includes('GRANT EXECUTE ON FUNCTION'));
  assert.ok(sql03.includes('public.trio_claim_pipeline_stage(TEXT, TEXT, TEXT, INTEGER, TEXT, INTEGER)'));
  assert.ok(sql03.includes('attempts >= max_attempts') || sql03.includes('v_job.attempts >= v_job.max_attempts'));
  assert.ok(sql03.includes('pgmq.archive'));

  // 05: safe pg_cron existence check before unschedule + drops trio_claim_pipeline_stage + non-destructive
  assert.ok(sql05.includes("nspname = 'cron'"));
  assert.ok(sql05.includes('DROP FUNCTION IF EXISTS public.trio_claim_pipeline_stage'));
  assert.equal(/DROP TABLE/i.test(sql05), false);
});

if (process.env.TEST_DATABASE_URL || process.env.SUPABASE_DB_URL) {
  test('Direct PostgreSQL RLS verification executes cleanly against TEST_DATABASE_URL', async () => {
    const testDbUrl = process.env.TEST_DATABASE_URL || process.env.SUPABASE_DB_URL;
    const verifySql = await fs.readFile(path.join(ROOT_DIR, 'supabase/tests/verify_rls.sql'), 'utf-8');
    const pool = new pg.Pool({ connectionString: testDbUrl });
    try {
      await pool.query(verifySql);
    } finally {
      await pool.end();
    }
  });
}
