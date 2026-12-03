import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  STANDARD_DISCOUNT_PERCENT,
  calculateSellingPriceFromMrp,
  clampDiscountPercent,
  deriveOriginalMrpFromSellingPrice,
  recalculatePricingOnDiscountChange,
  recalculatePricingOnMrpChange,
} from '../src/utils/pricing.js';

const testDirectory = mkdtempSync(join(tmpdir(), 'zestmed-discount-'));
process.env.SQLITE_DATABASE_PATH = join(testDirectory, 'discount.sqlite');
process.env.SQLITE_STORAGE_PATH = join(testDirectory, 'uploads');
process.env.JWT_SECRET = 'discount-pricing-integration-test-secret-at-least-32';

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

test('calculates Selling Price automatically at 20% discount from MRP', () => {
  assert.equal(STANDARD_DISCOUNT_PERCENT, 20);
  assert.equal(calculateSellingPriceFromMrp(100), 80);
  assert.equal(calculateSellingPriceFromMrp(499), 399);
  assert.equal(calculateSellingPriceFromMrp(1000), 800);
  assert.equal(calculateSellingPriceFromMrp(25000), 20000);
  assert.equal(calculateSellingPriceFromMrp(35), 28);
  assert.equal(calculateSellingPriceFromMrp(0), 0);
  assert.equal(calculateSellingPriceFromMrp(''), '');
  assert.equal(calculateSellingPriceFromMrp(-10), '');
  assert.equal(deriveOriginalMrpFromSellingPrice(800), 1000);
});

test('all six catalog service categories automatically compute 20% discounted selling price on add and update', async (t) => {
  const prevTestMode = process.env.OTP_TEST_MODE;
  const prevAdminOtp = process.env.ADMIN_TEST_OTP;
  process.env.OTP_TEST_MODE = 'true';
  process.env.ADMIN_TEST_OTP = '999888';
  t.after(() => {
    if (prevTestMode === undefined) delete process.env.OTP_TEST_MODE;
    else process.env.OTP_TEST_MODE = prevTestMode;
    if (prevAdminOtp === undefined) delete process.env.ADMIN_TEST_OTP;
    else process.env.ADMIN_TEST_OTP = prevAdminOtp;
  });

  const admin = {
    id: 'admin-discount-1',
    full_name: 'Admin User',
    phone: '9898989898',
    role: 'Admin',
    status: 'Active',
  };
  insertRow('profiles', admin);

  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))));
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  await fetch(`${baseUrl}/api/v1/staff-auth/admin/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: admin.phone }),
  });
  const verifyRes = await fetch(`${baseUrl}/api/v1/staff-auth/admin/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: admin.phone, otp: '999888' }),
  });
  assert.equal(verifyRes.status, 200);
  const { token: adminToken } = await verifyRes.json();
  assert.ok(adminToken);

  const cases = [
    {
      name: 'Medicine',
      route: '/api/v1/medicines',
      sellingKey: 'price',
      createBody: { name: 'Discount Test Med', mrp: 200, stock: 50 },
      expectedCreateSelling: 160,
      updateBody: { mrp: 350 },
      expectedUpdateSelling: 280,
    },
    {
      name: 'Lab Tests',
      route: '/api/v1/lab-tests',
      sellingKey: 'price',
      createBody: { name: 'Discount Test Lab', category: 'Blood Tests', mrp: 500 },
      expectedCreateSelling: 400,
      updateBody: { mrp: 1000 },
      expectedUpdateSelling: 800,
    },
    {
      name: 'Wellness Packages',
      route: '/api/v1/wellness-packages',
      sellingKey: 'price',
      createBody: {
        name: 'Discount Test Wellness',
        category: 'Executive Health',
        description: 'Comprehensive wellness checkup',
        included_services: ['CBC', 'Lipid Profile'],
        mrp: 3000,
      },
      expectedCreateSelling: 2400,
      updateBody: { mrp: 4000 },
      expectedUpdateSelling: 3200,
    },
    {
      name: 'Surgery Packages',
      route: '/api/v1/surgery-packages',
      sellingKey: 'price',
      createBody: {
        name: 'Discount Test Surgery',
        category: 'Orthopedic',
        description: 'Daycare surgical procedure',
        included_services: ['Surgeon Fee', 'OT Charges'],
        mrp: 50000,
      },
      expectedCreateSelling: 40000,
      updateBody: { mrp: 60000 },
      expectedUpdateSelling: 48000,
    },
    {
      name: 'Physiotherapy',
      route: '/api/v1/physiotherapy-services',
      sellingKey: 'price',
      createBody: {
        name: 'Discount Test Physio',
        category: 'Orthopedic Rehab',
        description: 'Manual therapy session',
        treatment_details: 'Joint mobilization',
        session_duration: '45 mins',
        availability: 'Mon-Sat',
        mrp: 1000,
      },
      expectedCreateSelling: 800,
      updateBody: { mrp: 1500 },
      expectedUpdateSelling: 1200,
    },
    {
      name: 'Doctor Appointments',
      route: '/api/v1/doctors',
      sellingKey: 'fee',
      createBody: {
        name: 'Dr. Discount Test',
        specialty: 'Cardiology',
        qualification: 'MBBS, MD',
        experience: '10 Years',
        hospital: 'ZESTMED Polyclinic',
        opd_days: 'Mon-Fri',
        opd_time: '10:00 AM - 02:00 PM',
        mrp: 1000,
      },
      expectedCreateSelling: 800,
      updateBody: { mrp: 1250 },
      expectedUpdateSelling: 1000,
    },
  ];

  for (const c of cases) {
    const createRes = await fetch(`${baseUrl}${c.route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify(c.createBody),
    });
    assert.equal(createRes.status, 201, `${c.name} create failed`);
    const created = (await createRes.json()).data;
    assert.equal(created[c.sellingKey], c.expectedCreateSelling, `${c.name} create selling price mismatch`);
    assert.equal(created.discount_percentage, 20);

    const updateRes = await fetch(`${baseUrl}${c.route}/${encodeURIComponent(created.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify(c.updateBody),
    });
    assert.equal(updateRes.status, 200, `${c.name} update failed`);
    const updated = (await updateRes.json()).data;
    assert.equal(updated[c.sellingKey], c.expectedUpdateSelling, `${c.name} update selling price mismatch`);
    assert.equal(updated.discount_percentage, 20);
  }
});

