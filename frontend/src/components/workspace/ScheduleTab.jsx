import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  RefreshCw,
  SlidersHorizontal
} from 'lucide-react';
import { StatusBadge } from '../common/StatusBadge.jsx';
import {
  formatDateDisplay,
  formatDurationHuman,
  formatTime12h
} from '../../utils/formatters.js';
import {
  isTransitionItem,
  resolveEventSchedule,
  sanitizeScheduleNotes
} from '../../utils/scheduleHelpers.js';

const ITEM_TYPE_STYLES = {
  activity:
    'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300',
  break:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300',
  setup:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  cleanup:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
};

export function ScheduleTab({
  event,
  onSelectSchedule,
  onReviseRestrictions,
  onOpenChecklist,
  selectingSchedule,
  planApproved,
  onApprovePlan
}) {
  const [showModifyModal, setShowModifyModal] = useState(false);
  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [earliestStart, setEarliestStart] = useState(event.input.earliestPermittedStart);
  const [latestFinish, setLatestFinish] = useState(event.input.latestPermittedFinish);
  const [durationDays, setDurationDays] = useState(event.input.durationDays);
  const [notes, setNotes] = useState('');

  const { scheduleOptions, workhorseOutput, mastermindOutput, verification } = event;
  const optionA = scheduleOptions?.optionA;

  const activeDayWiseSchedule = resolveEventSchedule(event);

  const scheduleValidation = verification?.scheduleValidation;
  const activeFeasibility =
    scheduleValidation?.feasibilityStatus || optionA?.feasibilityStatus;

  const mastermindById = new Map(
    (mastermindOutput?.activities || []).map((a) => [a.id, a])
  );
  const mastermindByName = new Map(
    (mastermindOutput?.activities || []).map((a) => [a.name.trim().toLowerCase(), a])
  );

  const handleSaveRestrictions = async (e) => {
    e.preventDefault();
    await onReviseRestrictions({
      instructions:
        notes ||
        `Updated restrictions: earliest ${earliestStart}, latest ${latestFinish}, duration ${durationDays} day(s).`,
      updatedInput: {
        earliestPermittedStart: earliestStart,
        latestPermittedFinish: latestFinish,
        durationDays: Number(durationDays)
      }
    });
    setShowModifyModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Schedule Status & Actions */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Schedule Status</h3>
              <StatusBadge status={activeFeasibility || 'FEASIBLE BUT TIGHT'} />
              {planApproved && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Plan Approved
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {event.input.durationDays} consecutive day{event.input.durationDays > 1 ? 's' : ''} ·{' '}
              {formatTime12h(event.input.earliestPermittedStart)} –{' '}
              {formatTime12h(event.input.latestPermittedFinish)} permitted window
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-expanded={showModifyModal}
              onClick={() => setShowModifyModal((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-medium text-slate-800 hover:border-violet-400 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-200 dark:hover:border-violet-500/50"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Modify Restrictions
            </button>
            <button
              type="button"
              disabled={selectingSchedule}
              onClick={() => onSelectSchedule('REQUEST_ALTERNATIVE')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-medium text-slate-800 hover:border-cyan-500/50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#0b111d] dark:text-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Revalidate Schedule
            </button>
            <button
              type="button"
              disabled={selectingSchedule || activeFeasibility === 'INFEASIBLE'}
              onClick={onApprovePlan}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{selectingSchedule ? 'Approving...' : 'Approve Plan'}</span>
            </button>
          </div>
        </div>

        {(scheduleValidation?.errors?.length > 0 ||
          scheduleValidation?.warnings?.length > 0 ||
          optionA?.additionalTimeRequiredMinutes > 0) && (
          <div className="mt-4 space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs dark:border-amber-500/30 dark:bg-amber-500/10">
            {optionA?.additionalTimeRequiredMinutes > 0 && (
              <div className="font-medium text-amber-900 dark:text-amber-200">
                Additional time needed: {formatDurationHuman(optionA.additionalTimeRequiredMinutes)}
                {optionA.bottleneckActivities?.length > 0 &&
                  ` (${optionA.bottleneckActivities.join(', ')})`}
              </div>
            )}
            {(scheduleValidation?.errors || []).map((err, i) => (
              <div key={`e-${i}`} className="flex items-start gap-2 text-rose-700 dark:text-rose-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{err}</span>
              </div>
            ))}
            {(scheduleValidation?.warnings || []).map((w, i) => (
              <div key={`w-${i}`} className="flex items-start gap-2 text-amber-800 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {/* Inline Restriction Modifier */}
        {showModifyModal && (
          <form
            onSubmit={handleSaveRestrictions}
            className="mt-4 grid gap-3 rounded-lg border border-violet-200 bg-slate-50 p-4 dark:border-violet-500/30 dark:bg-[#0b111d] sm:grid-cols-4"
          >
            <div>
              <label htmlFor="schedule-earliest-start" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">Earliest Start</label>
              <input
                id="schedule-earliest-start"
                type="time"
                value={earliestStart}
                onChange={(e) => setEarliestStart(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101727] dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="schedule-latest-finish" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">Latest Finish</label>
              <input
                id="schedule-latest-finish"
                type="time"
                value={latestFinish}
                onChange={(e) => setLatestFinish(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101727] dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="schedule-duration-days" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">Duration (Days)</label>
              <input
                id="schedule-duration-days"
                type="number"
                min={1}
                max={14}
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#101727] dark:text-slate-100"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                className="h-9 w-full rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white hover:bg-violet-500"
              >
                Re-run Agents
              </button>
            </div>
            <div className="sm:col-span-4">
              <input
                type="text"
                aria-label="Revision notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional revision notes..."
                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder-slate-400 dark:border-slate-700 dark:bg-[#101727] dark:text-slate-100 dark:placeholder-slate-500"
              />
            </div>
          </form>
        )}
      </div>

      {/* Day-Wise Timeline */}
      <div className="space-y-6">
        {activeDayWiseSchedule.map((day) => {
          const items = day.items || [];
          const activeCount = items.filter((i) => !isTransitionItem(i)).length;

          return (
            <div
              key={day.dayNumber}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Day {day.dayNumber} — {formatDateDisplay(day.date)}
                </h4>
                <span className="text-xs text-slate-500 dark:text-slate-400">{activeCount} items</span>
              </div>

              <div className="space-y-3">
                {items.map((item, idx) => {
                  const rowKey = item.id || `${day.dayNumber}-${idx}`;

                  if (isTransitionItem(item)) {
                    return (
                      <div
                        key={rowKey}
                        className="flex items-center gap-3 px-2 py-0.5 text-xs text-slate-500 dark:text-slate-400"
                      >
                        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                        <span>{item.durationMinutes} min transition</span>
                        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                      </div>
                    );
                  }

                  const cleanNote = sanitizeScheduleNotes(item.notes);
                  const isExpanded = expandedTaskId === rowKey;
                  const meta =
                    (item.activityId && mastermindById.get(item.activityId)) ||
                    mastermindByName.get(item.name.trim().toLowerCase());

                  return (
                    <div
                      key={rowKey}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800/80 dark:bg-[#0b111d]"
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <div className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-medium text-cyan-700 dark:border-slate-800 dark:bg-[#101727] dark:text-cyan-300">
                            <Clock className="h-3 w-3 text-slate-500 dark:text-slate-400" />
                            <span>
                              {formatTime12h(item.startTime)} – {formatTime12h(item.endTime)}
                            </span>
                          </div>
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {item.name}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {formatDurationHuman(item.durationMinutes)}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium uppercase ${
                              ITEM_TYPE_STYLES[item.type] || ITEM_TYPE_STYLES.activity
                            }`}
                          >
                            {item.type}
                          </span>
                        </div>
                      </div>

                      <ul className="mt-2.5 list-disc space-y-1 pl-4 text-xs text-slate-600 dark:text-slate-400">
                        <li>
                          <span className="font-medium text-slate-800 dark:text-slate-300">{item.responsibility}</span>
                          {item.requiredResources?.length > 0 && (
                            <span> · {item.requiredResources.join(', ')}</span>
                          )}
                        </li>
                        {cleanNote && <li>{cleanNote}</li>}
                        <li>
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => setExpandedTaskId(isExpanded ? null : rowKey)}
                            className="font-medium text-violet-600 hover:underline dark:text-violet-400"
                          >
                            {isExpanded ? 'Hide Task' : 'View Task'}
                          </button>
                        </li>
                      </ul>

                      {isExpanded && (
                        <div className="mt-3 space-y-1.5 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#101727] dark:text-slate-300">
                          <div className="flex flex-wrap gap-x-4 gap-y-1">
                            <span>
                              <span className="text-slate-500">Time:</span>{' '}
                              {formatTime12h(item.startTime)} – {formatTime12h(item.endTime)}
                            </span>
                            <span>
                              <span className="text-slate-500">Duration:</span>{' '}
                              {formatDurationHuman(item.durationMinutes)}
                            </span>
                            <span>
                              <span className="text-slate-500">Owner:</span>{' '}
                              {item.responsibility}
                            </span>
                          </div>
                          {item.requiredResources?.length > 0 && (
                            <div>
                              <span className="text-slate-500">Resources:</span>{' '}
                              {item.requiredResources.join(', ')}
                            </div>
                          )}
                          {meta && (
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              <span>
                                <span className="text-slate-500">Priority:</span>{' '}
                                {meta.priority}
                              </span>
                              {meta.dependencies?.length > 0 && (
                                <span>
                                  <span className="text-slate-500">Dependencies:</span>{' '}
                                  {meta.dependencies.join(', ')}
                                </span>
                              )}
                            </div>
                          )}
                          {onOpenChecklist && (
                            <div className="pt-1">
                              <button
                                type="button"
                                onClick={onOpenChecklist}
                                className="font-medium text-cyan-700 hover:underline dark:text-cyan-300"
                              >
                                Open Event Checklist →
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
