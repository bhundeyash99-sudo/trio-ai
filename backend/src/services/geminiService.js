import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { env, isValidKeyShape, VALID_GEMINI_MODEL_IDS } from '../config/env.js';
import { AI_CONNECTION_STATUS, keyManager } from './keyManager.js';

export class GeminiError extends Error {
  constructor(message, code = 'GEMINI_ERROR', statusCode = 502, details = null) {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

const clientCache = new Map();
const MAX_CACHED_CLIENTS = 100;
const overloadedModelUntil = new Map();
const OVERLOAD_COOLDOWN_MS = 120 * 1000;

function isModelCoolingDown(keyHash, modelId) {
  const cacheKey = `${keyHash}:${modelId}`;
  const until = overloadedModelUntil.get(cacheKey);
  if (!until) return false;
  if (Date.now() > until) {
    overloadedModelUntil.delete(cacheKey);
    return false;
  }
  return true;
}

function markModelOverloaded(keyHash, modelId) {
  overloadedModelUntil.set(`${keyHash}:${modelId}`, Date.now() + OVERLOAD_COOLDOWN_MS);
}

function hashKey(key) {
  return crypto.createHash('sha256').update(key).digest('hex');
}

function sanitizeErrorText(rawMessage = '', apiKey = '') {
  let msg = String(rawMessage || 'Connection failed');
  if (apiKey && apiKey.length > 6) {
    msg = msg.split(apiKey).join('[REDACTED]');
  }
  return msg;
}

export function classifyGeminiError(err, apiKey = '', modelName = env.geminiModel) {
  const raw = sanitizeErrorText(err?.message || '', apiKey);
  const lower = raw.toLowerCase();
  const httpStatus = err?.status || err?.statusCode || 0;

  if (err?.name === 'AbortError' || lower.includes('aborted') || lower.includes('timeout')) {
    return {
      status: AI_CONNECTION_STATUS.CONNECTION_FAILED,
      code: 'GEMINI_TIMEOUT',
      httpStatus: 504,
      message: 'Connection to Gemini timed out. Please check your network and try again.'
    };
  }

  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('permission denied')
  ) {
    return {
      status: AI_CONNECTION_STATUS.INVALID_KEY,
      code: 'INVALID_API_KEY',
      httpStatus: 400,
      message: 'The provided Gemini API key is invalid or lacks permission.'
    };
  }

  if (
    httpStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return {
      status: AI_CONNECTION_STATUS.CONNECTION_FAILED,
      code: 'GEMINI_QUOTA_EXCEEDED',
      httpStatus: 429,
      message: 'Gemini API quota or rate limit exceeded for this key.'
    };
  }

  if (httpStatus === 404 || lower.includes('not_found') || lower.includes('is not found')) {
    return {
      status: AI_CONNECTION_STATUS.CONNECTION_FAILED,
      code: 'GEMINI_MODEL_UNAVAILABLE',
      httpStatus: 502,
      message: `Configured Gemini model (${modelName}) is currently unavailable for this key.`
    };
  }

  if (
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('fetch failed') ||
    lower.includes('network')
  ) {
    return {
      status: AI_CONNECTION_STATUS.CONNECTION_FAILED,
      code: 'GEMINI_NETWORK_ERROR',
      httpStatus: 502,
      message: 'Network error while reaching Google Gemini API.'
    };
  }

  if (
    httpStatus === 503 ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      status: AI_CONNECTION_STATUS.CONNECTION_FAILED,
      code: 'GEMINI_MODEL_OVERLOADED',
      httpStatus: 503,
      message: `Gemini model (${modelName}) is temporarily overloaded due to high demand (503).`
    };
  }

  return {
    status: AI_CONNECTION_STATUS.CONNECTION_FAILED,
    code: 'GEMINI_UPSTREAM_ERROR',
    httpStatus: 502,
    message: `Could not reach Gemini model (${modelName}). ${raw}`.trim()
  };
}

