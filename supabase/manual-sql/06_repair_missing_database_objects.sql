-- ============================================================================
-- TRIO AI — Manual SQL 06: Repair Missing Functions, RLS Policies & Recovery Cron
-- Target Project Ref: knmciasoeehpssgmhwzd
-- Run in: Supabase Dashboard -> SQL Editor (as postgres / database owner)
--
-- Purpose:
--   Safely restores ONLY the missing database functions, RLS policies,
--   least-privilege client grants, and pg_cron recovery configuration
--   identified during live verification, WITHOUT touching existing tables,
--   indexes, triggers, pgmq queue, user data, or existing service_role grants.
--
-- IMPORTANT: Review before executing. Do NOT run 05_rollback.sql.
-- ============================================================================

-- ============================================================================
-- SECTION 1 (ATOMIC): Missing Functions, RLS Policies & Client Grants
-- ============================================================================
BEGIN;

-- 1.1 Rate-limit RPC (from 01_schema_and_tables.sql, required by _shared/supabaseAdmin.ts)
CREATE OR REPLACE FUNCTION public.trio_check_rate_limit(
  p_user_id TEXT,
  p_bucket TEXT,
  p_limit INTEGER,
  p_window_seconds INTEGER DEFAULT 900
)
RETURNS TABLE (allowed BOOLEAN, remaining INTEGER, reset_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_window_start TIMESTAMPTZ;
  v_count INTEGER;
BEGIN
  v_window_start := to_timestamp(floor(extract(epoch FROM NOW()) / p_window_seconds) * p_window_seconds);

  INSERT INTO public.api_rate_limits (user_id, bucket, window_start, request_count)
  VALUES (p_user_id, p_bucket, v_window_start, 1)
  ON CONFLICT (user_id, bucket, window_start) DO UPDATE
    SET request_count = public.api_rate_limits.request_count + 1
  RETURNING request_count INTO v_count;

  RETURN QUERY
  SELECT
    (v_count <= p_limit) AS allowed,
    GREATEST(0, p_limit - v_count) AS remaining,
    (v_window_start + make_interval(secs => p_window_seconds)) AS reset_at;
END;
$$;

REVOKE ALL ON FUNCTION public.trio_check_rate_limit(TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trio_check_rate_limit(TEXT, TEXT, INTEGER, INTEGER) TO service_role;

-- 1.2 Firebase UID helper (from 02_rls_and_firebase_auth.sql, used by RLS policies)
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

-- 1.3 Ensure RLS enabled & forced on all 8 tables (idempotent)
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

-- 1.4 Client-role least privilege grants (preserves existing service_role grants)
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

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.events,
  public.event_checklist_items
TO authenticated;

GRANT SELECT ON TABLE
  public.event_execution_logs,
  public.event_revision_cycles,
  public.agent_pipeline_jobs
TO authenticated;

REVOKE ALL ON TABLE public.user_ai_configs FROM authenticated;
GRANT SELECT (user_id, masked_key, connection_status, last_checked_at, last_error, default_model, agent_models, created_at, updated_at)
  ON public.user_ai_configs TO authenticated;
GRANT UPDATE (default_model, agent_models)
  ON public.user_ai_configs TO authenticated;

REVOKE ALL ON TABLE public.legacy_unowned_events, public.api_rate_limits FROM authenticated;

-- 1.5 Restore all 15 RLS Policies across all 8 application tables

-- Table 1: events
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

-- Table 2: event_checklist_items (enforces direct UID + parent event ownership)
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

-- Table 3: event_execution_logs (read-only for owner; worker writes via service_role)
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

-- Table 4: event_revision_cycles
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

-- Table 5: agent_pipeline_jobs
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

-- Table 6: user_ai_configs (encrypted_api_key column revoked from authenticated)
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

-- Tables 7 & 8: legacy_unowned_events and api_rate_limits (deny all client access)
DROP POLICY IF EXISTS legacy_quarantine_deny_all ON public.legacy_unowned_events;
CREATE POLICY legacy_quarantine_deny_all ON public.legacy_unowned_events
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS rate_limits_deny_all ON public.api_rate_limits;
CREATE POLICY rate_limits_deny_all ON public.api_rate_limits
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

-- 1.6 Ensure durable PGMQ queue `trio_agent_stages` exists (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pgmq.list_queues() WHERE queue_name = 'trio_agent_stages'
  ) THEN
    PERFORM pgmq.create('trio_agent_stages');
  END IF;
END $$;

-- 1.7 Restore all 5 PGMQ Pipeline & Recovery RPCs (from 03_queues_pgmq_and_cron.sql)
CREATE OR REPLACE FUNCTION public.trio_enqueue_agent_stage(
  p_job_id TEXT,
  p_event_id TEXT,
  p_user_id TEXT,
  p_stage TEXT,
  p_cycle INTEGER DEFAULT 0,
  p_delay_seconds INTEGER DEFAULT 0
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pgmq
AS $$
DECLARE
  v_msg_id BIGINT;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.agent_pipeline_jobs j
    JOIN public.events e ON e.id = j.event_id AND e.user_id = j.user_id
    WHERE j.id = p_job_id AND j.event_id = p_event_id AND j.user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Unauthorized queue enqueue: job/event ownership mismatch.';
  END IF;

  SELECT pgmq.send(
    queue_name => 'trio_agent_stages',
    msg => jsonb_build_object(
      'jobId', p_job_id,
      'eventId', p_event_id,
      'userId', p_user_id,
      'stage', p_stage,
      'cycle', p_cycle,
      'enqueuedAt', NOW()
    ),
    delay => p_delay_seconds
  ) INTO v_msg_id;

  UPDATE public.agent_pipeline_jobs
  SET last_msg_id = v_msg_id,
      current_stage = p_stage,
      cycle = p_cycle,
      worker_lock_id = NULL,
      stage_lease_until = NOW() + INTERVAL '90 seconds'
  WHERE id = p_job_id AND user_id = p_user_id;

  RETURN v_msg_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.trio_claim_pipeline_stage(
  p_job_id TEXT,
  p_user_id TEXT,
  p_stage TEXT,
  p_cycle INTEGER,
  p_lock_id TEXT,
  p_lease_seconds INTEGER DEFAULT 90
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.agent_pipeline_jobs
  SET worker_lock_id = p_lock_id,
      locked_at = NOW(),
      stage_lease_until = NOW() + make_interval(secs => p_lease_seconds)
  WHERE id = p_job_id
    AND user_id = p_user_id
    AND current_stage = p_stage
    AND cycle = p_cycle
    AND status IN ('queued', 'running')
    AND (
      worker_lock_id IS NULL
      OR stage_lease_until IS NULL
      OR stage_lease_until < NOW()
    );

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.trio_read_agent_stages(
  p_vt_seconds INTEGER DEFAULT 90,
  p_qty INTEGER DEFAULT 1
)
RETURNS TABLE (
  msg_id BIGINT,
  read_ct INTEGER,
  enqueued_at TIMESTAMPTZ,
  vt TIMESTAMPTZ,
  message JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pgmq
AS $$
BEGIN
  RETURN QUERY
  SELECT r.msg_id, r.read_ct, r.enqueued_at, r.vt, r.message
  FROM pgmq.read('trio_agent_stages', p_vt_seconds, p_qty) AS r;
END;
$$;

CREATE OR REPLACE FUNCTION public.trio_ack_agent_stage(
  p_msg_id BIGINT,
  p_archive BOOLEAN DEFAULT TRUE
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pgmq
AS $$
BEGIN
  IF p_archive THEN
    RETURN pgmq.archive('trio_agent_stages', p_msg_id);
  END IF;
  RETURN pgmq.delete('trio_agent_stages', p_msg_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.trio_recover_stalled_jobs()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pgmq
AS $$
DECLARE
  v_job RECORD;
  v_recovered INTEGER := 0;
BEGIN
  DELETE FROM public.api_rate_limits WHERE window_start < NOW() - INTERVAL '2 hours';

  FOR v_job IN
    SELECT id, event_id, user_id, current_stage, cycle, attempts, max_attempts, last_msg_id
    FROM public.agent_pipeline_jobs
    WHERE status IN ('queued', 'running')
      AND stage_lease_until IS NOT NULL
      AND stage_lease_until < NOW()
    ORDER BY updated_at ASC
    LIMIT 10
  LOOP
    IF v_job.attempts >= v_job.max_attempts THEN
      UPDATE public.agent_pipeline_jobs
      SET status = 'failed',
          current_stage = 'failed',
          worker_lock_id = NULL,
          stage_lease_until = NULL,
          last_error = jsonb_build_object(
            'code', 'STAGE_MAX_RETRIES_EXCEEDED',
            'message', 'Agent pipeline exceeded maximum recovery retries after worker lease expiry.'
          )
      WHERE id = v_job.id;

      IF v_job.last_msg_id IS NOT NULL THEN
        BEGIN
          PERFORM pgmq.archive('trio_agent_stages', v_job.last_msg_id);
        EXCEPTION WHEN OTHERS THEN
          NULL;
        END;
      END IF;

      UPDATE public.events
      SET pipeline_status = 'failed',
          error = jsonb_build_object(
            'code', 'STAGE_MAX_RETRIES_EXCEEDED',
            'message', 'Agent pipeline timed out across retries. Please revise or retry.'
          )
      WHERE id = v_job.event_id AND user_id = v_job.user_id;
    ELSE
      UPDATE public.agent_pipeline_jobs
      SET attempts = attempts + 1,
          worker_lock_id = NULL,
          stage_lease_until = NOW() + INTERVAL '90 seconds'
      WHERE id = v_job.id;

      PERFORM public.trio_enqueue_agent_stage(
        v_job.id, v_job.event_id, v_job.user_id, v_job.current_stage, v_job.cycle, 0
      );
      v_recovered := v_recovered + 1;
    END IF;
  END LOOP;

  RETURN v_recovered;
END;
$$;

REVOKE ALL ON FUNCTION
  public.trio_enqueue_agent_stage(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER),
  public.trio_claim_pipeline_stage(TEXT, TEXT, TEXT, INTEGER, TEXT, INTEGER),
  public.trio_read_agent_stages(INTEGER, INTEGER),
  public.trio_ack_agent_stage(BIGINT, BOOLEAN),
  public.trio_recover_stalled_jobs()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.trio_enqueue_agent_stage(TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER),
  public.trio_claim_pipeline_stage(TEXT, TEXT, TEXT, INTEGER, TEXT, INTEGER),
  public.trio_read_agent_stages(INTEGER, INTEGER),
  public.trio_ack_agent_stage(BIGINT, BOOLEAN),
  public.trio_recover_stalled_jobs()
TO service_role;

COMMIT;

-- ============================================================================
-- SECTION 2 (ATOMIC): Vault Validation, Recovery Dispatcher & pg_cron Schedule
-- Preserves existing `trio_worker_internal_secret`; creates `trio_project_url`
-- only if missing, validates exact URL and secret presence/length before
-- scheduling, wraps recovery + worker HTTP dispatch in one SECURITY DEFINER
-- function so dispatch never runs if recovery fails, and removes any stale
-- duplicate TRIO recovery cron jobs before scheduling `trio-agent-worker-sweep`.
-- ============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.trio_cron_recover_and_dispatch()
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, vault
AS $$
DECLARE
  v_recovered INTEGER;
  v_project_url TEXT;
  v_worker_secret TEXT;
  v_request_id BIGINT;
BEGIN
  -- 1. Recover stalled jobs first; any error aborts here and skips dispatch.
  v_recovered := public.trio_recover_stalled_jobs();

  -- 2. Read and validate Vault URL and worker internal secret at execution time.
  SELECT NULLIF(trim(decrypted_secret), '')
  INTO v_project_url
  FROM vault.decrypted_secrets
  WHERE name = 'trio_project_url'
  LIMIT 1;

  IF v_project_url IS DISTINCT FROM 'https://knmciasoeehpssgmhwzd.supabase.co' THEN
    RAISE EXCEPTION 'Vault secret `trio_project_url` (%) does not match https://knmciasoeehpssgmhwzd.supabase.co', COALESCE(v_project_url, '<NULL>');
  END IF;

  SELECT NULLIF(trim(decrypted_secret), '')
  INTO v_worker_secret
  FROM vault.decrypted_secrets
  WHERE name = 'trio_worker_internal_secret'
  LIMIT 1;

  IF v_worker_secret IS NULL OR char_length(v_worker_secret) < 24 THEN
    RAISE EXCEPTION 'Vault secret `trio_worker_internal_secret` is missing or weaker than 24 characters.';
  END IF;

  -- 3. Dispatch worker strictly using x-trio-worker-secret from Vault.
  SELECT net.http_post(
    url := v_project_url || '/functions/v1/agent-stage-worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-trio-worker-secret', v_worker_secret
    ),
    body := jsonb_build_object(
      'source', 'cron_sweep',
      'recovered', v_recovered
    )
  ) INTO v_request_id;

  RETURN v_request_id;
END;
$$;

REVOKE ALL ON FUNCTION public.trio_cron_recover_and_dispatch() FROM PUBLIC, anon, authenticated, service_role;

-- Validate / initialize Vault entries without overwriting existing secrets
DO $$
DECLARE
  v_url_exists BOOLEAN;
  v_existing_url TEXT;
  v_worker_secret TEXT;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM vault.secrets WHERE name = 'trio_project_url'
  ) INTO v_url_exists;

  IF NOT v_url_exists THEN
    PERFORM vault.create_secret('https://knmciasoeehpssgmhwzd.supabase.co', 'trio_project_url');
  ELSE
    SELECT NULLIF(trim(decrypted_secret), '')
    INTO v_existing_url
    FROM vault.decrypted_secrets
    WHERE name = 'trio_project_url'
    LIMIT 1;

    IF v_existing_url IS DISTINCT FROM 'https://knmciasoeehpssgmhwzd.supabase.co' THEN
      RAISE EXCEPTION 'Existing Vault secret `trio_project_url` (%) does not match https://knmciasoeehpssgmhwzd.supabase.co. Fix it in Vault before scheduling.', COALESCE(v_existing_url, '<EMPTY/NULL>');
    END IF;
  END IF;

  SELECT NULLIF(trim(decrypted_secret), '')
  INTO v_worker_secret
  FROM vault.decrypted_secrets
  WHERE name = 'trio_worker_internal_secret'
  LIMIT 1;

  IF v_worker_secret IS NULL OR char_length(v_worker_secret) < 24 THEN
    RAISE EXCEPTION 'Missing or weak Vault secret `trio_worker_internal_secret`. Store the exact >=24-char WORKER_INTERNAL_SECRET value in Vault first.';
  END IF;
END $$;

-- Idempotently remove any prior or differently named TRIO recovery/worker cron jobs
DO $$
DECLARE
  v_job RECORD;
BEGIN
  FOR v_job IN
    SELECT jobid
    FROM cron.job
    WHERE jobname = 'trio-agent-worker-sweep'
       OR command ILIKE '%trio_recover_stalled_jobs%'
       OR command ILIKE '%trio_cron_recover_and_dispatch%'
       OR command ILIKE '%agent-stage-worker%'
  LOOP
    PERFORM cron.unschedule(v_job.jobid);
  END LOOP;
END $$;

SELECT cron.schedule(
  'trio-agent-worker-sweep',
  '* * * * *',
  $$SELECT public.trio_cron_recover_and_dispatch();$$
);

COMMIT;

-- ============================================================================
-- SECTION 3 (READ-ONLY CHECKS): Verify Repaired Objects After Execution
-- ============================================================================
SELECT n.nspname AS schema_name, p.proname AS function_name, pg_get_function_identity_arguments(p.oid) AS args
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'firebase_uid',
    'trio_check_rate_limit',
    'trio_enqueue_agent_stage',
    'trio_claim_pipeline_stage',
    'trio_read_agent_stages',
    'trio_ack_agent_stage',
    'trio_recover_stalled_jobs',
    'trio_cron_recover_and_dispatch',
    'trio_set_updated_at'
  )
ORDER BY p.proname;

SELECT tablename, COUNT(*) AS policy_count
FROM pg_policies
WHERE schemaname = 'public'
GROUP BY tablename
ORDER BY tablename;

SELECT name, created_at, updated_at
FROM vault.secrets
WHERE name IN ('trio_project_url', 'trio_worker_internal_secret')
ORDER BY name;

SELECT name, decrypted_secret AS verified_project_url
FROM vault.decrypted_secrets
WHERE name = 'trio_project_url';

SELECT jobid, jobname, schedule, active, command
FROM cron.job
WHERE jobname = 'trio-agent-worker-sweep';
