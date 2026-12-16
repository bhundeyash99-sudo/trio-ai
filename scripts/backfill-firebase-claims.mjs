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
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { getAuth } from 'firebase-admin/auth';
import { getFirebaseAdminApp } from '../backend/src/config/firebaseAdmin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../backend/.env') });

const APPLY = process.argv.includes('--apply');

async function main() {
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
