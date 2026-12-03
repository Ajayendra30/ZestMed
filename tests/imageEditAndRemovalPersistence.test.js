import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDirectory = mkdtempSync(join(tmpdir(), 'zestmed-image-edit-remove-'));
const databasePath = join(testDirectory, 'image-edit-remove.sqlite');
const storagePath = join(testDirectory, 'uploads');
process.env.SQLITE_DATABASE_PATH = databasePath;
process.env.SQLITE_STORAGE_PATH = storagePath;

const { sqliteDatabase } = await import('../server/sqliteStore.js');
const { default: expressApp } = await import('../server/app.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDirectory, { recursive: true, force: true });
});

function setupMockBrowserEnv(baseUrl, admin, token) {
  const originalFetch = globalThis.fetch;
  const originalSessionStorage = globalThis.sessionStorage;
  const originalLocalStorage = globalThis.localStorage;
  const originalWindow = globalThis.window;
  const originalCustomEvent = globalThis.CustomEvent;
  const localValues = new Map();

  globalThis.sessionStorage = {
    getItem: (key) => (key === 'zestmed_user' ? JSON.stringify({ ...admin, name: admin.full_name }) : key === 'zestmed_staff_token' ? token : null),
  };
  globalThis.localStorage = {
    getItem: (key) => localValues.get(key) ?? null,
    setItem: (key, value) => localValues.set(key, String(value)),
    removeItem: (key) => localValues.delete(key),
    clear: () => localValues.clear(),
  };
  globalThis.window = { dispatchEvent: () => true };
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, options = {}) {
      this.type = type;
      this.detail = options.detail;
    }
  };
  globalThis.fetch = (input, options) => originalFetch(new URL(typeof input === 'string' ? input : input.url, baseUrl), options);

  return {
    localValues,
    restore() {
      globalThis.fetch = originalFetch;
      globalThis.sessionStorage = originalSessionStorage;
      globalThis.localStorage = originalLocalStorage;
      globalThis.window = originalWindow;
      globalThis.CustomEvent = originalCustomEvent;
    },
  };
}

