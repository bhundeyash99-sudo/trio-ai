import React from 'react';
import { CalendarClock, ListChecks, Users, Wallet } from 'lucide-react';
import { formatCurrency, formatDateDisplay } from '../../utils/formatters.js';

function splitSummaryParagraphs(text) {
  if (!text || typeof text !== 'string') return [];
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 2) return [text.trim()];
  const paragraphs = [];
  for (let i = 0; i < sentences.length; i += 2) {
    paragraphs.push(sentences.slice(i, i + 2).join(' '));
  }
  return paragraphs;
}

export function OverviewTab({ event }) {
  const { input, mastermindOutput, workhorseOutput, scheduleOptions } = event;
  const activeDates = input.eventDates || [];
  const summaryParagraphs = splitSummaryParagraphs(workhorseOutput?.executionSummary);

  const activeDayWiseSchedule =
    workhorseOutput?.dayWiseSchedule || scheduleOptions?.optionA?.dayWiseSchedule || [];
  const scheduledActivitiesCount = activeDayWiseSchedule.reduce(
    (sum, day) =>
      sum + (day.items || []).filter((it) => it.type === 'activity').length,
    0
  );

  return (
    <div className="space-y-6">
      {/* Statistics Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Guests</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-violet-200 bg-violet-50 text-violet-600 dark:border-violet-500/20 dark:bg-violet-500/10 dark:text-violet-400">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {input.guestCount.toLocaleString()}
          </div>
          <p className="mt-1 text-xs text-slate-500">{input.eventType}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Duration</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-400">
              <CalendarClock className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {activeDates.length} Day{activeDates.length > 1 ? 's' : ''}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {formatDateDisplay(activeDates[0])}
            {activeDates.length > 1
              ? ` → ${formatDateDisplay(activeDates[activeDates.length - 1])}`
              : ''}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Estimated Budget</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-200 bg-cyan-50 text-cyan-600 dark:border-cyan-500/20 dark:bg-cyan-500/10 dark:text-cyan-400">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {formatCurrency(input.totalBudget, input.currency)}
          </div>
          <p className="mt-1 text-xs text-slate-500">{input.currency} planning ceiling</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Scheduled Activities</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-400">
              <ListChecks className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {scheduledActivitiesCount}
          </div>
          <p className="mt-1 text-xs text-slate-500">Core sessions planned</p>
        </div>
      </div>

      {/* Prominent Summary Card */}
      {summaryParagraphs.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800/80 dark:bg-[#101727]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Event Summary</h3>
            <span className="rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[11px] font-medium text-violet-700 dark:border-violet-500/25 dark:bg-violet-500/10 dark:text-violet-300">
              Execution Overview
            </span>
          </div>
          <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-slate-700 dark:text-slate-200">
            {summaryParagraphs.map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>
        </div>
      )}

      {/* Strategic Objectives & Responsibilities */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800/80 dark:bg-[#101727]">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Strategic Objectives</h3>
          <ul className="mt-4 space-y-3">
            {(mastermindOutput?.eventObjectives || []).map((obj, idx) => (
              <li
                key={idx}
                className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800/80 dark:bg-[#0b111d]"
              >
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-violet-200 bg-violet-50 text-xs font-semibold text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300">
                  {idx + 1}
                </span>
                <span className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">{obj}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800/80 dark:bg-[#101727]">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Assigned Responsibilities</h3>
          <div className="mt-4 space-y-3">
            {(workhorseOutput?.assignedResponsibilities || []).map((r, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm dark:border-slate-800 dark:bg-[#0b111d]"
              >
                <div className="flex items-center justify-between font-medium text-slate-900 dark:text-slate-100">
                  <span>{r.role}</span>
                  <span className="rounded-full border border-cyan-200 bg-cyan-50 px-2.5 py-0.5 text-[11px] font-medium text-cyan-700 dark:border-cyan-500/25 dark:bg-cyan-500/10 dark:text-cyan-300">
                    {r.ownerLabel}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {(r.tasks || []).join(' · ')}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
