import { Router } from 'express';
import { z } from 'zod';
import { authService as defaultAuthService, USER_ROLES } from './authService.js';
import { createAuthMiddleware } from './authMiddleware.js';
import { auditStore as defaultAuditStore } from '../storage/auditStore.js';

const registerSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80).optional()
});

const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128)
});

const adminCreateUserSchema = registerSchema.extend({
  role: z.enum([USER_ROLES.ADMIN, USER_ROLES.AUDITOR, USER_ROLES.VIEWER]).default(USER_ROLES.AUDITOR)
});

export function createAuthRouter({
  store = defaultAuditStore,
  authService = defaultAuthService
} = {}) {
  const router = Router();
  const { requireAuth, requireRole } = createAuthMiddleware(authService);

  router.post('/auth/register', async (req, res, next) => {
    try {
      const payload = registerSchema.parse(req.body);
      const existingCount = await store.countUsers();
      // First account becomes admin; subsequent self-registrations default to auditor (least privilege)
      const assignedRole = existingCount === 0 ? USER_ROLES.ADMIN : USER_ROLES.AUDITOR;
      const passwordHash = await authService.hashPassword(payload.password);

      let created;
      try {
        created = await store.createUser({
          email: payload.email,
          name: payload.name || payload.email.split('@')[0],
          passwordHash,
          role: assignedRole
        });
      } catch (err) {
        if (err.code === 'DUPLICATE_EMAIL' || err.code === '23505') {
          return res.status(409).json({
            error: 'An account with that email already exists.',
            code: 'DUPLICATE_EMAIL'
          });
        }
        throw err;
      }

      const { passwordHash: _h, ...safeUser } = created;
      const token = authService.issueToken(safeUser);
      await store.appendSecurityLog({
        actorId: safeUser.id,
        action: 'AUTH_REGISTER',
        target: safeUser.email,
        metadata: { role: safeUser.role }
      });

      res.status(201).json({ user: safeUser, token });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/login', async (req, res, next) => {
    try {
      const payload = loginSchema.parse(req.body);
      const user = await store.findUserByEmail(payload.email);
      const valid = user ? await authService.verifyPassword(payload.password, user.passwordHash) : false;

      if (!valid) {
        await store.appendSecurityLog({
          actorId: 'anonymous',
          action: 'AUTH_LOGIN_FAILED',
          target: payload.email.toLowerCase()
        });
        return res.status(401).json({
          error: 'Invalid email or password.',
          code: 'INVALID_CREDENTIALS'
        });
      }

      const { passwordHash: _h, ...safeUser } = user;
      const token = authService.issueToken(safeUser);
      await store.appendSecurityLog({
        actorId: safeUser.id,
        action: 'AUTH_LOGIN_SUCCESS',
        target: safeUser.email
      });

      res.json({ user: safeUser, token });
    } catch (err) {
      next(err);
    }
  });

  router.get('/auth/me', requireAuth, async (req, res, next) => {
    try {
      const user = await store.findUserById(req.user.id);
      if (!user) {
        return res.status(401).json({ error: 'Account no longer exists.', code: 'INVALID_TOKEN' });
      }
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/auth/users',
    requireAuth,
    requireRole(USER_ROLES.ADMIN),
    async (req, res, next) => {
      try {
        const payload = adminCreateUserSchema.parse(req.body);
        const passwordHash = await authService.hashPassword(payload.password);
        const created = await store.createUser({
          email: payload.email,
          name: payload.name || payload.email.split('@')[0],
          passwordHash,
          role: payload.role
        });
        const { passwordHash: _h, ...safeUser } = created;
        await store.appendSecurityLog({
          actorId: req.user.id,
          action: 'ADMIN_CREATE_USER',
          target: safeUser.email,
          metadata: { role: safeUser.role }
        });
        res.status(201).json({ user: safeUser });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
