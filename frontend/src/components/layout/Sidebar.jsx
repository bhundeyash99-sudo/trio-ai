import React, { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ArrowRight,
  BrainCircuit,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileText,
  Hammer,
  LayoutDashboard,
  PlusCircle,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X
} from 'lucide-react';
import { useEventTheme } from '../../context/EventThemeContext.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/create', label: 'Create Event', icon: PlusCircle },
  { to: '/events', label: 'My Events', icon: CalendarDays },
  { to: '/logs', label: 'Logs', icon: FileText },
  { to: '/audits', label: 'Website Audits', icon: ShieldCheck },
  { to: '/settings', label: 'Settings', icon: Settings }
];

export function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const { activeTheme } = useEventTheme();

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onCloseMobile?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white dark:border-slate-800/80 dark:bg-[#0b111d]">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800/80">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-violet-500/30 bg-violet-600/15 text-violet-600 dark:text-violet-400">
            <Sparkles className="h-4 w-4" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-wide text-slate-900 dark:text-slate-100">
                TRIO AI
              </div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                Three Agents. One Smarter Event.
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation links */}
      <nav aria-label="Primary navigation" className="flex-1 space-y-1 p-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onCloseMobile}
              aria-label={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200'
                    : 'border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                }`
              }
              title={collapsed ? item.label : undefined}
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-violet-600 dark:text-violet-300' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Multi-Agent Core + Collapse toggle */}
      <div className="space-y-2.5 border-t border-slate-200 p-3 dark:border-slate-800/80">
        {!collapsed && (
          <div
            className="rounded-xl border border-slate-200 bg-slate-50 p-3 transition-colors dark:border-slate-800 dark:bg-[#101727]"
            style={{ borderColor: activeTheme.softBorder }}
          >
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Multi-Agent Core
              </p>
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: activeTheme.primary }}
              />
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200">
              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-violet-200 bg-white px-2 py-0.5 text-slate-800 dark:border-violet-500/30 dark:bg-[#0b111d] dark:text-slate-200">
                <BrainCircuit className="h-3 w-3 shrink-0 text-violet-600 dark:text-violet-400" />
                <span>Mastermind</span>
              </span>

              <ArrowRight className="h-3 w-3 shrink-0 text-slate-400 dark:text-slate-500" />

              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-blue-200 bg-white px-2 py-0.5 text-slate-800 dark:border-blue-500/30 dark:bg-[#0b111d] dark:text-slate-200">
                <Hammer className="h-3 w-3 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>Workhorse</span>
              </span>

              <ArrowRight className="h-3 w-3 shrink-0 text-slate-400 dark:text-slate-500" />

              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-cyan-200 bg-white px-2 py-0.5 text-slate-800 dark:border-cyan-500/30 dark:bg-[#0b111d] dark:text-slate-200">
                <ShieldAlert className="h-3 w-3 shrink-0 text-cyan-600 dark:text-cyan-400" />
                <span>Devil's Advocate</span>
              </span>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-[#101727] dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200 lg:flex"
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronLeft className="h-4 w-4" />
              <span>Collapse sidebar</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={`no-print hidden shrink-0 transition-all duration-200 lg:block ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          className="no-print fixed inset-0 z-50 flex lg:hidden"
        >
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs dark:bg-black/60"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 w-64 max-w-[80vw]">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
