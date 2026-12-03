import test from 'node:test';
import assert from 'node:assert/strict';
import { FIXED_DELIVERY_CHARGE, calculateCartPricing, calculateBuyNowPricing, calculateDiagnosticBookPricing } from '../src/utils/cartPricing.js';

test('cart pricing applies fixed ₹10 delivery charge regardless of cart total and preserves discount decimals', () => {
  assert.equal(FIXED_DELIVERY_CHARGE, 10);

  // Example from requirements: MRP 499, 20% discounted price 399.20, delivery 10 -> 409.20
  const example = calculateCartPricing([
    { id: 'test-1', name: 'Sample Test', mrp: 499, price: 399.2, quantity: 1 },
  ]);
  assert.equal(example.totalMRP, 499);
  assert.equal(example.totalSavings, 99.8);
  assert.equal(example.subtotal, 399.2);
  assert.equal(example.deliveryCharge, 10);
  assert.equal(example.grandTotal, 409.2);

  // High-value cart (> ₹500) still uses fixed ₹10 delivery charge
  const highValue = calculateCartPricing([
    { id: 'pkg-1', name: 'Health Package', mrp: 1000, price: 800, quantity: 1 },
  ]);
  assert.equal(highValue.deliveryCharge, 10);
  assert.equal(highValue.grandTotal, 810);

  // Empty cart has ₹0 delivery charge
  const empty = calculateCartPricing([]);
  assert.equal(empty.deliveryCharge, 0);
  assert.equal(empty.grandTotal, 0);
});

test('calculateBuyNowPricing applies fixed 20% discount off MRP and ₹10 delivery without mutating cart', () => {
  const single = calculateBuyNowPricing({ id: 'med-1', name: 'Test Med', mrp: 499, price: 420 }, 1);
  assert.equal(single.quantity, 1);
  assert.equal(single.totalMRP, 499);
  assert.equal(single.discountPercent, 20);
  assert.equal(single.discountAmount, 99.8);
  assert.equal(single.finalSellingPrice, 399.2);
  assert.equal(single.deliveryCharge, 10);
  assert.equal(single.payableTotal, 409.2);

  const multi = calculateBuyNowPricing({ id: 'med-2', name: 'Becosules Capsule', mrp: 149, price: 125 }, 2);
  assert.equal(multi.quantity, 2);
  assert.equal(multi.unitSellingPrice, 119.2);
  assert.equal(multi.totalMRP, 298);
  assert.equal(multi.discountAmount, 59.6);
  assert.equal(multi.finalSellingPrice, 238.4);
  assert.equal(multi.deliveryCharge, 10);
  assert.equal(multi.payableTotal, 248.4);
});

test('calculateDiagnosticBookPricing applies fixed 20% discount off test MRP without adding delivery fee', () => {
  const pricing = calculateDiagnosticBookPricing({ id: 'test-cbc', name: 'Complete Blood Count (CBC)', mrp: 499, price: 399 });
  assert.equal(pricing.mrp, 499);
  assert.equal(pricing.discountPercent, 20);
  assert.equal(pricing.discountAmount, 99.8);
  assert.equal(pricing.finalSellingPrice, 399.2);
  assert.equal(pricing.payableTotal, 399.2);
});
