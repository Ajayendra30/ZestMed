import React, { createContext, useContext, useState, useEffect } from 'react';
import { useToast } from './ToastContext';
import { resolveApiUrl } from '../lib/apiUrl';
import {
  getRegisteredPatient,
  saveRegisteredPatient,
  normalizePhone,
  purgeRahulVermaFromStorage,
  checkPhoneUniqueness
} from '../utils/patientRegistry';
import {
  createAuthSession,
  validateAuthSession,
  terminateAuthSession,
  recordLoginHistory,
  resolveUserRole,
  getTargetDashboardForRole,
  checkUserRegistrationByPhone,
} from '../services/otpAuthService';
import { getPatientProfile, savePatientProfile } from '../services/databaseService';

const AuthContext = createContext(null);

const hasVerifiedPatientToken = (phone) => {
  try {
    const token = sessionStorage.getItem('zestmed_patient_token');
    if (!token || !token.startsWith('zm_pat_')) return false;
    const meta = JSON.parse(sessionStorage.getItem('zestmed_patient_token_meta') || 'null');
    const tokenPhone = normalizePhone(meta?.phone || '');
    return meta?.role === 'Patient' && tokenPhone === normalizePhone(phone) && Number(meta?.expiresAt || 0) > Date.now();
  } catch {
    return false;
  }
};

