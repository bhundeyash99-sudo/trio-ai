import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { EVENT_THEMES, getEventTheme, resolveThemeVariant } from '../utils/eventTheme.js';
import { useThemeMode } from './ThemeModeContext.jsx';

const EventThemeContext = createContext(null);

export function EventThemeProvider({ children }) {
  const { isDark } = useThemeMode();
  const [meta, setMeta] = useState({ eventType: '', eventName: '' });

  const applyEventTheme = useCallback((eventType, eventName) => {
    setMeta({ eventType: eventType || '', eventName: eventName || '' });
  }, []);

  const resetEventTheme = useCallback(() => {
    setMeta({ eventType: '', eventName: '' });
  }, []);

  const activeTheme = useMemo(
    () =>
      meta.eventType || meta.eventName
        ? getEventTheme(meta.eventType, meta.eventName, isDark)
        : resolveThemeVariant(EVENT_THEMES.default, isDark),
    [meta.eventType, meta.eventName, isDark]
  );

  return (
    <EventThemeContext.Provider
      value={{ activeTheme, applyEventTheme, resetEventTheme }}
    >
      {children}
    </EventThemeContext.Provider>
  );
}

export function useEventTheme() {
  const ctx = useContext(EventThemeContext);
  if (!ctx) {
    return {
      activeTheme: resolveThemeVariant(EVENT_THEMES.default, false),
      applyEventTheme: () => {},
      resetEventTheme: () => {}
    };
  }
  return ctx;
}
