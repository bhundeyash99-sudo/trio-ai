-- TRIO AI — Migration 002: Strict Row Level Security (RLS) for Firebase Third-Party Auth
-- Uses Firebase JWT subject claim (auth.jwt() ->> 'sub'), NEVER auth.uid() (which casts to UUID).

BEGIN;

-- Helper returning verified non-empty Firebase UID from JWT sub claim
CREATE OR REPLACE FUNCTION public.firebase_uid()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(trim(COALESCE(auth.jwt() ->> 'sub', '')), '');
$$;

REVOKE ALL ON FUNCTION public.firebase_uid() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.firebase_uid() TO authenticated;

-- Enable & Force RLS across EVERY user-owned and legacy table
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

-- Restrict base grants to authenticated Firebase role only (block anon completely)
REVOKE ALL ON TABLE
  public.events,
  public.event_checklist_items,
  public.event_execution_logs,
  public.event_revision_cycles,
  public.agent_pipeline_jobs,
  public.user_ai_configs,
  public.legacy_unowned_events
FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.events,
  public.event_checklist_items
TO authenticated;

GRANT SELECT ON TABLE
  public.event_execution_logs,
  public.event_revision_cycles,
  public.agent_pipeline_jobs
TO authenticated;

-- Never allow authenticated clients to read/write raw encrypted_api_key column directly
REVOKE ALL ON TABLE public.user_ai_configs FROM authenticated;
GRANT SELECT (user_id, masked_key, connection_status, last_checked_at, last_error, default_model, agent_models, created_at, updated_at)
  ON public.user_ai_configs TO authenticated;
GRANT UPDATE (default_model, agent_models)
  ON public.user_ai_configs TO authenticated;

-- 1. EVENTS RLS POLICIES
DROP POLICY IF EXISTS events_select_own ON public.events;
CREATE POLICY events_select_own ON public.events
  FOR SELECT TO authenticated
  USING (user_id = (auth.jwt() ->> 'sub'));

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
  USING (user_id = (auth.jwt() ->> 'sub'))
  WITH CHECK (
    public.firebase_uid() IS NOT NULL
    AND user_id = (auth.jwt() ->> 'sub')
  );

DROP POLICY IF EXISTS events_delete_own ON public.events;
CREATE POLICY events_delete_own ON public.events
  FOR DELETE TO authenticated
  USING (user_id = (auth.jwt() ->> 'sub'));

-- 2. CHECKLIST ITEMS RLS POLICIES (Direct UID + parent event ownership)
DROP POLICY IF EXISTS checklist_select_own ON public.event_checklist_items;
CREATE POLICY checklist_select_own ON public.event_checklist_items
  FOR SELECT TO authenticated
  USING (
    user_id = (auth.jwt() ->> 'sub')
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
    user_id = (auth.jwt() ->> 'sub')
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
    user_id = (auth.jwt() ->> 'sub')
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_checklist_items.event_id
        AND e.user_id = (auth.jwt() ->> 'sub')
    )
  );

-- 3. EXECUTION LOGS RLS POLICIES (Read-only for owner via parent event; written by backend/worker)
DROP POLICY IF EXISTS logs_select_own ON public.event_execution_logs;
CREATE POLICY logs_select_own ON public.event_execution_logs
  FOR SELECT TO authenticated
  USING (
    user_id = (auth.jwt() ->> 'sub')
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_execution_logs.event_id
        AND e.user_id = (auth.jwt() ->> 'sub')
    )
  );

-- 4. REVISION CYCLES RLS POLICIES (Read-only for owner via parent event)
DROP POLICY IF EXISTS revisions_select_own ON public.event_revision_cycles;
CREATE POLICY revisions_select_own ON public.event_revision_cycles
  FOR SELECT TO authenticated
  USING (
    user_id = (auth.jwt() ->> 'sub')
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_revision_cycles.event_id
        AND e.user_id = (auth.jwt() ->> 'sub')
    )
  );

-- 5. AGENT PIPELINE JOBS RLS POLICIES (Read-only for owner via parent event)
DROP POLICY IF EXISTS jobs_select_own ON public.agent_pipeline_jobs;
CREATE POLICY jobs_select_own ON public.agent_pipeline_jobs
  FOR SELECT TO authenticated
  USING (
    user_id = (auth.jwt() ->> 'sub')
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = agent_pipeline_jobs.event_id
        AND e.user_id = (auth.jwt() ->> 'sub')
    )
  );

-- 6. USER AI CONFIGS RLS POLICIES (Own row only; encrypted_api_key column revoked from authenticated)
DROP POLICY IF EXISTS ai_configs_select_own ON public.user_ai_configs;
CREATE POLICY ai_configs_select_own ON public.user_ai_configs
  FOR SELECT TO authenticated
  USING (user_id = (auth.jwt() ->> 'sub'));

DROP POLICY IF EXISTS ai_configs_update_own ON public.user_ai_configs;
CREATE POLICY ai_configs_update_own ON public.user_ai_configs
  FOR UPDATE TO authenticated
  USING (user_id = (auth.jwt() ->> 'sub'))
  WITH CHECK (user_id = (auth.jwt() ->> 'sub'));

-- 7. LEGACY QUARANTINE TABLE: Zero access for anon or authenticated users
DROP POLICY IF EXISTS legacy_quarantine_deny_all ON public.legacy_unowned_events;
CREATE POLICY legacy_quarantine_deny_all ON public.legacy_unowned_events
  FOR ALL TO authenticated
  USING (false)
  WITH CHECK (false);

COMMIT;
