import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createSupabaseAdminClient, getEnv } from '../_shared/supabaseAdmin.ts';
import { handleAiConfigRequest } from './handler.ts';

Deno.serve((req: Request) =>
  handleAiConfigRequest(req, {
    supabase: createSupabaseAdminClient(),
    encryptionSecret: getEnv('KEY_ENCRYPTION_SECRET'),
    firebaseProjectId: getEnv('FIREBASE_PROJECT_ID', 'trio-ai-8688e')
  })
);
