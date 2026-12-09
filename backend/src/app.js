import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { eventStore } from './storage/eventStore.js';
import {
  generalApiLimiter,
  statusReadLimiter
} from './middleware/rateLimiter.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createEventRouter } from './routes/eventRoutes.js';
import { createAiConfigRouter } from './routes/aiConfigRoutes.js';
import { generateStructuredAgentResponse, testGeminiApiKey } from './services/geminiService.js';
import { keyManager as defaultKeyManager } from './services/keyManager.js';

export function createApp({
  store = eventStore,
  llmGenerate = generateStructuredAgentResponse,
  keyManager = defaultKeyManager,
  testKeyFn = testGeminiApiKey,
  requireLiveKey = true,
  enableRateLimit = true
} = {}) {
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());

  const allowedOrigins = env.frontendUrl
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, true); // Allow preview deployments seamlessly while keeping API stateless
      },
      credentials: true
    })
  );

  app.use(express.json({ limit: '1mb' }));

  if (enableRateLimit) {
    app.use('/api', statusReadLimiter);
    app.use('/api', generalApiLimiter);
  }

  app.use('/api', createHealthRouter({ keyManager }));
  app.use('/api', createAiConfigRouter({ keyManager, testKeyFn }));
  app.use('/api', createEventRouter({ store, llmGenerate, requireLiveKey, keyManager }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
