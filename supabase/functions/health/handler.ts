import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import { DEFAULT_GEMINI_MODEL } from '../_shared/models.ts';

export async function handleHealthRequest(
  req: Request,
  { checkDb }: { checkDb: () => Promise<{ connected: boolean; error?: string }> }
): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method Not Allowed', code: 'METHOD_NOT_ALLOWED' }, 405);
  }

  try {
    const db = await checkDb();
    const healthy = db.connected !== false;
    return jsonResponse(
      {
        status: healthy ? 'ok' : 'degraded',
        service: 'TRIO AI Edge Backend',
        database: {
          mode: 'supabase-postgresql',
          connected: healthy,
          ...(db.error ? { error: db.error } : {})
        },
        geminiModel: DEFAULT_GEMINI_MODEL,
        timestamp: new Date().toISOString()
      },
      healthy ? 200 : 503
    );
  } catch (err) {
    return jsonResponse(
      {
        status: 'degraded',
        service: 'TRIO AI Edge Backend',
        database: {
          mode: 'supabase-postgresql',
          connected: false,
          error: (err as Error).message
        },
        geminiModel: DEFAULT_GEMINI_MODEL,
        timestamp: new Date().toISOString()
      },
      503
    );
  }
}
