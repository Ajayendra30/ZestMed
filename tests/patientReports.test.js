import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDirectory = mkdtempSync(join(tmpdir(), 'zestmed-patient-reports-'));
const databasePath = join(testDirectory, 'reports.sqlite');
const storagePath = join(testDirectory, 'uploads');
process.env.SQLITE_DATABASE_PATH = databasePath;
process.env.SQLITE_STORAGE_PATH = storagePath;

const { sqliteDatabase } = await import('../server/sqliteStore.js');
const { saveStorageFile } = await import('../server/sqliteStore.js');
const { default: app } = await import('../server/app.js');
const { canDownloadPatientReport, filterPatientReports, getPatientReportCounts } = await import('../src/utils/patientReports.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDirectory, { recursive: true, force: true });
});

const insertRow = (table, row) => {
  sqliteDatabase.prepare(`INSERT INTO "${table}" (record_id, data_json) VALUES (?, ?)`)
    .run(String(row.id), JSON.stringify(row));
};

const pdfDataUrl = (text) => `data:application/pdf;base64,${Buffer.from(`%PDF-1.4\n${text}\n%%EOF`).toString('base64')}`;

test('patient reports are sourced from owned SQLite records and files are served through authorized APIs', async (t) => {
  const patient = { id: 'patient-reports-owner', phone: '9112345678', role: 'Patient' };
  const otherPatient = { id: 'patient-reports-other', phone: '9223456789', role: 'Patient' };
  const profile = { id: patient.id, phone: patient.phone, full_name: 'Reports Test Patient', uhid: 'UHID-REPORTS-01', age: 39, gender: 'Female' };
  const otherProfile = { id: otherPatient.id, phone: otherPatient.phone, full_name: 'Another Patient' };
  insertRow('profiles', profile);
  insertRow('profiles', otherProfile);

  insertRow('test_bookings', {
    id: 'test-published-1', booking_number: 'RPT-LAB-1001', profile_id: profile.id, phone: profile.phone,
    patient_name: profile.full_name, test_name: 'Lipid Panel', collection_date: '2026-11-25', status: 'Report Published',
    is_published: true, report_data: [{ name: 'LDL', value: 'Record value', normalRange: 'Record range', unit: 'mg/dL', status: 'Normal' }],
    report_url: pdfDataUrl('Published diagnostic report'), report_file_name: 'Lipid_Panel.pdf', pathologist: 'Reporting Pathologist',
    lab_name: 'Assigned Diagnostic Lab', lab_location: 'Guwahati', created_at: '2026-11-20T10:00:00.000Z',
  });
  insertRow('test_bookings', {
    id: 'test-pending-1', booking_number: 'RPT-LAB-1002', profile_id: profile.id, phone: profile.phone,
    patient_name: profile.full_name, test_name: 'CBC', collection_date: '2026-10-20', status: 'Sample Collected',
    is_published: false, report_data: [], created_at: '2026-10-18T10:00:00.000Z',
  });
  insertRow('test_bookings', {
    id: 'test-published-summary', booking_number: 'RPT-LAB-SUMMARY', profile_id: profile.id, phone: profile.phone,
    patient_name: profile.full_name, test_name: 'Metabolic Panel', collection_date: '2026-11-22', status: 'Report Published',
    is_published: true, report_data: [{ name: 'Glucose', value: 'Record value 92', normalRange: '70-99', unit: 'mg/dL', status: 'Normal' }],
    pathologist: 'Reporting Pathologist', lab_name: 'Assigned Diagnostic Lab', created_at: '2026-11-21T10:00:00.000Z',
  });

  const wellnessFile = Buffer.from('%PDF-1.4\nPublished wellness report\n%%EOF');
  const stored = saveStorageFile({
    bucket: 'lab-tests', path: 'reports/RPT-WEL-1001/Wellness_Report.pdf', contentType: 'application/pdf',
    data: wellnessFile.toString('base64'), upsert: false,
  }, { id: 'lab-report-user', role: 'Lab Executive' });
  insertRow('wellness_bookings', {
    id: 'wellness-published-1', booking_number: 'RPT-WEL-1001', profile_id: profile.id, phone: profile.phone,
    patient_name: profile.full_name, package_name: 'Wellness Health Package', booking_date: '2025-12-20', status: 'Report Published',
    is_published: true, report_data: [{ name: 'Marker', value: 'Stored result', status: 'Abnormal' }],
    report_url: `storage://lab-tests/${stored.path}`, report_file_name: 'Wellness_Report.pdf', pathologist: 'Reporting Pathologist',
    lab_name: 'Assigned Wellness Lab', created_at: '2025-12-19T10:00:00.000Z',
  });
  insertRow('test_bookings', {
    id: 'other-patient-report', booking_number: 'RPT-OTHER-2001', profile_id: otherProfile.id, phone: otherProfile.phone,
    patient_name: otherProfile.full_name, test_name: 'Private Test', collection_date: '2026-11-25', status: 'Report Published',
    is_published: true, report_url: pdfDataUrl('Private patient report'), report_file_name: 'Private.pdf',
  });

  const prevTestMode = process.env.OTP_TEST_MODE;
  const prevPatientOtp = process.env.PATIENT_TEST_OTP;
  process.env.OTP_TEST_MODE = 'true';
  process.env.PATIENT_TEST_OTP = '123456';
  t.after(() => {
    if (prevTestMode === undefined) delete process.env.OTP_TEST_MODE; else process.env.OTP_TEST_MODE = prevTestMode;
    if (prevPatientOtp === undefined) delete process.env.PATIENT_TEST_OTP; else process.env.PATIENT_TEST_OTP = prevPatientOtp;
  });

  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const tokenFor = async (user) => {
    const phone = user.phone;
    const requestOtp = await fetch(`${baseUrl}/api/v1/patient-auth/request-otp`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }),
    });
    assert.equal(requestOtp.status, 202);
    const verification = await fetch(`${baseUrl}/api/v1/patient-auth/verify-otp`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, otp: '123456' }),
    });
    assert.equal(verification.status, 200);
    return (await verification.json()).token;
  };
  const patientToken = await tokenFor(patient);
  const otherPatientToken = await tokenFor(otherPatient);
  const unregisteredPatientToken = await tokenFor({ phone: '9334567890' });
  const request = (path, token = patientToken) => fetch(`${baseUrl}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  const unauthorized = await request('/api/v1/patient/reports', null);
  assert.equal(unauthorized.status, 401);

  const response = await request('/api/v1/patient/reports');
  assert.equal(response.status, 200);
  const payload = (await response.json()).data;
  assert.equal(payload.reports.length, 4);
  assert.deepEqual(payload.counts, { total: 4, completed: 3, pending: 1, actionRequired: 1 });
  assert.equal(payload.labPartner.name, 'Assigned Diagnostic Lab');
  assert.ok(payload.reports.some((row) => row.testName === 'CBC' && row.status === 'Pending'));
  assert.ok(payload.reports.some((row) => row.category === 'wellness_package' && row.status === 'Action Required'));
  const generatedSummary = payload.reports.find((row) => row.bookingId === 'RPT-LAB-SUMMARY');
  assert.equal(generatedSummary.fileAvailable, true);
  assert.equal(generatedSummary.fileSource, 'results_summary');
  assert.match(generatedSummary.reportFileName, /RPT-LAB-SUMMARY_Results_Summary\.pdf/);
  assert.ok(payload.reports.every((row) => !('reportUrl' in row) && !('report_url' in row)));
  assert.ok(payload.reports.every((row) => row.bookingId !== 'RPT-OTHER-2001'));

  const ownedDataUrlFile = await request('/api/v1/patient/reports/diagnostic%3ARPT-LAB-1001/file?download=1');
  assert.equal(ownedDataUrlFile.status, 200);
  assert.match(ownedDataUrlFile.headers.get('content-type'), /application\/pdf/);
  assert.match(ownedDataUrlFile.headers.get('content-disposition'), /Lipid_Panel\.pdf/);
  assert.match(await ownedDataUrlFile.text(), /^%PDF-1\.4/);

  const ownedStoredFile = await request('/api/v1/patient/reports/wellness_package%3ARPT-WEL-1001/file');
  assert.equal(ownedStoredFile.status, 200);
  assert.match(await ownedStoredFile.text(), /^%PDF-1\.4/);

  const ownedGeneratedSummary = await request('/api/v1/patient/reports/diagnostic%3ARPT-LAB-SUMMARY/file?download=1');
  assert.equal(ownedGeneratedSummary.status, 200);
  assert.match(ownedGeneratedSummary.headers.get('content-type'), /application\/pdf/);
  assert.match(ownedGeneratedSummary.headers.get('content-disposition'), /RPT-LAB-SUMMARY_Results_Summary\.pdf/);
  const generatedPdf = await ownedGeneratedSummary.text();
  assert.match(generatedPdf, /^%PDF-1\.4/);
  const xrefOffset = Number(/startxref\n(\d+)/.exec(generatedPdf)?.[1]);
  assert.equal(generatedPdf.slice(xrefOffset, xrefOffset + 4), 'xref');
  assert.match(generatedPdf, /Record value 92/);
  assert.match(generatedPdf, /not a replacement for an original signed laboratory document/i);

  const otherPatientFile = await request('/api/v1/patient/reports/diagnostic%3ARPT-LAB-1001/file', otherPatientToken);
  assert.equal(otherPatientFile.status, 404);
  const otherPatientSummaryFile = await request('/api/v1/patient/reports/diagnostic%3ARPT-LAB-SUMMARY/file', otherPatientToken);
  assert.equal(otherPatientSummaryFile.status, 404);
  const otherPatientList = await request('/api/v1/patient/reports', otherPatientToken);
  assert.equal((await otherPatientList.json()).data.reports.length, 1);
  const otherPatientArchive = await request('/api/v1/patient/reports/archive', otherPatientToken);
  assert.equal(otherPatientArchive.status, 200);
  assert.equal(otherPatientArchive.headers.get('x-report-count'), '1');
  const invalidPatient = await request('/api/v1/patient/reports', unregisteredPatientToken);
  assert.equal(invalidPatient.status, 403);

  const forgedPatientToken = Buffer.from(JSON.stringify({ id: profile.id, phone: profile.phone, role: 'Patient' })).toString('base64');
  const forgedAccess = await request('/api/v1/patient/reports', forgedPatientToken);
  assert.equal(forgedAccess.status, 403);

  const publicStorageAccess = await fetch(`${baseUrl}/api/storage/file?bucket=lab-tests&path=${encodeURIComponent(stored.path)}`);
  assert.equal(publicStorageAccess.status, 403);

  const pendingFileAttempt = await request('/api/v1/patient/reports/diagnostic%3ARPT-LAB-1002/file?download=1');
  assert.equal(pendingFileAttempt.status, 409);

  const archiveResponse = await request('/api/v1/patient/reports/archive');
  assert.equal(archiveResponse.status, 200);
  assert.match(archiveResponse.headers.get('content-type'), /application\/zip/);
  assert.equal(archiveResponse.headers.get('x-report-count'), '3');
  const archive = Buffer.from(await archiveResponse.arrayBuffer());
  assert.equal(archive.readUInt32LE(0), 0x04034b50);
  assert.ok(archive.includes(Buffer.from('Lipid_Panel.pdf')));
  assert.ok(archive.includes(Buffer.from('Wellness_Report.pdf')));
  assert.ok(archive.includes(Buffer.from('RPT-LAB-SUMMARY_Results_Summary.pdf')));
});

test('report status, search, and date filters match live report records', () => {
  const reports = [
    { id: 'diagnostic:RPT-LAB-1001', bookingId: 'RPT-LAB-1001', labId: 'RPT-LAB-1001', testName: 'Lipid Panel', date: '2026-11-25', status: 'Completed', isPublished: true },
    { id: 'diagnostic:RPT-LAB-1002', bookingId: 'RPT-LAB-1002', labId: 'RPT-LAB-1002', testName: 'CBC', date: '2026-10-20', status: 'Pending', isPublished: false },
    { id: 'wellness_package:RPT-WEL-1001', bookingId: 'RPT-WEL-1001', labId: 'RPT-WEL-1001', testName: 'Wellness Health Package', date: '2025-12-20', status: 'Action Required', isPublished: true },
  ];
  const now = new Date('2026-11-30T12:00:00.000Z');
  assert.equal(filterPatientReports(reports, { status: 'all', now }).length, 3);
  assert.deepEqual(filterPatientReports(reports, { status: 'completed', now }).map((row) => row.bookingId), ['RPT-LAB-1001']);
  assert.deepEqual(filterPatientReports(reports, { status: 'pending', now }).map((row) => row.bookingId), ['RPT-LAB-1002']);
  assert.deepEqual(filterPatientReports(reports, { status: 'action_required', now }).map((row) => row.bookingId), ['RPT-WEL-1001']);
  assert.deepEqual(filterPatientReports(reports, { query: 'LIPID', now }).map((row) => row.bookingId), ['RPT-LAB-1001']);
  assert.deepEqual(filterPatientReports(reports, { query: 'RPT-WEL-1001', now }).map((row) => row.bookingId), ['RPT-WEL-1001']);
  assert.deepEqual(filterPatientReports(reports, { range: 'last30days', now }).map((row) => row.bookingId), ['RPT-LAB-1001']);
  assert.deepEqual(filterPatientReports(reports, { range: 'month', now }).map((row) => row.bookingId), ['RPT-LAB-1001']);
  assert.deepEqual(filterPatientReports(reports, { range: 'year', now }).map((row) => row.bookingId), ['RPT-LAB-1001', 'RPT-LAB-1002']);
  assert.deepEqual(filterPatientReports(reports, { range: 'all', now }).map((row) => row.bookingId), ['RPT-LAB-1001', 'RPT-LAB-1002', 'RPT-WEL-1001']);
  assert.deepEqual(getPatientReportCounts(reports), { total: 3, completed: 2, pending: 1, actionRequired: 1, completedFilter: 1 });
  assert.equal(canDownloadPatientReport({ isPublished: true, fileAvailable: true }), true);
  assert.equal(canDownloadPatientReport({ isPublished: false, fileAvailable: true }), false);
  assert.equal(canDownloadPatientReport({ isPublished: true, fileAvailable: false }), false);
  assert.equal(canDownloadPatientReport(null), false);
});
