import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { sqliteDatabase } from '../sqliteStore.js';
import { ApiError } from '../utils/apiError.js';

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const OTP_MAX_ATTEMPTS = 4;
const OTP_LOCKOUT_MS = 10 * 60 * 1000;
const OTP_RATE_WINDOW_MS = 5 * 60 * 1000;
const OTP_RATE_MAX = 4;
const PATIENT_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const DEFAULT_PATIENT_TEST_OTP = '123456';

const normalizePhone = (value) => String(value || '').replace(/\D/g, '').slice(-10);
const normalizeRole = (value) => String(value || '').trim().toLowerCase().replaceAll('_', ' ').replace(/\s+/g, ' ');

/**
 * Fixed testing OTP mode is restricted to development or an explicit testing
 * configuration flag (OTP_TEST_MODE=true) and stays disabled in strict production.
 */
const isFixedOtpTestingEnabled = () =>
  process.env.OTP_TEST_MODE === 'true' ||
  (process.env.NODE_ENV === 'development' && process.env.OTP_DEV_MODE === 'true');

const getConfiguredPatientTestOtp = () => {
  if (!isFixedOtpTestingEnabled()) {
    throw new ApiError(
      503,
      'Patient testing OTP authentication is disabled in production.',
      'OTP_TESTING_DISABLED',
    );
  }
  const configured = String(process.env.PATIENT_TEST_OTP || process.env.TEST_OTP || DEFAULT_PATIENT_TEST_OTP).trim();
  if (!/^\d{6}$/.test(configured)) {
    throw new ApiError(503, 'PATIENT_TEST_OTP must be configured as a 6-digit numeric code.', 'AUTH_CONFIGURATION_ERROR');
  }
  return configured;
};

const getSigningSecret = () => {
  const configured = String(process.env.JWT_SECRET || '');
  if (configured.length >= 32) return configured;
  if (process.env.NODE_ENV === 'production' && !isFixedOtpTestingEnabled()) {
    throw new ApiError(503, 'JWT_SECRET must be configured with at least 32 characters.', 'AUTH_CONFIGURATION_ERROR');
  }
  const get = sqliteDatabase.prepare('SELECT value FROM app_metadata WHERE key = ?');
  const set = sqliteDatabase.prepare('INSERT INTO app_metadata(key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING');
  let secret = get.get('patient_jwt_signing_secret')?.value;
  if (!secret) {
    set.run('patient_jwt_signing_secret', randomBytes(48).toString('base64url'));
    secret = get.get('patient_jwt_signing_secret')?.value;
  }
  return secret;
};

const digestOtp = (phone, code) => createHmac('sha256', getSigningSecret()).update(`${phone}:${code}`).digest();
const signJwt = (header, payload) => createHmac('sha256', getSigningSecret()).update(`${header}.${payload}`).digest('base64url');
const readRows = (table) => sqliteDatabase.prepare(`SELECT data_json FROM "${table}"`).all().map(({ data_json }) => JSON.parse(data_json));

const findPatientProfile = (phone) => readRows('profiles').find((row) => normalizePhone(row.phone || row.mobile || row.phone_number) === phone) || null;

const isStaffProfile = (profile) => {
  const profileId = String(profile?.id || profile?.user_id || '');
  const names = [profile?.role, profile?.account_role, profile?.staff_role].filter(Boolean).map(normalizeRole);
  if (profileId) {
    const roleMap = new Map(readRows('roles').map((role) => [String(role.id || role.role_id || ''), normalizeRole(role.name || role.role_name)]));
    for (const assignment of readRows('user_roles')) {
      if (String(assignment.user_id || assignment.profile_id || '') !== profileId) continue;
      names.push(normalizeRole(assignment.role || assignment.role_name || assignment.name || roleMap.get(String(assignment.role_id || ''))));
    }
  }
  return names.some((role) => ['admin', 'administrator', 'super admin', 'super administrator', 'site admin', 'lab', 'lab executive', 'lab staff'].includes(role));
};

const isStaffPhone = (phone) => isStaffProfile(findPatientProfile(phone)) || readRows('lab_executives').some((row) =>
  normalizePhone(row.phone || row.mobile || row.phone_number || row.mobile_number || row.contact) === phone &&
  row.is_active !== false && row.active !== false &&
  !['inactive', 'disabled', 'suspended', 'terminated', 'blocked', 'deleted'].includes(normalizeRole(row.status))
);

