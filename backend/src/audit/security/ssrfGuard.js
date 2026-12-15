import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254'
]);

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) {
    return null;
  }
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function inCidr4(ipInt, networkStr, prefixLen) {
  const netInt = ipv4ToInt(networkStr);
  if (ipInt === null || netInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (0xffffffff << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (netInt & mask);
}

export function isPrivateOrReservedIp(rawIp) {
  const ip = String(rawIp || '').trim().toLowerCase();
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (ip.startsWith('::ffff:')) {
    const rest = ip.slice(7);
    if (net.isIPv4(rest)) return isPrivateOrReservedIp(rest);
    const hexMatch = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isPrivateOrReservedIp(dotted);
    }
  }

  if (net.isIPv4(ip)) {
    const n = ipv4ToInt(ip);
    if (n === null) return true;
    return (
      inCidr4(n, '0.0.0.0', 8) || // Current network
      inCidr4(n, '10.0.0.0', 8) || // RFC1918 private
      inCidr4(n, '100.64.0.0', 10) || // CGNAT
      inCidr4(n, '127.0.0.0', 8) || // Loopback
      inCidr4(n, '169.254.0.0', 16) || // Link-local & cloud metadata (AWS/GCP/Azure)
      inCidr4(n, '172.16.0.0', 12) || // RFC1918 private
      inCidr4(n, '192.0.0.0', 24) || // IETF protocol assignments
      inCidr4(n, '192.0.2.0', 24) || // TEST-NET-1
      inCidr4(n, '192.168.0.0', 16) || // RFC1918 private
      inCidr4(n, '198.18.0.0', 15) || // Benchmarking
      inCidr4(n, '198.51.100.0', 24) || // TEST-NET-2
      inCidr4(n, '203.0.113.0', 24) || // TEST-NET-3
      inCidr4(n, '224.0.0.0', 4) || // Multicast
      inCidr4(n, '240.0.0.0', 4) // Reserved / Broadcast
    );
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (ip.startsWith('fc') || ip.startsWith('fd')) {
      return true; // fc00::/7 ULA private
    }
    if (ip.startsWith('ff')) {
      return true; // ff00::/8 multicast
    }
    return false;
  }

  return true;
}

export async function validatePublicTargetUrl(
  rawUrl,
  {
    allowPrivateTargets = false,
    lookupFn = (host) => dns.lookup(host, { all: true, verbatim: true })
  } = {}
) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    const err = new Error('Target URL must be a valid absolute http(s) URL.');
    err.code = 'INVALID_TARGET_URL';
    err.statusCode = 400;
    throw err;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    const err = new Error(`Unsupported URL scheme "${parsed.protocol}". Only http and https are allowed.`);
    err.code = 'UNSAFE_URL_SCHEME';
    err.statusCode = 400;
    throw err;
  }

  if (parsed.username || parsed.password) {
    const err = new Error('Target URLs containing embedded credentials are not permitted.');
    err.code = 'UNSAFE_URL_CREDENTIALS';
    err.statusCode = 400;
    throw err;
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    const err = new Error('Target URL hostname is empty.');
    err.code = 'INVALID_TARGET_URL';
    err.statusCode = 400;
    throw err;
  }

  if (!allowPrivateTargets) {
    if (
      BLOCKED_HOSTNAMES.has(hostname) ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.arpa')
    ) {
      const err = new Error(`Blocked internal/private hostname: ${hostname}`);
      err.code = 'SSRF_BLOCKED';
      err.statusCode = 403;
      throw err;
    }

    if (net.isIP(hostname)) {
      if (isPrivateOrReservedIp(hostname)) {
        const err = new Error(`Blocked private or reserved IP address: ${hostname}`);
        err.code = 'SSRF_BLOCKED';
        err.statusCode = 403;
        throw err;
      }
      return { url: parsed.toString(), hostname, resolvedIps: [hostname] };
    }

    let records;
    try {
      records = await lookupFn(hostname);
    } catch {
      const err = new Error(`Could not resolve hostname: ${hostname}`);
      err.code = 'DNS_RESOLUTION_FAILED';
      err.statusCode = 422;
      throw err;
    }

    const ips = (records || []).map((r) => r.address).filter(Boolean);
    if (ips.length === 0) {
      const err = new Error(`DNS returned no addresses for hostname: ${hostname}`);
      err.code = 'DNS_RESOLUTION_FAILED';
      err.statusCode = 422;
      throw err;
    }

    for (const ip of ips) {
      if (isPrivateOrReservedIp(ip)) {
        const err = new Error(`Blocked SSRF: ${hostname} resolved to private/reserved IP ${ip}.`);
        err.code = 'SSRF_BLOCKED';
        err.statusCode = 403;
        throw err;
      }
    }

    return { url: parsed.toString(), hostname, resolvedIps: ips };
  }

  return { url: parsed.toString(), hostname, resolvedIps: [] };
}

