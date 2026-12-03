import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ensurePatientProfile,
  fetchPatientBookings,
  findPatientProfile,
  getBookingPhonePattern,
  normalizeBookingPhone,
  persistPatientBooking,
} from '../src/services/bookingPersistence.js';
import { persistApiBookingWithClient } from '../server/bookingApiService.js';

const bookingTables = [
  ['orders', 'order_number', 'ZM-ORD'],
  ['test_bookings', 'booking_number', 'ZM-LAB'],
  ['wellness_bookings', 'booking_number', 'ZM-WEL'],
  ['surgery_bookings', 'booking_number', 'ZM-SUR'],
  ['physiotherapy_bookings', 'booking_number', 'ZM-PHY'],
  ['doctor_appointments', 'appointment_number', 'ZM-DOC'],
];

class FakeDatabase {
  constructor() {
    this.rows = new Map();
    this.failNextInsert = false;
    this.missingProfileIdTables = new Set();
    this.readErrors = new Map();
  }

  from(table) {
    if (!this.rows.has(table)) this.rows.set(table, []);
    return new FakeQuery(this, table);
  }
}

class FakeQuery {
  constructor(client, table) {
    this.client = client;
    this.table = table;
    this.operation = 'select';
    this.filters = [];
  }

  select() { return this; }
  order() { return this; }
  limit(value) { this.limitValue = value; return this; }
  eq(column, value) { this.filters.push((row) => String(row[column]) === String(value)); return this; }
  ilike(column, pattern) {
    const orderedDigits = pattern.split('%').filter(Boolean).join('');
    this.filters.push((row) => String(row[column] || '').replace(/\D/g, '').includes(orderedDigits));
    return this;
  }
  or(expression) {
    this.orExpression = expression;
    return this;
  }
  insert(rows) { this.operation = 'insert'; this.values = rows; return this; }
  update(values) { this.operation = 'update'; this.values = values; return this; }
  maybeSingle() { return this.execute(true); }
  single() { return this.execute(true); }
  then(resolve, reject) { return this.execute(false).then(resolve, reject); }

  async execute(single) {
    const rows = this.client.rows.get(this.table);
    if (this.orExpression && this.client.missingProfileIdTables.has(this.table)) {
      return { data: null, error: { code: 'PGRST204', message: `Could not find the 'profile_id' column of '${this.table}' in the schema cache` } };
    }
    if (this.client.readErrors.has(this.table)) {
      return { data: null, error: this.client.readErrors.get(this.table) };
    }
    const matches = () => rows.filter((row) => this.filters.every((filter) => filter(row)));

    if (this.operation === 'select') {
      let found = matches();
      if (this.orExpression) {
        const [profileClause, phoneClause] = this.orExpression.split(',and(');
        const profileId = profileClause?.startsWith('profile_id.eq.') ? profileClause.slice('profile_id.eq.'.length) : '';
        const pattern = phoneClause?.match(/phone\.ilike\.(.+)\)?$/)?.[1]?.replace(/\)$/, '') || '';
        const orderedDigits = pattern.split('%').filter(Boolean).join('');
        found = rows.filter((row) =>
          String(row.profile_id || '') === profileId ||
          (!row.profile_id && orderedDigits && String(row.phone || '').replace(/\D/g, '').includes(orderedDigits))
        );
      }
      if (this.limitValue) found = found.slice(0, this.limitValue);
      return { data: single ? (found[0] || null) : found.map((row) => ({ ...row })), error: null };
    }

    if (this.operation === 'insert') {
      if (this.client.failNextInsert) {
        this.client.failNextInsert = false;
        return { data: null, error: { code: 'XX000', message: 'simulated insert failure' } };
      }
      const uniqueColumn = this.table === 'profiles'
        ? 'phone'
        : this.table === 'orders' ? 'order_number'
          : this.table === 'doctor_appointments' ? 'appointment_number' : 'booking_number';
      const value = this.values[0];
      if (rows.some((row) => String(row[uniqueColumn]) === String(value[uniqueColumn]))) {
        return { data: null, error: { code: '23505', message: 'duplicate reference' } };
      }
      if (this.table === 'doctor_appointments' && rows.some((row) =>
        String(row.doctor_name || '').trim().toLowerCase() === String(value.doctor_name || '').trim().toLowerCase() &&
        String(row.appointment_date) === String(value.appointment_date) &&
        String(row.appointment_time || '').trim().toLowerCase() === String(value.appointment_time || '').trim().toLowerCase() &&
        !['cancelled', 'canceled'].includes(String(row.status || '').toLowerCase()) &&
        !['cancelled', 'canceled'].includes(String(value.status || '').toLowerCase())
      )) {
        return { data: null, error: { code: '23505', message: 'doctor_appointments_active_slot_unique' } };
      }
      const saved = { id: `${this.table}-${rows.length + 1}`, created_at: new Date().toISOString(), ...value };
      rows.push(saved);
      return { data: single ? { ...saved } : [{ ...saved }], error: null };
    }

    const found = matches();
    if (!found.length) return { data: null, error: null };
    found.forEach((row) => Object.assign(row, this.values));
    return { data: single ? { ...found[0] } : found.map((row) => ({ ...row })), error: null };
  }
}

