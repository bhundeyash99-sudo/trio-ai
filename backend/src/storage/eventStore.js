import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DB_PATH = path.resolve(__dirname, '../../data/events.json');

export class EventStore {
  constructor(dbPath = DEFAULT_DB_PATH) {
    this.dbPath = dbPath;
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

  async listEvents() {
    const db = await this._ensureLoaded();
    return Object.values(db.events).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  async getEvent(id) {
    const db = await this._ensureLoaded();
    return db.events[id] ? structuredClone(db.events[id]) : null;
  }

  async saveEvent(eventRecord) {
    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      db.events[eventRecord.id] = structuredClone(eventRecord);
      await this._flush();
      return structuredClone(eventRecord);
    });
  }

  async updateEvent(id, updater) {
    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      const existing = db.events[id];
      if (!existing) return null;
      const updated =
        typeof updater === 'function' ? updater(structuredClone(existing)) : { ...existing, ...updater };
      updated.updatedAt = new Date().toISOString();
      db.events[id] = updated;
      await this._flush();
      return structuredClone(updated);
    });
  }

  async deleteEvent(id) {
    return this._enqueue(async () => {
      const db = await this._ensureLoaded();
      if (!db.events[id]) return false;
      delete db.events[id];
      await this._flush();
      return true;
    });
  }
}

export const eventStore = new EventStore();
