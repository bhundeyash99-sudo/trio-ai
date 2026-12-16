import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createSupabaseAdminClient, getEnv } from '../_shared/supabaseAdmin.ts';
import { handleEventsRequest } from './handler.ts';

Deno.serve((req: Request) =>
  handleEventsRequest(req, {
    supabase: createSupabaseAdminClient(),
    firebaseProjectId: getEnv('FIREBASE_PROJECT_ID', 'trio-ai-8688e')
  })
);
