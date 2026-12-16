import React from 'react';
import { Clock, ShieldAlert, Sparkles } from 'lucide-react';
import { computeConsecutiveDates } from '../../utils/dateHelpers.js';
import {
  WIZARD_COMPACT_INPUT_CLASS,
  WIZARD_INPUT_CLASS,
  WIZARD_LABEL_CLASS
} from './formClasses.js';

export function StepScheduling({ data, onChange, errors }) {
  const dates = computeConsecutiveDates(data.startDate, data.durationDays);
  const hasPerDayOverrides = (data.dayRestrictions || []).length > 0;

  const togglePerDayOverrides = () => {
    if (hasPerDayOverrides) {
      onChange({ dayRestrictions: [] });
    } else {
      onChange({
        dayRestrictions: dates.map((date, idx) => ({
          dayNumber: idx + 1,
          date,
          earliestPermittedStart: data.earliestPermittedStart,
          latestPermittedFinish: data.latestPermittedFinish,
          preferredStartTime: data.preferredStartTime || '',
          preferredEndTime: data.preferredEndTime || '',
          preferredTimingsFlexible: data.preferredTimingsFlexible
        }))
      });
    }
  };

  const updateDayOverride = (dayNumber, patch) => {
    const updated = (data.dayRestrictions || []).map((dr) =>
      dr.dayNumber === dayNumber ? { ...dr, ...patch } : dr
    );
    onChange({ dayRestrictions: updated });
  };

  return (
    <div className="space-y-7">
      <div>
        <h2 className="relative pl-3 text-lg font-semibold tracking-tight text-[#092D3B] before:absolute before:left-0 before:top-1.5 before:h-4 before:w-1 before:rounded-full before:bg-[#367889] dark:text-[#FFF1D6] dark:before:bg-[#F5D45E]">
          Scheduling Preference
        </h2>
        <p className="mt-1 text-sm text-[#123F50] dark:text-[#FFF1D6]/75">
          Tell TRIO whether you already have estimated start/finish timings or want TRIO to compute the most practical schedule.
        </p>
      </div>

      {/* Mode Selection */}
      <div className="grid gap-4 sm:grid-cols-2">
        <button
          type="button"
          aria-pressed={data.schedulingMode === 'USER_DEFINED'}
          onClick={() => onChange({ schedulingMode: 'USER_DEFINED' })}
          className={`rounded-xl border p-4 text-left transition ${
            data.schedulingMode === 'USER_DEFINED'
              ? 'border-[#092D3B] bg-[#FFF1D6]/75 shadow-2xs dark:border-[#F5D45E] dark:bg-[#092D3B]/80'
              : 'border-[#367889]/25 bg-white/80 hover:border-[#367889]/55 hover:bg-white dark:border-[#367889]/40 dark:bg-[#092D3B]/50 dark:hover:border-[#367889]/70'
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">
            <Clock className="h-4 w-4 text-[#367889] dark:text-[#F5D45E]" aria-hidden="true" />
            <span>Option A: I Have Estimated Timings</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#123F50] dark:text-[#FFF1D6]/75">
            Provide your preferred start and finish window. TRIO fits activities inside your window while honoring hard limits.
          </p>
        </button>

        <button
          type="button"
          aria-pressed={data.schedulingMode === 'TRIO_OPTIMIZED'}
          onClick={() => onChange({ schedulingMode: 'TRIO_OPTIMIZED' })}
          className={`rounded-xl border p-4 text-left transition ${
            data.schedulingMode === 'TRIO_OPTIMIZED'
              ? 'border-[#092D3B] bg-[#FFF1D6]/75 shadow-2xs dark:border-[#F5D45E] dark:bg-[#092D3B]/80'
              : 'border-[#367889]/25 bg-white/80 hover:border-[#367889]/55 hover:bg-white dark:border-[#367889]/40 dark:bg-[#092D3B]/50 dark:hover:border-[#367889]/70'
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">
            <Sparkles className="h-4 w-4 text-[#367889] dark:text-[#F5D45E]" aria-hidden="true" />
            <span>Option B: Let TRIO Decide</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#123F50] dark:text-[#FFF1D6]/75">
            Set hard boundaries and optional preferences; TRIO calculates optimal start, finish, breaks, and transition buffers.
          </p>
        </button>
      </div>

      {/* Clear Distinction Banner */}
      <div className="grid gap-3 rounded-xl border border-[#367889]/25 bg-[#FFFBF2] p-4 dark:border-[#367889]/40 dark:bg-[#092D3B]/65 sm:grid-cols-2">
        <div className="rounded-lg border border-[#367889]/35 bg-[#367889]/10 p-3 dark:border-[#367889]/50 dark:bg-[#123F50]">
          <div className="text-xs font-semibold text-[#092D3B] dark:text-[#FFF1D6]">
            Preferred Timings (Flexible)
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#123F50] dark:text-[#FFF1D6]/75">
            Ideal target window. If flexible, TRIO may adjust slightly within your hard limits for smoother pacing.
          </p>
        </div>
        <div className="rounded-lg border border-[#F18B72]/55 bg-[#F18B72]/15 p-3 dark:border-[#F18B72]/45 dark:bg-[#F18B72]/10">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#092D3B] dark:text-[#F18B72]">
            <ShieldAlert className="h-3.5 w-3.5 text-[#092D3B] dark:text-[#F18B72]" />
            <span>Hard Restrictions (Must Never Be Violated)</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#123F50] dark:text-[#FFF1D6]/75">
            Venue curfew or mandatory gate hours. Neither Workhorse nor Devil's Advocate will accept a schedule outside these bounds.
          </p>
        </div>
      </div>

      {/* Time Inputs */}
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="wizard-earliest-start" className={`${WIZARD_LABEL_CLASS} !text-rose-700 dark:!text-rose-300`}>
            Earliest Permitted Start (Hard Limit) <span className="text-rose-500 dark:text-rose-400">*</span>
          </label>
          <input
            id="wizard-earliest-start"
            type="time"
            value={data.earliestPermittedStart}
            onChange={(e) => onChange({ earliestPermittedStart: e.target.value })}
            className={WIZARD_INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor="wizard-latest-finish" className={`${WIZARD_LABEL_CLASS} !text-rose-700 dark:!text-rose-300`}>
            Latest Permitted Finish (Hard Limit) <span className="text-rose-500 dark:text-rose-400">*</span>
          </label>
          <input
            id="wizard-latest-finish"
            type="time"
            value={data.latestPermittedFinish}
            onChange={(e) => onChange({ latestPermittedFinish: e.target.value })}
            aria-invalid={Boolean(errors.latestPermittedFinish)}
            aria-describedby={errors.latestPermittedFinish ? 'wizard-latest-finish-error' : undefined}
            className={WIZARD_INPUT_CLASS}
          />
          {errors.latestPermittedFinish && (
            <p id="wizard-latest-finish-error" role="alert" className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
              {errors.latestPermittedFinish}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="wizard-preferred-start" className={WIZARD_LABEL_CLASS}>
            Preferred Start Time{' '}
            {data.schedulingMode === 'USER_DEFINED' ? (
              <span className="text-rose-500 dark:text-rose-400">*</span>
            ) : (
              <span className="text-slate-500">(Optional)</span>
            )}
          </label>
          <input
            id="wizard-preferred-start"
            type="time"
            value={data.preferredStartTime || ''}
            onChange={(e) => onChange({ preferredStartTime: e.target.value })}
            aria-invalid={Boolean(errors.preferredStartTime)}
            aria-describedby={errors.preferredStartTime ? 'wizard-preferred-start-error' : undefined}
            className={WIZARD_INPUT_CLASS}
          />
          {errors.preferredStartTime && (
            <p id="wizard-preferred-start-error" role="alert" className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
              {errors.preferredStartTime}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="wizard-preferred-finish" className={WIZARD_LABEL_CLASS}>
            Preferred Finish Time{' '}
            {data.schedulingMode === 'USER_DEFINED' ? (
              <span className="text-rose-500 dark:text-rose-400">*</span>
            ) : (
              <span className="text-slate-500">(Optional)</span>
            )}
          </label>
          <input
            id="wizard-preferred-finish"
            type="time"
            value={data.preferredEndTime || ''}
            onChange={(e) => onChange({ preferredEndTime: e.target.value })}
            aria-invalid={Boolean(errors.preferredEndTime)}
            aria-describedby={errors.preferredEndTime ? 'wizard-preferred-end-error' : undefined}
            className={WIZARD_INPUT_CLASS}
          />
          {errors.preferredEndTime && (
            <p id="wizard-preferred-end-error" role="alert" className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
              {errors.preferredEndTime}
            </p>
          )}
        </div>
      </div>

      <label className="flex items-center gap-2.5 text-sm text-[#092D3B] dark:text-[#FFF1D6] cursor-pointer">
        <input
          type="checkbox"
          checked={data.preferredTimingsFlexible}
          onChange={(e) => onChange({ preferredTimingsFlexible: e.target.checked })}
          className="h-4 w-4 rounded border-[#367889]/45 text-[#092D3B] accent-[#092D3B] dark:border-[#367889]/60 dark:bg-[#092D3B] dark:accent-[#F5D45E]"
        />
        <span>Preferred timings are flexible (allow TRIO to suggest slight improvements within hard limits)</span>
      </label>

      {/* Per-day overrides */}
      <div className="border-t border-[#367889]/20 pt-5 dark:border-[#367889]/35">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">
              Different Time Restrictions Per Day
            </h3>
            <p className="text-xs text-[#123F50] dark:text-[#FFF1D6]/75">
              Override earliest/latest permitted hours individually for specific days.
            </p>
          </div>
          <button
            type="button"
            onClick={togglePerDayOverrides}
            className="h-9 rounded-xl border border-[#367889]/35 bg-white px-3.5 text-xs font-medium text-[#092D3B] transition hover:bg-[#FFF1D6]/70 dark:border-[#367889]/45 dark:bg-[#092D3B] dark:text-[#FFF1D6] dark:hover:bg-[#092D3B]/80"
          >
            {hasPerDayOverrides ? 'Use Uniform Hours' : 'Customize Per Day'}
          </button>
        </div>

        {hasPerDayOverrides && (
          <div className="mt-4 space-y-3">
            {(data.dayRestrictions || []).map((dr) => (
              <div
                key={dr.dayNumber}
                className="grid items-center gap-3 rounded-xl border border-[#367889]/30 bg-[#FFFBF2] p-3.5 dark:border-[#367889]/40 dark:bg-[#092D3B]/65 sm:grid-cols-5"
              >
                <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  Day {dr.dayNumber}
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{dr.date}</div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-rose-700 dark:text-rose-300">
                    Hard Start
                  </label>
                  <input
                    type="time"
                    value={dr.earliestPermittedStart}
                    onChange={(e) =>
                      updateDayOverride(dr.dayNumber, { earliestPermittedStart: e.target.value })
                    }
                    className={WIZARD_COMPACT_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-rose-700 dark:text-rose-300">
                    Hard Finish
                  </label>
                  <input
                    type="time"
                    value={dr.latestPermittedFinish}
                    onChange={(e) =>
                      updateDayOverride(dr.dayNumber, { latestPermittedFinish: e.target.value })
                    }
                    className={WIZARD_COMPACT_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Pref Start
                  </label>
                  <input
                    type="time"
                    value={dr.preferredStartTime || ''}
                    onChange={(e) =>
                      updateDayOverride(dr.dayNumber, { preferredStartTime: e.target.value })
                    }
                    className={WIZARD_COMPACT_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Pref Finish
                  </label>
                  <input
                    type="time"
                    value={dr.preferredEndTime || ''}
                    onChange={(e) =>
                      updateDayOverride(dr.dayNumber, { preferredEndTime: e.target.value })
                    }
                    className={WIZARD_COMPACT_INPUT_CLASS}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
