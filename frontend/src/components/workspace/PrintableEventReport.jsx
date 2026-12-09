import React from 'react';
import {
  formatCurrency,
  formatDateDisplay,
  formatDurationHuman,
  formatTime12h
} from '../../utils/formatters.js';

function sanitizeNotes(notes) {
  if (!notes) return '';
  return String(notes)
    .replace(/mandatory\s+\d+\s*-?\s*minute\s+transition\s+buffer\.?/gi, '')
    .trim();
}

function splitSummaryParagraphs(text) {
  if (!text || typeof text !== 'string') return [];
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 2) return [text.trim()];
  const out = [];
  for (let i = 0; i < sentences.length; i += 2) {
    out.push(sentences.slice(i, i + 2).join(' '));
  }
  return out;
}

/**
 * Dedicated multi-page print/PDF event-planning report containing ONLY:
 * 1. Overview (Event summary, Strategic Objectives, Responsibilities — no Verification Breakdown)
 * 2. Schedule (Complete day-wise schedule in 12h AM/PM format, transitions as "X min transition")
 * 3. Budget (Summary, category breakdown, and warnings if any)
 * 4. Checklist (All checklist items and completion statuses)
 * 5. Risk Report (Execution Risks & Mitigations ONLY — no Deterministic Programmatic Checks)
 */
