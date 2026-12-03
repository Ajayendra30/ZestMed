import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDirectory = mkdtempSync(join(tmpdir(), 'zestmed-patient-avatar-'));
process.env.SQLITE_DATABASE_PATH = join(testDirectory, 'avatar.sqlite');
process.env.SQLITE_STORAGE_PATH = join(testDirectory, 'uploads');
process.env.JWT_SECRET = 'patient-avatar-integration-test-secret-at-least-32';

const { sqliteDatabase } = await import('../server/sqliteStore.js');
const { default: app } = await import('../server/app.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDirectory, { recursive: true, force: true });
});

// Minimal valid 1x1 PNG bytes
const VALID_PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]).toString('base64');

test('patient can upload profile avatar, save it to SQLite profile, retrieve signed image, and retain it on re-login', async (t) => {
  const prevTestMode = process.env.OTP_TEST_MODE;
  const prevPatientOtp = process.env.PATIENT_TEST_OTP;
  process.env.OTP_TEST_MODE = 'true';
  process.env.PATIENT_TEST_OTP = '123456';
  t.after(() => {
    if (prevTestMode === undefined) delete process.env.OTP_TEST_MODE;
    else process.env.OTP_TEST_MODE = prevTestMode;
    if (prevPatientOtp === undefined) delete process.env.PATIENT_TEST_OTP;
    else process.env.PATIENT_TEST_OTP = prevPatientOtp;
  });

  const phone = '9876501234';
  sqliteDatabase.prepare('INSERT INTO profiles (record_id, data_json) VALUES (?, ?)').run(
    'patient-avatar-1',
    JSON.stringify({ id: 'patient-avatar-1', full_name: 'Avatar Patient', phone, role: 'Patient', status: 'Active' })
  );

  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))));
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const reqOtp = await fetch(`${baseUrl}/api/v1/patient-auth/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone }),
  });
  assert.equal(reqOtp.status, 202);
  const verOtp = await fetch(`${baseUrl}/api/v1/patient-auth/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, otp: '123456' }),
  });
  assert.equal(verOtp.status, 200);
  const { token } = await verOtp.json();

  // 1. Reject non-image spoofed content in avatars bucket
  const badUpload = await fetch(`${baseUrl}/api/storage/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      bucket: 'avatars',
      path: `${phone}/bad.png`,
      contentType: 'image/png',
      upsert: true,
      data: Buffer.from('not-a-real-png').toString('base64'),
    }),
  });
  assert.equal(badUpload.status, 400);

  // 2. Upload valid PNG avatar scoped to patient
  const uploadRes = await fetch(`${baseUrl}/api/storage/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      bucket: 'avatars',
      path: 'avatar-profile.png',
      contentType: 'image/png',
      upsert: true,
      data: VALID_PNG_BASE64,
    }),
  });
  assert.equal(uploadRes.status, 201);
  const uploadBody = await uploadRes.json();
  const uploaded = uploadBody.data;
  assert.equal(uploaded.path, `${phone}/avatar-profile.png`);
  assert.ok(uploaded.token);

  const avatarUrl = `/api/storage/file?bucket=avatars&path=${encodeURIComponent(uploaded.path)}&token=${encodeURIComponent(uploaded.token)}`;

  // 3. Persist avatar on SQLite profiles record
  const updateRes = await fetch(`${baseUrl}/api/database/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      table: 'profiles',
      operation: 'update',
      filters: [{ column: 'id', operator: 'eq', value: 'patient-avatar-1' }],
      values: { avatar: avatarUrl },
    }),
  });
  assert.equal(updateRes.status, 200);

  // 4. Fetch signed avatar file
  const fileRes = await fetch(`${baseUrl}${avatarUrl}`);
  assert.equal(fileRes.status, 200);
  assert.match(fileRes.headers.get('content-type'), /image\/png/);

  // 5. Tokenless access is rejected
  const unauthedFileRes = await fetch(`${baseUrl}/api/storage/file?bucket=avatars&path=${encodeURIComponent(uploaded.path)}`);
  assert.equal(unauthedFileRes.status, 403);

  // 6. Re-login returns persisted avatar on existingUser
  const reqOtp2 = await fetch(`${baseUrl}/api/v1/patient-auth/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone }),
  });
  assert.equal(reqOtp2.status, 202);
  const verOtp2 = await fetch(`${baseUrl}/api/v1/patient-auth/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, otp: '123456' }),
  });
  assert.equal(verOtp2.status, 200);
  const verBody2 = await verOtp2.json();
  assert.equal(verBody2.existingUser.avatar, avatarUrl);
});
