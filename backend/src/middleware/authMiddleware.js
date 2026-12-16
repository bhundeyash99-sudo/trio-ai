import { verifyFirebaseIdToken } from '../config/firebaseAdmin.js';

export function extractBearerToken(req) {
  const header = req.headers?.authorization || req.headers?.Authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function findSpoofedUid(req, verifiedUid) {
  const candidates = [
    req.query?.userId,
    req.query?.user_id,
    req.query?.uid,
    req.body?.userId,
    req.body?.user_id,
    req.body?.uid,
    req.body?.input?.userId,
    req.body?.input?.user_id,
    req.body?.input?.uid,
    req.body?.updatedInput?.userId,
    req.body?.updatedInput?.user_id,
    req.body?.updatedInput?.uid
  ];
  for (const val of candidates) {
    if (val !== undefined && val !== null && String(val).trim() !== '' && String(val).trim() !== verifiedUid) {
      return true;
    }
  }
  return false;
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
      if (!decoded || !decoded.uid || decoded.uid === 'default') {
        return res.status(401).json({
          error: 'Invalid authentication token.',
          code: 'INVALID_TOKEN'
        });
      }

      if (findSpoofedUid(req, decoded.uid)) {
        return res.status(403).json({
          error: 'Cannot supply another user UID in request parameters or body.',
          code: 'FORBIDDEN'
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
