import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDirectory = mkdtempSync(join(tmpdir(), 'zestmed-lab-workflow-'));
process.env.SQLITE_DATABASE_PATH = join(testDirectory, 'lab-workflow.sqlite');
process.env.SQLITE_STORAGE_PATH = join(testDirectory, 'uploads');
process.env.JWT_SECRET = 'lab-workflow-integration-test-secret-at-least-32';

const { sqliteDatabase } = await import('../server/sqliteStore.js');
const { default: app } = await import('../server/app.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDirectory, { recursive: true, force: true });
});

const insertRow = (table, row) => {
  sqliteDatabase
    .prepare(`INSERT INTO "${table}" (record_id, data_json) VALUES (?, ?)`)
    .run(String(row.id), JSON.stringify(row));
};

const pdfDataUrl = (label) =>
  `data:application/pdf;base64,${Buffer.from(`%PDF-1.4\n${label}\n%%EOF`).toString('base64')}`;

test('lab executive booking approval, sample collection, report publish, notifications, and report file access work end-to-end', async (t) => {
  const prevTestMode = process.env.OTP_TEST_MODE;
  const prevPatientOtp = process.env.PATIENT_TEST_OTP;
  const prevLabOtp = process.env.LAB_TEST_OTP;
  process.env.OTP_TEST_MODE = 'true';
  process.env.PATIENT_TEST_OTP = '123456';
  process.env.LAB_TEST_OTP = '444555';
  t.after(() => {
    if (prevTestMode === undefined) delete process.env.OTP_TEST_MODE;
    else process.env.OTP_TEST_MODE = prevTestMode;
    if (prevPatientOtp === undefined) delete process.env.PATIENT_TEST_OTP;
    else process.env.PATIENT_TEST_OTP = prevPatientOtp;
    if (prevLabOtp === undefined) delete process.env.LAB_TEST_OTP;
    else process.env.LAB_TEST_OTP = prevLabOtp;
  });

  const patientProfile = {
    id: 'patient-lab-wf-1',
    full_name: 'Lab Workflow Patient',
    phone: '9888777666',
    role: 'Patient',
    status: 'Active',
  };
  const labExecutive = {
    id: 'lab-exec-wf-1',
    employee_id: 'ZM-LAB-901',
    full_name: 'Aarav Sarma',
    phone: '7878686858',
    role: 'Lab Executive',
    status: 'Active',
  };
  insertRow('profiles', patientProfile);
  insertRow('lab_executives', labExecutive);

  insertRow('test_bookings', {
    id: 'LAB-BK-101',
    booking_number: 'LAB-BK-101',
    profile_id: patientProfile.id,
    patient_name: patientProfile.full_name,
    phone: patientProfile.phone,
    test_name: 'Complete Blood Count (CBC)',
    sample_type: 'Home Sample Collection',
    collection_date: '2026-12-03',
    collection_slot: '08:00 AM - 09:00 AM',
    collection_address: 'Dispur, Guwahati',
    status: 'Pending Approval',
    created_at: '2026-12-02T09:00:00.000Z',
  });

  insertRow('wellness_bookings', {
    id: 'WP-BK-202',
    booking_number: 'WP-BK-202',
    profile_id: patientProfile.id,
    patient_name: patientProfile.full_name,
    phone: patientProfile.phone,
    package_name: 'Assam Comprehensive Executive Checkup',
    sample_type: 'Home Sample Collection',
    booking_date: '2026-12-03',
    preferred_slot: '09:30 AM - 10:30 AM',
    address: 'Beltola, Guwahati',
    status: 'Pending Approval',
    created_at: '2026-12-02T09:05:00.000Z',
  });

  insertRow('notifications', {
    id: 'notif-wp-initial-202',
    category: 'Wellness Package',
    linkType: 'wellness',
    actionText: 'Booking #WP-BK-202 Pending Approval',
    desc: 'New wellness booking waiting for review',
    refId: 'WP-BK-202',
    targetDashboards: ['admin', 'patient'],
    created_at: '2026-12-02T09:06:00.000Z',
  });

  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))));
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // Login Lab Executive and Patient
  const labReqOtp = await fetch(`${baseUrl}/api/v1/staff-auth/lab/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: labExecutive.phone }),
  });
  assert.equal(labReqOtp.status, 202);
  const labVerifyOtp = await fetch(`${baseUrl}/api/v1/staff-auth/lab/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: labExecutive.phone, otp: '444555' }),
  });
  assert.equal(labVerifyOtp.status, 200);
  const { token: labToken } = await labVerifyOtp.json();
  assert.ok(labToken);

  const patReqOtp = await fetch(`${baseUrl}/api/v1/patient-auth/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: patientProfile.phone }),
  });
  assert.equal(patReqOtp.status, 202);
  const patVerifyOtp = await fetch(`${baseUrl}/api/v1/patient-auth/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: patientProfile.phone, otp: '123456' }),
  });
  assert.equal(patVerifyOtp.status, 200);
  const { token: patientToken } = await patVerifyOtp.json();
  assert.ok(patientToken);

  const api = (path, token = labToken, options = {}) =>
    fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        ...(options.headers || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });

  const queryDb = (payload, token = labToken) =>
    api('/api/database/query', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });

  // 1. Lab Executive sees both test & wellness bookings plus wellness notifications
  const labTestsRes = await queryDb({ table: 'test_bookings', operation: 'select' });
  assert.equal(labTestsRes.status, 200);
  const labTestsData = await labTestsRes.json();
  assert.ok(labTestsData.data.some((b) => b.booking_number === 'LAB-BK-101'));

  const wellnessRes = await queryDb({ table: 'wellness_bookings', operation: 'select' });
  assert.equal(wellnessRes.status, 200);
  const wellnessData = await wellnessRes.json();
  assert.ok(wellnessData.data.some((b) => b.booking_number === 'WP-BK-202'));

  const labNotifRes = await api('/api/notifications?dashboard=lab');
  assert.equal(labNotifRes.status, 200);
  const labNotifData = await labNotifRes.json();
  assert.ok(labNotifData.notifications.some((n) => n.refId === 'WP-BK-202'));

  // 2. Approve lab test booking -> creates persisted patient notification without ReferenceError
  const approveRes = await api('/api/bookings/lab/LAB-BK-101/review', labToken, {
    method: 'PATCH',
    body: JSON.stringify({ decision: 'approve' }),
  });
  assert.equal(approveRes.status, 200);
  const approveBody = await approveRes.json();
  assert.equal(approveBody.booking.status, 'Approved');
  assert.equal(approveBody.notificationSent, true);
  assert.match(approveBody.notification.id, /^booking-review-/);

  // Patient sees approved booking and persisted notification
  const patBookingsRes = await queryDb({ table: 'test_bookings', operation: 'select' }, patientToken);
  assert.equal(patBookingsRes.status, 200);
  const patBookingsData = await patBookingsRes.json();
  assert.equal(patBookingsData.data.find((b) => b.booking_number === 'LAB-BK-101')?.status, 'Approved');

  const patNotifRes = await api(`/api/notifications?phone=${patientProfile.phone}`, patientToken);
  assert.equal(patNotifRes.status, 200);
  const patNotifs = await patNotifRes.json();
  assert.ok(patNotifs.notifications.some((n) => n.refId === 'LAB-BK-101' && n.status === 'Approved'));

  // 3. Reject wellness booking -> status updates and patient receives rejection notification
  const rejectRes = await api('/api/bookings/wellness/WP-BK-202/review', labToken, {
    method: 'PATCH',
    body: JSON.stringify({ decision: 'reject' }),
  });
  assert.equal(rejectRes.status, 200);
  const rejectBody = await rejectRes.json();
  assert.equal(rejectBody.booking.status, 'Rejected');
  assert.equal(rejectBody.notificationSent, true);

  const patWellnessRes = await queryDb({ table: 'wellness_bookings', operation: 'select' }, patientToken);
  assert.equal(patWellnessRes.status, 200);
  const patWellnessData = await patWellnessRes.json();
  assert.equal(patWellnessData.data.find((b) => b.booking_number === 'WP-BK-202')?.status, 'Rejected');

  // 4. Sample collection -> Testing -> Publish report
  const collectRes = await queryDb({
    table: 'test_bookings',
    operation: 'update',
    filters: [{ column: 'booking_number', operator: 'eq', value: 'LAB-BK-101' }],
    values: {
      status: 'Sample Collected',
      collection_barcode: 'AS-BC-781005-9123',
      transit_box_id: 'BOX-GUW-01',
    },
  });
  assert.equal(collectRes.status, 200);

  const publishRes = await queryDb({
    table: 'test_bookings',
    operation: 'update',
    filters: [{ column: 'booking_number', operator: 'eq', value: 'LAB-BK-101' }],
    values: {
      status: 'Report Published',
      is_published: true,
      pathologist: 'Dr. Ananya Kalita',
      report_file_name: 'CBC_LAB-BK-101.pdf',
      report_url: pdfDataUrl('CBC Official Report'),
      report_data: [{ name: 'Hemoglobin', value: '14.2', unit: 'g/dL', normalRange: '13.0-17.0', status: 'Normal' }],
    },
  });
  assert.equal(publishRes.status, 200);

  // 5. Role-scoped report file endpoints: Lab staff uses /api/v1/lab/reports/:id/file, Patient uses /api/v1/patient/reports/:id/file
  const labFileRes = await api('/api/v1/lab/reports/LAB-BK-101/file?download=1', labToken);
  assert.equal(labFileRes.status, 200);
  assert.match(labFileRes.headers.get('content-type'), /application\/pdf/);
  assert.match(labFileRes.headers.get('content-disposition'), /CBC_LAB-BK-101\.pdf/);
  assert.match(await labFileRes.text(), /^%PDF-1\.4/);

  const labBlockedFromPatientRoute = await api('/api/v1/patient/reports/diagnostic%3ALAB-BK-101/file', labToken);
  assert.equal(labBlockedFromPatientRoute.status, 403);

  const patientBlockedFromLabRoute = await api('/api/v1/lab/reports/LAB-BK-101/file', patientToken);
  assert.equal(patientBlockedFromLabRoute.status, 403);

  const patientFileRes = await api('/api/v1/patient/reports/diagnostic%3ALAB-BK-101/file', patientToken);
  assert.equal(patientFileRes.status, 200);
  assert.match(await patientFileRes.text(), /^%PDF-1\.4/);
});
