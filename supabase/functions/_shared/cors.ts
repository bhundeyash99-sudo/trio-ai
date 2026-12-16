export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-idempotency-key, x-trio-worker-secret'
};

export function redactSecrets(text = ''): string {
  return String(text || '').replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
}

export function handleCorsPreflight(req: Request): Response | null {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  return null;
}

export function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders
    }
  });
}

export function errorResponse(
  message: string,
  status = 500,
  code = 'INTERNAL_ERROR',
  details?: unknown,
  extraHeaders: Record<string, string> = {}
): Response {
  return jsonResponse(
    {
      error: redactSecrets(message),
      code,
      ...(details !== undefined ? { details } : {})
    },
    status,
    extraHeaders
  );
}

export async function parseJsonBody(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (!text || !text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Request body must be a JSON object.');
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    const e = new Error(err instanceof Error ? err.message : 'Invalid JSON payload.');
    (e as Error & { statusCode?: number; code?: string }).statusCode = 400;
    (e as Error & { statusCode?: number; code?: string }).code = 'INVALID_JSON';
    throw e;
  }
}
