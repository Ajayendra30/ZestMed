// src/utils/revenueOverview.js
// Dedicated date, payment reconciliation, and chart calculation helpers for Admin Dashboard Revenue Overview.

const INACTIVE_REVENUE_STATUSES = ['cancelled', 'canceled', 'rejected', 'failed', 'refunded'];

const MONTH_ABBREVIATIONS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * Parses a record date (ISO timestamp, YYYY-MM-DD, locale string, 'Today', or 'Yesterday')
 * into a local Date without UTC midnight off-by-one day shifts.
 */
export function parseRevenueRecordDate(dateVal) {
  if (!dateVal) return null;
  if (dateVal instanceof Date) {
    return Number.isNaN(dateVal.getTime()) ? null : new Date(dateVal.getTime());
  }

  const trimmed = String(dateVal).trim();
  if (!trimmed) return null;

  if (trimmed === 'Today') {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  if (trimmed === 'Yesterday') {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  // Date-only ISO string YYYY-MM-DD -> interpret in local calendar
  const isoDateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    return new Date(Number(isoDateOnly[1]), Number(isoDateOnly[2]) - 1, Number(isoDateOnly[3]));
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed;
  }

  return null;
}

export function isDateInMonth(dateVal, year, monthIndex) {
  if (!dateVal) return false;
  const parsed = parseRevenueRecordDate(dateVal);
  if (parsed) {
    return parsed.getFullYear() === year && parsed.getMonth() === monthIndex;
  }
  const str = String(dateVal).toLowerCase();
  if (str.includes(MONTH_ABBREVIATIONS[monthIndex])) {
    if (str.includes(String(year))) return true;
    return year === new Date().getFullYear();
  }
  return false;
}

export function getRecordDay(dateVal) {
  const parsed = parseRevenueRecordDate(dateVal);
  if (parsed) return parsed.getDate();
  const m = String(dateVal || '').match(/\b(\d{1,2})\b/);
  return m ? parseInt(m[1], 10) : 1;
}

export function isActiveRevenueRecord(record) {
  if (!record || typeof record !== 'object') return false;
  const statusText = String(record.status || record.order_status || '').toLowerCase().trim();
  const paymentStatusText = String(record.paymentStatus || record.payment_status || '').toLowerCase().trim();
  if (INACTIVE_REVENUE_STATUSES.some((flag) => statusText.includes(flag))) return false;
  if (INACTIVE_REVENUE_STATUSES.some((flag) => paymentStatusText.includes(flag))) return false;
  return true;
}

const getOrderDate = (o) => o?.createdAt || o?.created_at || o?.date || o?.order_date;
const getLabDate = (b) => b?.createdAt || b?.created_at || b?.collectionDate || b?.collection_date || b?.date;
const getWellnessDate = (w) => w?.createdAt || w?.created_at || w?.collectionDate || w?.collection_date || w?.bookingDate || w?.booking_date || w?.date;
const getApptDate = (a) => a?.createdAt || a?.created_at || a?.appointment_date || a?.preferred_date || a?.session_date || a?.date;
const getPaymentDate = (p) => p?.createdAt || p?.created_at || p?.date;

const extractCheckoutToken = (ref) => {
  const match = String(ref || '').match(/\b(\d{10,}-\d+)\b/);
  return match ? match[1] : '';
};

const collectReferences = (record) => {
  const refs = [];
  if (!record) return refs;
  [record.id, record.bookingId, record.orderId, record.booking_number, record.order_number, record.appointment_number, record.checkout_group_id]
    .filter(Boolean)
    .forEach((val) => {
      const normalized = String(val).trim().toUpperCase();
      refs.push(normalized);
      const token = extractCheckoutToken(normalized);
      if (token) refs.push(token);
    });
  return refs;
};

export function computeMonthlyRevenueSummary({
  year,
  monthIndex,
  medicineOrders = [],
  diagnosticLabBookings = [],
  wellnessBookings = [],
  appointmentsList = [],
  payments = [],
}) {
  const monthOrders = medicineOrders.filter((o) => isDateInMonth(getOrderDate(o), year, monthIndex));
  const monthLabs = diagnosticLabBookings.filter((b) => isDateInMonth(getLabDate(b), year, monthIndex));
  const monthWellness = wellnessBookings.filter((w) => isDateInMonth(getWellnessDate(w), year, monthIndex));
  const monthAppts = appointmentsList.filter((a) => isDateInMonth(getApptDate(a), year, monthIndex));
  const monthPayments = payments.filter((p) => isDateInMonth(getPaymentDate(p), year, monthIndex));

  const activeOrders = monthOrders.filter(isActiveRevenueRecord);
  const activeLabs = monthLabs.filter(isActiveRevenueRecord);
  const activeWellness = monthWellness.filter(isActiveRevenueRecord);
  const activeAppts = monthAppts.filter(isActiveRevenueRecord);

  // Build set of booking/order references across ALL non-cancelled records (or month records)
  // so verified payment records don't double-count an existing booking/order, nor re-add a cancelled one.
  const coveredRefs = new Set();
  [...monthOrders, ...monthLabs, ...monthWellness, ...monthAppts].forEach((rec) => {
    collectReferences(rec).forEach((ref) => coveredRefs.add(ref));
  });

  const unmatchedPayments = monthPayments.filter((tx) => {
    if (!isActiveRevenueRecord(tx)) return false;
    const status = String(tx.status || tx.payment_status || '').toLowerCase().trim();
    if (status && status !== 'success' && !status.includes('paid')) return false;
    const refVal = String(tx.ref || tx.booking_id || tx.order_id || '').trim().toUpperCase();
    const token = extractCheckoutToken(refVal);
    if (refVal && coveredRefs.has(refVal)) return false;
    if (token && coveredRefs.has(token)) return false;
    return Number(tx.amount || 0) > 0;
  });

  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const dailyMap = {};

  const addSource = (items, getDate, getAmount) => {
    let total = 0;
    items.forEach((item) => {
      const amt = Math.max(0, Number(getAmount(item) || 0));
      total += amt;
      const day = Math.max(1, Math.min(daysInMonth, getRecordDay(getDate(item))));
      dailyMap[day] = (dailyMap[day] || 0) + amt;
    });
    return total;
  };

  const ordersRevenue = addSource(activeOrders, getOrderDate, (o) => o.total ?? o.totalAmount ?? o.total_amount ?? o.amount);
  const labsRevenue = addSource(activeLabs, getLabDate, (b) => b.price ?? b.totalPrice ?? b.amount);
  const wellnessRevenue = addSource(activeWellness, getWellnessDate, (w) => w.price ?? w.totalPrice ?? w.total_amount ?? w.amount);
  const apptsRevenue = addSource(activeAppts, getApptDate, (a) => a.fee ?? a.fees ?? a.price ?? a.amount);
  const extraPaymentsRevenue = addSource(unmatchedPayments, getPaymentDate, (p) => p.amount);

  return {
    monthOrders,
    monthLabs,
    monthWellness,
    monthAppts,
    monthPayments,
    totalRevenue: ordersRevenue + labsRevenue + wellnessRevenue + apptsRevenue + extraPaymentsRevenue,
    dailyMap,
    daysInMonth,
  };
}

export function formatAxisRupee(val) {
  const num = Number(val || 0);
  if (num <= 0) return '₹0';
  if (num >= 100000) return `₹${Number((num / 100000).toFixed(1))}L`;
  if (num >= 1000) return `₹${Number((num / 1000).toFixed(num % 1000 === 0 ? 0 : 1))}k`;
  return `₹${Math.round(num)}`;
}

export function buildRevenueChartData({ year, monthIndex, selectedMonthShort, summary }) {
  const daysInSelectedMonth = summary?.daysInMonth || new Date(year, monthIndex + 1, 0).getDate();
  const checkpointDays = [
    1,
    Math.min(5, Math.floor(daysInSelectedMonth * 0.16)),
    Math.min(9, Math.floor(daysInSelectedMonth * 0.30)),
    Math.min(13, Math.floor(daysInSelectedMonth * 0.43)),
    Math.min(17, Math.floor(daysInSelectedMonth * 0.56)),
    Math.min(21, Math.floor(daysInSelectedMonth * 0.70)),
    Math.min(25, Math.floor(daysInSelectedMonth * 0.83)),
    daysInSelectedMonth,
  ];
  const days = [1];
  for (let i = 1; i < 7; i++) {
    const prevDay = days[i - 1];
    const target = Math.max(prevDay + 1, Math.min(daysInSelectedMonth - (7 - i), checkpointDays[i]));
    days.push(target);
  }
  days.push(daysInSelectedMonth);

  const dailyMap = summary?.dailyMap || {};
  const bucketTotals = days.map((dayNum, idx) => {
    const startDay = idx === 0 ? 1 : days[idx - 1] + 1;
    let bucketSum = 0;
    for (let d = startDay; d <= dayNum; d++) {
      bucketSum += dailyMap[d] || 0;
    }
    return bucketSum;
  });

  const maxPointValue = Math.max(0, ...bucketTotals);
  const targetMax = maxPointValue > 0 ? maxPointValue * 1.2 : 50000;
  const rawStep = targetMax / 5;
  const magnitude = Math.pow(10, Math.floor(Math.log10(Math.max(1, rawStep))));
  const normalized = rawStep / magnitude;
  const niceFactor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  const step = Math.max(100, niceFactor * magnitude);
  const yMax = step * 5;
  const yPositions = [210, 176, 142, 108, 74, 40];
  const axisConfig = {
    yMax,
    ticks: yPositions.map((y, idx) => ({
      y,
      value: step * idx,
      label: formatAxisRupee(step * idx),
    })),
  };

  const xCoords = [48, 140, 232, 324, 416, 508, 600, 692];
  const chartPoints = days.map((dayNum, idx) => {
    const bucketRev = bucketTotals[idx] || 0;
    const rawVal = Math.round(bucketRev);
    const heightRatio = maxPointValue > 0 ? Math.max(0, Math.min(1, bucketRev / Math.max(1, yMax))) : 0;
    const y = Math.round(210 - heightRatio * 170);
    const valStr = rawVal >= 100000
      ? `₹${(rawVal / 100000).toFixed(1)}L`
      : `₹${rawVal.toLocaleString('en-IN')}`;

    return {
      x: xCoords[idx],
      y,
      label: `${selectedMonthShort} ${dayNum}`,
      value: valStr,
      rawVal,
      day: dayNum,
    };
  });

  let pathD = '';
  if (chartPoints.length > 0) {
    pathD = `M ${chartPoints[0].x} ${chartPoints[0].y}`;
    for (let i = 0; i < chartPoints.length - 1; i++) {
      const p0 = chartPoints[i];
      const p1 = chartPoints[i + 1];
      const mx = (p0.x + p1.x) / 2;
      pathD += ` C ${mx} ${p0.y}, ${mx} ${p1.y}, ${p1.x} ${p1.y}`;
    }
  }

  const areaD = chartPoints.length > 0
    ? `${pathD} L ${chartPoints[chartPoints.length - 1].x} 210 L ${chartPoints[0].x} 210 Z`
    : '';

  return { axisConfig, chartPoints, pathD, areaD };
}
