-- ============================================================================
-- TRIO AI — Manual SQL 01: Core Schema, Extensions, Indexes, and Triggers
-- Run in: Supabase Dashboard -> SQL Editor
-- Safe & Idempotent: Preserves all existing tables and user records.
-- Expect: "Success. No rows returned"
-- ============================================================================

BEGIN;

-- Note: Built-in gen_random_uuid() (PG14+) is used; no pgcrypto extension required.

-- 1. Events Table (Firebase UID ownership via user_id TEXT NOT NULL)
CREATE TABLE IF NOT EXISTS public.events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL CHECK (char_length(trim(user_id)) > 0),
  event_name TEXT NOT NULL,
  event_type TEXT NOT NULL,
  start_date DATE NOT NULL,
  event_dates JSONB NOT NULL DEFAULT '[]'::jsonb,
  duration_days INTEGER NOT NULL DEFAULT 1 CHECK (duration_days BETWEEN 1 AND 14),
  guest_count INTEGER NOT NULL CHECK (guest_count >= 1),
  total_budget NUMERIC NOT NULL CHECK (total_budget > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  pipeline_status TEXT NOT NULL DEFAULT 'running'
    CHECK (pipeline_status IN ('running', 'completed', 'failed')),
  verification_status TEXT,
  selected_schedule_option TEXT NOT NULL DEFAULT 'OPTION_A'
    CHECK (selected_schedule_option IN ('OPTION_A', 'OPTION_B')),
  current_cycle INTEGER NOT NULL DEFAULT 0 CHECK (current_cycle >= 0 AND current_cycle <= 3),
  max_cycles INTEGER NOT NULL DEFAULT 3,
  agent_statuses JSONB NOT NULL DEFAULT '{"mastermind":"Waiting","workhorse":"Waiting","devilsAdvocate":"Waiting"}'::jsonb,
  error JSONB,
  input JSONB NOT NULL,
  mastermind_output JSONB,
  workhorse_output JSONB,
  devils_advocate_output JSONB,
  schedule_options JSONB,
  verification JSONB,
  resolved_issues JSONB NOT NULL DEFAULT '[]'::jsonb,
  unresolved_issues JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_events_id_user UNIQUE (id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_events_user_created ON public.events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_user_status ON public.events (user_id, pipeline_status);

-- 2. Checklist Tasks (Child table enforced by composite parent FK)
CREATE TABLE IF NOT EXISTS public.event_checklist_items (
  event_id TEXT NOT NULL,
  id TEXT NOT NULL,
  user_id TEXT NOT NULL CHECK (char_length(trim(user_id)) > 0),
  task_name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Before the event'
    CHECK (category IN ('Before the event', 'During the event', 'After the event')),
  priority TEXT NOT NULL DEFAULT 'Medium'
    CHECK (priority IN ('Critical', 'High', 'Medium', 'Low')),
  assigned_responsibility TEXT NOT NULL DEFAULT 'Event Coordinator',
  deadline_days_before INTEGER NOT NULL DEFAULT 3,
  deadline_label TEXT NOT NULL DEFAULT 'Before event',
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (event_id, id),
  CONSTRAINT fk_checklist_event_owner
    FOREIGN KEY (event_id, user_id) REFERENCES public.events (id, user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_checklist_user_event
  ON public.event_checklist_items (user_id, event_id, sort_order ASC);

-- 3. Execution Logs (Mastermind, Workhorse, Devil's Advocate, Verifier audit history)
CREATE TABLE IF NOT EXISTS public.event_execution_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id TEXT NOT NULL,
  user_id TEXT NOT NULL CHECK (char_length(trim(user_id)) > 0),
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  agent TEXT NOT NULL,
  phase TEXT NOT NULL,
  status TEXT NOT NULL,
  cycle INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL,
  meta JSONB,
  CONSTRAINT fk_logs_event_owner
    FOREIGN KEY (event_id, user_id) REFERENCES public.events (id, user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_logs_event_ts ON public.event_execution_logs (event_id, timestamp ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_logs_user_event ON public.event_execution_logs (user_id, event_id);

-- 4. Devil's Advocate Revision Cycles
CREATE TABLE IF NOT EXISTS public.event_revision_cycles (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id TEXT NOT NULL,
  user_id TEXT NOT NULL CHECK (char_length(trim(user_id)) > 0),
  cycle_number INTEGER NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  assessment TEXT NOT NULL,
  issue_count INTEGER NOT NULL DEFAULT 0,
  mandatory_issue_count INTEGER NOT NULL DEFAULT 0,
  deterministic_error_count INTEGER NOT NULL DEFAULT 0,
  audit_summary TEXT NOT NULL DEFAULT '',
  issues_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT fk_revisions_event_owner
    FOREIGN KEY (event_id, user_id) REFERENCES public.events (id, user_id) ON DELETE CASCADE,
  CONSTRAINT uq_revision_event_cycle UNIQUE (event_id, cycle_number)
);

CREATE INDEX IF NOT EXISTS idx_revisions_user_event
  ON public.event_revision_cycles (user_id, event_id, cycle_number ASC);

-- 5. Async Pipeline Jobs (Durable stage state machine for Edge Function orchestration)
CREATE TABLE IF NOT EXISTS public.agent_pipeline_jobs (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  event_id TEXT NOT NULL,
  user_id TEXT NOT NULL CHECK (char_length(trim(user_id)) > 0),
  job_type TEXT NOT NULL CHECK (job_type IN ('generate', 'revise')),
  current_stage TEXT NOT NULL DEFAULT 'queued',
  cycle INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  idempotency_key TEXT,
  instructions TEXT,
  force_mastermind_rerun BOOLEAN NOT NULL DEFAULT FALSE,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error JSONB,
  locked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_jobs_event_owner
    FOREIGN KEY (event_id, user_id) REFERENCES public.events (id, user_id) ON DELETE CASCADE
);

-- Additive enhancements for Edge Function stage-chaining, retries, and lease locking
ALTER TABLE public.agent_pipeline_jobs
  ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS stage_lease_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS worker_lock_id TEXT,
  ADD COLUMN IF NOT EXISTS last_msg_id BIGINT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_one_active_per_event
  ON public.agent_pipeline_jobs (event_id)
  WHERE status IN ('queued', 'running');

DROP INDEX IF EXISTS public.idx_jobs_user_idempotency;
CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_user_idempotency
  ON public.agent_pipeline_jobs (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL AND status IN ('queued', 'running');

CREATE INDEX IF NOT EXISTS idx_jobs_user_status
  ON public.agent_pipeline_jobs (user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_jobs_recovery_scan
  ON public.agent_pipeline_jobs (status, stage_lease_until)
  WHERE status IN ('queued', 'running');

-- 6. Per-User AI Configs & Encrypted Personal Gemini Keys (Strict BYOK)
CREATE TABLE IF NOT EXISTS public.user_ai_configs (
  user_id TEXT PRIMARY KEY CHECK (char_length(trim(user_id)) > 0),
  encrypted_api_key JSONB,
  masked_key TEXT,
  connection_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (connection_status IN ('not_configured', 'connected', 'connection_failed', 'invalid_key')),
  last_checked_at TIMESTAMPTZ,
  last_error TEXT,
  default_model TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
  agent_models JSONB NOT NULL DEFAULT '{"mastermind":"gemini-4-hydrogen","workhorse":"gemini-4-hydrogen","devilsAdvocate":"gemini-4-hydrogen"}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Quarantine Table for Legacy Pre-Auth Records (userId IS NULL)
CREATE TABLE IF NOT EXISTS public.legacy_unowned_events (
  id TEXT PRIMARY KEY,
  original_user_id TEXT,
  data JSONB NOT NULL,
  quarantined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason TEXT NOT NULL DEFAULT 'pre_auth_null_user_id'
);

-- 8. Serverless Edge Function Rate Limit Buckets (Replaces Express in-memory rate-limiter)
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  user_id TEXT NOT NULL,
  bucket TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, bucket, window_start)
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_cleanup
  ON public.api_rate_limits (window_start);

-- 9. Updated-at Trigger Function & Triggers
CREATE OR REPLACE FUNCTION public.trio_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_events_updated_at ON public.events;
CREATE TRIGGER trg_events_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.trio_set_updated_at();

DROP TRIGGER IF EXISTS trg_checklist_updated_at ON public.event_checklist_items;
CREATE TRIGGER trg_checklist_updated_at
  BEFORE UPDATE ON public.event_checklist_items
  FOR EACH ROW EXECUTE FUNCTION public.trio_set_updated_at();

DROP TRIGGER IF EXISTS trg_jobs_updated_at ON public.agent_pipeline_jobs;
CREATE TRIGGER trg_jobs_updated_at
  BEFORE UPDATE ON public.agent_pipeline_jobs
  FOR EACH ROW EXECUTE FUNCTION public.trio_set_updated_at();

DROP TRIGGER IF EXISTS trg_ai_configs_updated_at ON public.user_ai_configs;
CREATE TRIGGER trg_ai_configs_updated_at
  BEFORE UPDATE ON public.user_ai_configs
  FOR EACH ROW EXECUTE FUNCTION public.trio_set_updated_at();

-- Atomic Rate-Limit RPC for Edge Functions (service_role only)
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

COMMIT;
