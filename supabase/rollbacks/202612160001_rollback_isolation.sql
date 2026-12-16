-- TRIO AI — Non-Destructive Rollback Script for Migration 001/002
-- Only drops RLS policies added in 002 without deleting tables or existing user data.
-- To return to Express/Railway JSONB tables, deploy Railway backend targeting trio_events / trio_ai_config.

BEGIN;

-- Disable RLS policies from migration 002 while keeping data intact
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

DROP FUNCTION IF EXISTS public.firebase_uid();

COMMIT;
