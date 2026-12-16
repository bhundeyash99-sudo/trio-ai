-- ============================================================================
-- TRIO AI — Manual SQL 03: Supabase Queues (pgmq), Recovery Functions, and pg_cron + pg_net
-- Run in: Supabase Dashboard -> SQL Editor (AFTER 02_rls_and_firebase_auth.sql)
--
-- IMPORTANT MANUAL PREREQUISITES BEFORE EXECUTING PART B (Vault + Cron):
--   1. In Supabase Dashboard -> Database -> Extensions, verify `pgmq`, `pg_cron`,
--      and `pg_net` can be enabled (or execute the CREATE EXTENSION statements below).
--   2. Store your project URL and internal worker secret in Supabase Vault
--      (replace placeholders BEFORE running the vault.create_secret lines!).
-- ============================================================================

-- PART A: Enable Extensions & Create Durable Queue (pgmq)
CREATE EXTENSION IF NOT EXISTS pgmq;
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pgmq.list_queues() WHERE queue_name = 'trio_agent_stages'
  ) THEN
    PERFORM pgmq.create('trio_agent_stages');
  END IF;
END $$;

-- Queue Helper RPCs restricted strictly to service_role (Edge Functions only)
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
  -- Verify job and event ownership match before enqueuing any stage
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

-- Atomic stage lock claim (only ONE worker may claim a stage until lease expires)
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

-- Re-enqueue stalled jobs whose Edge Function lease expired before completing cleanly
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
  -- Prune expired rate-limit windows to prevent unbounded growth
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

-- ============================================================================
-- PART B: Vault Secrets + 1-Minute Recovery & Queue Sweep Cron
-- Replace '<YOUR_PROJECT_REF>' and '<GENERATE_LONG_RANDOM_SECRET>' before running!
-- Use the SAME worker_internal_secret value as Edge Function secret WORKER_INTERNAL_SECRET.
-- ============================================================================

/*
SELECT vault.create_secret('https://<YOUR_PROJECT_REF>.supabase.co', 'trio_project_url');
SELECT vault.create_secret('<GENERATE_LONG_RANDOM_SECRET>', 'trio_worker_internal_secret');

SELECT cron.unschedule('trio-agent-worker-sweep')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'trio-agent-worker-sweep');

SELECT cron.schedule(
  'trio-agent-worker-sweep',
  '* * * * *',
  $$
  SELECT public.trio_recover_stalled_jobs();
  SELECT
    net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'trio_project_url') || '/functions/v1/agent-stage-worker',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-trio-worker-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'trio_worker_internal_secret')
      ),
      body := jsonb_build_object('source', 'cron_sweep')
    ) AS request_id;
  $$
);
*/