export function PrintableEventReport({ event }) {
  if (!event) return null;

  const {
    input,
    mastermindOutput,
    workhorseOutput,
    scheduleOptions,
    verification,
    checklist = []
  } = event;

  const activeDayWiseSchedule =
    workhorseOutput?.dayWiseSchedule || scheduleOptions?.optionA?.dayWiseSchedule || [];
  const budget = verification?.budgetAnalysis;
  const risks = workhorseOutput?.potentialExecutionRisks || [];
  const summaryParagraphs = splitSummaryParagraphs(workhorseOutput?.executionSummary);
  const completedCount = checklist.filter((t) => t.completed).length;

  const exportDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  const isTransition = (it) =>
    it.type === 'transition' || /^transition(\s+buffer)?$/i.test(String(it.name || '').trim());

  return (
    <div className="print-only hidden bg-white text-slate-900">
      {/* Report Document Header */}
      <header className="border-b-2 border-slate-800 pb-4 mb-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10pt] font-semibold uppercase tracking-wider text-slate-500">
              TRIO AI — Event Planning Report
            </p>
            <h1 className="mt-1 text-[20pt] font-bold leading-tight text-slate-900">
              {input.eventName}
            </h1>
            <p className="mt-1 text-[10.5pt] text-slate-600">
              {input.eventType} · {input.guestCount.toLocaleString()} Guests ·{' '}
              {input.durationDays} Consecutive Day{input.durationDays > 1 ? 's' : ''}
            </p>
          </div>
          <div className="text-right text-[9.5pt] text-slate-600">
            <div>
              <span className="font-semibold text-slate-800">Export Date:</span> {exportDate}
            </div>
            <div className="mt-0.5">
              <span className="font-semibold text-slate-800">Event Dates:</span>{' '}
              {formatDateDisplay(input.eventDates?.[0])}
              {input.eventDates?.length > 1
                ? ` – ${formatDateDisplay(input.eventDates[input.eventDates.length - 1])}`
                : ''}
            </div>
          </div>
        </div>
      </header>

      {/* 1. OVERVIEW */}
      <section className="mb-7">
        <h2 className="print-heading border-b border-slate-300 pb-1.5 text-[13pt] font-bold text-slate-900">
          1. Overview
        </h2>

        <div className="mt-3 grid grid-cols-4 gap-3 text-[10pt]">
          <div className="print-avoid-break rounded border border-slate-300 p-2.5">
            <div className="text-[8.5pt] uppercase text-slate-500">Event Type</div>
            <div className="mt-0.5 font-semibold text-slate-900">{input.eventType}</div>
          </div>
          <div className="print-avoid-break rounded border border-slate-300 p-2.5">
            <div className="text-[8.5pt] uppercase text-slate-500">Duration</div>
            <div className="mt-0.5 font-semibold text-slate-900">
              {input.durationDays} Day{input.durationDays > 1 ? 's' : ''}
            </div>
          </div>
          <div className="print-avoid-break rounded border border-slate-300 p-2.5">
            <div className="text-[8.5pt] uppercase text-slate-500">Guests</div>
            <div className="mt-0.5 font-semibold text-slate-900">
              {input.guestCount.toLocaleString()}
            </div>
          </div>
          <div className="print-avoid-break rounded border border-slate-300 p-2.5">
            <div className="text-[8.5pt] uppercase text-slate-500">Total Budget</div>
            <div className="mt-0.5 font-semibold text-slate-900">
              {formatCurrency(input.totalBudget, input.currency)}
            </div>
          </div>
        </div>

        {summaryParagraphs.length > 0 && (
          <div className="mt-4">
            <h3 className="text-[11pt] font-semibold text-slate-900">Summary</h3>
            <div className="mt-1.5 space-y-2 text-[10.5pt] leading-relaxed text-slate-700">
              {summaryParagraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          </div>
        )}

        {(mastermindOutput?.eventObjectives || []).length > 0 && (
          <div className="mt-4">
            <h3 className="text-[11pt] font-semibold text-slate-900">
              Strategic Objectives
            </h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[10.5pt] leading-relaxed text-slate-700">
              {mastermindOutput.eventObjectives.map((obj, idx) => (
                <li key={idx} className="print-avoid-break">
                  {obj}
                </li>
              ))}
            </ol>
          </div>
        )}

        {(workhorseOutput?.assignedResponsibilities || []).length > 0 && (
          <div className="mt-4">
            <h3 className="text-[11pt] font-semibold text-slate-900">
              Assigned Responsibilities
            </h3>
            <table className="mt-2 w-full border-collapse text-[9.5pt]">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-100 text-left text-slate-700">
                  <th className="px-2.5 py-1.5 font-semibold">Role</th>
                  <th className="px-2.5 py-1.5 font-semibold">Owner</th>
                  <th className="px-2.5 py-1.5 font-semibold">Key Tasks</th>
                </tr>
              </thead>
              <tbody>
                {workhorseOutput.assignedResponsibilities.map((r, idx) => (
                  <tr key={idx} className="print-avoid-break border-b border-slate-200">
                    <td className="px-2.5 py-1.5 font-medium text-slate-900">{r.role}</td>
                    <td className="px-2.5 py-1.5 text-slate-700">{r.ownerLabel}</td>
                    <td className="px-2.5 py-1.5 text-slate-700">
                      {(r.tasks || []).join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2. SCHEDULE */}
      <section className="mb-7">
        <h2 className="print-heading border-b border-slate-300 pb-1.5 text-[13pt] font-bold text-slate-900">
          2. Schedule
        </h2>

        {activeDayWiseSchedule.length === 0 ? (
          <p className="mt-3 text-[10.5pt] text-slate-600">No schedule items available.</p>
        ) : (
          <div className="mt-3 space-y-5">
            {activeDayWiseSchedule.map((day) => (
              <div key={day.dayNumber}>
                <h3 className="print-heading mb-2 text-[11pt] font-semibold text-slate-900">
                  Day {day.dayNumber} — {formatDateDisplay(day.date)}
                </h3>
                <table className="w-full border-collapse text-[9.5pt]">
                  <thead>
                    <tr className="border-b border-slate-300 bg-slate-100 text-left text-slate-700">
                      <th className="w-36 px-2.5 py-1.5 font-semibold">Time</th>
                      <th className="px-2.5 py-1.5 font-semibold">Activity / Task</th>
                      <th className="w-20 px-2.5 py-1.5 font-semibold">Duration</th>
                      <th className="w-36 px-2.5 py-1.5 font-semibold">Responsibility</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(day.items || []).map((item, idx) => {
                      if (isTransition(item)) {
                        return (
                          <tr
                            key={item.id || idx}
                            className="print-avoid-break border-b border-slate-200 bg-slate-50 text-slate-600"
                          >
                            <td className="px-2.5 py-1 text-[9pt] italic" colSpan={4}>
                              {item.durationMinutes} min transition
                            </td>
                          </tr>
                        );
                      }
                      const cleanNote = sanitizeNotes(item.notes);
                      return (
                        <tr
                          key={item.id || idx}
                          className="print-avoid-break border-b border-slate-200 align-top"
                        >
                          <td className="px-2.5 py-2 font-medium text-slate-900 whitespace-nowrap">
                            {formatTime12h(item.startTime)} – {formatTime12h(item.endTime)}
                          </td>
                          <td className="px-2.5 py-2 text-slate-800">
                            <div className="font-semibold text-slate-900">
                              {item.name}{' '}
                              <span className="font-normal text-[8.5pt] uppercase text-slate-500">
                                ({item.type})
                              </span>
                            </div>
                            {cleanNote && (
                              <div className="mt-0.5 text-[9pt] text-slate-600">
                                {cleanNote}
                              </div>
                            )}
                            {item.requiredResources?.length > 0 && (
                              <div className="mt-0.5 text-[8.5pt] text-slate-500">
                                Resources: {item.requiredResources.join(', ')}
                              </div>
                            )}
                          </td>
                          <td className="px-2.5 py-2 text-slate-700 whitespace-nowrap">
                            {formatDurationHuman(item.durationMinutes)}
                          </td>
                          <td className="px-2.5 py-2 text-slate-700">
                            {item.responsibility}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. BUDGET */}
      <section className="mb-7">
        <h2 className="print-heading border-b border-slate-300 pb-1.5 text-[13pt] font-bold text-slate-900">
          3. Budget
        </h2>

        {!budget ? (
          <p className="mt-3 text-[10.5pt] text-slate-600">Budget breakdown unavailable.</p>
        ) : (
          <div className="mt-3 space-y-4">
            <div className="grid grid-cols-4 gap-3 text-[10pt]">
              <div className="print-avoid-break rounded border border-slate-300 p-2.5">
                <div className="text-[8.5pt] uppercase text-slate-500">Total Budget</div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {formatCurrency(budget.totalBudget, budget.currency)}
                </div>
              </div>
              <div className="print-avoid-break rounded border border-slate-300 p-2.5">
                <div className="text-[8.5pt] uppercase text-slate-500">Total Allocated</div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {formatCurrency(budget.totalAllocated, budget.currency)}
                </div>
              </div>
              <div className="print-avoid-break rounded border border-slate-300 p-2.5">
                <div className="text-[8.5pt] uppercase text-slate-500">
                  {budget.isOverspent ? 'Overspent By' : 'Remaining'}
                </div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {formatCurrency(
                    budget.isOverspent ? budget.overspentAmount : budget.remainingBalance,
                    budget.currency
                  )}
                </div>
              </div>
              <div className="print-avoid-break rounded border border-slate-300 p-2.5">
                <div className="text-[8.5pt] uppercase text-slate-500">Per Guest</div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {formatCurrency(budget.perGuestBudget, budget.currency)}
                </div>
              </div>
            </div>

            {(budget.validation.errors.length > 0 || budget.validation.warnings.length > 0) && (
              <div className="print-avoid-break rounded border border-amber-400 bg-amber-50 p-3 text-[9.5pt] text-slate-800">
                <div className="font-semibold text-slate-900">Budget Warnings</div>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {budget.validation.errors.map((e, i) => (
                    <li key={`be-${i}`}>{e}</li>
                  ))}
                  {budget.validation.warnings.map((w, i) => (
                    <li key={`bw-${i}`}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <table className="w-full border-collapse text-[9.5pt]">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-100 text-left text-slate-700">
                  <th className="px-2.5 py-1.5 font-semibold">Category</th>
                  <th className="w-32 px-2.5 py-1.5 font-semibold">Allocation</th>
                  <th className="w-20 px-2.5 py-1.5 font-semibold">Share</th>
                  <th className="px-2.5 py-1.5 font-semibold">Rationale</th>
                </tr>
              </thead>
              <tbody>
                {budget.categories.map((cat) => (
                  <tr
                    key={cat.category}
                    className="print-avoid-break border-b border-slate-200 align-top"
                  >
                    <td className="px-2.5 py-1.5 font-medium text-slate-900">
                      {cat.category}
                    </td>
                    <td className="px-2.5 py-1.5 text-slate-900 whitespace-nowrap">
                      {formatCurrency(cat.allocatedAmount, budget.currency)}
                    </td>
                    <td className="px-2.5 py-1.5 text-slate-700">
                      {cat.percentageOfTotal}%
                    </td>
                    <td className="px-2.5 py-1.5 text-slate-700">{cat.rationale}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 4. CHECKLIST */}
      <section className="mb-7">
        <h2 className="print-heading border-b border-slate-300 pb-1.5 text-[13pt] font-bold text-slate-900">
          4. Checklist ({completedCount}/{checklist.length} Completed)
        </h2>

        {checklist.length === 0 ? (
          <p className="mt-3 text-[10.5pt] text-slate-600">No checklist tasks available.</p>
        ) : (
          <table className="mt-3 w-full border-collapse text-[9.5pt]">
            <thead>
              <tr className="border-b border-slate-300 bg-slate-100 text-left text-slate-700">
                <th className="w-24 px-2.5 py-1.5 font-semibold">Status</th>
                <th className="px-2.5 py-1.5 font-semibold">Task</th>
                <th className="w-32 px-2.5 py-1.5 font-semibold">Phase</th>
                <th className="w-20 px-2.5 py-1.5 font-semibold">Priority</th>
                <th className="w-32 px-2.5 py-1.5 font-semibold">Owner / Due</th>
              </tr>
            </thead>
            <tbody>
              {checklist.map((task) => (
                <tr
                  key={task.id}
                  className="print-avoid-break border-b border-slate-200 align-top"
                >
                  <td className="px-2.5 py-1.5 font-medium text-slate-900">
                    {task.completed ? 'Completed' : 'Pending'}
                  </td>
                  <td className="px-2.5 py-1.5 text-slate-800">
                    <div className="font-semibold text-slate-900">{task.taskName}</div>
                    {task.description && (
                      <div className="mt-0.5 text-[9pt] text-slate-600">{task.description}</div>
                    )}
                  </td>
                  <td className="px-2.5 py-1.5 text-slate-700">{task.category}</td>
                  <td className="px-2.5 py-1.5 text-slate-700">{task.priority}</td>
                  <td className="px-2.5 py-1.5 text-slate-700">
                    <div>{task.assignedResponsibility}</div>
                    <div className="text-[8.5pt] text-slate-500">{task.deadlineLabel}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* 5. RISK REPORT (Execution Risks & Mitigations ONLY — NO Deterministic Programmatic Checks) */}
      <section>
        <h2 className="print-heading border-b border-slate-300 pb-1.5 text-[13pt] font-bold text-slate-900">
          5. Risk Report — Execution Risks & Mitigations
        </h2>

        {risks.length === 0 ? (
          <p className="mt-3 text-[10.5pt] text-slate-600">
            No execution risks reported for this plan.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {risks.map((risk) => (
              <div
                key={risk.riskId}
                className="print-avoid-break rounded border border-slate-300 p-3 text-[10pt]"
              >
                <div className="flex items-center justify-between font-semibold text-slate-900">
                  <span>{risk.riskId}</span>
                  <span className="text-[9pt] uppercase text-slate-600">
                    Severity: {risk.severity}
                  </span>
                </div>
                <p className="mt-1 text-slate-800">{risk.description}</p>
                <p className="mt-1 text-slate-700">
                  <span className="font-semibold">Mitigation:</span> {risk.mitigation}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
