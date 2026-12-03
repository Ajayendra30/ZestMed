import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  THEME_STORAGE_KEY,
  applyDocumentTheme,
  getSystemPrefersDark,
  normalizeTheme,
  readStoredTheme,
  resolveIsDarkTheme,
} from '../utils/theme';

const ThemeContext = createContext({
  theme: 'light',
  resolvedTheme: 'light',
  isDark: false,
  setTheme: () => {},
});

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => readStoredTheme());
  const [prefersDark, setPrefersDark] = useState(() => getSystemPrefersDark());

  const isDark = resolveIsDarkTheme(theme, prefersDark);
  const resolvedTheme = isDark ? 'dark' : 'light';

  const setTheme = useCallback((nextTheme) => {
    const normalized = normalizeTheme(nextTheme);
    setThemeState(normalized);
    const applied = applyDocumentTheme(normalized, { persist: true });
    setPrefersDark(getSystemPrefersDark());
    try {
      window.dispatchEvent(new CustomEvent('zestmed_theme_change', { detail: applied }));
    } catch {}
    return applied;
  }, []);

  useEffect(() => {
    applyDocumentTheme(theme, { persist: true });
  }, [theme, prefersDark]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const syncPreference = () => {
      const nextPrefers = Boolean(mediaQuery.matches);
      setPrefersDark(nextPrefers);
      const currentTheme = readStoredTheme();
      setThemeState(currentTheme);
      applyDocumentTheme(currentTheme, { persist: false });
    };

    const handleStorage = (event) => {
      if (!event?.key || event.key === THEME_STORAGE_KEY) {
        syncPreference();
      }
    };

    const handleThemeEvent = () => {
      const currentTheme = readStoredTheme();
      setThemeState(currentTheme);
      applyDocumentTheme(currentTheme, { persist: false });
    };

    syncPreference();

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', syncPreference);
    } else if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(syncPreference);
    }
    window.addEventListener('storage', handleStorage);
    window.addEventListener('zestmed_theme_change', handleThemeEvent);

    return () => {
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', syncPreference);
      } else if (typeof mediaQuery.removeListener === 'function') {
        mediaQuery.removeListener(syncPreference);
      }
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('zestmed_theme_change', handleThemeEvent);
    };
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, isDark, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
