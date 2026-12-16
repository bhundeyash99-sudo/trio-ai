import { verifyFirebaseIdToken } from '../config/firebaseAdmin.js';

export function extractBearerToken(req) {
  const header = req.headers?.authorization || req.headers?.Authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function createRequireAuth({ verifyIdToken = verifyFirebaseIdToken } = {}) {
  return async function requireAuth(req, res, next) {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        error: 'Authentication required. Please sign in.',
        code: 'UNAUTHORIZED'
      });
    }

    try {
      const decoded = await verifyIdToken(token);
      if (!decoded || !decoded.uid) {
        return res.status(401).json({
          error: 'Invalid authentication token.',
          code: 'INVALID_TOKEN'
        });
      }

      req.user = {
        id: decoded.uid,
        uid: decoded.uid,
        email: decoded.email || null,
        emailVerified: Boolean(decoded.email_verified)
      };

      return next();
    } catch {
      return res.status(401).json({
        error: 'Invalid or expired authentication token. Please sign in again.',
        code: 'INVALID_TOKEN'
      });
    }
  };
}
