const INDIA_TIMEZONE = 'Asia/Kolkata';
const CONSULTATION_CUTOFF_MINUTES = 18 * 60 + 30; // 6:30 PM IST

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_INDEX = Object.freeze({
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
});
const DAY_TOKEN = /\b(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat)\b/gi;

const indiaDateTimeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: INDIA_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export const getIndiaDateTimeParts = (date = new Date()) => {
  const safeDate = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date(date);
  const resolvedDate = Number.isNaN(safeDate.getTime()) ? new Date() : safeDate;
  const parts = {};
  indiaDateTimeFormatter.formatToParts(resolvedDate).forEach(({ type, value }) => {
    if (type !== 'literal') parts[type] = Number(value);
  });
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour === 24 ? 0 : parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
};

export const addDaysToIsoDate = (isoDate, offsetDays = 0) => {
  const match = String(isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + Number(offsetDays || 0)));
  const year = utc.getUTCFullYear();
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getIndiaDateInputValue = (date = new Date(), offsetDays = 0) => {
  const { year, month, day } = getIndiaDateTimeParts(date);
  const base = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return offsetDays ? addDaysToIsoDate(base, offsetDays) : base;
};

export const isAfterConsultationCutoffIST = (date = new Date()) => {
  const { hour, minute } = getIndiaDateTimeParts(date);
  return hour * 60 + minute >= CONSULTATION_CUTOFF_MINUTES;
};

export const getDefaultConsultationDateIST = (date = new Date()) =>
  getIndiaDateInputValue(date, isAfterConsultationCutoffIST(date) ? 1 : 0);

export const toLocalDateInputValue = (date = new Date()) => getIndiaDateInputValue(date);

export const normalizeConsultationDateString = (value, now = new Date()) => {
  const text = String(value || '').trim();
  if (!text) return getDefaultConsultationDateIST(now);
  const lower = text.toLowerCase();
  if (lower === 'today' || lower.startsWith('today,')) return getDefaultConsultationDateIST(now);
  if (lower === 'tomorrow' || lower.startsWith('tomorrow,')) return getIndiaDateInputValue(now, 1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;

  const cleaned = text.replace(/^(today|tomorrow),?\s*/i, '').split(',')[0].trim();
  const parsedClean = Date.parse(cleaned);
  if (!Number.isNaN(parsedClean)) return getIndiaDateInputValue(new Date(parsedClean));
  const parsedRaw = Date.parse(text);
  if (!Number.isNaN(parsedRaw)) return getIndiaDateInputValue(new Date(parsedRaw));
  return getDefaultConsultationDateIST(now);
};

export const clampConsultationDateIST = (value, now = new Date()) => {
  const minDate = getDefaultConsultationDateIST(now);
  const normalized = normalizeConsultationDateString(value, now);
  return normalized < minDate ? minDate : normalized;
};

export const resolveDoctorConsultationDateForSave = (value, now = new Date()) => {
  const defaultDate = getDefaultConsultationDateIST(now);
  const todayIst = getIndiaDateInputValue(now, 0);
  const text = String(value || '').trim();
  if (!text) return defaultDate;
  const lower = text.toLowerCase();
  if (lower === 'today' || lower.startsWith('today,')) return defaultDate;
  if (lower === 'tomorrow' || lower.startsWith('tomorrow,')) return getIndiaDateInputValue(now, 1);
  const normalized = normalizeConsultationDateString(text, now);
  if (normalized === todayIst && isAfterConsultationCutoffIST(now)) {
    return defaultDate;
  }
  return normalized;
};

export const formatConsultationDateLabelIST = (dateInput, options = { month: 'short', day: 'numeric', year: 'numeric' }) => {
  if (!dateInput) return '';
  const str = String(dateInput).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const utc = new Date(Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])));
    return utc.toLocaleDateString('en-IN', { ...options, timeZone: 'UTC' });
  }
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return str;
  return parsed.toLocaleDateString('en-IN', { ...options, timeZone: INDIA_TIMEZONE });
};

const asList = (value) => {
  if (Array.isArray(value)) return value.map((item) => String(item ?? '').trim()).filter(Boolean);
  return String(value ?? '')
    .split(/[,;\n|]+/)
    .map((item) => item.replace(/[\[\]"']/g, '').trim())
    .filter(Boolean);
};

export const getDoctorAvailableDays = (doctor) => [
  doctor?.available_days,
  doctor?.availableDays,
  doctor?.opd_days,
  doctor?.opdDays,
].map(asList).find((days) => days.length) || [];

export const getDoctorAvailableSlots = (doctor) => [
  doctor?.available_slots,
  doctor?.availableSlots,
  doctor?.opd_time,
  doctor?.opdTime,
].map(asList).find((slots) => slots.length) || [];

const dayIndexes = (doctor) => {
  const days = getDoctorAvailableDays(doctor);
  if (days.some((day) => /^(daily|every day|all days)$/i.test(day))) return new Set(DAY_NAMES.map((_, index) => index));

  const indexes = new Set();
  days.forEach((day) => {
    const tokens = [...day.matchAll(DAY_TOKEN)].map((match) => DAY_INDEX[match[0].slice(0, 3).toLowerCase()]);
    if (tokens.length >= 2 && /(?:-|\bto\b|\bthrough\b)/i.test(day)) {
      let current = tokens[0];
      indexes.add(current);
      while (current !== tokens[tokens.length - 1]) {
        current = (current + 1) % DAY_NAMES.length;
        indexes.add(current);
      }
      return;
    }
    tokens.forEach((index) => indexes.add(index));
  });
  return indexes;
};

export const getDoctorAvailableDayLabels = (doctor) => {
  const indexes = dayIndexes(doctor);
  return indexes.size ? DAY_NAMES.filter((_, index) => indexes.has(index)) : getDoctorAvailableDays(doctor);
};

export const isDoctorAvailableOnDate = (doctor, dateValue) => {
  if (!dateValue) return false;
  const match = String(dateValue).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dayOfWeek = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay()
    : getIndiaDateTimeParts(new Date(dateValue)).day !== undefined
      ? (() => {
          const iso = getIndiaDateInputValue(new Date(dateValue));
          const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
          return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay() : Number.NaN;
        })()
      : Number.NaN;
  if (!Number.isInteger(dayOfWeek)) return false;
  return dayIndexes(doctor).has(dayOfWeek);
};
