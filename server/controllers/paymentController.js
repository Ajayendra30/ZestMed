import { createPaymentOrder, verifyRazorpayCapture } from '../razorpayService.js';
import { persistApiBooking, persistVerifiedPayment } from '../bookingApiService.js';
import { getItemSubtotal, getMedicineItems } from '../utils/bookingCategorization.js';
import { ApiError } from '../utils/apiError.js';

const persistenceTypes = Object.freeze({
  doctor: 'doctor', physio: 'physiotherapy', physiotherapy: 'physiotherapy',
  surgery: 'surgery', wellness: 'wellness', lab: 'lab', lab_test: 'lab',
  medicine: 'medicine', medicine_order: 'medicine', order: 'medicine',
});

export const createOrder = async (req, res) => {
  const { amount, currency = 'INR', bookingId, bookingType, customer = {}, description, bookingData } = req.body || {};
  const persistenceType = persistenceTypes[String(bookingType || '').toLowerCase()];
  const bookingReference = bookingData?.appointment_number || bookingData?.booking_number || bookingData?.order_number || bookingData?.bookingId || bookingData?.id;
  if (!persistenceType || !bookingData || String(bookingReference || '') !== String(bookingId || '')) {
    throw new ApiError(400, 'Checkout requires complete booking details matching its booking reference.', 'INVALID_BOOKING_REFERENCE');
  }

  const order = await createPaymentOrder({
    amount,
    currency,
    receipt: `rcpt_${bookingId || Date.now()}`,
    notes: {
      bookingId: String(bookingId || ''),
      bookingType: String(bookingType || 'general'),
      customerName: customer.name || req.user.name || 'Patient',
      customerPhone: customer.phone || req.user.phone || '',
      userId: String(req.user.id || ''),
    },
  });

  if (persistenceType === 'medicine' && Array.isArray(bookingData.items) && bookingData.items.length > 0) {
    const medicineItems = getMedicineItems(bookingData.items);
    const medicineSubtotal = getItemSubtotal(medicineItems);
    const deliveryFee = medicineItems.length ? Number(bookingData.delivery_fee || bookingData.deliveryFee || 0) : 0;
    await persistApiBooking('medicine', {
      ...bookingData,
      items: medicineItems,
      subtotal: medicineSubtotal,
      delivery_fee: deliveryFee,
      total_amount: medicineSubtotal + deliveryFee,
      totalAmount: medicineSubtotal + deliveryFee,
      checkout_total_amount: Number(amount),
      checkout_group_id: bookingId,
      is_checkout_container: medicineItems.length === 0,
    }, req.user);
  } else {
    await persistApiBooking(persistenceType, bookingData, req.user);
  }
  res.json({ success: true, ...order, description: description || 'ZESTMED Healthcare Service Payment' });
};

export const verifyPayment = async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, bookingId, bookingType, amount, customer } = req.body || {};
  const { payment, order } = await verifyRazorpayCapture({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature,
    bookingId,
    bookingType,
    amount,
    userId: req.user.id,
  });
  const savedPayment = await persistVerifiedPayment({
    paymentId: payment.id,
    orderId: order.id,
    signature: razorpay_signature,
    amount: Number(payment.amount) / 100,
    currency: payment.currency,
    bookingId,
    bookingType,
    customerName: req.user.name || customer?.name || '',
    customerPhone: req.user.phone || req.user.contact || '',
    paymentMethod: payment.method || 'Razorpay',
  });
  const transactionId = `txn_${payment.id}`;
  res.json({
    success: true,
    verified: true,
    transaction: {
      id: savedPayment?.id || transactionId,
      transactionId,
      orderId: order.id,
      paymentId: payment.id,
      signature: razorpay_signature,
      amount: Number(payment.amount) / 100,
      currency: payment.currency,
      status: payment.status,
      paymentStatus: payment.status,
      bookingId,
      bookingType,
      customerName: req.user.name || customer?.name || '',
      customerPhone: req.user.phone || req.user.contact || '',
      paymentMethod: payment.method || '',
      verifiedAt: new Date().toISOString(),
      persisted: true,
    },
    message: 'Payment verified and captured successfully via Razorpay Gateway!',
  });
};

export const recordPaymentFailure = (req, res) => {
  const { orderId, paymentId, errorCode, errorDescription, bookingId } = req.body || {};
  console.warn('[Payment Failed/Cancelled]:', { bookingId, orderId, paymentId, errorCode });
  res.json({ success: true, recorded: true, status: 'Failed', bookingId, errorCode, errorDescription, message: 'Payment failure has been recorded.' });
};
