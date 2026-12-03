import { sqliteServerClient } from './sqliteClient.js';
import { getModel } from './models/index.js';
import { ApiError } from './utils/apiError.js';
import {
  ensurePatientProfile,
  normalizeBookingPhone,
  persistPatientBooking,
} from '../src/services/bookingPersistence.js';
import {
  getIndiaDateInputValue,
  normalizeConsultationDateString,
  resolveDoctorConsultationDateForSave,
} from '../src/utils/doctorCatalog.js';

const getDatabaseClient = () => sqliteServerClient;

export const DEFAULT_LAB_PARTNER = Object.freeze({
  lab_name: 'ZESTMED Diagnostics & Reference Lab',
  lab_location: 'Guwahati Central Hub (Dispur), GS Road, Guwahati',
  lab_phone: '+91 92791 25091',
  lab_email: 'support@zestmed.in',
});

const getPaymentBookingTarget = (bookingType) => {
  const type = String(bookingType || '').toLowerCase();
  if (type === 'doctor') return { table: 'doctor_appointments', idColumn: 'appointment_number' };
  if (type === 'physio' || type === 'physiotherapy') return { table: 'physiotherapy_bookings', idColumn: 'booking_number' };
  if (type === 'surgery') return { table: 'surgery_bookings', idColumn: 'booking_number' };
  if (type === 'wellness') return { table: 'wellness_bookings', idColumn: 'booking_number' };
  if (type === 'lab' || type === 'lab_test') return { table: 'test_bookings', idColumn: 'booking_number' };
  if (type === 'medicine' || type === 'medicine_order' || type === 'order') return { table: 'orders', idColumn: 'order_number' };
  throw new Error(`Unsupported payment booking type: ${bookingType || 'unknown'}`);
};

const isPlaceholderName = (v) =>
  !v || ['patient', 'customer', 'verified patient', 'guest', 'user', 'unknown', 'self'].includes(String(v).trim().toLowerCase());

const resolvePaymentOwnerDetails = async (client, bookingTarget, bookingId, customerPhone, customerName) => {
  const cleanPhone = normalizeBookingPhone(customerPhone);
  let resolvedProfileId = null;
  let resolvedName = !isPlaceholderName(customerName) ? String(customerName).trim() : '';

  if (cleanPhone) {
    try {
      const { data: profile } = await client
        .from('profiles')
        .select('*')
        .eq('phone', cleanPhone)
        .maybeSingle();
      if (profile) {
        resolvedProfileId = profile.id || null;
        if (!resolvedName) {
          resolvedName = [!isPlaceholderName(profile.full_name) ? profile.full_name : '', !isPlaceholderName(profile.name) ? profile.name : ''].find(Boolean) || '';
        }
      }
    } catch (_) {}
  }

  if (!resolvedName && bookingTarget && bookingId) {
    try {
      const { data: bookingRow } = await client
        .from(bookingTarget.table)
        .select('*')
        .eq(bookingTarget.idColumn, bookingId)
        .maybeSingle();
      if (bookingRow) {
        if (!resolvedProfileId && bookingRow.profile_id) resolvedProfileId = bookingRow.profile_id;
        resolvedName = [bookingRow.customer_name, bookingRow.patient_name].find((n) => !isPlaceholderName(n)) || '';
      }
    } catch (_) {}
  }

  return { profileId: resolvedProfileId, customerName: resolvedName || customerName || null };
};

