import React from 'react';
import { Edit3, Sparkles } from 'lucide-react';
import { computeConsecutiveDates } from '../../utils/dateHelpers.js';
import { formatCurrency, formatDateDisplay, formatTime12h } from '../../utils/formatters.js';
import { getEventTheme } from '../../utils/eventTheme.js';
import { useThemeMode } from '../../context/ThemeModeContext.jsx';

export function StepReview({ data, onEditStep }) {
  const { isDark } = useThemeMode();
  const dates = computeConsecutiveDates(data.startDate, data.durationDays);
  const theme = getEventTheme(data.eventType, data.eventName, isDark);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Review & Generate</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Verify all event parameters before launching Mastermind, Workhorse, and Devil's Advocate.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Basic Info */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0b111d]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-200">1. Basic Information</h3>
            <button
              type="button"
              onClick={() => onEditStep(1)}
              className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:underline dark:text-violet-400"
            >
              <Edit3 className="h-3 w-3" /> Edit
            </button>
          </div>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Event Name</dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100">{data.eventName}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Category</dt>
              <dd className="text-slate-800 dark:text-slate-200">
                {theme.primaryEmoji} {data.eventType}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Guests</dt>
              <dd className="text-slate-800 dark:text-slate-200">{Number(data.guestCount || 0).toLocaleString()}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Budget</dt>
              <dd className="font-semibold text-emerald-700 dark:text-emerald-300">
                {formatCurrency(data.totalBudget, data.currency)}
              </dd>
            </div>
          </dl>
        </div>

        {/* Duration */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0b111d]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-200">2. Duration & Consecutive Dates</h3>
            <button
              type="button"
              onClick={() => onEditStep(2)}
              className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:underline dark:text-violet-400"
            >
              <Edit3 className="h-3 w-3" /> Edit
            </button>
          </div>
          <div className="mt-3 space-y-1.5 text-xs">
            <div className="text-slate-700 dark:text-slate-300">
              <span className="text-slate-500 dark:text-slate-400">Duration:</span> {data.durationDays} consecutive day(s)
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {dates.map((d, idx) => (
                <span
                  key={d}
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 dark:border-slate-800 dark:bg-[#101727] dark:text-slate-200"
                >
                  Day {idx + 1}: {formatDateDisplay(d)}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Scheduling */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0b111d]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-200">3. Scheduling & Hard Limits</h3>
            <button
              type="button"
              onClick={() => onEditStep(3)}
              className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:underline dark:text-violet-400"
            >
              <Edit3 className="h-3 w-3" /> Edit
            </button>
          </div>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Mode</dt>
              <dd className="font-medium text-cyan-700 dark:text-cyan-300">
                {data.schedulingMode === 'USER_DEFINED'
                  ? 'User-Defined Timings'
                  : 'Let TRIO Decide'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-rose-700 dark:text-rose-300">Hard Window</dt>
              <dd className="font-mono text-slate-800 dark:text-slate-200">
                {formatTime12h(data.earliestPermittedStart)} – {formatTime12h(data.latestPermittedFinish)}
              </dd>
            </div>
            {(data.preferredStartTime || data.preferredEndTime) && (
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Preferred Window</dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200">
                  {data.preferredStartTime ? formatTime12h(data.preferredStartTime) : 'Auto'} –{' '}
                  {data.preferredEndTime ? formatTime12h(data.preferredEndTime) : 'Auto'}{' '}
                  ({data.preferredTimingsFlexible ? 'Flexible' : 'Strict'})
                </dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Per-Day Overrides</dt>
              <dd className="text-slate-800 dark:text-slate-200">
                {(data.dayRestrictions || []).length > 0 ? 'Custom per day' : 'Uniform'}
              </dd>
            </div>
          </dl>
        </div>

        {/* Additional Requirements */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0b111d]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-200">4. Logistics & Rules</h3>
            <button
              type="button"
              onClick={() => onEditStep(4)}
              className="inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:underline dark:text-violet-400"
            >
              <Edit3 className="h-3 w-3" /> Edit
            </button>
          </div>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Setup / Cleanup / Transition</dt>
              <dd className="text-slate-800 dark:text-slate-200">
                {data.setupTimeMinutes || 30}m / {data.cleanupTimeMinutes || 30}m /{' '}
                {data.minTransitionMinutes || 10}m
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Breaks Enabled</dt>
              <dd className="text-slate-800 dark:text-slate-200">
                {[
                  data.requireLunchBreak && `Lunch (${data.lunchBreakMinutes || 45}m)`,
                  data.requireDinnerBreak && `Dinner (${data.dinnerBreakMinutes || 60}m)`,
                  data.requireRefreshmentBreaks &&
                    `Refreshments (${data.refreshmentBreakMinutes || 15}m)`
                ]
                  .filter(Boolean)
                  .join(', ') || 'None'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Fixed-Time Activities</dt>
              <dd className="text-slate-800 dark:text-slate-200">{(data.fixedActivities || []).length}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500 dark:text-slate-400">Parallel Sessions</dt>
              <dd className="text-slate-800 dark:text-slate-200">
                {data.allowParallelSessions
                  ? `Permitted (${data.availableParallelTracks} tracks)`
                  : 'Single track'}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-violet-200 bg-violet-50 p-4 text-xs text-violet-900 dark:border-violet-500/20 dark:bg-violet-500/5 dark:text-slate-300">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" />
        <div>
          <span className="font-semibold text-slate-900 dark:text-slate-100">What happens when you click Generate:</span>{' '}
          Mastermind decomposes the strategy, Workhorse constructs the schedule, budget, and checklist, and Devil's Advocate independently audits the plan before deterministic verification.
        </div>
      </div>
    </div>
  );
}