async function getClientForUser(userId, manager = keyManager, clientFactory = null) {
  if (!userId || typeof userId !== 'string' || !userId.trim() || userId === 'default') {
    throw new GeminiError(
      'Authenticated user context is required before invoking AI agents.',
      'MISSING_USER_CONTEXT',
      401
    );
  }
  const { apiKey } = await manager.getActiveApiKey(userId);
  if (!apiKey) {
    throw new GeminiError(
      'Please add your personal Gemini API key in AI Settings to use TRIO AI.',
      'GEMINI_API_KEY_NOT_CONFIGURED',
      503
    );
  }
  if (clientFactory) {
    return { client: clientFactory(apiKey), apiKey, keyHash: hashKey(apiKey) };
  }
  const keyHash = hashKey(apiKey);
  const cacheKey = `${userId}:${keyHash}`;
  let client = clientCache.get(cacheKey);
  if (!client) {
    if (clientCache.size >= MAX_CACHED_CLIENTS) {
      const oldestKey = clientCache.keys().next().value;
      if (oldestKey) clientCache.delete(oldestKey);
    }
    client = new GoogleGenAI({ apiKey });
    clientCache.set(cacheKey, client);
  }
  return { client, apiKey, keyHash };
}

/**
 * Validates an API key directly against Google Gemini without exposing sensitive error details.
 */
