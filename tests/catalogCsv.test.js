import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildCatalogExportCsv,
  buildCatalogSampleBatchCsv,
  buildCatalogTemplateCsv,
  parseCatalogCsvImport,
} from '../src/utils/catalogCsv.js';

const testDirectory = mkdtempSync(join(tmpdir(), 'zestmed-catalog-csv-'));
process.env.SQLITE_DATABASE_PATH = join(testDirectory, 'catalog-csv.sqlite');
process.env.SQLITE_STORAGE_PATH = join(testDirectory, 'uploads');
process.env.JWT_SECRET = 'catalog-csv-integration-test-secret-at-least-32';

const { sqliteDatabase } = await import('../server/sqliteStore.js');
const { default: app } = await import('../server/app.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDirectory, { recursive: true, force: true });
});

test('all four catalog CSV sections export, validate, detect duplicates, and round-trip re-import', () => {
  const datasets = {
    doctors: [
      {
        id: 'doc-1',
        name: 'Dr. Ritu Saikia',
        specialty: 'Cardiology',
        qualification: 'MBBS, MD, DM',
        experience: '14 Years',
        fee: 900,
        hospital: 'ZESTMED Heart Center Dispur',
        opd_days: 'Mon - Fri',
        opd_time: '10:00 AM - 04:00 PM',
        available_slots: ['10:00 AM', '11:30 AM', '03:00 PM'],
        phone: '+91 9864011122',
        email: 'ritu@zestmed.in',
        consultation_modes: ['Clinic Visit', 'Video Consult'],
        bio: 'Senior cardiologist.',
        is_available: true,
      },
    ],
    surgery: [
      {
        id: 'surg-1',
        name: 'Knee Arthroscopy Package',
        category: 'Orthopedics',
        description: 'Keyhole ligament repair with post-op rehab consultation.',
        included_services: ['Surgeon Fee', 'OT Charges', 'Room Rent'],
        price: 55000,
        mrp: 68000,
        discount_percentage: 19,
        hospital: 'Dispur Surgical Hub',
        duration: '2 Days',
        availability: 'Mon - Sat',
        is_available: true,
      },
    ],
    wellness: [
      {
        id: 'well-1',
        name: 'Comprehensive Executive Checkup',
        category: 'Preventive Care',
        description: 'Complete preventive health profile for working professionals.',
        included_services: ['CBC', 'Lipid Profile', 'Liver Panel', 'Thyroid TSH'],
        price: 1999,
        mrp: 2999,
        discount_percentage: 33,
        total_tests_count: 64,
        turnaround_time: 'Same Day',
        availability: 'Daily Morning',
        is_available: true,
      },
    ],
    physiotherapy: [
      {
        id: 'physio-1',
        name: 'Lumbar Spine Decompression Session',
        category: 'Spine Care',
        description: 'Targeted manual therapy and traction for lower back disc pain.',
        treatment_details: 'IFT + Ultrasound + Core Stabilization',
        session_duration: '45 Mins',
        price: 800,
        mrp: 1000,
        discount_percentage: 20,
        therapist_name: 'Dr. Barnali Gogoi (PT)',
        therapist_qualification: 'MPT Spine',
        therapist_experience: '8 Years',
        availability: 'Mon - Sat 08 AM - 07 PM',
        hospital: 'Guwahati Home & Clinic',
        is_available: true,
      },
    ],
  };

  for (const [kind, existing] of Object.entries(datasets)) {
    const csv = buildCatalogExportCsv(kind, existing);
    // By default (allowOverwrite: false), re-uploading existing records safely skips duplicates
    const dupCheck = parseCatalogCsvImport(kind, csv, `${kind}.csv`, existing, { allowOverwrite: false });
    assert.equal(dupCheck.errors.length, 0);
    assert.equal(dupCheck.validEntries.length, 0);
    assert.equal(dupCheck.skippedDuplicates.length, 1);

    // Explicitly opting in allows updating matched records without creating duplicates
    const overwriteCheck = parseCatalogCsvImport(kind, csv, `${kind}.csv`, existing, { allowOverwrite: true });
    assert.equal(overwriteCheck.errors.length, 0);
    assert.equal(overwriteCheck.validEntries.length, 1);
    assert.equal(overwriteCheck.validEntries[0].mode, 'update');
    assert.equal(overwriteCheck.validEntries[0].existingId, existing[0].id);

    // Template CSV passes validation for inserting a brand new record against an empty list
    const templateCsv = buildCatalogTemplateCsv(kind);
    const newInsert = parseCatalogCsvImport(kind, templateCsv, `template-${kind}.csv`, existing);
    assert.equal(newInsert.errors.length, 0);
    assert.equal(newInsert.validEntries.length, 1);
    assert.equal(newInsert.validEntries[0].mode, 'create');

    // Sample Batch CSV generates 3 valid records per section without duplicates or validation errors
    const sampleBatchCsv = buildCatalogSampleBatchCsv(kind);
    const batchParsed = parseCatalogCsvImport(kind, sampleBatchCsv, `batch-${kind}.csv`, existing);
    assert.equal(batchParsed.errors.length, 0);
    assert.equal(batchParsed.validEntries.length, 3);
  }

  // Validation catches missing required fields and negative prices
  const invalidCsv = 'Name,Category,Description,Included Services,Price (INR)\r\n"Bad Surgery","","Desc","OT",-500';
  const badParsed = parseCatalogCsvImport('surgery', invalidCsv, 'bad.csv', []);
  assert.equal(badParsed.validEntries.length, 0);
  assert.equal(badParsed.errors.length, 1);
  assert.match(badParsed.errors[0], /Category is required/i);
});

