import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSessionToken, getDatabaseAuthHeaders } from '../src/lib/databaseClient.js';

test('databaseClient selects patient token for patient endpoints even when staff token is present in the same tab', () => {
  const originalSessionStorage = globalThis.sessionStorage;
  const originalWindow = globalThis.window;

  const store = new Map([
    ['zestmed_staff_token', 'staff.jwt.token'],
    ['zestmed_patient_token', 'patient.jwt.token'],
    ['zestmed_user', JSON.stringify({ id: 'PAT-1', phone: '9527272727', name: 'Watson', role: 'Patient' })],
  ]);

  globalThis.sessionStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: (key) => store.delete(key),
  };

  try {
    // Even if user was on /admin previously, /api/v1/patient/* must use patient token
    globalThis.window = { location: { pathname: '/dashboard' } };
    assert.equal(buildSessionToken('/api/v1/patient/reports'), 'patient.jwt.token');
    assert.equal(buildSessionToken('/api/v1/patient/reports/archive'), 'patient.jwt.token');
    assert.deepEqual(getDatabaseAuthHeaders('/api/v1/patient/reports'), { Authorization: 'Bearer patient.jwt.token' });
    assert.equal(buildSessionToken('/api/database/query'), 'patient.jwt.token');

    // Admin/lab endpoints must still use staff token regardless of current route
    assert.equal(buildSessionToken('/api/v1/admin/bookings'), 'staff.jwt.token');
    assert.equal(buildSessionToken('/api/v1/lab/reports/123/file'), 'staff.jwt.token');
    assert.equal(buildSessionToken('/api/bookings/lab/ZM-LAB-123/review'), 'staff.jwt.token');
    assert.equal(buildSessionToken('/api/bookings/wellness/ZM-WEL-123/review'), 'staff.jwt.token');

    // On /admin, /admin-dashboard, /lab, /lab-dashboard, and staff subdomains, shared endpoints use staff token
    globalThis.window = { location: { pathname: '/admin/reports' } };
    assert.equal(buildSessionToken('/api/database/query'), 'staff.jwt.token');
    // Patient endpoint still forces patient token rather than staff token
    assert.equal(buildSessionToken('/api/v1/patient/reports'), 'patient.jwt.token');

    globalThis.window = { location: { pathname: '/lab-dashboard' } };
    assert.equal(buildSessionToken('/api/database/query'), 'staff.jwt.token');
    assert.equal(buildSessionToken('/api/bookings/lab/ZM-LAB-123/review'), 'staff.jwt.token');

    globalThis.window = { location: { pathname: '/', hostname: 'lab.localhost' } };
    assert.equal(buildSessionToken('/api/bookings/lab/ZM-LAB-123/review'), 'staff.jwt.token');
  } finally {
    globalThis.sessionStorage = originalSessionStorage;
    globalThis.window = originalWindow;
  }
});
