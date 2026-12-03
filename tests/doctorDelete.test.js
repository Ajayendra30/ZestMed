import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDir = mkdtempSync(join(tmpdir(), 'zestmed-doctor-delete-'));
process.env.SQLITE_DATABASE_PATH = join(testDir, 'doctors.sqlite');
process.env.SQLITE_STORAGE_PATH = join(testDir, 'uploads');

const { sqliteDatabase } = await import('../server/sqliteStore.js');
const { default: app } = await import('../server/app.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDir, { recursive: true, force: true });
});

const insertRow = (table, row) => {
  sqliteDatabase.prepare(`INSERT INTO "${table}" (record_id, data_json) VALUES (?, ?)`)
    .run(String(row.id), JSON.stringify(row));
};

test('admin can permanently delete a doctor while preserving other doctors and historical bookings', async (t) => {
  insertRow('profiles', { id: 'doc-del-admin', phone: '9000000001', full_name: 'Admin User', role: 'Admin' });
  insertRow('profiles', { id: 'doc-del-patient', phone: '9000000002', full_name: 'Patient User', role: 'Patient' });

  insertRow('doctors', {
    id: 'doc-target',
    name: 'Dr. Target Removal',
    specialty: 'Cardiology',
    qualification: 'MBBS, MD',
    experience: '10 Years',
    hospital: 'ZESTMED Polyclinic',
    opd_days: 'Mon - Fri',
    opd_time: '09:00 AM - 01:00 PM',
    fee: 800,
    mrp: 1000,
    discount_percentage: 20,
    is_active: true,
    is_available: true,
  });

  insertRow('doctors', {
    id: 'doc-keep',
    name: 'Dr. Retained Specialist',
    specialty: 'Orthopedics',
    qualification: 'MBBS, MS',
    experience: '12 Years',
    hospital: 'ZESTMED Polyclinic',
    opd_days: 'Mon - Sat',
    opd_time: '10:00 AM - 04:00 PM',
    fee: 900,
    mrp: 1125,
    discount_percentage: 20,
    is_active: true,
    is_available: true,
  });

  insertRow('doctor_appointments', {
    id: 'appt-preserve-1',
    appointment_number: 'ZM-DOC-KEEP-1',
    doctor_id: 'doc-target',
    doctor_name: 'Dr. Target Removal',
    phone: '9000000002',
    patient_name: 'Patient User',
    appointment_date: '2026-11-15',
    appointment_time: '10:00 AM',
    status: 'Completed',
  });

  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))));
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const tokenHeader = (user) => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${Buffer.from(JSON.stringify(user)).toString('base64')}`,
  });

  const prevTestMode = process.env.OTP_TEST_MODE;
  const prevAdminOtp = process.env.STAFF_TEST_OTP;
  const prevPatientOtp = process.env.PATIENT_TEST_OTP;
  process.env.OTP_TEST_MODE = 'true';
  process.env.STAFF_TEST_OTP = '654321';
  process.env.PATIENT_TEST_OTP = '123456';
  t.after(() => {
    if (prevTestMode === undefined) delete process.env.OTP_TEST_MODE; else process.env.OTP_TEST_MODE = prevTestMode;
    if (prevAdminOtp === undefined) delete process.env.STAFF_TEST_OTP; else process.env.STAFF_TEST_OTP = prevAdminOtp;
    if (prevPatientOtp === undefined) delete process.env.PATIENT_TEST_OTP; else process.env.PATIENT_TEST_OTP = prevPatientOtp;
  });

  const loginStaff = async (phone, role) => {
    await fetch(`${baseUrl}/api/v1/staff-auth/${role}/request-otp`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }),
    });
    const res = await fetch(`${baseUrl}/api/v1/staff-auth/${role}/verify-otp`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, otp: '654321' }),
    });
    return (await res.json()).token;
  };

  const loginPatient = async (phone) => {
    await fetch(`${baseUrl}/api/v1/patient-auth/request-otp`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }),
    });
    const res = await fetch(`${baseUrl}/api/v1/patient-auth/verify-otp`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, otp: '123456' }),
    });
    return (await res.json()).token;
  };

  const adminToken = await loginStaff('9000000001', 'admin');
  const patientToken = await loginPatient('9000000002');
  assert.ok(adminToken);
  assert.ok(patientToken);

  // Unauthenticated and non-admin callers must be rejected
  const unauthDel = await fetch(`${baseUrl}/api/v1/doctors/doc-target?permanent=true`, { method: 'DELETE' });
  assert.equal(unauthDel.status, 401);

  const patientDel = await fetch(`${baseUrl}/api/v1/doctors/doc-target?permanent=true`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${patientToken}` },
  });
  assert.equal(patientDel.status, 403);

  // Forged token must also be rejected
  const forgedDel = await fetch(`${baseUrl}/api/v1/doctors/doc-target?permanent=true`, {
    method: 'DELETE',
    headers: tokenHeader({ id: 'doc-del-admin', phone: '9000000001', role: 'Admin' }),
  });
  assert.equal(forgedDel.status, 403);

  // Admin delete removes only target doctor from SQLite
  const adminDel = await fetch(`${baseUrl}/api/v1/doctors/doc-target?permanent=true`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminDel.status, 200);
  const delBody = await adminDel.json();
  assert.equal(delBody.deleted, true);
  assert.equal(delBody.permanent, true);

  // Deleted doctor is absent from GET /api/v1/doctors and SQLite table; other doctor remains
  const listRes = await fetch(`${baseUrl}/api/v1/doctors`);
  assert.equal(listRes.status, 200);
  const listData = (await listRes.json()).data;
  assert.equal(listData.some((d) => d.id === 'doc-target'), false);
  assert.equal(listData.some((d) => d.id === 'doc-keep'), true);

  // Second delete attempt returns 404
  const secondDel = await fetch(`${baseUrl}/api/v1/doctors/doc-target?permanent=true`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(secondDel.status, 404);

  // Historical booking record remains untouched
  const apptRows = sqliteDatabase.prepare('SELECT data_json FROM "doctor_appointments"').all().map((r) => JSON.parse(r.data_json));
  assert.ok(apptRows.some((a) => a.appointment_number === 'ZM-DOC-KEEP-1'));

  // Patient cannot book deleted doctor
  const bookDeleted = await fetch(`${baseUrl}/api/bookings/doctor`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
    body: JSON.stringify({ doctorId: 'doc-target', doctorName: 'Dr. Target Removal', date: '2027-02-01', time: '10:00 AM', fee: 800 }),
  });
  assert.equal(bookDeleted.status, 409);
});
