import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDirectory = mkdtempSync(join(tmpdir(), 'zestmed-staff-auth-'));
process.env.SQLITE_DATABASE_PATH = join(testDirectory, 'staff-auth.sqlite');
process.env.SQLITE_STORAGE_PATH = join(testDirectory, 'uploads');

const { sqliteDatabase } = await import('../server/sqliteStore.js');
const { default: expressApp } = await import('../server/app.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDirectory, { recursive: true, force: true });
});

test('staff fixed testing OTP login issues role-scoped revocable SQLite sessions and enforces production guard', async (t) => {
  const prevTestMode = process.env.OTP_TEST_MODE;
  const prevAdminOtp = process.env.ADMIN_TEST_OTP;
  const prevLabOtp = process.env.LAB_TEST_OTP;
  process.env.OTP_TEST_MODE = 'true';
  process.env.ADMIN_TEST_OTP = '222333';
  process.env.LAB_TEST_OTP = '444555';
  t.after(() => {
    if (prevTestMode === undefined) delete process.env.OTP_TEST_MODE; else process.env.OTP_TEST_MODE = prevTestMode;
    if (prevAdminOtp === undefined) delete process.env.ADMIN_TEST_OTP; else process.env.ADMIN_TEST_OTP = prevAdminOtp;
    if (prevLabOtp === undefined) delete process.env.LAB_TEST_OTP; else process.env.LAB_TEST_OTP = prevLabOtp;
  });

  const admin = { id: 'staff-admin-1', full_name: 'Integration Admin', phone: '9898989898', role: 'Admin', status: 'Active' };
  const lockoutAdmin = { id: 'staff-admin-2', full_name: 'Lockout Admin', phone: '9898989897', role: 'Admin', status: 'Active' };
  const expiredAdmin = { id: 'staff-admin-3', full_name: 'Expired Admin', phone: '9898989896', role: 'Admin', status: 'Active' };
  const labExecutive = { id: 'staff-lab-1', employee_id: 'LAB-AUTH-1', full_name: 'Integration Lab Executive', phone: '7878686858', role: 'Lab Executive', status: 'Active' };
  const patientProfile = { id: 'staff-auth-patient', full_name: 'Regular Patient', phone: '9000000035', role: 'Patient', status: 'Active' };
  for (const profile of [admin, lockoutAdmin, expiredAdmin]) {
    sqliteDatabase.prepare('INSERT INTO profiles (record_id, data_json) VALUES (?, ?)').run(profile.id, JSON.stringify(profile));
  }
  sqliteDatabase.prepare('INSERT INTO lab_executives (record_id, data_json) VALUES (?, ?)').run(labExecutive.id, JSON.stringify(labExecutive));
  sqliteDatabase.prepare('INSERT INTO profiles (record_id, data_json) VALUES (?, ?)').run(patientProfile.id, JSON.stringify(patientProfile));

  const server = expressApp.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const request = (path, { method = 'GET', token, body } = {}) => fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const requestOtp = async (role, phone) => {
    const response = await request(`/api/v1/staff-auth/${role}/request-otp`, { method: 'POST', body: { phone } });
    assert.equal(response.status, 202);
    return response.json();
  };
  const verifyOtp = async (role, phone, otp) => request(`/api/v1/staff-auth/${role}/verify-otp`, {
    method: 'POST', body: { phone, otp },
  });

  assert.equal((await request('/api/v1/admin/dashboard')).status, 401);
  const forgedAdmin = Buffer.from(JSON.stringify({ id: 'forged-admin', phone: admin.phone, role: 'Admin' })).toString('base64');
  assert.equal((await request('/api/v1/admin/dashboard', { token: forgedAdmin })).status, 403);
  const forgedLab = Buffer.from(JSON.stringify({ id: 'forged-lab', phone: labExecutive.phone, role: 'Lab Executive' })).toString('base64');
  assert.equal((await request('/api/v1/lab-executives', { token: forgedLab })).status, 403);
  const patientToken = Buffer.from(JSON.stringify({ id: patientProfile.id, phone: patientProfile.phone, role: 'Patient' })).toString('base64');
  const roleEscalation = await request('/api/v1/users/me', {
    method: 'PATCH', token: patientToken,
    body: { id: admin.id, user_id: admin.id, role: 'Admin', account_role: 'Admin', permissions: ['all'] },
  });
  assert.equal(roleEscalation.status, 200);
  assert.equal((await roleEscalation.json()).data.role, 'Patient');
  assert.equal((await request('/api/v1/admin/dashboard', { token: patientToken })).status, 403);

  // Unknown staff phone cannot enumerate or verify
  const unknown = await requestOtp('admin', '9000000099');
  assert.equal(unknown.success, true);
  assert.equal(unknown.expiresIn, undefined);
  assert.equal((await verifyOtp('admin', '9000000099', '222333')).status, 403);

  // Lockout on repeated wrong OTPs
  await requestOtp('admin', lockoutAdmin.phone);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await verifyOtp('admin', lockoutAdmin.phone, '000000');
    assert.equal(response.status, attempt === 3 ? 429 : 401);
  }
  assert.equal((await verifyOtp('admin', lockoutAdmin.phone, '222333')).status, 429);

  // Expired challenge
  await requestOtp('admin', expiredAdmin.phone);
  sqliteDatabase.prepare('UPDATE staff_auth_challenges SET expires_at = 0 WHERE phone = ?').run(expiredAdmin.phone);
  assert.equal((await verifyOtp('admin', expiredAdmin.phone, '222333')).status, 401);

  // Admin OTP cannot log in using Lab OTP, must use Admin OTP
  const adminOtpPayload = await requestOtp('admin', admin.phone);
  assert.equal(Object.hasOwn(adminOtpPayload, 'code'), false);
  assert.equal(Object.hasOwn(adminOtpPayload, 'developmentOtp'), false);
  assert.equal((await verifyOtp('admin', admin.phone, '444555')).status, 401);

  const adminLogin = await verifyOtp('admin', admin.phone, '222333');
  assert.equal(adminLogin.status, 200);
  const adminSession = await adminLogin.json();
  assert.equal(adminSession.user.role, 'Admin');
  assert.equal(adminSession.user.phone, admin.phone);
  assert.ok(adminSession.token.startsWith('zm_stf_'));
  assert.notEqual(adminSession.token.split('.').length, 3);
  assert.equal((await request('/api/v1/admin/dashboard', { token: adminSession.token })).status, 200);
  const restoredSession = await request('/api/v1/auth/session', { token: adminSession.token });
  assert.equal(restoredSession.status, 200);
  assert.equal((await restoredSession.json()).user.role, 'Admin');

  // Lab Executive OTP works separately and isolates from admin endpoints
  await requestOtp('lab', labExecutive.phone);
  assert.equal((await verifyOtp('lab', labExecutive.phone, '222333')).status, 401);
  const labLogin = await verifyOtp('lab', labExecutive.phone, '444555');
  assert.equal(labLogin.status, 200);
  const labSession = await labLogin.json();
  assert.equal(labSession.user.role, 'Lab Executive');
  assert.equal((await request('/api/v1/lab-executives', { token: labSession.token })).status, 200);
  assert.equal((await request('/api/v1/admin/dashboard', { token: labSession.token })).status, 403);

  const logout = await request('/api/v1/auth/logout', { method: 'POST', token: labSession.token });
  assert.equal(logout.status, 200);
  assert.equal((await request('/api/v1/auth/session', { token: labSession.token })).status, 401);

  sqliteDatabase.prepare('UPDATE auth_sessions SET expires_at = 0 WHERE jti = ?').run(adminSession.user.jti);
  assert.equal((await request('/api/v1/auth/session', { token: adminSession.token })).status, 401);

  // Disabled in strict production without OTP_TEST_MODE
  const previousNodeEnv = process.env.NODE_ENV;
  const previousOtpDevMode = process.env.OTP_DEV_MODE;
  const previousOtpTestMode = process.env.OTP_TEST_MODE;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.OTP_TEST_MODE;
    delete process.env.OTP_DEV_MODE;
    const productionRequest = await request('/api/v1/staff-auth/admin/request-otp', {
      method: 'POST', body: { phone: admin.phone },
    });
    assert.equal(productionRequest.status, 503);
    assert.equal((await verifyOtp('admin', admin.phone, '222333')).status, 503);

    // Direct portal-session allows accessing Admin and Lab dashboards without OTP while preserving RBAC
    const adminPortal = await request('/api/v1/staff-auth/admin/portal-session', { method: 'POST', body: {} });
    assert.equal(adminPortal.status, 200);
    const adminPortalSession = await adminPortal.json();
    assert.ok(adminPortalSession.token.startsWith('zm_stf_'));
    assert.equal(adminPortalSession.user.role, 'Admin');
    assert.equal((await request('/api/v1/admin/dashboard', { token: adminPortalSession.token })).status, 200);

    const labPortal = await request('/api/v1/staff-auth/lab/portal-session', { method: 'POST', body: {} });
    assert.equal(labPortal.status, 200);
    const labPortalSession = await labPortal.json();
    assert.ok(labPortalSession.token.startsWith('zm_stf_'));
    assert.equal(labPortalSession.user.role, 'Lab Executive');
    assert.equal((await request('/api/v1/lab-executives', { token: labPortalSession.token })).status, 200);
    assert.equal((await request('/api/v1/admin/dashboard', { token: labPortalSession.token })).status, 403);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previousNodeEnv;
    if (previousOtpDevMode === undefined) delete process.env.OTP_DEV_MODE; else process.env.OTP_DEV_MODE = previousOtpDevMode;
    if (previousOtpTestMode === undefined) delete process.env.OTP_TEST_MODE; else process.env.OTP_TEST_MODE = previousOtpTestMode;
  }
});
