// src/utils/authGuard.js
/**
 * ZESTMED CENTRAL AUTHENTICATION & ROUTE GUARD
 *
 * Enforces mandatory login/registration before accessing any services:
 * - Medicine Orders (Add to Cart, Checkout)
 * - Lab Tests (Book Now, Add to Cart)
 * - Surgery Packages (Book Now, Surgeon Consultation)
 * - Doctor Appointments (Book Appointment, Online Consultation)
 * - Physiotherapy (Book Session, Home Visit)
 * - Health Packages & Wellness Packages (Book Now, Add to Cart)
 */

export const getAuthenticatedUser = () => {
  try {
    // Tab-isolated session: read exclusively from sessionStorage
    const raw = sessionStorage.getItem('zestmed_user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && (parsed.id || parsed.phone || parsed.contact)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
};

export const getAuthToken = () => {
  try {
    const pathname = typeof window !== 'undefined' ? String(window.location?.pathname || '') : '';
    const hostname = typeof window !== 'undefined' ? String(window.location?.hostname || '').toLowerCase() : '';
    const isStaffPortal =
      /^\/(?:admin|admin-dashboard|lab|lab-dashboard)(?:\/|$)/i.test(pathname) ||
      hostname === 'admin.zestmed.com' ||
      hostname === 'admin.localhost' ||
      hostname === 'lab.zestmed.com' ||
      hostname === 'lab.localhost';
    const staffToken = sessionStorage.getItem('zestmed_staff_token');
    const patientToken = sessionStorage.getItem('zestmed_patient_token');
    if (isStaffPortal) return staffToken || '';
    if (patientToken) return patientToken;
    if (staffToken && !getAuthenticatedUser()) return staffToken;
  } catch {}
  const user = getAuthenticatedUser();
  if (!user) return null;
  // Keep API identity claims consistent with the SQLite API client. The server
  // resolves the account phone and applies its patient-record scoping rules.
  try {
    const claims = {
      id: user.id || user.phone || user.contact,
      phone: user.phone || user.contact || '',
      name: user.name || 'Patient',
      email: user.email || null,
      address: user.address || null,
      role: user.role || 'Patient',
    };
    const bytes = new TextEncoder().encode(JSON.stringify(claims));
    let binary = '';
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary);
  } catch {
    return `Bearer-Session-${user.id || 'Patient'}`;
  }
};

/**
 * Enforces authentication. If unauthenticated:
 * 1. Saves pending action to sessionStorage to resume post-login
 * 2. Displays the Login option (AuthModal) directly on the same page
 * 3. Shows toast alert without any "or register" option
 * 4. Ensures the user is never redirected away to the homepage
 * @returns {boolean} true if authenticated, false if login is required
 */
export const enforceAuth = ({
  user = null,
  navigate = null,
  location = null,
  openAuth = null,
  toastMessage = 'Please login to continue with this service',
  pendingAction = null,
  addToast = null,
  openInModal = true
}) => {
  const activeUser = user || getAuthenticatedUser();
  if (activeUser) {
    return true;
  }

  // Resolve service-specific message matching reference design
  let resolvedToastMessage = toastMessage;
  if (!resolvedToastMessage || resolvedToastMessage === 'Please login to continue with this service') {
    const path = (location?.pathname || (typeof window !== 'undefined' ? window.location?.pathname : '')) || '';
    const actType = (pendingAction?.type || '').toLowerCase();
    if (path.includes('surgery') || actType.includes('surgery')) {
      resolvedToastMessage = 'Please login to book a surgery package';
    } else if (path.includes('physio') || actType.includes('physio')) {
      resolvedToastMessage = 'Please login to book a physiotherapy session';
    } else if (path.includes('doctor') || actType.includes('doctor')) {
      resolvedToastMessage = 'Please login to book a doctor appointment';
    } else if (path.includes('wellness') || actType.includes('wellness')) {
      resolvedToastMessage = 'Please login to book a wellness package';
    } else if (path.includes('lab') || path.includes('diagnostic') || actType.includes('diagnostic') || actType.includes('test')) {
      resolvedToastMessage = 'Please login to book a lab test';
    } else {
      resolvedToastMessage = 'Please login to continue with this service';
    }
  }

  // Ensure message only shows "login" and never "or register"
  const cleanToastMessage = (resolvedToastMessage || 'Please login to continue with this service')
    .replace(/\s+or\s+register\s+/gi, ' ')
    .replace(/\s+or\s+register/gi, '')
    .replace(/\s+or\s+registration/gi, '');

  if (addToast) {
    addToast(cleanToastMessage, 'info');
  }

  // Determine current return URL to ensure user always stays on/returns to this same page
  let returnUrl = '/';
  if (location?.pathname) {
    returnUrl = `${location.pathname}${location.search || ''}`;
  } else if (typeof window !== 'undefined' && window.location?.pathname) {
    returnUrl = `${window.location.pathname}${window.location.search || ''}`;
  }

  // If action is specific to doctor, physio, or surgery but initiated from home page or modal,
  // target the dedicated service page directly
  const msgLower = (cleanToastMessage || '').toLowerCase();
  const actType = (pendingAction?.type || '').toLowerCase();
  if (returnUrl === '/' || returnUrl.startsWith('/login') || returnUrl.startsWith('/auth') || returnUrl.startsWith('/register')) {
    if (actType.includes('doctor') || msgLower.includes('doctor')) {
      returnUrl = '/doctor-appointment';
    } else if (actType.includes('physio') || msgLower.includes('physio')) {
      returnUrl = '/physiotherapy';
    } else if (actType.includes('surgery') || msgLower.includes('surgery') || actType.includes('package')) {
      returnUrl = '/surgery-packages';
    } else {
      returnUrl = '/';
    }
  }

  // Save pending action to resume post-login
  if (pendingAction) {
    try {
      sessionStorage.setItem('zestmed_pending_action', JSON.stringify({
        ...pendingAction,
        returnUrl
      }));
    } catch (err) {
      console.warn('[AuthGuard] Failed to save pending action:', err);
    }
  }

  // Open the Login modal popup directly on the same page (matches Medicines behavior)
  if (openInModal) {
    if (typeof openAuth === 'function') {
      openAuth('login');
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('zestmed:open-auth', {
        detail: { mode: 'login', returnUrl, pendingAction }
      }));
    }
    return false;
  }

  try {
    sessionStorage.setItem('zestmed_redirect_target', returnUrl);
  } catch (_) {}

  const loginTarget = `/login?redirect=${encodeURIComponent(returnUrl)}`;
  if (navigate) {
    navigate(loginTarget, { state: { returnUrl, pendingAction } });
  } else if (typeof window !== 'undefined') {
    window.location.href = loginTarget;
  }
  return false;

  return false;
};
