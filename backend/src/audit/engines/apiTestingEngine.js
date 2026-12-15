import { CHECK_STATUS } from '../config/categories.js';
import { safeFetchUrl } from '../security/ssrfGuard.js';

export function discoverEndpointsFromFiles(files = []) {
  const discovered = [];
  const seen = new Set();

  const pushEndpoint = (ep) => {
    const key = `${ep.method.toUpperCase()} ${ep.path}`;
    if (seen.has(key)) return;
    seen.add(key);
    discovered.push({
      method: ep.method.toUpperCase(),
      path: ep.path,
      framework: ep.framework,
      sourceFile: ep.sourceFile,
      authRequired: ep.authRequired,
      validationPresent: ep.validationPresent,
      statusCodes: [],
      latencyMs: null
    });
  };

  for (const file of files) {
    if (/(tests?|__tests__|spec)\/|\.(test|spec)\./i.test(file.relPath)) continue;
    const content = file.content;

    const hasFileAuth = /\b(requireAuth|authenticate|verifyToken|jwt|getSession|Depends\(|@login_required|@PreAuthorize|authMiddleware)\b/i.test(
      content
    );
    const hasFileValidation = /\b(zod|\.parse\(|safeParse|Joi\.|celebrate|express-validator|BaseModel|@Valid|validate\()\b/i.test(
      content
    );

    // 1. Express / Fastify
    const expressRe = /(?:router|app|fastify)\.(get|post|put|patch|delete)\s*\(\s*['"`]([^'"`]+)['"`]([^)]*)/gi;
    let m;
    while ((m = expressRe.exec(content)) !== null) {
      pushEndpoint({
        method: m[1],
        path: m[2],
        framework: 'Express/Fastify',
        sourceFile: file.relPath,
        authRequired: hasFileAuth || /auth|protect|guard/i.test(m[3]),
        validationPresent: hasFileValidation
      });
    }

    // 2. Next.js App Router (app/api/.../route.ts) & Pages API
    const nextAppMatch = file.relPath.match(/(?:^|\/)app\/(api\/.+)\/route\.[jt]sx?$/i);
    if (nextAppMatch) {
      const apiPath = `/${nextAppMatch[1]}`;
      const exportRe = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b/g;
      while ((m = exportRe.exec(content)) !== null) {
        pushEndpoint({
          method: m[1],
          path: apiPath,
          framework: 'Next.js App Router',
          sourceFile: file.relPath,
          authRequired: hasFileAuth,
          validationPresent: hasFileValidation
        });
      }
    }

    const nextPagesMatch = file.relPath.match(/(?:^|\/)pages\/(api\/.+)\.[jt]sx?$/i);
    if (nextPagesMatch) {
      pushEndpoint({
        method: 'ALL',
        path: `/${nextPagesMatch[1].replace(/\/index$/, '')}`,
        framework: 'Next.js Pages API',
        sourceFile: file.relPath,
        authRequired: hasFileAuth,
        validationPresent: hasFileValidation
      });
    }

    // 3. FastAPI / Flask (Python)
    const pyRe = /@(?:app|router|bp)\.(get|post|put|patch|delete|route)\s*\(\s*['"]([^'"]+)['"]/gi;
    while ((m = pyRe.exec(content)) !== null) {
      pushEndpoint({
        method: m[1].toLowerCase() === 'route' ? 'GET' : m[1],
        path: m[2],
        framework: /fastapi|APIRouter/i.test(content) ? 'FastAPI' : 'Flask',
        sourceFile: file.relPath,
        authRequired: hasFileAuth,
        validationPresent: hasFileValidation
      });
    }

    // 4. Django URLs
    if (/urls\.py$/i.test(file.relPath)) {
      const djRe = /(?:path|re_path)\s*\(\s*['"]([^'"]+)['"]/g;
      while ((m = djRe.exec(content)) !== null) {
        pushEndpoint({
          method: 'GET',
          path: `/${m[1].replace(/^\/+/, '')}`,
          framework: 'Django',
          sourceFile: file.relPath,
          authRequired: hasFileAuth,
          validationPresent: hasFileValidation
        });
      }
    }

    // 5. Laravel PHP Routes
    if (/routes\/(api|web)\.php$/i.test(file.relPath)) {
      const phpRe = /Route::(get|post|put|patch|delete)\s*\(\s*['"]([^'"]+)['"]/gi;
      while ((m = phpRe.exec(content)) !== null) {
        pushEndpoint({
          method: m[1],
          path: m[2].startsWith('/') ? m[2] : `/${m[2]}`,
          framework: 'Laravel',
          sourceFile: file.relPath,
          authRequired: hasFileAuth || /middleware\(['"]auth/i.test(content),
          validationPresent: /validate\(|FormRequest/i.test(content)
        });
      }
    }

    // 6. Spring Boot Java Controllers
    if (/\.java$/i.test(file.relPath) && /@(?:Rest)?Controller/i.test(content)) {
      const springRe = /@(Get|Post|Put|Patch|Delete)Mapping\s*\(\s*(?:value\s*=\s*)?['"]([^'"]+)['"]/g;
      while ((m = springRe.exec(content)) !== null) {
        pushEndpoint({
          method: m[1],
          path: m[2],
          framework: 'Spring Boot',
          sourceFile: file.relPath,
          authRequired: hasFileAuth,
          validationPresent: hasFileValidation
        });
      }
    }

    // 7. OpenAPI / Swagger JSON
    if (/(openapi|swagger)\.json$/i.test(file.relPath)) {
      try {
        const spec = JSON.parse(content);
        for (const [p, methodsObj] of Object.entries(spec.paths || {})) {
          for (const method of Object.keys(methodsObj || {})) {
            if (['get', 'post', 'put', 'patch', 'delete'].includes(method.toLowerCase())) {
              pushEndpoint({
                method,
                path: p,
                framework: 'OpenAPI',
                sourceFile: file.relPath,
                authRequired: Boolean(methodsObj[method]?.security || spec.security),
                validationPresent: Boolean(methodsObj[method]?.requestBody || methodsObj[method]?.parameters)
              });
            }
          }
        }
      } catch {
        // Ignore invalid JSON spec
      }
    }
  }

  return discovered;
}

export async function runApiTestingEngine(context, { fetchImpl = globalThis.fetch, lookupFn } = {}) {
  const repo = context.artifacts?.repoSummary;
  const discovery = context.artifacts?.websiteDiscovery;
  const checks = [];

  const endpoints = repo?.files ? discoverEndpointsFromFiles(repo.files) : [];

  // Live safe non-destructive GET probing on health & discovered safe GET routes
  if (discovery) {
    const origin = new URL(discovery.finalUrl).origin;
    const safeGetPaths = new Set(['/api/health', '/health']);
    for (const ep of endpoints) {
      if (ep.method === 'GET' && !ep.path.includes(':') && !ep.path.includes('{')) {
        safeGetPaths.add(ep.path.startsWith('/api') ? ep.path : `/api${ep.path.startsWith('/') ? ep.path : `/${ep.path}`}`);
      }
      if (safeGetPaths.size >= 8) break;
    }

    const probeResults = [];
    for (const p of safeGetPaths) {
      const target = `${origin}${p}`;
      try {
        const r = await safeFetchUrl(target, {
          allowPrivateTargets: Boolean(context.options?.allowPrivateTargets),
          fetchImpl,
          lookupFn,
          timeoutMs: 6000,
          maxBytes: 64 * 1024,
          signal: context.signal
        });
        probeResults.push({ path: p, status: r.status, latencyMs: r.ttfbMs });
        const matched = endpoints.find((ep) => p.endsWith(ep.path));
        if (matched) {
          matched.latencyMs = r.ttfbMs;
          matched.statusCodes.push(r.status);
        } else if (r.status < 500 && r.status !== 404) {
          endpoints.push({
            method: 'GET',
            path: p,
            framework: 'Live Probe',
            sourceFile: null,
            authRequired: r.status === 401 || r.status === 403,
            validationPresent: null,
            latencyMs: r.ttfbMs,
            statusCodes: [r.status]
          });
        }
      } catch {
        // Ignore timeouts on speculative health URLs
      }
    }

    const serverErrors = probeResults.filter((r) => r.status >= 500);
    checks.push({
      testId: 'API-LIVE-SAFE-PROBE',
      canonicalKey: 'api-live-health-stability',
      category: 'API_ENGINEERING',
      name: 'Observed Endpoint HTTP Stability',
      description: 'Safely probes public health and non-mutating GET endpoints for 5xx crashes.',
      severity: 'High',
      weight: 2.5,
      status:
        probeResults.length === 0
          ? CHECK_STATUS.NOT_TESTED
          : serverErrors.length === 0
            ? CHECK_STATUS.PASS
            : CHECK_STATUS.FAIL,
      evidence: { probed: probeResults, serverErrors },
      remediation:
        serverErrors.length > 0
          ? 'Fix unhandled 5xx responses on tested GET endpoints and enforce structured JSON error handling.'
          : ''
    });
  }

  if (repo?.files?.length) {
    const codeText = repo.files.map((f) => f.content).join('\n');
    const hasValidation = endpoints.some((e) => e.validationPresent) || /\b(zod|joi|pydantic|express-validator)\b/i.test(codeText);
    const hasRateLimit = /\b(express-rate-limit|rateLimit|slowapi|throttle|Throttle)\b/i.test(codeText);
    const hasTimeouts = /\b(AbortController|timeout|timeoutMs|socketTimeout|setTimeout)\b/.test(codeText);
    const hasCentralErrors = /\b(errorHandler|@ExceptionHandler|exception_handler|app\.use\([^)]*err)\b/i.test(codeText);

    checks.push(
      {
        testId: 'API-DISCOVERY',
        canonicalKey: 'api-route-inventory',
        category: 'API_ENGINEERING',
        name: 'API Route Organization & Discovery',
        severity: 'Medium',
        weight: 2,
        status: endpoints.length > 0 ? CHECK_STATUS.PASS : CHECK_STATUS.NOT_APPLICABLE,
        evidence: { endpointCount: endpoints.length, frameworks: [...new Set(endpoints.map((e) => e.framework))] }
      },
      {
        testId: 'API-VALIDATION',
        canonicalKey: 'api-request-validation',
        category: 'API_ENGINEERING',
        name: 'Request Schema Validation',
        severity: 'High',
        weight: 2.5,
        status: endpoints.length === 0 ? CHECK_STATUS.NOT_APPLICABLE : hasValidation ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
        evidence: { hasValidation, discoveredEndpoints: endpoints.length },
        remediation: hasValidation ? '' : 'Enforce strict schema validation (Zod, Joi, Pydantic, or Bean Validation) on API handlers.'
      },
      {
        testId: 'API-RATE-LIMIT',
        canonicalKey: 'api-rate-limiting',
        category: 'API_ENGINEERING',
        name: 'API Rate Limiting & Abuse Protection',
        severity: 'High',
        weight: 1.5,
        status: hasRateLimit ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
        evidence: { hasRateLimit },
        remediation: hasRateLimit ? '' : 'Configure sliding-window or token-bucket rate limiters on public API routes.'
      },
      {
        testId: 'API-RESILIENCE',
        canonicalKey: 'api-error-timeout-consistency',
        category: 'API_ENGINEERING',
        name: 'Error Handling & Request Timeouts',
        severity: 'Medium',
        weight: 1.5,
        status: hasCentralErrors && hasTimeouts ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
        evidence: { hasCentralErrors, hasTimeouts },
        remediation: 'Add centralized error middleware and bounded request/upstream timeouts.'
      }
    );
  }

  return { checks, endpoints };
}
