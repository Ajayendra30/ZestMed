import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDirectory = mkdtempSync(join(tmpdir(), 'zestmed-medicine-image-'));
const databasePath = join(testDirectory, 'medicine-images.sqlite');
const storagePath = join(testDirectory, 'uploads');
process.env.SQLITE_DATABASE_PATH = databasePath;
process.env.SQLITE_STORAGE_PATH = storagePath;

const { sqliteDatabase } = await import('../server/sqliteStore.js');
const { default: expressApp } = await import('../server/app.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDirectory, { recursive: true, force: true });
});

test('medicine images upload, save, edit, preview, retrieve, and persist after process restart', async (t) => {
  const prevTestMode = process.env.OTP_TEST_MODE;
  const prevAdminOtp = process.env.ADMIN_TEST_OTP;
  process.env.OTP_TEST_MODE = 'true';
  process.env.ADMIN_TEST_OTP = '654321';
  t.after(() => {
    if (prevTestMode === undefined) delete process.env.OTP_TEST_MODE; else process.env.OTP_TEST_MODE = prevTestMode;
    if (prevAdminOtp === undefined) delete process.env.ADMIN_TEST_OTP; else process.env.ADMIN_TEST_OTP = prevAdminOtp;
  });
  const admin = { id: 'medicine-image-admin', phone: '9000000022', full_name: 'Image Admin', role: 'Admin', status: 'Active' };
  sqliteDatabase.prepare('INSERT INTO profiles (record_id, data_json) VALUES (?, ?)')
    .run(admin.id, JSON.stringify(admin));

  const server = expressApp.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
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
  const originalFetch = globalThis.fetch;
  const originalSessionStorage = globalThis.sessionStorage;
  const originalLocalStorage = globalThis.localStorage;
  const originalWindow = globalThis.window;
  const originalCustomEvent = globalThis.CustomEvent;
  const localValues = new Map();

  globalThis.sessionStorage = {
    getItem: (key) => key === 'zestmed_user' ? JSON.stringify({ ...admin, name: admin.full_name }) : key === 'zestmed_staff_token' ? token : null,
  };
  globalThis.localStorage = {
    getItem: (key) => localValues.get(key) ?? null,
    setItem: (key, value) => localValues.set(key, String(value)),
  };
  globalThis.window = { dispatchEvent: () => true };
  globalThis.CustomEvent = class CustomEvent { constructor(type, options = {}) { this.type = type; this.detail = options.detail; } };
  globalThis.fetch = (input, options) => originalFetch(new URL(typeof input === 'string' ? input : input.url, baseUrl), options);
  t.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.sessionStorage = originalSessionStorage;
    globalThis.localStorage = originalLocalStorage;
    globalThis.window = originalWindow;
    globalThis.CustomEvent = originalCustomEvent;
  });

  const { uploadMedicineImage, saveMedicine, fetchSynchronizedMedicines } = await import('../src/services/medicineService.js');
  const imageBuffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==', 'base64');
  const imageFile = {
    name: 'medicine-preview.png',
    type: 'image/png',
    size: imageBuffer.length,
    arrayBuffer: async () => imageBuffer.buffer.slice(imageBuffer.byteOffset, imageBuffer.byteOffset + imageBuffer.byteLength),
  };

  const upload = await uploadMedicineImage(imageFile, 'medicine-image-test');
  assert.equal(upload.success, true, upload.error);
  assert.ok(upload.storagePath.startsWith('products/'));
  assert.ok(upload.publicUrl.startsWith('/api/storage/file?'));
  assert.doesNotMatch(upload.publicUrl, /^(blob:|data:)/i);

  const name = `Image Persistence Test ${Date.now()}`;
  const medicine = await saveMedicine({
    name,
    image: upload.publicUrl,
    images: [upload.publicUrl],
    composition: 'Test composition',
    price: 25,
    stock: 4,
  });
  assert.ok(medicine.id);
  assert.equal(medicine.image, upload.publicUrl);

  const renamed = await saveMedicine({ ...medicine, name: `${name} Edited`, price: 29 });
  assert.equal(renamed.id, medicine.id);
  assert.equal(renamed.name, `${name} Edited`);
  assert.equal(renamed.image, upload.publicUrl);

  const synchronizedMedicines = await fetchSynchronizedMedicines();
  const synchronizedMedicine = synchronizedMedicines.find((item) => item.id === medicine.id);
  assert.ok(synchronizedMedicine);
  assert.equal(synchronizedMedicine.image, upload.publicUrl);
  assert.equal(synchronizedMedicine.price, 29);

  const retrievedMedicineResponse = await originalFetch(`${baseUrl}/api/v1/medicines/${encodeURIComponent(medicine.id)}`);
  assert.equal(retrievedMedicineResponse.status, 200);
  assert.equal((await retrievedMedicineResponse.json()).data.image_url, upload.publicUrl);

  const directImageUrl = new URL(upload.publicUrl, baseUrl);
  const preview = await originalFetch(directImageUrl);
  assert.equal(preview.status, 200);
  assert.match(preview.headers.get('content-type') || '', /image\/png/);
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()), imageBuffer);

  const savedRecord = sqliteDatabase.prepare('SELECT data_json FROM medicines WHERE record_id = ?').get(medicine.id);
  assert.ok(savedRecord);
  assert.equal(JSON.parse(savedRecord.data_json).image_url, upload.publicUrl);

  await assert.rejects(
    saveMedicine({ ...renamed, image: 'blob:http://localhost:5173/temporary' }),
    /temporary image/i,
  );
  const afterRejectedBlob = sqliteDatabase.prepare('SELECT data_json FROM medicines WHERE record_id = ?').get(medicine.id);
  assert.equal(JSON.parse(afterRejectedBlob.data_json).image_url, upload.publicUrl);

  const temporaryReferenceWrite = await originalFetch(`${baseUrl}/api/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      table: 'medicines',
      operation: 'insert',
      rows: [{ name: 'Rejected temporary image reference', image_url: 'blob:http://localhost/temporary' }],
    }),
  });
  assert.equal(temporaryReferenceWrite.status, 400);

  const invalidImageUpload = await originalFetch(`${baseUrl}/api/storage/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ bucket: 'medicines', path: 'products/not-an-image.gif', contentType: 'image/gif', data: imageBuffer.toString('base64') }),
  });
  assert.equal(invalidImageUpload.status, 400);

  const restartCheck = spawnSync(process.execPath, [
    '--input-type=module',
    '-e',
    `import { sqliteDatabase, readStorageFile } from './server/sqliteStore.js';
const row = sqliteDatabase.prepare('SELECT data_json FROM medicines WHERE record_id = ?').get(process.argv[1]);
if (!row) process.exit(2);
const medicine = JSON.parse(row.data_json);
const file = readStorageFile({ bucket: 'medicines', path: process.argv[2] });
if (medicine.image_url !== process.argv[3] || !file.buffer.equals(Buffer.from(process.argv[4], 'base64'))) process.exit(3);
sqliteDatabase.close();
console.log('persisted');`,
    medicine.id,
    upload.storagePath,
    upload.publicUrl,
    imageBuffer.toString('base64'),
  ], {
    cwd: process.cwd(),
    env: { ...process.env, SQLITE_DATABASE_PATH: databasePath, SQLITE_STORAGE_PATH: storagePath },
    encoding: 'utf8',
  });
  assert.equal(restartCheck.status, 0, restartCheck.stderr || restartCheck.stdout);
  assert.match(restartCheck.stdout, /persisted/);
});
