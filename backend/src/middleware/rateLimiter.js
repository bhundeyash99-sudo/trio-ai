import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const STATUS_POLLING_GET_PATTERN = /^\/(?:events|audits)(?:\/[^/]+(?:\/agents)?)?$/;

export const generalApiLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: env.rateLimitMaxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    req.method === 'GET' &&
    (STATUS_POLLING_GET_PATTERN.test(req.path) || req.path === '/health' || req.path === '/ai/status'),
  message: {
    error: 'Too many requests from this IP. Please slow down and try again shortly.',
    code: 'RATE_LIMIT_EXCEEDED'
  }
});

export const statusReadLimiter = rateLimit({
  windowMs: 60 * 1000, // 1-minute sliding window
  max: 120, // Up to 2 read requests/sec per IP for polling & dashboard loads
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method !== 'GET',
  message: {
    error: 'Too many status polling requests. Backing off automatically.',
    code: 'POLLING_RATE_LIMIT_EXCEEDED'
  }
});

export const aiGenerationLimiter = rateLimit({
  windowMs: env.rateLimitWindowMs,
  max: env.aiGenerateMaxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'AI generation rate limit reached. Please wait before starting another event generation.',
    code: 'AI_RATE_LIMIT_EXCEEDED'
  }
});
