import test from 'node:test';
import assert from 'node:assert/strict';
import {
  selectPopularMedicines,
  selectPopularLabTests,
  formatCatalogAmount,
  formatDiscountLabel,
} from '../src/utils/popularCatalog.js';
import { normalizeMedicineItem } from '../src/services/medicineService.js';
import { normalizeLabTestItem } from '../src/services/labTestService.js';

test('selectPopularMedicines deduplicates, prioritizes in-stock items, and orders by popularityRank', () => {
  const meds = [
    normalizeMedicineItem({ id: 'med-out', name: 'Out Stock Med', price: 50, mrp: 100, stock: 0, inStock: false, popularityRank: 1 }),
    normalizeMedicineItem({ id: 'med-3', name: 'Augovin 625 mg Tablet', price: 210, mrp: 232, popularityRank: 3, image: '/medicines/augovin-625.png' }),
    normalizeMedicineItem({ id: 'med-1', name: 'Crocin 500 mg Tablet', price: 96, mrp: 120, discount: 20, popularityRank: 1, image: '/medicines/crocin-500.png' }),
    normalizeMedicineItem({ id: 'med-1-dup', name: 'Crocin 500 mg Tablet', price: 96, mrp: 120, popularityRank: 1 }),
    normalizeMedicineItem({ id: 'med-2', name: 'Disprin Tablet', price: 80, mrp: 100, discount: 20, popularityRank: 2, image: '/medicines/disprin.png' }),
  ];

  const selected = selectPopularMedicines(meds, 3);
  assert.deepEqual(
    selected.map((m) => m.name),
    ['Crocin 500 mg Tablet', 'Disprin Tablet', 'Augovin 625 mg Tablet']
  );
  assert.equal(formatDiscountLabel(selected[0]), '20% OFF');
  assert.equal(formatCatalogAmount(selected[0].price), 96);
});

test('selectPopularLabTests deduplicates and orders by popularRank while formatting numeric discounts', () => {
  const tests = [
    normalizeLabTestItem({ id: 'test-3', name: 'Liver Function Test (LFT)', price: 699, mrp: 1299, popularRank: 3, image: '/lab-tests/liver.png' }),
    normalizeLabTestItem({ id: 'test-1', name: 'Complete Blood Count (CBC)', price: 399, mrp: 499, discountPercent: 20, popularRank: 1, image: '/lab-tests/cbc.png' }),
    normalizeLabTestItem({ id: 'test-2', name: 'Thyroid Profile (T3, T4, TSH)', price: 699, mrp: 999, discountPercent: 30, popularRank: 2, image: '/lab-tests/thyroid.png' }),
    normalizeLabTestItem({ id: 'test-1-dup', name: 'Complete Blood Count (CBC)', price: 399, mrp: 499, popularRank: 1 }),
  ];

  const selected = selectPopularLabTests(tests, 3);
  assert.deepEqual(
    selected.map((t) => t.name),
    ['Complete Blood Count (CBC)', 'Thyroid Profile (T3, T4, TSH)', 'Liver Function Test (LFT)']
  );
  assert.equal(formatDiscountLabel(selected[0]), '20% OFF');
  assert.equal(formatDiscountLabel(selected[1]), '30% OFF');
});
