import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, KeyRound, Loader2, Sparkles } from 'lucide-react';
import { api } from '../services/api.js';
import { useAiConfig } from '../context/AiConfigContext.jsx';
import { useEventTheme } from '../context/EventThemeContext.jsx';
import { getTodayIsoDate } from '../utils/dateHelpers.js';
import { StepBasicInfo } from '../components/wizard/StepBasicInfo.jsx';
import { StepDuration } from '../components/wizard/StepDuration.jsx';
import { StepScheduling } from '../components/wizard/StepScheduling.jsx';
import { StepRequirements } from '../components/wizard/StepRequirements.jsx';
import { StepReview } from '../components/wizard/StepReview.jsx';
import { ErrorBanner } from '../components/common/ErrorBanner.jsx';

const STEPS = [
  { id: 1, label: 'Basic Info' },
  { id: 2, label: 'Duration' },
  { id: 3, label: 'Scheduling' },
  { id: 4, label: 'Requirements' },
  { id: 5, label: 'Review' }
];

const INITIAL_FORM = {
  eventName: '',
  eventType: 'College Fest',
  startDate: getTodayIsoDate(),
  guestCount: 150,
  totalBudget: 150000,
  currency: 'INR',
  durationDays: 1,
  schedulingMode: 'TRIO_OPTIMIZED',
  preferredStartTime: '09:30',
  preferredEndTime: '17:30',
  preferredTimingsFlexible: true,
  earliestPermittedStart: '07:00',
  latestPermittedFinish: '22:00',
  dayRestrictions: [],
  guestArrivalTime: '',
  actualEventStartTime: '',
  fixedActivities: [],
  knownActivityDurations: [],
  requireLunchBreak: true,
  lunchBreakMinutes: 45,
  requireDinnerBreak: false,
  dinnerBreakMinutes: 60,
  requireRefreshmentBreaks: true,
  refreshmentBreakMinutes: 15,
  setupTimeMinutes: 30,
  cleanupTimeMinutes: 30,
  minTransitionMinutes: 10,
  sequentialRules: [],
  allowParallelSessions: false,
  availableParallelTracks: 2,
  availableResources: [],
  venueRestrictions: '',
  specialRequirements: ''
};

