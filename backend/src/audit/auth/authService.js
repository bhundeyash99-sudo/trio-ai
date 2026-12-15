import crypto from 'node:crypto';
import fsSync from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_AUTH_SECRET_PATH = path.resolve(__dirname, '../../../data/.auth.key');
const TOKEN_TTL_SECONDS = 7 * 24 * 3600;

export const USER_ROLES = {
  ADMIN: 'admin',
  AUDITOR: 'auditor',
  VIEWER: 'viewer'
};

export class AuthService {
  constructor({ signingSecret = '', authSecretPath = DEFAULT_AUTH_SECRET_PATH } = {}) {
    this.configuredSecret = signingSecret || env.keyEncryptionSecret || process.env.AUTH_TOKEN_SECRET || '';
    this.authSecretPath = authSecretPath;
    this.cachedSecret = null;
  }

  _getSigningSecret() {
    if (this.cachedSecret) return this.cachedSecret;
    if (this.configuredSecret && this.configuredSecret.length >= 16) {
      this.cachedSecret = crypto.createHash('sha256').update(this.configuredSecret).digest();
      return this.cachedSecret;
    }
    try {
      const hex = fsSync.readFileSync(this.authSecretPath, 'utf-8').trim();
      if (/^[a-f0-9]{64}$/i.test(hex)) {
        this.cachedSecret = Buffer.from(hex, 'hex');
        return this.cachedSecret;
      }
    } catch {
      // Fall through to generate a local persisted secret
    }
    const generated = crypto.randomBytes(32);
    try {
      fsSync.mkdirSync(path.dirname(this.authSecretPath), { recursive: true });
      fsSync.writeFileSync(this.authSecretPath, generated.toString('hex'), {
        encoding: 'utf-8',
        mode: 0o600
      });
    } catch {
      // In-memory fallback if read-only filesystem
    }
    this.cachedSecret = generated;
    return this.cachedSecret;
  }

  async hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = await new Promise((resolve, reject) => {
      crypto.scrypt(String(password), salt, 64, (err, key) => {
        if (err) reject(err);
        else resolve(key.toString('hex'));
      });
    });
    return `scrypt$${salt}$${derived}`;
  }

  async verifyPassword(password, storedHash) {
    const parts = String(storedHash || '').split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, hex] = parts;
    const expected = Buffer.from(hex, 'hex');
    const derived = await new Promise((resolve, reject) => {
      crypto.scrypt(String(password), salt, 64, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    if (expected.length !== derived.length) return false;
    return crypto.timingSafeEqual(expected, derived);
  }

  issueToken(user, ttlSeconds = TOKEN_TTL_SECONDS) {
    const nowSec = Math.floor(Date.now() / 1000);
    const payload = {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      iat: nowSec,
      exp: nowSec + ttlSeconds
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this._getSigningSecret())
      .update(encoded)
      .digest('base64url');
    return `trio.${encoded}.${sig}`;
  }

  verifyToken(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== 'trio') return null;
    const [, encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', this._getSigningSecret())
      .update(encoded)
      .digest('base64url');

    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    try {
      const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8'));
      const nowSec = Math.floor(Date.now() / 1000);
      if (!payload.sub || !payload.exp || payload.exp < nowSec) {
        return null;
      }
      return {
        id: payload.sub,
        email: payload.email,
        name: payload.name,
        role: payload.role
      };
    } catch {
      return null;
    }
  }
}

export const authService = new AuthService();
