import { resolveApiUrl } from '../lib/apiUrl.js';

const postJson = async (path, payload, token, fetchImpl) => {
  if (!token) throw new Error('Please sign in before starting checkout.');
  let response;
  try {
    response = await fetchImpl(resolveApiUrl(path), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('The payment service could not be reached. Please retry.');
  }

  let data;
  try {
    const text = await response.text();
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(
      response.status === 404
        ? 'Online payment backend is not available (404). Deploy the backend server or configure VITE_API_BASE_URL.'
        : 'The payment service returned an invalid response. Please retry.'
    );
  }
  if (response.status === 404 && !data) {
    throw new Error('Online payment backend is not available (404). Deploy the backend server or configure VITE_API_BASE_URL.');
  }
  return { response, data };
};

export const requestRazorpayOrder = async ({
  amount, bookingId, bookingType, customer, description, bookingData,
}, token, fetchImpl = fetch) => {
  if (!(Number(amount) > 0)) throw new Error('Checkout is missing a valid payment amount.');
  if (!bookingId || !bookingType) throw new Error('Checkout is missing its booking reference or service type.');
  const bookingDataId = bookingData?.appointment_number || bookingData?.booking_number ||
    bookingData?.order_number || bookingData?.bookingId || bookingData?.id;
  if (!bookingData || String(bookingDataId || '') !== String(bookingId)) {
    throw new Error('Checkout booking details are missing or do not match the booking reference.');
  }
  // Patient ownership comes from the verified auth token. Do not send cached
  // profile IDs from the browser, which can differ from the token's profile ID.
  const authenticatedBookingData = { ...bookingData };
  delete authenticatedBookingData.userId;
  delete authenticatedBookingData.user_id;
  const { response, data } = await postJson('/api/payments/create-order', {
    amount: Number(amount), currency: 'INR', bookingId, bookingType, customer, description,
    bookingData: authenticatedBookingData,
  }, token, fetchImpl);
  if (!response.ok || !data?.success || !data.orderId || !data.keyId) {
    throw new Error(data?.message || 'The server could not create a Razorpay payment order. Please retry.');
  }
  if (Number(data.amount) !== Math.round(Number(amount) * 100)) {
    throw new Error('The payment amount returned by the server does not match your checkout.');
  }
  return data;
};

export const requestRazorpayVerification = async ({
  orderId, paymentId, signature, bookingId, bookingType, amount, customer,
}, token, fetchImpl = fetch) => {
  if (!orderId || !paymentId || !signature || !bookingId || !bookingType || !(Number(amount) > 0)) {
    throw new Error('Razorpay returned incomplete payment details.');
  }
  const { response, data } = await postJson('/api/payments/verify', {
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: signature,
    bookingId,
    bookingType,
    amount: Number(amount),
    customer,
  }, token, fetchImpl);

  const transaction = data?.transaction;
  if (
    response.ok && data?.success && data.verified &&
    transaction?.orderId === orderId && transaction?.paymentId === paymentId &&
    transaction?.bookingId === bookingId && transaction?.bookingType === bookingType &&
    Number(transaction?.amount) === Number(amount)
  ) return data;

  throw new Error(data?.message || 'Razorpay could not verify this payment. No booking will be confirmed.');
};
