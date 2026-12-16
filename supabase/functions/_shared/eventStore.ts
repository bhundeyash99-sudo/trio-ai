import { decryptApiKey } from './crypto.ts';
import {
  AI_CONNECTION_STATUS,
  AVAILABLE_GEMINI_MODELS,
  DEFAULT_AGENT_MODELS,
  DEFAULT_GEMINI_MODEL,
  isValidKeyShape,
  maskApiKey
} from './models.ts';

export function hydrateEventRow(
  row: any,
  checklistRows: any[] = [],
  logRows: any[] = [],
  revisionRows: any[] = []
) {
  return {
    id: row.id,
    userId: row.user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    input: row.input,
    pipelineStatus: row.pipeline_status,
    error: row.error ?? null,
    agentStatuses: row.agent_statuses,
    currentCycle: row.current_cycle,
    maxCycles: row.max_cycles,
    executionHistory: logRows.map((l) => ({
      timestamp: l.timestamp,
      agent: l.agent,
      phase: l.phase,
      status: l.status,
      cycle: l.cycle,
      message: l.message,
      meta: l.meta ?? null
    })),
    mastermindOutput: row.mastermind_output ?? null,
    workhorseOutput: row.workhorse_output ?? null,
    devilsAdvocateOutput: row.devils_advocate_output ?? null,
    revisionCycles: revisionRows.map((r) => ({
      cycleNumber: r.cycle_number,
      timestamp: r.timestamp,
      assessment: r.assessment,
      issueCount: r.issue_count,
      mandatoryIssueCount: r.mandatory_issue_count,
      deterministicErrorCount: r.deterministic_error_count,
      auditSummary: r.audit_summary,
      issuesSnapshot: r.issues_snapshot || []
    })),
    resolvedIssues: row.resolved_issues || [],
    unresolvedIssues: row.unresolved_issues || [],
    scheduleOptions: row.schedule_options ?? null,
    selectedScheduleOption: row.selected_schedule_option || 'OPTION_A',
    verification: row.verification ?? null,
    checklist: checklistRows.map((c) => ({
      id: c.id,
      taskName: c.task_name,
      description: c.description || '',
      category: c.category,
      priority: c.priority,
      assignedResponsibility: c.assigned_responsibility,
      deadlineDaysBefore: c.deadline_days_before,
      deadlineLabel: c.deadline_label,
      completed: Boolean(c.completed)
    }))
  };
}

