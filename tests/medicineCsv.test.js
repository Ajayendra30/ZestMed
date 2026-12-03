import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MEDICINE_EXPORT_HEADERS,
  buildMedicineExportRows,
  formatCsvString,
  parseMedicineInventoryImport,
} from '../src/utils/medicineCsv.js';

const testDirectory = mkdtempSync(join(tmpdir(), 'zestmed-med-csv-'));
process.env.SQLITE_DATABASE_PATH = join(testDirectory, 'med-csv.sqlite');
process.env.SQLITE_STORAGE_PATH = join(testDirectory, 'uploads');
process.env.JWT_SECRET = 'medicine-csv-integration-test-secret-at-least-32';

const { sqliteDatabase, executeSqliteQuery } = await import('../server/sqliteStore.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDirectory, { recursive: true, force: true });
});

test('medicine CSV export and import handle quoted commas, categories, zero stock, and round-trip re-upload', () => {
  const sampleMedicines = [
    {
      id: 'med-csv-1',
      name: 'Amoxyclav 625mg, Strip',
      genericName: 'Amoxicillin 500mg + Clavulanic Acid 125mg',
      categoryName: 'Antibiotics / Broad Spectrum',
      stock: 0,
      threshold: 25,
      price: 185,
      mrp: 220,
      batchNo: 'B-991',
      expiry: 'Mar 2028',
      packSize: 'Strip of 10 Tablets',
      prescriptionRequired: true,
    },
    {
      id: 'med-csv-2',
      name: 'Telma 40 "Duo"',
      genericName: 'Telmisartan 40mg + Hydrochlorothiazide 12.5mg',
      categoryName: 'Cardiovascular / Blood Pressure',
      stock: 140,
      threshold: 50,
      price: 145,
      mrp: 175,
      batchNo: 'B-812',
      expiry: 'Dec 2027',
      packSize: 'Strip of 15 Tablets',
      prescriptionRequired: true,
    },
  ];

  const rows = buildMedicineExportRows(sampleMedicines);
  assert.equal(rows.length, 2);
  assert.equal(rows[0][4], 0);

  const csvString = formatCsvString(MEDICINE_EXPORT_HEADERS, rows);
  const reimported = parseMedicineInventoryImport(csvString, 'ZESTMED_Pharmacy_Inventory.csv');
  assert.equal(reimported.errors.length, 0);
  assert.equal(reimported.items.length, 2);
  assert.equal(reimported.items[0].id, 'med-csv-1');
  assert.equal(reimported.items[0].name, 'Amoxyclav 625mg, Strip');
  assert.equal(reimported.items[0].categoryName, 'Antibiotics / Broad Spectrum');
  assert.equal(reimported.items[0].stock, 0);
  assert.equal(reimported.items[0].inStock, false);
  assert.equal(reimported.items[0].prescriptionRequired, true);
  assert.equal(reimported.items[1].name, 'Telma 40 "Duo"');
  assert.equal(reimported.items[1].batchNo, 'B-812');
});

test('medicine CSV upload parser validates template headers and rejects invalid prices or missing columns', () => {
  const templateCsv = [
    'Name,Brand,Category,Price,MRP,Stock,RackLocation,PrescriptionRequired',
    '"Dolo 650","Micro Labs","Pain Relief & Fever",30,36,500,"WH-A01","No"',
    '"Bad Price Med","BrandX","General Medicines",-15,40,100,"WH-A02","No"',
  ].join('\r\n');

  const parsed = parseMedicineInventoryImport(templateCsv, 'upload.csv');
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.errors.length, 1);
  assert.match(parsed.errors[0], /Invalid price/i);
  assert.equal(parsed.items[0].name, 'Dolo 650');
  assert.equal(parsed.items[0].stock, 500);

  const missingHeader = parseMedicineInventoryImport('Foo,Bar\n1,2', 'bad.csv');
  assert.equal(missingHeader.items.length, 0);
  assert.match(missingHeader.errors[0], /Name.*Brand Name/i);
});

test('SQLite medicines table persists imported medicine CSV records for Admin role', () => {
  const adminUser = { id: 'admin-csv-1', role: 'Admin', phone: '9898989898' };
  const csv = 'Name,Brand,Category,Price,MRP,Stock,Batch,Expiry,PrescriptionRequired\r\n"Rosuvas 10","Sun Pharma","Cardiovascular / Lipid Lowering",215,250,320,"RS-101","Aug 2028","Yes"';
  const { items, errors } = parseMedicineInventoryImport(csv, 'batch.csv');
  assert.equal(errors.length, 0);
  assert.equal(items.length, 1);

  const item = items[0];
  const insertResult = executeSqliteQuery(
    {
      table: 'medicines',
      operation: 'insert',
      rows: [
        {
          id: 'med-sqlite-csv-1',
          name: item.name,
          generic_name: item.genericName,
          manufacturer: item.brand,
          price: item.price,
          stock_quantity: item.stock,
          in_stock: item.inStock,
          prescription_required: item.prescriptionRequired,
          description: `<!--ZM_META:${JSON.stringify({
            categoryName: item.categoryName,
            mrp: item.mrp,
            batchNo: item.batchNo,
            expiry: item.expiry,
            threshold: item.threshold,
          })}-->`,
        },
      ],
    },
    adminUser
  );
  assert.equal(insertResult.error, null);
  assert.equal(insertResult.data.length, 1);

  const readBack = executeSqliteQuery({ table: 'medicines', operation: 'select' }, adminUser);
  assert.equal(readBack.error, null);
  const found = readBack.data.find((m) => m.name === 'Rosuvas 10');
  assert.ok(found);
  assert.equal(found.stock_quantity, 320);
  assert.equal(found.price, 215);
});