/**
 * Safe HTTP fetch wrapper that validates every hop manually against SSRF before connecting
 * and enforces bounded timeouts and response body byte caps.
 */
export async function safeFetchUrl(
  rawUrl,
  {
    method = 'GET',
    headers = {},
    maxRedirects = 4,
    timeoutMs = 15000,
    maxBytes = 3 * 1024 * 1024,
    allowPrivateTargets = false,
    lookupFn,
    fetchImpl = globalThis.fetch,
    signal
  } = {}
) {
  let currentUrl = rawUrl;
  const redirectChain = [];

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const validated = await validatePublicTargetUrl(currentUrl, { allowPrivateTargets, lookupFn });
    const dialUrl = validated.url;

    const hopController = new AbortController();
    const onParentAbort = () => hopController.abort(signal.reason);
    if (signal) {
      if (signal.aborted) throw signal.reason || new Error('Aborted');
      signal.addEventListener('abort', onParentAbort, { once: true });
    }
    const timer = setTimeout(() => hopController.abort(new Error('HTTP fetch timeout')), timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();

    let response;
    const startMs = performance.now();
    try {
      response = await fetchImpl(dialUrl, {
        method,
        headers: {
          'User-Agent': 'TRIO-AI-Audit-Scanner/1.0 (+safe-passive)',
          ...headers
        },
        redirect: 'manual',
        signal: hopController.signal
      });
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onParentAbort);
    }

    const ttfbMs = Math.round((performance.now() - startMs) * 100) / 100;

    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get('location');
      if (!loc) {
        return {
          finalUrl: currentUrl,
          redirectChain,
          status: response.status,
          headers: Object.fromEntries(response.headers.entries()),
          bodyText: '',
          byteLength: 0,
          ttfbMs
        };
      }
      const nextUrl = new URL(loc, currentUrl).toString();
      redirectChain.push({ from: currentUrl, to: nextUrl, status: response.status });
      currentUrl = nextUrl;
      continue;
    }

    // Stream bounded body bytes
    let totalBytes = 0;
    const chunks = [];
    if (method !== 'HEAD' && response.body) {
      const reader = response.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel();
            chunks.push(value.subarray(0, Math.max(0, value.byteLength - (totalBytes - maxBytes))));
            totalBytes = maxBytes;
            break;
          }
          chunks.push(value);
        }
      } catch {
        // Fallback if stream fails mid-read
      }
    }

    const combined = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    const bodyText = combined.toString('utf-8');
    const respHeaders = {};
    response.headers.forEach((v, k) => {
      respHeaders[k.toLowerCase()] = v;
    });

    return {
      finalUrl: currentUrl,
      redirectChain,
      status: response.status,
      headers: respHeaders,
      bodyText,
      byteLength: totalBytes || combined.byteLength,
      ttfbMs,
      truncated: totalBytes >= maxBytes
    };
  }

  const err = new Error(`Too many redirects (>${maxRedirects}) while fetching target URL.`);
  err.code = 'TOO_MANY_REDIRECTS';
  err.statusCode = 400;
  throw err;
}
