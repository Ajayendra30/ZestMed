import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolvePatientMenu,
  resolveAdminMenu,
  resolveLabMenu,
  resolveStaffLoginRedirect,
  resolvePatientPostLoginTarget,
} from '../src/utils/dashboardNavigation.js';

test('Patient Dashboard always defaults to Dashboard Overview on base paths and preserves explicit routes', () => {
  assert.equal(resolvePatientMenu('/patient-dashboard', ''), 'dashboard');
  assert.equal(resolvePatientMenu('/patient-dashboard/', ''), 'dashboard');
  assert.equal(resolvePatientMenu('/patient', ''), 'dashboard');
  assert.equal(resolvePatientMenu('/patient-dashboard/unknown-tab', ''), 'dashboard');
  assert.equal(resolvePatientMenu('/patient-dashboard/bookings', ''), 'bookings');
  assert.equal(resolvePatientMenu('/patient-dashboard', '?tab=reports'), 'reports');
  assert.equal(resolvePatientMenu('/patient-dashboard', '?open=prescription'), 'prescription');
});

test('Admin Dashboard always defaults to Dashboard Overview on base paths and preserves explicit routes', () => {
  assert.equal(resolveAdminMenu('/admin', ''), 'dashboard');
  assert.equal(resolveAdminMenu('/admin/', ''), 'dashboard');
  assert.equal(resolveAdminMenu('/admin-dashboard', ''), 'dashboard');
  assert.equal(resolveAdminMenu('/admin/dashboard', ''), 'dashboard');
  assert.equal(resolveAdminMenu('/admin/unknown-route', ''), 'dashboard');
  assert.equal(resolveAdminMenu('/admin/users', ''), 'users');
  assert.equal(resolveAdminMenu('/admin/orders', ''), 'orders');
  assert.equal(resolveAdminMenu('/admin', '?tab=analytics'), 'analytics');
});

test('Lab Executive Dashboard always defaults to Lab Dashboard Overview on base paths and preserves explicit routes', () => {
  assert.equal(resolveLabMenu('/lab', ''), 'dashboard');
  assert.equal(resolveLabMenu('/lab/', ''), 'dashboard');
  assert.equal(resolveLabMenu('/lab-dashboard', ''), 'dashboard');
  assert.equal(resolveLabMenu('/lab/dashboard', ''), 'dashboard');
  assert.equal(resolveLabMenu('/lab/unknown-route', ''), 'dashboard');
  assert.equal(resolveLabMenu('/lab/assigned', ''), 'assigned');
  assert.equal(resolveLabMenu('/lab', '?tab=processing'), 'processing');
});

test('Staff login redirects enforce role isolation and never send staff to Home Page', () => {
  assert.equal(resolveStaffLoginRedirect('admin', ''), '/admin');
  assert.equal(resolveStaffLoginRedirect('admin', '/'), '/admin');
  assert.equal(resolveStaffLoginRedirect('admin', '/lab'), '/admin');
  assert.equal(resolveStaffLoginRedirect('admin', '/admin/login'), '/admin');
  assert.equal(resolveStaffLoginRedirect('admin', '/admin-login'), '/admin');
  assert.equal(resolveStaffLoginRedirect('admin', '/admin-dashboard'), '/admin-dashboard');
  assert.equal(resolveStaffLoginRedirect('admin', '/admin/users'), '/admin/users');

  assert.equal(resolveStaffLoginRedirect('lab', ''), '/lab');
  assert.equal(resolveStaffLoginRedirect('lab', '/'), '/lab');
  assert.equal(resolveStaffLoginRedirect('lab', '/admin'), '/lab');
  assert.equal(resolveStaffLoginRedirect('lab', '/lab/login'), '/lab');
  assert.equal(resolveStaffLoginRedirect('lab', '/lab-login'), '/lab');
  assert.equal(resolveStaffLoginRedirect('lab', '/lab-dashboard'), '/lab-dashboard');
  assert.equal(resolveStaffLoginRedirect('lab', '/lab/assigned'), '/lab/assigned');
});

test('Patient post-login redirect keeps website Home as default and never redirects patients to Admin or Lab', () => {
  assert.equal(resolvePatientPostLoginTarget('/', ''), '/');
  assert.equal(resolvePatientPostLoginTarget('/login', ''), '/');
  assert.equal(resolvePatientPostLoginTarget('/login', '/admin'), '/');
  assert.equal(resolvePatientPostLoginTarget('/login', '/lab'), '/');
  assert.equal(resolvePatientPostLoginTarget('/patient-dashboard', ''), '/patient-dashboard');
  assert.equal(resolvePatientPostLoginTarget('/patient', ''), '/patient-dashboard');
  assert.equal(resolvePatientPostLoginTarget('/login', '/patient-dashboard'), '/patient-dashboard');
  assert.equal(resolvePatientPostLoginTarget('/login', '/patient-dashboard?tab=bookings'), '/patient-dashboard?tab=bookings');
});
