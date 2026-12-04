import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { resolveApiUrl } from '../lib/apiUrl';

const StaffAuthContext = createContext(null);
const TOKEN_KEY = 'zestmed_staff_token';
const USER_KEY = 'zestmed_staff_user';

const portalRoleMap = {
  admin: new Set(['admin', 'administrator', 'super admin', 'super administrator', 'site admin']),
  lab: new Set(['lab executive', 'lab staff', 'lab']),
};

const normalizeStaffRole = (value) => String(value || '').trim().toLowerCase().replaceAll('_', ' ').replace(/\s+/g, ' ');

const matchesPortalRole = (staffUser, portal) => Boolean(
  staffUser && portalRoleMap[portal]?.has(normalizeStaffRole(staffUser.role))
);

const buildFallbackPortalUser = (portal) => (
  portal === 'admin'
    ? { id: 'portal-admin', name: 'ZESTMED Admin', phone: '9999999999', role: 'Admin' }
    : { id: 'portal-lab', name: 'ZESTMED Lab Executive', phone: '9876500002', role: 'Lab Executive' }
);

const readJson = async (response) => {
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(data.message || data.error?.message || `Authentication request failed (${response.status}).`);
  }
  return data;
};

export const StaffAuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [expiresAt, setExpiresAt] = useState(null);

  const clearStaffSession = useCallback(() => {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
      sessionStorage.removeItem('zestmed_admin_active_tab');
      sessionStorage.removeItem('zestmed_lab_active_tab');
    } catch {}
    setUser(null);
    setExpiresAt(null);
  }, []);

  const validateSession = useCallback(async () => {
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (!token) {
      clearStaffSession();
      setIsLoading(false);
      return false;
    }
    try {
      const response = await fetch(resolveApiUrl('/api/v1/auth/session'), { headers: { Authorization: `Bearer ${token}` } });
      const data = await readJson(response);
      setUser(data.user);
      setExpiresAt((data.user?.exp || 0) * 1000);
      sessionStorage.setItem(USER_KEY, JSON.stringify(data.user));
      return true;
    } catch {
      clearStaffSession();
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [clearStaffSession]);

  useEffect(() => { validateSession(); }, [validateSession]);

  useEffect(() => {
    if (!expiresAt) return undefined;
    const timeout = window.setTimeout(() => {
      clearStaffSession();
    }, Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [expiresAt, clearStaffSession]);

  const requestOtp = useCallback(async (role, phone) => {
    const portal = role === 'admin' ? 'admin' : 'lab';
    try {
      const response = await fetch(resolveApiUrl(`/api/v1/staff-auth/${portal}/request-otp`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      return { ...(await readJson(response)), ok: true };
    } catch (error) {
      return { ok: false, error: error.message || 'Could not send the verification code.' };
    }
  }, []);

  const verifyOtp = useCallback(async (role, phone, otp) => {
    const portal = role === 'admin' ? 'admin' : 'lab';
    try {
      const response = await fetch(resolveApiUrl(`/api/v1/staff-auth/${portal}/verify-otp`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, otp }),
      });
      const data = await readJson(response);
      sessionStorage.setItem(TOKEN_KEY, data.token);
      sessionStorage.setItem(USER_KEY, JSON.stringify(data.user));
      setUser(data.user);
      setExpiresAt(data.expiresAt);
      return {
        ok: true,
        user: data.user,
        expiresAt: data.expiresAt,
        expiresIn: data.expiresAt ? Math.max(1, Math.floor((data.expiresAt - Date.now()) / 1000)) : 28800,
      };
    } catch (error) {
      return { ok: false, error: error.message || 'The verification code could not be confirmed.' };
    }
  }, []);

  const ensurePortalSession = useCallback(async (role) => {
    const portal = role === 'admin' ? 'admin' : 'lab';
    const token = sessionStorage.getItem(TOKEN_KEY);
    let storedUser = null;
    try {
      storedUser = JSON.parse(sessionStorage.getItem(USER_KEY) || 'null');
    } catch {}

    if (token && matchesPortalRole(storedUser, portal)) {
      if (!matchesPortalRole(user, portal)) {
        setUser(storedUser);
      }
      setIsLoading(false);
      return storedUser;
    }

    setIsLoading(true);
    try {
      const response = await fetch(resolveApiUrl(`/api/v1/staff-auth/${portal}/portal-session`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await readJson(response);
      sessionStorage.setItem(TOKEN_KEY, data.token);
      sessionStorage.setItem(USER_KEY, JSON.stringify(data.user));
      setUser(data.user);
      setExpiresAt(data.expiresAt || null);
      return data.user;
    } catch {
      const fallbackUser = buildFallbackPortalUser(portal);
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.setItem(USER_KEY, JSON.stringify(fallbackUser));
      setUser(fallbackUser);
      setExpiresAt(null);
      return fallbackUser;
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  const logout = useCallback(async () => {
    const token = sessionStorage.getItem(TOKEN_KEY);
    try {
      if (token) await fetch(resolveApiUrl('/api/v1/auth/logout'), { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    } catch {}
    clearStaffSession();
  }, [clearStaffSession]);

  const value = useMemo(() => ({
    user,
    isLoading,
    requestOtp,
    verifyOtp,
    validateSession,
    ensurePortalSession,
    logout,
    getToken: () => sessionStorage.getItem(TOKEN_KEY) || '',
  }), [user, isLoading, requestOtp, verifyOtp, validateSession, ensurePortalSession, logout]);

  return <StaffAuthContext.Provider value={value}>{children}</StaffAuthContext.Provider>;
};

export const useStaffAuth = () => {
  const value = useContext(StaffAuthContext);
  if (!value) throw new Error('useStaffAuth must be used inside StaffAuthProvider.');
  return value;
};