export function CreateEventPage() {
  const navigate = useNavigate();
  const { aiStatus, openSetupModal } = useAiConfig();
  const { activeTheme, applyEventTheme, resetEventTheme } = useEventTheme();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    applyEventTheme(form.eventType, form.eventName);
  }, [form.eventType, form.eventName, applyEventTheme]);

  useEffect(() => () => resetEventTheme(), [resetEventTheme]);

  const updateForm = (patch) => {
    setForm((prev) => {
      const next = { ...prev, ...patch };
      if (patch.durationDays !== undefined) {
        const limit = Number(patch.durationDays) || 1;
        next.dayRestrictions = (prev.dayRestrictions || []).filter(
          (dr) => dr.dayNumber <= limit
        );
        next.fixedActivities = (prev.fixedActivities || []).filter(
          (fa) => fa.dayNumber <= limit
        );
      }
      return next;
    });
    setErrors({});
  };

  const validateStep = (targetStep) => {
    const nextErrors = {};
    if (targetStep === 1) {
      if (!form.eventName || form.eventName.trim().length < 2) {
        nextErrors.eventName = 'Please enter an event name (at least 2 characters).';
      }
      if (!form.startDate) {
        nextErrors.startDate = 'Please select a start date.';
      }
      if (!form.guestCount || Number(form.guestCount) < 1) {
        nextErrors.guestCount = 'Guest count must be at least 1.';
      }
      if (!form.totalBudget || Number(form.totalBudget) <= 0) {
        nextErrors.totalBudget = 'Budget must be greater than 0.';
      }
    }

    if (targetStep === 2) {
      if (!form.durationDays || form.durationDays < 1 || form.durationDays > 14) {
        nextErrors.durationDays = 'Duration must be between 1 and 14 days.';
      }
    }

    if (targetStep === 3) {
      if (form.latestPermittedFinish <= form.earliestPermittedStart) {
        nextErrors.latestPermittedFinish =
          'Latest permitted finish must be after earliest permitted start.';
      }
      if (form.schedulingMode === 'USER_DEFINED') {
        if (!form.preferredStartTime || !form.preferredEndTime) {
          nextErrors.preferredStartTime =
            'Preferred start and finish times are required when you choose estimated timings.';
        } else {
          if (form.preferredEndTime <= form.preferredStartTime) {
            nextErrors.preferredEndTime =
              'Preferred finish must be after preferred start.';
          }
          if (form.preferredStartTime < form.earliestPermittedStart) {
            nextErrors.preferredStartTime =
              'Preferred start cannot be earlier than earliest permitted start.';
          }
          if (form.preferredEndTime > form.latestPermittedFinish) {
            nextErrors.preferredEndTime =
              'Preferred finish cannot be later than latest permitted finish.';
          }
        }
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleNext = () => {
    if (validateStep(step)) {
      setStep((s) => Math.min(5, s + 1));
    }
  };

  const handleGenerate = async () => {
    setSubmitError('');
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        guestCount: Number(form.guestCount),
        totalBudget: Number(form.totalBudget),
        durationDays: Number(form.durationDays),
        lunchBreakMinutes: form.lunchBreakMinutes === '' ? 45 : Number(form.lunchBreakMinutes),
        dinnerBreakMinutes: form.dinnerBreakMinutes === '' ? 60 : Number(form.dinnerBreakMinutes),
        refreshmentBreakMinutes:
          form.refreshmentBreakMinutes === '' ? 15 : Number(form.refreshmentBreakMinutes),
        setupTimeMinutes: form.setupTimeMinutes === '' ? 30 : Number(form.setupTimeMinutes),
        cleanupTimeMinutes: form.cleanupTimeMinutes === '' ? 30 : Number(form.cleanupTimeMinutes),
        minTransitionMinutes:
          form.minTransitionMinutes === '' ? 10 : Number(form.minTransitionMinutes),
        availableParallelTracks: form.allowParallelSessions
          ? Math.max(2, Number(form.availableParallelTracks) || 2)
          : 1
      };
      const idempotencyKey = `trio-${Date.now()}-${form.eventName.slice(0, 12)}`;
      const res = await api.generateEvent(payload, idempotencyKey);
      navigate(`/events/${res.eventId}`);
    } catch (err) {
      const detailsMsg = Array.isArray(err.details) && err.details.length > 0
        ? err.details.map((d) => (d.path ? `${d.path}: ${d.message}` : d.message)).join('; ')
        : '';
      setSubmitError(detailsMsg || err.message || 'Failed to start TRIO AI generation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Create New Event</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Complete the 5-step blueprint so TRIO AI can plan, schedule, audit, and verify your event.
          </p>
        </div>
        <div
          key={activeTheme.key}
          className="animate-theme-switch inline-flex items-center gap-2 rounded-full border bg-white px-3 py-1.5 text-xs font-medium text-slate-800 dark:bg-[#101727] dark:text-slate-200"
          style={{ borderColor: activeTheme.softBorder }}
        >
          <span>{activeTheme.primaryEmoji}</span>
          <span>{form.eventType}</span>
        </div>
      </div>

      {/* Stepper */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101727]">
        <div className="flex items-center justify-between gap-2 overflow-x-auto">
          {STEPS.map((s, idx) => {
            const done = step > s.id;
            const current = step === s.id;
            return (
              <React.Fragment key={s.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (s.id < step || validateStep(step)) setStep(s.id);
                  }}
                  className="flex shrink-0 items-center gap-2 text-left"
                >
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold transition-colors ${
                      done
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : current
                          ? 'border-violet-500 bg-violet-600 text-white'
                          : 'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-400'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : s.id}
                  </span>
                  <span
                    className={`text-xs font-medium ${
                      current ? 'text-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {s.label}
                  </span>
                </button>
                {idx < STEPS.length - 1 && (
                  <div className="hidden h-px flex-1 bg-slate-200 dark:bg-slate-800 sm:block" />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {submitError && (
        <ErrorBanner
          title="Could not start generation"
          message={submitError}
          onDismiss={() => setSubmitError('')}
        />
      )}

      {/* Active Step Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727] sm:p-7">
        {step === 1 && (
          <StepBasicInfo data={form} onChange={updateForm} errors={errors} />
        )}
        {step === 2 && (
          <StepDuration data={form} onChange={updateForm} errors={errors} />
        )}
        {step === 3 && (
          <StepScheduling data={form} onChange={updateForm} errors={errors} />
        )}
        {step === 4 && <StepRequirements data={form} onChange={updateForm} />}
        {step === 5 && <StepReview data={form} onEditStep={(s) => setStep(s)} />}

        {/* Footer Controls */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
          <button
            type="button"
            disabled={step === 1 || submitting}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-4 text-xs font-medium text-slate-800 hover:border-slate-400 disabled:opacity-45 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-200 dark:hover:border-slate-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          {step < 5 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-violet-600 px-5 text-xs font-semibold text-white transition-colors hover:bg-violet-500"
            >
              <span>Continue</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : !aiStatus.configured ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-amber-700 dark:text-amber-300">
                Demo Mode: Connect a Gemini API key to enable AI generation.
              </span>
              <button
                type="button"
                onClick={openSetupModal}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Connect Gemini API Key</span>
              </button>
              <button
                type="button"
                disabled
                title="Connect your Gemini API key to activate TRIO AI agents"
                className="inline-flex h-10 cursor-not-allowed items-center gap-2 rounded-lg border border-slate-200 bg-slate-100 px-5 text-xs font-semibold text-slate-400 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-500"
              >
                <Sparkles className="h-4 w-4" />
                <span>Generate My Event Plan</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleGenerate}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-violet-600 px-6 text-xs font-semibold text-white transition-colors hover:bg-violet-500 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Launching TRIO Agents...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Generate My Event Plan</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
