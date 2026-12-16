import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const AVAILABLE_GEMINI_MODELS = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'Default high-capability reasoning for strategy, scheduling, and critical audits'
  },
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    description: 'Fast, balanced reasoning and reliable structured execution'
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'Ultra-fast, lightweight model for rapid passes and checks'
  }
];

export const VALID_GEMINI_MODEL_IDS = AVAILABLE_GEMINI_MODELS.map((m) => m.id);

export const env = {
  port: Number(process.env.PORT) || 5000,
  host: process.env.HOST?.trim() || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL?.trim() || 'http://localhost:5173',
  railwayPublicDomain: process.env.RAILWAY_PUBLIC_DOMAIN?.trim() || '',
  serveFrontend: process.env.SERVE_FRONTEND !== 'false',
  frontendDistPath: path.resolve(__dirname, '../../../frontend/dist'),
  databaseUrl: process.env.DATABASE_URL?.trim() || '',
  pgSslMode: process.env.PGSSLMODE?.trim() || '',
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen',
  defaultAgentModels: {
    mastermind: process.env.MASTERMIND_MODEL?.trim() || 'gemini-4-hydrogen',
    workhorse: process.env.WORKHORSE_MODEL?.trim() || 'gemini-4-hydrogen',
    devilsAdvocate: process.env.DEVILS_ADVOCATE_MODEL?.trim() || 'gemini-4-hydrogen'
  },
  keyEncryptionSecret: process.env.KEY_ENCRYPTION_SECRET?.trim() || '',
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  rateLimitMaxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 150,
  aiGenerateMaxRequests: Number(process.env.AI_GENERATE_MAX_REQUESTS) || 25,
  geminiTimeoutMs: Number(process.env.GEMINI_TIMEOUT_MS) || 45000,
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID?.trim() || 'trio-ai-8688e',
  firebaseClientEmail: process.env.FIREBASE_CLIENT_EMAIL?.trim() || '',
  firebasePrivateKey: process.env.FIREBASE_PRIVATE_KEY?.trim() || '',
  firebaseServiceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() || ''
};

export function isValidKeyShape(key) {
  return Boolean(
    typeof key === 'string' &&
      key.trim().length >= 16 &&
      key.trim() !== 'your_gemini_api_key_here'
  );
}

export function isGeminiEnvConfigured() {
  return isValidKeyShape(env.geminiApiKey);
}
