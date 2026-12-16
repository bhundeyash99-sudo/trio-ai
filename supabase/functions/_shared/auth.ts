import { errorResponse } from './cors.ts';

export interface AuthenticatedUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export type TokenVerifier = (token: string, projectId: string) => Promise<AuthenticatedUser>;

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.get('authorization') || req.headers.get('Authorization');
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function findSpoofedUid(
  url: URL,
  body: Record<string, unknown> | null,
  verifiedUid: string
): boolean {
  const q = url.searchParams;
  const inputObj =
    body?.input && typeof body.input === 'object' ? (body.input as Record<string, unknown>) : null;
  const updatedInputObj =
    body?.updatedInput && typeof body.updatedInput === 'object'
      ? (body.updatedInput as Record<string, unknown>)
      : null;

  const candidates = [
    q.get('userId'),
    q.get('user_id'),
    q.get('uid'),
    body?.userId,
    body?.user_id,
    body?.uid,
    inputObj?.userId,
    inputObj?.user_id,
    inputObj?.uid,
    updatedInputObj?.userId,
    updatedInputObj?.user_id,
    updatedInputObj?.uid
  ];

  for (const val of candidates) {
    if (
      val !== undefined &&
      val !== null &&
      String(val).trim() !== '' &&
      String(val).trim() !== verifiedUid
    ) {
      return true;
    }
  }
  return false;
}

let cachedJwksFn: ((...args: unknown[]) => unknown) | null = null;

async function defaultVerifyWithFirebaseJwks(
  token: string,
  projectId: string
): Promise<AuthenticatedUser> {
  const { createRemoteJWKSet, jwtVerify } = await import('jose');
  if (!cachedJwksFn) {
    cachedJwksFn = createRemoteJWKSet(
      new URL(
        'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
      )
    ) as unknown as (...args: unknown[]) => unknown;
  }

  const { payload } = await jwtVerify(token, cachedJwksFn as never, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId
  });

  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  if (!sub || sub === 'default') {
    throw new Error('Invalid token subject.');
  }

  return {
    uid: sub,
    email: typeof payload.email === 'string' ? payload.email : null,
    emailVerified: Boolean(payload.email_verified)
  };
}

export async function requireFirebaseAuth(
  req: Request,
  body: Record<string, unknown> | null,
  {
    projectId = 'trio-ai-8688e',
    verifyIdToken = defaultVerifyWithFirebaseJwks
  }: { projectId?: string; verifyIdToken?: TokenVerifier } = {}
): Promise<{ user: AuthenticatedUser } | { error: Response }> {
  const token = extractBearerToken(req);
  if (!token) {
    return {
      error: errorResponse('Authentication required. Please sign in.', 401, 'UNAUTHORIZED')
    };
  }

  let user: AuthenticatedUser;
  try {
    user = await verifyIdToken(token, projectId);
  } catch {
    return {
      error: errorResponse(
        'Invalid or expired authentication token. Please sign in again.',
        401,
        'INVALID_TOKEN'
      )
    };
  }

  if (!user?.uid || user.uid === 'default') {
    return {
      error: errorResponse('Invalid authentication token.', 401, 'INVALID_TOKEN')
    };
  }

  const url = new URL(req.url);
  if (findSpoofedUid(url, body, user.uid)) {
    return {
      error: errorResponse(
        'Cannot supply another user UID in request parameters or body.',
        403,
        'FORBIDDEN'
      )
    };
  }

  return { user };
}
