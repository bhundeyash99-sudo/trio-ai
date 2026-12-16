import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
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
import './CreateEventPage.css';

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
    if (!aiStatus.configured) {
      setSubmitError('Please add your personal Gemini API key in AI Settings to use TRIO AI.');
      return;
    }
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
      if (err.code === 'GEMINI_API_KEY_NOT_CONFIGURED') {
        setSubmitError('Please add your personal Gemini API key in AI Settings to use TRIO AI.');
      } else {
        setSubmitError(detailsMsg || err.message || 'Failed to start TRIO AI generation.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="trio-create w-full space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#092D3B] dark:text-[#FFF1D6]">
            Create New Event
          </h1>
          <p className="mt-1.5 text-sm text-[#123F50] dark:text-[#FFF1D6]/75">
            Complete the 5-step blueprint so TRIO AI can plan, schedule, audit, and verify your event.
          </p>
        </div>
        <div
          key={activeTheme.key}
          className="animate-theme-switch inline-flex items-center gap-2 rounded-full border border-[#367889]/35 bg-white px-3.5 py-1.5 text-xs font-medium text-[#092D3B] shadow-2xs dark:border-[#367889]/45 dark:bg-[#123F50] dark:text-[#FFF1D6]"
        >
          <span>{activeTheme.primaryEmoji}</span>
          <span>{form.eventType}</span>
        </div>
      </div>

      {/* Stepper */}
      <div className="trio-create-stepper rounded-2xl border border-[#367889]/30 px-6 py-4.5 shadow-[0_2px_12px_rgba(9,45,59,0.05)] dark:border-[#367889]/45 sm:px-8">
        <div className="relative z-10 flex items-center justify-between gap-3 overflow-x-auto">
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
                  className="flex shrink-0 items-center gap-2.5 text-left"
                >
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold transition-colors ${
                      done
                        ? 'border-[#367889] bg-[#367889]/15 text-[#092D3B] dark:border-[#367889] dark:bg-[#367889]/35 dark:text-[#FFF1D6]'
                        : current
                          ? 'border-[#092D3B] bg-[#092D3B] text-[#FFF1D6] shadow-[0_0_0_4px_rgba(245,212,94,0.38)] dark:border-[#F5D45E] dark:bg-[#F5D45E] dark:text-[#092D3B] dark:shadow-[0_0_0_4px_rgba(245,212,94,0.22)]'
                          : 'border-[#367889]/35 bg-white/85 text-[#367889] dark:border-[#367889]/45 dark:bg-[#092D3B] dark:text-[#FFF1D6]/70'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : s.id}
                  </span>
                  <span
                    className={`text-xs ${
                      current
                        ? 'font-semibold text-[#092D3B] dark:text-[#F5D45E]'
                        : done
                          ? 'font-medium text-[#123F50] dark:text-[#FFF1D6]'
                          : 'font-medium text-[#367889] dark:text-[#FFF1D6]/65'
                    }`}
                  >
                    {s.label}
                  </span>
                </button>
                {idx < STEPS.length - 1 && (
                  <div
                    className={`hidden h-px flex-1 sm:block ${
                      done
                        ? 'bg-[#367889]/70 dark:bg-[#F5D45E]/55'
                        : 'bg-[#367889]/25 dark:bg-[#367889]/35'
                    }`}
                  />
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
      <div className="rounded-2xl border border-[#367889]/30 bg-white bg-gradient-to-br from-[#FFF1D6]/45 via-white to-[#367889]/5 p-6 shadow-[0_2px_14px_rgba(9,45,59,0.05)] dark:border-[#367889]/45 dark:bg-[#123F50] dark:from-[#123F50] dark:via-[#123F50] dark:to-[#092D3B]/60 sm:p-8 lg:p-10">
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
        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#367889]/20 pt-6 dark:border-[#367889]/35">
          <button
            type="button"
            disabled={step === 1 || submitting}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#367889]/35 bg-white px-4 py-2.5 text-sm font-medium text-[#092D3B] transition hover:bg-[#FFF1D6]/70 disabled:opacity-45 dark:border-[#367889]/50 dark:bg-[#092D3B] dark:text-[#FFF1D6] dark:hover:bg-[#092D3B]/80"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          {step < 5 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#123F50] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#092D3B] dark:border dark:border-[#F5D45E]/45 dark:bg-[#123F50] dark:text-white dark:hover:bg-[#367889]"
            >
              <span>Continue</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : !aiStatus.configured ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-[#123F50] dark:text-[#F5D45E]">
                Please add your personal Gemini API key in AI Settings to use TRIO AI.
              </span>
              <Link
                to="/settings"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#123F50] px-4 text-xs font-semibold text-white transition hover:bg-[#092D3B] dark:border dark:border-[#F5D45E]/45 dark:bg-[#123F50] dark:text-white dark:hover:bg-[#367889]"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Open AI Settings</span>
              </Link>
              <button
                type="button"
                onClick={openSetupModal}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#367889]/40 bg-[#FFF1D6] px-4 text-xs font-semibold text-[#092D3B] transition hover:bg-[#FFF1D6]/80 dark:border-[#367889]/55 dark:bg-[#092D3B] dark:text-[#FFF1D6] dark:hover:bg-[#092D3B]/80"
              >
                <span>Quick Connect</span>
              </button>
              <button
                type="button"
                disabled
                title="Please add your personal Gemini API key in AI Settings to use TRIO AI."
                className="inline-flex h-10 cursor-not-allowed items-center gap-2 rounded-xl border border-[#367889]/25 bg-[#FFF1D6]/60 px-5 text-xs font-semibold text-[#367889] dark:border-[#367889]/35 dark:bg-[#092D3B]/60 dark:text-[#FFF1D6]/45"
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
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#123F50] px-6 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#092D3B] disabled:opacity-60 dark:border dark:border-[#F5D45E]/45 dark:bg-[#123F50] dark:text-white dark:hover:bg-[#367889]"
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
