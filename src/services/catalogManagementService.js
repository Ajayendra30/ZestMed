import { apiFetch } from '../lib/databaseClient.js';
import { resolveApiUrl } from '../lib/apiUrl.js';
import { getStaticCatalogRecords, shouldUseCatalogFallbackResponse } from './catalogFallback.js';

const catalogPaths = Object.freeze({
  doctors: '/api/v1/doctors',
  surgery: '/api/v1/surgery-packages',
  wellness: '/api/v1/wellness-packages',
  physiotherapy: '/api/v1/physiotherapy-services',
});
const notifyCatalogChanged = (kind) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('zestmed:catalog-change', { detail: { kind } }));
    try {
      localStorage.setItem('zestmed_catalog_sync', JSON.stringify({ kind, at: Date.now() }));
    } catch {}
  }
};

const readJson = async (response) => {
  let payload;
  try { payload = await response.json(); } catch { payload = null; }
  if (!response.ok || payload?.success === false) {
    throw new Error(payload?.error?.message || payload?.message || `Catalog request failed (${response.status}).`);
  }
  return payload?.data ?? payload;
};

const normalizeRecordUrls = (record) => {
  if (!record || typeof record !== 'object') return record;
  const next = { ...record };
  for (const key of ['image_url', 'image', 'avatar', 'fallback_image_url', 'therapist_avatar', 'report_url']) {
    if (typeof next[key] === 'string' && next[key].startsWith('/api/')) {
      next[key] = resolveApiUrl(next[key]);
    }
  }
  return next;
};

export async function listCatalogRecords(kind, { includeInactive = false } = {}) {
  const path = catalogPaths[kind];
  if (!path) throw new Error('Unknown catalog type.');
  const query = includeInactive ? '?limit=500&includeArchived=true' : '?limit=500';
  let response;
  try {
    response = await apiFetch(`${path}${query}`, { cache: 'no-store' });
  } catch {
    return getStaticCatalogRecords(kind);
  }
  if (shouldUseCatalogFallbackResponse(response)) {
    return getStaticCatalogRecords(kind);
  }
  const data = await readJson(response);
  if (data === null) {
    return getStaticCatalogRecords(kind);
  }
  const records = (Array.isArray(data) ? data : []).map(normalizeRecordUrls);
  return includeInactive ? records : records.filter((record) =>
    isCatalogRecordActive(record)
  );
}

export const isCatalogRecordActive = (record) => record?.is_active !== false && record?.is_active !== 0 &&
  String(record?.is_active).toLowerCase() !== 'false' && !record?.archived_at;

export const isCatalogRecordAvailable = (record) => isCatalogRecordActive(record) &&
  record?.is_available !== false && record?.is_available !== 0 &&
  String(record?.is_available).toLowerCase() !== 'false';

export async function saveCatalogRecord(kind, record, id = null) {
  const path = catalogPaths[kind];
  if (!path) throw new Error('Unknown catalog type.');
  const response = await apiFetch(id ? `${path}/${encodeURIComponent(id)}` : path, {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(record),
  });
  const data = await readJson(response);
  notifyCatalogChanged(kind);
  return data;
}

export async function archiveCatalogRecord(kind, id, { permanent = false } = {}) {
  const path = catalogPaths[kind];
  if (!path) throw new Error('Unknown catalog type.');
  const suffix = permanent ? '?permanent=true' : '';
  const data = await readJson(await apiFetch(`${path}/${encodeURIComponent(id)}${suffix}`, { method: 'DELETE' }));
  notifyCatalogChanged(kind);
  return data;
}

export async function uploadCatalogImage(file, kind) {
  if (!file) return '';
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
  if (!allowed.has(file.type)) throw new Error('Choose a JPG, PNG, or WebP image.');
  if (file.size > 10 * 1024 * 1024) throw new Error('Images must not exceed 10 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  const extension = file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${kind}/${crypto.randomUUID()}.${extension}`;
  const response = await apiFetch('/api/storage/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bucket: 'catalog', path, contentType: file.type, data: btoa(binary) }),
  });
  const result = await readJson(response);
  const query = new URLSearchParams({ bucket: 'catalog', path: result.path || path, token: result.token });
  return resolveApiUrl(`/api/storage/file?${query.toString()}`);
}
