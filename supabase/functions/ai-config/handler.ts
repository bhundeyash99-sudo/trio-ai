import { z } from 'zod';
import { requireFirebaseAuth } from '../_shared/auth.ts';
import type { TokenVerifier } from '../_shared/auth.ts';
import { errorResponse, handleCorsPreflight, jsonResponse, parseJsonBody } from '../_shared/cors.ts';
import { encryptApiKey } from '../_shared/crypto.ts';
import { getUserActiveApiKeyAndPrefs, getUserAiConfigPublic } from '../_shared/eventStore.ts';
import { testGeminiApiKey } from '../_shared/gemini.ts';
import type { GeminiCaller } from '../_shared/gemini.ts';
import {
  DEFAULT_AGENT_MODELS,
  DEFAULT_GEMINI_MODEL,
  VALID_GEMINI_MODEL_IDS,
  maskApiKey
} from '../_shared/models.ts';
import { checkRateLimit } from '../_shared/supabaseAdmin.ts';

const modelIdSchema = z.enum(VALID_GEMINI_MODEL_IDS);

const testKeySchema = z.object({
  apiKey: z.string().trim().min(1).max(300).optional(),
  model: modelIdSchema.optional()
});

const saveKeySchema = z.object({
  apiKey: z.string().trim().min(10, 'API key is too short').max(300),
  model: modelIdSchema.optional()
});

const updateModelsSchema = z.object({
  defaultModel: modelIdSchema.optional(),
  agentModels: z
    .object({
      mastermind: modelIdSchema.optional(),
      workhorse: modelIdSchema.optional(),
      devilsAdvocate: modelIdSchema.optional()
    })
    .optional()
});

function extractSubRoute(pathname: string): string {
  const cleaned = pathname.replace(/\/+$/, '');
  const idx = cleaned.indexOf('/ai-config');
  const tail = idx >= 0 ? cleaned.slice(idx + '/ai-config'.length) : cleaned;
  return tail || '/';
}

