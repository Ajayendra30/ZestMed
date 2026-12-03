import { requestStaffOtp, verifyStaffOtp } from '../services/staffAuthService.js';

export const sendStaffOtp = async (req, res) => {
  const result = await requestStaffOtp(req.params.role, req.body?.phone);
  res.status(202).json(result);
};

export const verifyStaffOtpCode = (req, res) => {
  const session = verifyStaffOtp(req.params.role, req.body?.phone, req.body?.otp);
  res.json({ success: true, ...session });
};