export const persistVerifiedPaymentWithClient = async (client, payment) => {
  const { paymentId, orderId, signature, amount, currency = 'INR', bookingId, bookingType, customerName, customerPhone, paymentMethod } = payment || {};
  if (!paymentId || !orderId || !signature || !bookingId || !(Number(amount) > 0)) {
    throw new Error('Verified payment is missing required database references.');
  }

  const bookingTarget = getPaymentBookingTarget(bookingType);
  const owner = await resolvePaymentOwnerDetails(client, bookingTarget, bookingId, customerPhone, customerName);
  const paymentRow = {
    transaction_id: `txn_${paymentId}`,
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: signature,
    amount: Number(amount),
    currency,
    payment_status: 'Success',
    booking_id: bookingId,
    booking_type: bookingType,
    profile_id: owner.profileId,
    customer_name: owner.customerName,
    customer_phone: customerPhone || null,
    payment_method: paymentMethod || 'Razorpay',
  };

  const { data: insertedPayment, error: insertError } = await client
    .from('payments')
    .insert([paymentRow])
    .select('*')
    .single();

  let savedPayment = insertedPayment;
  if (insertError?.code === '23505') {
    const { data: existingPayment, error: lookupError } = await client
      .from('payments')
      .select('*')
      .eq('razorpay_payment_id', paymentId)
      .maybeSingle();
    const isSamePayment = existingPayment &&
      existingPayment.razorpay_order_id === orderId &&
      existingPayment.booking_id === bookingId &&
      existingPayment.booking_type === bookingType &&
      Number(existingPayment.amount) === Number(amount);
    if (lookupError || !isSamePayment) {
      throw new Error('This Razorpay payment is already linked to a different transaction.');
    }
    savedPayment = existingPayment;
  } else if (insertError || !insertedPayment) {
    throw new Error(`Verified payment could not be saved: ${insertError?.message || 'SQLite returned no payment row.'}`);
  }

  const bookingUpdate = {
    payment_status: 'Paid (UPI / Razorpay Verified)',
    payment_id: paymentId,
    payment_method: paymentRow.payment_method,
    updated_at: new Date().toISOString(),
  };
  const updateBooking = (changes) => client
    .from(bookingTarget.table)
    .update(changes)
    .eq(bookingTarget.idColumn, bookingId)
    .select(bookingTarget.idColumn)
    .maybeSingle();

  let { data: updatedBooking, error: bookingError } = await updateBooking(bookingUpdate);
  const bookingErrorMessage = String(bookingError?.message || '');
  const missingPaymentIdColumn = /payment_id/i.test(bookingErrorMessage) &&
    /(schema cache|could not find|does not exist|undefined column)/i.test(bookingErrorMessage);
  if (missingPaymentIdColumn) {
    // The verified payment row above is already durable and linked by booking_id.
    // Older orders schemas may lack this denormalized column; still mark the
    // order paid and let patient history resolve its payment from `payments`.
    const compatibleUpdate = { ...bookingUpdate };
    delete compatibleUpdate.payment_id;
    ({ data: updatedBooking, error: bookingError } = await updateBooking(compatibleUpdate));
  }
  if (bookingError || !updatedBooking) {
    throw new Error(`Verified payment was saved, but its booking could not be updated: ${bookingError?.message || 'booking not found.'}`);
  }

  return savedPayment;
};

export const persistVerifiedPayment = async (payment) => {
  return persistVerifiedPaymentWithClient(getDatabaseClient(), payment);
};

const formatSqliteDate = (value) => {
  const text = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  if (!text) return getIndiaDateInputValue();
  return normalizeConsultationDateString(text);
};