export async function handleAiConfigRequest(
  req: Request,
  deps: {
    supabase: any;
    encryptionSecret: string;
    firebaseProjectId?: string;
    verifyIdToken?: TokenVerifier;
    callGemini?: GeminiCaller;
    enableRateLimit?: boolean;
  }
): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    let body: Record<string, unknown> | null = null;
    if (req.method !== 'GET' && req.method !== 'DELETE' && req.method !== 'HEAD') {
      body = await parseJsonBody(req);
    }

    const authResult = await requireFirebaseAuth(req, body, {
      projectId: deps.firebaseProjectId || 'trio-ai-8688e',
      verifyIdToken: deps.verifyIdToken
    });
    if ('error' in authResult) return authResult.error;
    const { uid } = authResult.user;

    const url = new URL(req.url);
    const subRoute = extractSubRoute(url.pathname);

    // GET /ai-config or /ai-config/status
    if (req.method === 'GET' && (subRoute === '/' || subRoute === '/status')) {
      const status = await getUserAiConfigPublic(deps.supabase, uid, deps.encryptionSecret);
      return jsonResponse(status, 200);
    }

    // PUT /ai-config/models
    if (req.method === 'PUT' && subRoute === '/models') {
      const parsed = updateModelsSchema.parse(body || {});
      const current = await getUserAiConfigPublic(deps.supabase, uid, deps.encryptionSecret);

      const nextDefault = parsed.defaultModel || current.model || DEFAULT_GEMINI_MODEL;
      const nextAgentModels = {
        mastermind:
          parsed.agentModels?.mastermind ||
          current.agentModels?.mastermind ||
          DEFAULT_AGENT_MODELS.mastermind,
        workhorse:
          parsed.agentModels?.workhorse ||
          current.agentModels?.workhorse ||
          DEFAULT_AGENT_MODELS.workhorse,
        devilsAdvocate:
          parsed.agentModels?.devilsAdvocate ||
          current.agentModels?.devilsAdvocate ||
          DEFAULT_AGENT_MODELS.devilsAdvocate
      };

      const { error } = await deps.supabase.from('user_ai_configs').upsert(
        {
          user_id: uid,
          default_model: nextDefault,
          agent_models: nextAgentModels
        },
        { onConflict: 'user_id' }
      );
      if (error) throw new Error(error.message);

      const status = await getUserAiConfigPublic(deps.supabase, uid, deps.encryptionSecret);
      return jsonResponse(status, 200);
    }

    // POST /ai-config/test
    if (req.method === 'POST' && subRoute === '/test') {
      if (deps.enableRateLimit !== false) {
        const rl = await checkRateLimit(deps.supabase, uid, 'ai_test', 25, 900);
        if (!rl.allowed) {
          return errorResponse(
            'AI rate limit reached. Please slow down and try again shortly.',
            429,
            'AI_RATE_LIMIT_EXCEEDED'
          );
        }
      }

      const { apiKey, model } = testKeySchema.parse(body || {});
      const { apiKey: savedKey, modelPrefs } = await getUserActiveApiKeyAndPrefs(
        deps.supabase,
        uid,
        deps.encryptionSecret
      );
      const targetModel = model || modelPrefs.defaultModel;

      const keyToTest = apiKey || savedKey;
      const isTestingSavedKey = !apiKey;

      if (!keyToTest) {
        return jsonResponse(
          {
            ok: false,
            status: 'not_configured',
            code: 'GEMINI_API_KEY_NOT_CONFIGURED',
            message: 'Please add your personal Gemini API key in AI Settings to use TRIO AI.'
          },
          200
        );
      }

      const result = await testGeminiApiKey({
        apiKey: keyToTest,
        model: targetModel,
        callGemini: deps.callGemini
      });

      if (isTestingSavedKey) {
        await deps.supabase
          .from('user_ai_configs')
          .update({
            connection_status: result.status,
            last_error: result.ok ? null : result.message,
            last_checked_at: result.checkedAt
          })
          .eq('user_id', uid);
      }

      const currentStatus = isTestingSavedKey
        ? await getUserAiConfigPublic(deps.supabase, uid, deps.encryptionSecret)
        : null;

      return jsonResponse(
        {
          ok: result.ok,
          status: result.status,
          code: result.code,
          message: result.message,
          model: result.model,
          ...(result.fallbackFrom ? { fallbackFrom: result.fallbackFrom } : {}),
          checkedAt: result.checkedAt,
          maskedKey: maskApiKey(keyToTest),
          ...(currentStatus ? { config: currentStatus } : {})
        },
        200
      );
    }

    // POST /ai-config/key
    if (req.method === 'POST' && subRoute === '/key') {
      if (deps.enableRateLimit !== false) {
        const rl = await checkRateLimit(deps.supabase, uid, 'ai_save_key', 25, 900);
        if (!rl.allowed) {
          return errorResponse(
            'AI configuration rate limit reached. Please wait before trying again.',
            429,
            'AI_RATE_LIMIT_EXCEEDED'
          );
        }
      }

      const { apiKey, model } = saveKeySchema.parse(body || {});
      const { modelPrefs } = await getUserActiveApiKeyAndPrefs(
        deps.supabase,
        uid,
        deps.encryptionSecret
      );
      const targetModel = model || modelPrefs.defaultModel;

      const testResult = await testGeminiApiKey({
        apiKey,
        model: targetModel,
        callGemini: deps.callGemini
      });

      if (!testResult.ok) {
        return jsonResponse(
          {
            ok: false,
            saved: false,
            status: testResult.status,
            code: testResult.code,
            message: testResult.message,
            checkedAt: testResult.checkedAt
          },
          400
        );
      }

      const encryptedPayload = await encryptApiKey(apiKey, deps.encryptionSecret);
      const maskedKey = maskApiKey(apiKey);

      const { error } = await deps.supabase.from('user_ai_configs').upsert(
        {
          user_id: uid,
          encrypted_api_key: encryptedPayload,
          masked_key: maskedKey,
          connection_status: testResult.status,
          last_checked_at: testResult.checkedAt,
          last_error: null,
          default_model: targetModel,
          agent_models: modelPrefs.agentModels
        },
        { onConflict: 'user_id' }
      );
      if (error) throw new Error(error.message);

      const publicStatus = await getUserAiConfigPublic(deps.supabase, uid, deps.encryptionSecret);
      return jsonResponse(
        {
          ok: true,
          saved: true,
          message: testResult.message,
          ...publicStatus
        },
        200
      );
    }

    // DELETE /ai-config/key
    if (req.method === 'DELETE' && subRoute === '/key') {
      const { error } = await deps.supabase
        .from('user_ai_configs')
        .update({
          encrypted_api_key: null,
          masked_key: null,
          connection_status: 'not_configured',
          last_error: null,
          last_checked_at: null
        })
        .eq('user_id', uid);

      if (error) throw new Error(error.message);

      const publicStatus = await getUserAiConfigPublic(deps.supabase, uid, deps.encryptionSecret);
      return jsonResponse({ removed: true, ...publicStatus }, 200);
    }

    return errorResponse(`Endpoint not found: ${req.method} ${url.pathname}`, 404, 'NOT_FOUND');
  } catch (err) {
    if (err instanceof z.ZodError) {
      const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
      const summary = details
        .slice(0, 3)
        .map((d) => (d.path ? `${d.path}: ${d.message}` : d.message))
        .join(' | ');
      return errorResponse(
        summary ? `Validation failed: ${summary}` : 'Validation failed',
        400,
        'VALIDATION_ERROR',
        details
      );
    }
    const e = err as Error & { statusCode?: number; code?: string };
    return errorResponse(e.message || 'Internal server error', e.statusCode || 500, e.code || 'INTERNAL_ERROR');
  }
}
