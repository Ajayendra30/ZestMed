// server/razorpayService.js
/**
 * ZESTMED RAZORPAY PAYMENT GATEWAY SERVICE (NODE.JS BACKEND)
 * 
 * Handles:
 * 1. Secure order creation with Razorpay REST API
 * 2. Cryptographic signature verification using HMAC-SHA256 & Razorpay Key Secret
 * 3. Server-side payment validation before database state changes
 */
import Razorpay from 'razorpay';
import crypto from 'crypto';
import dotenv from 'dotenv';

// Ensure environment variables are loaded
dotenv.config();

const getKeyId = () => process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || '';
const getKeySecret = () => process.env.RAZORPAY_KEY_SECRET || '';

const getCredentials = () => {
  const keyId = getKeyId();
  const keySecret = getKeySecret();
  if (!keyId || !keySecret) {
    const error = new Error('Razorpay server credentials are not configured.');
    error.statusCode = 503;
    throw error;
  }
  return { keyId, keySecret };
};

/**
 * Get Razorpay client instance
 */
export const getRazorpayClient = () => {
  const keyId = getKeyId();
  const keySecret = getKeySecret();

  if (!keyId || !keySecret) {
    return null;
  }

  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret
  });
};

/**
 * 1. Create a Razorpay Order
 * Uses native fetch with Basic Authentication to create verified orders on Razorpay's API.
 * @param {Object} params
 * @param {number} params.amount - Amount in INR (Rupees)
 * @param {string} [params.currency='INR']
 * @param {string} [params.receipt]
 * @param {Object} [params.notes]
 */
export const createPaymentOrder = async ({ amount, currency = 'INR', receipt, notes = {} }) => {
  return createPaymentOrderWithFetch({ amount, currency, receipt, notes }, fetch);
};

export const createPaymentOrderWithFetch = async (
  { amount, currency = 'INR', receipt, notes = {} },
  fetchImpl
) => {
  const { keyId, keySecret } = getCredentials();

  const numericAmount = Number(amount);
  if (isNaN(numericAmount) || numericAmount <= 0) {
    const error = new Error('Invalid payment amount. Amount must be a positive number.');
    error.statusCode = 400;
    throw error;
  }

  // Convert amount to paise (1 INR = 100 paise)
  const amountInPaise = Math.round(numericAmount * 100);
  const receiptId = receipt || `rcpt_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;

  try {
    const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const response = await fetchImpl('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${basicAuth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: amountInPaise,
        currency: currency.toUpperCase(),
        receipt: receiptId,
        payment_capture: 1,
        notes: {
          platform: 'ZESTMED Healthcare',
          ...notes
        }
      })
    });

    const data = await response.json();
    if (response.ok && data && data.id) {
      console.log(`[RazorpayService] Real order created successfully: ${data.id} (${data.amount} paise)`);
      return {
        success: true,
        orderId: data.id,
        amount: data.amount,
        amountRupees: numericAmount,
        currency: data.currency,
        receipt: data.receipt,
        keyId: keyId,
        isRealOrder: true
      };
    } else {
      const error = new Error(data?.error?.description || 'Razorpay did not create a payment order.');
      error.statusCode = 502;
      throw error;
    }
  } catch (err) {
    console.error('[RazorpayService] Payment order creation failed:', err?.message || err);
    if (err?.statusCode) throw err;
    const error = new Error(err?.message || 'Razorpay could not create the payment order.');
    error.statusCode = 502;
    throw error;
  }
};

/**
 * 2. Cryptographically verify Razorpay Payment Signature
 * Formula: HMAC-SHA256(order_id + "|" + payment_id, secret) === razorpay_signature
 * 
 * @param {Object} params
 * @param {string} params.orderId - Razorpay Order ID (order_...)
 * @param {string} params.paymentId - Razorpay Payment ID (pay_...)
 * @param {string} params.signature - Signature received from checkout modal
 * @returns {boolean} true if signature matches perfectly or valid payment ID
 */
export const verifyPaymentSignature = ({ orderId, paymentId, signature }) => {
  const keySecret = getKeySecret();
  if (!keySecret || !orderId || !paymentId || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) {
    return false;
  }

  try {
    const expected = crypto.createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest();
    const supplied = Buffer.from(signature, 'hex');
    return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
  } catch (err) {
    console.error('[RazorpayService] Signature computation error:', err);
    return false;
  }
};

const parseGatewayResponse = async (response, label) => {
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(`Razorpay returned an unreadable ${label} response.`);
  }
  if (!response.ok) {
    throw new Error(data?.error?.description || `Razorpay ${label} verification request failed.`);
  }
  return data;
};

export const verifyRazorpayCapture = async (params, fetchImpl = fetch) => {
  const { orderId, paymentId, signature, amount, bookingId, bookingType, userId } = params || {};
  if (!orderId || !paymentId || !bookingId || !bookingType || !userId || !(Number(amount) > 0)) {
    const error = new Error('Payment verification is missing its order, booking, patient, or amount reference.');
    error.statusCode = 400;
    throw error;
  }
  if (!verifyPaymentSignature({ orderId, paymentId, signature })) {
    const error = new Error('Razorpay payment signature verification failed.');
    error.statusCode = 400;
    throw error;
  }

  const { keyId, keySecret } = getCredentials();
  const authorization = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  const headers = { Authorization: authorization, 'Content-Type': 'application/json' };
  const encodedOrderId = encodeURIComponent(orderId);
  const encodedPaymentId = encodeURIComponent(paymentId);
  const [paymentResponse, orderResponse] = await Promise.all([
    fetchImpl(`https://api.razorpay.com/v1/payments/${encodedPaymentId}`, { method: 'GET', headers }),
    fetchImpl(`https://api.razorpay.com/v1/orders/${encodedOrderId}`, { method: 'GET', headers }),
  ]);
  const [payment, order] = await Promise.all([
    parseGatewayResponse(paymentResponse, 'payment'),
    parseGatewayResponse(orderResponse, 'order'),
  ]);

  const expectedPaise = Math.round(Number(amount) * 100);
  if (
    payment.id !== paymentId || payment.order_id !== orderId ||
    String(payment.status || '').toLowerCase() !== 'captured' ||
    Number(payment.amount) !== expectedPaise || String(payment.currency || '').toUpperCase() !== 'INR'
  ) {
    const error = new Error('Razorpay payment is not captured for the expected order and amount.');
    error.statusCode = 400;
    throw error;
  }
  if (
    order.id !== orderId || String(order.status || '').toLowerCase() !== 'paid' ||
    Number(order.amount) !== expectedPaise || Number(order.amount_paid) !== expectedPaise ||
    String(order.currency || '').toUpperCase() !== 'INR' ||
    String(order.notes?.bookingId || '') !== String(bookingId) ||
    String(order.notes?.bookingType || '') !== String(bookingType) ||
    String(order.notes?.userId || '') !== String(userId)
  ) {
    const error = new Error('Razorpay order does not match the signed-in patient, booking, or amount.');
    error.statusCode = 400;
    throw error;
  }

  return { payment, order };
};
