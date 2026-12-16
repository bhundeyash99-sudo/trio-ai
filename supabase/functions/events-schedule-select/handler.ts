import { z } from 'zod';
import { requireFirebaseAuth } from '../_shared/auth.ts';
import type { TokenVerifier } from '../_shared/auth.ts';
import { errorResponse, handleCorsPreflight, jsonResponse, parseJsonBody } from '../_shared/cors.ts';
import { buildScheduleOptions } from '../_shared/engines/schedulingEngine.ts';
import { resolveSelectedSchedule } from '../_shared/engines/scheduleResolution.ts';
import { runFinalVerification } from '../_shared/engines/validationEngine.ts';
import { getOwnedEvent } from '../_shared/eventStore.ts';

const EVENT_ID_PATTERN = /^[a-zA-Z0-9_-]{4,80}$/;

const selectScheduleSchema = z.object({
  option: z.enum(['OPTION_A', 'OPTION_B', 'REQUEST_ALTERNATIVE'])
});

function extractEventId(pathname: string): string {
  const cleaned = pathname.replace(/\/+$/, '');
  const idx = cleaned.indexOf('/events-schedule-select');
  const tail = idx >= 0 ? cleaned.slice(idx + '/events-schedule-select'.length) : cleaned;
  const parts = tail.split('/').filter(Boolean);
  const rawId = parts[0] || '';
  if (!EVENT_ID_PATTERN.test(rawId)) {
    const err = new Error('Invalid event ID format.') as Error & { statusCode?: number; code?: string };
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  return rawId;
}

export async function handleScheduleSelectRequest(
  req: Request,
  deps: {
    supabase: any;
    firebaseProjectId?: string;
    verifyIdToken?: TokenVerifier;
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

    const url = new URL(req.url);
    const eventId = extractEventId(url.pathname);
    const event = await getOwnedEvent(deps.supabase, eventId, uid);
    if (!event) {
      return errorResponse('Event not found', 404, 'EVENT_NOT_FOUND');
    }

    if (!event.workhorseOutput || !event.scheduleOptions) {
      return errorResponse(
        'Schedule options are not available yet for this event.',
        400,
        'SCHEDULE_NOT_READY'
      );
    }

    const { option } = selectScheduleSchema.parse(body || {});
    let nextScheduleOptions = event.scheduleOptions;
    let selectedOption = event.selectedScheduleOption || 'OPTION_A';

    if (option === 'REQUEST_ALTERNATIVE') {
      nextScheduleOptions = buildScheduleOptions(event.input, event.mastermindOutput);
    } else {
      selectedOption = option;
    }

    const { activeSchedule, activeDurationDays } = resolveSelectedSchedule({
      input: event.input,
      workhorseOutput: event.workhorseOutput,
      scheduleOptions: nextScheduleOptions,
      selectedScheduleOption: selectedOption
    });

    const verification = runFinalVerification({
      normalizedInput: event.input,
      activeSchedule,
      activeDurationDays,
      rawBudgetAllocation: event.workhorseOutput.budgetAllocation,
      devilsAdvocateOutput: event.devilsAdvocateOutput,
      revisionHistory: event.revisionCycles
    });

    const { error: updErr } = await deps.supabase
      .from('events')
      .update({
        schedule_options: nextScheduleOptions,
        selected_schedule_option: selectedOption,
        verification,
        verification_status: verification.verificationStatus
      })
      .eq('id', eventId)
      .eq('user_id', uid);

    if (updErr) throw new Error(updErr.message);

    const updated = await getOwnedEvent(deps.supabase, eventId, uid);
    return jsonResponse({ event: updated }, 200);
  } catch (err) {
    if (err instanceof z.ZodError) {
      const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
      return errorResponse('Validation failed', 400, 'VALIDATION_ERROR', details);
    }
    const e = err as Error & { statusCode?: number; code?: string };
    return errorResponse(e.message || 'Internal server error', e.statusCode || 500, e.code || 'INTERNAL_ERROR');
  }
}
