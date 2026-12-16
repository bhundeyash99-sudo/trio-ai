import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createSupabaseAdminClient, getEnv } from '../_shared/supabaseAdmin.ts';
import { handleAgentWorkerRequest } from './handler.ts';

Deno.serve((req: Request) => {
  const supabaseUrl = getEnv('SUPABASE_URL');
  const workerSecret = getEnv('WORKER_INTERNAL_SECRET');

  return handleAgentWorkerRequest(req, {
    supabase: createSupabaseAdminClient(),
    encryptionSecret: getEnv('KEY_ENCRYPTION_SECRET'),
    workerSecret,
    triggerNextWorker: async (payload) => {
      if (!supabaseUrl || workerSecret.length < 24) return;
      const dispatch = fetch(`${supabaseUrl}/functions/v1/agent-stage-worker`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-trio-worker-secret': workerSecret
        },
        body: JSON.stringify(payload)
      }).catch(() => {});

      const rt = (
        globalThis as { EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void } }
      ).EdgeRuntime;
      if (typeof rt?.waitUntil === 'function') {
        rt.waitUntil(dispatch);
      } else {
        await dispatch;
      }
    }
  });
});
