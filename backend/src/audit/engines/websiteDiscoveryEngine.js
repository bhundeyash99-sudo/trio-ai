import { CHECK_STATUS } from '../config/categories.js';
import { safeFetchUrl } from '../security/ssrfGuard.js';

export function detectStackFromLiveResponse(headers = {}, html = '', url = '') {
  const stack = new Set();
  const h = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v || '')])
  );
  const body = String(html || '');

  const poweredBy = (h['x-powered-by'] || '').toLowerCase();
  const server = (h['server'] || '').toLowerCase();

  if (poweredBy.includes('next.js') || body.includes('/_next/') || body.includes('__NEXT_DATA__')) {
    stack.add('Next.js');
    stack.add('React');
  } else if (body.includes('data-reactroot') || body.includes('__REACT_DEVTOOLS') || /react(-dom)?(\.production)?\.js/i.test(body)) {
    stack.add('React');
  }
  if (body.includes('data-v-') || body.includes('__VUE__') || body.includes('/assets/') && /vue/i.test(body)) {
    stack.add('Vue');
  }
  if (body.includes('ng-version') || body.includes('app-root')) {
    stack.add('Angular');
  }
  if (body.includes('svelte-') || body.includes('__sveltekit')) {
    stack.add('SvelteKit');
  }
  if (poweredBy.includes('express')) stack.add('Express.js');
  if (poweredBy.includes('php') || server.includes('php')) stack.add('PHP');
  if (poweredBy.includes('asp.net')) stack.add('ASP.NET');
  if (server.includes('cloudflare') || h['cf-ray']) stack.add('Cloudflare');
  if (h['x-vercel-id'] || server.includes('vercel')) stack.add('Vercel');
  if (h['x-nf-request-id'] || server.includes('netlify')) stack.add('Netlify');
  if (h['x-railway-request-id'] || /\.up\.railway\.app/i.test(url)) stack.add('Railway');
  if (/onrender\.com/i.test(url) || h['x-render-origin-server']) stack.add('Render');
  if (/supabase\.co|supabase\.in/i.test(body)) stack.add('Supabase');
  if (/firebaseapp\.com|firebasejs|googleapis\.com\/identitytoolkit/i.test(body)) stack.add('Firebase');
  if (/tailwindcss|tailwind/i.test(body)) stack.add('Tailwind CSS');

  return [...stack];
}

export function extractSameOriginLinks(html = '', baseUrl = '') {
  const links = new Set();
  const base = new URL(baseUrl);
  const hrefRegex = /<a\b[^>]*\bhref\s*=\s*["']([^"'#]+)["']/gi;
  let match;
  while ((match = hrefRegex.exec(html)) !== null) {
    const raw = match[1].trim();
    if (!raw || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('javascript:')) {
      continue;
    }
    try {
      const resolved = new URL(raw, base);
      if (resolved.origin === base.origin && resolved.pathname !== base.pathname) {
        links.add(resolved.toString());
      }
    } catch {
      // Ignore invalid relative URLs
    }
    if (links.size >= 10) break;
  }
  return [...links];
}

