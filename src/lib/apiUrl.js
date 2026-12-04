export const getApiBaseUrl = () => {
  try {
    const raw =
      (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) ||
      (typeof globalThis !== 'undefined' && globalThis.process?.env?.VITE_API_BASE_URL) ||
      '';
    return String(raw || '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
};

export const resolveApiUrl = (target) => {
  if (typeof target !== 'string') return target;
  const trimmed = target.trim();
  if (!trimmed || /^https?:\/\//i.test(trimmed)) return trimmed;
  if (!trimmed.startsWith('/api')) return trimmed;
  const base = getApiBaseUrl();
  return base ? `${base}${trimmed}` : trimmed;
};
