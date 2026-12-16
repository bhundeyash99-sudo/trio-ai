import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import {
  getPool,
  initDatabase,
  upsertNormalizedEvent,
  withUserTransaction
} from './postgres.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DB_PATH = path.resolve(__dirname, '../../data/events.json');

function assertValidOwnerId(userId) {
  if (!userId || typeof userId !== 'string' || !userId.trim() || userId === 'default') {
    const err = new Error('Authenticated Firebase UID is required.');
    err.statusCode = 401;
    err.code = 'UNAUTHORIZED';
    throw err;
  }
  return userId.trim();
}

function hydrateEventFromRow(row, checklistRows = [], logRows = [], revisionRows = []) {
  const checklist = checklistRows.map((c) => ({
    id: c.id,
    taskName: c.task_name,
    description: c.description || '',
    category: c.category,
    priority: c.priority,
    assignedResponsibility: c.assigned_responsibility,
    deadlineDaysBefore: c.deadline_days_before,
    deadlineLabel: c.deadline_label,
    completed: Boolean(c.completed)
  }));

  const executionHistory = logRows.map((l) => ({
    timestamp: l.timestamp instanceof Date ? l.timestamp.toISOString() : l.timestamp,
    agent: l.agent,
    phase: l.phase,
    status: l.status,
    cycle: l.cycle,
    message: l.message,
    meta: l.meta ?? null
  }));

  const revisionCycles = revisionRows.map((r) => ({
    cycleNumber: r.cycle_number,
    timestamp: r.timestamp instanceof Date ? r.timestamp.toISOString() : r.timestamp,
    assessment: r.assessment,
    issueCount: r.issue_count,
    mandatoryIssueCount: r.mandatory_issue_count,
    deterministicErrorCount: r.deterministic_error_count,
    auditSummary: r.audit_summary,
    issuesSnapshot: r.issues_snapshot || []
  }));

  return {
    id: row.id,
    userId: row.user_id,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
    input: row.input,
    pipelineStatus: row.pipeline_status,
    error: row.error ?? null,
    agentStatuses: row.agent_statuses,
    currentCycle: row.current_cycle,
    maxCycles: row.max_cycles,
    executionHistory,
    mastermindOutput: row.mastermind_output ?? null,
    workhorseOutput: row.workhorse_output ?? null,
    devilsAdvocateOutput: row.devils_advocate_output ?? null,
    revisionCycles,
    resolvedIssues: row.resolved_issues || [],
    unresolvedIssues: row.unresolved_issues || [],
    scheduleOptions: row.schedule_options ?? null,
    selectedScheduleOption: row.selected_schedule_option || 'OPTION_A',
    verification: row.verification ?? null,
    checklist
  };
}

export class EventStore {
  constructor(dbPath = DEFAULT_DB_PATH, { useDatabase = false } = {}) {
    this.dbPath = dbPath;
    this.useDatabase = Boolean(useDatabase && env.databaseUrl);
    this.writeQueue = Promise.resolve();
    this.memoryCache = null;
  }

  async _ensureLoaded() {
    if (this.memoryCache) return this.memoryCache;
    try {
      const raw = await fs.readFile(this.dbPath, 'utf-8');
      const parsed = JSON.parse(raw);
      this.memoryCache =
        parsed && typeof parsed === 'object' ? parsed : { events: {}, jobs: {} };
      if (!this.memoryCache.events) this.memoryCache.events = {};
      if (!this.memoryCache.jobs) this.memoryCache.jobs = {};
    } catch (err) {
      if (err.code === 'ENOENT') {
        this.memoryCache = { events: {}, jobs: {} };
        await this._flush();
      } else {
        throw err;
      }
    }
    return this.memoryCache;
  }

  async _flush() {
    const dir = path.dirname(this.dbPath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${this.dbPath}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(this.memoryCache, null, 2), 'utf-8');
    await fs.rename(tmpPath, this.dbPath);
  }

  _enqueue(task) {
    const run = this.writeQueue.then(task, task);
    this.writeQueue = run.catch(() => {});
    return run;
  }

