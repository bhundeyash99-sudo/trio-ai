import { z } from 'zod';
import { AGENT_STATUS, createHistoryEntry } from '../_shared/agentStages.ts';
import { requireFirebaseAuth } from '../_shared/auth.ts';
import type { TokenVerifier } from '../_shared/auth.ts';
import { errorResponse, handleCorsPreflight, jsonResponse, parseJsonBody } from '../_shared/cors.ts';
import { sha256Hex } from '../_shared/crypto.ts';
import { getOwnedEvent, getUserActiveApiKeyAndPrefs } from '../_shared/eventStore.ts';
import { eventInputSchema, normalizeEventInput } from '../_shared/schemas/eventInputSchema.ts';
import { checkRateLimit } from '../_shared/supabaseAdmin.ts';

const EVENT_ID_PATTERN = /^[a-zA-Z0-9_-]{4,80}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'userId', 'user_id', 'uid']);

const reviseSchema = z.object({
  instructions: z.string().max(1500).optional().default(''),
  updatedInput: z.record(z.any()).optional()
});

function extractRouteSegments(pathname: string): string[] {
  const cleaned = pathname.replace(/\/+$/, '');
  const idx = cleaned.indexOf('/events-pipeline-start');
  const tail = idx >= 0 ? cleaned.slice(idx + '/events-pipeline-start'.length) : cleaned;
  return tail.split('/').filter(Boolean);
}

function sanitizeUpdatedInput(baseInput: Record<string, unknown>, patch: Record<string, unknown>) {
  const merged = { ...baseInput };
  for (const [key, value] of Object.entries(patch || {})) {
    if (!FORBIDDEN_KEYS.has(key) && Object.hasOwn(patch, key)) {
      merged[key] = value;
    }
  }
  return merged;
}