export async function testGeminiApiKey({
  apiKey,
  model = env.geminiModel,
  clientFactory = (key) => new GoogleGenAI({ apiKey: key })
}) {
  const checkedAt = new Date().toISOString();
  const trimmed = String(apiKey || '').trim();

  if (!isValidKeyShape(trimmed)) {
    return {
      ok: false,
      status: AI_CONNECTION_STATUS.INVALID_KEY,
      code: 'INVALID_API_KEY',
      message: 'API key format is invalid.',
      model,
      checkedAt
    };
  }

  const candidateModels = [...new Set([model, 'gemini-4-hydrogen', ...VALID_GEMINI_MODEL_IDS].filter(Boolean))];
  let lastClassified = null;

  for (let i = 0; i < candidateModels.length; i++) {
    const activeModel = candidateModels[i];
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    try {
      const client = clientFactory(trimmed);
      await client.models.generateContent({
        model: activeModel,
        contents: 'Reply with OK.',
        config: {
          temperature: 0,
          abortSignal: controller.signal
        }
      });

      const usedFallback = activeModel !== model;
      return {
        ok: true,
        status: AI_CONNECTION_STATUS.CONNECTED,
        code: 'CONNECTED',
        message: usedFallback
          ? `Connected to Google Gemini (${activeModel}). (${model} was unavailable or overloaded.)`
          : `Connected to Google Gemini (${activeModel}).`,
        model: activeModel,
        ...(usedFallback ? { fallbackFrom: model } : {}),
        checkedAt
      };
    } catch (err) {
      const classified = classifyGeminiError(err, trimmed, activeModel);
      lastClassified = classified;

      // Only fall back to another supported model on model-level availability/overload errors
      const isModelLevelError =
        classified.code === 'GEMINI_MODEL_UNAVAILABLE' ||
        classified.code === 'GEMINI_MODEL_OVERLOADED';

      if (!isModelLevelError) {
        return {
          ok: false,
          status: classified.status,
          code: classified.code,
          message: classified.message,
          model: activeModel,
          checkedAt
        };
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return {
    ok: false,
    status: lastClassified?.status || AI_CONNECTION_STATUS.CONNECTION_FAILED,
    code: lastClassified?.code || 'GEMINI_UPSTREAM_ERROR',
    message: lastClassified?.message || `Could not reach Gemini model (${model}).`,
    model,
    checkedAt
  };
}

function extractJsonText(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    throw new GeminiError('Gemini returned an empty response.', 'EMPTY_AI_RESPONSE', 502);
  }
  const trimmed = rawText.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Invokes Google Gemini with a dedicated system instruction, structured JSON schema,
 * request timeout, exponential backoff, model fallback on transient 503/timeout,
 * and strict Zod output validation.
 */
export async function generateStructuredAgentResponse({
  agentName,
  systemInstruction,
  userPrompt,
  responseSchema,
  zodSchema,
  temperature = 0.3,
  model = env.geminiModel,
  fallbackModels = [],
  userId,
  manager = keyManager,
  clientFactory = null,
  timeoutMsOverride = null
}) {
  const { client, apiKey, keyHash } = await getClientForUser(userId, manager, clientFactory);
  const rawCandidates = [...new Set([model, ...fallbackModels].filter(Boolean))];
  const nonCooling = rawCandidates.filter((id) => !isModelCoolingDown(keyHash, id));
  const candidateModels = nonCooling.length > 0 ? nonCooling : rawCandidates;
  const schemaMaxAttempts = 2;
  let lastError = null;

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const activeModel = candidateModels[mIdx];

    for (let attempt = 1; attempt <= schemaMaxAttempts; attempt++) {
      const controller = new AbortController();
      const timeoutMs =
        timeoutMsOverride ||
        (mIdx === 0 ? Math.min(env.geminiTimeoutMs, 35000) : Math.max(env.geminiTimeoutMs, 45000));
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const promptWithRetryNote =
          attempt === 1
            ? userPrompt
            : `${userPrompt}\n\nIMPORTANT: Your previous JSON response failed schema validation (${lastError?.message}). Return strictly valid JSON matching every required field.`;

        const response = await client.models.generateContent({
          model: activeModel,
          contents: promptWithRetryNote,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema,
            temperature,
            abortSignal: controller.signal
          }
        });

        const rawText = response?.text;
        const jsonText = extractJsonText(rawText);

        let parsed;
        try {
          parsed = JSON.parse(jsonText);
        } catch (parseErr) {
          throw new GeminiError(
            `${agentName} returned malformed JSON: ${parseErr.message}`,
            'INVALID_AI_JSON',
            502
          );
        }

        const validated = zodSchema.safeParse(parsed);
        if (!validated.success) {
          const issueSummary = validated.error.issues
            .slice(0, 5)
            .map((i) => `${i.path.join('.')}: ${i.message}`)
            .join('; ');
          throw new GeminiError(
            `${agentName} output failed schema validation: ${issueSummary}`,
            'INVALID_AI_SCHEMA',
            502,
            validated.error.issues
          );
        }

        await manager.updateConnectionStatus(userId, {
          status: AI_CONNECTION_STATUS.CONNECTED,
          error: null
        });

        return {
          data: validated.data,
          modelUsed: activeModel,
          fallbackFrom: activeModel !== model ? model : null,
          attempt
        };
      } catch (err) {
        if (err instanceof GeminiError) {
          lastError = err;
          if (err.code === 'GEMINI_API_KEY_NOT_CONFIGURED' || err.code === 'MISSING_GEMINI_API_KEY') {
            throw err;
          }
          // Schema/JSON error -> retry same model once
          if (attempt < schemaMaxAttempts) {
            await delay(600 * attempt);
            continue;
          }
        } else {
          const classified = classifyGeminiError(err, apiKey, activeModel);
          lastError = new GeminiError(
            `${agentName}: ${classified.message}`,
            classified.code,
            classified.httpStatus
          );

          if (classified.status === AI_CONNECTION_STATUS.INVALID_KEY) {
            await manager.updateConnectionStatus(userId, {
              status: classified.status,
              error: classified.message
            });
            throw lastError;
          }

          if (classified.code === 'GEMINI_QUOTA_EXCEEDED') {
            await manager.updateConnectionStatus(userId, {
              status: classified.status,
              error: classified.message
            });
            throw lastError;
          }

          // Transient 503 overload / timeout / model unavailable -> cool down and fall back to next model
          if (
            classified.code === 'GEMINI_MODEL_OVERLOADED' ||
            classified.code === 'GEMINI_TIMEOUT' ||
            classified.code === 'GEMINI_MODEL_UNAVAILABLE'
          ) {
            markModelOverloaded(keyHash, activeModel);
          }

          if (mIdx < candidateModels.length - 1) {
            await delay(800 * (mIdx + 1));
            break;
          }

          await manager.updateConnectionStatus(userId, {
            status: classified.status,
            error: classified.message
          });
        }
      } finally {
        clearTimeout(timeoutId);
      }
    }
  }

  throw lastError;
}