  async listEvents(userId) {
    if (!userId || userId === 'default') return [];
    if (this.useDatabase) {
      return withUserTransaction(userId, async (client) => {
        const res = await client.query(
          `SELECT e.*,
                  COALESCE(chk.total, 0)::int AS checklist_total,
                  COALESCE(chk.completed, 0)::int AS checklist_completed
           FROM public.events e
           LEFT JOIN LATERAL (
             SELECT COUNT(*) AS total,
                    COUNT(*) FILTER (WHERE completed = true) AS completed
             FROM public.event_checklist_items c
             WHERE c.event_id = e.id AND c.user_id = e.user_id
           ) chk ON TRUE
           WHERE e.user_id = $1
           ORDER BY e.created_at DESC`,
          [userId]
        );
        return res.rows.map((row) => ({
          ...hydrateEventFromRow(row),
          checklistProgressSnapshot: {
            total: row.checklist_total,
            completed: row.checklist_completed
          }
        }));
      });
    }

    const db = await this._ensureLoaded();
    return Object.values(db.events)
      .filter((ev) => typeof ev?.userId === 'string' && ev.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((ev) => structuredClone(ev));
  }

  async getEvent(id, userId) {
    if (!userId || userId === 'default') return null;
    if (this.useDatabase) {
      return withUserTransaction(userId, async (client) => {
        const evRes = await client.query(
          'SELECT * FROM public.events WHERE id = $1 AND user_id = $2',
          [id, userId]
        );
        if (!evRes.rows[0]) return null;

        const [chkRes, logRes, revRes] = await Promise.all([
          client.query(
            'SELECT * FROM public.event_checklist_items WHERE event_id = $1 AND user_id = $2 ORDER BY sort_order ASC',
            [id, userId]
          ),
          client.query(
            'SELECT * FROM public.event_execution_logs WHERE event_id = $1 AND user_id = $2 ORDER BY timestamp ASC, id ASC',
            [id, userId]
          ),
          client.query(
            'SELECT * FROM public.event_revision_cycles WHERE event_id = $1 AND user_id = $2 ORDER BY cycle_number ASC',
            [id, userId]
          )
        ]);

        return hydrateEventFromRow(
          evRes.rows[0],
          chkRes.rows,
          logRes.rows,
          revRes.rows
        );
      });
    }

    const db = await this._ensureLoaded();
    const record = db.events[id];
    if (!record || typeof record.userId !== 'string' || record.userId !== userId) return null;
    return structuredClone(record);
  }

  async saveEvent(eventRecord) {
    const ownerId = assertValidOwnerId(eventRecord?.userId);
    const cloned = structuredClone({ ...eventRecord, userId: ownerId });

    if (this.useDatabase) {
      return withUserTransaction(ownerId, async (client) => {
        await upsertNormalizedEvent(client, cloned);
        return cloned;
      });
    }

    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      db.events[cloned.id] = cloned;
      await this._flush();
      return structuredClone(cloned);
    });
  }

  async updateEvent(id, updater, userId) {
    if (!userId || userId === 'default') return null;
    if (this.useDatabase) {
      return this._enqueue(async () =>
        withUserTransaction(userId, async (client) => {
          const evRes = await client.query(
            'SELECT * FROM public.events WHERE id = $1 AND user_id = $2 FOR UPDATE',
            [id, userId]
          );
          if (!evRes.rows[0]) return null;

          const [chkRes, logRes, revRes] = await Promise.all([
            client.query(
              'SELECT * FROM public.event_checklist_items WHERE event_id = $1 AND user_id = $2 ORDER BY sort_order ASC',
              [id, userId]
            ),
            client.query(
              'SELECT * FROM public.event_execution_logs WHERE event_id = $1 AND user_id = $2 ORDER BY timestamp ASC, id ASC',
              [id, userId]
            ),
            client.query(
              'SELECT * FROM public.event_revision_cycles WHERE event_id = $1 AND user_id = $2 ORDER BY cycle_number ASC',
              [id, userId]
            )
          ]);

          const existing = hydrateEventFromRow(
            evRes.rows[0],
            chkRes.rows,
            logRes.rows,
            revRes.rows
          );
          const updated =
            typeof updater === 'function'
              ? updater(structuredClone(existing))
              : { ...existing, ...updater };
          updated.id = existing.id;
          updated.userId = existing.userId;
          updated.updatedAt = new Date().toISOString();

          await upsertNormalizedEvent(client, updated);
          return structuredClone(updated);
        })
      );
    }

    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      const existing = db.events[id];
      if (!existing || typeof existing.userId !== 'string' || existing.userId !== userId) {
        return null;
      }
      const updated =
        typeof updater === 'function' ? updater(structuredClone(existing)) : { ...existing, ...updater };
      updated.id = existing.id;
      updated.userId = existing.userId;
      updated.updatedAt = new Date().toISOString();
      db.events[id] = updated;
      await this._flush();
      return structuredClone(updated);
    });
  }

  async deleteEvent(id, userId) {
    if (!userId || userId === 'default') return false;
    if (this.useDatabase) {
      return withUserTransaction(userId, async (client) => {
        const res = await client.query(
          'DELETE FROM public.events WHERE id = $1 AND user_id = $2',
          [id, userId]
        );
        return res.rowCount > 0;
      });
    }

    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      const existing = db.events[id];
      if (!existing || typeof existing.userId !== 'string' || existing.userId !== userId) {
        return false;
      }
      delete db.events[id];
      if (db.jobs) {
        for (const [jobId, job] of Object.entries(db.jobs)) {
          if (job?.eventId === id && job?.userId === userId) {
            delete db.jobs[jobId];
          }
        }
      }
      await this._flush();
      return true;
    });
  }

  // --- Durable Agent Pipeline Job Tracking (Owner-Bound) ---

  async createPipelineJob({
    id,
    eventId,
    userId,
    jobType,
    idempotencyKey = null,
    instructions = null,
    forceMastermindRerun = false
  }) {
    const ownerId = assertValidOwnerId(userId);
    const now = new Date().toISOString();
    const job = {
      id,
      eventId,
      userId: ownerId,
      jobType,
      currentStage: 'queued',
      cycle: 0,
      status: 'running',
      idempotencyKey,
      instructions,
      forceMastermindRerun: Boolean(forceMastermindRerun),
      attempts: 1,
      lastError: null,
      lockedAt: now,
      createdAt: now,
      updatedAt: now
    };

    if (this.useDatabase) {
      return withUserTransaction(ownerId, async (client) => {
        // Verify parent event ownership before creating job
        const ev = await client.query(
          'SELECT 1 FROM public.events WHERE id = $1 AND user_id = $2',
          [eventId, ownerId]
        );
        if (ev.rowCount === 0) {
          throw Object.assign(new Error('Event not found or access denied.'), {
            statusCode: 404,
            code: 'EVENT_NOT_FOUND'
          });
        }
        await client.query(
          `INSERT INTO public.agent_pipeline_jobs (
            id, event_id, user_id, job_type, current_stage, cycle, status,
            idempotency_key, instructions, force_mastermind_rerun, attempts, locked_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())`,
          [
            job.id,
            job.eventId,
            job.userId,
            job.jobType,
            job.currentStage,
            job.cycle,
            job.status,
            job.idempotencyKey,
            job.instructions,
            job.forceMastermindRerun,
            job.attempts
          ]
        );
        return job;
      });
    }

    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      const ev = db.events[eventId];
      if (!ev || ev.userId !== ownerId) {
        throw Object.assign(new Error('Event not found or access denied.'), {
          statusCode: 404,
          code: 'EVENT_NOT_FOUND'
        });
      }
      if (!db.jobs) db.jobs = {};
      db.jobs[job.id] = job;
      await this._flush();
      return structuredClone(job);
    });
  }

  async getPipelineJob(jobId, userId) {
    if (!userId || userId === 'default') return null;
    if (this.useDatabase) {
      return withUserTransaction(userId, async (client) => {
        const res = await client.query(
          'SELECT * FROM public.agent_pipeline_jobs WHERE id = $1 AND user_id = $2',
          [jobId, userId]
        );
        const r = res.rows[0];
        if (!r) return null;
        return {
          id: r.id,
          eventId: r.event_id,
          userId: r.user_id,
          jobType: r.job_type,
          currentStage: r.current_stage,
          cycle: r.cycle,
          status: r.status,
          idempotencyKey: r.idempotency_key,
          instructions: r.instructions,
          forceMastermindRerun: r.force_mastermind_rerun,
          attempts: r.attempts,
          lastError: r.last_error,
          createdAt: r.created_at,
          updatedAt: r.updated_at
        };
      });
    }

    const db = await this._ensureLoaded();
    const job = db.jobs?.[jobId];
    if (!job || job.userId !== userId) return null;
    return structuredClone(job);
  }

  async updatePipelineJob(jobId, userId, patch) {
    if (!userId || userId === 'default') return null;
    if (this.useDatabase) {
      return withUserTransaction(userId, async (client) => {
        const res = await client.query(
          `UPDATE public.agent_pipeline_jobs
           SET current_stage = COALESCE($3, current_stage),
               cycle = COALESCE($4, cycle),
               status = COALESCE($5, status),
               last_error = COALESCE($6::jsonb, last_error)
           WHERE id = $1 AND user_id = $2
           RETURNING *`,
          [
            jobId,
            userId,
            patch.currentStage || null,
            Number.isFinite(patch.cycle) ? patch.cycle : null,
            patch.status || null,
            patch.lastError ? JSON.stringify(patch.lastError) : null
          ]
        );
        return res.rows[0] || null;
      });
    }

    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      const job = db.jobs?.[jobId];
      if (!job || job.userId !== userId) return null;
      db.jobs[jobId] = {
        ...job,
        ...patch,
        userId: job.userId,
        eventId: job.eventId,
        updatedAt: new Date().toISOString()
      };
      await this._flush();
      return structuredClone(db.jobs[jobId]);
    });
  }
}

export const eventStore = new EventStore(DEFAULT_DB_PATH, {
  useDatabase: Boolean(env.databaseUrl)
});
