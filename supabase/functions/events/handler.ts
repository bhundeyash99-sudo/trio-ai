import { z } from 'zod';
import { requireFirebaseAuth } from '../_shared/auth.ts';
import type { TokenVerifier } from '../_shared/auth.ts';
import { errorResponse, handleCorsPreflight, jsonResponse, parseJsonBody } from '../_shared/cors.ts';
import { getOwnedEvent, summarizeEventRow } from '../_shared/eventStore.ts';

const EVENT_ID_PATTERN = /^[a-zA-Z0-9_-]{4,80}$/;

const checklistActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('add'),
    taskName: z.string().trim().min(1).max(160),
    description: z.string().max(500).optional().default(''),
    category: z
      .enum(['Before the event', 'During the event', 'After the event'])
      .default('Before the event'),
    priority: z.enum(['Critical', 'High', 'Medium', 'Low']).default('Medium'),
    assignedResponsibility: z.string().trim().min(1).max(100).default('Event Coordinator'),
    deadlineLabel: z.string().trim().max(80).default('Before event')
  }),
  z.object({
    action: z.literal('toggle'),
    taskId: z.string().min(1)
  }),
  z.object({
    action: z.literal('update'),
    taskId: z.string().min(1),
    taskName: z.string().trim().min(1).max(160).optional(),
    description: z.string().max(500).optional(),
    category: z.enum(['Before the event', 'During the event', 'After the event']).optional(),
    priority: z.enum(['Critical', 'High', 'Medium', 'Low']).optional(),
    assignedResponsibility: z.string().trim().min(1).max(100).optional(),
    deadlineLabel: z.string().trim().max(80).optional(),
    completed: z.boolean().optional()
  }),
  z.object({
    action: z.literal('delete'),
    taskId: z.string().min(1)
  })
]);

function extractSubSegments(pathname: string): string[] {
  const cleaned = pathname.replace(/\/+$/, '');
  const idx = cleaned.indexOf('/events');
  const tail = idx >= 0 ? cleaned.slice(idx + '/events'.length) : cleaned;
  return tail.split('/').filter(Boolean);
}

