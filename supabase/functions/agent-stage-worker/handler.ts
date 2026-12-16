import { AGENT_STATUS, createHistoryEntry, executeSinglePipelineStage } from '../_shared/agentStages.ts';
import type { PipelineStage } from '../_shared/agentStages.ts';
import { errorResponse, handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import { getOwnedEvent, getUserActiveApiKeyAndPrefs } from '../_shared/eventStore.ts';
import { GeminiError } from '../_shared/gemini.ts';
import type { GeminiCaller } from '../_shared/gemini.ts';

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

const STAGE_TO_DB_EVENT_PATCH: Record<string, (val: unknown) => Record<string, unknown>> = {
  mastermindOutput: (v) => ({ mastermind_output: v }),
  workhorseOutput: (v) => ({ workhorse_output: v }),
  devilsAdvocateOutput: (v) => ({ devils_advocate_output: v }),
  scheduleOptions: (v) => ({ schedule_options: v }),
  verification: (v) => ({ verification: v }),
  verificationStatus: (v) => ({ verification_status: v }),
  resolvedIssues: (v) => ({ resolved_issues: v }),
  unresolvedIssues: (v) => ({ unresolved_issues: v }),
  agentStatuses: (v) => ({ agent_statuses: v }),
  currentCycle: (v) => ({ current_cycle: v }),
  pipelineStatus: (v) => ({ pipeline_status: v }),
  error: (v) => ({ error: v })
};

function mapEventPatchToDbColumns(patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    const mapper = STAGE_TO_DB_EVENT_PATCH[k];
    if (mapper) Object.assign(out, mapper(v));
  }
  return out;
}

