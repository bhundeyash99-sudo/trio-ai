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
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#367889]/30 bg-white px-2.5 text-xs font-medium text-[#092D3B] transition-colors hover:border-[#367889]/55 hover:bg-[#FFF1D6]/60 dark:border-[#367889]/45 dark:bg-[#123F50] dark:text-[#FFF1D6] dark:hover:border-[#F5D45E]/50 dark:hover:bg-[#123F50]/80"
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {isDark ? (
        <>
          <Sun className="h-3.5 w-3.5 text-[#F5D45E]" />
          <span className="hidden md:inline">Light</span>
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5 text-[#092D3B]" />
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
      <span className="inline-flex items-center gap-2 rounded-full border border-[#367889]/30 bg-[#FFF1D6]/70 px-3 py-1 text-xs text-[#123F50] dark:border-[#367889]/40 dark:bg-[#123F50] dark:text-[#FFF1D6]/80">
        <span className="h-2 w-2 rounded-full bg-[#367889] animate-pulse" />
        <span>Checking AI...</span>
      </span>
    );
  }

  let dotClass = 'bg-[#F5D45E]';
  let badgeClass =
    'border-[#F5D45E]/80 bg-[#FFF1D6] text-[#092D3B] hover:border-[#F5D45E] hover:bg-[#FFF1D6]/80 dark:border-[#F5D45E]/40 dark:bg-[#123F50] dark:text-[#F5D45E] dark:hover:border-[#F5D45E]/65';
  let label = 'API Key Not Configured';

  if (aiStatus.status === 'connected' && aiStatus.configured) {
    dotClass = 'bg-[#367889] dark:bg-[#F5D45E]';
    badgeClass =
      'border-[#367889]/45 bg-[#367889]/12 text-[#092D3B] hover:bg-[#367889]/20 dark:border-[#367889]/55 dark:bg-[#123F50] dark:text-[#FFF1D6] dark:hover:border-[#F5D45E]/50';
    label = 'Gemini Connected';
  } else if (
    aiStatus.status === 'connection_failed' ||
    aiStatus.status === 'invalid_key'
  ) {
    dotClass = 'bg-[#F18B72]';
    badgeClass =
      'border-[#F18B72]/70 bg-[#F18B72]/15 text-[#092D3B] hover:bg-[#F18B72]/25 dark:border-[#F18B72]/50 dark:bg-[#123F50] dark:text-[#F18B72] dark:hover:border-[#F18B72]/75';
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
    <div className="flex min-h-screen bg-[#FFF1D6]/55 text-[#092D3B] dark:bg-[#092D3B] dark:text-[#FFF1D6]">
      <a
        href="#main-content"
        className="no-print sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-[#123F50] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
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
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#367889]/20 bg-white/90 px-4 backdrop-blur-md dark:border-[#367889]/30 dark:bg-[#092D3B]/95 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-[#367889]/30 bg-white p-2 text-[#092D3B] hover:bg-[#FFF1D6] dark:border-[#367889]/40 dark:bg-[#123F50] dark:text-[#FFF1D6] dark:hover:bg-[#123F50]/80 lg:hidden"
              aria-label="Open menu"
              aria-expanded={mobileOpen}
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="hidden sm:block">
              <span className="text-xs font-medium text-[#123F50] dark:text-[#FFF1D6]/75">
                TRIO AI — Multi-Agent Event Planner
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <ThemeModeSwitcher />
            <HeaderAiIndicator />
            <Link
              to="/create"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#123F50] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#092D3B] dark:border dark:border-[#F5D45E]/40 dark:bg-[#123F50] dark:text-white dark:hover:bg-[#367889]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Event</span>
            </Link>
            {user && (
              <div className="flex items-center gap-1.5 border-l border-[#367889]/25 pl-2.5 dark:border-[#367889]/35">
                <span
                  className="hidden max-w-[140px] truncate text-xs font-medium text-[#123F50] dark:text-[#FFF1D6]/85 md:inline"
                  title={user.email || user.displayName || 'Signed in user'}
                >
                  {user.displayName || user.email}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#367889]/30 bg-white px-2.5 text-xs font-medium text-[#123F50] transition-colors hover:border-[#F18B72] hover:bg-[#F18B72]/15 hover:text-[#092D3B] dark:border-[#367889]/40 dark:bg-[#123F50] dark:text-[#FFF1D6]/85 dark:hover:border-[#F18B72]/70 dark:hover:bg-[#F18B72]/15 dark:hover:text-[#F18B72]"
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
          <div className="no-print border-b border-[#F5D45E]/60 bg-[#FFF1D6] px-4 py-2 text-xs text-[#092D3B] dark:border-[#F5D45E]/30 dark:bg-[#123F50] dark:text-[#FFF1D6] sm:px-6">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-3.5 w-3.5 shrink-0 text-[#123F50] dark:text-[#F5D45E]" />
                <span>
                  <strong>Demo Mode:</strong> Explore the interface freely. AI plan generation is disabled until you connect a Gemini API key.
                </span>
              </div>
              <button
                type="button"
                onClick={openSetupModal}
                className="rounded-md border border-[#092D3B]/20 bg-[#F5D45E] px-2.5 py-1 text-[11px] font-semibold text-[#092D3B] hover:bg-[#F5D45E]/85 dark:border-[#F5D45E]/40 dark:bg-[#F5D45E] dark:text-[#092D3B]"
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
