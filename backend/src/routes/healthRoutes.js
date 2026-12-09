import { Router } from 'express';
import { env } from '../config/env.js';
import { keyManager as defaultKeyManager } from '../services/keyManager.js';
import { resolveAccountId } from './aiConfigRoutes.js';

export function createHealthRouter({ keyManager = defaultKeyManager } = {}) {
  const router = Router();

  router.get('/health', async (req, res, next) => {
    try {
      const userId = resolveAccountId(req);
      const aiStatus = await keyManager.getPublicStatus(userId);
      res.json({
        status: 'ok',
        service: 'TRIO AI Backend',
        geminiConfigured: aiStatus.configured,
        geminiStatus: aiStatus.status,
        geminiSource: aiStatus.source,
        geminiModel: env.geminiModel,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
