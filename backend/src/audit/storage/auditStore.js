import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../../config/env.js';
import { getPool, initDatabase } from '../../storage/postgres.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_AUDIT_DB_PATH = path.resolve(__dirname, '../../../data/audits.json');

function emptyStore() {
  return {
    users: {},
    projects: {},
    runs: {},
    jobs: {},
    securityLogs: []
  };
}

export class AuditStore {
  constructor(dbPath = DEFAULT_AUDIT_DB_PATH, { useDatabase = Boolean(env.databaseUrl) } = {}) {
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
      this.memoryCache = { ...emptyStore(), ...(parsed || {}) };
    } catch (err) {
      if (err.code === 'ENOENT') {
        this.memoryCache = emptyStore();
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
    const tmp = `${this.dbPath}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(this.memoryCache, null, 2), 'utf-8');
    await fs.rename(tmp, this.dbPath);
  }

  _enqueue(fn) {
    const run = this.writeQueue.then(fn, fn);
    this.writeQueue = run.catch(() => {});
    return run;
  }

  // ---------------- USERS ----------------
  async countUsers() {
    if (this.useDatabase) {
      await initDatabase();
      const res = await getPool().query('SELECT COUNT(*)::int AS cnt FROM audit_users');
      return res.rows[0]?.cnt || 0;
    }
    const db = await this._ensureLoaded();
    return Object.keys(db.users).length;
  }

  async createUser({ email, name, passwordHash, role = 'auditor' }) {
    const cleanEmail = String(email).trim().toLowerCase();
    const user = {
      id: uuidv4(),
      email: cleanEmail,
      name: String(name || cleanEmail.split('@')[0]).trim(),
      passwordHash,
      role,
      createdAt: new Date().toISOString()
    };

    if (this.useDatabase) {
      await initDatabase();
      await getPool().query(
        `INSERT INTO audit_users (id, email, name, password_hash, role, created_at)
         VALUES ($1, $2, $3, $4, $5, $6::timestamptz)`,
        [user.id, user.email, user.name, user.passwordHash, user.role, user.createdAt]
      );
      return structuredClone(user);
    }

    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      const duplicate = Object.values(db.users).some((u) => u.email === cleanEmail);
      if (duplicate) {
        const err = new Error('Email is already registered.');
        err.code = 'DUPLICATE_EMAIL';
        err.statusCode = 409;
        throw err;
      }
      db.users[user.id] = user;
      await this._flush();
      return structuredClone(user);
    });
  }

  async findUserByEmail(email) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (this.useDatabase) {
      await initDatabase();
      const res = await getPool().query(
        'SELECT id, email, name, password_hash AS "passwordHash", role, created_at AS "createdAt" FROM audit_users WHERE email = $1',
        [cleanEmail]
      );
      return res.rows[0] || null;
    }
    const db = await this._ensureLoaded();
    return Object.values(db.users).find((u) => u.email === cleanEmail) || null;
  }

  async findUserById(id) {
    if (this.useDatabase) {
      await initDatabase();
      const res = await getPool().query(
        'SELECT id, email, name, role, created_at AS "createdAt" FROM audit_users WHERE id = $1',
        [id]
      );
      return res.rows[0] || null;
    }
    const db = await this._ensureLoaded();
    const found = db.users[id];
    if (!found) return null;
    const { passwordHash: _p, ...safe } = found;
    return safe;
  }

  // ---------------- PROJECTS ----------------
  async upsertProject({ ownerId, name, targetUrl = '', repoUrl = '', primaryStack = [] }) {
    const project = {
      id: uuidv4(),
      ownerId,
      name: name || targetUrl || repoUrl || 'Untitled Target',
      targetUrl,
      repoUrl,
      primaryStack,
      createdAt: new Date().toISOString()
    };

    if (this.useDatabase) {
      await initDatabase();
      await getPool().query(
        `INSERT INTO audit_projects (id, owner_id, name, target_url, repo_url, primary_stack, created_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::timestamptz)`,
        [
          project.id,
          project.ownerId,
          project.name,
          project.targetUrl,
          project.repoUrl,
          JSON.stringify(project.primaryStack),
          project.createdAt
        ]
      );
      return structuredClone(project);
    }

    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      db.projects[project.id] = project;
      await this._flush();
      return structuredClone(project);
    });
  }

  // ---------------- AUDIT RUNS ----------------
  async saveRun(runRecord) {
    const cloned = structuredClone(runRecord);
    if (this.useDatabase) {
      await initDatabase();
      const pool = getPool();
      const score = cloned.scoreReport?.verifiedScore ?? null;
      const coverage = cloned.scoreReport?.assessmentCoveragePct ?? 0;
      const grade = cloned.scoreReport?.grade || 'INSUFFICIENT EVIDENCE';
      const criticalAlert = Boolean(cloned.scoreReport?.criticalSecurityAlert);

      await pool.query(
        `INSERT INTO audit_runs (
           id, project_id, owner_id, mode, selected_categories, status, progress_json,
           scope_signature, verified_score, coverage_pct, grade, critical_security_alert,
           data, created_at, completed_at
         ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7::jsonb,$8,$9,$10,$11,$12,$13::jsonb,$14::timestamptz,$15::timestamptz)
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           progress_json = EXCLUDED.progress_json,
           verified_score = EXCLUDED.verified_score,
           coverage_pct = EXCLUDED.coverage_pct,
           grade = EXCLUDED.grade,
           critical_security_alert = EXCLUDED.critical_security_alert,
           data = EXCLUDED.data,
           completed_at = EXCLUDED.completed_at`,
        [
          cloned.id,
          cloned.projectId || '',
          cloned.ownerId,
          cloned.mode,
          JSON.stringify(cloned.selectedCategories || []),
          cloned.status,
          JSON.stringify(cloned.progress || {}),
          cloned.scopeSignature || '',
          score,
          coverage,
          grade,
          criticalAlert,
          JSON.stringify(cloned),
          cloned.createdAt || new Date().toISOString(),
          cloned.completedAt || null
        ]
      );

      if (cloned.scoreReport?.checks?.length) {
        await pool.query('DELETE FROM audit_checks WHERE run_id = $1', [cloned.id]);
        for (const ch of cloned.scoreReport.checks) {
          await pool.query(
            `INSERT INTO audit_checks (
               id, run_id, test_id, category, name, severity, weight, status,
               earned_points, max_points, evidence_json, remediation, source_origin
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13)`,
            [
              `${cloned.id}:${ch.id}`,
              cloned.id,
              ch.testId,
              ch.category,
              ch.name,
              ch.severity,
              ch.weight,
              ch.status,
              ch.earnedPoints,
              ch.maxPoints,
              JSON.stringify(ch.evidence ?? null),
              ch.remediation || '',
              ch.sourceOrigin || 'tool_verified'
            ]
          );
        }
      }

      if (cloned.endpoints?.length) {
        await pool.query('DELETE FROM audit_endpoints WHERE run_id = $1', [cloned.id]);
        for (const ep of cloned.endpoints) {
          await pool.query(
            `INSERT INTO audit_endpoints (
               id, run_id, method, path, framework, auth_required, validation_present, latency_ms, status_codes_json
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
            [
              uuidv4(),
              cloned.id,
              ep.method,
              ep.path,
              ep.framework || 'unknown',
              ep.authRequired ?? null,
              ep.validationPresent ?? null,
              ep.latencyMs ?? null,
              JSON.stringify(ep.statusCodes || [])
            ]
          );
        }
      }

