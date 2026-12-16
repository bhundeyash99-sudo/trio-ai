import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createSupabaseAdminClient, getEnv } from '../_shared/supabaseAdmin.ts';
import { handleScheduleSelectRequest } from './handler.ts';

Deno.serve((req: Request) =>
  handleScheduleSelectRequest(req, {
    supabase: createSupabaseAdminClient(),
    firebaseProjectId: getEnv('FIREBASE_PROJECT_ID', 'trio-ai-8688e')
  })
);