export function extractScriptAndStyleAssets(html = '', baseUrl = '') {
  const scripts = [];
  const styles = [];
  const images = [];

  const scriptRegex = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let m;
  while ((m = scriptRegex.exec(html)) !== null) {
    try {
      scripts.push({
        url: new URL(m[1].trim(), baseUrl).toString(),
        tag: m[0]
      });
    } catch {
      // Skip malformed asset URL
    }
  }

  const styleRegex = /<link\b[^>]*rel\s*=\s*["'][^"']*stylesheet[^"']*["'][^>]*>/gi;
  while ((m = styleRegex.exec(html)) !== null) {
    const hrefMatch = m[0].match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (hrefMatch) {
      try {
        styles.push({
          url: new URL(hrefMatch[1].trim(), baseUrl).toString(),
          tag: m[0]
        });
      } catch {
        // Skip malformed asset URL
      }
    }
  }

  const imgRegex = /<img\b[^>]*>/gi;
  while ((m = imgRegex.exec(html)) !== null) {
    images.push(m[0]);
  }

  return { scripts, styles, images };
}

export async function runWebsiteDiscoveryEngine(context, { fetchImpl = globalThis.fetch, lookupFn } = {}) {
  const { targetUrl, options, signal } = context;
  if (!targetUrl) {
    return { checks: [] };
  }

  const fetchOpts = {
    allowPrivateTargets: Boolean(options.allowPrivateTargets),
    fetchImpl,
    lookupFn,
    signal
  };

  const mainResp = await safeFetchUrl(targetUrl, fetchOpts);
  const techStack = detectStackFromLiveResponse(mainResp.headers, mainResp.bodyText, mainResp.finalUrl);
  const assets = extractScriptAndStyleAssets(mainResp.bodyText, mainResp.finalUrl);
  const internalLinks = extractSameOriginLinks(mainResp.bodyText, mainResp.finalUrl);

  // Sample up to 6 internal links + robots.txt + sitemap.xml safely
  const linkChecks = [];
  for (const link of internalLinks.slice(0, 6)) {
    try {
      const r = await safeFetchUrl(link, { ...fetchOpts, method: 'HEAD', timeoutMs: 7000 });
      linkChecks.push({ url: link, status: r.status, ok: r.status >= 200 && r.status < 400 });
    } catch (err) {
      linkChecks.push({ url: link, status: 0, ok: false, error: err.message });
    }
  }

  const origin = new URL(mainResp.finalUrl).origin;
  let robotsTxt = null;
  try {
    const r = await safeFetchUrl(`${origin}/robots.txt`, { ...fetchOpts, timeoutMs: 7000, maxBytes: 128 * 1024 });
    robotsTxt = { status: r.status, present: r.status === 200, length: r.bodyText.length, preview: r.bodyText.slice(0, 400) };
  } catch (err) {
    robotsTxt = { status: 0, present: false, error: err.message };
  }

  let sitemapXml = null;
  try {
    const s = await safeFetchUrl(`${origin}/sitemap.xml`, { ...fetchOpts, timeoutMs: 7000, maxBytes: 256 * 1024 });
    sitemapXml = {
      status: s.status,
      present: s.status === 200 && /<urlset|<sitemapindex/i.test(s.bodyText),
      length: s.bodyText.length
    };
  } catch (err) {
    sitemapXml = { status: 0, present: false, error: err.message };
  }

  const finalParsed = new URL(mainResp.finalUrl);
  const usesHttps = finalParsed.protocol === 'https:';
  const brokenLinks = linkChecks.filter((l) => !l.ok);

  const checks = [
    {
      testId: 'DISC-REACHABILITY',
      canonicalKey: 'live-url-reachability',
      category: 'RELIABILITY_LOAD',
      name: 'Public Website Reachability',
      description: 'Verifies target HTTP(S) endpoint responds cleanly without server 5xx errors.',
      severity: 'High',
      weight: 2,
      status: mainResp.status >= 200 && mainResp.status < 400 ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
      evidence: {
        finalUrl: mainResp.finalUrl,
        status: mainResp.status,
        ttfbMs: mainResp.ttfbMs,
        redirects: mainResp.redirectChain.length
      },
      remediation:
        mainResp.status >= 400
          ? 'Ensure the public landing URL returns HTTP 2xx/3xx cleanly without upstream server errors.'
          : ''
    },
    {
      testId: 'SEC-HTTPS-ENFORCED',
      canonicalKey: 'https-enforced',
      category: 'SECURITY',
      name: 'HTTPS Transport Encryption',
      description: 'Verifies the live website resolves and serves content over HTTPS.',
      severity: 'Critical',
      weight: 3,
      status: usesHttps ? CHECK_STATUS.PASS : CHECK_STATUS.FAIL,
      evidence: { finalUrl: mainResp.finalUrl, protocol: finalParsed.protocol },
      remediation: usesHttps
        ? ''
        : 'Enable TLS/HTTPS with valid certificates and permanently redirect all HTTP traffic to HTTPS.'
    },
    {
      testId: 'SEO-BROKEN-LINKS',
      canonicalKey: 'internal-broken-links',
      category: 'SEO_BEST_PRACTICES',
      name: 'Sampled Internal Links Health',
      description: 'Checks up to 6 discovered internal same-origin links for 4xx/5xx responses.',
      severity: 'Medium',
      weight: 1,
      status:
        linkChecks.length === 0
          ? CHECK_STATUS.NOT_TESTED
          : brokenLinks.length === 0
            ? CHECK_STATUS.PASS
            : CHECK_STATUS.WARNING,
      evidence: { sampled: linkChecks.length, broken: brokenLinks },
      remediation:
        brokenLinks.length > 0
          ? `Fix or redirect broken internal link(s): ${brokenLinks.map((b) => b.url).join(', ')}`
          : ''
    }
  ];

  return {
    techStack,
    checks,
    artifacts: {
      websiteDiscovery: {
        targetUrl,
        finalUrl: mainResp.finalUrl,
        status: mainResp.status,
        ttfbMs: mainResp.ttfbMs,
        htmlByteLength: mainResp.byteLength,
        redirectChain: mainResp.redirectChain,
        headers: mainResp.headers,
        html: mainResp.bodyText,
        assets,
        internalLinks,
        linkChecks,
        robotsTxt,
        sitemapXml,
        note:
          'Mode A observes publicly accessible HTTP responses, headers, DOM, and assets only; inaccessible backend code and internal DB configuration remain unverified.'
      }
    }
  };
}
