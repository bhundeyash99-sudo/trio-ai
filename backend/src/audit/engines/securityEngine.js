import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { CHECK_STATUS } from '../config/categories.js';
import { safeFetchUrl } from '../security/ssrfGuard.js';

const execFileAsync = promisify(execFile);

const SECRET_RULES = [
  { id: 'google-api-key', label: 'Google / Gemini API key', regex: /\bAIza[0-9A-Za-z_-]{20,}\b/g },
  { id: 'aws-access-key', label: 'AWS Access Key ID', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { id: 'stripe-live-key', label: 'Stripe Live Secret Key', regex: /\bsk_live_[0-9A-Za-z]{16,}\b/g },
  { id: 'github-pat', label: 'GitHub Personal Access Token', regex: /\bgh[pousr]_[0-9A-Za-z]{20,}\b/g },
  { id: 'private-key', label: 'PEM Private Key', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  {
    id: 'db-url-cred',
    label: 'Database URI with embedded password',
    regex: /\b(?:postgres|postgresql|mysql|mongodb(?:\+srv)?):\/\/[^:\s]+:[^@\s${}<>]{6,}@[^\s'"]+/gi
  }
];

function maskMatch(raw = '') {
  const s = String(raw);
  if (s.length <= 10) return '****';
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

function scanSourceForPattern(files, regex, excludeTests = true) {
  const hits = [];
  for (const file of files) {
    if (excludeTests && /(tests?|__tests__|spec)\/|\.(test|spec)\./i.test(file.relPath)) continue;
    const lines = file.content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      regex.lastIndex = 0;
      if (regex.test(lines[i])) {
        hits.push({ file: file.relPath, line: i + 1, snippet: lines[i].trim().slice(0, 140) });
        if (hits.length >= 10) return hits;
      }
    }
  }
  return hits;
}

export async function runSecurityEngine(context, { fetchImpl = globalThis.fetch, lookupFn } = {}) {
  const checks = [];
  const discovery = context.artifacts?.websiteDiscovery;
  const repo = context.artifacts?.repoSummary;

  // 1. Live passive HTTP security header, cookie, and CORS checks
  if (discovery) {
    const h = discovery.headers || {};
    const requiredHeaders = ['content-security-policy', 'x-content-type-options', 'strict-transport-security', 'referrer-policy'];
    const presentHeaders = requiredHeaders.filter((k) => Boolean(h[k]));
    const frameSafe = Boolean(h['x-frame-options']) || /frame-ancestors/i.test(h['content-security-policy'] || '');
    const missing = requiredHeaders.filter((k) => !h[k]);
    if (!frameSafe) missing.push('x-frame-options / CSP frame-ancestors');

    checks.push({
      testId: 'SEC-HTTP-HEADERS',
      canonicalKey: 'http-security-headers',
      category: 'SECURITY',
      name: 'HTTP Security Headers (ASVS V14)',
      description: 'Inspects CSP, HSTS, X-Content-Type-Options, Referrer-Policy, and Clickjacking defense.',
      severity: 'Medium',
      weight: 2.5,
      status:
        missing.length === 0
          ? CHECK_STATUS.PASS
          : presentHeaders.length >= 2
            ? CHECK_STATUS.WARNING
            : CHECK_STATUS.FAIL,
      evidence: { present: presentHeaders, missing },
      remediation:
        missing.length > 0
          ? `Configure Helmet / reverse-proxy headers for: ${missing.join(', ')}.`
          : ''
    });

    const rawSetCookie = h['set-cookie'] || '';
    if (rawSetCookie) {
      const hasHttpOnly = /httponly/i.test(rawSetCookie);
      const hasSecure = /;\s*secure\b/i.test(rawSetCookie);
      const hasSameSite = /samesite=(strict|lax|none)/i.test(rawSetCookie);
      checks.push({
        testId: 'SEC-COOKIE-FLAGS',
        canonicalKey: 'cookie-security-flags',
        category: 'SECURITY',
        name: 'Session Cookie Security Flags (ASVS V3)',
        description: 'Checks Set-Cookie attributes for HttpOnly, Secure, and SameSite.',
        severity: 'High',
        weight: 2,
        status: hasHttpOnly && hasSecure && hasSameSite ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
        evidence: { hasHttpOnly, hasSecure, hasSameSite },
        remediation: 'Mark session cookies with HttpOnly, Secure, and SameSite=Lax or Strict.'
      });
    } else {
      checks.push({
        testId: 'SEC-COOKIE-FLAGS',
        canonicalKey: 'cookie-security-flags',
        category: 'SECURITY',
        name: 'Session Cookie Security Flags',
        severity: 'Low',
        weight: 1,
        status: CHECK_STATUS.NOT_APPLICABLE,
        evidence: 'Landing response did not set cookies.'
      });
    }

    const acao = h['access-control-allow-origin'] || '';
    const acac = h['access-control-allow-credentials'] || '';
    const riskyCors = acao.trim() === '*' && acac.toLowerCase() === 'true';
    checks.push({
      testId: 'SEC-LIVE-CORS',
      canonicalKey: 'cors-wildcard-credentials',
      category: 'SECURITY',
      name: 'CORS Origin & Credentials Policy',
      description: 'Verifies live CORS headers do not combine wildcard origins with credentials.',
      severity: 'High',
      weight: 2,
      status: riskyCors ? CHECK_STATUS.FAIL : CHECK_STATUS.PASS,
      evidence: { accessControlAllowOrigin: acao || 'absent', accessControlAllowCredentials: acac || 'absent' },
      remediation: riskyCors ? 'Restrict Access-Control-Allow-Origin to explicit trusted origins.' : ''
    });

    // Safe active sensitive-file exposure check ONLY when explicitly authorized
    if (context.options?.activeSecurityAuthorized) {
      const origin = new URL(discovery.finalUrl).origin;
      const exposed = [];
      for (const probePath of ['/.env', '/.git/HEAD']) {
        try {
          const res = await safeFetchUrl(`${origin}${probePath}`, {
            allowPrivateTargets: Boolean(context.options?.allowPrivateTargets),
            fetchImpl,
            lookupFn,
            timeoutMs: 6000,
            maxBytes: 16 * 1024,
            signal: context.signal
          });
          if (res.status === 200 && /(=|ref:\s*refs\/heads)/i.test(res.bodyText)) {
            exposed.push(probePath);
          }
        } catch {
          // Ignore unreachable probes
        }
      }
      checks.push({
        testId: 'SEC-EXPOSED-FILES',
        canonicalKey: 'exposed-env-git-files',
        category: 'SECURITY',
        name: 'Sensitive Metadata & Dotfile Exposure',
        description: 'Checks authorized live host for accidentally served .env or .git metadata.',
        severity: 'Critical',
        weight: 2.5,
        status: exposed.length === 0 ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
        evidence: { exposedPaths: exposed },
        remediation: exposed.length > 0 ? `Block public web access to ${exposed.join(', ')} immediately and rotate credentials.` : ''
      });
    } else {
      checks.push({
        testId: 'SEC-ACTIVE-SCAN-AUTH',
        canonicalKey: 'active-security-authorization',
        category: 'SECURITY',
        name: 'Active Live Exposure Probing',
        severity: 'Info',
        weight: 1,
        status: CHECK_STATUS.NOT_TESTED,
        evidence: 'Passive-only mode active; explicit activeSecurityAuthorized opt-in not enabled.'
      });
    }
  }

  // 2. Source Code Static Analysis (ASVS 5.0 rules + Secret scanning + Dependencies)
  if (repo?.files?.length) {
    const codeFiles = repo.files.filter((f) => /\.(js|mjs|cjs|jsx|ts|tsx|py|java|php|rb|go|json|env|yml|yaml)$/i.test(f.relPath));

    // Secret scan (masked evidence only)
    const secretHits = [];
    for (const file of codeFiles) {
      if (/(tests?|__tests__)\/|\.(test|spec)\./i.test(file.relPath)) continue;
      if (file.relPath.endsWith('.env.example')) continue;
      const lines = file.content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        for (const rule of SECRET_RULES) {
          rule.regex.lastIndex = 0;
          const m = rule.regex.exec(lines[i]);
          if (m && !/example|placeholder|your_|redact|<|>/i.test(lines[i])) {
            secretHits.push({
              rule: rule.id,
              label: rule.label,
              file: file.relPath,
              line: i + 1,
              masked: maskMatch(m[0])
            });
          }
        }
      }
    }

    checks.push({
      testId: 'SEC-HARDCODED-SECRETS',
      canonicalKey: 'hardcoded-secrets-scan',
      category: 'SECURITY',
      name: 'Secret & Credential Hygiene (ASVS V6)',
      description: 'Scans source files for hardcoded API keys, private keys, tokens, and DB passwords.',
      severity: 'Critical',
      weight: 3,
      status: secretHits.length === 0 ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
      evidence: { findingsCount: secretHits.length, findings: secretHits.slice(0, 10) },
      remediation:
        secretHits.length > 0
          ? 'Remove hardcoded credentials from source, move secrets to backend environment variables, and rotate exposed keys.'
          : ''
    });

    // SQL Injection sink patterns
    const sqliHits = scanSourceForPattern(
      codeFiles,
      /\.(query|execute|raw)\s*\(\s*(?:`[^`]*\$\{|['"][^'"]*['"]\s*\+)/i
    );
    checks.push({
      testId: 'SEC-SQLI-SINKS',
      canonicalKey: 'sqli-string-interpolation',
      category: 'SECURITY',
      name: 'SQL Injection Prevention (ASVS V5)',
      description: 'Detects unsafe string interpolation/concatenation inside raw SQL query calls.',
      severity: 'Critical',
      weight: 2.5,
      status: sqliHits.length === 0 ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
      evidence: { potentialSinks: sqliHits },
      remediation:
        sqliHits.length > 0
          ? 'Replace interpolated SQL strings with parameterized queries ($1, ?) or typed ORM query builders.'
          : ''
    });

    // XSS & dynamic code execution sinks
    const xssHits = scanSourceForPattern(
      codeFiles,
      /dangerouslySetInnerHTML\s*=|\.innerHTML\s*=|\bv-html\s*=|\beval\s*\(|new\s+Function\s*\(/
    );
    checks.push({
      testId: 'SEC-XSS-SINKS',
      canonicalKey: 'xss-dom-eval-sinks',
      category: 'SECURITY',
      name: 'Cross-Site Scripting & Code Eval Prevention',
      description: 'Scans for dangerouslySetInnerHTML, innerHTML, v-html, eval, and dynamic Function sinks.',
      severity: 'High',
      weight: 2,
      status: xssHits.length === 0 ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
      evidence: { potentialSinks: xssHits },
      remediation:
        xssHits.length > 0
          ? 'Sanitize untrusted HTML with DOMPurify and avoid eval()/new Function()/direct DOM HTML injection.'
          : ''
    });

    // SSRF & Path Traversal static sinks
    const traversalOrSsrfHits = scanSourceForPattern(
      codeFiles,
      /(?:readFile|readFileSync|createReadStream)\s*\([^)]*req\.(?:query|body|params)|(?:fetch|axios\.(?:get|post))\s*\(\s*req\.(?:query|body|params)/
    );
    checks.push({
      testId: 'SEC-SSRF-PATH-SINKS',
      canonicalKey: 'ssrf-path-traversal-sinks',
      category: 'SECURITY',
      name: 'SSRF & Path Traversal Protection',
      description: 'Detects unvalidated user input passed directly into filesystem reads or outbound HTTP calls.',
      severity: 'Critical',
      weight: 2,
      status: traversalOrSsrfHits.length === 0 ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
      evidence: { potentialSinks: traversalOrSsrfHits },
      remediation: 'Canonicalize file paths with root prefix assertions and validate outbound URLs against private IPs.'
    });

    // Auth & Password hashing checks
    const weakHashHits = scanSourceForPattern(
      codeFiles,
      /createHash\s*\(\s*['"](?:md5|sha1)['"]\s*\).*password|password.*createHash\s*\(\s*['"](?:md5|sha1)['"]\s*\)/i
    );
    const hasStrongAuth = codeFiles.some((f) =>
      /\b(scrypt|bcrypt|argon2|pbkdf2|jwt|jsonwebtoken|supabase\.auth|firebase.*auth|authenticate)\b/i.test(
        f.content
      )
    );
    checks.push({
      testId: 'SEC-AUTH-CRYPTO',
      canonicalKey: 'password-auth-strength',
      category: 'SECURITY',
      name: 'Authentication & Password Hashing Strength (ASVS V2)',
      description: 'Checks for weak MD5/SHA1 password hashes and presence of salted KDF or standard auth providers.',
      severity: 'High',
      weight: 2,
      status:
        weakHashHits.length > 0
          ? CHECK_STATUS.FAIL
          : hasStrongAuth
            ? CHECK_STATUS.PASS
            : CHECK_STATUS.WARNING,
      evidence: { weakHashHits, hasStrongAuthDetected: hasStrongAuth },
      remediation: 'Use Argon2id, bcrypt, or salted scrypt for password storage and constant-time comparison.'
    });

    // File Upload safety (if upload middleware detected)
    const uploadFiles = codeFiles.filter((f) => /\b(multer|busboy|formidable|uploadFile)\b/i.test(f.content));
    if (uploadFiles.length > 0) {
      const hasLimits = uploadFiles.some((f) => /\b(limits|fileSize|fileFilter|maxFileSize)\b/.test(f.content));
      checks.push({
        testId: 'SEC-FILE-UPLOAD',
        canonicalKey: 'file-upload-limits',
        category: 'SECURITY',
        name: 'File Upload Size & Type Restrictions',
        severity: 'High',
        weight: 1.5,
        status: hasLimits ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
        evidence: { uploadModules: uploadFiles.map((u) => u.relPath), hasLimits },
        remediation: hasLimits ? '' : 'Enforce strict file size limits, MIME/magic-byte allowlists, and safe storage paths.'
      });
    }

    // Dependency Audit via npm audit where package-lock.json exists in same directory
    const lockFiles = repo.files.filter((f) => f.relPath.endsWith('package-lock.json'));
    if (lockFiles.length > 0) {
      let totalHighOrCritical = 0;
      const auditDetails = [];
      let ranAny = false;

      for (const lf of lockFiles.slice(0, 3)) {
        const pkgDir = path.dirname(path.join(repo.rootDir, lf.relPath));
        try {
          await execFileAsync('npm', ['audit', '--omit=dev', '--json'], {
            cwd: pkgDir,
            timeout: 12000
          });
          ranAny = true;
          auditDetails.push({ path: lf.relPath, high: 0, critical: 0 });
        } catch (err) {
          if (err.stdout) {
            try {
              const parsed = JSON.parse(err.stdout);
              const v = parsed?.metadata?.vulnerabilities || {};
              const crit = Number(v.critical) || 0;
              const high = Number(v.high) || 0;
              totalHighOrCritical += crit + high;
              ranAny = true;
              auditDetails.push({ path: lf.relPath, high, critical: crit, moderate: Number(v.moderate) || 0 });
            } catch {
              // Ignore non-JSON error
            }
          }
        }
      }

      if (ranAny) {
        checks.push({
          testId: 'SEC-DEP-VULNS',
          canonicalKey: 'dependency-vulnerabilities',
          category: 'SECURITY',
          name: 'Dependency Vulnerability Audit',
          description: 'Runs npm audit against production dependency lockfiles.',
          severity: totalHighOrCritical > 0 ? 'High' : 'Low',
          weight: 2.5,
          status: totalHighOrCritical === 0 ? CHECK_STATUS.PASS : CHECK_STATUS.WARNING,
          evidence: { lockfilesScanned: auditDetails, highOrCriticalCount: totalHighOrCritical },
          remediation:
            totalHighOrCritical > 0
              ? 'Review reported npm advisories and upgrade vulnerable packages after compatibility testing.'
              : ''
        });
      }
    } else {
      checks.push({
        testId: 'SEC-DEP-VULNS',
        canonicalKey: 'dependency-vulnerabilities',
        category: 'SECURITY',
        name: 'Dependency Vulnerability Audit',
        severity: 'Medium',
        weight: 2,
        status: CHECK_STATUS.NOT_TESTED,
        evidence: 'No package-lock.json found (or non-Node registry without external scanner CLI).'
      });
    }
  }

  return { checks };
}
