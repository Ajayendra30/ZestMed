import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDirectory = mkdtempSync(join(tmpdir(), 'zestmed-patient-auth-'));
process.env.SQLITE_DATABASE_PATH = join(testDirectory, 'patient-auth.sqlite');
process.env.SQLITE_STORAGE_PATH = join(testDirectory, 'uploads');
process.env.JWT_SECRET = 'patient-auth-integration-test-secret-at-least-32-chars';

const { sqliteDatabase } = await import('../server/sqliteStore.js');
const { default: app } = await import('../server/app.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDirectory, { recursive: true, force: true });
});

test('patient fixed testing OTP issues verified, owner-bound sessions and blocks legacy or staff identities', async (t) => {
  const prevTestMode = process.env.OTP_TEST_MODE;
  const prevPatientOtp = process.env.PATIENT_TEST_OTP;
  process.env.OTP_TEST_MODE = 'true';
  process.env.PATIENT_TEST_OTP = '112233';
  t.after(() => {
    if (prevTestMode === undefined) delete process.env.OTP_TEST_MODE; else process.env.OTP_TEST_MODE = prevTestMode;
    if (prevPatientOtp === undefined) delete process.env.PATIENT_TEST_OTP; else process.env.PATIENT_TEST_OTP = prevPatientOtp;
  });

  const patient = { id: 'patient-auth-1', full_name: 'Authenticated Patient', phone: '9000000041', role: 'Patient', status: 'Active' };
  const admin = { id: 'patient-auth-admin', full_name: 'Admin Account', phone: '9000000042', role: 'Admin', status: 'Active' };
  const labExecutive = { id: 'patient-auth-lab', full_name: 'Lab Account', phone: '9000000043', role: 'Lab Executive', status: 'Active' };
  for (const profile of [patient, admin]) {
    sqliteDatabase.prepare('INSERT INTO profiles (record_id, data_json) VALUES (?, ?)').run(profile.id, JSON.stringify(profile));
  }
  sqliteDatabase.prepare('INSERT INTO lab_executives (record_id, data_json) VALUES (?, ?)').run(labExecutive.id, JSON.stringify(labExecutive));

  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const request = (path, { method = 'GET', token, body } = {}) => fetch(`${baseUrl}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  assert.equal((await request('/api/v1/patient/reports')).status, 401);
  const forged = Buffer.from(JSON.stringify({ id: patient.id, phone: patient.phone, role: 'Patient' })).toString('base64');
  assert.equal((await request('/api/v1/patient/reports', { token: forged })).status, 403);

  for (const staff of [admin, labExecutive]) {
    const response = await request('/api/v1/patient-auth/request-otp', { method: 'POST', body: { phone: staff.phone } });
    assert.equal(response.status, 403);
  }

  const issued = await request('/api/v1/patient-auth/request-otp', { method: 'POST', body: { phone: patient.phone } });
  assert.equal(issued.status, 202);
  const issuedPayload = await issued.json();
  assert.equal(Object.hasOwn(issuedPayload, 'code'), false);
  assert.equal(Object.hasOwn(issuedPayload, 'developmentOtp'), false);

  const wrong = await request('/api/v1/patient-auth/verify-otp', { method: 'POST', body: { phone: patient.phone, otp: '000000' } });
  assert.equal(wrong.status, 401);
  const wrongPayload = await wrong.json();
  assert.equal(wrongPayload.attemptsRemaining, 3);

  const verified = await request('/api/v1/patient-auth/verify-otp', { method: 'POST', body: { phone: patient.phone, otp: '112233' } });
  assert.equal(verified.status, 200);
  const session = await verified.json();
  assert.equal(session.user.role, 'Patient');
  assert.equal(session.user.phone, patient.phone);
  assert.equal(session.user.name, patient.full_name);
  assert.equal(session.token.split('.').length, 3);
  assert.equal((await request('/api/v1/patient/reports', { token: session.token })).status, 200);

  const logout = await request('/api/v1/patient-auth/logout', { method: 'POST', token: session.token });
  assert.equal(logout.status, 200);
  assert.equal((await request('/api/v1/patient/reports', { token: session.token })).status, 401);
});

test('patient fixed testing OTP enforces lockout, expiry, and stays disabled in production without explicit testing mode', async (t) => {
  const patient = { id: 'patient-auth-lockout', full_name: 'Lockout Patient', phone: '9000000044', role: 'Patient', status: 'Active' };
  const productionPatient = { id: 'patient-auth-production', full_name: 'Production Patient', phone: '9000000045', role: 'Patient', status: 'Active' };
  const expiredPatient = { id: 'patient-auth-expired', full_name: 'Expired Patient', phone: '9000000046', role: 'Patient', status: 'Active' };
  for (const profile of [patient, productionPatient, expiredPatient]) {
    sqliteDatabase.prepare('INSERT INTO profiles (record_id, data_json) VALUES (?, ?)').run(profile.id, JSON.stringify(profile));
  }

  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const request = (path, body) => fetch(`${baseUrl}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const previousEnv = { node: process.env.NODE_ENV, dev: process.env.OTP_DEV_MODE, testMode: process.env.OTP_TEST_MODE, otp: process.env.PATIENT_TEST_OTP };
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.OTP_TEST_MODE;
    delete process.env.OTP_DEV_MODE;
    const productionRequest = await request('/api/v1/patient-auth/request-otp', { phone: productionPatient.phone });
    assert.equal(productionRequest.status, 503);
    const productionVerify = await request('/api/v1/patient-auth/verify-otp', { phone: productionPatient.phone, otp: '123456' });
    assert.equal(productionVerify.status, 503);

    process.env.OTP_TEST_MODE = 'true';
    process.env.PATIENT_TEST_OTP = '778899';
    const enabledReq = await request('/api/v1/patient-auth/request-otp', { phone: patient.phone });
    assert.equal(enabledReq.status, 202);
    const enabledPayload = await enabledReq.json();
    assert.equal(Object.hasOwn(enabledPayload, 'developmentOtp'), false);
    assert.equal(Object.hasOwn(enabledPayload, 'code'), false);

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const result = await request('/api/v1/patient-auth/verify-otp', { phone: patient.phone, otp: '000000' });
      assert.equal(result.status, attempt === 3 ? 429 : 401);
    }
    const locked = await request('/api/v1/patient-auth/verify-otp', { phone: patient.phone, otp: '778899' });
    assert.equal(locked.status, 429);

    await request('/api/v1/patient-auth/request-otp', { phone: expiredPatient.phone });
    sqliteDatabase.prepare('UPDATE patient_auth_challenges SET expires_at = 0 WHERE phone = ?').run(expiredPatient.phone);
    const expiredVerification = await request('/api/v1/patient-auth/verify-otp', { phone: expiredPatient.phone, otp: '778899' });
    assert.equal(expiredVerification.status, 401);
  } finally {
    if (previousEnv.node === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previousEnv.node;
    if (previousEnv.dev === undefined) delete process.env.OTP_DEV_MODE; else process.env.OTP_DEV_MODE = previousEnv.dev;
    if (previousEnv.testMode === undefined) delete process.env.OTP_TEST_MODE; else process.env.OTP_TEST_MODE = previousEnv.testMode;
    if (previousEnv.otp === undefined) delete process.env.PATIENT_TEST_OTP; else process.env.PATIENT_TEST_OTP = previousEnv.otp;
  }
});
