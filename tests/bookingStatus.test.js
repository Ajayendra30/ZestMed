import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterBookingsByStatus,
  getBookingStatusCounts,
  normalizeBookingStatus,
} from '../src/utils/bookingStatus.js';

const bookings = [
  { itemType: 'medicine', order_status: 'PROCESSING' },
  { itemType: 'lab', status: 'pending_collection' },
  { itemType: 'wellness', bookingStatus: ' Appointment_Confirmed ' },
  { itemType: 'surgery', status: 'Scheduled' },
  { itemType: 'physiotherapy', status: 'COMPLETED' },
  { itemType: 'doctor', status: 'Cancelled' },
];

test('normalizes booking status capitalization and formatting from database fields', () => {
  assert.equal(normalizeBookingStatus({ order_status: 'PROCESSING' }), 'pending');
  assert.equal(normalizeBookingStatus({ bookingStatus: '', status: 'Confirmed' }), 'confirmed');
  assert.equal(normalizeBookingStatus({ status: 'pending_collection' }), 'pending');
  assert.equal(normalizeBookingStatus({ bookingStatus: ' Appointment_Confirmed ' }), 'confirmed');
  assert.equal(normalizeBookingStatus({ status: 'report-ready' }), 'completed');
  assert.equal(normalizeBookingStatus({ status: 'Cancelled' }), 'cancelled');
});

test('all status filter returns records across every booking category', () => {
  assert.deepEqual(filterBookingsByStatus(bookings, 'all'), bookings);
});

test('each status filter returns only matching bookings across all categories', () => {
  assert.deepEqual(filterBookingsByStatus(bookings, 'confirmed').map(({ itemType }) => itemType), ['wellness', 'surgery']);
  assert.deepEqual(filterBookingsByStatus(bookings, 'pending').map(({ itemType }) => itemType), ['medicine', 'lab']);
  assert.deepEqual(filterBookingsByStatus(bookings, 'completed').map(({ itemType }) => itemType), ['physiotherapy']);
  assert.deepEqual(filterBookingsByStatus(bookings, 'cancelled').map(({ itemType }) => itemType), ['doctor']);
});

test('status filter counts match the provided booking set', () => {
  assert.deepEqual(getBookingStatusCounts(bookings), {
    all: 6,
    confirmed: 2,
    pending: 2,
    completed: 1,
    cancelled: 1,
  });
});
