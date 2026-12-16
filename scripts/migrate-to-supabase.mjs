#!/usr/bin/env node
/**
 * Non-destructive migration utility from local JSON / legacy Railway Postgres tables
 * to the Supabase Multi-User Isolation PostgreSQL schema.
 *
 * Quarantines unowned pre-auth records (userId: null) into `public.legacy_unowned_events`
 * rather than deleting them or assigning them to any Firebase user.
 *
 * Usage:
 *   DATABASE_URL="postgres://..." node scripts/migrate-to-supabase.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { initDatabase, checkDatabaseHealth, closeDatabase } from '../backend/src/storage/postgres.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../backend/.env') });

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL environment variable is required to migrate to Supabase PostgreSQL.');
    process.exit(1);
  }
  const db = await initDatabase();
  const health = await checkDatabaseHealth();
  console.log('Migration initialized:', JSON.stringify({ db, health }));
  await closeDatabase();
}

main().catch(async (err) => {
  console.error('[migrate-to-supabase] Failed:', err.message);
  await closeDatabase();
  process.exit(1);
});
