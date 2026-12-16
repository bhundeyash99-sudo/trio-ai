import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createSupabaseAdminClient } from '../_shared/supabaseAdmin.ts';
import { handleHealthRequest } from './handler.ts';

Deno.serve((req: Request) =>
  handleHealthRequest(req, {
    checkDb: async () => {
      const supabase = createSupabaseAdminClient();
      const { error } = await supabase.from('events').select('id', { head: true, count: 'exact' });
      return error ? { connected: false, error: error.message } : { connected: true };
    }
  })
);
