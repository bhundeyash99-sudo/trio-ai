import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, LogOut, Menu, Moon, Plus, Sun } from 'lucide-react';
import { Sidebar } from './Sidebar.jsx';
import { useAiConfig } from '../../context/AiConfigContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useThemeMode } from '../../context/ThemeModeContext.jsx';

function ThemeModeSwitcher() {
  const { isDark, toggleThemeMode } = useThemeMode();
  return (
    <button
      type="button"
      onClick={toggleThemeMode}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-200/70 dark:border-slate-700 dark:bg-[#101727] dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-[#151e30]"
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {isDark ? (
        <>
          <Sun className="h-3.5 w-3.5 text-amber-400" />
          <span className="hidden md:inline">Light</span>
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5 text-violet-600" />
          <span className="hidden md:inline">Dark</span>
        </>
      )}
    </button>
  );
}

function HeaderAiIndicator() {
  const navigate = useNavigate();
  const { aiStatus, loading, openSetupModal } = useAiConfig();

  if (loading) {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#101727] dark:text-slate-400">
        <span className="h-2 w-2 rounded-full bg-slate-400 animate-pulse" />
        <span>Checking AI...</span>
      </span>
    );
  }

  let dotClass = 'bg-slate-400';
  let badgeClass =
    'border-slate-200 bg-slate-100 text-slate-700 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-[#101727] dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-slate-100';
  let label = 'API Key Not Configured';

  if (aiStatus.status === 'connected' && aiStatus.configured) {
    dotClass = 'bg-emerald-500';
    badgeClass =
      'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/70 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20';
    label = 'Gemini Connected';
  } else if (
    aiStatus.status === 'connection_failed' ||
    aiStatus.status === 'invalid_key'
  ) {
    dotClass = 'bg-rose-500';
    badgeClass =
      'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100/70 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20';
    label = 'Connection Error';
  }

  const handleClick = () => {
    if (aiStatus.status === 'connected' && aiStatus.configured) {
      navigate('/settings');
    } else {
      openSetupModal();
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${badgeClass}`}
      title={
        aiStatus.maskedKey
          ? `Active key: ${aiStatus.maskedKey}`
          : 'Click to connect your Gemini API key'
      }
    >
      <span className={`h-2 w-2 rounded-full ${dotClass}`} />
      <span>{label}</span>
    </button>
  );
}

export function AppShell({ children }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isDemoMode, openSetupModal } = useAiConfig();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch {
      // Auth state listener handles session state
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-[#080c14] dark:text-slate-100">
      <a
        href="#main-content"
        className="no-print sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-violet-600 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0b111d]/90 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 bg-slate-100 p-2 text-slate-700 hover:bg-slate-200 dark:border-slate-800 dark:bg-[#101727] dark:text-slate-200 dark:hover:bg-slate-800 lg:hidden"
              aria-label="Open menu"
              aria-expanded={mobileOpen}
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="hidden sm:block">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                TRIO AI — Multi-Agent Event Planner
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <ThemeModeSwitcher />
            <HeaderAiIndicator />
            <Link
              to="/create"
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-500"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Event</span>
            </Link>
            {user && (
              <div className="flex items-center gap-1.5 border-l border-slate-200 pl-2.5 dark:border-slate-800">
                <span
                  className="hidden max-w-[140px] truncate text-xs font-medium text-slate-600 dark:text-slate-300 md:inline"
                  title={user.email || user.displayName || 'Signed in user'}
                >
                  {user.displayName || user.email}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-[#101727] dark:text-slate-300 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Demo mode notice when no Gemini key is configured */}
        {isDemoMode && (
          <div className="no-print border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200 sm:px-6">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
                <span>
                  <strong>Demo Mode:</strong> Explore the interface freely. AI plan generation is disabled until you connect a Gemini API key.
                </span>
              </div>
              <button
                type="button"
                onClick={openSetupModal}
                className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-400/30 dark:bg-amber-500/20 dark:text-amber-200 dark:hover:bg-amber-500/30"
              >
                Connect API Key
              </button>
            </div>
          </div>
        )}

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 focus:outline-none sm:px-6 lg:px-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