export async function processSingleQueuedMessage(deps: {
  supabase: any;
  encryptionSecret: string;
  callGemini?: GeminiCaller;
  triggerNextWorker?: (payload: { jobId: string; eventId: string; userId: string; stage: string; cycle: number }) => Promise<void>;
}) {
  // Read strictly 1 queued message with a 90s PGMQ visibility timeout (bounded work)
  const { data: msgs, error: readErr } = await deps.supabase.rpc('trio_read_agent_stages', {
    p_vt_seconds: 90,
    p_qty: 1
  });
  if (readErr) throw new Error(readErr.message);
  if (!Array.isArray(msgs) || msgs.length === 0) {
    return { processed: 0, status: 'idle' };
  }

  const qMsg = msgs[0] as { msg_id: number; read_ct: number; message: any };
  const msg = qMsg.message || {};
  const { jobId, eventId, userId, stage, cycle } = msg;

  if (!jobId || !eventId || !userId || !stage) {
    await deps.supabase.rpc('trio_ack_agent_stage', { p_msg_id: qMsg.msg_id, p_archive: true });
    return { processed: 0, skipped: 'malformed_message' };
  }

  // 1. Verify strict job & event ownership match
  const { data: job, error: jobErr } = await deps.supabase
    .from('agent_pipeline_jobs')
    .select('*')
    .eq('id', jobId)
    .eq('event_id', eventId)
    .eq('user_id', userId)
    .maybeSingle();

  if (jobErr) throw new Error(jobErr.message);

  const event = job ? await getOwnedEvent(deps.supabase, eventId, userId) : null;
  if (!job || !event || event.userId !== userId) {
    await deps.supabase.rpc('trio_ack_agent_stage', { p_msg_id: qMsg.msg_id, p_archive: true });
    return { processed: 0, skipped: 'ownership_mismatch' };
  }

  // 2. Duplicate/stale message idempotency guard: skip without re-running Gemini
  if (
    job.status === 'completed' ||
    job.status === 'failed' ||
    job.current_stage !== stage ||
    Number(job.cycle) !== Number(cycle || 0)
  ) {
    await deps.supabase.rpc('trio_ack_agent_stage', { p_msg_id: qMsg.msg_id, p_archive: true });
    return { processed: 0, skipped: 'duplicate_or_stale_stage', jobId, stage };
  }

  // 3. Acquire atomic stage lease via trio_claim_pipeline_stage RPC
  const lockId = crypto.randomUUID();
  const { data: claimedRows, error: lockErr } = await deps.supabase.rpc(
    'trio_claim_pipeline_stage',
    {
      p_job_id: jobId,
      p_user_id: userId,
      p_stage: stage,
      p_cycle: Number(cycle || 0),
      p_lock_id: lockId,
      p_lease_seconds: 90
    }
  );

  if (lockErr) throw new Error(lockErr.message);
  const lockedJob = Array.isArray(claimedRows) ? claimedRows[0] : claimedRows;
  if (!lockedJob) {
    await deps.supabase.rpc('trio_ack_agent_stage', { p_msg_id: qMsg.msg_id, p_archive: true });
    return { processed: 0, skipped: 'lock_contention', jobId, stage };
  }

  // 4. Load strictly this job owner's personal BYOK Gemini key
  const { apiKey, modelPrefs } = await getUserActiveApiKeyAndPrefs(
    deps.supabase,
    userId,
    deps.encryptionSecret
  );

  if (!apiKey) {
    const errObj = {
      code: 'GEMINI_API_KEY_NOT_CONFIGURED',
      message: 'Please add your personal Gemini API key in AI Settings to use TRIO AI.'
    };
    await deps.supabase
      .from('agent_pipeline_jobs')
      .update({ status: 'failed', current_stage: 'failed', last_error: errObj, stage_lease_until: null })
      .eq('id', jobId)
      .eq('user_id', userId);
    await deps.supabase
      .from('events')
      .update({ pipeline_status: 'failed', error: errObj })
      .eq('id', eventId)
      .eq('user_id', userId);
    await deps.supabase.rpc('trio_ack_agent_stage', { p_msg_id: qMsg.msg_id, p_archive: true });
    return { processed: 1, status: 'failed', code: 'GEMINI_API_KEY_NOT_CONFIGURED', jobId };
  }

  try {
    const result = await executeSinglePipelineStage({
      stage: stage as PipelineStage,
      cycle: Number(cycle || 0),
      event,
      job: {
        instructions: job.instructions,
        jobType: job.job_type
      },
      apiKey,
      modelPrefs,
      onStatusUpdate: async ({ status, error }) => {
        await deps.supabase
          .from('user_ai_configs')
          .update({
            connection_status: status,
            last_error: error,
            last_checked_at: new Date().toISOString()
          })
          .eq('user_id', userId);
      },
      callGemini: deps.callGemini
    });

    const dbEventPatch = mapEventPatchToDbColumns(result.eventPatch);
    if (Object.keys(dbEventPatch).length > 0) {
      const { error: evUpdErr } = await deps.supabase
        .from('events')
        .update(dbEventPatch)
        .eq('id', eventId)
        .eq('user_id', userId);
      if (evUpdErr) throw new Error(evUpdErr.message);
    }

    if (result.newLogs.length > 0) {
      const { error: logErr } = await deps.supabase.from('event_execution_logs').insert(
        result.newLogs.map((l) => ({
          event_id: eventId,
          user_id: userId,
          timestamp: l.timestamp,
          agent: l.agent,
          phase: l.phase,
          status: l.status,
          cycle: l.cycle,
          message: l.message,
          meta: l.meta ?? null
        }))
      );
      if (logErr) throw new Error(logErr.message);
    }

    if (result.newRevisionCycle) {
      const rev = result.newRevisionCycle;
      const { error: revErr } = await deps.supabase.from('event_revision_cycles').upsert(
        {
          event_id: eventId,
          user_id: userId,
          cycle_number: rev.cycleNumber,
          timestamp: rev.timestamp,
          assessment: rev.assessment,
          issue_count: rev.issueCount,
          mandatory_issue_count: rev.mandatoryIssueCount,
          deterministic_error_count: rev.deterministicErrorCount,
          audit_summary: rev.auditSummary,
          issues_snapshot: rev.issuesSnapshot
        },
        { onConflict: 'event_id,cycle_number' }
      );
      if (revErr) throw new Error(revErr.message);
    }

    if (result.newChecklist) {
      await deps.supabase
        .from('event_checklist_items')
        .delete()
        .eq('event_id', eventId)
        .eq('user_id', userId);

      if (result.newChecklist.length > 0) {
        const { error: chkErr } = await deps.supabase.from('event_checklist_items').insert(
          result.newChecklist.map((c, idx) => ({
            event_id: eventId,
            id: c.id,
            user_id: userId,
            task_name: c.taskName,
            description: c.description || '',
            category: c.category,
            priority: c.priority,
            assigned_responsibility: c.assignedResponsibility,
            deadline_days_before: c.deadlineDaysBefore,
            deadline_label: c.deadlineLabel,
            completed: Boolean(c.completed),
            sort_order: idx
          }))
        );
        if (chkErr) throw new Error(chkErr.message);
      }
    }

    const isDone = result.nextStage === 'completed';
    const { error: jobUpdErr } = await deps.supabase
      .from('agent_pipeline_jobs')
      .update({
        current_stage: result.nextStage,
        cycle: result.nextCycle,
        status: isDone ? 'completed' : 'running',
        attempts: 1,
        worker_lock_id: null,
        stage_lease_until: isDone ? null : new Date(Date.now() + 90_000).toISOString()
      })
      .eq('id', jobId)
      .eq('user_id', userId)
      .eq('worker_lock_id', lockId);
    if (jobUpdErr) throw new Error(jobUpdErr.message);

    // Ack current PGMQ message after durable checkpoint
    await deps.supabase.rpc('trio_ack_agent_stage', { p_msg_id: qMsg.msg_id, p_archive: true });

    if (!isDone) {
      await deps.supabase.rpc('trio_enqueue_agent_stage', {
        p_job_id: jobId,
        p_event_id: eventId,
        p_user_id: userId,
        p_stage: result.nextStage,
        p_cycle: result.nextCycle,
        p_delay_seconds: 0
      });

      if (deps.triggerNextWorker) {
        deps
          .triggerNextWorker({
            jobId,
            eventId,
            userId,
            stage: result.nextStage,
            cycle: result.nextCycle
          })
          .catch(() => {});
      }
    }

    return {
      processed: 1,
      jobId,
      stage,
      nextStage: result.nextStage,
      nextCycle: result.nextCycle,
      alreadyCompleted: Boolean(result.alreadyCompleted)
    };
  } catch (err) {
    const gErr = err as GeminiError & { code?: string; message: string };
    const code = gErr.code || 'STAGE_EXECUTION_FAILED';
    const currentAttempts = job.attempts || 1;
    const maxAttempts = job.max_attempts || 3;
    const nextAttempts = currentAttempts + 1;
    const nonRetryable =
      code === 'INVALID_API_KEY' || code === 'GEMINI_API_KEY_NOT_CONFIGURED';

    const errorPayload = {
      message: gErr.message || 'Agent stage failed.',
      code
    };

    if (nonRetryable || currentAttempts >= maxAttempts) {
      const nextStatuses = { ...(event.agentStatuses || {}) };
      for (const k of ['mastermind', 'workhorse', 'devilsAdvocate']) {
        if (nextStatuses[k] !== AGENT_STATUS.COMPLETED && nextStatuses[k] !== AGENT_STATUS.WAITING) {
          nextStatuses[k] = AGENT_STATUS.FAILED;
        }
      }
      const failLog = createHistoryEntry(
        'ORCHESTRATOR',
        'Pipeline Error',
        AGENT_STATUS.FAILED,
        errorPayload.message,
        Number(cycle || 0),
        { code }
      );

      await deps.supabase
        .from('events')
        .update({
          pipeline_status: 'failed',
          error: errorPayload,
          agent_statuses: nextStatuses
        })
        .eq('id', eventId)
        .eq('user_id', userId);

      await deps.supabase.from('event_execution_logs').insert({
        event_id: eventId,
        user_id: userId,
        timestamp: failLog.timestamp,
        agent: failLog.agent,
        phase: failLog.phase,
        status: failLog.status,
        cycle: failLog.cycle,
        message: failLog.message,
        meta: failLog.meta
      });

      await deps.supabase
        .from('agent_pipeline_jobs')
        .update({
          status: 'failed',
          current_stage: 'failed',
          last_error: errorPayload,
          worker_lock_id: null,
          stage_lease_until: null
        })
        .eq('id', jobId)
        .eq('user_id', userId);

      await deps.supabase.rpc('trio_ack_agent_stage', { p_msg_id: qMsg.msg_id, p_archive: true });
      return { processed: 1, status: 'failed', jobId, stage, code };
    }

    // Retryable transient failure: increment attempts, clear lock so PGMQ/cron recovery can retry cleanly
    await deps.supabase
      .from('agent_pipeline_jobs')
      .update({
        attempts: nextAttempts,
        last_error: errorPayload,
        worker_lock_id: null,
        stage_lease_until: null
      })
      .eq('id', jobId)
      .eq('user_id', userId);

    return { processed: 1, status: 'retry_scheduled', jobId, stage, attempts: nextAttempts, code };
  }
}

export async function handleAgentWorkerRequest(
  req: Request,
  deps: {
    supabase: any;
    encryptionSecret: string;
    workerSecret: string;
    callGemini?: GeminiCaller;
    triggerNextWorker?: (payload: { jobId: string; eventId: string; userId: string; stage: string; cycle: number }) => Promise<void>;
  }
): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== 'POST') {
    return errorResponse('Method Not Allowed', 405, 'METHOD_NOT_ALLOWED');
  }

  const workerSecret = String(deps.workerSecret || '');
  if (workerSecret.length < 24) {
    return errorResponse(
      'Worker internal secret is missing or too weak.',
      500,
      'WORKER_SECRET_MISCONFIGURED'
    );
  }

  const providedSecret = req.headers.get('x-trio-worker-secret') || '';
  const authorizedByWorkerSecret = timingSafeEqual(providedSecret, workerSecret);

  if (!authorizedByWorkerSecret) {
    return errorResponse('Unauthorized worker invocation.', 401, 'UNAUTHORIZED_WORKER');
  }

  try {
    const out = await processSingleQueuedMessage(deps);
    return jsonResponse(out, 200);
  } catch (err) {
    return errorResponse((err as Error).message || 'Worker execution failed', 500, 'WORKER_ERROR');
  }
}