      return structuredClone(cloned);
    }

    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      db.runs[cloned.id] = cloned;
      await this._flush();
      return structuredClone(cloned);
    });
  }

  async getRun(id) {
    if (this.useDatabase) {
      await initDatabase();
      const res = await getPool().query('SELECT data FROM audit_runs WHERE id = $1', [id]);
      return res.rows[0] ? structuredClone(res.rows[0].data) : null;
    }
    const db = await this._ensureLoaded();
    return db.runs[id] ? structuredClone(db.runs[id]) : null;
  }

  async updateRun(id, updater) {
    if (this.useDatabase) {
      const prev = await this.getRun(id);
      if (!prev) return null;
      const next = { ...updater(prev), updatedAt: new Date().toISOString() };
      return this.saveRun(next);
    }
    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      const prev = db.runs[id];
      if (!prev) return null;
      const next = { ...updater(structuredClone(prev)), updatedAt: new Date().toISOString() };
      db.runs[id] = next;
      await this._flush();
      return structuredClone(next);
    });
  }

  async listRuns({ ownerId = null, isAdmin = false } = {}) {
    if (this.useDatabase) {
      await initDatabase();
      const res = isAdmin
        ? await getPool().query('SELECT data FROM audit_runs ORDER BY created_at DESC')
        : await getPool().query(
            'SELECT data FROM audit_runs WHERE owner_id = $1 ORDER BY created_at DESC',
            [ownerId]
          );
      return res.rows.map((r) => structuredClone(r.data));
    }
    const db = await this._ensureLoaded();
    return Object.values(db.runs)
      .filter((r) => isAdmin || !ownerId || r.ownerId === ownerId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((r) => structuredClone(r));
  }

  // ---------------- JOBS ----------------
  async saveJob(job) {
    const cloned = structuredClone(job);
    if (this.useDatabase) {
      await initDatabase();
      await getPool().query(
        `INSERT INTO audit_jobs (id, run_id, status, attempts, max_attempts, cancel_requested, locked_at, error_message, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7::timestamptz,$8,NOW())
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           attempts = EXCLUDED.attempts,
           cancel_requested = EXCLUDED.cancel_requested,
           locked_at = EXCLUDED.locked_at,
           error_message = EXCLUDED.error_message,
           updated_at = NOW()`,
        [
          cloned.id,
          cloned.runId,
          cloned.status,
          cloned.attempts || 0,
          cloned.maxAttempts || 2,
          Boolean(cloned.cancelRequested),
          cloned.lockedAt || null,
          cloned.errorMessage || null
        ]
      );
      return structuredClone(cloned);
    }
    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      db.jobs[cloned.id] = cloned;
      await this._flush();
      return structuredClone(cloned);
    });
  }

  async getJobByRunId(runId) {
    if (this.useDatabase) {
      await initDatabase();
      const res = await getPool().query(
        `SELECT id, run_id AS "runId", status, attempts, max_attempts AS "maxAttempts",
                cancel_requested AS "cancelRequested", error_message AS "errorMessage"
         FROM audit_jobs WHERE run_id = $1 LIMIT 1`,
        [runId]
      );
      return res.rows[0] || null;
    }
    const db = await this._ensureLoaded();
    return Object.values(db.jobs).find((j) => j.runId === runId) || null;
  }

  // ---------------- SECURITY AUDIT LOGS ----------------
  async appendSecurityLog({ actorId = 'system', action, target = '', metadata = {} }) {
    const entry = {
      id: uuidv4(),
      actorId,
      action,
      target,
      metadata,
      createdAt: new Date().toISOString()
    };

    if (this.useDatabase) {
      await initDatabase();
      await getPool().query(
        `INSERT INTO audit_security_logs (id, actor_id, action, target, metadata_json, created_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::timestamptz)`,
        [entry.id, entry.actorId, entry.action, entry.target, JSON.stringify(entry.metadata), entry.createdAt]
      );
      return entry;
    }

    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      db.securityLogs.unshift(entry);
      if (db.securityLogs.length > 1000) db.securityLogs.length = 1000;
      await this._flush();
      return entry;
    });
  }

  async listSecurityLogs({ actorId = null, isAdmin = false, limit = 100 } = {}) {
    if (this.useDatabase) {
      await initDatabase();
      const res = isAdmin
        ? await getPool().query(
            `SELECT id, actor_id AS "actorId", action, target, metadata_json AS metadata, created_at AS "createdAt"
             FROM audit_security_logs ORDER BY created_at DESC LIMIT $1`,
            [limit]
          )
        : await getPool().query(
            `SELECT id, actor_id AS "actorId", action, target, metadata_json AS metadata, created_at AS "createdAt"
             FROM audit_security_logs WHERE actor_id = $1 ORDER BY created_at DESC LIMIT $2`,
            [actorId, limit]
          );
      return res.rows;
    }
    const db = await this._ensureLoaded();
    return db.securityLogs
      .filter((l) => isAdmin || !actorId || l.actorId === actorId)
      .slice(0, limit);
  }
}

export const auditStore = new AuditStore();
