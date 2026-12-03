import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  createPaymentOrderWithFetch,
  verifyPaymentSignature,
  verifyRazorpayCapture,
} from '../server/razorpayService.js';
import { persistVerifiedPaymentWithClient } from '../server/bookingApiService.js';
import {
  requestRazorpayOrder,
  requestRazorpayVerification,
} from '../src/services/razorpayApiClient.js';

const withTestCredentials = async (run) => {
  const previousKey = process.env.RAZORPAY_KEY_ID;
  const previousSecret = process.env.RAZORPAY_KEY_SECRET;
  process.env.RAZORPAY_KEY_ID = 'rzp_test_qa_only';
  process.env.RAZORPAY_KEY_SECRET = 'local-qa-secret-never-used-for-network';
  try {
    return await run(process.env.RAZORPAY_KEY_SECRET);
  } finally {
    if (previousKey === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = previousKey;
    if (previousSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previousSecret;
  }
};

const createSignature = (secret, orderId, paymentId) =>
  crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

const gatewayResponse = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json' },
});

const makeGatewayFetch = ({ payment = {}, order = {} } = {}) => async (url) =>
  url.includes('/payments/') ? gatewayResponse(payment) : gatewayResponse(order);

test('Razorpay signature rejects prefix-only and malformed signatures', async () => {
  await withTestCredentials(async (secret) => {
    assert.equal(verifyPaymentSignature({
      orderId: 'order_qa_1', paymentId: 'pay_qa_1', signature: 'not-a-signature',
    }), false);
    assert.equal(verifyPaymentSignature({
      orderId: 'order_qa_1', paymentId: 'pay_qa_1', signature: 'a'.repeat(64),
    }), false);

    const testOrderId = 'order_test_qa_1';
    const testPaymentId = 'pay_qa_1';
    assert.equal(verifyPaymentSignature({
      orderId: testOrderId,
      paymentId: testPaymentId,
      signature: createSignature(secret, testOrderId, testPaymentId),
    }), true);
  });
});

test('Razorpay payment capture must match signed order, account, booking, and amount', async () => {
  await withTestCredentials(async (secret) => {
    const orderId = 'order_qa_captured';
    const paymentId = 'pay_qa_captured';
    const signature = createSignature(secret, orderId, paymentId);
    const params = {
      orderId, paymentId, signature, amount: 125.5,
      bookingId: 'ZM-DOC-QA-001', bookingType: 'doctor', userId: 'ZM-PAT-QA-001',
    };
    const payment = {
      id: paymentId, order_id: orderId, status: 'captured', amount: 12550, currency: 'INR', method: 'upi',
    };
    const order = {
      id: orderId, status: 'paid', amount: 12550, amount_paid: 12550, currency: 'INR',
      notes: { bookingId: params.bookingId, bookingType: params.bookingType, userId: params.userId },
    };
    const requests = [];
    const result = await verifyRazorpayCapture(params, async (url, options) => {
      requests.push({ url, options });
      return url.includes('/payments/') ? gatewayResponse(payment) : gatewayResponse(order);
    });

    assert.equal(result.payment.id, paymentId);
    assert.equal(result.order.notes.userId, params.userId);
    assert.equal(requests.length, 2);
    assert.ok(requests.every((request) => request.options.headers.Authorization.startsWith('Basic ')));
  });
});

test('verified medicine payment still updates an order when its payment_id column is missing', async () => {
  const updates = [];
  let insertedPayment = null;
  const client = {
    from(table) {
      if (table === 'payments') {
        return {
          insert(rows) {
            insertedPayment = rows[0];
            return {
              select: () => ({
                single: async () => ({ data: { id: 'payment-row-qa', ...insertedPayment }, error: null }),
              }),
            };
          },
        };
      }
      assert.equal(table, 'orders');
      return {
        update(changes) {
          updates.push(changes);
          return {
            eq(column, value) {
              assert.equal(column, 'order_number');
              assert.equal(value, 'ZM-ORD-QA-001');
              return {
                select: () => ({
                  maybeSingle: async () => updates.length === 1
                    ? {
                        data: null,
                        error: {
                          code: 'PGRST204',
                          message: "Could not find the 'payment_id' column of 'orders' in the schema cache",
                        },
                      }
                    : { data: { order_number: value }, error: null },
                }),
              };
            },
          };
        },
      };
    },
  };

  const payment = await persistVerifiedPaymentWithClient(client, {
    paymentId: 'pay_qa_missing_order_column',
    orderId: 'order_qa_missing_order_column',
    signature: 'verified-signature',
    amount: 3226,
    bookingId: 'ZM-ORD-QA-001',
    bookingType: 'medicine',
  });

  assert.equal(payment.razorpay_payment_id, 'pay_qa_missing_order_column');
  assert.equal(insertedPayment.booking_id, 'ZM-ORD-QA-001');
  assert.equal(updates.length, 2);
  assert.equal(updates[0].payment_id, 'pay_qa_missing_order_column');
  assert.equal(Object.hasOwn(updates[1], 'payment_id'), false);
  assert.equal(updates[1].payment_status, 'Paid (UPI / Razorpay Verified)');
});

