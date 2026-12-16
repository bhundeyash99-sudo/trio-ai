import React from 'react';
import { BrainCircuit, Hammer, ShieldAlert } from 'lucide-react';
import { StatusBadge } from '../common/StatusBadge.jsx';

export function AgentActivityTab({ event }) {
  const {
    agentStatuses = {},
    executionHistory = [],
    mastermindOutput,
    workhorseOutput,
    devilsAdvocateOutput,
    revisionCycles = [],
    currentCycle = 0,
    maxCycles = 3
  } = event;

  const agents = [
    {
      key: 'mastermind',
      name: 'MASTERMIND',
      role: 'Strategic Event Planner',
      status: agentStatuses.mastermind || 'Waiting',
      icon: BrainCircuit,
      accent:
        'text-violet-600 border-violet-200 bg-violet-50 dark:text-violet-400 dark:border-violet-500/30 dark:bg-violet-500/10'
    },
    {
      key: 'workhorse',
      name: 'WORKHORSE',
      role: 'Event Execution Specialist',
      status: agentStatuses.workhorse || 'Waiting',
      icon: Hammer,
      accent:
        'text-blue-600 border-blue-200 bg-blue-50 dark:text-blue-400 dark:border-blue-500/30 dark:bg-blue-500/10'
    },
    {
      key: 'devilsAdvocate',
      name: "DEVIL'S ADVOCATE",
      role: 'Independent Quality Auditor',
      status: agentStatuses.devilsAdvocate || 'Waiting',
      icon: ShieldAlert,
      accent:
        'text-cyan-600 border-cyan-200 bg-cyan-50 dark:text-cyan-400 dark:border-cyan-500/30 dark:bg-cyan-500/10'
    }
  ];

  return (
    <div className="space-y-6">
      {/* Live Agent Status Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        {agents.map((ag) => {
          const Icon = ag.icon;
          const kpiModifier =
            ag.key === 'workhorse'
              ? 'trio-kpi-card--blue'
              : ag.key === 'devilsAdvocate'
                ? 'trio-kpi-card--cyan'
                : '';
          return (
            <div
              key={ag.key}
              className={`trio-kpi-card ${kpiModifier} rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#101727]`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border shadow-xs ${ag.accent}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{ag.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{ag.role}</div>
                  </div>
                </div>
                <StatusBadge status={ag.status} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Real Execution Timeline */}
      <div className="trio-card rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Live Orchestration Log
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Revision Cycle: {currentCycle} / {maxCycles} max
          </span>
        </div>

        <div className="mt-4 space-y-3">
          {executionHistory.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Waiting for pipeline events...</p>
          ) : (
            executionHistory.map((entry, idx) => (
              <div
                key={idx}
                className="trio-subcard flex flex-col gap-1 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-[#0b111d] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2.5">
                  <StatusBadge status={entry.status} />
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-200">{entry.agent}</span>{' '}
                    <span className="text-slate-500 dark:text-slate-400">· {entry.phase}</span>
                    {entry.meta?.model && (
                      <span className="ml-2 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-cyan-700 dark:border-slate-700 dark:bg-[#131c2e] dark:text-cyan-300">
                        {entry.meta.model}
                      </span>
                    )}
                    <p className="mt-0.5 text-slate-700 dark:text-slate-300">{entry.message}</p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-slate-500">
                  {new Date(entry.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Mastermind Breakdown & Devil's Advocate Cycle Summary */}
      <div className="grid gap-5 lg:grid-cols-2">
        {mastermindOutput && (
          <div className="trio-card rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
            <h3 className="text-sm font-semibold text-violet-700 dark:text-violet-300">
              Mastermind Strategy & Activity Breakdown
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {mastermindOutput.dayDistributionStrategy}
            </p>
            <div className="mt-3 space-y-2">
              {mastermindOutput.activities.map((act) => (
                <div
                  key={act.id}
                  className="trio-subcard flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-[#0b111d]"
                >
                  <div>
                    <span className="font-medium text-slate-900 dark:text-slate-200">{act.name}</span>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Day {act.dayPreference} · {act.estimatedDurationMinutes} min ·{' '}
                      {act.suggestedResponsibility}
                    </div>
                  </div>
                  <StatusBadge status={act.priority} />
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="trio-card rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
          <h3 className="text-sm font-semibold text-cyan-700 dark:text-cyan-300">
            Devil's Advocate Revision Cycles
          </h3>
          {revisionCycles.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Audit results will appear once Devil's Advocate inspects Workhorse's output.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {revisionCycles.map((cyc) => (
                <div
                  key={cyc.cycleNumber}
                  className="trio-subcard rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-[#0b111d]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-slate-200">
                      Audit Cycle #{cyc.cycleNumber}
                    </span>
                    <StatusBadge status={cyc.assessment} />
                  </div>
                  <p className="mt-1.5 text-slate-600 dark:text-slate-400">{cyc.auditSummary}</p>
                  <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Issues: {cyc.issueCount}</span>
                    <span>Mandatory revisions: {cyc.mandatoryIssueCount}</span>
                    <span>Deterministic errors: {cyc.deterministicErrorCount}</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {devilsAdvocateOutput?.checkedAreas && (
            <div className="mt-4 border-t border-slate-200 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <span className="font-medium text-slate-800 dark:text-slate-300">Latest Audit Summary: </span>
              {devilsAdvocateOutput.auditSummary}
            </div>
          )}
        </div>
      </div>

      {workhorseOutput?.alternativeArrangements?.length > 0 && (
        <div className="trio-card rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#101727]">
          <h3 className="text-sm font-semibold text-blue-700 dark:text-blue-300">
            Workhorse Alternative Arrangements
          </h3>
          <ul className="mt-2 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
            {workhorseOutput.alternativeArrangements.map((alt, i) => (
              <li key={i}>• {alt}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
