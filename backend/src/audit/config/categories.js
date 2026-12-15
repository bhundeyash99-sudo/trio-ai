export const AUDIT_MODES = {
  LIVE_WEBSITE: 'LIVE_WEBSITE',
  SOURCE_CODE: 'SOURCE_CODE',
  FULL_PRODUCTION: 'FULL_PRODUCTION'
};

export const CHECK_STATUS = {
  PASS: 'PASS',
  FAIL: 'FAIL',
  WARNING: 'WARNING',
  NOT_TESTED: 'NOT_TESTED',
  NOT_APPLICABLE: 'NOT_APPLICABLE',
  BLOCKED: 'BLOCKED'
};

export const SEVERITIES = ['Critical', 'High', 'Medium', 'Low', 'Info'];

export const SOURCE_ORIGINS = {
  TOOL_VERIFIED: 'tool_verified',
  AI_SUGGESTED: 'ai_suggested',
  HYPOTHESIS: 'hypothesis'
};

export const AUDIT_CATEGORIES = [
  {
    id: 'SECURITY',
    label: 'Security',
    weight: 20,
    reference: 'OWASP ASVS 5.0',
    description: 'Auth, RBAC, secrets, headers, injection, CSRF/XSS/CORS, dependencies & exposure'
  },
  {
    id: 'PERFORMANCE',
    label: 'Performance',
    weight: 15,
    reference: 'Core Web Vitals / Asset Budget',
    description: 'LCP, INP, CLS, FCP, TTFB, bundle sizes, caching, compression & optimization'
  },
  {
    id: 'CODE_QUALITY',
    label: 'Code Quality & Architecture',
    weight: 15,
    reference: 'Maintainability & Modularity',
    description: 'Structure, duplication, complexity, dead code, error handling & documentation'
  },
  {
    id: 'API_ENGINEERING',
    label: 'API Engineering',
    weight: 10,
    reference: 'REST / OpenAPI Best Practices',
    description: 'Route discovery, validation, auth checks, status codes, timeouts & pagination'
  },
  {
    id: 'DATABASE_ENGINEERING',
    label: 'Database Engineering',
    weight: 10,
    reference: 'Schema, Indexes & RLS',
    description: 'Schemas, migrations, indexes, N+1 hazards, RLS policies & connection pooling'
  },
  {
    id: 'RELIABILITY_LOAD',
    label: 'Reliability & Load Management',
    weight: 10,
    reference: 'Concurrency & Resilience',
    description: 'Baseline/load/stress/spike/soak latency, error rate, retries, caching & timeouts'
  },
  {
    id: 'TESTING_QA',
    label: 'Testing & QA',
    weight: 10,
    reference: 'Automated Test Quality',
    description: 'Unit/integration/E2E/API/security test suites, assertions & CI workflows'
  },
  {
    id: 'ACCESSIBILITY_UX',
    label: 'Accessibility & UX',
    weight: 5,
    reference: 'WCAG 2.2 AA',
    description: 'Semantic landmarks, form labels, keyboard focus, contrast, viewport & alt text'
  },
  {
    id: 'SEO_BEST_PRACTICES',
    label: 'SEO & Best Practices',
    weight: 5,
    reference: 'Crawlability & Metadata',
    description: 'Titles, meta descriptions, canonicals, sitemap, robots.txt, JSON-LD & HTTPS'
  }
];

export const CATEGORY_BY_ID = new Map(AUDIT_CATEGORIES.map((c) => [c.id, c]));

export const ALL_CATEGORY_IDS = AUDIT_CATEGORIES.map((c) => c.id);

export function classifyGrade(score) {
  if (score === null || score === undefined || Number.isNaN(Number(score))) {
    return 'INSUFFICIENT EVIDENCE';
  }
  const n = Number(score);
  if (n >= 90) return 'Excellent';
  if (n >= 80) return 'Strong';
  if (n >= 70) return 'Good';
  if (n >= 60) return 'Needs Improvement';
  if (n >= 40) return 'Weak';
  return 'Critical';
}