test('all four admin catalog endpoints persist CSV-imported records to SQLite and enforce updates cleanly', async (t) => {
  const prevTestMode = process.env.OTP_TEST_MODE;
  const prevAdminOtp = process.env.ADMIN_TEST_OTP;
  process.env.OTP_TEST_MODE = 'true';
  process.env.ADMIN_TEST_OTP = '222333';
  t.after(() => {
    if (prevTestMode === undefined) delete process.env.OTP_TEST_MODE;
    else process.env.OTP_TEST_MODE = prevTestMode;
    if (prevAdminOtp === undefined) delete process.env.ADMIN_TEST_OTP;
    else process.env.ADMIN_TEST_OTP = prevAdminOtp;
  });

  const admin = { id: 'admin-catalog-csv-1', full_name: 'Catalog Admin', phone: '9898989898', role: 'Admin', status: 'Active' };
  sqliteDatabase.prepare('INSERT INTO profiles (record_id, data_json) VALUES (?, ?)').run(admin.id, JSON.stringify(admin));

  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))));
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const reqOtp = await fetch(`${baseUrl}/api/v1/staff-auth/admin/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: admin.phone }),
  });
  assert.equal(reqOtp.status, 202);
  const verOtp = await fetch(`${baseUrl}/api/v1/staff-auth/admin/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: admin.phone, otp: '222333' }),
  });
  assert.equal(verOtp.status, 200);
  const { token: adminToken } = await verOtp.json();

  const endpointByKind = {
    doctors: '/api/v1/doctors',
    surgery: '/api/v1/surgery-packages',
    wellness: '/api/v1/wellness-packages',
    physiotherapy: '/api/v1/physiotherapy-services',
  };

  for (const [kind, endpoint] of Object.entries(endpointByKind)) {
    const templateCsv = buildCatalogTemplateCsv(kind);
    const { validEntries, errors } = parseCatalogCsvImport(kind, templateCsv, `${kind}-template.csv`, []);
    assert.equal(errors.length, 0);
    assert.equal(validEntries.length, 1);

    const createRes = await fetch(`${baseUrl}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify(validEntries[0].record),
    });
    assert.equal(createRes.status, 201);
    const createdBody = await createRes.json();
    const createdRecord = createdBody.data || createdBody;
    assert.equal(createdRecord.name, validEntries[0].record.name);

    const listRes = await fetch(`${baseUrl}${endpoint}?limit=500`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    const rows = Array.isArray(listBody.data) ? listBody.data : [];
    assert.ok(rows.some((r) => r.name === createdRecord.name));

    // Re-export from DB rows and verify duplicate check blocks overwrite unless enabled
    const exportedCsv = buildCatalogExportCsv(kind, rows);
    const dupBlocked = parseCatalogCsvImport(kind, exportedCsv, 'reupload.csv', rows, { allowOverwrite: false });
    assert.equal(dupBlocked.validEntries.length, 0);
    assert.ok(dupBlocked.skippedDuplicates.length >= 1);
  }
});
