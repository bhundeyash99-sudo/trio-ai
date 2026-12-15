import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPrivateOrReservedIp,
  safeFetchUrl,
  validatePublicTargetUrl
} from '../src/audit/security/ssrfGuard.js';
import {
  detectStackFromLiveResponse,
  runWebsiteDiscoveryEngine
} from '../src/audit/engines/websiteDiscoveryEngine.js';
import { CHECK_STATUS } from '../src/audit/config/categories.js';

test('SSRF guard blocks loopback, private subnets, cloud metadata, unsafe schemes, and redirect rebinding', async () => {
  // IP helpers
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.20.30.40'), true);
  assert.equal(isPrivateOrReservedIp('172.16.0.1'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.50'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('fe80::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('93.184.216.34'), false);

  // Blocked schemes, credentials, and localhost hostname
  await assert.rejects(() => validatePublicTargetUrl('file:///etc/passwd'), { code: 'UNSAFE_URL_SCHEME' });
  await assert.rejects(() => validatePublicTargetUrl('https://user:pass@example.com'), {
    code: 'UNSAFE_URL_CREDENTIALS'
  });
  await assert.rejects(() => validatePublicTargetUrl('http://localhost:5000'), {
    code: 'SSRF_BLOCKED'
  });
  await assert.rejects(() => validatePublicTargetUrl('http://169.254.169.254/latest/meta-data/'), {
    code: 'SSRF_BLOCKED'
  });

  // DNS resolution returning private IP blocks public-looking domain
  await assert.rejects(
    () =>
      validatePublicTargetUrl('https://rebind.example.com', {
        lookupFn: async () => [{ address: '10.0.0.12', family: 4 }]
      }),
    { code: 'SSRF_BLOCKED' }
  );

  // Redirect to internal metadata endpoint must fail before connecting to second hop
  let fetchedUrls = [];
  await assert.rejects(
    () =>
      safeFetchUrl('https://public.example.com', {
        lookupFn: async (host) =>
          host === 'public.example.com' ? [{ address: '93.184.216.34', family: 4 }] : [],
        fetchImpl: async (url) => {
          fetchedUrls.push(url);
          return new Response(null, {
            status: 302,
            headers: { Location: 'http://169.254.169.254/latest/meta-data/' }
          });
        }
      }),
    { code: 'SSRF_BLOCKED' }
  );
  assert.deepEqual(fetchedUrls, ['https://public.example.com/']);
});

test('WebsiteDiscoveryEngine detects stack, crawls links, checks robots/sitemap, and enforces HTTPS check', async () => {
  const mockFetch = async (url) => {
    if (url === 'https://demo.example.com/') {
      const html = `<!doctype html><html><head><title>Demo</title></head><body>
        <div id="__next"></div><script src="/_next/static/app.js"></script>
        <a href="/pricing">Pricing</a><a href="/broken">Broken</a>
      </body></html>`;
      return new Response(html, {
        status: 200,
        headers: {
          'content-type': 'text/html',
          'x-vercel-id': 'iad1::123',
          'x-powered-by': 'Next.js'
        }
      });
    }
    if (url === 'https://demo.example.com/pricing') return new Response('', { status: 200 });
    if (url === 'https://demo.example.com/broken') return new Response('', { status: 404 });
    if (url === 'https://demo.example.com/robots.txt') return new Response('User-agent: *\nAllow: /', { status: 200 });
    if (url === 'https://demo.example.com/sitemap.xml') {
      return new Response('<urlset><url><loc>https://demo.example.com/</loc></url></urlset>', { status: 200 });
    }
    return new Response('', { status: 404 });
  };

  const result = await runWebsiteDiscoveryEngine(
    { targetUrl: 'https://demo.example.com/', options: {}, signal: null },
    {
      fetchImpl: mockFetch,
      lookupFn: async () => [{ address: '93.184.216.34', family: 4 }]
    }
  );

  assert.ok(result.techStack.includes('Next.js'));
  assert.ok(result.techStack.includes('Vercel'));
  assert.equal(result.artifacts.websiteDiscovery.robotsTxt.present, true);
  assert.equal(result.artifacts.websiteDiscovery.sitemapXml.present, true);
  const httpsCheck = result.checks.find((c) => c.testId === 'SEC-HTTPS-ENFORCED');
  assert.equal(httpsCheck.status, CHECK_STATUS.PASS);
  const linkCheck = result.checks.find((c) => c.testId === 'SEO-BROKEN-LINKS');
  assert.equal(linkCheck.status, CHECK_STATUS.WARNING);

  const stackPhp = detectStackFromLiveResponse({ 'x-powered-by': 'PHP/8.3' }, '', 'https://php.example.com');
  assert.ok(stackPhp.includes('PHP'));
});
