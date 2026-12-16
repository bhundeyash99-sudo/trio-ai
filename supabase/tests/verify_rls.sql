-- TRIO AI — Direct PostgreSQL RLS Verification Script (Runs inside ROLLBACK transaction)
-- Execute in Supabase SQL Editor or via psql: psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/verify_rls.sql

BEGIN;

-- Seed isolated fixtures as service/admin before dropping down to authenticated role
INSERT INTO public.events (
  id, user_id, event_name, event_type, start_date, duration_days,
  guest_count, total_budget, currency, pipeline_status, input
) VALUES
  ('rls-ev-a', 'firebase-uid-user-a', 'User A Gala', 'Conference', '2026-12-20', 1, 50, 10000, 'USD', 'completed', '{"eventName":"User A Gala"}'::jsonb),
  ('rls-ev-b', 'firebase-uid-user-b', 'User B Meetup', 'Workshop', '2026-12-21', 1, 30, 5000, 'USD', 'completed', '{"eventName":"User B Meetup"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.event_checklist_items (event_id, id, user_id, task_name, category, priority)
VALUES
  ('rls-ev-a', 'chk-a', 'firebase-uid-user-a', 'User A Task', 'Before the event', 'High'),
  ('rls-ev-b', 'chk-b', 'firebase-uid-user-b', 'User B Task', 'Before the event', 'High')
ON CONFLICT (event_id, id) DO NOTHING;

INSERT INTO public.event_execution_logs (event_id, user_id, agent, phase, status, message)
VALUES
  ('rls-ev-a', 'firebase-uid-user-a', 'MASTERMIND', 'Strategy', 'Completed', 'User A secret log'),
  ('rls-ev-b', 'firebase-uid-user-b', 'DEVIL''S ADVOCATE', 'Audit', 'Completed', 'User B secret risk audit');

INSERT INTO public.legacy_unowned_events (id, original_user_id, data)
VALUES ('rls-legacy-1', NULL, '{"eventName":"Legacy Null Event"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- Switch to authenticated role + User A Firebase JWT
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"firebase-uid-user-a","role":"authenticated"}', true);

DO $$
DECLARE
  v_count INTEGER;
  v_updated INTEGER;
  v_deleted INTEGER;
BEGIN
  -- 1. User A sees ONLY User A's event
  SELECT COUNT(*) INTO v_count FROM public.events;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'RLS FAIL: Expected User A to see 1 event, saw %', v_count;
  END IF;

  -- 2. User A cannot see User B's event by direct ID
  SELECT COUNT(*) INTO v_count FROM public.events WHERE id = 'rls-ev-b';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAIL: User A read User B event by ID!';
  END IF;

  -- 3. User A cannot update or delete User B's event
  UPDATE public.events SET event_name = 'Hijacked' WHERE id = 'rls-ev-b';
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 0 THEN
    RAISE EXCEPTION 'RLS FAIL: User A updated User B event!';
  END IF;

  DELETE FROM public.events WHERE id = 'rls-ev-b';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  IF v_deleted <> 0 THEN
    RAISE EXCEPTION 'RLS FAIL: User A deleted User B event!';
  END IF;

  -- 4. User A cannot read User B's checklist or logs
  SELECT COUNT(*) INTO v_count FROM public.event_checklist_items WHERE event_id = 'rls-ev-b';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAIL: User A accessed User B checklist!';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.event_execution_logs WHERE event_id = 'rls-ev-b';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAIL: User A accessed User B logs!';
  END IF;

  -- 5. User A cannot see quarantined legacy unowned events
  SELECT COUNT(*) INTO v_count FROM public.legacy_unowned_events;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAIL: User A accessed quarantined legacy events!';
  END IF;

  -- 6. User A cannot insert a child record pointing to User B's event (blocked by RLS + FK)
  BEGIN
    INSERT INTO public.event_checklist_items (event_id, id, user_id, task_name)
    VALUES ('rls-ev-b', 'chk-forged', 'firebase-uid-user-a', 'Forged task');
    RAISE EXCEPTION 'RLS FAIL: User A inserted checklist item under User B event!';
  EXCEPTION
    WHEN insufficient_privilege OR foreign_key_violation THEN
      NULL;
  END;

  RAISE NOTICE 'ALL RLS CHECKS PASSED FOR USER A';
END $$;

ROLLBACK;
