import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { env } from './env.js';

function resolveFirebaseAdminOptions() {
  if (env.firebaseServiceAccountJson) {
    const parsed = JSON.parse(env.firebaseServiceAccountJson);
    return {
      credential: cert(parsed),
      projectId: parsed.project_id || env.firebaseProjectId || 'trio-ai-8688e'
    };
  }

  if (env.firebaseProjectId && env.firebaseClientEmail && env.firebasePrivateKey) {
    return {
      credential: cert({
        projectId: env.firebaseProjectId,
        clientEmail: env.firebaseClientEmail,
        privateKey: env.firebasePrivateKey.replace(/\\n/g, '\n')
      }),
      projectId: env.firebaseProjectId
    };
  }

  return {
    projectId: env.firebaseProjectId || 'trio-ai-8688e'
  };
}

export function getFirebaseAdminApp() {
  const existing = getApps();
  if (existing.length > 0) {
    return existing[0];
  }
  return initializeApp(resolveFirebaseAdminOptions());
}

export async function verifyFirebaseIdToken(idToken) {
  const app = getFirebaseAdminApp();
  const adminAuth = getAuth(app);
  return adminAuth.verifyIdToken(idToken);
}