test('medicine and lab test images can be edited/replaced and removed persistently across reloads', async (t) => {
  const prevTestMode = process.env.OTP_TEST_MODE;
  const prevAdminOtp = process.env.ADMIN_TEST_OTP;
  process.env.OTP_TEST_MODE = 'true';
  process.env.ADMIN_TEST_OTP = '654321';
  t.after(() => {
    if (prevTestMode === undefined) delete process.env.OTP_TEST_MODE; else process.env.OTP_TEST_MODE = prevTestMode;
    if (prevAdminOtp === undefined) delete process.env.ADMIN_TEST_OTP; else process.env.ADMIN_TEST_OTP = prevAdminOtp;
  });

  const admin = { id: 'catalog-image-admin', phone: '9000000099', full_name: 'ZESTMED Admin', role: 'Admin', status: 'Active' };
  sqliteDatabase.prepare('INSERT INTO profiles (record_id, data_json) VALUES (?, ?)')
    .run(admin.id, JSON.stringify(admin));

  const server = expressApp.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const otpRequest = await fetch(`${baseUrl}/api/v1/staff-auth/admin/request-otp`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: admin.phone }),
  });
  assert.equal(otpRequest.status, 202);
  const loginResponse = await fetch(`${baseUrl}/api/v1/staff-auth/admin/verify-otp`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: admin.phone, otp: '654321' }),
  });
  assert.equal(loginResponse.status, 200);
  const { token } = await loginResponse.json();

  const env = setupMockBrowserEnv(baseUrl, admin, token);
  t.after(() => env.restore());

  const {
    uploadMedicineImage,
    saveMedicine,
    fetchSynchronizedMedicines,
    getSynchronizedMedicines,
    CUSTOM_MEDICINE_IMAGES_KEY,
  } = await import('../src/services/medicineService.js');

  const {
    uploadLabTestImage,
    saveLabTest,
    fetchSynchronizedLabTests,
    getSynchronizedLabTests,
    CUSTOM_LAB_TEST_IMAGES_KEY,
  } = await import('../src/services/labTestService.js');

  const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==', 'base64');
  const makePngFile = (filename) => ({
    name: filename,
    type: 'image/png',
    size: pngBytes.length,
    arrayBuffer: async () => pngBytes.buffer.slice(pngBytes.byteOffset, pngBytes.byteOffset + pngBytes.byteLength),
  });

  // --- PART 1: Medicine Management (static Crocin 500 mg Tablet) ---
  const initialMedicines = getSynchronizedMedicines();
  const crocin = initialMedicines.find((m) => m.name === 'Crocin 500 mg Tablet');
  assert.ok(crocin);
  assert.equal(crocin.image, '/medicines/crocin-500.png');

  // 1a. Replace existing medicine image
  const medUpload1 = await uploadMedicineImage(makePngFile('crocin-v1.png'), crocin.name);
  assert.equal(medUpload1.success, true, medUpload1.error);
  const medEdited = await saveMedicine({
    ...crocin,
    image: medUpload1.publicUrl,
    images: [medUpload1.publicUrl],
    imageRemoved: false,
  });
  assert.equal(medEdited.image, medUpload1.publicUrl);

  // Clear localStorage completely to simulate fresh browser reload
  env.localValues.clear();
  const medReload1 = (await fetchSynchronizedMedicines()).find((m) => m.name === 'Crocin 500 mg Tablet');
  assert.equal(medReload1.image, medUpload1.publicUrl);
  assert.deepEqual(medReload1.images, [medUpload1.publicUrl]);

  // 1b. Remove medicine image
  const medRemoved = await saveMedicine({
    ...medReload1,
    image: '',
    images: [],
    imageRemoved: true,
  });
  assert.equal(medRemoved.image, '');
  assert.deepEqual(medRemoved.images, []);

  // Verify SQLite cleared image_url and custom localStorage cache cleared
  const medRowAfterRemove = sqliteDatabase.prepare('SELECT data_json FROM medicines WHERE record_id = ?').get(medRemoved.id);
  assert.equal(JSON.parse(medRowAfterRemove.data_json).image_url, null);
  const medCacheAfterRemove = JSON.parse(env.localValues.get(CUSTOM_MEDICINE_IMAGES_KEY) || '{}');
  assert.equal(medCacheAfterRemove['crocin 500 mg tablet'], undefined);
  assert.equal(medCacheAfterRemove[medRemoved.id.toLowerCase()], undefined);

  // Simulate full reload after removal - must NOT resurrect static /medicines/crocin-500.png
  env.localValues.clear();
  const medReloadAfterRemove = (await fetchSynchronizedMedicines()).find((m) => m.name === 'Crocin 500 mg Tablet');
  assert.equal(medReloadAfterRemove.image, '');
  assert.deepEqual(medReloadAfterRemove.images, []);

  // 1c. Re-upload new image after removal
  const medUpload2 = await uploadMedicineImage(makePngFile('crocin-v2.png'), crocin.name);
  assert.equal(medUpload2.success, true, medUpload2.error);
  await saveMedicine({
    ...medReloadAfterRemove,
    image: medUpload2.publicUrl,
    images: [medUpload2.publicUrl],
    imageRemoved: false,
  });
  env.localValues.clear();
  const medReloadAfterReplace = (await fetchSynchronizedMedicines()).find((m) => m.name === 'Crocin 500 mg Tablet');
  assert.equal(medReloadAfterReplace.image, medUpload2.publicUrl);

  // --- PART 2: Lab Test Management (static Complete Blood Count (CBC)) ---
  const initialTests = getSynchronizedLabTests();
  const cbc = initialTests.find((tItem) => tItem.name === 'Complete Blood Count (CBC)');
  assert.ok(cbc);
  assert.equal(cbc.image, '/lab-tests/cbc.png');

  // 2a. Replace existing lab test image
  const testUpload1 = await uploadLabTestImage(makePngFile('cbc-v1.png'), cbc.name);
  assert.equal(testUpload1.success, true, testUpload1.error);
  const testEdited = await saveLabTest({
    ...cbc,
    image: testUpload1.publicUrl,
    images: [testUpload1.publicUrl],
    imageRemoved: false,
  });
  assert.equal(testEdited.image, testUpload1.publicUrl);

  // Check SQLite row actually stored image_url
  const testRow1 = sqliteDatabase.prepare('SELECT data_json FROM diagnostic_tests WHERE record_id = ?').get(testEdited.id);
  assert.equal(JSON.parse(testRow1.data_json).image_url, testUpload1.publicUrl);

  // Simulate reload
  env.localValues.clear();
  const testReload1 = (await fetchSynchronizedLabTests()).find((tItem) => tItem.name === 'Complete Blood Count (CBC)');
  assert.equal(testReload1.image, testUpload1.publicUrl);
  assert.deepEqual(testReload1.images, [testUpload1.publicUrl]);

  // 2b. Remove lab test image
  const testRemoved = await saveLabTest({
    ...testReload1,
    image: '',
    images: [],
    imageRemoved: true,
  });
  assert.equal(testRemoved.image, '');
  assert.deepEqual(testRemoved.images, []);

  const testRowAfterRemove = sqliteDatabase.prepare('SELECT data_json FROM diagnostic_tests WHERE record_id = ?').get(testRemoved.id);
  assert.equal(JSON.parse(testRowAfterRemove.data_json).image_url, null);
  const testCacheAfterRemove = JSON.parse(env.localValues.get(CUSTOM_LAB_TEST_IMAGES_KEY) || '{}');
  assert.equal(testCacheAfterRemove['complete blood count (cbc)'], undefined);
  assert.equal(testCacheAfterRemove[testRemoved.id.toLowerCase()], undefined);

  // Simulate full reload after removal - must NOT resurrect static /lab-tests/cbc.png
  env.localValues.clear();
  const testReloadAfterRemove = (await fetchSynchronizedLabTests()).find((tItem) => tItem.name === 'Complete Blood Count (CBC)');
  assert.equal(testReloadAfterRemove.image, '');
  assert.deepEqual(testReloadAfterRemove.images, []);

  // 2c. Replace with a new uploaded image after removal
  const testUpload2 = await uploadLabTestImage(makePngFile('cbc-v2.png'), cbc.name);
  assert.equal(testUpload2.success, true, testUpload2.error);
  await saveLabTest({
    ...testReloadAfterRemove,
    image: testUpload2.publicUrl,
    images: [testUpload2.publicUrl],
    imageRemoved: false,
  });
  env.localValues.clear();
  const testReloadAfterReplace = (await fetchSynchronizedLabTests()).find((tItem) => tItem.name === 'Complete Blood Count (CBC)');
  assert.equal(testReloadAfterReplace.image, testUpload2.publicUrl);
});