const revokeStoredPatientToken = () => {
  const token = sessionStorage.getItem('zestmed_patient_token');
  if (token) fetch(resolveApiUrl('/api/v1/patient-auth/logout'), { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  sessionStorage.removeItem('zestmed_patient_token');
  sessionStorage.removeItem('zestmed_patient_token_meta');
};

export const AuthProvider = ({ children }) => {
  const { addToast } = useToast();

  const [user, setUser] = useState(() => {
    try {
      purgeRahulVermaFromStorage();
      // Ensure legacy localStorage sessions are purged so other tabs aren't contaminated
      localStorage.removeItem('zestmed_user');
      localStorage.removeItem('zestmed_auth_session');

      // Tab-isolated session: read exclusively from sessionStorage
      const saved = sessionStorage.getItem('zestmed_user');
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        // Automatically migrate legacy "Verified Patient", generic "Patient", or stale "Rahul Verma" to actual registered name
        const cleanParsedPhone = normalizePhone(parsed.contact || parsed.phone || '');
        if (!parsed.name || parsed.name === 'Verified Patient' || parsed.name === 'Patient' || parsed.name.startsWith('Patient ') || parsed.name === 'Rahul Verma') {
          const registered = getRegisteredPatient(cleanParsedPhone);
          let savedName = '';
          try {
            const sp = localStorage.getItem('zestmed_patient_profile');
            if (sp) {
              const p = JSON.parse(sp);
              if (p?.name && p.name !== 'Verified Patient' && !p.name.startsWith('Patient') && p.name !== 'Rahul Verma' && normalizePhone(p.phone) === cleanParsedPhone) {
                savedName = p.name;
              }
            }
          } catch (_) {}
          parsed.name = registered?.name || savedName || 'Patient';
        }
        if (parsed.name === 'Rahul Verma') {
          parsed.name = 'Patient';
        }
        if (parsed.email && parsed.email.includes('rahul.verma')) {
          parsed.email = parsed.email.replace(/rahul\.verma/gi, 'patient');
        }
        // Ensure role is valid and restore stored avatar if present
        parsed.role = resolveUserRole(parsed.contact || parsed.phone || '', parsed.role);
        if (!parsed.avatar && cleanParsedPhone) {
          const registered = getRegisteredPatient(cleanParsedPhone);
          let scopedAvatar = '';
          try {
            const scoped = JSON.parse(localStorage.getItem(`zestmed_patient_profile:${cleanParsedPhone}`) || 'null');
            scopedAvatar = scoped?.avatar || scoped?.image_url || '';
          } catch (_) {}
          parsed.avatar = registered?.avatar || scopedAvatar || '';
        }
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  });

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // 'login' or 'register'

  // Validate session on mount & hydrate profile avatar from SQLite
  useEffect(() => {
    if (!user) return;
    const sessionResult = validateAuthSession();
    if (!sessionResult.isValid && sessionResult.reason === 'SESSION_EXPIRED') {
      logout(true); // Expired session logout
      return;
    }
    const cleanPhone = normalizePhone(user.contact || user.phone || '');
    if (!cleanPhone) return;
    let isMounted = true;
    getPatientProfile(cleanPhone)
      .then((profile) => {
        if (!isMounted || !profile) return;
        const updates = {};
        const dbAvatar = profile.avatar || profile.image_url || '';
        const dbAge = profile.age !== undefined && profile.age !== null && String(profile.age).trim() !== '' ? profile.age : '';
        const dbGender = profile.gender && !['not specified', 'unknown'].includes(String(profile.gender).trim().toLowerCase()) ? profile.gender : '';
        const dbBloodGroup = profile.blood_group || profile.bloodGroup || '';
        const dbEmergency = profile.emergency_contact || profile.emergencyContact || '';
        if (dbAvatar && dbAvatar !== user.avatar) updates.avatar = dbAvatar;
        if (dbAge !== '' && String(dbAge) !== String(user.age ?? '')) updates.age = dbAge;
        if (dbGender && dbGender !== user.gender) updates.gender = dbGender;
        if (dbBloodGroup && dbBloodGroup !== user.bloodGroup) updates.bloodGroup = dbBloodGroup;
        if (dbEmergency && dbEmergency !== user.emergencyContact) updates.emergencyContact = dbEmergency;
        if (Object.keys(updates).length > 0) {
          updateUser(updates);
        }
      })
      .catch(() => {});
    return () => { isMounted = false; };
  }, [user?.id, user?.phone, user?.contact]);

  // Global listener for opening auth modal from authGuard or anywhere in the app
  useEffect(() => {
    const handleGlobalOpenAuth = (e) => {
      const mode = e.detail?.mode || 'login';
      setAuthMode(mode);
      setIsAuthModalOpen(true);
    };

    window.addEventListener('zestmed:open-auth', handleGlobalOpenAuth);
    return () => {
      window.removeEventListener('zestmed:open-auth', handleGlobalOpenAuth);
    };
  }, []);

  // Sync user state with sessionStorage and active tab session
  useEffect(() => {
    try {
      if (user) {
        sessionStorage.setItem('zestmed_user', JSON.stringify(user));
        createAuthSession(user);
        localStorage.removeItem('zestmed_user');
      } else {
        sessionStorage.removeItem('zestmed_user');
        terminateAuthSession();
      }
    } catch (e) {
      console.error(e);
    }
  }, [user]);

  // Login via Mobile Phone OTP
  const loginWithPhoneOtp = (phoneNumber, name = '', extraData = {}) => {
    purgeRahulVermaFromStorage();
    const cleanPhone = normalizePhone(phoneNumber);
    if (!hasVerifiedPatientToken(cleanPhone)) {
      addToast('Verify your mobile number before signing in.', 'error');
      return null;
    }

    const registered = getRegisteredPatient(cleanPhone);

    // Check if there is a saved profile name/avatar in localStorage
    let savedProfileName = '';
    let savedProfileAvatar = '';
    try {
      const scopedProfileRaw = localStorage.getItem(`zestmed_patient_profile:${cleanPhone}`);
      const legacyProfileRaw = localStorage.getItem('zestmed_patient_profile');
      for (const raw of [scopedProfileRaw, legacyProfileRaw]) {
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (normalizePhone(parsed?.phone || parsed?.contact || '') === cleanPhone) {
          if (!savedProfileName && parsed?.name && parsed.name !== 'Verified Patient' && !parsed.name.startsWith('Patient') && parsed.name !== 'Rahul Verma') {
            savedProfileName = parsed.name;
          }
          if (!savedProfileAvatar && (parsed?.avatar || parsed?.image_url)) {
            savedProfileAvatar = parsed.avatar || parsed.image_url;
          }
        }
      }
    } catch (_) {}

    // Resolve actual registered patient name (avoid generic 'Patient' or 'Rahul Verma')
    const resolvedName = (name && name.trim() && name.trim() !== 'Verified Patient' && !name.trim().startsWith('Patient') && name.trim() !== 'Rahul Verma')
      ? name.trim()
      : (registered && registered.name && registered.name !== 'Verified Patient' && !registered.name.startsWith('Patient') && registered.name !== 'Rahul Verma')
      ? registered.name
      : (savedProfileName || '');

    // Resolve user role based on phone or explicitly supplied role
    const resolvedRole = resolveUserRole(cleanPhone, extraData.role || registered?.role);

    const stableId = registered?.id || extraData.id || `ZM-PAT-${cleanPhone.slice(-4)}`;
    const stableUhid = registered?.uhid || extraData.uhid || stableId;

    const userObj = {
      id: stableId,
      uhid: stableUhid,
      name: resolvedName || 'Patient',
      contact: `+91 ${cleanPhone}`,
      phone: `+91 ${cleanPhone}`,
      cleanPhone,
      email: (registered?.email && !registered.email.includes('rahul.verma'))
        ? registered.email
        : (extraData.email || `${cleanPhone}@patient.zestmed.com`),
      avatar: extraData?.avatar || extraData?.image_url || registered?.avatar || savedProfileAvatar || '',
      role: resolvedRole,
      authMethod: 'phone_otp',
      memberSince: registered?.registeredAt || extraData.registeredAt || 'Nov 2026',
      age: registered?.age ?? extraData.age ?? '',
      gender: registered?.gender || extraData.gender || '',
      bloodGroup: registered?.bloodGroup || extraData.bloodGroup || '',
      emergencyContact: registered?.emergencyContact || extraData.emergencyContact || '',
      city: registered?.city || extraData.city || 'Guwahati, Assam',
      address: registered?.address || extraData.address || '',
      allergies: registered?.allergies || extraData.allergies || '',
      conditions: registered?.conditions || extraData.conditions || '',
      medications: registered?.medications || extraData.medications || '',
      vitals: registered?.vitals || extraData.vitals || null
    };

    // Save newly provided patient details to central registry (enforcing 1 number -> 1 user)
    if (resolvedName && !resolvedName.startsWith('Patient') && resolvedName !== 'Rahul Verma') {
      saveRegisteredPatient(cleanPhone, resolvedName, userObj);
    }

    try {
      sessionStorage.setItem('zestmed_user', JSON.stringify(userObj));
      createAuthSession(userObj);
      localStorage.setItem('zestmed_patient_profile', JSON.stringify(userObj));
      if (userObj.allergies) localStorage.setItem('zestmed_allergies', userObj.allergies);
      if (userObj.conditions) localStorage.setItem('zestmed_conditions', userObj.conditions);
      if (userObj.medications) localStorage.setItem('zestmed_medications', userObj.medications);
      if (userObj.vitals) localStorage.setItem('zestmed_patient_vitals', JSON.stringify(userObj.vitals));
      localStorage.removeItem('zestmed_user');
      localStorage.removeItem('zestmed_auth_session');
    } catch (_) {}

    setUser(userObj);
    setIsAuthModalOpen(false);

    // Record login in audit history
    recordLoginHistory({
      phone: cleanPhone,
      userId: userObj.id,
      userName: userObj.name,
      role: userObj.role,
      method: 'phone_otp',
      status: 'SUCCESS',
      reason: 'OTP verified successfully'
    });

    addToast(`Welcome to ZESTMED, ${userObj.name}!`, 'success');
    return userObj;
  };

  // Setup user profile after first-time login (Step 3)
  const setupUserProfile = (cleanPhone, profileData = {}) => {
    purgeRahulVermaFromStorage();
    const clean = normalizePhone(cleanPhone);
    if (!hasVerifiedPatientToken(clean)) {
      addToast('Verify your mobile number before setting up your profile.', 'error');
      return null;
    }
    const resolvedRole = resolveUserRole(clean, profileData.role || 'Patient');

    const existing = getRegisteredPatient(clean);
    const stableId = existing?.id || `ZM-PAT-${clean.slice(-4)}`;
    const stableUhid = existing?.uhid || stableId;

    const userObj = {
      id: stableId,
      uhid: stableUhid,
      name: (profileData.name || existing?.name || 'New Patient').trim(),
      contact: `+91 ${clean}`,
      phone: `+91 ${clean}`,
      cleanPhone: clean,
      email: profileData.email || existing?.email || `${clean}@patient.zestmed.com`,
      role: resolvedRole,
      authMethod: 'phone_otp',
      memberSince: existing?.registeredAt || new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
      age: profileData.age ? parseInt(profileData.age, 10) : (existing?.age ?? ''),
      gender: profileData.gender || existing?.gender || '',
      bloodGroup: profileData.bloodGroup || existing?.bloodGroup || '',
      emergencyContact: profileData.emergencyContact || existing?.emergencyContact || '',
      city: profileData.city || existing?.city || 'Guwahati, Assam',
      address: profileData.address || existing?.address || '',
      avatar: profileData.avatar || existing?.avatar || '',
      allergies: existing?.allergies || '',
      conditions: existing?.conditions || '',
      medications: existing?.medications || '',
      vitals: existing?.vitals || null
    };

    // Save strictly to registry and SQLite profiles (enforcing 1 number -> 1 user)
    saveRegisteredPatient(clean, userObj.name, userObj);
    savePatientProfile({
      phone: clean,
      name: userObj.name,
      city: userObj.city,
    }).catch(() => {});
    try {
      sessionStorage.setItem('zestmed_user', JSON.stringify(userObj));
      createAuthSession(userObj);
      localStorage.setItem('zestmed_patient_profile', JSON.stringify(userObj));
      if (userObj.allergies) localStorage.setItem('zestmed_allergies', userObj.allergies);
      if (userObj.conditions) localStorage.setItem('zestmed_conditions', userObj.conditions);
      if (userObj.medications) localStorage.setItem('zestmed_medications', userObj.medications);
      if (userObj.vitals) localStorage.setItem('zestmed_patient_vitals', JSON.stringify(userObj.vitals));
      localStorage.removeItem('zestmed_user');
      localStorage.removeItem('zestmed_auth_session');
    } catch (_) {}

    setUser(userObj);
    setIsAuthModalOpen(false);

    recordLoginHistory({
      phone: clean,
      userId: userObj.id,
      userName: userObj.name,
      role: userObj.role,
      method: 'new_registration',
      status: 'SUCCESS',
      reason: 'New user profile completed'
    });

    addToast(`Welcome to ZESTMED, ${userObj.name}!`, 'success');
    return userObj;
  };

  // Login via Google Sign-In
  const loginWithGoogle = (googleData = null) => {
    purgeRahulVermaFromStorage();
    revokeStoredPatientToken();
    const userObj = googleData || {
      id: `usr_g_${Date.now().toString(36)}`,
      name: 'Patient',
      contact: '',
      phone: '',
      email: '',
      avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80',
      role: 'Patient',
      authMethod: 'google',
      memberSince: 'Nov 2026',
    };
    try {
      sessionStorage.setItem('zestmed_user', JSON.stringify(userObj));
      createAuthSession(userObj);
      localStorage.removeItem('zestmed_user');
      localStorage.removeItem('zestmed_auth_session');
    } catch (_) {}

    setUser(userObj);
    setIsAuthModalOpen(false);

    recordLoginHistory({
      phone: userObj.phone,
      userId: userObj.id,
      userName: userObj.name,
      role: userObj.role,
      method: 'google',
      status: 'SUCCESS',
      reason: 'Google Sign-In successful'
    });

    addToast(`Welcome to ZESTMED, ${userObj.name}!`, 'success');
    return userObj;
  };

  // Kept for backward compatibility
  const loginDemo = (phoneOrEmail, name = 'Patient') => {
    loginWithPhoneOtp(phoneOrEmail, name);
  };

  // Secure Logout (Clears user, session, tokens, and active cache)
  const logout = (wasExpired = false) => {
    if (user) {
      recordLoginHistory({
        phone: user.phone || user.contact,
        userId: user.id,
        userName: user.name,
        role: user.role,
        method: user.authMethod || 'manual_logout',
        status: 'SUCCESS',
        reason: wasExpired ? 'Session expired' : 'User clicked logout'
      });
    }

    const patientToken = sessionStorage.getItem('zestmed_patient_token');
    if (patientToken) {
      fetch(resolveApiUrl('/api/v1/patient-auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${patientToken}` },
      }).catch(() => {});
    }

    terminateAuthSession();
    setUser(null);
    sessionStorage.removeItem('zestmed_user');
    sessionStorage.removeItem('zestmed_auth_session');
    sessionStorage.removeItem('zestmed_patient_token');
    sessionStorage.removeItem('zestmed_patient_active_tab');
    localStorage.removeItem('zestmed_user');
    localStorage.removeItem('zestmed_auth_session');

    // Notify other components in this tab
    window.dispatchEvent(new CustomEvent('zestmed:logout'));

    if (wasExpired) {
      addToast('Your session has expired. Please log in again for your security.', 'warning');
    } else {
      addToast('You have been logged out securely.', 'info');
    }
  };

  const updateUser = (updatedFields) => {
    setUser((prev) => {
      const updated = { ...(prev || {}), ...updatedFields };
      try {
        sessionStorage.setItem('zestmed_user', JSON.stringify(updated));
        localStorage.removeItem('zestmed_user');
        const cleanPhone = normalizePhone(updated.contact || updated.phone || '');
        if (cleanPhone && updated.name && !updated.name.startsWith('Patient')) {
          saveRegisteredPatient(cleanPhone, updated.name, updated);
        }
      } catch (e) {
        console.error(e);
      }
      return updated;
    });
  };

  const openAuth = (mode = 'login') => {
    setAuthMode(mode);
    setIsAuthModalOpen(true);
  };

  const closeAuth = () => {
    setIsAuthModalOpen(false);
  };

  return (
    <AuthContext.Provider value={{
      user,
      isLoggedIn: !!user,
      loginWithPhoneOtp,
      setupUserProfile,
      loginWithGoogle,
      loginDemo,
      logout,
      updateUser,
      isAuthModalOpen,
      authMode,
      setAuthMode,
      openAuth,
      closeAuth,
      getTargetDashboardForRole
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
