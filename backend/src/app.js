import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { eventStore } from './storage/eventStore.js';
import {
  generalApiLimiter,
  statusReadLimiter
} from './middleware/rateLimiter.js';
import { createRequireAuth } from './middleware/authMiddleware.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { verifyFirebaseIdToken } from './config/firebaseAdmin.js';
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
  verifyIdToken = verifyFirebaseIdToken,
  requireLiveKey = true,
  enableRateLimit = true,
  serveFrontend = env.serveFrontend,
  frontendDistDir = env.frontendDistPath
} = {}) {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", 'https:']
        }
      }
    })
  );

  const allowedOrigins = env.frontendUrl
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);

  if (env.railwayPublicDomain) {
    allowedOrigins.push(`https://${env.railwayPublicDomain.replace(/^https?:\/\//, '').replace(/\/$/, '')}`);
  }

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        const normalizedOrigin = origin.replace(/\/$/, '');
        if (allowedOrigins.includes('*') || allowedOrigins.includes(normalizedOrigin)) {
          return callback(null, true);
        }
        if (
          env.nodeEnv !== 'production' &&
          /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalizedOrigin)
        ) {
          return callback(null, true);
        }
        if (/^https:\/\/[a-z0-9-]+\.up\.railway\.app$/i.test(normalizedOrigin) && allowedOrigins.every((o) => /localhost|railway\.app/.test(o))) {
          return callback(null, true);
        }
        const corsErr = new Error(`Origin ${origin} is not allowed by CORS`);
        corsErr.statusCode = 403;
        return callback(corsErr);
      },
      credentials: true
    })
  );

  app.use(express.json({ limit: '1mb' }));

  if (enableRateLimit) {
    app.use('/api', statusReadLimiter);
    app.use('/api', generalApiLimiter);
  }

  // Root and /api health checks for Railway & load balancers
  const healthRouter = createHealthRouter();
  app.use('/', healthRouter);
  app.use('/api', healthRouter);

  const requireAuth = createRequireAuth({ verifyIdToken });
  app.use('/api', requireAuth, createAiConfigRouter({ keyManager, testKeyFn }));
  app.use('/api', requireAuth, createEventRouter({ store, llmGenerate, requireLiveKey, keyManager }));

  // Serve built React frontend in combined Railway deployment when dist exists
  const indexHtmlPath = path.join(frontendDistDir, 'index.html');
  if (serveFrontend && fs.existsSync(indexHtmlPath)) {
    app.use(
      express.static(frontendDistDir, {
        index: false,
        maxAge: '1d',
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        }
      })
    );

    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path === '/health') {
        return next();
      }
      return res.sendFile(indexHtmlPath);
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