test('phone matching tolerates country codes and separators', async () => {
  assert.equal(normalizeBookingPhone('+91 98765-43210'), '9876543210');
  assert.equal(getBookingPhonePattern('+91 98765-43210'), '%9%8%7%6%5%4%3%2%1%0%');

  const client = new FakeDatabase();
  client.rows.set('profiles', [{ id: 'profile-existing', phone: '+91 98765 43210', full_name: 'Patient' }]);
  const profile = await findPatientProfile(client, '9876543210');
  assert.equal(profile.id, 'profile-existing');
});

test('booking reads filter by linked profile and fall back to phone when profile_id is absent', async () => {
  const client = new FakeDatabase();
  client.rows.set('doctor_appointments', [
    { appointment_number: 'DOC-OWN', profile_id: 'profile-owner', phone: '9876543210' },
    { appointment_number: 'DOC-OTHER', profile_id: 'profile-other', phone: '9876543210' },
    { appointment_number: 'DOC-LEGACY', phone: '+91 98765 43210' },
  ]);
  const linked = await fetchPatientBookings(client, {
    table: 'doctor_appointments', profileId: 'profile-owner', phone: '+91 98765 43210',
  });
  assert.deepEqual(linked.data.map((row) => row.appointment_number), ['DOC-OWN', 'DOC-LEGACY']);

  client.missingProfileIdTables.add('test_bookings');
  client.rows.set('test_bookings', [
    { booking_number: 'LAB-LEGACY', phone: '+91 98765 43210' },
    { booking_number: 'LAB-OTHER', phone: '9123456780' },
  ]);
  const legacy = await fetchPatientBookings(client, {
    table: 'test_bookings', profileId: 'profile-owner', phone: '+91 98765 43210',
  });
  assert.equal(legacy.error, null);
  assert.deepEqual(legacy.data.map((row) => row.booking_number), ['LAB-LEGACY']);
});

for (const [table, idColumn, prefix] of bookingTables) {
  test(`${table} booking persists once and stays linked to its patient`, async () => {
    const client = new FakeDatabase();
    const patient = { id: 'session-patient-1', name: 'Account Owner', phone: '+91 98765 43210' };
    const profile = await ensurePatientProfile(client, patient);
    const id = `${prefix}-workflow-check-1`;
    const payload = { [idColumn]: id, patient_name: 'Account Owner', phone: '9876543210', status: 'Confirmed' };

    const saved = await persistPatientBooking(client, { table, idColumn, id, profile, phone: patient.phone, payload });
    const retried = await persistPatientBooking(client, {
      table, idColumn, id, profile, phone: patient.phone,
      payload: { ...payload, status: 'Cancelled', patient_name: 'Changed On Retry' },
    });

    assert.equal(saved.profile_id, profile.id);
    assert.equal(retried.profile_id, profile.id);
    assert.equal(retried[idColumn], id);
    assert.equal(retried.status, 'Confirmed');
    assert.equal(retried.patient_name, 'Account Owner');
    assert.equal(client.rows.get(table).length, 1);
  });
}

test('booking references cannot be claimed by a different patient', async () => {
  const client = new FakeDatabase();
  const first = await ensurePatientProfile(client, { name: 'Patient One', phone: '9876543210' });
  const second = await ensurePatientProfile(client, { name: 'Patient Two', phone: '9123456780' });
  const params = {
    table: 'doctor_appointments', idColumn: 'appointment_number', id: 'ZM-DOC-workflow-check-owner',
    profile: first, phone: '9876543210',
    payload: { appointment_number: 'ZM-DOC-workflow-check-owner', phone: '9876543210', patient_name: 'Patient One' },
  };
  await persistPatientBooking(client, params);
  await assert.rejects(
    persistPatientBooking(client, { ...params, profile: second, phone: '9123456780' }),
    /belongs to another patient account/
  );
  assert.equal(client.rows.get('doctor_appointments').length, 1);
});

