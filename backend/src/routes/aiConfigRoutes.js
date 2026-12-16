import { Router } from 'express';
import { z } from 'zod';
import { VALID_GEMINI_MODEL_IDS } from '../config/env.js';
import { keyManager as defaultKeyManager, maskApiKey } from '../services/keyManager.js';
import { testGeminiApiKey } from '../services/geminiService.js';
import { aiGenerationLimiter } from '../middleware/rateLimiter.js';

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

export function resolveAccountId(req) {
  const uid = req.user?.uid || req.user?.id;
  if (!uid || uid === 'default') {
    const err = new Error('Authentication required.');
    err.statusCode = 401;
    err.code = 'UNAUTHORIZED';
    throw err;
  }
  return uid;
}

export function createAiConfigRouter({
  keyManager = defaultKeyManager,
  testKeyFn = testGeminiApiKey
} = {}) {
  const router = Router();

  router.get('/ai/status', async (req, res, next) => {
    try {
      const userId = resolveAccountId(req);
      const status = await keyManager.getPublicStatus(userId);
      res.json(status);
    } catch (err) {
      next(err);
    }
  });

  router.put('/ai/models', async (req, res, next) => {
    try {
      const userId = resolveAccountId(req);
      const prefs = updateModelsSchema.parse(req.body || {});
      const status = await keyManager.saveModelPreferences(userId, prefs);
      res.json(status);
    } catch (err) {
      next(err);
    }
  });

  router.post('/ai/test', aiGenerationLimiter, async (req, res, next) => {
    try {
      const userId = resolveAccountId(req);
      const { apiKey, model } = testKeySchema.parse(req.body || {});
      const prefs = await keyManager.getModelPreferences(userId);
      const targetModel = model || prefs.defaultModel;

      let keyToTest = apiKey;
      let isTestingSavedKey = false;

      if (!keyToTest) {
        const active = await keyManager.getActiveApiKey(userId);
        if (!active.apiKey) {
          return res.status(200).json({
            ok: false,
            status: 'not_configured',
            code: 'GEMINI_API_KEY_NOT_CONFIGURED',
            message: 'Please add your personal Gemini API key in AI Settings to use TRIO AI.'
          });
        }
        keyToTest = active.apiKey;
        isTestingSavedKey = true;
      }

      const result = await testKeyFn({ apiKey: keyToTest, model: targetModel });

      if (isTestingSavedKey) {
        await keyManager.updateConnectionStatus(userId, {
          status: result.status,
          error: result.ok ? null : result.message
        });
      }

      const currentStatus = isTestingSavedKey
        ? await keyManager.getPublicStatus(userId)
        : null;

      res.status(200).json({
        ok: result.ok,
        status: result.status,
        code: result.code,
        message: result.message,
        model: result.model,
        ...(result.fallbackFrom ? { fallbackFrom: result.fallbackFrom } : {}),
        checkedAt: result.checkedAt,
        maskedKey: maskApiKey(keyToTest),
        ...(currentStatus ? { config: currentStatus } : {})
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/ai/key', aiGenerationLimiter, async (req, res, next) => {
    try {
      const userId = resolveAccountId(req);
      const { apiKey, model } = saveKeySchema.parse(req.body || {});
      const prefs = await keyManager.getModelPreferences(userId);
      const targetModel = model || prefs.defaultModel;

      const testResult = await testKeyFn({ apiKey, model: targetModel });
      if (!testResult.ok) {
        return res.status(400).json({
          ok: false,
          saved: false,
          status: testResult.status,
          code: testResult.code,
          message: testResult.message,
          checkedAt: testResult.checkedAt
        });
      }

      if (model) {
        await keyManager.saveModelPreferences(userId, { defaultModel: model });
      }
      const publicStatus = await keyManager.saveUserKey(userId, apiKey, testResult);
      res.json({
        ok: true,
        saved: true,
        message: testResult.message,
        ...publicStatus
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/ai/key', async (req, res, next) => {
    try {
      const userId = resolveAccountId(req);
      const publicStatus = await keyManager.removeUserKey(userId);
      res.json({
        removed: true,
        ...publicStatus
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
