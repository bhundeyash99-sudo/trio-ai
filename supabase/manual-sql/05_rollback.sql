-- ============================================================================
-- TRIO AI — Manual SQL 05: Non-Destructive Rollback Script
-- Run in: Supabase Dashboard -> SQL Editor ONLY if rolling back queue/RLS setup
-- Preserves all event rows, child records, encrypted API keys, and legacy quarantine data.
-- ============================================================================

BEGIN;

-- 1. Unschedule cron sweep safely even if pg_cron was never enabled
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'trio-agent-worker-sweep') THEN
      PERFORM cron.unschedule('trio-agent-worker-sweep');
    END IF;
  END IF;
END $$;

-- 2. Drop queue & rate-limit RPC wrappers
DROP FUNCTION IF EXISTS public.trio_enqueue_agent_stage(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.trio_claim_pipeline_stage(TEXT, TEXT, TEXT, INTEGER, TEXT, INTEGER);
DROP FUNCTION IF EXISTS public.trio_read_agent_stages(INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.trio_ack_agent_stage(BIGINT, BOOLEAN);
DROP FUNCTION IF EXISTS public.trio_recover_stalled_jobs();
DROP FUNCTION IF EXISTS public.trio_check_rate_limit(TEXT, TEXT, INTEGER, INTEGER);

-- 3. Drop RLS policies without deleting user tables or rows
DROP POLICY IF EXISTS events_select_own ON public.events;
DROP POLICY IF EXISTS events_insert_own ON public.events;
DROP POLICY IF EXISTS events_update_own ON public.events;
DROP POLICY IF EXISTS events_delete_own ON public.events;

DROP POLICY IF EXISTS checklist_select_own ON public.event_checklist_items;
DROP POLICY IF EXISTS checklist_insert_own ON public.event_checklist_items;
DROP POLICY IF EXISTS checklist_update_own ON public.event_checklist_items;
DROP POLICY IF EXISTS checklist_delete_own ON public.event_checklist_items;

DROP POLICY IF EXISTS logs_select_own ON public.event_execution_logs;
DROP POLICY IF EXISTS revisions_select_own ON public.event_revision_cycles;
DROP POLICY IF EXISTS jobs_select_own ON public.agent_pipeline_jobs;

DROP POLICY IF EXISTS ai_configs_select_own ON public.user_ai_configs;
DROP POLICY IF EXISTS ai_configs_update_own ON public.user_ai_configs;
DROP POLICY IF EXISTS legacy_quarantine_deny_all ON public.legacy_unowned_events;
DROP POLICY IF EXISTS rate_limits_deny_all ON public.api_rate_limits;

DROP FUNCTION IF EXISTS public.firebase_uid();

COMMIT;
