import { ZodError } from 'zod';
import { GeminiError } from '../services/geminiService.js';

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
      error: err.message,
      code: err.code,
      details: err.details || undefined
    });
  }

  const status = err.statusCode || err.status || 500;
  res.status(status).json({
    error: err.message || 'Internal server error',
    code: err.code || 'INTERNAL_ERROR'
  });
}
