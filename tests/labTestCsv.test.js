import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { formatLabTestCsv, parseLabTestImport } from '../src/utils/labTestCsv.js';

const testDirectory = mkdtempSync(join(tmpdir(), 'zestmed-lab-csv-'));
process.env.SQLITE_DATABASE_PATH = join(testDirectory, 'lab-csv.sqlite');
process.env.SQLITE_STORAGE_PATH = join(testDirectory, 'uploads');
process.env.JWT_SECRET = 'lab-test-csv-integration-test-secret-at-least-32';

const { sqliteDatabase, executeSqliteQuery } = await import('../server/sqliteStore.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDirectory, { recursive: true, force: true });
});

test('diagnostic test CSV export and import handle quoted commas, parameters, and round-trip re-upload', () => {
  const sampleTests = [
    {
      id: 'test-csv-1',
      name: 'Complete Blood Count (CBC), EDTA',
      sampleType: 'Whole Blood EDTA (2 ml)',
      categoryName: 'Blood Tests / Hematology',
      turnaroundTime: '6-12 Hours',
      fastingRequired: false,
      price: 350,
      mrp: 450,
      parameters: ['Hemoglobin', 'WBC Count', 'Platelet Count'],
    },
    {
      id: 'test-csv-2',
      name: 'Lipid Profile "Extended"',
      sampleType: 'Serum (2 ml)',
      categoryName: 'Heart Tests',
      turnaroundTime: '12-24 Hours',
      fastingRequired: true,
      price: 699,
      mrp: 950,
      parameters: ['Total Cholesterol', 'LDL', 'HDL', 'Triglycerides'],
    },
  ];

  const csvString = formatLabTestCsv(sampleTests);
  const reimported = parseLabTestImport(csvString, 'ZESTMED_Diagnostic_Tests_Catalog.csv');
  assert.equal(reimported.errors.length, 0);
  assert.equal(reimported.items.length, 2);
  assert.equal(reimported.items[0].name, 'Complete Blood Count (CBC), EDTA');
  assert.equal(reimported.items[0].categoryName, 'Blood Tests / Hematology');
  assert.equal(reimported.items[0].fastingRequired, false);
  assert.deepEqual(reimported.items[0].parameters, ['Hemoglobin', 'WBC Count', 'Platelet Count']);
  assert.equal(reimported.items[1].name, 'Lipid Profile "Extended"');
  assert.equal(reimported.items[1].fastingRequired, true);
  assert.equal(reimported.items[1].price, 699);
});

test('SQLite diagnostic_tests table persists CSV-imported lab tests for Admin role', () => {
  const adminUser = { id: 'admin-lab-csv-1', role: 'Admin', phone: '9898989898' };
  const csv = 'TestName,Category,Price,MRP,FastingRequired,TurnaroundTime,ParametersCount,SpecimenType\r\n"Thyroid Profile Total","Thyroid Tests",499,700,"No","Same Day (12 Hours)",3,"Blood (Serum)"';
  const { items, errors } = parseLabTestImport(csv, 'tests.csv');
  assert.equal(errors.length, 0);
  assert.equal(items.length, 1);

  const item = items[0];
  const insertResult = executeSqliteQuery(
    {
      table: 'diagnostic_tests',
      operation: 'insert',
      rows: [
        {
          id: 'test-sqlite-csv-1',
          test_code: 'test-sqlite-csv-1',
          name: item.name,
          category: 'thyroid',
          sample_type: item.sampleType,
          turnaround_time: item.turnaroundTime,
          price: item.price,
          discounted_price: item.price,
          description: `<!--ZM_TEST_META:${JSON.stringify({ categoryName: item.categoryName, fastingRequired: item.fastingRequired })}-->`,
        },
      ],
    },
    adminUser
  );
  assert.equal(insertResult.error, null);
  assert.equal(insertResult.data.length, 1);

  const readBack = executeSqliteQuery({ table: 'diagnostic_tests', operation: 'select' }, adminUser);
  assert.equal(readBack.error, null);
  const found = readBack.data.find((t) => t.name === 'Thyroid Profile Total');
  assert.ok(found);
  assert.equal(found.price, 499);
  assert.equal(found.sample_type, 'Blood (Serum)');
});
