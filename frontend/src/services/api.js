function readViteEnv(name) {
  return typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env[name] || '').trim()
    : '';
}

function resolveApiBase() {
  const raw = readViteEnv('VITE_API_URL').replace(/\/+$/, '');
  if (!raw) return '/api';
  if (raw === '/api' || raw.endsWith('/api')) return raw;
  return `${raw}/api`;
}

export function buildRequestUrl(
  path,
  {
    supabaseFunctionsUrl = readViteEnv('VITE_SUPABASE_FUNCTIONS_URL'),
    apiBase = API_BASE
  } = {}
) {
  const fnBase = (supabaseFunctionsUrl || '').trim().replace(/\/+$/, '');
  if (!fnBase) {
    return `${apiBase}${path}`;
  }

  if (path === '/health') return `${fnBase}/health`;
  if (path.startsWith('/ai/')) {
    return `${fnBase}/ai-config/${path.slice('/ai/'.length)}`;
  }
  if (path === '/events/generate') {
    return `${fnBase}/events-pipeline-start/generate`;
  }
  const reviseMatch = path.match(/^\/events\/([^/]+)\/revise$/);
  if (reviseMatch) {
    return `${fnBase}/events-pipeline-start/revise/${reviseMatch[1]}`;
  }
  const selectMatch = path.match(/^\/events\/([^/]+)\/schedule\/select$/);
  if (selectMatch) {
    return `${fnBase}/events-schedule-select/${selectMatch[1]}`;
  }
  return `${fnBase}${path}`;
}

const API_BASE = resolveApiBase();

const inFlightGets = new Map();
const getCache = new Map();
const DEFAULT_GET_CACHE_TTL_MS = 1000;
let authTokenProvider = null;
let cacheEpoch = 0;

function invalidateEventCache(pathPrefix = '/events') {
  for (const key of getCache.keys()) {
    if (key.startsWith(pathPrefix)) {
      getCache.delete(key);
    }
  }
}

function withCallerSignal(promise, callerSignal) {
  if (!callerSignal) return promise;
  if (callerSignal.aborted) {
    const abortErr = new DOMException('Request aborted', 'AbortError');
    return Promise.reject(abortErr);
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Request aborted', 'AbortError'));
    callerSignal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        callerSignal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        callerSignal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

async function executeFetch(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 60000);
  const { headers: customHeaders, timeoutMs, signal: callerSignal, bypassCache, cacheTtlMs, ...restOptions } =
    options;

  const onCallerAbort = () => controller.abort();
  if (callerSignal && !options._shared) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener('abort', onCallerAbort, { once: true });
  }

  try {
    let authHeader = {};
    if (authTokenProvider && !customHeaders?.Authorization && !customHeaders?.authorization) {
      const token = await authTokenProvider();
      if (token) {
        authHeader = { Authorization: `Bearer ${token}` };
      }
    }

    const supabaseAnonKey = readViteEnv('VITE_SUPABASE_ANON_KEY');
    const supabaseGatewayHeaders =
      readViteEnv('VITE_SUPABASE_FUNCTIONS_URL') && supabaseAnonKey
        ? { apikey: supabaseAnonKey }
        : {};

    const res = await fetch(buildRequestUrl(path), {
      ...restOptions,
      headers: {
        'Content-Type': 'application/json',
        ...supabaseGatewayHeaders,
        ...authHeader,
        ...(customHeaders || {})
      },
      signal: controller.signal
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = new Error(
        data.message || data.error || `Request failed with status ${res.status}`
      );
      error.code = data.code || 'API_ERROR';
      error.status = res.status;
      error.details = data.details;
      error.data = data;

      const retryAfter = res.headers.get('Retry-After') || res.headers.get('RateLimit-Reset');
      if (retryAfter) {
        const parsed = Number(retryAfter);
        if (Number.isFinite(parsed) && parsed > 0) {
          error.retryAfterSeconds = parsed;
        }
      }
      throw error;
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      if (callerSignal?.aborted) {
        throw err;
      }
      const timeoutErr = new Error('Request timed out. Please verify backend availability.');
      timeoutErr.code = 'REQUEST_TIMEOUT';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timeout);
    if (callerSignal && !options._shared) {
      callerSignal.removeEventListener('abort', onCallerAbort);
    }
  }
}

async function request(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const requestEpoch = cacheEpoch;

  if (method !== 'GET') {
    if (path.startsWith('/events')) invalidateEventCache('/events');
    if (path.startsWith('/ai')) invalidateEventCache('/ai');
    const result = await executeFetch(path, options);
    if (requestEpoch !== cacheEpoch) {
      throw new DOMException('Session changed during request', 'AbortError');
    }
    return result;
  }

  const ttl = options.cacheTtlMs ?? DEFAULT_GET_CACHE_TTL_MS;
  if (!options.bypassCache && ttl > 0) {
    const cached = getCache.get(path);
    if (cached && Date.now() - cached.ts < ttl) {
      return withCallerSignal(Promise.resolve(cached.data), options.signal);
    }
  }

  if (inFlightGets.has(path)) {
    return withCallerSignal(inFlightGets.get(path), options.signal);
  }

  const sharedPromise = executeFetch(path, { ...options, _shared: true })
    .then((data) => {
      if (requestEpoch !== cacheEpoch) {
        throw new DOMException('Session changed during request', 'AbortError');
      }
      if (ttl > 0) {
        getCache.set(path, { ts: Date.now(), data });
      }
      return data;
    })
    .finally(() => {
      inFlightGets.delete(path);
    });

  inFlightGets.set(path, sharedPromise);
  return withCallerSignal(sharedPromise, options.signal);
}

export const api = {
  setAuthTokenProvider: (provider) => {
    authTokenProvider = typeof provider === 'function' ? provider : null;
  },
  clearCache: () => {
    cacheEpoch += 1;
    getCache.clear();
    inFlightGets.clear();
  },
  getHealth: (opts) => request('/health', opts),
  getAiStatus: (opts) => request('/ai/status', { bypassCache: true, ...opts }),
  testAiConnection: (apiKey, model) =>
    request('/ai/test', {
      method: 'POST',
      body: JSON.stringify({
        ...(apiKey ? { apiKey } : {}),
        ...(model ? { model } : {})
      })
    }),
  saveAiKey: (apiKey, model) =>
    request('/ai/key', {
      method: 'POST',
      body: JSON.stringify({ apiKey, ...(model ? { model } : {}) })
    }),
  updateAiModels: (payload) =>
    request('/ai/models', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  removeAiKey: () =>
    request('/ai/key', {
      method: 'DELETE'
    }),
  listEvents: (opts) => request('/events', opts),
  getEvent: (id, opts) => request(`/events/${id}`, opts),
  deleteEvent: (id) => request(`/events/${id}`, { method: 'DELETE' }),
  generateEvent: (input, idempotencyKey) =>
    request('/events/generate', {
      method: 'POST',
      headers: idempotencyKey ? { 'x-idempotency-key': idempotencyKey } : {},
      body: JSON.stringify({ input })
    }),
  getEventAgents: (id, opts) =>
    request(`/events/${id}/agents`, { cacheTtlMs: 1000, ...opts }),
  reviseEvent: (id, payload) =>
    request(`/events/${id}/revise`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  selectSchedule: (id, option) =>
    request(`/events/${id}/schedule/select`, {
      method: 'POST',
      body: JSON.stringify({ option })
    }),
  updateChecklist: (id, payload) =>
    request(`/events/${id}/checklist`, {
      method: 'POST',
      body: JSON.stringify(payload)
    })
};
