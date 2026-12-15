import { CHECK_STATUS } from '../config/categories.js';

export async function runDatabaseAuditEngine(context, { readOnlyDbQuery = null } = {}) {
  const repo = context.artifacts?.repoSummary;
  const discovery = context.artifacts?.websiteDiscovery;
  const checks = [];

  const detectedEngines = new Set();
  const files = repo?.files || [];
  const allCode = files.map((f) => f.content).join('\n');

  const sqlFiles = files.filter((f) => f.ext === '.sql' || /migrations?\//i.test(f.relPath));
  const prismaFiles = files.filter((f) => f.ext === '.prisma');
  const firestoreFiles = files.filter((f) => /firestore\.rules$/i.test(f.relPath));

  if (/\b(pg|postgres|postgresql|CREATE TABLE)\b/i.test(allCode)) detectedEngines.add('PostgreSQL');
  if (/\b(mysql2?|InnoDB)\b/i.test(allCode)) detectedEngines.add('MySQL');
  if (/\b(sqlite3?|better-sqlite3)\b/i.test(allCode)) detectedEngines.add('SQLite');
  if (/\b(mongoose|mongodb)\b/i.test(allCode)) detectedEngines.add('MongoDB');
  if (/@supabase|supabase\.co|ENABLE ROW LEVEL SECURITY/i.test(allCode + (discovery?.html || ''))) {
    detectedEngines.add('Supabase');
  }
  if (/firestore|firebase-admin/i.test(allCode + (discovery?.html || '')) || firestoreFiles.length > 0) {
    detectedEngines.add('Firebase Firestore');
  }

  if (files.length === 0) {
    checks.push({
      testId: 'DB-LIVE-UNVERIFIED',
      canonicalKey: 'db-inaccessible-in-live-mode',
      category: 'DATABASE_ENGINEERING',
      name: 'Database Architecture & Schema Review',
      severity: 'Medium',
      weight: 5,
      status: CHECK_STATUS.NOT_TESTED,
      evidence:
        'Database schema, indexes, and access policies cannot be verified in live URL-only mode without source code or read-only audit credentials.'
    });
    return {
      checks,
      techStack: [...detectedEngines],
      artifacts: {
        databaseSummary: {
          sourceAnalyzed: false,
          detectedEngines: [...detectedEngines],
          runtimeVerified: false
        }
      }
    };
  }

  const usesDatabase =
    detectedEngines.size > 0 || sqlFiles.length > 0 || prismaFiles.length > 0 || firestoreFiles.length > 0;

  if (!usesDatabase) {
    checks.push({
      testId: 'DB-NOT-USED',
      canonicalKey: 'db-not-applicable',
      category: 'DATABASE_ENGINEERING',
      name: 'Database Architecture Assessment',
      severity: 'Info',
      weight: 5,
      status: CHECK_STATUS.NOT_APPLICABLE,
      evidence: 'No database drivers, ORM schemas, SQL migrations, or Firestore rules detected in repository.'
    });
    return {
      checks,
      artifacts: {
        databaseSummary: { sourceAnalyzed: true, detectedEngines: [], runtimeVerified: false }
      }
    };
  }

  // 1. Schema, Relational Integrity & Migrations
  const hasSchemasOrMigrations =
    sqlFiles.length > 0 ||
    prismaFiles.length > 0 ||
    /\b(CREATE TABLE|mongoose\.Schema|defineModel|Entity\()/i.test(allCode);
  const hasIndexes = /\b(CREATE\s+(?:UNIQUE\s+)?INDEX|@@index|index:\s*true|\.createIndex)\b/i.test(allCode);
  const hasForeignKeysOrRelations = /\b(REFERENCES|FOREIGN KEY|@relation|ObjectId)\b/i.test(allCode);

  checks.push(
    {
      testId: 'DB-SCHEMA-MIGRATIONS',
      canonicalKey: 'db-schema-and-migrations',
      category: 'DATABASE_ENGINEERING',
      name: 'Schema Definitions & Migration Management',
      severity: 'Medium',
      weight: 2,
      status: hasSchemasOrMigrations ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
      evidence: { sqlFiles: sqlFiles.length, prismaFiles: prismaFiles.length, detectedEngines: [...detectedEngines] },
      remediation: hasSchemasOrMigrations ? '' : 'Version database schemas using explicit migrations (Prisma, Knex, Flyway, or SQL migration scripts).'
    },
    {
      testId: 'DB-INDEXING',
      canonicalKey: 'db-indexing-strategy',
      category: 'DATABASE_ENGINEERING',
      name: 'Database Index Definitions',
      severity: 'Medium',
      weight: 2,
      status: hasIndexes ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
      evidence: { hasIndexes, hasForeignKeysOrRelations },
      remediation: hasIndexes ? '' : 'Define explicit indexes on high-cardinality filter, sort, and foreign-key join columns.'
    }
  );

  // 2. Pooling, Timeouts & Transactions
  const hasPoolConfig = /\b(Pool\s*\(|connectionLimit|maxPoolSize|connectionTimeoutMillis|idleTimeoutMillis|statement_timeout|query_timeout)\b/i.test(allCode);
  const hasTransactions = /\b(BEGIN\b.*COMMIT\b|\$transaction|startSession|withTransaction|sequelize\.transaction)\b/is.test(allCode);
  checks.push({
    testId: 'DB-POOL-TX',
    canonicalKey: 'db-pooling-timeouts-transactions',
    category: 'DATABASE_ENGINEERING',
    name: 'Connection Pooling, Timeouts & Transactions',
    severity: 'High',
    weight: 2,
    status: hasPoolConfig && hasTransactions ? CHECK_STATUS.PASS : hasPoolConfig || hasTransactions ? CHECK_STATUS.WARNING : CHECK_STATUS.WARNING,
    evidence: { hasPoolConfig, hasTransactions },
    remediation: 'Configure bounded connection pools, query/connection timeouts, and atomic transactions for multi-write flows.'
  });

  // 3. N+1 Query Pattern Heuristic (awaited DB call inside loop)
  const nPlusOneFiles = [];
  for (const f of files) {
    if (/(tests?|__tests__)\/|\.(test|spec)\./i.test(f.relPath)) continue;
    if (/for\s*\([^)]+\)\s*\{[\s\S]{0,280}\bawait\s+(?:pool\.query|db\.query|prisma\.|Model\.|client\.query|supabase\.)/i.test(f.content)) {
      nPlusOneFiles.push(f.relPath);
    }
  }
  checks.push({
    testId: 'DB-N-PLUS-ONE',
    canonicalKey: 'db-n-plus-one-queries',
    category: 'DATABASE_ENGINEERING',
    name: 'N+1 Query Pattern Avoidance',
    severity: 'Medium',
    weight: 1.5,
    status: nPlusOneFiles.length === 0 ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
    evidence: { flaggedFiles: nPlusOneFiles },
    remediation: nPlusOneFiles.length > 0 ? `Batch queries using IN (...) / joins instead of awaiting queries inside loops in: ${nPlusOneFiles.join(', ')}` : ''
  });

  // 4. RLS / Firestore Access Control Policies
  if (detectedEngines.has('Supabase') || detectedEngines.has('Firebase Firestore')) {
    const hasOpenFirestore = firestoreFiles.some((f) => /allow\s+read\s*,\s*write\s*:\s*if\s+true\b/i.test(f.content));
    const hasSupabaseRls = /ENABLE\s+ROW\s+LEVEL\s+SECURITY|CREATE\s+POLICY/i.test(allCode);
    const rlsOk = detectedEngines.has('Firebase Firestore')
      ? firestoreFiles.length > 0 && !hasOpenFirestore
      : hasSupabaseRls;

    checks.push({
      testId: 'DB-RLS-RULES',
      canonicalKey: 'db-rls-firestore-security-rules',
      category: 'DATABASE_ENGINEERING',
      name: 'Row Level Security / Firestore Rules',
      severity: 'Critical',
      weight: 2.5,
      status: hasOpenFirestore ? CHECK_STATUS.FAIL : rlsOk ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
      evidence: {
        hasOpenFirestoreRule: hasOpenFirestore,
        hasSupabaseRlsPolicies: hasSupabaseRls,
        firestoreFiles: firestoreFiles.map((f) => f.relPath)
      },
      remediation: hasOpenFirestore
        ? 'CRITICAL: Remove open "allow read, write: if true" Firestore rule and restrict by request.auth.uid.'
        : 'Define strict Row Level Security (RLS) or Firestore security rules enforced at the database layer.'
    });
  }

  // 5. Runtime read-only database inspection (marked NOT_TESTED if no read-only audit connection provided)
  let runtimeVerified = false;
  if (typeof readOnlyDbQuery === 'function') {
    const dbMeta = await readOnlyDbQuery();
    runtimeVerified = true;
    checks.push({
      testId: 'DB-RUNTIME-READONLY',
      canonicalKey: 'db-runtime-inspection',
      category: 'DATABASE_ENGINEERING',
      name: 'Live Read-Only Database Metadata Check',
      severity: 'Medium',
      weight: 2,
      status: dbMeta.connected ? CHECK_STATUS.PASS : CHECK_STATUS.BLOCKED,
      evidence: dbMeta
    });
  } else {
    checks.push({
      testId: 'DB-RUNTIME-READONLY',
      canonicalKey: 'db-runtime-inspection',
      category: 'DATABASE_ENGINEERING',
      name: 'Live Read-Only Database State Verification',
      severity: 'Medium',
      weight: 2,
      status: CHECK_STATUS.NOT_TESTED,
      evidence:
        'Only static source schemas/migrations were inspected; live database privileges, active indexes, and backups remain NOT TESTED without read-only DB credentials.'
    });
  }

  return {
    checks,
    techStack: [...detectedEngines],
    artifacts: {
      databaseSummary: {
        sourceAnalyzed: true,
        detectedEngines: [...detectedEngines],
        runtimeVerified
      }
    }
  };
}