test('supports custom discount percentage and recalculates selling price across all six categories when discount or MRP changes', async (t) => {
  assert.deepEqual(recalculatePricingOnDiscountChange(1000, '25'), { discount: '25', price: 750 });
  assert.deepEqual(recalculatePricingOnDiscountChange(1000, '0'), { discount: '0', price: 1000 });
  assert.deepEqual(recalculatePricingOnDiscountChange(1000, '100'), { discount: '100', price: 0 });
  assert.deepEqual(recalculatePricingOnDiscountChange(1000, '150'), { discount: 100, price: 0 });
  assert.deepEqual(recalculatePricingOnDiscountChange(1000, '-5'), { discount: 0, price: 1000 });
  assert.deepEqual(recalculatePricingOnMrpChange('2000', '15'), { mrp: '2000', price: 1700, discount: '15' });
  assert.deepEqual(recalculatePricingOnMrpChange('2000', '0'), { mrp: '2000', price: 2000, discount: '0' });
  assert.equal(clampDiscountPercent(0, 20), 0);

  const prevTestMode = process.env.OTP_TEST_MODE;
  const prevAdminOtp = process.env.ADMIN_TEST_OTP;
  process.env.OTP_TEST_MODE = 'true';
  process.env.ADMIN_TEST_OTP = '999888';
  t.after(() => {
    if (prevTestMode === undefined) delete process.env.OTP_TEST_MODE;
    else process.env.OTP_TEST_MODE = prevTestMode;
    if (prevAdminOtp === undefined) delete process.env.ADMIN_TEST_OTP;
    else process.env.ADMIN_TEST_OTP = prevAdminOtp;
  });

  const admin = {
    id: 'admin-custom-discount-1',
    full_name: 'ZESTMED Admin',
    phone: '9898989899',
    role: 'Admin',
    status: 'Active',
  };
  insertRow('profiles', admin);

  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))));
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  await fetch(`${baseUrl}/api/v1/staff-auth/admin/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: admin.phone }),
  });
  const verifyRes = await fetch(`${baseUrl}/api/v1/staff-auth/admin/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: admin.phone, otp: '999888' }),
  });
  assert.equal(verifyRes.status, 200);
  const { token: adminToken } = await verifyRes.json();

  const cases = [
    {
      name: 'Medicines',
      route: '/api/v1/medicines',
      sellingKey: 'price',
      createBody: { name: 'Custom Discount Med', mrp: 200, discount_percentage: 10, stock: 25 },
      expectedCreateSelling: 180,
      mrpUpdateBody: { mrp: 500 },
      expectedAfterMrpUpdate: 450,
      discountUpdateBody: { discount_percentage: 0 },
      expectedAfterDiscountZero: 500,
    },
    {
      name: 'Lab Tests',
      route: '/api/v1/lab-tests',
      sellingKey: 'price',
      createBody: { name: 'Custom Discount Lab', category: 'Blood Tests', mrp: 1000, discount_percentage: 25 },
      expectedCreateSelling: 750,
      mrpUpdateBody: { mrp: 800 },
      expectedAfterMrpUpdate: 600,
      discountUpdateBody: { discount_percentage: 10 },
      expectedAfterDiscountZero: 720,
    },
    {
      name: 'Wellness Packages',
      route: '/api/v1/wellness-packages',
      sellingKey: 'price',
      createBody: {
        name: 'Custom Discount Wellness',
        category: 'Executive Health',
        description: 'Comprehensive wellness panel',
        included_services: ['CBC', 'Thyroid'],
        mrp: 4000,
        discount_percentage: 30,
      },
      expectedCreateSelling: 2800,
      mrpUpdateBody: { mrp: 5000 },
      expectedAfterMrpUpdate: 3500,
      discountUpdateBody: { discount_percentage: 15 },
      expectedAfterDiscountZero: 4250,
    },
    {
      name: 'Surgery Packages',
      route: '/api/v1/surgery-packages',
      sellingKey: 'price',
      createBody: {
        name: 'Custom Discount Surgery',
        category: 'Orthopedic',
        description: 'Surgical package',
        included_services: ['OT Charges', 'Surgeon Fee'],
        mrp: 50000,
        discount_percentage: 15,
      },
      expectedCreateSelling: 42500,
      mrpUpdateBody: { mrp: 40000 },
      expectedAfterMrpUpdate: 34000,
      discountUpdateBody: { discount_percentage: 10 },
      expectedAfterDiscountZero: 36000,
    },
    {
      name: 'Physiotherapy',
      route: '/api/v1/physiotherapy-services',
      sellingKey: 'price',
      createBody: {
        name: 'Custom Discount Physio',
        category: 'Rehab',
        description: 'Rehab therapy',
        treatment_details: 'Joint therapy',
        session_duration: '45 mins',
        availability: 'Mon-Sat',
        mrp: 1000,
        discount_percentage: 35,
      },
      expectedCreateSelling: 650,
      mrpUpdateBody: { mrp: 2000 },
      expectedAfterMrpUpdate: 1300,
      discountUpdateBody: { discount_percentage: 25 },
      expectedAfterDiscountZero: 1500,
    },
    {
      name: 'Doctor Appointments',
      route: '/api/v1/doctors',
      sellingKey: 'fee',
      createBody: {
        name: 'Dr. Custom Discount',
        specialty: 'Medicine',
        qualification: 'MBBS, MD',
        experience: '8 Years',
        hospital: 'ZESTMED Polyclinic',
        opd_days: 'Mon-Sat',
        opd_time: '10:00 AM - 01:00 PM',
        mrp: 1000,
        discount_percentage: 10,
      },
      expectedCreateSelling: 900,
      mrpUpdateBody: { mrp: 1200 },
      expectedAfterMrpUpdate: 1080,
      discountUpdateBody: { discount_percentage: 25 },
      expectedAfterDiscountZero: 900,
    },
  ];

  for (const c of cases) {
    const createRes = await fetch(`${baseUrl}${c.route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify(c.createBody),
    });
    assert.equal(createRes.status, 201, `${c.name} create failed`);
    const created = (await createRes.json()).data;
    assert.equal(created[c.sellingKey], c.expectedCreateSelling, `${c.name} custom discount create mismatch`);
    assert.equal(created.discount_percentage, c.createBody.discount_percentage);

    const mrpRes = await fetch(`${baseUrl}${c.route}/${encodeURIComponent(created.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify(c.mrpUpdateBody),
    });
    assert.equal(mrpRes.status, 200, `${c.name} MRP update failed`);
    const afterMrp = (await mrpRes.json()).data;
    assert.equal(afterMrp[c.sellingKey], c.expectedAfterMrpUpdate, `${c.name} MRP change did not preserve custom discount`);
    assert.equal(afterMrp.discount_percentage, c.createBody.discount_percentage);

    const discountRes = await fetch(`${baseUrl}${c.route}/${encodeURIComponent(created.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify(c.discountUpdateBody),
    });
    assert.equal(discountRes.status, 200, `${c.name} discount update failed`);
    const afterDiscount = (await discountRes.json()).data;
    assert.equal(afterDiscount[c.sellingKey], c.expectedAfterDiscountZero, `${c.name} discount update selling price mismatch`);
    assert.equal(afterDiscount.discount_percentage, c.discountUpdateBody.discount_percentage);
  }
});
