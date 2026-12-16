import React from 'react';
import { BrainCircuit, Hammer, ShieldAlert, Sparkles } from 'lucide-react';

const AGENT_PILLARS = [
  {
    name: 'Mastermind',
    role: 'Strategic Blueprint',
    description: 'Architects goals, themes, audience flow, and high-level event strategy.',
    icon: BrainCircuit,
    accent: 'text-violet-400 border-violet-500/25 bg-violet-500/10'
  },
  {
    name: 'Workhorse',
    role: 'Execution & Logistics',
    description: 'Builds day-by-day schedules, budgets, vendor checklists, and runbooks.',
    icon: Hammer,
    accent: 'text-blue-400 border-blue-500/25 bg-blue-500/10'
  },
  {
    name: "Devil's Advocate",
    role: 'Risk & Resilience',
    description: 'Stress-tests timelines, surfaces bottlenecks, and designs contingencies.',
    icon: ShieldAlert,
    accent: 'text-cyan-400 border-cyan-500/25 bg-cyan-500/10'
  }
];

export function AuthLayout({ title, subtitle, shellClassName = '', children }) {
  return (
    <div className={`relative flex min-h-screen w-full bg-[#060913] text-slate-100 antialiased selection:bg-violet-500/30 selection:text-violet-100 ${shellClassName}`}>
      {/* Ambient background gradients */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -left-40 -top-40 h-[520px] w-[520px] rounded-full bg-violet-600/15 blur-[130px]" />
        <div className="absolute -bottom-40 right-0 h-[460px] w-[460px] rounded-full bg-cyan-500/10 blur-[130px]" />
        <div className="absolute inset-0 bg-[radial-gradient(rgba(148,163,184,0.06)_1px,transparent_1px)] [background-size:24px_24px]" />
      </div>

      {/* Left Brand & Multi-Agent Showcase (Desktop) */}
      <aside className="relative hidden w-[46%] flex-col justify-between border-r border-slate-800/80 bg-[#080d1a]/80 p-10 backdrop-blur-xl lg:flex xl:p-14">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-600/15 text-violet-400 shadow-inner shadow-violet-500/10">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-semibold tracking-wide text-white">
              TRIO AI
            </div>
            <div className="text-xs text-slate-400">
              Intelligent Multi-Agent Event Planner
            </div>
          </div>
        </div>

        <div className="my-auto max-w-lg py-10">
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/25 bg-violet-500/10 px-3 py-1 text-xs font-medium text-violet-300">
            <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
            <span>Multi-Agent Event Intelligence</span>
          </div>

          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-white xl:text-4xl xl:leading-[1.15]">
            Three Agents.
            <br />
            <span className="text-slate-300">One Smarter Event.</span>
          </h1>

          <p className="mt-4 text-sm leading-relaxed text-slate-400">
            Orchestrate strategy, execution, and risk analysis in one unified workspace.
            Sign in to manage your events, inspect agent logs, and ship resilient plans.
          </p>

          <div className="mt-8 space-y-3">
            {AGENT_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.name}
                  className="flex items-start gap-3.5 rounded-xl border border-slate-800/80 bg-[#0d1424]/75 p-4 transition-colors hover:border-slate-700/80"
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${pillar.accent}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-100">
                        {pillar.name}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500">
                        • {pillar.role}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      {pillar.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>TRIO AI Workspace</span>
          <span>Secured by Firebase Authentication</span>
        </div>
      </aside>

      {/* Right Auth Card Panel */}
      <main className="relative flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-8">
        {/* Mobile / Tablet Brand Header */}
        <div className="mb-8 flex items-center gap-2.5 lg:hidden">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-600/15 text-violet-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-wide text-white">
              TRIO AI
            </div>
            <div className="text-[11px] text-slate-400">
              Three Agents. One Smarter Event.
            </div>
          </div>
        </div>

        <div className="w-full max-w-[440px] animate-theme-switch rounded-2xl border border-slate-800/90 bg-[#0c1220]/90 p-6 shadow-2xl shadow-black/50 backdrop-blur-xl sm:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-1.5 text-sm text-slate-400">{subtitle}</p>
            )}
          </div>

          {children}
        </div>

        <p className="mt-6 text-center text-xs text-slate-500 lg:hidden">
          Secured by Firebase Authentication
        </p>
      </main>
    </div>
  );
}
