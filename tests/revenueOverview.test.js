import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRevenueChartData,
  computeMonthlyRevenueSummary,
  getRecordDay,
  isActiveRevenueRecord,
  isDateInMonth,
} from '../src/utils/revenueOverview.js';

test('revenueOverview parses dates cleanly without timezone drift and handles Yesterday on the 1st', () => {
  assert.equal(isDateInMonth('2026-12-01', 2026, 11), true);
  assert.equal(getRecordDay('2026-12-01'), 1);
  assert.equal(isDateInMonth('2026-11-30T16:28:11.401Z', 2026, 10), true);
  assert.equal(isDateInMonth('30 Nov 2026, 09:58 pm', 2026, 10), true);
  assert.equal(isDateInMonth('02 Dec 2026, 07:44 pm', 2026, 11), true);
  assert.equal(isDateInMonth('', 2026, 11), false);
});

test('revenueOverview excludes cancelled/failed/refunded bookings and reconciles unmatched payment records without double counting', () => {
  const medicineOrders = [
    { id: 'ZM-ORD-1796056063051-6927-CART', total: 28, status: 'Out for Delivery', createdAt: '2026-11-30T16:27:45.728Z' },
    { id: 'ZM-ORD-1796220515213-8476-CART', total: 84, status: 'Out for Delivery', createdAt: '2026-12-02T14:10:04.116Z' },
    { id: 'ZM-ORD-CANCELLED', total: 500, status: 'Cancelled', createdAt: '2026-12-02T10:00:00.000Z' },
  ];
  const diagnosticLabBookings = [
    { id: 'ZM-LAB-1796056063051-6927-0', price: 699, status: 'Report Published', createdAt: '2026-11-30T16:28:11.401Z' },
    { id: 'ZM-LAB-1796057619191-2960-1', price: 899, status: 'Report Published', createdAt: '2026-11-30T16:53:42.538Z' },
    { id: 'ZM-LAB-1796220515213-8476-1', price: 1199, status: 'Report Published', createdAt: '2026-12-02T14:10:04.150Z' },
  ];
  const wellnessBookings = [
    { id: 'ZM-WEL-1796056063051-6927-0', price: 2499, status: 'Report Published', createdAt: '2026-11-30T16:28:11.402Z' },
    { id: 'ZM-WEL-2', price: 3299, status: 'Report Published', createdAt: '2026-11-30T16:53:42.537Z' },
    { id: 'ZM-WEL-3', price: 2499, status: 'Report Published', createdAt: '2026-12-02T14:10:04.150Z' },
    { id: 'ZM-WEL-4', price: 2499, status: 'Report Published', createdAt: '2026-12-02T14:10:04.150Z' },
  ];
  const appointmentsList = [
    { id: 'ZM-DOC-1', fee: 800, status: 'Confirmed', createdAt: '2026-11-30T16:34:49.123Z' },
    { id: 'ZM-DOC-2', fee: 800, status: 'Confirmed', createdAt: '2026-12-02T14:47:00.705Z' },
    { id: 'ZM-PHY-2026123-947', fee: 1200, status: 'Confirmed', createdAt: '2026-12-02T14:13:44.108Z' },
    { id: 'ZM-SRG-20261203-940', fee: 25000, status: 'Confirmed', createdAt: '2026-12-02T13:56:07.654Z' },
    { id: 'ZM-DOC-FAILED', fee: 1500, paymentStatus: 'Failed', createdAt: '2026-12-03T08:00:00.000Z' },
  ];
  const payments = [
    // Matched checkout payment (should not double count 28+699+2499)
    { id: 'txn_1', ref: 'ZM-ORD-1796056063051-6927-CART', amount: 3226, status: 'Success', createdAt: '2026-11-30T16:28:11.033Z', date: '30 Nov 2026, 09:58 pm' },
    // Matched Dec 2 payments (should not double count surgery/physio)
    { id: 'txn_2', ref: 'ZM-SRG-20261203-940', amount: 25000, status: 'Success', createdAt: '2026-12-02T13:56:44.372Z', date: '02 Dec 2026, 07:26 pm' },
    { id: 'txn_3', ref: 'ZM-PHY-2026123-947', amount: 1200, status: 'Success', createdAt: '2026-12-02T14:14:08.346Z', date: '02 Dec 2026, 07:44 pm' },
    // Standalone verified payment on Dec 10 (should be included)
    { id: 'txn_4', ref: 'ZM-DIRECT-100', amount: 1500, status: 'Success', createdAt: '2026-12-10T10:00:00.000Z', date: '10 Dec 2026, 03:30 pm' },
    // Failed payment (must be excluded)
    { id: 'txn_5', ref: 'ZM-DIRECT-999', amount: 9000, status: 'Failed', createdAt: '2026-12-10T11:00:00.000Z', date: '10 Dec 2026, 04:30 pm' },
  ];

  assert.equal(isActiveRevenueRecord({ status: 'Cancelled' }), false);
  assert.equal(isActiveRevenueRecord({ status: 'Confirmed', payment_status: 'Refunded' }), false);

  const novSummary = computeMonthlyRevenueSummary({
    year: 2026,
    monthIndex: 10,
    medicineOrders,
    diagnosticLabBookings,
    wellnessBookings,
    appointmentsList,
    payments,
  });
  assert.equal(novSummary.totalRevenue, 8224);

  const decSummary = computeMonthlyRevenueSummary({
    year: 2026,
    monthIndex: 11,
    medicineOrders,
    diagnosticLabBookings,
    wellnessBookings,
    appointmentsList,
    payments,
  });
  // 33281 active bookings/orders + 1500 standalone verified payment = 34781 (excluding 500 cancelled, 1500 failed, 9000 failed payment)
  assert.equal(decSummary.totalRevenue, 34781);

  const decChart = buildRevenueChartData({
    year: 2026,
    monthIndex: 11,
    selectedMonthShort: 'Dec',
    summary: decSummary,
  });
  // Period-bucketed chart: Dec 1 = 0, Dec 4 = 33281, Dec 9 = 0, Dec 13 = 1500, Dec 17..31 = 0 (not flat across the whole month!)
  assert.equal(decChart.chartPoints.length, 8);
  assert.equal(decChart.chartPoints[0].rawVal, 0);
  assert.equal(decChart.chartPoints[1].rawVal, 33281);
  assert.equal(decChart.chartPoints[2].rawVal, 0);
  assert.equal(decChart.chartPoints[3].rawVal, 1500);
  assert.equal(decChart.chartPoints[7].rawVal, 0);
  assert.equal(
    decChart.chartPoints.reduce((sum, pt) => sum + pt.rawVal, 0),
    decSummary.totalRevenue
  );

  // Empty month must stay 0 (must not fall back to all-time revenue)
  const janSummary = computeMonthlyRevenueSummary({
    year: 2027,
    monthIndex: 0,
    medicineOrders,
    diagnosticLabBookings,
    wellnessBookings,
    appointmentsList,
    payments,
  });
  assert.equal(janSummary.totalRevenue, 0);
  const janChart = buildRevenueChartData({
    year: 2027,
    monthIndex: 0,
    selectedMonthShort: 'Jan',
    summary: janSummary,
  });
  assert.equal(janChart.axisConfig.yMax, 50000);
  assert.ok(janChart.chartPoints.every((pt) => pt.rawVal === 0 && pt.y === 210));
});