function assertValidEventId(rawId: string): string {
  if (!EVENT_ID_PATTERN.test(String(rawId || ''))) {
    const err = new Error('Invalid event ID format.') as Error & { statusCode?: number; code?: string };
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  return rawId;
}

export async function handleEventsRequest(
  req: Request,
  deps: {
    supabase: any;
    firebaseProjectId?: string;
    verifyIdToken?: TokenVerifier;
  }
): Promise<Response> {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    let body: Record<string, unknown> | null = null;
    if (req.method !== 'GET' && req.method !== 'DELETE' && req.method !== 'HEAD') {
      body = await parseJsonBody(req);
    }

    const authResult = await requireFirebaseAuth(req, body, {
      projectId: deps.firebaseProjectId || 'trio-ai-8688e',
      verifyIdToken: deps.verifyIdToken
    });
    if ('error' in authResult) return authResult.error;
    const { uid } = authResult.user;

    const url = new URL(req.url);
    const segments = extractSubSegments(url.pathname);

    // GET /events
    if (req.method === 'GET' && segments.length === 0) {
      const { data: rows, error } = await deps.supabase
        .from('events')
        .select('*')
        .eq('user_id', uid)
        .order('created_at', { ascending: false });

      if (error) throw new Error(error.message);
      const eventIds = (rows || []).map((r: any) => r.id);
      const countsByEvent = new Map<string, { total: number; completed: number }>();

      if (eventIds.length > 0) {
        const { data: chkRows, error: chkErr } = await deps.supabase
          .from('event_checklist_items')
          .select('event_id, completed')
          .eq('user_id', uid)
          .in('event_id', eventIds);

        if (chkErr) throw new Error(chkErr.message);
        for (const row of chkRows || []) {
          const entry = countsByEvent.get(row.event_id) || { total: 0, completed: 0 };
          entry.total += 1;
          if (row.completed) entry.completed += 1;
          countsByEvent.set(row.event_id, entry);
        }
      }

      return jsonResponse(
        {
          events: (rows || []).map((r: any) =>
            summarizeEventRow(r, countsByEvent.get(r.id) || { total: 0, completed: 0 })
          )
        },
        200
      );
    }

    if (segments.length >= 1) {
      const eventId = assertValidEventId(segments[0]);
      const action = segments[1] || '';

      // GET /events/:id
      if (req.method === 'GET' && !action) {
        const event = await getOwnedEvent(deps.supabase, eventId, uid);
        if (!event) return errorResponse('Event not found', 404, 'EVENT_NOT_FOUND');
        return jsonResponse({ event }, 200);
      }

      // DELETE /events/:id
      if (req.method === 'DELETE' && !action) {
        const { data: deletedRows, error } = await deps.supabase
          .from('events')
          .delete()
          .eq('id', eventId)
          .eq('user_id', uid)
          .select('id');

        if (error) throw new Error(error.message);
        if (!deletedRows || deletedRows.length === 0) {
          return errorResponse('Event not found', 404, 'EVENT_NOT_FOUND');
        }
        return jsonResponse({ deleted: true, id: eventId }, 200);
      }

      // GET /events/:id/agents
      if (req.method === 'GET' && action === 'agents') {
        const event = await getOwnedEvent(deps.supabase, eventId, uid);
        if (!event) return errorResponse('Event not found', 404, 'EVENT_NOT_FOUND');
        return jsonResponse(
          {
            eventId: event.id,
            pipelineStatus: event.pipelineStatus,
            error: event.error,
            agentStatuses: event.agentStatuses,
            currentCycle: event.currentCycle,
            maxCycles: event.maxCycles,
            executionHistory: event.executionHistory || [],
            mastermindOutput: event.mastermindOutput,
            workhorseOutput: event.workhorseOutput,
            devilsAdvocateOutput: event.devilsAdvocateOutput,
            revisionCycles: event.revisionCycles || [],
            resolvedIssues: event.resolvedIssues || [],
            unresolvedIssues: event.unresolvedIssues || []
          },
          200
        );
      }

      // GET /events/:id/budget
      if (req.method === 'GET' && action === 'budget') {
        const event = await getOwnedEvent(deps.supabase, eventId, uid);
        if (!event) return errorResponse('Event not found', 404, 'EVENT_NOT_FOUND');
        return jsonResponse(
          {
            eventId: event.id,
            totalBudget: event.input?.totalBudget ?? null,
            currency: event.input?.currency || 'INR',
            budgetAllocation: event.workhorseOutput?.budgetAllocation || [],
            budgetAnalysis: event.verification?.budgetAnalysis || null
          },
          200
        );
      }

      // GET /events/:id/checklist
      if (req.method === 'GET' && action === 'checklist') {
        const event = await getOwnedEvent(deps.supabase, eventId, uid);
        if (!event) return errorResponse('Event not found', 404, 'EVENT_NOT_FOUND');
        const checklist = event.checklist || [];
        const completed = checklist.filter((t: any) => t.completed).length;
        return jsonResponse(
          {
            eventId: event.id,
            checklist,
            progress: {
              completed,
              total: checklist.length,
              percentage: checklist.length > 0 ? Math.round((completed / checklist.length) * 100) : 0
            }
          },
          200
        );
      }

      // POST /events/:id/checklist
      if (req.method === 'POST' && action === 'checklist') {
        const { data: ownedEvent, error: ownerErr } = await deps.supabase
          .from('events')
          .select('id')
          .eq('id', eventId)
          .eq('user_id', uid)
          .maybeSingle();

        if (ownerErr) throw new Error(ownerErr.message);
        if (!ownedEvent) return errorResponse('Event not found', 404, 'EVENT_NOT_FOUND');

        const payload = checklistActionSchema.parse(body || {});

        if (payload.action === 'add') {
          const { data: existingRows } = await deps.supabase
            .from('event_checklist_items')
            .select('sort_order')
            .eq('event_id', eventId)
            .eq('user_id', uid);
          const maxSort = Math.max(-1, ...(existingRows || []).map((r: any) => r.sort_order || 0));

          const newItemId = `chk-${crypto.randomUUID().slice(0, 8)}`;
          const { error: insErr } = await deps.supabase.from('event_checklist_items').insert({
            event_id: eventId,
            id: newItemId,
            user_id: uid,
            task_name: payload.taskName,
            description: payload.description,
            category: payload.category,
            priority: payload.priority,
            assigned_responsibility: payload.assignedResponsibility,
            deadline_days_before: 3,
            deadline_label: payload.deadlineLabel,
            completed: false,
            sort_order: maxSort + 1
          });
          if (insErr) throw new Error(insErr.message);
        } else if (payload.action === 'toggle') {
          const { data: item, error: getErr } = await deps.supabase
            .from('event_checklist_items')
            .select('id, completed')
            .eq('event_id', eventId)
            .eq('user_id', uid)
            .eq('id', payload.taskId)
            .maybeSingle();

          if (getErr) throw new Error(getErr.message);
          if (!item) return errorResponse('Checklist item not found', 404, 'CHECKLIST_ITEM_NOT_FOUND');

          const { error: updErr } = await deps.supabase
            .from('event_checklist_items')
            .update({ completed: !item.completed })
            .eq('event_id', eventId)
            .eq('user_id', uid)
            .eq('id', payload.taskId);
          if (updErr) throw new Error(updErr.message);
        } else if (payload.action === 'update') {
          const patch: Record<string, unknown> = {};
          if (payload.taskName !== undefined) patch.task_name = payload.taskName;
          if (payload.description !== undefined) patch.description = payload.description;
          if (payload.category !== undefined) patch.category = payload.category;
          if (payload.priority !== undefined) patch.priority = payload.priority;
          if (payload.assignedResponsibility !== undefined) {
            patch.assigned_responsibility = payload.assignedResponsibility;
          }
          if (payload.deadlineLabel !== undefined) patch.deadline_label = payload.deadlineLabel;
          if (payload.completed !== undefined) patch.completed = payload.completed;

          const { data: updatedRows, error: updErr } = await deps.supabase
            .from('event_checklist_items')
            .update(patch)
            .eq('event_id', eventId)
            .eq('user_id', uid)
            .eq('id', payload.taskId)
            .select('id');
          if (updErr) throw new Error(updErr.message);
          if (!updatedRows || updatedRows.length === 0) {
            return errorResponse('Checklist item not found', 404, 'CHECKLIST_ITEM_NOT_FOUND');
          }
        } else if (payload.action === 'delete') {
          const { data: delRows, error: delErr } = await deps.supabase
            .from('event_checklist_items')
            .delete()
            .eq('event_id', eventId)
            .eq('user_id', uid)
            .eq('id', payload.taskId)
            .select('id');
          if (delErr) throw new Error(delErr.message);
          if (!delRows || delRows.length === 0) {
            return errorResponse('Checklist item not found', 404, 'CHECKLIST_ITEM_NOT_FOUND');
          }
        }

        const refreshed = await getOwnedEvent(deps.supabase, eventId, uid);
        const checklist = refreshed?.checklist || [];
        const completed = checklist.filter((t: any) => t.completed).length;
        return jsonResponse(
          {
            checklist,
            progress: {
              completed,
              total: checklist.length,
              percentage: checklist.length > 0 ? Math.round((completed / checklist.length) * 100) : 0
            }
          },
          200
        );
      }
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