export const requestPatientOtp = async (rawPhone) => {
  const phone = normalizePhone(rawPhone);
  if (!/^[6-9]\d{9}$/.test(phone)) throw new ApiError(400, 'Enter a valid 10-digit Indian mobile number.', 'INVALID_PHONE');
  const profile = findPatientProfile(phone);
  if (isStaffPhone(phone) || (profile && ['inactive', 'disabled', 'suspended', 'deleted'].includes(normalizeRole(profile.status)))) {
    throw new ApiError(403, 'This number cannot sign in through the patient portal.', 'PATIENT_ACCOUNT_UNAUTHORIZED');
  }

  const fixedOtp = getConfiguredPatientTestOtp();
  const now = Date.now();
  const previous = sqliteDatabase.prepare('SELECT * FROM patient_auth_challenges WHERE phone = ?').get(phone);
  if (previous?.locked_until > now) throw new ApiError(429, 'Too many failed attempts. Please try again later.', 'OTP_LOCKED');
  if (previous?.resend_after > now) throw new ApiError(429, 'Please wait before requesting another code.', 'OTP_COOLDOWN');
  const windowStarted = !previous || now - previous.request_window_started >= OTP_RATE_WINDOW_MS ? now : previous.request_window_started;
  const requestCount = windowStarted === now ? 1 : previous.request_count + 1;
  if (requestCount > OTP_RATE_MAX) throw new ApiError(429, 'Too many verification requests. Please try again later.', 'OTP_RATE_LIMITED');

  const expiresAt = now + OTP_TTL_MS;
  sqliteDatabase.prepare(`INSERT INTO patient_auth_challenges
    (phone, otp_hash, expires_at, attempts, resend_after, request_window_started, request_count, locked_until)
    VALUES (?, ?, ?, 0, ?, ?, ?, 0)
    ON CONFLICT(phone) DO UPDATE SET otp_hash=excluded.otp_hash, expires_at=excluded.expires_at,
      attempts=0, resend_after=excluded.resend_after, request_window_started=excluded.request_window_started,
      request_count=excluded.request_count, locked_until=0`)
    .run(phone, digestOtp(phone, fixedOtp).toString('hex'), expiresAt, now + RESEND_COOLDOWN_MS, windowStarted, requestCount);

  return {
    success: true,
    message: 'Enter the 6-digit verification code to continue.',
    expiresIn: OTP_TTL_MS / 1000,
    resendAfter: RESEND_COOLDOWN_MS / 1000,
  };
};

const createPatientSession = (phone) => {
  const profile = findPatientProfile(phone);
  if (isStaffPhone(phone)) throw new ApiError(403, 'Staff accounts must use their authorized staff portal.', 'PATIENT_ACCOUNT_UNAUTHORIZED');
  const id = String(profile?.id || phone);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + PATIENT_SESSION_TTL_SECONDS;
  const jti = randomUUID();
  const claims = {
    iss: 'zestmed-api', aud: 'zestmed-patient', sub: id, id, phone,
    name: String(profile?.full_name || profile?.name || 'Patient'),
    ...(profile?.email ? { email: profile.email } : {}), role: 'Patient', jti, iat: now, exp: expiresAt,
  };
  const encodedHeader = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const token = `${encodedHeader}.${encodedPayload}.${signJwt(encodedHeader, encodedPayload)}`;
  sqliteDatabase.prepare(`INSERT INTO auth_sessions (jti, user_id, phone, role, expires_at, revoked_at, created_at)
    VALUES (?, ?, ?, ?, ?, NULL, ?)`).run(jti, id, phone, 'Patient', expiresAt * 1000, now * 1000);
  return { token, user: claims, expiresAt: expiresAt * 1000 };
};

