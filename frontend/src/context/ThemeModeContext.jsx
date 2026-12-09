import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

const STORAGE_KEY = 'trio_theme_mode';
const ThemeModeContext = createContext(null);

function getInitialThemeMode() {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function ThemeModeProvider({ children }) {
  const [themeMode, setThemeMode] = useState(getInitialThemeMode);

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, themeMode);
    } catch {
      // ignore storage errors in restricted environments
    }
  }, [themeMode]);

  const toggleThemeMode = useCallback(() => {
    setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  return (
    <ThemeModeContext.Provider
      value={{
        themeMode,
        isDark: themeMode === 'dark',
        setThemeMode,
        toggleThemeMode
      }}
    >
      {children}
    </ThemeModeContext.Provider>
  );
}

export function useThemeMode() {
  const ctx = useContext(ThemeModeContext);
  if (!ctx) {
    return {
      themeMode: 'light',
      isDark: false,
      setThemeMode: () => {},
      toggleThemeMode: () => {}
    };
  }
  return ctx;
}
