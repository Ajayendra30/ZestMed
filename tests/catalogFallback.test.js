import test from 'node:test';
import assert from 'node:assert/strict';

const ensureBrowserGlobals = () => {
  if (!globalThis.sessionStorage) {
    const store = new Map();
    globalThis.sessionStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    };
  }
};

ensureBrowserGlobals();

const { isCatalogRecordAvailable, listCatalogRecords } = await import('../src/services/catalogManagementService.js');

const withMockFetch = async (fn, run) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fn;
  try {
    return await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
};

test('listCatalogRecords falls back to normalized static catalogs on 404, non-JSON HTML, or network errors', async () => {
  await withMockFetch(
    async () => new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain' } }),
    async () => {
      const doctors = await listCatalogRecords('doctors');
      assert.ok(doctors.length >= 6);
      assert.ok(doctors.every(isCatalogRecordAvailable));
      assert.ok(doctors[0].opd_days);
      assert.ok(Array.isArray(doctors[0].available_slots) && doctors[0].available_slots.length > 0);

      const surgeries = await listCatalogRecords('surgery');
      assert.equal(surgeries.length, 6);
      assert.ok(surgeries.every((item) => isCatalogRecordAvailable(item) && item.package_type === 'surgery'));

      const wellness = await listCatalogRecords('wellness');
      assert.ok(wellness.length >= 6);
      assert.ok(wellness.every((item) => isCatalogRecordAvailable(item) && Number(item.price) > 0));

      const physio = await listCatalogRecords('physiotherapy');
      assert.ok(physio.length >= 6);
      assert.ok(physio.every((item) => isCatalogRecordAvailable(item) && item.name && item.description));
    }
  );

  await withMockFetch(
    async () => new Response('<!doctype html><html></html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    async () => {
      const surgeries = await listCatalogRecords('surgery');
      assert.equal(surgeries.length, 6);
    }
  );

  await withMockFetch(
    async () => {
      throw new TypeError('Failed to fetch');
    },
    async () => {
      const physio = await listCatalogRecords('physiotherapy');
      assert.ok(physio.length >= 6);
    }
  );
});

test('listCatalogRecords preserves live API data and propagates real JSON backend errors', async () => {
  await withMockFetch(
    async () => new Response(JSON.stringify({ success: true, data: [{ id: 'live-1', name: 'Live Doctor', is_active: true }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
    async () => {
      const doctors = await listCatalogRecords('doctors');
      assert.deepEqual(doctors.map((d) => d.id), ['live-1']);
    }
  );

  await withMockFetch(
    async () => new Response(JSON.stringify({ success: false, error: { message: 'Database locked' } }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    }),
    async () => {
      await assert.rejects(() => listCatalogRecords('doctors'), /Database locked/);
    }
  );
});
