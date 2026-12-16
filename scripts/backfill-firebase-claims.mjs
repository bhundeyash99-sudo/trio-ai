#!/usr/bin/env node
/**
 * One-time / idempotent utility to ensure every existing Firebase user has
 * custom claim `{ role: 'authenticated' }` required by Supabase Third-Party Auth RLS.
 *
 * Usage:
 *   node scripts/backfill-firebase-claims.mjs          # dry-run (reads users only)
 *   node scripts/backfill-firebase-claims.mjs --apply  # applies custom claims
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRequire = createRequire(path.resolve(__dirname, '../backend/package.json'));
const dotenv = backendRequire('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../backend/.env') });

const { getAuth } = await import(
  pathToFileURL(backendRequire.resolve('firebase-admin/auth')).href
);
const { getFirebaseAdminApp } = await import('../backend/src/config/firebaseAdmin.js');

const APPLY = process.argv.includes('--apply');

async function main() {
  const hasExplicitCreds = Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
      (process.env.FIREBASE_CLIENT_EMAIL?.trim() && process.env.FIREBASE_PRIVATE_KEY?.trim()) ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()
  );
  if (!hasExplicitCreds) {
    throw new Error(
      'Missing Firebase Admin credentials. Configure backend/.env (or environment variables) with FIREBASE_SERVICE_ACCOUNT_JSON, GOOGLE_APPLICATION_CREDENTIALS, or FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY.'
    );
  }

  const app = getFirebaseAdminApp();
  const auth = getAuth(app);

  let nextPageToken;
  let scanned = 0;
  let updated = 0;

  do {
    const page = await auth.listUsers(1000, nextPageToken);
    for (const user of page.users) {
      scanned++;
      const existingClaims = user.customClaims || {};
      if (existingClaims.role === 'authenticated') {
        continue;
      }
      if (APPLY) {
        await auth.setCustomUserClaims(user.uid, {
          ...existingClaims,
          role: 'authenticated'
        });
        updated++;
      } else {
        console.log(`[DRY-RUN] Would set { role: 'authenticated' } for uid=${user.uid}`);
      }
    }
    nextPageToken = page.pageToken;
  } while (nextPageToken);

  console.log(
    APPLY
      ? `Completed: scanned ${scanned} Firebase user(s), updated ${updated} claim(s).`
      : `Dry-run complete: scanned ${scanned} Firebase user(s). Re-run with --apply to write claims.`
  );
}

main().catch((err) => {
  console.error('[backfill-firebase-claims] Failed:', err.message);
  process.exit(1);
});
