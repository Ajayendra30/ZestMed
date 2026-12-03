import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_STORAGE_KEY,
  applyDocumentTheme,
  normalizeTheme,
  readStoredTheme,
  resolveIsDarkTheme,
} from '../src/utils/theme.js';

const makeMemoryStorage = (initial = {}) => {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
  };
};

const makeMockDocument = () => {
  const classes = new Set();
  return {
    documentElement: {
      dataset: {},
      classList: {
        contains: (cls) => classes.has(cls),
        toggle: (cls, force) => {
          if (force) classes.add(cls);
          else classes.delete(cls);
          return force;
        },
      },
    },
  };
};

const makeMockWindow = (prefersDark) => ({
  matchMedia: (query) => ({
    matches: query === '(prefers-color-scheme: dark)' ? Boolean(prefersDark) : false,
  }),
});

test('theme helpers normalize, persist, and resolve light, dark, and system modes', () => {
  assert.equal(normalizeTheme('DARK'), 'dark');
  assert.equal(normalizeTheme('system'), 'system');
  assert.equal(normalizeTheme('unknown'), 'light');

  assert.equal(resolveIsDarkTheme('light', true), false);
  assert.equal(resolveIsDarkTheme('dark', false), true);
  assert.equal(resolveIsDarkTheme('system', true), true);
  assert.equal(resolveIsDarkTheme('system', false), false);

  const storage = makeMemoryStorage();
  const doc = makeMockDocument();

  const darkResult = applyDocumentTheme('dark', { doc, win: makeMockWindow(false), storage });
  assert.deepEqual(darkResult, { theme: 'dark', resolvedTheme: 'dark', isDark: true });
  assert.equal(storage.getItem(THEME_STORAGE_KEY), 'dark');
  assert.equal(doc.documentElement.classList.contains('dark'), true);

  const systemDarkResult = applyDocumentTheme('system', { doc, win: makeMockWindow(true), storage });
  assert.deepEqual(systemDarkResult, { theme: 'system', resolvedTheme: 'dark', isDark: true });
  assert.equal(doc.documentElement.classList.contains('dark'), true);
  assert.equal(readStoredTheme(storage), 'system');

  const systemLightResult = applyDocumentTheme('system', { doc, win: makeMockWindow(false), storage, persist: false });
  assert.deepEqual(systemLightResult, { theme: 'system', resolvedTheme: 'light', isDark: false });
  assert.equal(doc.documentElement.classList.contains('dark'), false);

  const lightResult = applyDocumentTheme('light', { doc, win: makeMockWindow(true), storage });
  assert.deepEqual(lightResult, { theme: 'light', resolvedTheme: 'light', isDark: false });
  assert.equal(storage.getItem(THEME_STORAGE_KEY), 'light');
  assert.equal(doc.documentElement.classList.contains('dark'), false);
});