const money = (value, fallback = 0) => {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const assertActiveCatalogReference = (type, body, user) => {
  const references = {
    doctor: { table: 'doctors', fields: ['doctor_id', 'doctorId'] },
    surgery: { table: 'health_packages', fields: ['package_id', 'packageId'] },
    wellness: { table: 'wellness_packages', fields: ['package_id', 'packageId'] },
    physiotherapy: { table: 'physiotherapy_services', fields: ['service_id', 'serviceId', 'physiotherapy_service_id'] },
  }[type];
  if (!references) return null;
  const referenceId = references.fields.map((field) => body[field]).find((value) => value !== undefined && value !== null && value !== '');
  if (!referenceId) return null;
  const model = getModel(references.table);
  const record = model.findBy('id', referenceId, user) || model.findBy('doctor_id', referenceId, user) || model.findBy('package_code', referenceId, user) || model.findBy('service_code', referenceId, user);
  if (!record || record.is_active === false || record.is_active === 0 || record.is_available === false || record.archived_at) {
    throw new ApiError(409, 'This service is no longer available for new bookings.', 'CATALOG_ITEM_UNAVAILABLE');
  }
  return record.id;
};

const getBookingId = (type, body) => {
  const existing = body.appointment_number || body.booking_number || body.order_number || body.bookingId || body.id;
  if (existing) return String(existing);
  const prefix = { doctor: 'ZM-DOC', physiotherapy: 'ZM-PHY', surgery: 'ZM-SUR', wellness: 'ZM-WEL', lab: 'ZM-LAB', medicine: 'ZM-ORD' }[type];
  return `${prefix}-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
};

export const persistApiBookingWithClient = async (client, type, body, authenticatedUser) => {
  const accountPhone = normalizeBookingPhone(authenticatedUser?.phone || authenticatedUser?.contact || '');
  if (!accountPhone) throw new Error('A valid authenticated patient phone number is required.');
  // The authenticated token determines the patient profile and booking owner.
  // Ignore client userId values, which may be stale UI IDs rather than the
  // profile ID carried by the verified session.
  const catalogRecordId = assertActiveCatalogReference(type, body, authenticatedUser);

  const profile = await ensurePatientProfile(client, { ...authenticatedUser, phone: accountPhone });
  const contactPhone = normalizeBookingPhone(body.phone || body.patientPhone || accountPhone);
  const resolvedBodyName = [body.patientName, body.patient_name, body.customer_name].find((v) => !isPlaceholderName(v)) || '';
  const resolvedProfileName = [!isPlaceholderName(profile?.full_name) ? profile.full_name : '', !isPlaceholderName(profile?.name) ? profile.name : ''].find(Boolean) || '';
  const resolvedAuthName = !isPlaceholderName(authenticatedUser?.name) ? authenticatedUser.name : '';
  const patientName = resolvedBodyName || resolvedProfileName || resolvedAuthName || 'Patient';
  const id = getBookingId(type, body);
  const createdAt = body.createdAt || body.created_at || new Date().toISOString();
  const updatedAt = new Date().toISOString();
  let table;
  let idColumn;
  let payload;

  switch (type) {
    case 'doctor':
      table = 'doctor_appointments';
      idColumn = 'appointment_number';
      payload = {
        [idColumn]: id, patient_name: patientName, phone: contactPhone,
        doctor_id: catalogRecordId || body.doctor_id || body.doctorId || null,
        doctor_name: body.doctorName || body.doctor_name || body.doctor || body.title || 'Doctor Appointment',
        department: body.department || body.specialty || 'General Medicine',
        appointment_date: resolveDoctorConsultationDateForSave(body.date || body.appointment_date),
        appointment_time: body.time || body.appointment_time || '10:00 AM',
        consultation_type: body.mode || body.consultation_type || 'Clinic Visit',
        fees: money(body.fee || body.fees || body.price), status: body.status || 'Confirmed',
        payment_status: body.paymentStatus || body.payment_status || 'Pending',
        payment_id: body.paymentId || body.payment_id || null,
        payment_method: body.paymentMethod || body.payment_method || null,
        notes: body.notes || body.symptoms || null, created_at: createdAt, updated_at: updatedAt,
      };
      break;
    case 'physiotherapy':
      table = 'physiotherapy_bookings';
      idColumn = 'booking_number';
      payload = {
        [idColumn]: id, patient_name: patientName, phone: contactPhone,
        service_id: catalogRecordId || body.service_id || body.serviceId || null,
        condition: body.condition || body.serviceName || body.specialty || 'Physiotherapy Session',
        service_type: body.service_type || body.mode || 'Home Visit',
        booking_date: formatSqliteDate(body.date || body.booking_date),
        preferred_slot: body.time || body.preferred_slot || 'Morning Slot',
        fees: money(body.fees || body.fee || body.price), address: body.address || null,
        status: body.status || 'Confirmed', payment_status: body.paymentStatus || 'Pending',
        payment_id: body.paymentId || null, payment_method: body.paymentMethod || null,
        notes: body.notes || body.symptoms || null, created_at: createdAt, updated_at: updatedAt,
      };
      break;
    case 'surgery':
      table = 'surgery_bookings';
      idColumn = 'booking_number';
      payload = {
        [idColumn]: id, patient_name: patientName, phone: contactPhone,
        package_id: catalogRecordId || body.package_id || body.packageId || null,
        surgery_name: body.surgery_name || body.surgeryName || body.surgeryTitle || body.title || 'Surgery Consultation Package',
        hospital_preference: body.hospital_preference || body.hospital || 'ZestMed SuperSpecialty Center',
        preferred_date: formatSqliteDate(body.date || body.preferred_date), price: money(body.price || body.fees),
        status: body.status || 'Consultation Scheduled', payment_status: body.paymentStatus || 'Pending',
        payment_id: body.paymentId || null, payment_method: body.paymentMethod || null,
        notes: body.notes || body.symptoms || null, created_at: createdAt, updated_at: updatedAt,
      };
      break;
    case 'wellness':
      table = 'wellness_bookings';
      idColumn = 'booking_number';
      payload = {
        [idColumn]: id, patient_name: patientName, phone: contactPhone,
        package_id: catalogRecordId || body.package_id || body.packageId || null,
        package_name: body.package_name || body.packageName || body.testName || body.name || body.title || 'Wellness Health Package',
        booking_date: formatSqliteDate(body.date || body.booking_date),
        preferred_slot: body.time || body.preferred_slot || 'Morning (09:00 AM)',
        // Patient-submitted lab and wellness bookings must be reviewed by Lab
        // staff before either appears confirmed in the patient dashboard.
        price: money(body.price || body.totalAmount), status: 'Pending Approval',
        lab_name: body.lab_name || body.labName || DEFAULT_LAB_PARTNER.lab_name,
        lab_location: body.lab_location || body.labLocation || DEFAULT_LAB_PARTNER.lab_location,
        lab_phone: body.lab_phone || body.labPhone || DEFAULT_LAB_PARTNER.lab_phone,
        lab_email: body.lab_email || body.labEmail || DEFAULT_LAB_PARTNER.lab_email,
        payment_status: body.paymentStatus || 'Pending', payment_id: body.paymentId || null,
        payment_method: body.paymentMethod || null, notes: body.notes || null,
        created_at: createdAt, updated_at: updatedAt,
      };
      break;
    case 'lab':
      table = 'test_bookings';
      idColumn = 'booking_number';
      payload = {
        [idColumn]: id, patient_name: patientName, phone: contactPhone,
        test_name: body.test_name || body.testName || body.name || body.title || 'Diagnostic Lab Test',
        sample_type: body.sample_type || body.sampleType || body.specimen || 'Blood',
        collection_address: body.collection_address || body.collectionAddress || body.address || 'Guwahati, Assam',
        collection_date: formatSqliteDate(body.date || body.collection_date || body.collectionDate),
        collection_slot: body.time || body.collection_slot || body.timeSlot || '08:00 AM - 10:00 AM',
        price: money(body.price || body.totalAmount), status: 'Pending Approval',
        phlebotomist: body.phlebotomist?.name || body.phlebotomist || null,
        lab_name: body.lab_name || body.labName || DEFAULT_LAB_PARTNER.lab_name,
        lab_location: body.lab_location || body.labLocation || DEFAULT_LAB_PARTNER.lab_location,
        lab_phone: body.lab_phone || body.labPhone || DEFAULT_LAB_PARTNER.lab_phone,
        lab_email: body.lab_email || body.labEmail || DEFAULT_LAB_PARTNER.lab_email,
        payment_status: body.paymentStatus || 'Pending', payment_id: body.paymentId || null,
        payment_method: body.paymentMethod || null, created_at: createdAt, updated_at: updatedAt,
      };
      break;
    case 'medicine':
      table = 'orders';
      idColumn = 'order_number';
      payload = {
        [idColumn]: id, patient_name: patientName, phone: contactPhone,
        delivery_address: body.delivery_address || body.deliveryAddress || authenticatedUser.address || 'Guwahati, Assam',
        subtotal: money(body.subtotal || body.totalAmount || body.total_amount), discount: money(body.discount),
        delivery_fee: money(body.delivery_fee || body.deliveryFee),
        total_amount: money(body.total_amount || body.totalAmount || body.total),
        payment_status: body.payment_status || body.paymentStatus || 'Pending',
        payment_method: body.payment_method || body.paymentMethod || 'Cash on Delivery',
        service_type: 'medicine',
        order_status: body.order_status || body.status || 'Processing', items: Array.isArray(body.items) ? body.items : [],
        checkout_total_amount: money(body.checkout_total_amount, money(body.total_amount || body.totalAmount || body.total)),
        checkout_group_id: body.checkout_group_id || null,
        is_checkout_container: body.is_checkout_container === true,
        created_at: createdAt, updated_at: updatedAt,
      };
      break;
    default:
      throw new Error('Unsupported booking type.');
  }

  return persistPatientBooking(client, {
    table, idColumn, id, profile, phone: accountPhone, payload,
  });
};

export const persistApiBooking = async (type, body, authenticatedUser) => {
  return persistApiBookingWithClient(getDatabaseClient(), type, body, authenticatedUser);
};