export const verifyPatientOtp = (rawPhone, rawCode) => {
  const phone = normalizePhone(rawPhone);
  const code = String(rawCode || '').trim();
  if (!/^[6-9]\d{9}$/.test(phone) || !/^\d{6}$/.test(code)) throw new ApiError(400, 'Enter a valid mobile number and 6-digit code.', 'INVALID_OTP_INPUT');

  const fixedOtp = getConfiguredPatientTestOtp();
  const now = Date.now();
  const challenge = sqliteDatabase.prepare('SELECT * FROM patient_auth_challenges WHERE phone = ?').get(phone);
  if (challenge?.locked_until > now) throw new ApiError(429, 'Too many failed attempts. Please try again later.', 'OTP_LOCKED');

  if (challenge && challenge.expires_at <= now) {
    sqliteDatabase.prepare('DELETE FROM patient_auth_challenges WHERE phone = ?').run(phone);
    throw new ApiError(401, 'The verification session expired. Request a new code and try again.', 'OTP_INVALID_OR_EXPIRED');
  }

  const supplied = digestOtp(phone, code);
  const expected = digestOtp(phone, fixedOtp);
  const valid = expected.length === supplied.length && timingSafeEqual(expected, supplied);
  if (!valid) {
    const attempts = (challenge?.attempts || 0) + 1;
    const lockedUntil = attempts >= OTP_MAX_ATTEMPTS ? now + OTP_LOCKOUT_MS : 0;
    const remaining = Math.max(0, OTP_MAX_ATTEMPTS - attempts);
    sqliteDatabase.prepare(`INSERT INTO patient_auth_challenges
      (phone, otp_hash, expires_at, attempts, resend_after, request_window_started, request_count, locked_until)
      VALUES (?, ?, ?, ?, 0, ?, 1, ?)
      ON CONFLICT(phone) DO UPDATE SET attempts=excluded.attempts, locked_until=excluded.locked_until`)
      .run(phone, expected.toString('hex'), challenge?.expires_at || (now + OTP_TTL_MS), attempts, challenge?.request_window_started || now, lockedUntil);
    throw new ApiError(
      lockedUntil ? 429 : 401,
      lockedUntil
        ? 'Too many failed attempts. This number is temporarily locked for 10 minutes.'
        : `Incorrect OTP entered. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      lockedUntil ? 'OTP_LOCKED' : 'OTP_INCORRECT',
      { attemptsRemaining: remaining },
    );
  }

  const profile = findPatientProfile(phone);
  if (isStaffPhone(phone) || (profile && ['inactive', 'disabled', 'suspended', 'deleted'].includes(normalizeRole(profile.status)))) {
    sqliteDatabase.prepare('DELETE FROM patient_auth_challenges WHERE phone = ?').run(phone);
    throw new ApiError(403, 'Staff accounts must use their authorized staff portal.', 'PATIENT_ACCOUNT_UNAUTHORIZED');
  }

  sqliteDatabase.prepare('DELETE FROM patient_auth_challenges WHERE phone = ?').run(phone);
  const existingUser = profile ? {
    id: String(profile.id || profile.user_id || phone),
    name: String(profile.full_name || profile.name || 'Patient'),
    phone: `+91 ${phone}`,
    email: profile.email || `${phone}@patient.zestmed.com`,
    age: profile.age || 30,
    gender: profile.gender || 'Not Specified',
    city: profile.city || 'Guwahati',
    avatar: profile.avatar || profile.image_url || '',
    role: 'Patient',
  } : null;
  return { success: true, isNewUser: !profile, existingUser, ...createPatientSession(phone) };
};

export const verifyPatientAccessToken = (token) => {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [encodedHeader, encodedPayload, signature] = parts;
  try {
    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
    const claims = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (header.alg !== 'HS256' || header.typ !== 'JWT' || claims.iss !== 'zestmed-api' || claims.aud !== 'zestmed-patient' || claims.role !== 'Patient') return null;
    const expected = Buffer.from(signJwt(encodedHeader, encodedPayload), 'base64url');
    const supplied = Buffer.from(signature, 'base64url');
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
    const now = Math.floor(Date.now() / 1000);
    if (!claims.sub || !claims.jti || !/^[6-9]\d{9}$/.test(normalizePhone(claims.phone)) || !claims.exp || claims.exp <= now || claims.iat > now + 30) return null;
    const session = sqliteDatabase.prepare('SELECT * FROM auth_sessions WHERE jti = ?').get(claims.jti);
    if (!session || session.revoked_at || session.expires_at <= Date.now() || session.role !== 'Patient') return null;
    if (String(session.user_id) !== String(claims.sub) || normalizePhone(session.phone) !== normalizePhone(claims.phone)) return null;
    if (isStaffPhone(normalizePhone(claims.phone))) return null;
    return claims;
  } catch {
    return null;
  }
};

export const revokePatientSession = (jti) => {
  if (jti) sqliteDatabase.prepare('UPDATE auth_sessions SET revoked_at = ? WHERE jti = ? AND role = ? AND revoked_at IS NULL')
    .run(Date.now(), String(jti), 'Patient');
};
