export const THEME_STORAGE_KEY = 'zestmed_theme';
export const VALID_THEMES = Object.freeze(['light', 'dark', 'system']);

export const normalizeTheme = (value) => {
  const normalized = String(value || '').trim().toLowerCase();
  return VALID_THEMES.includes(normalized) ? normalized : 'light';
};

export const resolveIsDarkTheme = (theme, prefersDark = false) => {
  const normalized = normalizeTheme(theme);
  if (normalized === 'dark') return true;
  if (normalized === 'system') return Boolean(prefersDark);
  return false;
};

export const readStoredTheme = (storage) => {
  const targetStorage = storage !== undefined
    ? storage
    : (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!targetStorage || typeof targetStorage.getItem !== 'function') return 'light';
  try {
    return normalizeTheme(targetStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'light';
  }
};

export const getSystemPrefersDark = (win) => {
  const targetWindow = win !== undefined
    ? win
    : (typeof window !== 'undefined' ? window : null);
  if (!targetWindow || typeof targetWindow.matchMedia !== 'function') return false;
  try {
    return Boolean(targetWindow.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch {
    return false;
  }
};

export const applyDocumentTheme = (theme, { doc, win, storage, persist = true } = {}) => {
  const normalized = normalizeTheme(theme);
  const targetStorage = storage !== undefined
    ? storage
    : (typeof localStorage !== 'undefined' ? localStorage : null);

  if (persist && targetStorage && typeof targetStorage.setItem === 'function') {
    try {
      targetStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch {}
  }

  const prefersDark = getSystemPrefersDark(win);
  const isDark = resolveIsDarkTheme(normalized, prefersDark);
  const resolvedTheme = isDark ? 'dark' : 'light';

  const targetDoc = doc !== undefined
    ? doc
    : (typeof document !== 'undefined' ? document : null);
  if (targetDoc?.documentElement) {
    targetDoc.documentElement.classList.toggle('dark', isDark);
    if (targetDoc.documentElement.dataset) {
      targetDoc.documentElement.dataset.theme = normalized;
      targetDoc.documentElement.dataset.resolvedTheme = resolvedTheme;
    }
  }

  return { theme: normalized, resolvedTheme, isDark };
};
