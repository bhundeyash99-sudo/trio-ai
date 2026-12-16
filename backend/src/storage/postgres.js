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
const MIGRATIONS_DIR = path.resolve(__dirname, '../../../supabase/migrations');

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

/**
 * Sets PostgreSQL local JWT claims inside a transaction so RLS policies checking
 * `auth.jwt() ->> 'sub'` apply seamlessly even when queried via connection pool.
 */
export async function withUserTransaction(userId, fn) {
  if (!userId || typeof userId !== 'string') {
    throw new Error('Authenticated userId is required for database transaction.');
  }
  await initDatabase();
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const claims = JSON.stringify({ sub: userId, role: 'authenticated' });
    await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [claims]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export function extractEventRowColumns(rec) {
  const input = rec.input || {};
  return {
    id: rec.id,
    userId: rec.userId,
    eventName: input.eventName || 'Untitled Event',
    eventType: input.eventType || 'Other',
    startDate: input.startDate || new Date().toISOString().slice(0, 10),
    eventDates: JSON.stringify(input.eventDates || []),
    durationDays: Number(input.durationDays) || 1,
    guestCount: Math.max(1, Number(input.guestCount) || 1),
    totalBudget: Math.max(1, Number(input.totalBudget) || 1),
    currency: input.currency || 'INR',
    pipelineStatus: rec.pipelineStatus || 'running',
    verificationStatus: rec.verification?.verificationStatus || null,
    selectedScheduleOption: rec.selectedScheduleOption || 'OPTION_A',
    currentCycle: Number(rec.currentCycle) || 0,
    maxCycles: Number(rec.maxCycles) || 3,
    agentStatuses: JSON.stringify(
      rec.agentStatuses || {
        mastermind: 'Waiting',
        workhorse: 'Waiting',
        devilsAdvocate: 'Waiting'
      }
    ),
    error: rec.error ? JSON.stringify(rec.error) : null,
    input: JSON.stringify(input),
    mastermindOutput: rec.mastermindOutput ? JSON.stringify(rec.mastermindOutput) : null,
    workhorseOutput: rec.workhorseOutput ? JSON.stringify(rec.workhorseOutput) : null,
    devilsAdvocateOutput: rec.devilsAdvocateOutput ? JSON.stringify(rec.devilsAdvocateOutput) : null,
    scheduleOptions: rec.scheduleOptions ? JSON.stringify(rec.scheduleOptions) : null,
    verification: rec.verification ? JSON.stringify(rec.verification) : null,
    resolvedIssues: JSON.stringify(rec.resolvedIssues || []),
    unresolvedIssues: JSON.stringify(rec.unresolvedIssues || []),
    createdAt: rec.createdAt || new Date().toISOString(),
    updatedAt: rec.updatedAt || rec.createdAt || new Date().toISOString()
  };
}

export async function syncEventChildTables(client, rec) {
  const userId = rec.userId;
  const eventId = rec.id;

  // 1. Sync checklist items cleanly for this owner & event
  await client.query(
    'DELETE FROM public.event_checklist_items WHERE event_id = $1 AND user_id = $2',
    [eventId, userId]
  );
  const checklist = rec.checklist || [];
  for (let i = 0; i < checklist.length; i++) {
    const item = checklist[i];
    await client.query(
      `INSERT INTO public.event_checklist_items (
        event_id, id, user_id, task_name, description, category, priority,
        assigned_responsibility, deadline_days_before, deadline_label, completed, sort_order
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      ON CONFLICT (event_id, id) DO UPDATE SET
        task_name = EXCLUDED.task_name,
        description = EXCLUDED.description,
        category = EXCLUDED.category,
        priority = EXCLUDED.priority,
        assigned_responsibility = EXCLUDED.assigned_responsibility,
        deadline_days_before = EXCLUDED.deadline_days_before,
        deadline_label = EXCLUDED.deadline_label,
        completed = EXCLUDED.completed,
        sort_order = EXCLUDED.sort_order`,
      [
        eventId,
        item.id,
        userId,
        item.taskName || 'Task',
        item.description || '',
        item.category || 'Before the event',
        item.priority || 'Medium',
        item.assignedResponsibility || 'Event Coordinator',
        Number.isFinite(item.deadlineDaysBefore) ? item.deadlineDaysBefore : 3,
        item.deadlineLabel || 'Before event',
        Boolean(item.completed),
        i
      ]
    );
  }

  // 2. Sync execution logs
  await client.query(
    'DELETE FROM public.event_execution_logs WHERE event_id = $1 AND user_id = $2',
    [eventId, userId]
  );
  for (const log of rec.executionHistory || []) {
    await client.query(
      `INSERT INTO public.event_execution_logs (
        event_id, user_id, timestamp, agent, phase, status, cycle, message, meta
      ) VALUES ($1, $2, $3::timestamptz, $4, $5, $6, $7, $8, $9::jsonb)`,
      [
        eventId,
        userId,
        log.timestamp || new Date().toISOString(),
        log.agent || 'ORCHESTRATOR',
        log.phase || 'Execution',
        log.status || 'Completed',
        Number(log.cycle) || 0,
        log.message || '',
        log.meta ? JSON.stringify(log.meta) : null
      ]
    );
  }

  // 3. Sync revision cycles
  await client.query(
    'DELETE FROM public.event_revision_cycles WHERE event_id = $1 AND user_id = $2',
    [eventId, userId]
  );
  for (const rev of rec.revisionCycles || []) {
    await client.query(
      `INSERT INTO public.event_revision_cycles (
        event_id, user_id, cycle_number, timestamp, assessment,
        issue_count, mandatory_issue_count, deterministic_error_count,
        audit_summary, issues_snapshot
      ) VALUES ($1, $2, $3, $4::timestamptz, $5, $6, $7, $8, $9, $10::jsonb)
      ON CONFLICT (event_id, cycle_number) DO UPDATE SET
        timestamp = EXCLUDED.timestamp,
        assessment = EXCLUDED.assessment,
        issue_count = EXCLUDED.issue_count,
        mandatory_issue_count = EXCLUDED.mandatory_issue_count,
        deterministic_error_count = EXCLUDED.deterministic_error_count,
        audit_summary = EXCLUDED.audit_summary,
        issues_snapshot = EXCLUDED.issues_snapshot`,
      [
        eventId,
        userId,
        Number(rev.cycleNumber) || 1,
        rev.timestamp || new Date().toISOString(),
        rev.assessment || 'REVISIONS_REQUIRED',
        Number(rev.issueCount) || 0,
        Number(rev.mandatoryIssueCount) || 0,
        Number(rev.deterministicErrorCount) || 0,
        rev.auditSummary || '',
        JSON.stringify(rev.issuesSnapshot || [])
      ]
    );
  }
}

export async function upsertNormalizedEvent(client, rec) {
  const cols = extractEventRowColumns(rec);
  await client.query(
    `INSERT INTO public.events (
      id, user_id, event_name, event_type, start_date, event_dates,
      duration_days, guest_count, total_budget, currency, pipeline_status,
      verification_status, selected_schedule_option, current_cycle, max_cycles,
      agent_statuses, error, input, mastermind_output, workhorse_output,
      devils_advocate_output, schedule_options, verification, resolved_issues,
      unresolved_issues, created_at, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5::date, $6::jsonb,
      $7, $8, $9, $10, $11,
      $12, $13, $14, $15,
      $16::jsonb, $17::jsonb, $18::jsonb, $19::jsonb, $20::jsonb,
      $21::jsonb, $22::jsonb, $23::jsonb, $24::jsonb,
      $25::jsonb, $26::timestamptz, $27::timestamptz
    )
    ON CONFLICT (id) DO UPDATE SET
      event_name = EXCLUDED.event_name,
      event_type = EXCLUDED.event_type,
      start_date = EXCLUDED.start_date,
      event_dates = EXCLUDED.event_dates,
      duration_days = EXCLUDED.duration_days,
      guest_count = EXCLUDED.guest_count,
      total_budget = EXCLUDED.total_budget,
      currency = EXCLUDED.currency,
      pipeline_status = EXCLUDED.pipeline_status,
      verification_status = EXCLUDED.verification_status,
      selected_schedule_option = EXCLUDED.selected_schedule_option,
      current_cycle = EXCLUDED.current_cycle,
      max_cycles = EXCLUDED.max_cycles,
      agent_statuses = EXCLUDED.agent_statuses,
      error = EXCLUDED.error,
      input = EXCLUDED.input,
      mastermind_output = EXCLUDED.mastermind_output,
      workhorse_output = EXCLUDED.workhorse_output,
      devils_advocate_output = EXCLUDED.devils_advocate_output,
      schedule_options = EXCLUDED.schedule_options,
      verification = EXCLUDED.verification,
      resolved_issues = EXCLUDED.resolved_issues,
      unresolved_issues = EXCLUDED.unresolved_issues,
      updated_at = EXCLUDED.updated_at
    WHERE public.events.user_id = EXCLUDED.user_id`,
    [
      cols.id,
      cols.userId,
      cols.eventName,
      cols.eventType,
      cols.startDate,
      cols.eventDates,
      cols.durationDays,
      cols.guestCount,
      cols.totalBudget,
      cols.currency,
      cols.pipelineStatus,
      cols.verificationStatus,
      cols.selectedScheduleOption,
      cols.currentCycle,
      cols.maxCycles,
      cols.agentStatuses,
      cols.error,
      cols.input,
      cols.mastermindOutput,
      cols.workhorseOutput,
      cols.devilsAdvocateOutput,
      cols.scheduleOptions,
      cols.verification,
      cols.resolvedIssues,
      cols.unresolvedIssues,
      cols.createdAt,
      cols.updatedAt
    ]
  );

  await syncEventChildTables(client, rec);
}

export async function quarantineLegacyEvent(client, rec, reason = 'pre_auth_null_user_id') {
  if (!rec?.id) return;
  await client.query(
    `INSERT INTO public.legacy_unowned_events (id, original_user_id, data, reason)
     VALUES ($1, $2, $3::jsonb, $4)
     ON CONFLICT (id) DO NOTHING`,
    [rec.id, rec.userId || null, JSON.stringify(rec), reason]
  );
}

async function seedAndBackfillNonDestructively(client) {
  // 1. Migrate legacy trio_events rows if table exists
  const legacyTableCheck = await client.query(
    `SELECT to_regclass('public.trio_events') AS tbl`
  );
  if (legacyTableCheck.rows[0]?.tbl) {
    const legacyRows = await client.query('SELECT id, user_id, data FROM public.trio_events');
    for (const row of legacyRows.rows) {
      const rec = { ...(row.data || {}), id: row.id, userId: row.user_id || row.data?.userId || null };
      if (rec.userId && typeof rec.userId === 'string' && rec.userId.trim()) {
        const exists = await client.query('SELECT 1 FROM public.events WHERE id = $1', [rec.id]);
        if (exists.rowCount === 0) {
          await upsertNormalizedEvent(client, rec);
        }
      } else {
        await quarantineLegacyEvent(client, rec, 'legacy_trio_events_null_user_id');
      }
    }
  }

  // 2. Migrate local events.json non-destructively (never assigning userId=null records to any user)
  try {
    const raw = await fs.readFile(DEFAULT_EVENTS_JSON, 'utf-8');
    const parsed = JSON.parse(raw);
    const records = Object.values(parsed?.events || {});
    let quarantinedCount = 0;
    let migratedOwnedCount = 0;
    for (const rec of records) {
      if (!rec?.id) continue;
      if (rec.userId && typeof rec.userId === 'string' && rec.userId.trim()) {
        const exists = await client.query('SELECT 1 FROM public.events WHERE id = $1', [rec.id]);
        if (exists.rowCount === 0) {
          await upsertNormalizedEvent(client, rec);
          migratedOwnedCount++;
        }
      } else {
        await quarantineLegacyEvent(client, rec, 'pre_auth_null_user_id');
        quarantinedCount++;
      }
    }
    if (migratedOwnedCount > 0 || quarantinedCount > 0) {
      console.log(
        `[PostgreSQL] Seed complete: ${migratedOwnedCount} owned event(s) migrated, ${quarantinedCount} unowned legacy record(s) quarantined.`
      );
    }
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.warn('[PostgreSQL] Skipping events.json seed:', err.message);
    }
  }

  // 3. Migrate legacy trio_ai_config or ai-keys.json into per-user user_ai_configs
  const oldAiTable = await client.query(`SELECT to_regclass('public.trio_ai_config') AS tbl`);
  let keyStore = null;
  if (oldAiTable.rows[0]?.tbl) {
    const res = await client.query(`SELECT data FROM public.trio_ai_config WHERE config_key = 'key_store'`);
    if (res.rows[0]?.data) keyStore = res.rows[0].data;
  }
  if (!keyStore) {
    try {
      const raw = await fs.readFile(DEFAULT_KEYS_JSON, 'utf-8');
      keyStore = JSON.parse(raw);
    } catch (err) {
      if (err.code !== 'ENOENT') {
        console.warn('[PostgreSQL] Skipping ai-keys.json seed:', err.message);
      }
    }
  }
  if (keyStore && typeof keyStore === 'object') {
    const uids = new Set([
      ...Object.keys(keyStore.accounts || {}),
      ...Object.keys(keyStore.modelPrefs || {})
    ]);
    for (const uid of uids) {
      if (!uid || uid === 'default') continue;
      const acc = keyStore.accounts?.[uid];
      const prefs = keyStore.modelPrefs?.[uid];
      await client.query(
        `INSERT INTO public.user_ai_configs (
          user_id, encrypted_api_key, masked_key, connection_status,
          last_checked_at, last_error, default_model, agent_models
        ) VALUES ($1, $2::jsonb, $3, $4, $5::timestamptz, $6, $7, $8::jsonb)
        ON CONFLICT (user_id) DO NOTHING`,
        [
          uid,
          acc?.encrypted ? JSON.stringify(acc.encrypted) : null,
          acc?.maskedKey || null,
          acc?.status || 'not_configured',
          acc?.lastCheckedAt || null,
          acc?.lastError || null,
          prefs?.defaultModel || env.geminiModel,
          JSON.stringify(prefs?.agentModels || env.defaultAgentModels)
        ]
      );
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
        // Apply versioned schema DDL from supabase/migrations/202612160001_multi_user_isolation_schema.sql
        const schemaSqlPath = path.join(MIGRATIONS_DIR, '202612160001_multi_user_isolation_schema.sql');
        const schemaSql = await fs.readFile(schemaSqlPath, 'utf-8');
        await client.query(schemaSql);

        // Apply RLS policies automatically only when Supabase `auth.jwt()` function is present
        const hasSupabaseAuth = await client.query(
          `SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'auth' AND p.proname = 'jwt'`
        );
        if (hasSupabaseAuth.rowCount > 0) {
          const rlsSqlPath = path.join(MIGRATIONS_DIR, '202612160002_row_level_security.sql');
          const rlsSql = await fs.readFile(rlsSqlPath, 'utf-8');
          await client.query(rlsSql);
        }

        await seedAndBackfillNonDestructively(client);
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
