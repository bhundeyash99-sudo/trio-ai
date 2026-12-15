import { authService as defaultAuthService, USER_ROLES } from './authService.js';

export function createAuthMiddleware(authService = defaultAuthService) {
  const requireAuth = (req, res, next) => {
    const header = req.get('authorization') || '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({
        error: 'Authentication required. Sign in to access audit endpoints.',
        code: 'AUTH_REQUIRED'
      });
    }

    const user = authService.verifyToken(match[1].trim());
    if (!user) {
      return res.status(401).json({
        error: 'Invalid or expired authentication token.',
        code: 'INVALID_TOKEN'
      });
    }

    req.user = user;
    return next();
  };

  const requireRole = (...allowedRoles) => (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Authentication required.',
        code: 'AUTH_REQUIRED'
      });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Insufficient permissions for this action.',
        code: 'FORBIDDEN'
      });
    }
    return next();
  };

  return { requireAuth, requireRole };
}

export function canAccessResource(user, ownerId) {
  if (!user) return false;
  if (user.role === USER_ROLES.ADMIN) return true;
  return Boolean(ownerId && user.id === ownerId);
}
