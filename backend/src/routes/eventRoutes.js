import crypto from 'node:crypto';
import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { eventInputSchema, normalizeEventInput } from '../schemas/eventInputSchema.js';
import { AGENT_STATUS, executeTrioOrchestration } from '../agents/orchestrator.js';
import { buildScheduleOptions } from '../engines/schedulingEngine.js';
import { runFinalVerification } from '../engines/validationEngine.js';
import { aiGenerationLimiter } from '../middleware/rateLimiter.js';
import { generateStructuredAgentResponse } from '../services/geminiService.js';
import { keyManager as defaultKeyManager } from '../services/keyManager.js';
import { resolveAccountId } from './aiConfigRoutes.js';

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

const selectScheduleSchema = z.object({
  option: z.enum(['OPTION_A', 'OPTION_B', 'REQUEST_ALTERNATIVE'])
});

const reviseSchema = z.object({
  instructions: z.string().max(1500).optional().default(''),
  updatedInput: z.record(z.any()).optional()
});

function computePayloadHash(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function summarizeEvent(ev) {
  const checklist = ev.checklist || [];
  const completedTasks = checklist.filter((t) => t.completed).length;
  return {
    id: ev.id,
    eventName: ev.input.eventName,
    eventType: ev.input.eventType,
    startDate: ev.input.startDate,
    eventDates: ev.input.eventDates,
    durationDays: ev.input.durationDays,
    guestCount: ev.input.guestCount,
    totalBudget: ev.input.totalBudget,
    currency: ev.input.currency,
    pipelineStatus: ev.pipelineStatus,
    agentStatuses: ev.agentStatuses,
    verificationStatus: ev.verification?.verificationStatus || null,
    selectedScheduleOption: ev.selectedScheduleOption || 'OPTION_A',
    checklistProgress: {
      completed: completedTasks,
      total: checklist.length
    },
    createdAt: ev.createdAt,
    updatedAt: ev.updatedAt
  };
}

export function createEventRouter({
  store,
  llmGenerate = generateStructuredAgentResponse,
  requireLiveKey = true,
  keyManager = defaultKeyManager
}) {
  const router = Router();
  const inFlightHashes = new Map();

  // List all events
  router.get('/events', async (_req, res, next) => {
    try {
      const events = await store.listEvents();
      res.json({
        events: events.map(summarizeEvent)
      });
    } catch (err) {
      next(err);
    }
  });

  // Generate a new event plan via the 3-agent TRIO pipeline
  router.post('/events/generate', aiGenerationLimiter, async (req, res, next) => {
    try {
      const userId = resolveAccountId(req);
      if (requireLiveKey && llmGenerate === generateStructuredAgentResponse) {
        const active = await keyManager.getActiveApiKey(userId);
        if (!active.apiKey) {
          return res.status(503).json({
            error:
              'No Gemini API key is configured. Connect your Gemini API key in Settings or the setup screen before generating an event plan.',
            code: 'MISSING_GEMINI_API_KEY'
          });
        }
      }

      const rawPayload = req.body?.input || req.body;
      const syncMode = Boolean(req.body?.sync || req.query?.sync === 'true');
      const parsed = eventInputSchema.parse(rawPayload);
      const normalizedInput = normalizeEventInput(parsed);

      const idempotencyKey = req.get('x-idempotency-key') || computePayloadHash(normalizedInput);
      const existingId = inFlightHashes.get(idempotencyKey);
      if (existingId) {
        const existingEvent = await store.getEvent(existingId);
        if (existingEvent && existingEvent.pipelineStatus === 'running') {
          return res.status(200).json({
            eventId: existingEvent.id,
            deduplicated: true,
            event: existingEvent
          });
        }
      }

      const eventId = uuidv4();
      const now = new Date().toISOString();

      const initialRecord = {
        id: eventId,
        createdAt: now,
        updatedAt: now,
        input: normalizedInput,
        pipelineStatus: 'running',
        error: null,
        agentStatuses: {
          mastermind: AGENT_STATUS.WAITING,
          workhorse: AGENT_STATUS.WAITING,
          devilsAdvocate: AGENT_STATUS.WAITING
        },
        currentCycle: 0,
        maxCycles: 3,
        executionHistory: [],
        mastermindOutput: null,
        workhorseOutput: null,
        devilsAdvocateOutput: null,
        revisionCycles: [],
        resolvedIssues: [],
        unresolvedIssues: [],
        scheduleOptions: null,
        selectedScheduleOption: 'OPTION_A',
        verification: null,
        checklist: []
      };

      await store.saveEvent(initialRecord);
      inFlightHashes.set(idempotencyKey, eventId);

      const runPipeline = async () => {
        try {
          await executeTrioOrchestration({
            normalizedInput,
            llmGenerate,
            userId,
            keyManager,
            onProgress: async (progressState) => {
              await store.updateEvent(eventId, (prev) => ({
                ...prev,
                ...progressState
              }));
            }
          });
        } catch (err) {
          await store.updateEvent(eventId, (prev) => ({
            ...prev,
            pipelineStatus: 'failed',
            error: {
              message: err.message || 'Pipeline failed',
              code: err.code || 'PIPELINE_FAILED'
            }
          }));
          if (syncMode) throw err;
        } finally {
          inFlightHashes.delete(idempotencyKey);
        }
      };

      if (syncMode) {
        await runPipeline();
        const completed = await store.getEvent(eventId);
        return res.status(200).json({ eventId, event: completed });
      }

      // Async execution so the client can inspect live agent transitions via GET /events/:id/agents
      void runPipeline();
      return res.status(202).json({
        eventId,
        status: 'running',
        event: initialRecord
      });
    } catch (err) {
      next(err);
    }
  });

  // Get full event details
  router.get('/events/:id', async (req, res, next) => {
    try {
      const event = await store.getEvent(req.params.id);
      if (!event) {
        return res.status(404).json({ error: 'Event not found', code: 'EVENT_NOT_FOUND' });
      }
      res.json({ event });
    } catch (err) {
      next(err);
    }
  });

  // Delete an event
  router.delete('/events/:id', async (req, res, next) => {
    try {
      const deleted = await store.deleteEvent(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: 'Event not found', code: 'EVENT_NOT_FOUND' });
      }
      res.json({ deleted: true, id: req.params.id });
    } catch (err) {
      next(err);
    }
  });

  // Get live agent activity and execution history
  router.get('/events/:id/agents', async (req, res, next) => {
    try {
      const event = await store.getEvent(req.params.id);
      if (!event) {
        return res.status(404).json({ error: 'Event not found', code: 'EVENT_NOT_FOUND' });
      }
      res.json({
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
      });
    } catch (err) {
      next(err);
    }
  });

  // Revise plan (optionally updating restrictions or instructions)
  router.post('/events/:id/revise', aiGenerationLimiter, async (req, res, next) => {
    try {
      const userId = resolveAccountId(req);
      if (requireLiveKey && llmGenerate === generateStructuredAgentResponse) {
        const active = await keyManager.getActiveApiKey(userId);
        if (!active.apiKey) {
          return res.status(503).json({
            error: 'No Gemini API key is configured. Connect your Gemini API key first.',
            code: 'MISSING_GEMINI_API_KEY'
          });
        }
      }

      const event = await store.getEvent(req.params.id);
      if (!event) {
        return res.status(404).json({ error: 'Event not found', code: 'EVENT_NOT_FOUND' });
      }
      if (event.pipelineStatus === 'running') {
        return res.status(409).json({
          error: 'An agent pipeline is already running for this event.',
          code: 'PIPELINE_ALREADY_RUNNING'
        });
      }

      const { instructions, updatedInput } = reviseSchema.parse(req.body || {});
      let nextInput = event.input;
      let forceMastermindRerun = false;

      if (updatedInput) {
        const merged = { ...event.input, ...updatedInput };
        const parsed = eventInputSchema.parse(merged);
        nextInput = normalizeEventInput(parsed);
        forceMastermindRerun =
          merged.durationDays !== event.input.durationDays ||
          merged.eventType !== event.input.eventType;
      }

      await store.updateEvent(event.id, (prev) => ({
        ...prev,
        input: nextInput,
        pipelineStatus: 'running',
        error: null
      }));

      const syncMode = Boolean(req.body?.sync || req.query?.sync === 'true');
      const runRevision = async () => {
        try {
          await executeTrioOrchestration({
            normalizedInput: nextInput,
            existingState: forceMastermindRerun ? null : event,
            userRevisionInstructions: instructions || 'Re-evaluate and optimize schedule and budget.',
            llmGenerate,
            userId,
            keyManager,
            onProgress: async (progressState) => {
              await store.updateEvent(event.id, (prev) => ({
                ...prev,
                ...progressState
              }));
            }
          });
        } catch (err) {
          await store.updateEvent(event.id, (prev) => ({
            ...prev,
            pipelineStatus: 'failed',
            error: { message: err.message, code: err.code || 'REVISION_FAILED' }
          }));
          if (syncMode) throw err;
        }
      };

      if (syncMode) {
        await runRevision();
        const updated = await store.getEvent(event.id);
        return res.json({ event: updated });
      }

      void runRevision();
      return res.status(202).json({ eventId: event.id, status: 'running' });
    } catch (err) {
      next(err);
    }
  });

  // Select Option A, Option B, or recompute alternative schedule and re-run deterministic verification
  router.post('/events/:id/schedule/select', async (req, res, next) => {
    try {
      const event = await store.getEvent(req.params.id);
      if (!event) {
        return res.status(404).json({ error: 'Event not found', code: 'EVENT_NOT_FOUND' });
      }
      if (!event.workhorseOutput || !event.scheduleOptions) {
        return res.status(400).json({
          error: 'Schedule options are not available yet for this event.',
          code: 'SCHEDULE_NOT_READY'
        });
      }

      const { option } = selectScheduleSchema.parse(req.body || {});

      let nextScheduleOptions = event.scheduleOptions;
      let selectedOption = event.selectedScheduleOption || 'OPTION_A';

      if (option === 'REQUEST_ALTERNATIVE') {
        nextScheduleOptions = buildScheduleOptions(event.input, event.mastermindOutput);
        selectedOption = event.selectedScheduleOption || 'OPTION_A';
      } else {
        selectedOption = option;
      }

      const activeSchedule =
        selectedOption === 'OPTION_B'
          ? nextScheduleOptions.optionB.dayWiseSchedule
          : event.workhorseOutput.dayWiseSchedule;

      const activeDurationDays =
        selectedOption === 'OPTION_B'
          ? nextScheduleOptions.optionB.durationDays
          : event.input.durationDays;

      const verification = runFinalVerification({
        normalizedInput: event.input,
        activeSchedule,
        activeDurationDays,
        rawBudgetAllocation: event.workhorseOutput.budgetAllocation,
        devilsAdvocateOutput: event.devilsAdvocateOutput,
        revisionHistory: event.revisionCycles
      });

      const updated = await store.updateEvent(event.id, (prev) => ({
        ...prev,
        scheduleOptions: nextScheduleOptions,
        selectedScheduleOption: selectedOption,
        verification
      }));

      res.json({ event: updated });
    } catch (err) {
      next(err);
    }
  });

  // Manage smart checklist (add, toggle, update, delete)
  router.post('/events/:id/checklist', async (req, res, next) => {
    try {
      const event = await store.getEvent(req.params.id);
      if (!event) {
        return res.status(404).json({ error: 'Event not found', code: 'EVENT_NOT_FOUND' });
      }

      const payload = checklistActionSchema.parse(req.body);
      const updated = await store.updateEvent(event.id, (prev) => {
        const list = [...(prev.checklist || [])];

        if (payload.action === 'add') {
          list.push({
            id: `chk-${uuidv4().slice(0, 8)}`,
            taskName: payload.taskName,
            description: payload.description,
            category: payload.category,
            priority: payload.priority,
            assignedResponsibility: payload.assignedResponsibility,
            deadlineDaysBefore: 3,
            deadlineLabel: payload.deadlineLabel,
            completed: false
          });
        } else if (payload.action === 'toggle') {
          const idx = list.findIndex((t) => t.id === payload.taskId);
          if (idx === -1) {
            const err = new Error('Checklist item not found');
            err.statusCode = 404;
            throw err;
          }
          list[idx] = { ...list[idx], completed: !list[idx].completed };
        } else if (payload.action === 'update') {
          const idx = list.findIndex((t) => t.id === payload.taskId);
          if (idx === -1) {
            const err = new Error('Checklist item not found');
            err.statusCode = 404;
            throw err;
          }
          const { action: _a, taskId: _id, ...fields } = payload;
          list[idx] = { ...list[idx], ...fields };
        } else if (payload.action === 'delete') {
          const filtered = list.filter((t) => t.id !== payload.taskId);
          if (filtered.length === list.length) {
            const err = new Error('Checklist item not found');
            err.statusCode = 404;
            throw err;
          }
          return { ...prev, checklist: filtered };
        }

        return { ...prev, checklist: list };
      });

      const completed = updated.checklist.filter((t) => t.completed).length;
      res.json({
        checklist: updated.checklist,
        progress: {
          completed,
          total: updated.checklist.length,
          percentage:
            updated.checklist.length > 0
              ? Math.round((completed / updated.checklist.length) * 100)
              : 0
        }
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
