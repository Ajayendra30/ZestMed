import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Clock3, HeartPulse, LoaderCircle, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import { useStaffAuth } from '../context/StaffAuthContext';
import { resolveStaffLoginRedirect } from '../utils/dashboardNavigation';
import logo from '../assets/logo.png';

const normalizePhone = (phone) => String(phone || '').replace(/\D/g, '').slice(-10);
const portalDetails = {
  admin: { title: 'Admin Login', subtitle: 'Secure access for authorized administrators', label: 'Administrator Portal', fallback: '/admin' },
  lab: { title: 'Lab Executive Login', subtitle: 'Secure access for authorized laboratory staff', label: 'Lab Operations Portal', fallback: '/lab' },
};

export default function StaffLoginPage({ role }) {
  const details = portalDetails[role] || portalDetails.admin;
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, isLoading, requestOtp, verifyOtp } = useStaffAuth();
  const [step, setStep] = useState(1);
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [developmentOtp, setDevelopmentOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [expiresIn, setExpiresIn] = useState(0);

  const redirectTo = useMemo(() => {
    const requested = searchParams.get('redirect') || location.state?.from || '';
    return resolveStaffLoginRedirect(role, requested);
  }, [location.state, role, searchParams]);

  useEffect(() => {
    if (!isLoading && user) {
      const normalized = String(user.role || '').toLowerCase().replaceAll('_', ' ');
      const matches = role === 'admin'
        ? ['admin', 'administrator', 'super admin', 'super administrator', 'site admin'].includes(normalized)
        : ['lab executive', 'lab staff', 'lab'].includes(normalized);
      if (matches) navigate(redirectTo, { replace: true });
    }
  }, [isLoading, user, role, navigate, redirectTo]);

  useEffect(() => {
    if (!resendIn && !expiresIn) return undefined;
    const timer = window.setInterval(() => {
      setResendIn((current) => Math.max(0, current - 1));
      setExpiresIn((current) => Math.max(0, current - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendIn > 0 || expiresIn > 0]);

  const handleRequestOtp = async (event) => {
    event.preventDefault();
    setError('');
    setInfo('');
    setDevelopmentOtp('');
    const cleanPhone = normalizePhone(phone);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }
    setBusy(true);
    const result = await requestOtp(role, cleanPhone);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    // An unknown number intentionally receives the same generic API response
    // as an eligible staff account. Do not claim a code was issued unless the
    // backend confirms a real expiring challenge was delivered.
    if (!result.expiresIn) {
      setInfo(result.message || 'If this number is registered for this portal, a verification code has been sent.');
      return;
    }
    setPhone(cleanPhone);
    setStep(2);
    setOtp('');
    setResendIn(result.resendAfter || 30);
    setExpiresIn(result.expiresIn || 300);
    setDevelopmentOtp('');
    setInfo(result.message || 'If this number is registered for this portal, proceed to enter your verification code.');
  };

  const handleVerifyOtp = async (event) => {
    event.preventDefault();
    setError('');
    if (otp.length !== 6) {
      setError('Enter the full 6-digit verification code.');
      return;
    }
    setBusy(true);
    const result = await verifyOtp(role, phone, otp);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (!result.user) {
      setStep(1);
      setOtp('');
      setResendIn(0);
      setExpiresIn(0);
      setDevelopmentOtp('');
      setInfo(result.message || 'If this number is registered for this portal, proceed to enter your verification code.');
      return;
    }
    navigate(redirectTo, { replace: true });
  };

  const handleResend = async () => {
    if (resendIn > 0 || busy) return;
    setError('');
    setBusy(true);
    const result = await requestOtp(role, phone);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setOtp('');
    setResendIn(result.resendAfter || 30);
    setExpiresIn(result.expiresIn || 300);
    setDevelopmentOtp('');
    setInfo(result.message || 'Please enter the 6-digit verification code.');
  };

  return (
    <main className="min-h-screen bg-[#F4F7FB] flex items-center justify-center px-4 py-8 font-sans">
      <section className="w-full max-w-[460px] overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">
        <header className="bg-[#0B2238] px-7 py-6 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white">
              <img src={logo} alt="ZESTMED" className="h-9 w-9 object-contain" />
            </div>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-teal-300">{details.label}</div>
              <h1 className="mt-1 text-xl font-black">{details.title}</h1>
            </div>
          </div>
        </header>

        <div className="space-y-5 px-7 py-7">
          <div className="flex items-start gap-3 rounded-2xl border border-teal-100 bg-teal-50/70 p-4">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#007A64]">
              <HeartPulse className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-[#0B2238]">{step === 1 ? 'Verify your staff account' : 'Verify your mobile number'}</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{details.subtitle}. Access is granted only to an active account with the correct role.</p>
            </div>
          </div>

          {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm font-medium text-rose-700">{error}</div>}
          {info && <div role="status" className="rounded-xl border border-teal-100 bg-teal-50 px-3 py-2.5 text-xs font-medium text-teal-800">{info}</div>}

          {step === 1 ? (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <label className="block text-xs font-bold text-slate-700" htmlFor="staff-phone">Registered mobile number</label>
              <div className="flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-3 focus-within:border-[#007A64] focus-within:ring-2 focus-within:ring-[#007A64]/15">
                <Smartphone className="h-5 w-5 text-[#007A64]" />
                <span className="border-r border-slate-200 pr-2 text-sm font-bold text-slate-600">+91</span>
                <input
                  id="staff-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  maxLength={10}
                  required
                  value={phone}
                  onChange={(event) => setPhone(normalizePhone(event.target.value))}
                  placeholder="10-digit mobile number"
                  className="w-full bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                  disabled={busy}
                />
              </div>
              <button type="submit" disabled={busy || normalizePhone(phone).length !== 10} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#007A64] py-3.5 text-sm font-extrabold text-white shadow-md transition hover:bg-[#006852] disabled:cursor-not-allowed disabled:bg-slate-300">
                {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                {busy ? 'Sending code…' : 'Send 6-Digit OTP'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Code sent to <strong className="text-slate-800">+91 {phone}</strong></span>
                <span className="inline-flex items-center gap-1 font-bold text-[#007A64]"><Clock3 className="h-3.5 w-3.5" />{Math.floor(expiresIn / 60)}:{String(expiresIn % 60).padStart(2, '0')}</span>
              </div>
              <label className="block text-xs font-bold text-slate-700" htmlFor="staff-otp">6-digit verification code</label>
              <input
                id="staff-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={otp}
                onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-center text-2xl font-black tracking-[0.45em] text-slate-900 outline-none focus:border-[#007A64] focus:ring-2 focus:ring-[#007A64]/15"
                placeholder="••••••"
                disabled={busy || expiresIn <= 0}
              />
              {developmentOtp && (
                <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                  <strong className="block">Development-only OTP (SMS not configured)</strong>
                  <span className="mt-1 inline-block font-mono text-base font-black tracking-widest">{developmentOtp}</span>
                  <span className="mt-1 block">This generated code is still verified by the server and is never shown in production.</span>
                </div>
              )}
              <div className="flex items-center justify-between text-xs">
                <button type="button" onClick={() => { setStep(1); setOtp(''); setError(''); setInfo(''); setDevelopmentOtp(''); }} className="inline-flex items-center gap-1 font-bold text-slate-600 hover:text-[#007A64]">
                  <ArrowLeft className="h-3.5 w-3.5" /> Change number
                </button>
                <button type="button" onClick={handleResend} disabled={resendIn > 0 || busy} className="inline-flex items-center gap-1 font-bold text-[#007A64] disabled:text-slate-400">
                  <RefreshCw className="h-3.5 w-3.5" />{resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
                </button>
              </div>
              <button type="submit" disabled={busy || otp.length !== 6 || expiresIn <= 0} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#007A64] py-3.5 text-sm font-extrabold text-white shadow-md transition hover:bg-[#006852] disabled:cursor-not-allowed disabled:bg-slate-300">
                {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                {busy ? 'Verifying…' : <>Verify &amp; Continue <ArrowRight className="h-4 w-4" /></>}
              </button>
              {expiresIn <= 0 && <p className="text-center text-xs font-semibold text-rose-600">This code expired. Request a new one to continue.</p>}
            </form>
          )}

          <div className="flex items-center justify-center gap-1.5 border-t border-slate-100 pt-4 text-[11px] font-semibold text-slate-400">
            <ShieldCheck className="h-4 w-4 text-[#007A64]" /> Only authorized staff accounts can sign in
          </div>
        </div>
      </section>
    </main>
  );
}
