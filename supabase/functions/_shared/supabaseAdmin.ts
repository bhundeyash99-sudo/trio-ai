import { createClient } from '@supabase/supabase-js';

export function getEnv(name: string, fallback = ''): string {
  const denoEnv = (globalThis as { Deno?: { env: { get: (k: string) => string | undefined } } })
    .Deno?.env;
  if (denoEnv) {
    return denoEnv.get(name)?.trim() || fallback;
  }
  return fallback;
}

export function createSupabaseAdminClient() {
  const url = getEnv('SUPABASE_URL');
  const serviceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
  }
  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
}

export async function checkRateLimit(
  supabase: { rpc: (fn: string, params: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> },
  userId: string,
  bucket: string,
  limit: number,
  windowSeconds = 900
): Promise<{ allowed: boolean; resetAt?: string }> {
  const { data, error } = await supabase.rpc('trio_check_rate_limit', {
    p_user_id: userId,
    p_bucket: bucket,
    p_limit: limit,
    p_window_seconds: windowSeconds
  });
  if (error || !Array.isArray(data) || data.length === 0) {
    // Fail open only if rate-limit RPC is temporarily unavailable, without bypassing ownership checks
    return { allowed: true };
  }
  const row = data[0] as { allowed: boolean; reset_at?: string };
  return {
    allowed: Boolean(row.allowed),
    resetAt: row.reset_at
  };
}
