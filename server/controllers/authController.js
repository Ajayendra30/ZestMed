import { getModel } from '../models/index.js';
import { ApiError } from '../utils/apiError.js';
import { revokeStaffSession } from '../services/staffAuthService.js';

const profiles = getModel('profiles');

export const getCurrentSession = (req, res) => {
  if (!req.user) throw new ApiError(401, 'No authenticated session was provided.', 'AUTHENTICATION_REQUIRED');
  const phone = String(req.user.phone || req.user.contact || '').replace(/\D/g, '').slice(-10);
  const profile = phone ? profiles.findBy('phone', phone, req.user) : null;
  res.json({ success: true, user: req.user, profile });
};

export const endSession = (req, res) => {
  if (req.authType === 'staff-session') revokeStaffSession(req.user.jti);
  res.json({ success: true, message: 'Session ended.' });
};
