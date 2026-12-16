import type { z } from 'zod';
import { sha256Hex } from './crypto.ts';
import {
  AI_CONNECTION_STATUS,
  DEFAULT_GEMINI_MODEL,
  VALID_GEMINI_MODEL_IDS,
  isValidKeyShape
} from './models.ts';

export class GeminiError extends Error {
  code: string;
  statusCode: number;
  details: unknown;

  constructor(message: string, code = 'GEMINI_ERROR', statusCode = 502, details: unknown = null) {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export type GeminiCaller = (args: {
  apiKey: string;
  model: string;
  contents: string;
  systemInstruction?: string;
  responseSchema?: unknown;
  responseMimeType?: string;
  temperature?: number;
  signal?: AbortSignal;
}) => Promise<{ text: string }>;

const overloadedModelUntil = new Map<string, number>();
const OVERLOAD_COOLDOWN_MS = 120 * 1000;

function isModelCoolingDown(keyHash: string, modelId: string): boolean {
  const cacheKey = `${keyHash}:${modelId}`;
  const until = overloadedModelUntil.get(cacheKey);
  if (!until) return false;
  if (Date.now() > until) {
    overloadedModelUntil.delete(cacheKey);
    return false;
  }
  return true;
}

function markModelOverloaded(keyHash: string, modelId: string): void {
  overloadedModelUntil.set(`${keyHash}:${modelId}`, Date.now() + OVERLOAD_COOLDOWN_MS);
}

function sanitizeErrorText(rawMessage = '', apiKey = ''): string {
  let msg = String(rawMessage || 'Connection failed');
  if (apiKey && apiKey.length > 6) {
    msg = msg.split(apiKey).join('[REDACTED]');
  }
  return msg;
}

export function classifyGeminiError(
  err: unknown,
  apiKey = '',
  modelName = DEFAULT_GEMINI_MODEL
) {
  const errObj = err as { name?: string; message?: string; status?: number; statusCode?: number };
  const raw = sanitizeErrorText(errObj?.message || '', apiKey);
  const lower = raw.toLowerCase();
  const httpStatus = errObj?.status || errObj?.statusCode || 0;

  if (errObj?.name === 'AbortError' || lower.includes('aborted') || lower.includes('timeout')) {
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

/**
 * Direct REST invocation against Google Gemini Generative Language API using `x-goog-api-key` header.
 * Avoids bundling Node-oriented SDKs into Edge Functions and never leaks API keys into URLs.
 */
export const callGeminiRestApi: GeminiCaller = async ({
  apiKey,
  model,
  contents,
  systemInstruction,
  responseSchema,
  responseMimeType,
  temperature = 0.3,
  signal
}) => {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts: [{ text: contents }] }],
    generationConfig: {
      temperature,
      ...(responseMimeType ? { responseMimeType } : {}),
      ...(responseSchema ? { responseSchema } : {})
    }
  };

  if (systemInstruction) {
    body.systemInstruction = { parts: [{ text: systemInstruction }] };
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify(body),
    signal
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = payload?.error?.message || `Gemini HTTP ${res.status}`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  const text =
    payload?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text || '')
      .join('') || '';
  return { text };
};

export async function testGeminiApiKey({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  callGemini = callGeminiRestApi
}: {
  apiKey: string;
  model?: string;
  callGemini?: GeminiCaller;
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

  const candidateModels = [...new Set([model, 'gemini-4-hydrogen', ...VALID_GEMINI_MODEL_IDS])];
  let lastClassified: ReturnType<typeof classifyGeminiError> | null = null;

  for (const activeModel of candidateModels) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    try {
      await callGemini({
        apiKey: trimmed,
        model: activeModel,
        contents: 'Reply with OK.',
        temperature: 0,
        signal: controller.signal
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

function extractJsonText(rawText: string): string {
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

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateStructuredAgentResponse<T>({
  agentName,
  systemInstruction,
  userPrompt,
  responseSchema,
  zodSchema,
  temperature = 0.3,
  model = DEFAULT_GEMINI_MODEL,
  fallbackModels = [],
  userId,
  apiKey,
  onStatusUpdate,
  callGemini = callGeminiRestApi,
  timeoutMsOverride = null
}: {
  agentName: string;
  systemInstruction: string;
  userPrompt: string;
  responseSchema: unknown;
  zodSchema: z.ZodType<T>;
  temperature?: number;
  model?: string;
  fallbackModels?: string[];
  userId: string;
  apiKey: string | null;
  onStatusUpdate?: (patch: { status: string; error: string | null }) => Promise<void>;
  callGemini?: GeminiCaller;
  timeoutMsOverride?: number | null;
}): Promise<{ data: T; modelUsed: string; fallbackFrom: string | null; attempt: number }> {
  if (!userId || userId === 'default') {
    throw new GeminiError('Authenticated user context required.', 'UNAUTHORIZED', 401);
  }
  if (!apiKey || !isValidKeyShape(apiKey)) {
    throw new GeminiError(
      'Please add your personal Gemini API key in AI Settings to use TRIO AI.',
      'GEMINI_API_KEY_NOT_CONFIGURED',
      503
    );
  }

  const keyHash = await sha256Hex(apiKey);
  const rawCandidates = [...new Set([model, ...fallbackModels].filter(Boolean))];
  const nonCooling = rawCandidates.filter((id) => !isModelCoolingDown(keyHash, id));
  const candidateModels = nonCooling.length > 0 ? nonCooling : rawCandidates;
  const schemaMaxAttempts = 2;
  let lastError: GeminiError | null = null;

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const activeModel = candidateModels[mIdx];

    for (let attempt = 1; attempt <= schemaMaxAttempts; attempt++) {
      const controller = new AbortController();
      const timeoutMs = timeoutMsOverride || (mIdx === 0 ? 35000 : 45000);
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const promptWithRetryNote =
          attempt === 1
            ? userPrompt
            : `${userPrompt}\n\nIMPORTANT: Your previous JSON response failed schema validation (${lastError?.message}). Return strictly valid JSON matching every required field.`;

        const response = await callGemini({
          apiKey,
          model: activeModel,
          contents: promptWithRetryNote,
          systemInstruction,
          responseSchema,
          responseMimeType: 'application/json',
          temperature,
          signal: controller.signal
        });

        const jsonText = extractJsonText(response.text);
        let parsed: unknown;
        try {
          parsed = JSON.parse(jsonText);
        } catch (parseErr) {
          throw new GeminiError(
            `${agentName} returned malformed JSON: ${(parseErr as Error).message}`,
            'INVALID_AI_JSON',
            502
          );
        }

        const validated = zodSchema.safeParse(parsed);
        if (!validated.success) {
          const summary = validated.error.issues
            .slice(0, 5)
            .map((i) => `${i.path.join('.')}: ${i.message}`)
            .join('; ');
          throw new GeminiError(
            `${agentName} output failed schema validation: ${summary}`,
            'INVALID_AI_SCHEMA',
            502,
            validated.error.issues
          );
        }

        if (onStatusUpdate) {
          await onStatusUpdate({ status: AI_CONNECTION_STATUS.CONNECTED, error: null });
        }

        return {
          data: validated.data,
          modelUsed: activeModel,
          fallbackFrom: activeModel !== model ? model : null,
          attempt
        };
      } catch (err) {
        if (err instanceof GeminiError) {
          lastError = err;
          if (err.code === 'GEMINI_API_KEY_NOT_CONFIGURED') throw err;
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

          if (
            classified.status === AI_CONNECTION_STATUS.INVALID_KEY ||
            classified.code === 'GEMINI_QUOTA_EXCEEDED'
          ) {
            if (onStatusUpdate) {
              await onStatusUpdate({ status: classified.status, error: classified.message });
            }
            throw lastError;
          }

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

          if (onStatusUpdate) {
            await onStatusUpdate({ status: classified.status, error: classified.message });
          }
        }
      } finally {
        clearTimeout(timeoutId);
      }
    }
  }

  throw lastError || new GeminiError(`${agentName} execution failed.`, 'ORCHESTRATION_FAILED', 502);
}
