import { Router } from 'express';
import { env } from '../config/env.js';
import { keyManager as defaultKeyManager } from '../services/keyManager.js';
import { checkDatabaseHealth } from '../storage/postgres.js';
import { resolveAccountId } from './aiConfigRoutes.js';

export function createHealthRouter({ keyManager = defaultKeyManager } = {}) {
  const router = Router();

  const handleHealth = async (req, res, next) => {
    try {
      const userId = resolveAccountId(req);
      const [aiStatus, database] = await Promise.all([
        keyManager.getPublicStatus(userId),
        checkDatabaseHealth()
      ]);

      const healthy = database.connected !== false;
      res.status(healthy ? 200 : 503).json({
        status: healthy ? 'ok' : 'degraded',
        service: 'TRIO AI Backend',
        database,
        geminiConfigured: aiStatus.configured,
        geminiStatus: aiStatus.status,
        geminiSource: aiStatus.source,
        geminiModel: env.geminiModel,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      next(err);
    }
  };

  router.get('/health', handleHealth);

  return router;
}
