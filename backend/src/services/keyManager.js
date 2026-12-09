import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AVAILABLE_GEMINI_MODELS,
  VALID_GEMINI_MODEL_IDS,
  env,
  isGeminiEnvConfigured,
  isValidKeyShape
} from '../config/env.js';
import { getPool, initDatabase } from '../storage/postgres.js';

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

    // Local development fallback: generate and persist an isolated random 256-bit key
    // outside source control rather than hardcoding a secret in code.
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
    if (this.useDatabase) {
      await initDatabase();
      const pool = getPool();
      const res = await pool.query(
        'SELECT data FROM trio_ai_config WHERE config_key = $1',
        ['key_store']
      );
      const parsed = res.rows[0]?.data;
      this.cache = parsed && typeof parsed === 'object' ? parsed : { accounts: {} };
      if (!this.cache.accounts) this.cache.accounts = {};
      return this.cache;
    }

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
    if (this.useDatabase) {
      await initDatabase();
      const pool = getPool();
      await pool.query(
        `INSERT INTO trio_ai_config (config_key, data, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (config_key) DO UPDATE
         SET data = EXCLUDED.data,
             updated_at = NOW()`,
        ['key_store', JSON.stringify(this.cache)]
      );
      return;
    }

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

  async saveUserKey(userId = 'default', apiKey, verificationResult = {}) {
    const trimmed = String(apiKey || '').trim();
    if (!isValidKeyShape(trimmed)) {
      const err = new Error('Please enter a valid Google Gemini API key.');
      err.statusCode = 400;
      err.code = 'INVALID_KEY_FORMAT';
      throw err;
    }

    const encryptedPayload = await this._encrypt(trimmed);
    const maskedKey = maskApiKey(trimmed);

    return this._enqueue(async () => {
      const store = await this._ensureLoaded();
      store.accounts[userId] = {
        userId,
        encrypted: encryptedPayload,
        maskedKey,
        status: verificationResult.status || AI_CONNECTION_STATUS.CONNECTED,
        lastCheckedAt: verificationResult.checkedAt || new Date().toISOString(),
        lastError: verificationResult.error || null,
        updatedAt: new Date().toISOString()
      };
      await this._flush();
      return this.getPublicStatus(userId);
    });
  }

  async updateConnectionStatus(userId = 'default', { status, error = null }) {
    return this._enqueue(async () => {
      const store = await this._ensureLoaded();
      const record = store.accounts[userId];
      if (record) {
        record.status = status;
        record.lastError = error;
        record.lastCheckedAt = new Date().toISOString();
        await this._flush();
      } else {
        // Track status for env-configured key in memory on store metadata
        store.envStatus = {
          status,
          lastError: error,
          lastCheckedAt: new Date().toISOString()
        };
      }
      return this.getPublicStatus(userId);
    });
  }

  async removeUserKey(userId = 'default') {
    return this._enqueue(async () => {
      const store = await this._ensureLoaded();
      delete store.accounts[userId];
      await this._flush();
      return this.getPublicStatus(userId);
    });
  }

  async getActiveApiKey(userId = 'default') {
    const store = await this._ensureLoaded();
    const record = store.accounts[userId];
    if (record?.encrypted) {
      try {
        const plain = await this._decrypt(record.encrypted);
        if (isValidKeyShape(plain)) {
          return { apiKey: plain, source: 'user' };
        }
      } catch {
        // If decryption key changed, treat stored key as unusable without crashing
        return { apiKey: null, source: 'none', decryptionError: true };
      }
    }

    if (isGeminiEnvConfigured()) {
      return { apiKey: env.geminiApiKey, source: 'environment' };
    }

    return { apiKey: null, source: 'none' };
  }

  async saveModelPreferences(userId = 'default', { defaultModel, agentModels } = {}) {
    return this._enqueue(async () => {
      const store = await this._ensureLoaded();
      if (!store.modelPrefs) store.modelPrefs = {};
      const existing = store.modelPrefs[userId] || {};

      const pickValid = (candidate, fallback) =>
        candidate && VALID_GEMINI_MODEL_IDS.includes(candidate) ? candidate : fallback;

      const nextDefault = pickValid(defaultModel, existing.defaultModel || env.geminiModel);
      const prevAgents = existing.agentModels || env.defaultAgentModels;

      store.modelPrefs[userId] = {
        defaultModel: nextDefault,
        agentModels: {
          mastermind: pickValid(agentModels?.mastermind, prevAgents.mastermind),
          workhorse: pickValid(agentModels?.workhorse, prevAgents.workhorse),
          devilsAdvocate: pickValid(agentModels?.devilsAdvocate, prevAgents.devilsAdvocate)
        }
      };

      await this._flush();
      return this.getPublicStatus(userId);
    });
  }

  async getModelPreferences(userId = 'default') {
    const store = await this._ensureLoaded();
    const prefs = store.modelPrefs?.[userId];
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

  async getPublicStatus(userId = 'default') {
    const store = await this._ensureLoaded();
    const record = store.accounts[userId];
    const modelPrefs = await this.getModelPreferences(userId);

    if (record?.encrypted) {
      const { apiKey } = await this.getActiveApiKey(userId);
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

    if (isGeminiEnvConfigured()) {
      const envMeta = store.envStatus || {};
      return {
        configured: true,
        status: envMeta.status || AI_CONNECTION_STATUS.CONNECTED,
        maskedKey: maskApiKey(env.geminiApiKey),
        source: 'environment',
        model: modelPrefs.defaultModel,
        agentModels: modelPrefs.agentModels,
        availableModels: AVAILABLE_GEMINI_MODELS,
        lastCheckedAt: envMeta.lastCheckedAt || null,
        lastError: envMeta.lastError || null
      };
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
