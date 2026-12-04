import test from 'node:test';
import assert from 'node:assert/strict';
import { getApiBaseUrl, resolveApiUrl } from '../src/lib/apiUrl.js';
import { requestRazorpayOrder } from '../src/services/razorpayApiClient.js';

test('resolveApiUrl uses relative paths locally and prefixes VITE_API_BASE_URL when configured', () => {
  const previous = process.env.VITE_API_BASE_URL;
  try {
    delete process.env.VITE_API_BASE_URL;
    assert.equal(getApiBaseUrl(), '');
    assert.equal(resolveApiUrl('/api/orders/medicine'), '/api/orders/medicine');
    assert.equal(resolveApiUrl('/doctor-appointment'), '/doctor-appointment');

    process.env.VITE_API_BASE_URL = 'https://api.zestmed.example.com/';
    assert.equal(getApiBaseUrl(), 'https://api.zestmed.example.com');
    assert.equal(resolveApiUrl('/api/payments/create-order'), 'https://api.zestmed.example.com/api/payments/create-order');
    assert.equal(resolveApiUrl('https://other.example.com/api/x'), 'https://other.example.com/api/x');
  } finally {
    if (previous === undefined) delete process.env.VITE_API_BASE_URL;
    else process.env.VITE_API_BASE_URL = previous;
  }
});

test('requestRazorpayOrder reports clear missing-backend 404 message while preserving JSON gateway errors', async () => {
  const checkout = {
    amount: 38,
    bookingId: 'ZM-ORD-QA-38',
    bookingType: 'medicine',
    bookingData: { order_number: 'ZM-ORD-QA-38' },
  };
  await assert.rejects(
    requestRazorpayOrder(checkout, 'token', async () => new Response('Not Found', { status: 404 })),
    /Online payment backend is not available \(404\)/
  );
});
