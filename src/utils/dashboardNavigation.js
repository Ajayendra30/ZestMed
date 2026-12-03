const VALID_PATIENT_TABS = new Set([
  'dashboard',
  'bookings',
  'prescription',
  'reports',
  'profile',
  'records',
  'settings',
]);

const VALID_ADMIN_TABS = new Set([
  'dashboard',
  'users',
  'users-patients',
  'lab-executives',
  'users-executives',
  'users-admins',
  'doctor-management',
  'appointments-doctor',
  'physiotherapy',
  'appointments-physio',
  'surgery-packages',
  'bookings-surgery',
  'wellness-packages',
  'bookings-wellness',
  'medicines',
  'medicines-all',
  'medicines-categories',
  'medicines-add',
  'lab-tests',
  'diagnostic-tests',
  'lab-bookings',
  'bookings-management',
  'bookings',
  'master-bookings',
  'orders',
  'prescriptions',
  'inventory',
  'payments',
  'reports',
  'reports-management',
  'analytics',
  'reviews',
  'reviews-feedback',
  'feedback',
  'support',
  'support-complaints',
  'complaints',
  'settings',
  'audit-logs',
  'security',
  'security-audit',
]);

export const VALID_LAB_TABS = new Set([
  'dashboard',
  'assigned',
  'schedule',
  'collection',
  'processing',
  'upload-reports',
  'completed',
  'profile',
]);

/**
 * Resolves the active view inside Patient Dashboard.
 * Direct opens to /patient-dashboard or /patient always default to "dashboard" (Overview).
 */
export function resolvePatientMenu(pathname = '', search = '') {
  const pathMatch = String(pathname).match(/^\/(?:patient-dashboard|patient)\/([a-zA-Z0-9_-]+)/i);
  const subTab = pathMatch?.[1]?.toLowerCase();
  if (subTab && VALID_PATIENT_TABS.has(subTab)) {
    return subTab;
  }

  const params = new URLSearchParams(search || '');
  if (params.get('open') === 'prescription') {
    return 'prescription';
  }
  const queryTab = (params.get('tab') || params.get('menu') || '').toLowerCase();
  if (queryTab && VALID_PATIENT_TABS.has(queryTab)) {
    return queryTab;
  }

  return 'dashboard';
}

/**
 * Resolves the active view inside Admin Dashboard.
 * Direct opens to /admin or /admin-dashboard always default to "dashboard" (Overview).
 */
export function resolveAdminMenu(pathname = '', search = '') {
  const pathMatch = String(pathname).match(/^\/(?:admin-dashboard|admin)\/([a-zA-Z0-9_-]+)/i);
  const subTab = pathMatch?.[1]?.toLowerCase();
  if (subTab && VALID_ADMIN_TABS.has(subTab)) {
    return subTab;
  }

  const params = new URLSearchParams(search || '');
  const queryTab = (params.get('tab') || params.get('menu') || '').toLowerCase();
  if (queryTab && VALID_ADMIN_TABS.has(queryTab)) {
    return queryTab;
  }

  return 'dashboard';
}

/**
 * Resolves the active view inside Lab Executive Dashboard.
 * Direct opens to /lab or /lab-dashboard always default to "dashboard" (Overview).
 */
export function resolveLabMenu(pathname = '', search = '') {
  const pathMatch = String(pathname).match(/^\/(?:lab-dashboard|lab)\/([a-zA-Z0-9_-]+)/i);
  const subTab = pathMatch?.[1]?.toLowerCase();
  if (subTab && VALID_LAB_TABS.has(subTab)) {
    return subTab;
  }

  const params = new URLSearchParams(search || '');
  const queryTab = (params.get('tab') || params.get('menu') || '').toLowerCase();
  if (queryTab && VALID_LAB_TABS.has(queryTab)) {
    return queryTab;
  }

  return 'dashboard';
}

/**
 * Resolves post-login redirect target for Admin or Lab Executive login pages.
 * Keeps staff roles isolated inside their own portal and never redirects to public Home "/".
 */
export function resolveStaffLoginRedirect(role, requested = '') {
  const isAdmin = role === 'admin';
  const fallback = isAdmin ? '/admin' : '/lab';
  const target = String(requested || '').trim();
  if (!target.startsWith('/')) return fallback;

  const normalized = target.toLowerCase();
  if (
    normalized === '/admin/login' ||
    normalized.startsWith('/admin/login?') ||
    normalized === '/admin-login' ||
    normalized.startsWith('/admin-login?') ||
    normalized === '/lab/login' ||
    normalized.startsWith('/lab/login?') ||
    normalized === '/lab-login' ||
    normalized.startsWith('/lab-login?')
  ) {
    return fallback;
  }

  if (isAdmin) {
    return normalized === '/admin' ||
      normalized.startsWith('/admin/') ||
      normalized.startsWith('/admin?') ||
      normalized === '/admin-dashboard' ||
      normalized.startsWith('/admin-dashboard/') ||
      normalized.startsWith('/admin-dashboard?')
      ? target
      : fallback;
  }

  return normalized === '/lab' ||
    normalized.startsWith('/lab/') ||
    normalized.startsWith('/lab?') ||
    normalized === '/lab-dashboard' ||
    normalized.startsWith('/lab-dashboard/') ||
    normalized.startsWith('/lab-dashboard?')
    ? target
    : fallback;
}

/**
 * Resolves post-login navigation target for regular Patients.
 * Never redirects patients to Admin or Lab portals. Keeps patients on /patient-dashboard
 * when signing in from or redirected to the Patient Dashboard, otherwise returns "/".
 */
export function resolvePatientPostLoginTarget(currentPathname = '', requestedRedirect = '') {
  const isPatientTarget = (path) => {
    const clean = String(path || '').trim().toLowerCase();
    return (
      clean === '/patient-dashboard' ||
      clean.startsWith('/patient-dashboard/') ||
      clean.startsWith('/patient-dashboard?') ||
      clean === '/patient' ||
      clean.startsWith('/patient/') ||
      clean.startsWith('/patient?')
    );
  };

  if (isPatientTarget(currentPathname)) {
    return '/patient-dashboard';
  }
  if (isPatientTarget(requestedRedirect)) {
    return requestedRedirect.split('?')[0].startsWith('/patient')
      ? requestedRedirect
      : '/patient-dashboard';
  }
  return '/';
}
