// Pure helpers for normalizing patient directory metadata and keeping
// all 5 service booking categories strictly separate from Medicine Orders.
const normalizePhone = (phone) => {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
};

const GENERIC_PERSON_LABELS = new Set([
  'customer',
  'patient',
  'verified patient',
  'guest',
  'user',
  'unknown',
  'not set',
  'self'
]);

const isNonGenericName = (val) => {
  const s = String(val || '').trim().toLowerCase();
  return Boolean(s) && !GENERIC_PERSON_LABELS.has(s);
};

/**
 * Return true if a record represents a pharmacy medicine order rather than a clinical/lab service booking.
 */
export const isMedicineOrderRecord = (record) => {
  if (!record || typeof record !== 'object') return false;
  const serviceType = String(record.service_type || record.serviceType || record.type || record.category || '')
    .trim()
    .toLowerCase();
  const ref = String(record.orderId || record.order_number || record.bookingId || record.id || '')
    .trim()
    .toUpperCase();

  if (serviceType === 'medicine' || serviceType === 'order' || serviceType === 'medicine order' || serviceType === 'pharmacy') {
    return true;
  }
  if (ref.startsWith('ZM-ORD-') || ref.startsWith('ORD-') || ref.startsWith('#ORD')) {
    return true;
  }
  return false;
};

/**
 * Return true if a record represents one of the 5 clinical/diagnostic service bookings
 * (Lab Tests, Wellness Packages, Surgery Packages, Physiotherapy, Doctor Appointments).
 */
export const isServiceBookingRecord = (record) => {
  if (!record || typeof record !== 'object') return false;
  if (isMedicineOrderRecord(record)) return false;

  const serviceType = String(record.service_type || record.serviceType || record.type || record.category || '')
    .trim()
    .toLowerCase();
  const ref = String(record.bookingId || record.booking_number || record.appointment_number || record.id || '')
    .trim()
    .toUpperCase();

  return (
    ['lab', 'wellness', 'surgery', 'physio', 'physiotherapy', 'doctor', 'diagnostic lab', 'diagnostic lab test', 'wellness package', 'surgery package', 'doctor consultation', 'doctor consult', 'doctor appointment'].includes(serviceType) ||
    Boolean(record.testName || record.test_name || record.packageName || record.package_name || record.surgeryName || record.surgery_name || record.doctorName || record.doctor_name) ||
    ref.startsWith('ZM-LAB-') ||
    ref.startsWith('ZM-WEL-') ||
    ref.startsWith('ZM-SRG-') ||
    ref.startsWith('ZM-PHY-') ||
    ref.startsWith('ZM-DOC-')
  );
};

/**
 * Keep only genuine Medicine Order records (excludes all 5 service booking categories).
 */
export const filterMedicineOrdersOnly = (orders = []) => {
  if (!Array.isArray(orders)) return [];
  const seen = new Set();
  const result = [];

  for (const order of orders) {
    if (!order || isServiceBookingRecord(order) && !isMedicineOrderRecord(order)) continue;
    const key = String(order.orderId || order.order_number || order.id || '').trim().toLowerCase();
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    result.push(order);
  }
  return result;
};

/**
 * Combine and normalize bookings across all 5 service categories (excluding medicine orders).
 */
