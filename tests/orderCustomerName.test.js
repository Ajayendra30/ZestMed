import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDirectory = mkdtempSync(join(tmpdir(), 'zestmed-order-customer-'));
process.env.SQLITE_DATABASE_PATH = join(testDirectory, 'order-customer.sqlite');
process.env.SQLITE_STORAGE_PATH = join(testDirectory, 'uploads');
process.env.JWT_SECRET = 'order-customer-integration-test-secret-at-least-32';

const { sqliteDatabase } = await import('../server/sqliteStore.js');
const { default: app } = await import('../server/app.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDirectory, { recursive: true, force: true });
});

test('medicine orders persist linked registered patient name and resolve account name dynamically', async (t) => {
  const prevTestMode = process.env.OTP_TEST_MODE;
  const prevPatientOtp = process.env.PATIENT_TEST_OTP;
  const prevAdminOtp = process.env.ADMIN_TEST_OTP;
  process.env.OTP_TEST_MODE = 'true';
  process.env.PATIENT_TEST_OTP = '123456';
  process.env.ADMIN_TEST_OTP = '222333';
  t.after(() => {
    if (prevTestMode === undefined) delete process.env.OTP_TEST_MODE;
    else process.env.OTP_TEST_MODE = prevTestMode;
    if (prevPatientOtp === undefined) delete process.env.PATIENT_TEST_OTP;
    else process.env.PATIENT_TEST_OTP = prevPatientOtp;
    if (prevAdminOtp === undefined) delete process.env.ADMIN_TEST_OTP;
    else process.env.ADMIN_TEST_OTP = prevAdminOtp;
  });

  const patientPhone = '9527272727';
  const patientProfile = {
    id: 'patient-watson-1',
    full_name: 'Watson',
    phone: patientPhone,
    role: 'Patient',
    status: 'Active',
  };
  const adminProfile = {
    id: 'admin-orders-1',
    full_name: 'Admin User',
    phone: '9898989898',
    role: 'Admin',
    status: 'Active',
  };
  sqliteDatabase.prepare('INSERT INTO profiles (record_id, data_json) VALUES (?, ?)').run(patientProfile.id, JSON.stringify(patientProfile));
  sqliteDatabase.prepare('INSERT INTO profiles (record_id, data_json) VALUES (?, ?)').run(adminProfile.id, JSON.stringify(adminProfile));

  // Existing historical order linked to patient profile/phone without explicit customer_name
  sqliteDatabase.prepare('INSERT INTO orders (record_id, data_json) VALUES (?, ?)').run(
    'ZM-ORD-HIST-1',
    JSON.stringify({
      id: 'ZM-ORD-HIST-1',
      order_number: 'ZM-ORD-HIST-1',
      profile_id: patientProfile.id,
      phone: patientPhone,
      patient_name: 'Customer',
      items: 'Disprin Tablet x 1',
      total_amount: 28,
      order_status: 'Processing',
      created_at: '2026-12-02T10:00:00.000Z',
    })
  );

  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))));
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // Authenticate patient
  const patReq = await fetch(`${baseUrl}/api/v1/patient-auth/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: patientPhone }),
  });
  assert.equal(patReq.status, 202);
  const patVer = await fetch(`${baseUrl}/api/v1/patient-auth/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: patientPhone, otp: '123456' }),
  });
  assert.equal(patVer.status, 200);
  const { token: patientToken } = await patVer.json();

  // Create medicine order with generic 'Self' name in payload -> backend resolves 'Watson' from registered profile
  const createRes = await fetch(`${baseUrl}/api/orders/medicine`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
    body: JSON.stringify({
      patientName: 'Self',
      delivery_address: 'Guwahati, Assam',
      subtotal: 84,
      total_amount: 84,
      payment_method: 'Razorpay',
      items: [{ id: 'med-1', name: 'Crocin 500 mg Tablet', quantity: 1, price: 84 }],
    }),
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.equal(created.order.patient_name, 'Watson');
  assert.equal(created.order.profile_id, patientProfile.id);

  // Admin queries orders & profiles -> both linked historical order & new order resolve to registered 'Watson'
  const admReq = await fetch(`${baseUrl}/api/v1/staff-auth/admin/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: adminProfile.phone }),
  });
  assert.equal(admReq.status, 202);
  const admVer = await fetch(`${baseUrl}/api/v1/staff-auth/admin/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: adminProfile.phone, otp: '222333' }),
  });
  assert.equal(admVer.status, 200);
  const { token: adminToken } = await admVer.json();

  const ordersRes = await fetch(`${baseUrl}/api/database/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ table: 'orders', operation: 'select' }),
  });
  assert.equal(ordersRes.status, 200);
  const ordersData = await ordersRes.json();

  const profilesRes = await fetch(`${baseUrl}/api/database/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ table: 'profiles', operation: 'select' }),
  });
  assert.equal(profilesRes.status, 200);
  const profilesData = await profilesRes.json();

  const profileById = new Map(profilesData.data.map((p) => [String(p.id), p.full_name || p.name]));
  for (const order of ordersData.data) {
    assert.equal(profileById.get(String(order.profile_id)), 'Watson');
  }
});
