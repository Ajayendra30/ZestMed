import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  addDaysToIsoDate,
  clampConsultationDateIST,
  formatConsultationDateLabelIST,
  getDefaultConsultationDateIST,
  getIndiaDateInputValue,
  isAfterConsultationCutoffIST,
  resolveDoctorConsultationDateForSave,
} from '../src/utils/doctorCatalog.js';

const testDirectory = mkdtempSync(join(tmpdir(), 'zestmed-consult-date-'));
process.env.SQLITE_DATABASE_PATH = join(testDirectory, 'consult-date.sqlite');
process.env.SQLITE_STORAGE_PATH = join(testDirectory, 'uploads');

const { sqliteDatabase } = await import('../server/sqliteStore.js');
const { sqliteServerClient } = await import('../server/sqliteClient.js');
const { persistApiBookingWithClient } = await import('../server/bookingApiService.js');

process.once('exit', () => {
  sqliteDatabase.close();
  rmSync(testDirectory, { recursive: true, force: true });
});

test('uses Asia/Kolkata calendar date and applies 6:30 PM IST cutoff dynamically', () => {
  // Dec 2, 2026 at 01:00 AM IST is still Dec 1 in UTC — must stay Dec 2 in IST.
  const earlyMorningIst = new Date('2026-12-02T01:00:00+05:30');
  assert.equal(getIndiaDateInputValue(earlyMorningIst), '2026-12-02');
  assert.equal(isAfterConsultationCutoffIST(earlyMorningIst), false);
  assert.equal(getDefaultConsultationDateIST(earlyMorningIst), '2026-12-02');

  // Just before 6:30 PM IST on Dec 2 -> still Dec 2.
  const beforeCutoff = new Date('2026-12-02T18:29:59+05:30');
  assert.equal(isAfterConsultationCutoffIST(beforeCutoff), false);
  assert.equal(getDefaultConsultationDateIST(beforeCutoff), '2026-12-02');
  assert.equal(resolveDoctorConsultationDateForSave('', beforeCutoff), '2026-12-02');
  assert.equal(resolveDoctorConsultationDateForSave('Today', beforeCutoff), '2026-12-02');
  assert.equal(clampConsultationDateIST('2026-12-02', beforeCutoff), '2026-12-02');

  // At and after 6:30 PM IST on Dec 2 -> shifts to Dec 3.
  const atCutoff = new Date('2026-12-02T18:30:00+05:30');
  assert.equal(isAfterConsultationCutoffIST(atCutoff), true);
  assert.equal(getDefaultConsultationDateIST(atCutoff), '2026-12-03');

  const afterCutoff = new Date('2026-12-02T20:15:00+05:30');
  assert.equal(isAfterConsultationCutoffIST(afterCutoff), true);
  assert.equal(getDefaultConsultationDateIST(afterCutoff), '2026-12-03');
  assert.equal(resolveDoctorConsultationDateForSave('', afterCutoff), '2026-12-03');
  assert.equal(resolveDoctorConsultationDateForSave('Today', afterCutoff), '2026-12-03');
  assert.equal(resolveDoctorConsultationDateForSave('2026-12-02', afterCutoff), '2026-12-03');
  assert.equal(clampConsultationDateIST('2026-12-02', afterCutoff), '2026-12-03');
  assert.equal(clampConsultationDateIST('2026-12-05', afterCutoff), '2026-12-05');
});

test('rolls over month and year boundaries cleanly in Asia/Kolkata', () => {
  const dec31EveningIst = new Date('2026-12-31T19:00:00+05:30');
  assert.equal(getDefaultConsultationDateIST(dec31EveningIst), '2027-01-01');
  assert.equal(addDaysToIsoDate('2026-02-28', 1), '2026-03-01');
  assert.equal(formatConsultationDateLabelIST('2026-12-03'), '3 Dec 2026');
});

test('server booking persistence saves resolved IST consultation date into SQLite', async (t) => {
  const OriginalDate = globalThis.Date;
  const fixedAfterCutoffMs = new OriginalDate('2026-12-02T19:15:00+05:30').getTime();

  class MockDate extends OriginalDate {
    constructor(...args) {
      super(...(args.length === 0 ? [fixedAfterCutoffMs] : args));
    }
    static now() {
      return fixedAfterCutoffMs;
    }
  }

  globalThis.Date = MockDate;
  t.after(() => {
    globalThis.Date = OriginalDate;
  });

  const patient = { id: 'patient-ist-1', name: 'Watson', phone: '9527272727' };
  const saved = await persistApiBookingWithClient(
    sqliteServerClient,
    'doctor',
    {
      appointment_number: 'ZM-DOC-IST-1',
      doctorName: 'Dr. Rahul Verma',
      specialty: 'Cardiology',
      date: '2026-12-02',
      time: '10:30 AM',
      fee: 700,
    },
    patient
  );

  assert.equal(saved.appointment_date, '2026-12-03');
  const row = sqliteDatabase
    .prepare(`SELECT json_extract(data_json, '$.appointment_date') AS appointment_date FROM doctor_appointments WHERE record_id = ?`)
    .get(saved.id);
  assert.equal(row?.appointment_date, '2026-12-03');
});

test('server booking persistence preserves same IST day before 6:30 PM cutoff', async (t) => {
  const OriginalDate = globalThis.Date;
  const fixedBeforeCutoffMs = new OriginalDate('2026-12-02T18:15:00+05:30').getTime();

  class MockDate extends OriginalDate {
    constructor(...args) {
      super(...(args.length === 0 ? [fixedBeforeCutoffMs] : args));
    }
    static now() {
      return fixedBeforeCutoffMs;
    }
  }

  globalThis.Date = MockDate;
  t.after(() => {
    globalThis.Date = OriginalDate;
  });

  const patient = { id: 'patient-ist-2', name: 'Watson', phone: '9527272727' };
  const saved = await persistApiBookingWithClient(
    sqliteServerClient,
    'doctor',
    {
      appointment_number: 'ZM-DOC-IST-2',
      doctorName: 'Dr. Rahul Verma',
      specialty: 'Cardiology',
      date: '',
      time: '05:00 PM',
      fee: 700,
    },
    patient
  );

  assert.equal(saved.appointment_date, '2026-12-02');
  const row = sqliteDatabase
    .prepare(`SELECT json_extract(data_json, '$.appointment_date') AS appointment_date FROM doctor_appointments WHERE record_id = ?`)
    .get(saved.id);
  assert.equal(row?.appointment_date, '2026-12-02');
});
