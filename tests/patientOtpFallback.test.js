import test from 'node:test';
import assert from 'node:assert/strict';

const createStorage = () => {
  const store = new Map();
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
};

globalThis.localStorage = createStorage();
globalThis.sessionStorage = createStorage();

const { requestOtp, verifyOtpCode } = await import('../src/services/otpAuthService.js');

const withMockFetch = async (fn, run) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fn;
  try {
    return await run();
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.localStorage.clear();
    globalThis.sessionStorage.clear();
  }
};

test('patient OTP flow falls back cleanly when auth backend returns 404 or is unreachable (static Vercel)', async () => {
  await withMockFetch(
    async () => new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain' } }),
    async () => {
      const req = await requestOtp('9527272727');
      assert.equal(req.success, true);
      assert.equal(req.isFallback, true);
      assert.equal(req.phone, '9527272727');

      const bad = await verifyOtpCode('9527272727', '000000');
      assert.equal(bad.success, false);
      assert.equal(bad.attemptsRemaining, 3);

      const ok = await verifyOtpCode('9527272727', '123456');
      assert.equal(ok.success, true);
      assert.equal(ok.isFallback, true);
      assert.ok(ok.token.startsWith('zm_pat_'));
      assert.equal(ok.user.role, 'Patient');
      assert.equal(globalThis.sessionStorage.getItem('zestmed_patient_token'), ok.token);
    }
  );

  await withMockFetch(
    async () => {
      throw new TypeError('Failed to fetch');
    },
    async () => {
      const req = await requestOtp('9527272727');
      assert.equal(req.success, true);
      const ok = await verifyOtpCode('9527272727', '123456');
      assert.equal(ok.success, true);
    }
  );
});

test('patient OTP blocks staff numbers in fallback and preserves real backend JSON errors (e.g. 503)', async () => {
  await withMockFetch(
    async () => new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain' } }),
    async () => {
      const staffRes = await requestOtp('9999999999');
      assert.equal(staffRes.success, false);
      assert.match(staffRes.error, /cannot sign in through the patient portal/i);
    }
  );

  await withMockFetch(
    async () => new Response(JSON.stringify({
      success: false,
      error: 'OTP_TESTING_DISABLED',
      message: 'Patient testing OTP authentication is disabled in production.',
    }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    }),
    async () => {
      const prodRes = await requestOtp('9527272727');
      assert.equal(prodRes.success, false);
      assert.equal(prodRes.code, 'OTP_TESTING_DISABLED');
    }
  );
});
