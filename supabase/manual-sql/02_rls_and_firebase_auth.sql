-- ============================================================================
-- TRIO AI — Manual SQL 02: Firebase Third-Party Auth & Strict Row Level Security
-- Run in: Supabase Dashboard -> SQL Editor (AFTER 01_schema_and_tables.sql)
-- Prerequisite: Enable Firebase Third-Party Auth in Supabase Dashboard
--               with Project ID: trio-ai-8688e
-- Expect: "Success. No rows returned"
-- ============================================================================

BEGIN;

-- Extract verified Firebase UID from JWT `sub` claim (TEXT, NEVER auth.uid() UUID)
CREATE OR REPLACE FUNCTION public.firebase_uid()
RETURNS TEXT
LANGUAGE sql
STABLE
SET search_path = public, auth
AS $$
  SELECT NULLIF(trim(COALESCE(auth.jwt() ->> 'sub', '')), '');
$$;

REVOKE ALL ON FUNCTION public.firebase_uid() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.firebase_uid() TO authenticated;

-- Enable & Force RLS across all user-owned, internal, and legacy tables
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_checklist_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_execution_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_execution_logs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_revision_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_revision_cycles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.agent_pipeline_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_pipeline_jobs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.user_ai_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_ai_configs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.legacy_unowned_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legacy_unowned_events FORCE ROW LEVEL SECURITY;

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_rate_limits FORCE ROW LEVEL SECURITY;

-- Revoke all access from anon role completely
REVOKE ALL ON TABLE
  public.events,
  public.event_checklist_items,
  public.event_execution_logs,
  public.event_revision_cycles,
  public.agent_pipeline_jobs,
  public.user_ai_configs,
  public.legacy_unowned_events,
  public.api_rate_limits
FROM anon;

-- Least-privilege table grants for authenticated Firebase users
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.events,
  public.event_checklist_items
TO authenticated;

GRANT SELECT ON TABLE
  public.event_execution_logs,
  public.event_revision_cycles,
  public.agent_pipeline_jobs
TO authenticated;

-- Never grant SELECT/UPDATE on encrypted_api_key to client roles
REVOKE ALL ON TABLE public.user_ai_configs FROM authenticated;
GRANT SELECT (user_id, masked_key, connection_status, last_checked_at, last_error, default_model, agent_models, created_at, updated_at)
  ON public.user_ai_configs TO authenticated;
GRANT UPDATE (default_model, agent_models)
  ON public.user_ai_configs TO authenticated;

REVOKE ALL ON TABLE public.legacy_unowned_events, public.api_rate_limits FROM authenticated;

-- 1. EVENTS RLS
DROP POLICY IF EXISTS events_select_own ON public.events;
CREATE POLICY events_select_own ON public.events
  FOR SELECT TO authenticated
  USING (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
  );

DROP POLICY IF EXISTS events_insert_own ON public.events;
CREATE POLICY events_insert_own ON public.events
  FOR INSERT TO authenticated
  WITH CHECK (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
  );

DROP POLICY IF EXISTS events_update_own ON public.events;
CREATE POLICY events_update_own ON public.events
  FOR UPDATE TO authenticated
  USING (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
  )
  WITH CHECK (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
  );

DROP POLICY IF EXISTS events_delete_own ON public.events;
CREATE POLICY events_delete_own ON public.events
  FOR DELETE TO authenticated
  USING (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
  );

-- 2. CHECKLIST ITEMS RLS (Enforced by direct UID AND parent event ownership)
DROP POLICY IF EXISTS checklist_select_own ON public.event_checklist_items;
CREATE POLICY checklist_select_own ON public.event_checklist_items
  FOR SELECT TO authenticated
  USING (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_checklist_items.event_id
        AND e.user_id = (auth.jwt() ->> 'sub')
    )
  );

DROP POLICY IF EXISTS checklist_insert_own ON public.event_checklist_items;
CREATE POLICY checklist_insert_own ON public.event_checklist_items
  FOR INSERT TO authenticated
  WITH CHECK (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_checklist_items.event_id
        AND e.user_id = (auth.jwt() ->> 'sub')
    )
  );

DROP POLICY IF EXISTS checklist_update_own ON public.event_checklist_items;
CREATE POLICY checklist_update_own ON public.event_checklist_items
  FOR UPDATE TO authenticated
  USING (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_checklist_items.event_id
        AND e.user_id = (auth.jwt() ->> 'sub')
    )
  )
  WITH CHECK (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_checklist_items.event_id
        AND e.user_id = (auth.jwt() ->> 'sub')
    )
  );

DROP POLICY IF EXISTS checklist_delete_own ON public.event_checklist_items;
CREATE POLICY checklist_delete_own ON public.event_checklist_items
  FOR DELETE TO authenticated
  USING (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_checklist_items.event_id
        AND e.user_id = (auth.jwt() ->> 'sub')
    )
  );

-- 3. EXECUTION LOGS RLS (Read-only for owner via parent event; Edge Worker writes via service_role)
DROP POLICY IF EXISTS logs_select_own ON public.event_execution_logs;
CREATE POLICY logs_select_own ON public.event_execution_logs
  FOR SELECT TO authenticated
  USING (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_execution_logs.event_id
        AND e.user_id = (auth.jwt() ->> 'sub')
    )
  );

-- 4. REVISION CYCLES RLS
DROP POLICY IF EXISTS revisions_select_own ON public.event_revision_cycles;
CREATE POLICY revisions_select_own ON public.event_revision_cycles
  FOR SELECT TO authenticated
  USING (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_revision_cycles.event_id
        AND e.user_id = (auth.jwt() ->> 'sub')
    )
  );

-- 5. PIPELINE JOBS RLS
DROP POLICY IF EXISTS jobs_select_own ON public.agent_pipeline_jobs;
CREATE POLICY jobs_select_own ON public.agent_pipeline_jobs
  FOR SELECT TO authenticated
  USING (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = agent_pipeline_jobs.event_id
        AND e.user_id = (auth.jwt() ->> 'sub')
    )
  );

-- 6. USER AI CONFIGS RLS (encrypted_api_key column revoked from authenticated)
DROP POLICY IF EXISTS ai_configs_select_own ON public.user_ai_configs;
CREATE POLICY ai_configs_select_own ON public.user_ai_configs
  FOR SELECT TO authenticated
  USING (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
  );

DROP POLICY IF EXISTS ai_configs_update_own ON public.user_ai_configs;
CREATE POLICY ai_configs_update_own ON public.user_ai_configs
  FOR UPDATE TO authenticated
  USING (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
  )
  WITH CHECK (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
  );

-- 7. LEGACY QUARANTINE & RATE LIMIT TABLES: Deny all authenticated/anon client access
DROP POLICY IF EXISTS legacy_quarantine_deny_all ON public.legacy_unowned_events;
CREATE POLICY legacy_quarantine_deny_all ON public.legacy_unowned_events
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS rate_limits_deny_all ON public.api_rate_limits;
CREATE POLICY rate_limits_deny_all ON public.api_rate_limits
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

COMMIT;