export const buildUnifiedServiceBookings = ({
  labBookings = [],
  wellnessBookings = [],
  surgeryBookings = [],
  physioAppointments = [],
  doctorAppointments = []
} = {}) => {
  const unified = [];
  const seen = new Set();

  const pushService = (item, meta) => {
    if (!item || isMedicineOrderRecord(item)) return;
    const ref = String(item.bookingId || item.booking_number || item.appointment_number || item.id || '').trim();
    const key = ref ? `${meta.serviceType}:${ref.toLowerCase()}` : `${meta.serviceType}:${unified.length}`;
    if (seen.has(key)) return;
    seen.add(key);

    unified.push({
      ...item,
      bookingRef: ref || item.id,
      serviceType: meta.serviceType,
      serviceLabel: meta.serviceLabel,
      title: meta.getTitle(item),
      dateLabel: meta.getDate(item),
      timeLabel: meta.getTime(item),
      amount: Number(meta.getAmount(item) || 0),
      status: item.status || 'Confirmed',
      paymentStatus: item.paymentStatus || item.payment_status || item.insurance_status || ''
    });
  };

  (labBookings || []).forEach((b) =>
    pushService(b, {
      serviceType: 'lab',
      serviceLabel: 'Lab Test',
      getTitle: (x) => x.testName || x.test_name || 'Diagnostic Lab Test',
      getDate: (x) => x.collectionDate || x.collection_date || x.date || 'Today',
      getTime: (x) => x.time || x.collectionSlot || x.collection_slot || '',
      getAmount: (x) => x.price ?? x.total_price ?? x.amount ?? 0
    })
  );

  (wellnessBookings || []).forEach((b) =>
    pushService(b, {
      serviceType: 'wellness',
      serviceLabel: 'Wellness Package',
      getTitle: (x) => x.testName || x.packageName || x.package_name || 'Wellness Health Package',
      getDate: (x) => x.collectionDate || x.booking_date || x.date || 'Today',
      getTime: (x) => x.time || x.time_slot || x.preferred_slot || '',
      getAmount: (x) => x.price ?? x.total_amount ?? x.amount ?? 0
    })
  );

  (surgeryBookings || []).forEach((b) =>
    pushService(b, {
      serviceType: 'surgery',
      serviceLabel: 'Surgery Package',
      getTitle: (x) => x.surgeryName || x.surgery_name || x.title || 'Surgical Care Package',
      getDate: (x) => x.date || x.preferred_date || 'Scheduled',
      getTime: (x) => x.time || x.slot || '',
      getAmount: (x) => x.fee ?? x.estimated_cost ?? x.price ?? x.amount ?? 0
    })
  );

  (physioAppointments || []).forEach((b) =>
    pushService(b, {
      serviceType: 'physio',
      serviceLabel: 'Physiotherapy',
      getTitle: (x) => x.specialty || x.therapy_type || x.condition || x.title || 'Physiotherapy Session',
      getDate: (x) => x.date || x.session_date || x.booking_date || 'Today',
      getTime: (x) => x.time || x.session_time || x.preferred_slot || '',
      getAmount: (x) => x.fee ?? x.fees ?? x.price ?? 0
    })
  );

  (doctorAppointments || []).forEach((b) =>
    pushService(b, {
      serviceType: 'doctor',
      serviceLabel: 'Doctor Appointment',
      getTitle: (x) => x.doctorName || x.doctor || x.doctor_name || 'Doctor Consultation',
      getDate: (x) => x.date || x.appointment_date || 'Today',
      getTime: (x) => x.time || x.appointment_time || x.slot || '',
      getAmount: (x) => x.fee ?? x.fees ?? x.price ?? 0
    })
  );

  return unified;
};

/**
 * Format city with a single ", Assam" suffix (prevents "Guwahati, Assam, Assam").
 */
export const formatPatientCity = (city) => {
  const raw = String(city || '').trim().replace(/,+$/, '').trim();
  if (!raw) return 'Guwahati, Assam';

  const parts = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((s, idx, arr) => arr.findIndex((x) => x.toLowerCase() === s.toLowerCase()) === idx);

  if (!parts.some((s) => s.toLowerCase() === 'assam')) {
    parts.push('Assam');
  }
  return parts.join(', ');
};

/**
 * Format a 10-digit Indian phone number as "+91 XXXXXXXXXX" on a single line.
 */
export const formatPatientPhone = (phone) => {
  const raw = String(phone || '').trim();
  if (!raw) return '';
  const clean = normalizePhone(raw);
  if (clean && clean.length === 10) return `+91 ${clean}`;
  return raw;
};

const getPatientMatchers = (patient) => {
  const ids = new Set();
  [patient?.rawId, patient?.profile_id, patient?.id, patient?.uhid]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean)
    .forEach((v) => ids.add(v));

  const cleanPhone = normalizePhone(patient?.cleanPhone || patient?.phone || patient?.contact || '');
  const cleanName = isNonGenericName(patient?.name || patient?.full_name)
    ? String(patient?.name || patient?.full_name).trim().toLowerCase()
    : '';

  return { ids, cleanPhone, cleanName };
};

/**
 * Determine whether a service booking or medicine order record belongs to a patient.
 */
