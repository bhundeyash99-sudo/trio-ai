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
    <div className="space-y-7">
      <div>
        <h2 className="relative pl-3 text-lg font-semibold tracking-tight text-[#092D3B] before:absolute before:left-0 before:top-1.5 before:h-4 before:w-1 before:rounded-full before:bg-[#367889] dark:text-[#FFF1D6] dark:before:bg-[#F5D45E]">
          Review & Generate
        </h2>
        <p className="mt-1 text-sm text-[#123F50] dark:text-[#FFF1D6]/75">
          Verify all event parameters before launching Mastermind, Workhorse, and Devil's Advocate.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Basic Info */}
        <div className="rounded-xl border border-[#367889]/25 bg-[#FFFBF2] p-4 dark:border-[#367889]/40 dark:bg-[#092D3B]/65">
          <div className="flex items-center justify-between border-b border-[#367889]/20 pb-2.5 dark:border-[#367889]/35">
            <h3 className="text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">1. Basic Information</h3>
            <button
              type="button"
              onClick={() => onEditStep(1)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#367889] hover:underline dark:text-[#F5D45E]"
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
        <div className="rounded-xl border border-[#367889]/25 bg-[#FFFBF2] p-4 dark:border-[#367889]/40 dark:bg-[#092D3B]/65">
          <div className="flex items-center justify-between border-b border-[#367889]/20 pb-2.5 dark:border-[#367889]/35">
            <h3 className="text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">2. Duration & Consecutive Dates</h3>
            <button
              type="button"
              onClick={() => onEditStep(2)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#367889] hover:underline dark:text-[#F5D45E]"
            >
              <Edit3 className="h-3 w-3" /> Edit
            </button>
          </div>
          <div className="mt-3 space-y-1.5 text-xs">
            <div className="text-slate-700 dark:text-zinc-300">
              <span className="text-slate-500 dark:text-zinc-400">Duration:</span> {data.durationDays} consecutive day(s)
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {dates.map((d, idx) => (
                <span
                  key={d}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  Day {idx + 1}: {formatDateDisplay(d)}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Scheduling */}
        <div className="rounded-xl border border-[#367889]/25 bg-[#FFFBF2] p-4 dark:border-[#367889]/40 dark:bg-[#092D3B]/65">
          <div className="flex items-center justify-between border-b border-[#367889]/20 pb-2.5 dark:border-[#367889]/35">
            <h3 className="text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">3. Scheduling & Hard Limits</h3>
            <button
              type="button"
              onClick={() => onEditStep(3)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#367889] hover:underline dark:text-[#F5D45E]"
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
        <div className="rounded-xl border border-[#367889]/25 bg-[#FFFBF2] p-4 dark:border-[#367889]/40 dark:bg-[#092D3B]/65">
          <div className="flex items-center justify-between border-b border-[#367889]/20 pb-2.5 dark:border-[#367889]/35">
            <h3 className="text-sm font-semibold text-[#092D3B] dark:text-[#FFF1D6]">4. Logistics & Rules</h3>
            <button
              type="button"
              onClick={() => onEditStep(4)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#367889] hover:underline dark:text-[#F5D45E]"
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

      <div className="flex items-start gap-3 rounded-xl border border-[#F5D45E]/65 bg-[#FFF1D6]/85 p-4 text-xs text-[#092D3B] dark:border-[#F5D45E]/35 dark:bg-[#092D3B]/80 dark:text-[#FFF1D6]">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#367889] dark:text-[#F5D45E]" />
        <div>
          <span className="font-semibold text-[#092D3B] dark:text-[#F5D45E]">What happens when you click Generate:</span>{' '}
          Mastermind decomposes the strategy, Workhorse constructs the schedule, budget, and checklist, and Devil's Advocate independently audits the plan before deterministic verification.
        </div>
      </div>
    </div>
  );
}
