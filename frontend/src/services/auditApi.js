function resolveApiBase() {
  const viteApiUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_API_URL
      : '';
  const raw = (viteApiUrl || '').trim().replace(/\/+$/, '');
  if (!raw) return '/api';
  if (raw === '/api' || raw.endsWith('/api')) return raw;
  return `${raw}/api`;
}

const API_BASE = resolveApiBase();
const AUTH_STORAGE_KEY = 'trio_audit_auth_session';

export function getStoredAuditSession() {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveAuditSession(session) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    if (!session) window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
    else window.sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota issues
  }
}

async function auditRequest(path, options = {}) {
  const session = getStoredAuditSession();
  const token = options.token ?? session?.token;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 45000);
  const { signal: callerSignal, headers: customHeaders, token: _t, timeoutMs: _tm, ...rest } = options;

  const onAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(customHeaders || {})
      },
      signal: controller.signal
    });

    if (options.rawText) {
      const text = await res.text();
      if (!res.ok) throw new Error(text || `Request failed (${res.status})`);
      return text;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || data.message || `Request failed (${res.status})`);
      err.status = res.status;
      err.code = data.code || 'API_ERROR';
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timeout);
    if (callerSignal) callerSignal.removeEventListener('abort', onAbort);
  }
}

export const auditApi = {
  register: (payload) =>
    auditRequest('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    auditRequest('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  me: (opts) => auditRequest('/auth/me', opts),
  createAudit: (payload) =>
    auditRequest('/audits', { method: 'POST', body: JSON.stringify(payload) }),
  listAudits: (opts) => auditRequest('/audits', opts),
  getAudit: (id, opts) => auditRequest(`/audits/${id}`, opts),
  cancelAudit: (id) => auditRequest(`/audits/${id}/cancel`, { method: 'POST', body: '{}' }),
  compareAudits: (previousId, currentId) =>
    auditRequest(
      `/audits/compare?previousId=${encodeURIComponent(previousId)}&currentId=${encodeURIComponent(currentId)}`
    ),
  exportAuditText: (id, format) =>
    auditRequest(`/audits/${id}/export?format=${encodeURIComponent(format)}`, { rawText: true })
};