export const doesRecordBelongToPatient = (patient, record) => {
  if (!patient || !record) return false;
  const { ids, cleanPhone, cleanName } = getPatientMatchers(patient);

  const recIds = [record.profile_id, record.user_id, record.userId]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean);
  if (recIds.some((rid) => ids.has(rid))) {
    return true;
  }

  const recPhone = normalizePhone(
    record.patientPhone || record.customer_phone || record.customerPhone || record.phone || ''
  );
  if (cleanPhone && recPhone) {
    return cleanPhone === recPhone;
  }

  if (recIds.length === 0 && !recPhone && cleanName) {
    const recName = [record.patientName, record.patient_name, record.customer, record.customer_name, record.full_name]
      .find((n) => isNonGenericName(n));
    if (recName && recName.trim().toLowerCase() === cleanName) {
      return true;
    }
  }

  return false;
};

/**
 * Return the matched 5-category service bookings and medicine orders for one patient.
 */
export const getPatientActivityDetails = (patient, serviceBookings = [], medicineOrders = []) => {
  const safeServices = (Array.isArray(serviceBookings) ? serviceBookings : []).filter((b) => !isMedicineOrderRecord(b));
  const safeOrders = filterMedicineOrdersOnly(medicineOrders);

  return {
    serviceBookings: safeServices.filter((b) => doesRecordBelongToPatient(patient, b)),
    medicineOrders: safeOrders.filter((o) => doesRecordBelongToPatient(patient, o))
  };
};

/**
 * Resolve a customer's real registered name for a payment or transaction record,
 * replacing generic labels like "Patient" or "Customer" whenever an account name exists.
 */
export const resolveRegisteredCustomerName = (record, patients = [], fallbackRecords = []) => {
  if (!record || typeof record !== 'object') return 'Patient';

  const recIds = [record.profile_id, record.user_id, record.userId]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean);
  const recPhone = normalizePhone(
    record.customer_phone || record.customerPhone || record.patientPhone || record.phone || ''
  );

  for (const p of Array.isArray(patients) ? patients : []) {
    if (!p) continue;
    const candidateName = [p.full_name, p.name].find((n) => isNonGenericName(n));
    if (!candidateName) continue;

    const pIds = [p.rawId, p.profile_id, p.id, p.uhid]
      .map((v) => String(v || '').trim().toLowerCase())
      .filter(Boolean);
    const pPhone = normalizePhone(p.cleanPhone || p.phone || p.contact || '');

    if (recIds.some((rid) => pIds.includes(rid)) || (recPhone && pPhone === recPhone)) {
      return String(candidateName).trim();
    }
  }

  const refKey = String(record.booking_id || record.order_id || record.ref || '').trim().toLowerCase();
  if (refKey) {
    for (const fb of Array.isArray(fallbackRecords) ? fallbackRecords : []) {
      if (!fb) continue;
      const fbRef = String(fb.bookingRef || fb.bookingId || fb.orderId || fb.id || '').trim().toLowerCase();
      if (fbRef === refKey) {
        const fbName = [fb.customer, fb.customer_name, fb.patientName, fb.patient_name].find((n) => isNonGenericName(n));
        if (fbName) return String(fbName).trim();
      }
    }
  }

  const directName = [record.customer_name, record.patient_name, record.customer, record.patientName]
    .find((n) => isNonGenericName(n));
  return directName ? String(directName).trim() : 'Patient';
};

/**
 * Enrich patients list with normalized city/phone and live Bookings (all 5 service categories) + Medicine Orders counts.
 */
export const enrichPatientDirectoryCounts = (patients = [], serviceBookings = [], medicineOrders = []) => {
  const safeServices = (Array.isArray(serviceBookings) ? serviceBookings : []).filter((b) => !isMedicineOrderRecord(b));
  const safeOrders = filterMedicineOrdersOnly(medicineOrders);

  return (Array.isArray(patients) ? patients : []).map((patient) => {
    const bookingsCount = safeServices.filter((b) => doesRecordBelongToPatient(patient, b)).length;
    const ordersCount = safeOrders.filter((o) => doesRecordBelongToPatient(patient, o)).length;

    return {
      ...patient,
      phone: formatPatientPhone(patient.phone) || patient.phone || '',
      city: formatPatientCity(patient.city),
      bookingsCount,
      ordersCount
    };
  });
};
