import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { GeminiError } from '../services/geminiService.js';

function redactSecrets(text = '') {
  return String(text).replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: `Endpoint not found: ${req.method} ${req.originalUrl}`,
    code: 'NOT_FOUND'
  });
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({
      path: i.path.join('.'),
      message: i.message
    }));
    const summary = details
      .slice(0, 3)
      .map((d) => (d.path ? `${d.path}: ${d.message}` : d.message))
      .join(' | ');
    return res.status(400).json({
      error: summary ? `Validation failed: ${summary}` : 'Validation failed',
      code: 'VALIDATION_ERROR',
      details
    });
  }

  if (err instanceof GeminiError) {
    return res.status(err.statusCode || 502).json({
      error: redactSecrets(err.message),
      code: err.code,
      details: err.details || undefined
    });
  }

  const status = err.statusCode || err.status || 500;
  const isUnexpectedServerError = status >= 500 && !err.expose;

  if (isUnexpectedServerError) {
    console.error('[API Error]', req.method, req.originalUrl, redactSecrets(err.message || err));
  }

  const clientMessage =
    isUnexpectedServerError && env.nodeEnv === 'production'
      ? 'Internal server error'
      : redactSecrets(err.message || 'Internal server error');

  res.status(status).json({
    error: clientMessage,
    code: err.code || 'INTERNAL_ERROR'
  });
}
