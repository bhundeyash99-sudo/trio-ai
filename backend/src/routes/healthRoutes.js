import { Router } from 'express';
import { env } from '../config/env.js';
import { checkDatabaseHealth } from '../storage/postgres.js';

export function createHealthRouter() {
  const router = Router();

  const handleHealth = async (_req, res, next) => {
    try {
      const database = await checkDatabaseHealth();

      const healthy = database.connected !== false;
      res.status(healthy ? 200 : 503).json({
        status: healthy ? 'ok' : 'degraded',
        service: 'TRIO AI Backend',
        database,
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
