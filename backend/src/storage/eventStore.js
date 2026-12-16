import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { getPool, initDatabase } from './postgres.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DB_PATH = path.resolve(__dirname, '../../data/events.json');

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
      this.memoryCache = parsed && typeof parsed === 'object' ? parsed : { events: {} };
      if (!this.memoryCache.events) this.memoryCache.events = {};
    } catch (err) {
      if (err.code === 'ENOENT') {
        this.memoryCache = { events: {} };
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
    if (!userId) return [];
    if (this.useDatabase) {
      await initDatabase();
      const pool = getPool();
      const res = await pool.query(
        'SELECT data FROM trio_events WHERE user_id = $1 ORDER BY created_at DESC',
        [userId]
      );
      return res.rows.map((r) => structuredClone(r.data));
    }

    const db = await this._ensureLoaded();
    return Object.values(db.events)
      .filter((ev) => ev?.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((ev) => structuredClone(ev));
  }

  async getEvent(id, userId) {
    if (!userId) return null;
    if (this.useDatabase) {
      await initDatabase();
      const pool = getPool();
      const res = await pool.query(
        'SELECT data FROM trio_events WHERE id = $1 AND user_id = $2',
        [id, userId]
      );
      return res.rows[0] ? structuredClone(res.rows[0].data) : null;
    }

    const db = await this._ensureLoaded();
    const record = db.events[id];
    if (!record || record.userId !== userId) return null;
    return structuredClone(record);
  }

  async saveEvent(eventRecord) {
    if (!eventRecord?.userId) {
      throw new Error('Cannot save event without userId ownership.');
    }
    if (this.useDatabase) {
      await initDatabase();
      const pool = getPool();
      const cloned = structuredClone(eventRecord);
      const createdAt = cloned.createdAt || new Date().toISOString();
      const updatedAt = cloned.updatedAt || createdAt;
      await pool.query(
        `INSERT INTO trio_events (id, user_id, data, created_at, updated_at)
         VALUES ($1, $2, $3::jsonb, $4::timestamptz, $5::timestamptz)
         ON CONFLICT (id) DO UPDATE
         SET data = EXCLUDED.data,
             updated_at = EXCLUDED.updated_at
         WHERE trio_events.user_id = EXCLUDED.user_id`,
        [cloned.id, cloned.userId, JSON.stringify(cloned), createdAt, updatedAt]
      );
      return structuredClone(cloned);
    }

    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      db.events[eventRecord.id] = structuredClone(eventRecord);
      await this._flush();
      return structuredClone(eventRecord);
    });
  }

  async updateEvent(id, updater, userId) {
    if (!userId) return null;
    if (this.useDatabase) {
      return this._enqueue(async () => {
        await initDatabase();
        const pool = getPool();
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const res = await client.query(
            'SELECT data FROM trio_events WHERE id = $1 AND user_id = $2 FOR UPDATE',
            [id, userId]
          );
          if (!res.rows[0]) {
            await client.query('ROLLBACK');
            return null;
          }
          const existing = res.rows[0].data;
          const updated =
            typeof updater === 'function'
              ? updater(structuredClone(existing))
              : { ...existing, ...updater };
          updated.userId = existing.userId;
          updated.updatedAt = new Date().toISOString();
          await client.query(
            `UPDATE trio_events
             SET data = $2::jsonb, updated_at = $3::timestamptz
             WHERE id = $1 AND user_id = $4`,
            [id, JSON.stringify(updated), updated.updatedAt, userId]
          );
          await client.query('COMMIT');
          return structuredClone(updated);
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }
      });
    }

    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      const existing = db.events[id];
      if (!existing || existing.userId !== userId) return null;
      const updated =
        typeof updater === 'function' ? updater(structuredClone(existing)) : { ...existing, ...updater };
      updated.userId = existing.userId;
      updated.updatedAt = new Date().toISOString();
      db.events[id] = updated;
      await this._flush();
      return structuredClone(updated);
    });
  }

  async deleteEvent(id, userId) {
    if (!userId) return false;
    if (this.useDatabase) {
      await initDatabase();
      const pool = getPool();
      const res = await pool.query(
        'DELETE FROM trio_events WHERE id = $1 AND user_id = $2',
        [id, userId]
      );
      return res.rowCount > 0;
    }

    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      const existing = db.events[id];
      if (!existing || existing.userId !== userId) return false;
      delete db.events[id];
      await this._flush();
      return true;
    });
  }
}

export const eventStore = new EventStore(DEFAULT_DB_PATH, {
  useDatabase: Boolean(env.databaseUrl)
});
