const readStatusValue = (bookingOrStatus) => {
  if (!bookingOrStatus || typeof bookingOrStatus !== 'object') return bookingOrStatus;
  return [
    bookingOrStatus.bookingStatus,
    bookingOrStatus.booking_status,
    bookingOrStatus.order_status,
    bookingOrStatus.orderStatus,
    bookingOrStatus.status,
    bookingOrStatus.name,
  ].find((value) => value !== null && value !== undefined && String(value).trim()) ?? '';
};

export const normalizeBookingStatus = (bookingOrStatus) => {
  const rawStatus = String(readStatusValue(bookingOrStatus) ?? '');
  const status = rawStatus
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  if (!status) return 'unknown';
  if (status.includes('cancel')) return 'cancelled';
  if (/\b(pending|process(?:ing)?|progress|await(?:ing)?|placed|in progress)\b/.test(status)) return 'pending';
  if (/\b(complete(?:d)?|deliver(?:ed|y)?|fulfill(?:ed)?|collected|published)\b/.test(status) || /\breport (?:ready|available|published)\b/.test(status)) {
    return 'completed';
  }
  if (/\b(confirm(?:ed)?|scheduled|accepted|booked|approved)\b/.test(status)) return 'confirmed';
  return 'unknown';
};

export const filterBookingsByStatus = (bookings, statusFilter = 'all') => {
  const records = (Array.isArray(bookings) ? bookings : []).filter(Boolean);
  if (!statusFilter || statusFilter === 'all') return records;
  return records.filter((booking) => normalizeBookingStatus(booking) === statusFilter);
};

export const getBookingStatusCounts = (bookings) => {
  const records = (Array.isArray(bookings) ? bookings : []).filter(Boolean);
  const counts = { all: records.length, confirmed: 0, pending: 0, completed: 0, cancelled: 0 };
  records.forEach((booking) => {
    const status = normalizeBookingStatus(booking);
    if (Object.hasOwn(counts, status) && status !== 'all') counts[status] += 1;
  });
  return counts;
};