export async function handlePipelineStartRequest(
  req: Request,
  deps: {
    supabase: any;
    encryptionSecret: string;
    firebaseProjectId?: string;
    verifyIdToken?: TokenVerifier;
    triggerWorker?: (payload: { jobId: string; eventId: string; userId: string; stage: string; cycle: number }) => Promise<void>;
    enableRateLimit?: boolean;
  }
): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== 'POST') {
    return errorResponse('Method Not Allowed', 405, 'METHOD_NOT_ALLOWED');
  }

  try {
    const body = await parseJsonBody(req);
    const authResult = await requireFirebaseAuth(req, body, {
      projectId: deps.firebaseProjectId || 'trio-ai-8688e',
      verifyIdToken: deps.verifyIdToken
    });
    if ('error' in authResult) return authResult.error;
    const { uid } = authResult.user;

    if (deps.enableRateLimit !== false) {
      const rl = await checkRateLimit(deps.supabase, uid, 'ai_generate', 25, 900);
      if (!rl.allowed) {
        return errorResponse(
          'AI generation rate limit reached. Please wait before starting another event generation.',
          429,
          'AI_RATE_LIMIT_EXCEEDED'
        );
      }
    }

    // Strict BYOK check upfront
    const { apiKey } = await getUserActiveApiKeyAndPrefs(
      deps.supabase,
      uid,
      deps.encryptionSecret
    );
    if (!apiKey) {
      return errorResponse(
        'Please add your personal Gemini API key in AI Settings to use TRIO AI.',
        503,
        'GEMINI_API_KEY_NOT_CONFIGURED'
      );
    }

    const url = new URL(req.url);
    const segments = extractRouteSegments(url.pathname);
    const action = segments[0] || 'generate';

    // 1. GENERATE NEW EVENT PIPELINE
    if (action === 'generate') {
      const rawPayload = (body?.input && typeof body.input === 'object' ? body.input : body) as Record<
        string,
        unknown
      >;
      const parsed = eventInputSchema.parse(rawPayload);
      const normalizedInput = normalizeEventInput(parsed);

      const clientKey = req.headers.get('x-idempotency-key')?.trim();
      const idempotencyKey = `${uid}:${clientKey || (await sha256Hex(JSON.stringify(normalizedInput)))}`;

      // Deduplicate active or matching idempotent jobs
      const { data: existingJob } = await deps.supabase
        .from('agent_pipeline_jobs')
        .select('id, event_id, status')
        .eq('user_id', uid)
        .eq('idempotency_key', idempotencyKey)
        .in('status', ['queued', 'running'])
        .maybeSingle();

      if (existingJob?.event_id) {
        const existingEvent = await getOwnedEvent(deps.supabase, existingJob.event_id, uid);
        if (existingEvent && existingEvent.pipelineStatus === 'running') {
          return jsonResponse(
            {
              eventId: existingEvent.id,
              jobId: existingJob.id,
              deduplicated: true,
              event: existingEvent
            },
            200
          );
        }
      }

      const eventId = crypto.randomUUID();
      const jobId = crypto.randomUUID();
      const now = new Date().toISOString();
      const initialStatuses = {
        mastermind: AGENT_STATUS.PLANNING,
        workhorse: AGENT_STATUS.WAITING,
        devilsAdvocate: AGENT_STATUS.WAITING
      };
      const initLog = createHistoryEntry(
        'MASTERMIND',
        'Strategy & Decomposition',
        AGENT_STATUS.PLANNING,
        `Analyzing "${normalizedInput.eventName}" (${normalizedInput.eventType}, ${normalizedInput.guestCount} guests, ${normalizedInput.durationDays} day(s)).`
      );

      const { error: evErr } = await deps.supabase.from('events').insert({
        id: eventId,
        user_id: uid,
        event_name: normalizedInput.eventName,
        event_type: normalizedInput.eventType,
        start_date: normalizedInput.startDate,
        event_dates: normalizedInput.eventDates,
        duration_days: normalizedInput.durationDays,
        guest_count: normalizedInput.guestCount,
        total_budget: normalizedInput.totalBudget,
        currency: normalizedInput.currency,
        pipeline_status: 'running',
        current_cycle: 0,
        max_cycles: 3,
        selected_schedule_option: 'OPTION_A',
        agent_statuses: initialStatuses,
        input: normalizedInput,
        resolved_issues: [],
        unresolved_issues: [],
        created_at: now,
        updated_at: now
      });
      if (evErr) throw new Error(evErr.message);

      await deps.supabase.from('event_execution_logs').insert({
        event_id: eventId,
        user_id: uid,
        timestamp: initLog.timestamp,
        agent: initLog.agent,
        phase: initLog.phase,
        status: initLog.status,
        cycle: initLog.cycle,
        message: initLog.message,
        meta: initLog.meta
      });

      let insertedJob = false;
      try {
        const { error: jobErr } = await deps.supabase.from('agent_pipeline_jobs').insert({
          id: jobId,
          event_id: eventId,
          user_id: uid,
          job_type: 'generate',
          current_stage: 'mastermind',
          cycle: 0,
          status: 'running',
          idempotency_key: idempotencyKey,
          attempts: 1,
          max_attempts: 3,
          stage_lease_until: new Date(Date.now() + 90_000).toISOString()
        });
        if (jobErr) throw new Error(jobErr.message);
        insertedJob = true;

        const { error: qErr } = await deps.supabase.rpc('trio_enqueue_agent_stage', {
          p_job_id: jobId,
          p_event_id: eventId,
          p_user_id: uid,
          p_stage: 'mastermind',
          p_cycle: 0,
          p_delay_seconds: 0
        });
        if (qErr) throw new Error(qErr.message);
      } catch (enqueueErr) {
        const errMessage =
          enqueueErr instanceof Error ? enqueueErr.message : 'Failed to enqueue agent pipeline.';
        const failPayload = { code: 'PIPELINE_ENQUEUE_FAILED', message: errMessage };
        await deps.supabase
          .from('events')
          .update({
            pipeline_status: 'failed',
            error: failPayload,
            agent_statuses: {
              mastermind: AGENT_STATUS.FAILED,
              workhorse: AGENT_STATUS.IDLE,
              devilsAdvocate: AGENT_STATUS.IDLE
            }
          })
          .eq('id', eventId)
          .eq('user_id', uid);
        if (insertedJob) {
          await deps.supabase
            .from('agent_pipeline_jobs')
            .update({
              status: 'failed',
              current_stage: 'failed',
              last_error: failPayload,
              worker_lock_id: null,
              stage_lease_until: null
            })
            .eq('id', jobId)
            .eq('user_id', uid);
        }
        throw enqueueErr;
      }

      if (deps.triggerWorker) {
        deps
          .triggerWorker({ jobId, eventId, userId: uid, stage: 'mastermind', cycle: 0 })
          .catch(() => {});
      }

      const initialEvent = await getOwnedEvent(deps.supabase, eventId, uid);
      return jsonResponse(
        {
          eventId,
          jobId,
          status: 'running',
          event: initialEvent
        },
        202
      );
    }

    // 2. REVISE EXISTING EVENT PIPELINE: POST /events-pipeline-start/revise/:id
    if (action === 'revise' && segments[1]) {
      const eventId = segments[1];
      if (!EVENT_ID_PATTERN.test(eventId)) {
        return errorResponse('Invalid event ID format.', 400, 'VALIDATION_ERROR');
      }

      const event = await getOwnedEvent(deps.supabase, eventId, uid);
      if (!event) {
        return errorResponse('Event not found', 404, 'EVENT_NOT_FOUND');
      }

      const { data: activeJob } = await deps.supabase
        .from('agent_pipeline_jobs')
        .select('id')
        .eq('event_id', eventId)
        .in('status', ['queued', 'running'])
        .maybeSingle();

      if (event.pipelineStatus === 'running' || activeJob) {
        return errorResponse(
          'An agent pipeline is already running for this event.',
          409,
          'PIPELINE_ALREADY_RUNNING'
        );
      }

      const { instructions, updatedInput } = reviseSchema.parse(body || {});
      let nextInput = event.input;
      let forceMastermindRerun = false;

      if (updatedInput) {
        const merged = sanitizeUpdatedInput(event.input, updatedInput);
        const parsed = eventInputSchema.parse(merged);
        nextInput = normalizeEventInput(parsed);
        forceMastermindRerun =
          merged.durationDays !== event.input.durationDays ||
          merged.eventType !== event.input.eventType;
      }

      const startStage = forceMastermindRerun || !event.mastermindOutput ? 'mastermind' : 'workhorse_initial';
      const nextStatuses = {
        mastermind: startStage === 'mastermind' ? AGENT_STATUS.PLANNING : AGENT_STATUS.COMPLETED,
        workhorse: startStage === 'workhorse_initial' ? AGENT_STATUS.REVISING : AGENT_STATUS.WAITING,
        devilsAdvocate: AGENT_STATUS.WAITING
      };

      const jobId = crypto.randomUUID();
      const { error: updErr } = await deps.supabase
        .from('events')
        .update({
          input: nextInput,
          event_name: nextInput.eventName,
          event_type: nextInput.eventType,
          start_date: nextInput.startDate,
          event_dates: nextInput.eventDates,
          duration_days: nextInput.durationDays,
          guest_count: nextInput.guestCount,
          total_budget: nextInput.totalBudget,
          currency: nextInput.currency,
          pipeline_status: 'running',
          current_cycle: 0,
          error: null,
          agent_statuses: nextStatuses,
          ...(forceMastermindRerun ? { mastermind_output: null } : {})
        })
        .eq('id', eventId)
        .eq('user_id', uid);
      if (updErr) throw new Error(updErr.message);

      const startLog = createHistoryEntry(
        startStage === 'mastermind' ? 'MASTERMIND' : 'WORKHORSE',
        startStage === 'mastermind' ? 'Strategy & Decomposition' : 'User-Requested Revision',
        startStage === 'mastermind' ? AGENT_STATUS.PLANNING : AGENT_STATUS.REVISING,
        startStage === 'mastermind'
          ? `Re-strategizing "${nextInput.eventName}" after input updates.`
          : 'Revising event plan based on updated instructions.'
      );
      await deps.supabase.from('event_execution_logs').insert({
        event_id: eventId,
        user_id: uid,
        timestamp: startLog.timestamp,
        agent: startLog.agent,
        phase: startLog.phase,
        status: startLog.status,
        cycle: 0,
        message: startLog.message,
        meta: startLog.meta
      });

      let insertedJob = false;
      try {
        const { error: jobErr } = await deps.supabase.from('agent_pipeline_jobs').insert({
          id: jobId,
          event_id: eventId,
          user_id: uid,
          job_type: 'revise',
          current_stage: startStage,
          cycle: 0,
          status: 'running',
          instructions: instructions || 'Re-evaluate and optimize schedule and budget.',
          force_mastermind_rerun: forceMastermindRerun,
          attempts: 1,
          max_attempts: 3,
          stage_lease_until: new Date(Date.now() + 90_000).toISOString()
        });
        if (jobErr) throw new Error(jobErr.message);
        insertedJob = true;

        const { error: qErr } = await deps.supabase.rpc('trio_enqueue_agent_stage', {
          p_job_id: jobId,
          p_event_id: eventId,
          p_user_id: uid,
          p_stage: startStage,
          p_cycle: 0,
          p_delay_seconds: 0
        });
        if (qErr) throw new Error(qErr.message);
      } catch (enqueueErr) {
        const errMessage =
          enqueueErr instanceof Error ? enqueueErr.message : 'Failed to enqueue agent revision pipeline.';
        const failPayload = { code: 'PIPELINE_ENQUEUE_FAILED', message: errMessage };
        await deps.supabase
          .from('events')
          .update({
            pipeline_status: 'failed',
            error: failPayload,
            agent_statuses: {
              ...nextStatuses,
              [forceMastermindRerun ? 'mastermind' : 'workhorse']: AGENT_STATUS.FAILED
            }
          })
          .eq('id', eventId)
          .eq('user_id', uid);
        if (insertedJob) {
          await deps.supabase
            .from('agent_pipeline_jobs')
            .update({
              status: 'failed',
              current_stage: 'failed',
              last_error: failPayload,
              worker_lock_id: null,
              stage_lease_until: null
            })
            .eq('id', jobId)
            .eq('user_id', uid);
        }
        throw enqueueErr;
      }

      if (deps.triggerWorker) {
        deps
          .triggerWorker({ jobId, eventId, userId: uid, stage: startStage, cycle: 0 })
          .catch(() => {});
      }

      return jsonResponse({ eventId, jobId, status: 'running' }, 202);
    }

    return errorResponse(`Endpoint not found: ${req.method} ${url.pathname}`, 404, 'NOT_FOUND');
  } catch (err) {
    if (err instanceof z.ZodError) {
      const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
      const summary = details
        .slice(0, 3)
        .map((d) => (d.path ? `${d.path}: ${d.message}` : d.message))
        .join(' | ');
      return errorResponse(
        summary ? `Validation failed: ${summary}` : 'Validation failed',
        400,
        'VALIDATION_ERROR',
        details
      );
    }
    const e = err as Error & { statusCode?: number; code?: string };
    return errorResponse(e.message || 'Internal server error', e.statusCode || 500, e.code || 'INTERNAL_ERROR');
  }
}