export function summarizeEventRow(row: any, checklistCount = { total: 0, completed: 0 }) {
  const input = row.input || {};
  return {
    id: row.id,
    eventName: row.event_name ?? input.eventName,
    eventType: row.event_type ?? input.eventType,
    startDate: row.start_date ?? input.startDate,
    eventDates: row.event_dates ?? input.eventDates,
    durationDays: row.duration_days ?? input.durationDays,
    guestCount: row.guest_count ?? input.guestCount,
    totalBudget: Number(row.total_budget ?? input.totalBudget),
    currency: row.currency ?? input.currency,
    pipelineStatus: row.pipeline_status,
    agentStatuses: row.agent_statuses,
    verificationStatus: row.verification_status ?? row.verification?.verificationStatus ?? null,
    selectedScheduleOption: row.selected_schedule_option || 'OPTION_A',
    checklistProgress: checklistCount,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export async function getOwnedEvent(supabase: any, eventId: string, userId: string) {
  const { data: evRow, error: evErr } = await supabase
    .from('events')
    .select('*')
    .eq('id', eventId)
    .eq('user_id', userId)
    .maybeSingle();

  if (evErr) throw new Error(evErr.message);
  if (!evRow) return null;

  const [chkRes, logRes, revRes] = await Promise.all([
    supabase
      .from('event_checklist_items')
      .select('*')
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .order('sort_order', { ascending: true }),
    supabase
      .from('event_execution_logs')
      .select('*')
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .order('timestamp', { ascending: true })
      .order('id', { ascending: true }),
    supabase
      .from('event_revision_cycles')
      .select('*')
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .order('cycle_number', { ascending: true })
  ]);

  if (chkRes.error) throw new Error(chkRes.error.message);
  if (logRes.error) throw new Error(logRes.error.message);
  if (revRes.error) throw new Error(revRes.error.message);

  return hydrateEventRow(evRow, chkRes.data || [], logRes.data || [], revRes.data || []);
}

export async function getUserAiConfigPublic(
  supabase: any,
  userId: string,
  encryptionSecret: string
) {
  const { data: row, error } = await supabase
    .from('user_ai_configs')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(error.message);

  const modelPrefs = {
    defaultModel: row?.default_model || DEFAULT_GEMINI_MODEL,
    agentModels: {
      mastermind: row?.agent_models?.mastermind || DEFAULT_AGENT_MODELS.mastermind,
      workhorse: row?.agent_models?.workhorse || DEFAULT_AGENT_MODELS.workhorse,
      devilsAdvocate: row?.agent_models?.devilsAdvocate || DEFAULT_AGENT_MODELS.devilsAdvocate
    }
  };

  if (row?.encrypted_api_key) {
    try {
      const plain = await decryptApiKey(row.encrypted_api_key, encryptionSecret);
      if (!isValidKeyShape(plain)) {
        throw new Error('Invalid decrypted key shape');
      }
      return {
        configured: true,
        status: row.connection_status || AI_CONNECTION_STATUS.CONNECTED,
        maskedKey: row.masked_key || maskApiKey(plain),
        source: 'user',
        model: modelPrefs.defaultModel,
        agentModels: modelPrefs.agentModels,
        availableModels: AVAILABLE_GEMINI_MODELS,
        lastCheckedAt: row.last_checked_at || null,
        lastError: row.last_error || null
      };
    } catch {
      return {
        configured: false,
        status: AI_CONNECTION_STATUS.CONNECTION_FAILED,
        maskedKey: row.masked_key || null,
        source: 'user',
        model: modelPrefs.defaultModel,
        agentModels: modelPrefs.agentModels,
        availableModels: AVAILABLE_GEMINI_MODELS,
        lastCheckedAt: row.last_checked_at || null,
        lastError: 'Stored key could not be decrypted. Please re-enter your API key.'
      };
    }
  }

  return {
    configured: false,
    status: AI_CONNECTION_STATUS.NOT_CONFIGURED,
    maskedKey: null,
    source: 'none',
    model: modelPrefs.defaultModel,
    agentModels: modelPrefs.agentModels,
    availableModels: AVAILABLE_GEMINI_MODELS,
    lastCheckedAt: null,
    lastError: null
  };
}

/**
 * Resolves ONLY the specified Firebase UID's decrypted personal Gemini key & model prefs.
 * Strict BYOK: zero fallback to environment/global or other users' credentials.
 */
export async function getUserActiveApiKeyAndPrefs(
  supabase: any,
  userId: string,
  encryptionSecret: string
) {
  if (!userId || userId === 'default') {
    return { apiKey: null, source: 'none', modelPrefs: { defaultModel: DEFAULT_GEMINI_MODEL, agentModels: { ...DEFAULT_AGENT_MODELS } } };
  }

  const { data: row, error } = await supabase
    .from('user_ai_configs')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(error.message);

  const modelPrefs = {
    defaultModel: row?.default_model || DEFAULT_GEMINI_MODEL,
    agentModels: {
      mastermind: row?.agent_models?.mastermind || DEFAULT_AGENT_MODELS.mastermind,
      workhorse: row?.agent_models?.workhorse || DEFAULT_AGENT_MODELS.workhorse,
      devilsAdvocate: row?.agent_models?.devilsAdvocate || DEFAULT_AGENT_MODELS.devilsAdvocate
    }
  };

  if (row?.encrypted_api_key) {
    try {
      const plain = await decryptApiKey(row.encrypted_api_key, encryptionSecret);
      if (isValidKeyShape(plain)) {
        return { apiKey: plain, source: 'user', modelPrefs };
      }
    } catch {
      return { apiKey: null, source: 'none', decryptionError: true, modelPrefs };
    }
  }

  return { apiKey: null, source: 'none', modelPrefs };
}
