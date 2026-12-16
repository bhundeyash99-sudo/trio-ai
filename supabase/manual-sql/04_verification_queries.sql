-- ============================================================================
-- TRIO AI — Manual SQL 04: Post-Setup Verification & Isolation Proof
-- Run in: Supabase Dashboard -> SQL Editor (AFTER 01, 02, and 03)
-- Non-destructive: inspects metadata and wraps RLS isolation proof in ROLLBACK.
-- ============================================================================

-- 1. Verify all 8 tables exist with RLS enabled AND forced
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN (
    'events',
    'event_checklist_items',
    'event_execution_logs',
    'event_revision_cycles',
    'agent_pipeline_jobs',
    'user_ai_configs',
    'legacy_unowned_events',
    'api_rate_limits'
  )
ORDER BY c.relname;

-- Expected: 8 rows, every row has rls_enabled = true and rls_forced = true.

-- 2. Verify all RLS policies use Firebase JWT `sub` claim (and zero use `auth.uid()`)
SELECT tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 3. Verify `pgmq` queue exists
SELECT queue_name, created_at FROM pgmq.list_queues() WHERE queue_name = 'trio_agent_stages';
-- Expected: 1 row (`trio_agent_stages`).

-- 4. Verify column-level restriction on user_ai_configs (authenticated cannot read encrypted_api_key)
SELECT privilege_type, column_name
FROM information_schema.column_privileges
WHERE table_schema = 'public'
  AND table_name = 'user_ai_configs'
  AND grantee IN ('anon', 'authenticated');
-- Expected: Zero privileges for `anon`; `encrypted_api_key` absent from `authenticated` privileges.

-- 4b. Verify atomic stage claim RPC exists
SELECT proname, prosecdef
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'trio_claim_pipeline_stage';
-- Expected: 1 row with prosecdef = true.

-- 5. Direct Two-User RLS Isolation Test inside ROLLBACK Transaction
BEGIN;

INSERT INTO public.events (
  id, user_id, event_name, event_type, start_date, duration_days,
  guest_count, total_budget, currency, pipeline_status, input
) VALUES
  ('manual-rls-a', 'firebase-verify-user-a', 'Verify A', 'Conference', '2026-12-20', 1, 50, 10000, 'USD', 'completed', '{"eventName":"Verify A"}'::jsonb),
  ('manual-rls-b', 'firebase-verify-user-b', 'Verify B', 'Workshop', '2026-12-21', 1, 30, 5000, 'USD', 'completed', '{"eventName":"Verify B"}'::jsonb);

INSERT INTO public.event_checklist_items (event_id, id, user_id, task_name, category, priority)
VALUES
  ('manual-rls-a', 'chk-a', 'firebase-verify-user-a', 'A Task', 'Before the event', 'High'),
  ('manual-rls-b', 'chk-b', 'firebase-verify-user-b', 'B Task', 'Before the event', 'High');

INSERT INTO public.legacy_unowned_events (id, original_user_id, data)
VALUES ('manual-legacy-1', NULL, '{"eventName":"Legacy Event"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"firebase-verify-user-a","role":"authenticated"}', true);

DO $$
DECLARE
  v_cnt INTEGER;
  v_upd INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_cnt FROM public.events;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'RLS CHECK FAILED: User A expected 1 visible event, got %', v_cnt;
  END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.event_checklist_items WHERE event_id = 'manual-rls-b';
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'RLS CHECK FAILED: User A read User B checklist item!';
  END IF;

  UPDATE public.events SET event_name = 'Hijack' WHERE id = 'manual-rls-b';
  GET DIAGNOSTICS v_upd = ROW_COUNT;
  IF v_upd <> 0 THEN
    RAISE EXCEPTION 'RLS CHECK FAILED: User A updated User B event!';
  END IF;

  BEGIN
    PERFORM 1 FROM public.legacy_unowned_events LIMIT 1;
    RAISE EXCEPTION 'RLS CHECK FAILED: authenticated role accessed legacy_unowned_events!';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    PERFORM encrypted_api_key FROM public.user_ai_configs LIMIT 1;
    RAISE EXCEPTION 'RLS CHECK FAILED: authenticated role read encrypted_api_key!';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  RAISE NOTICE 'SUCCESS: All two-user RLS isolation checks passed.';
END $$;

-- 6. Privileged Database-Owner / Admin Legacy Record Count Verification (outside authenticated role)
RESET ROLE;

DO $$
DECLARE
  v_legacy_cnt INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_legacy_cnt FROM public.legacy_unowned_events;
  IF v_legacy_cnt < 1 THEN
    RAISE EXCEPTION 'ADMIN CHECK FAILED: expected at least 1 quarantined legacy record in rollback test, got %', v_legacy_cnt;
  END IF;
  RAISE NOTICE 'SUCCESS: Privileged admin verification confirmed % quarantined record(s) in legacy_unowned_events.', v_legacy_cnt;
END $$;

ROLLBACK;

-- Optional standalone read-only admin check of persisted legacy records (run as database owner):
SELECT COUNT(*) AS legacy_quarantined_count FROM public.legacy_unowned_events;