test('a matching contact phone cannot claim a booking linked to a different patient profile', async () => {
  const client = new FakeDatabase();
  const first = await ensurePatientProfile(client, { name: 'Account Owner', phone: '9876543210' });
  const second = await ensurePatientProfile(client, { name: 'Another Account', phone: '9123456780' });
  const id = 'ZM-DOC-profile-owner-check';
  const params = {
    table: 'doctor_appointments', idColumn: 'appointment_number', id,
    profile: first, phone: '9876543210',
    payload: { appointment_number: id, phone: '9123456780', patient_name: 'Family Member' },
  };
  await persistPatientBooking(client, params);
  await assert.rejects(
    persistPatientBooking(client, { ...params, profile: second, phone: '9123456780' }),
    /belongs to another patient account/
  );
  assert.equal(client.rows.get('doctor_appointments')[0].profile_id, first.id);
});

test('two booking references cannot reserve the same active doctor slot', async () => {
  const client = new FakeDatabase();
  const profile = await ensurePatientProfile(client, { name: 'Patient', phone: '9876543210' });
  const firstId = 'ZM-DOC-slot-1';
  const secondId = 'ZM-DOC-slot-2';
  const booking = (id) => ({
    table: 'doctor_appointments', idColumn: 'appointment_number', id,
    profile, phone: '9876543210',
    payload: {
      appointment_number: id, profile_id: profile.id, phone: '9876543210',
      patient_name: 'Patient', doctor_name: 'Dr QA', appointment_date: '2026-12-02',
      appointment_time: '10:00 AM', status: 'Confirmed',
    },
  });
  await persistPatientBooking(client, booking(firstId));
  await assert.rejects(
    persistPatientBooking(client, booking(secondId)),
    /slot has just been booked/
  );
  assert.equal(client.rows.get('doctor_appointments').length, 1);
});

test('failed SQLite writes are reported and are not treated as bookings', async () => {
  const client = new FakeDatabase();
  const profile = await ensurePatientProfile(client, { name: 'Patient', phone: '9876543210' });
  client.failNextInsert = true;
  await assert.rejects(
    persistPatientBooking(client, {
      table: 'test_bookings', idColumn: 'booking_number', id: 'ZM-LAB-workflow-check-failure',
      profile, phone: '9876543210', payload: { booking_number: 'ZM-LAB-workflow-check-failure', phone: '9876543210' },
    }),
    /could not be saved to SQLite/
  );
  assert.equal(client.rows.get('test_bookings').length, 0);
});

const apiBookings = [
  ['doctor', 'doctor_appointments', 'appointment_number', {
    id: 'API-DOC-1', doctorName: 'Doctor', specialty: 'Cardiology', date: '2026-11-30', time: '10:30 AM',
  }],
  ['lab', 'test_bookings', 'booking_number', {
    id: 'API-LAB-1', testName: 'Lab Test', address: 'Collection Address', date: '2026-11-30', time: '08:00 AM',
  }],
  ['wellness', 'wellness_bookings', 'booking_number', {
    id: 'API-WEL-1', packageName: 'Wellness Package', date: '2026-11-30', time: '08:00 AM',
  }],
  ['surgery', 'surgery_bookings', 'booking_number', {
    id: 'API-SUR-1', surgeryName: 'Surgery Package', date: '2026-11-30',
  }],
  ['physiotherapy', 'physiotherapy_bookings', 'booking_number', {
    id: 'API-PHY-1', condition: 'Physiotherapy Session', date: '2026-11-30', time: '09:00 AM',
  }],
  ['medicine', 'orders', 'order_number', {
    id: 'API-ORD-1', deliveryAddress: 'Delivery Address', totalAmount: 250,
    paymentId: 'pay-qa-medicine', paymentStatus: 'Paid', paymentMethod: 'Razorpay',
    items: [{ name: 'Medicine', quantity: 1 }],
  }],
];

for (const [type, table, idColumn, body] of apiBookings) {
  test(`/api persistence maps ${type} bookings to the correct patient-owned table`, async () => {
    const client = new FakeDatabase();
    const patient = { id: 'session-patient-api', name: 'API Patient', phone: '+91 98765 43210' };
    const saved = await persistApiBookingWithClient(client, type, {
      ...body,
      patientName: patient.name,
      phone: patient.phone,
    }, patient);

    assert.equal(saved[idColumn], body.id);
    assert.ok(saved.profile_id);
    assert.equal(saved.patient_name, patient.name);
    if (type === 'medicine') {
      assert.equal(Object.hasOwn(saved, 'payment_id'), false);
    }
    assert.equal(client.rows.get(table).length, 1);

    const fetched = await fetchPatientBookings(client, {
      table, profileId: saved.profile_id, phone: patient.phone,
    });
    assert.equal(fetched.error, null);
    assert.equal(fetched.data.length, 1);
    assert.equal(fetched.data[0][idColumn], body.id);

    await persistApiBookingWithClient(client, type, {
      ...body,
      patientName: patient.name,
      phone: patient.phone,
    }, patient);
    assert.equal(client.rows.get(table).length, 1);
  });
}
