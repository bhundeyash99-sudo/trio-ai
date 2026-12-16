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
  Sparkles,
  X
} from 'lucide-react';
import { useEventTheme } from '../../context/EventThemeContext.jsx';
import './Sidebar.css';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/create', label: 'Create Event', icon: PlusCircle },
  { to: '/events', label: 'My Events', icon: CalendarDays },
  { to: '/logs', label: 'Logs', icon: FileText },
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
    <div className="flex h-full flex-col border-r border-[#367889]/35 bg-[#092D3B] bg-gradient-to-b from-[#092D3B] via-[#092D3B] to-[#123F50]">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between border-b border-[#367889]/30 px-4">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#F5D45E]/40 bg-[#123F50] text-[#F5D45E]">
            <Sparkles className="h-4 w-4" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-wide text-white">
                TRIO AI
              </div>
              <div className="truncate text-[11px] text-[#FFF1D6]/75">
                Three Agents. One Smarter Event.
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-white/75 hover:bg-[#123F50] hover:text-white lg:hidden"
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
                `trio-sidebar-nav-link flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'border-[#F5D45E]/55 bg-[#FFF1D6] text-[#123F50] shadow-[inset_3px_0_0_0_#F5D45E]'
                    : 'border-transparent text-white/90 hover:bg-[#123F50]/85 hover:text-white'
                }`
              }
              title={collapsed ? item.label : undefined}
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-[#123F50]' : 'text-white/80'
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
      <div className="space-y-2.5 border-t border-[#367889]/30 p-3">
        {!collapsed && (
          <div
            className="trio-sidebar-core rounded-xl border bg-[#123F50] p-3 transition-colors"
          >
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#FFF1D6]">
                Multi-Agent Core
              </p>
              <span
                className="h-2 w-2 rounded-full bg-[#F5D45E] ring-2 ring-[#F5D45E]/30"
              />
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-[11px] font-medium text-white">
              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#367889]/60 bg-[#092D3B] px-2 py-0.5 text-white">
                <BrainCircuit className="h-3 w-3 shrink-0 text-[#367889]" />
                <span>Mastermind</span>
              </span>

              <ArrowRight className="h-3 w-3 shrink-0 text-[#FFF1D6]/60" />

              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#F5D45E]/45 bg-[#092D3B] px-2 py-0.5 text-[#F5D45E]">
                <Hammer className="h-3 w-3 shrink-0 text-[#F5D45E]" />
                <span>Workhorse</span>
              </span>

              <ArrowRight className="h-3 w-3 shrink-0 text-[#FFF1D6]/60" />

              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#F18B72]/45 bg-[#092D3B] px-2 py-0.5 text-[#F18B72]">
                <ShieldAlert className="h-3 w-3 shrink-0 text-[#F18B72]" />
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
          className="hidden w-full items-center justify-center gap-2 rounded-lg border border-[#367889]/45 bg-[#123F50] px-3 py-2 text-xs font-medium text-white/90 transition-colors hover:border-[#F5D45E]/50 hover:text-[#FFF1D6] lg:flex"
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
