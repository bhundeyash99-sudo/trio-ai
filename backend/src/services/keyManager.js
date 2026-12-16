import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AVAILABLE_GEMINI_MODELS,
  VALID_GEMINI_MODEL_IDS,
  env,
  isValidKeyShape
} from '../config/env.js';
import { initDatabase, withUserTransaction } from '../storage/postgres.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_KEYS_PATH = path.resolve(__dirname, '../../data/ai-keys.json');
const DEFAULT_MASTER_KEY_PATH = path.resolve(__dirname, '../../data/.master.key');

export const AI_CONNECTION_STATUS = {
  NOT_CONFIGURED: 'not_configured',
  CONNECTED: 'connected',
  CONNECTION_FAILED: 'connection_failed',
  INVALID_KEY: 'invalid_key'
};

export function maskApiKey(apiKey) {
  if (!apiKey || typeof apiKey !== 'string') return null;
  const trimmed = apiKey.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••••••${trimmed.slice(-4)}`;
}

function assertValidUserKeyOwner(userId) {
  if (!userId || typeof userId !== 'string' || !userId.trim() || userId === 'default') {
    const err = new Error('Authenticated user ID is required for AI configuration.');
    err.statusCode = 401;
    err.code = 'UNAUTHORIZED';
    throw err;
  }
  return userId.trim();
}

export class KeyManager {
  constructor({
    keysFilePath = DEFAULT_KEYS_PATH,
    masterKeyPath = DEFAULT_MASTER_KEY_PATH,
    encryptionSecret = env.keyEncryptionSecret,
    useDatabase = false
  } = {}) {
    this.keysFilePath = keysFilePath;
    this.masterKeyPath = masterKeyPath;
    this.encryptionSecret = encryptionSecret;
    this.useDatabase = Boolean(useDatabase && env.databaseUrl);
    this.cachedEncryptionKey = null;
    this.cache = null;
    this.writeQueue = Promise.resolve();
    this.envStatus = null;
  }

  async _getEncryptionKey() {
    if (this.cachedEncryptionKey) return this.cachedEncryptionKey;

    if (this.encryptionSecret && this.encryptionSecret.length >= 16) {
      this.cachedEncryptionKey = crypto
        .createHash('sha256')
        .update(this.encryptionSecret)
        .digest();
      return this.cachedEncryptionKey;
    }

    if (this.useDatabase) {
      console.warn(
        '[KeyManager] KEY_ENCRYPTION_SECRET is not set (or <16 chars). Using local fallback .master.key — set KEY_ENCRYPTION_SECRET in production so stored keys remain decryptable across container restarts.'
      );
    }

    try {
      const hex = (await fs.readFile(this.masterKeyPath, 'utf-8')).trim();
      if (/^[a-f0-9]{64}$/i.test(hex)) {
        this.cachedEncryptionKey = Buffer.from(hex, 'hex');
        return this.cachedEncryptionKey;
      }
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }

    const generated = crypto.randomBytes(32);
    await fs.mkdir(path.dirname(this.masterKeyPath), { recursive: true });
    await fs.writeFile(this.masterKeyPath, generated.toString('hex'), {
      encoding: 'utf-8',
      mode: 0o600
    });
    this.cachedEncryptionKey = generated;
    return this.cachedEncryptionKey;
  }

  async _encrypt(plaintext) {
    const key = await this._getEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return {
      algorithm: 'aes-256-gcm',
      iv: iv.toString('base64'),
      tag: authTag.toString('base64'),
      ciphertext: encrypted.toString('base64')
    };
  }

  async _decrypt(payload) {
    const key = await this._getEncryptionKey();
    const iv = Buffer.from(payload.iv, 'base64');
    const tag = Buffer.from(payload.tag, 'base64');
    const ciphertext = Buffer.from(payload.ciphertext, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  }

  async _ensureLoaded() {
    if (this.cache) return this.cache;
    try {
      const raw = await fs.readFile(this.keysFilePath, 'utf-8');
      const parsed = JSON.parse(raw);
      this.cache = parsed && typeof parsed === 'object' ? parsed : { accounts: {} };
      if (!this.cache.accounts) this.cache.accounts = {};
    } catch (err) {
      if (err.code === 'ENOENT') {
        this.cache = { accounts: {} };
      } else {
        throw err;
      }
    }
    return this.cache;
  }

  async _flush() {
    await fs.mkdir(path.dirname(this.keysFilePath), { recursive: true });
    const tmp = `${this.keysFilePath}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(this.cache, null, 2), {
      encoding: 'utf-8',
      mode: 0o600
    });
    await fs.rename(tmp, this.keysFilePath);
  }

  _enqueue(fn) {
    const run = this.writeQueue.then(fn, fn);
    this.writeQueue = run.catch(() => {});
    return run;
  }

  async _getDbUserRow(userId) {
    await initDatabase();
    return withUserTransaction(userId, async (client) => {
      const res = await client.query(
        'SELECT * FROM public.user_ai_configs WHERE user_id = $1',
        [userId]
      );
      return res.rows[0] || null;
    });
  }

  async saveUserKey(userId, apiKey, verificationResult = {}) {
    const ownerId = assertValidUserKeyOwner(userId);
    const trimmed = String(apiKey || '').trim();
    if (!isValidKeyShape(trimmed)) {
      const err = new Error('Please enter a valid Google Gemini API key.');
      err.statusCode = 400;
      err.code = 'INVALID_KEY_FORMAT';
      throw err;
    }

    const encryptedPayload = await this._encrypt(trimmed);
    const maskedKey = maskApiKey(trimmed);
    const status = verificationResult.status || AI_CONNECTION_STATUS.CONNECTED;
    const checkedAt = verificationResult.checkedAt || new Date().toISOString();
    const lastError = verificationResult.error || null;

    if (this.useDatabase) {
      await withUserTransaction(ownerId, async (client) => {
        await client.query(
          `INSERT INTO public.user_ai_configs (
            user_id, encrypted_api_key, masked_key, connection_status,
            last_checked_at, last_error, default_model, agent_models
          ) VALUES ($1, $2::jsonb, $3, $4, $5::timestamptz, $6, $7, $8::jsonb)
          ON CONFLICT (user_id) DO UPDATE SET
            encrypted_api_key = EXCLUDED.encrypted_api_key,
            masked_key = EXCLUDED.masked_key,
            connection_status = EXCLUDED.connection_status,
            last_checked_at = EXCLUDED.last_checked_at,
            last_error = EXCLUDED.last_error`,
          [
            ownerId,
            JSON.stringify(encryptedPayload),
            maskedKey,
            status,
            checkedAt,
            lastError,
            env.geminiModel,
            JSON.stringify(env.defaultAgentModels)
          ]
        );
      });
      return this.getPublicStatus(ownerId);
    }

    return this._enqueue(async () => {
      const store = await this._ensureLoaded();
      store.accounts[ownerId] = {
        userId: ownerId,
        encrypted: encryptedPayload,
        maskedKey,
        status,
        lastCheckedAt: checkedAt,
        lastError,
        updatedAt: new Date().toISOString()
      };
      await this._flush();
      return this.getPublicStatus(ownerId);
    });
  }

  async updateConnectionStatus(userId, { status, error = null }) {
    const ownerId = assertValidUserKeyOwner(userId);
    if (this.useDatabase) {
      await withUserTransaction(ownerId, async (client) => {
        await client.query(
          `UPDATE public.user_ai_configs
           SET connection_status = $2,
               last_error = $3,
               last_checked_at = NOW()
           WHERE user_id = $1 AND encrypted_api_key IS NOT NULL`,
          [ownerId, status, error]
        );
      });
      return this.getPublicStatus(ownerId);
    }

    return this._enqueue(async () => {
      const store = await this._ensureLoaded();
      const record = store.accounts[ownerId];
      if (record) {
        record.status = status;
        record.lastError = error;
        record.lastCheckedAt = new Date().toISOString();
        await this._flush();
      }
      return this.getPublicStatus(ownerId);
    });
  }

  async removeUserKey(userId) {
    const ownerId = assertValidUserKeyOwner(userId);
    if (this.useDatabase) {
      await withUserTransaction(ownerId, async (client) => {
        await client.query(
          `UPDATE public.user_ai_configs
           SET encrypted_api_key = NULL,
               masked_key = NULL,
               connection_status = 'not_configured',
               last_error = NULL,
               last_checked_at = NULL
           WHERE user_id = $1`,
          [ownerId]
        );
      });
      return this.getPublicStatus(ownerId);
    }

    return this._enqueue(async () => {
      const store = await this._ensureLoaded();
      delete store.accounts[ownerId];
      await this._flush();
      return this.getPublicStatus(ownerId);
    });
  }

  async getActiveApiKey(userId) {
    const ownerId = assertValidUserKeyOwner(userId);
    if (this.useDatabase) {
      const row = await this._getDbUserRow(ownerId);
      if (row?.encrypted_api_key) {
        try {
          const plain = await this._decrypt(row.encrypted_api_key);
          if (isValidKeyShape(plain)) {
            return { apiKey: plain, source: 'user' };
          }
        } catch {
          return { apiKey: null, source: 'none', decryptionError: true };
        }
      }
    } else {
      const store = await this._ensureLoaded();
      const record = store.accounts[ownerId];
      if (record?.encrypted) {
        try {
          const plain = await this._decrypt(record.encrypted);
          if (isValidKeyShape(plain)) {
            return { apiKey: plain, source: 'user' };
          }
        } catch {
          return { apiKey: null, source: 'none', decryptionError: true };
        }
      }
    }

    // Strict BYOK: never fall back to any global/environment Gemini key or another user's key.
    return { apiKey: null, source: 'none' };
  }

  async saveModelPreferences(userId, { defaultModel, agentModels } = {}) {
    const ownerId = assertValidUserKeyOwner(userId);
    const pickValid = (candidate, fallback) =>
      candidate && VALID_GEMINI_MODEL_IDS.includes(candidate) ? candidate : fallback;

    if (this.useDatabase) {
      await withUserTransaction(ownerId, async (client) => {
        const existingRes = await client.query(
          'SELECT default_model, agent_models FROM public.user_ai_configs WHERE user_id = $1',
          [ownerId]
        );
        const existing = existingRes.rows[0];
        const nextDefault = pickValid(
          defaultModel,
          existing?.default_model || env.geminiModel
        );
        const prevAgents = existing?.agent_models || env.defaultAgentModels;
        const nextAgents = {
          mastermind: pickValid(agentModels?.mastermind, prevAgents.mastermind),
          workhorse: pickValid(agentModels?.workhorse, prevAgents.workhorse),
          devilsAdvocate: pickValid(agentModels?.devilsAdvocate, prevAgents.devilsAdvocate)
        };

        await client.query(
          `INSERT INTO public.user_ai_configs (
            user_id, default_model, agent_models
          ) VALUES ($1, $2, $3::jsonb)
          ON CONFLICT (user_id) DO UPDATE SET
            default_model = EXCLUDED.default_model,
            agent_models = EXCLUDED.agent_models`,
          [ownerId, nextDefault, JSON.stringify(nextAgents)]
        );
      });
      return this.getPublicStatus(ownerId);
    }

    return this._enqueue(async () => {
      const store = await this._ensureLoaded();
      if (!store.modelPrefs) store.modelPrefs = {};
      const existing = store.modelPrefs[ownerId] || {};

      const nextDefault = pickValid(defaultModel, existing.defaultModel || env.geminiModel);
      const prevAgents = existing.agentModels || env.defaultAgentModels;

      store.modelPrefs[ownerId] = {
        defaultModel: nextDefault,
        agentModels: {
          mastermind: pickValid(agentModels?.mastermind, prevAgents.mastermind),
          workhorse: pickValid(agentModels?.workhorse, prevAgents.workhorse),
          devilsAdvocate: pickValid(agentModels?.devilsAdvocate, prevAgents.devilsAdvocate)
        }
      };

      await this._flush();
      return this.getPublicStatus(ownerId);
    });
  }

  async getModelPreferences(userId) {
    const ownerId = userId && typeof userId === 'string' ? userId.trim() : null;
    if (ownerId && this.useDatabase) {
      const row = await this._getDbUserRow(ownerId);
      return {
        defaultModel: row?.default_model || env.geminiModel,
        agentModels: {
          mastermind: row?.agent_models?.mastermind || env.defaultAgentModels.mastermind,
          workhorse: row?.agent_models?.workhorse || env.defaultAgentModels.workhorse,
          devilsAdvocate:
            row?.agent_models?.devilsAdvocate || env.defaultAgentModels.devilsAdvocate
        }
      };
    }

    const store = await this._ensureLoaded();
    const prefs = ownerId ? store.modelPrefs?.[ownerId] : null;
    return {
      defaultModel: prefs?.defaultModel || env.geminiModel,
      agentModels: {
        mastermind: prefs?.agentModels?.mastermind || env.defaultAgentModels.mastermind,
        workhorse: prefs?.agentModels?.workhorse || env.defaultAgentModels.workhorse,
        devilsAdvocate:
          prefs?.agentModels?.devilsAdvocate || env.defaultAgentModels.devilsAdvocate
      }
    };
  }

  async getPublicStatus(userId = null) {
    const ownerId = userId && typeof userId === 'string' ? userId.trim() : null;
    const modelPrefs = await this.getModelPreferences(ownerId);

    if (ownerId) {
      let record = null;
      if (this.useDatabase) {
        const row = await this._getDbUserRow(ownerId);
        if (row?.encrypted_api_key) {
          record = {
            encrypted: row.encrypted_api_key,
            maskedKey: row.masked_key,
            status: row.connection_status,
            lastCheckedAt:
              row.last_checked_at instanceof Date
                ? row.last_checked_at.toISOString()
                : row.last_checked_at,
            lastError: row.last_error
          };
        }
      } else {
        const store = await this._ensureLoaded();
        record = store.accounts[ownerId] || null;
      }

      if (record?.encrypted) {
        const { apiKey } = await this.getActiveApiKey(ownerId);
        if (!apiKey) {
          return {
            configured: false,
            status: AI_CONNECTION_STATUS.CONNECTION_FAILED,
            maskedKey: record.maskedKey || null,
            source: 'user',
            model: modelPrefs.defaultModel,
            agentModels: modelPrefs.agentModels,
            availableModels: AVAILABLE_GEMINI_MODELS,
            lastCheckedAt: record.lastCheckedAt || null,
            lastError: 'Stored key could not be decrypted. Please re-enter your API key.'
          };
        }
        return {
          configured: true,
          status: record.status || AI_CONNECTION_STATUS.CONNECTED,
          maskedKey: record.maskedKey,
          source: 'user',
          model: modelPrefs.defaultModel,
          agentModels: modelPrefs.agentModels,
          availableModels: AVAILABLE_GEMINI_MODELS,
          lastCheckedAt: record.lastCheckedAt || null,
          lastError: record.lastError || null
        };
      }
    }

    return {
      configured: false,
      status: AI_CONNECTION_STATUS.NOT_CONFIGURED,
      maskedKey: null,
      source: 'none',
      model: modelPrefs.defaultModel,
      agentModels: modelPrefs.agentModels,
      availableModels: AVAILABLE_GEMINI_MODELS,
      lastCheckedAt: null,
      lastError: null
    };
  }
}

export const keyManager = new KeyManager({
  useDatabase: Boolean(env.databaseUrl)
});