test('invalid signatures are rejected before any Razorpay API request', async () => {
  await withTestCredentials(async () => {
    let requestCount = 0;
    await assert.rejects(
      verifyRazorpayCapture({
        orderId: 'order_qa_1', paymentId: 'pay_qa_1', signature: 'invalid',
        amount: 1, bookingId: 'ZM-QA-1', bookingType: 'doctor', userId: 'ZM-PAT-QA-1',
      }, async () => {
        requestCount += 1;
        return gatewayResponse({});
      }),
      /signature verification failed/
    );
    assert.equal(requestCount, 0);
  });
});

test('authorized, wrong amount, or wrong-owner payments are not marked successful', async () => {
  await withTestCredentials(async (secret) => {
    const orderId = 'order_qa_pending';
    const paymentId = 'pay_qa_pending';
    const params = {
      orderId, paymentId, signature: createSignature(secret, orderId, paymentId),
      amount: 10, bookingId: 'ZM-LAB-QA-1', bookingType: 'lab_test', userId: 'ZM-PAT-QA-1',
    };
    const order = {
      id: orderId, status: 'paid', amount: 1000, amount_paid: 1000, currency: 'INR',
      notes: { bookingId: params.bookingId, bookingType: params.bookingType, userId: params.userId },
    };
    await assert.rejects(
      verifyRazorpayCapture(params, makeGatewayFetch({
        payment: { id: paymentId, order_id: orderId, status: 'authorized', amount: 1000, currency: 'INR' }, order,
      })),
      /not captured/
    );
    await assert.rejects(
      verifyRazorpayCapture({ ...params, amount: 11 }, makeGatewayFetch({
        payment: { id: paymentId, order_id: orderId, status: 'captured', amount: 1000, currency: 'INR' }, order,
      })),
      /not captured/
    );
    await assert.rejects(
      verifyRazorpayCapture(params, makeGatewayFetch({
        payment: { id: paymentId, order_id: orderId, status: 'captured', amount: 1000, currency: 'INR' },
        order: { ...order, notes: { ...order.notes, userId: 'ZM-PAT-OTHER' } },
      })),
      /does not match the signed-in patient/
    );
  });
});

test('failed Razorpay order API response fails closed', async () => {
  await withTestCredentials(async () => {
    await assert.rejects(
      createPaymentOrderWithFetch({ amount: 10, currency: 'INR' }, async () =>
        gatewayResponse({ error: { description: 'Gateway unavailable' } }, 503)
      ),
      /Gateway unavailable/
    );
  });
});

test('Razorpay order creation returns a gateway order rather than a fallback order', async () => {
  await withTestCredentials(async () => {
    const result = await createPaymentOrderWithFetch({
      amount: 10, currency: 'INR', receipt: 'qa-receipt', notes: { bookingId: 'ZM-QA-1' },
    }, async (_url, options) => {
      const payload = JSON.parse(options.body);
      assert.equal(payload.amount, 1000);
      assert.equal(payload.receipt, 'qa-receipt');
      return gatewayResponse({ id: 'order_qa_real_response', amount: 1000, currency: 'INR', receipt: 'qa-receipt' });
    });
    assert.equal(result.orderId, 'order_qa_real_response');
    assert.equal(result.amount, 1000);
    assert.equal(result.isRealOrder, true);
  });
});

test('frontend checkout refuses a server or network failure instead of opening standard checkout', async () => {
  const checkout = {
    amount: 10,
    bookingId: 'ZM-QA-1',
    bookingType: 'doctor',
    bookingData: { appointment_number: 'ZM-QA-1' },
  };
  let submittedBookingData = null;
  await assert.rejects(
    requestRazorpayOrder(checkout, 'session-token', async (_url, options) => {
      submittedBookingData = JSON.parse(options.body).bookingData;
      return new Response(JSON.stringify({ success: false, message: 'Order API unavailable' }), { status: 503 });
    }),
    /Order API unavailable/
  );
  assert.deepEqual(submittedBookingData, checkout.bookingData);
  await assert.rejects(
    requestRazorpayOrder(checkout, 'session-token', async () => {
      throw new Error('offline');
    }),
    /payment service could not be reached/
  );
  await assert.rejects(
    requestRazorpayOrder(checkout, null),
    /sign in/
  );
});

test('frontend never treats a failed server verification response as paid', async () => {
  const input = {
    orderId: 'order_qa_1', paymentId: 'pay_qa_1', signature: 'invalid',
    bookingId: 'ZM-DOC-QA-1', bookingType: 'doctor', amount: 10,
  };
  await assert.rejects(
    requestRazorpayVerification(input, 'session-token', async () =>
      new Response(JSON.stringify({ success: false, verified: false, message: 'Signature mismatch' }), { status: 400 })
    ),
    /Signature mismatch/
  );
  await assert.rejects(
    requestRazorpayVerification(input, 'session-token', async () =>
      new Response(JSON.stringify({
        success: true, verified: true,
        transaction: {
          orderId: input.orderId, paymentId: input.paymentId, bookingId: 'ZM-DOC-OTHER',
          bookingType: input.bookingType, amount: 10,
        },
      }), { status: 200 })
    ),
    /could not verify/
  );

  const valid = await requestRazorpayVerification(input, 'session-token', async () =>
    new Response(JSON.stringify({
      success: true, verified: true,
      transaction: {
        orderId: input.orderId, paymentId: input.paymentId, bookingId: input.bookingId,
        bookingType: input.bookingType, amount: 10,
      },
    }), { status: 200 })
  );
  assert.equal(valid.verified, true);
});
