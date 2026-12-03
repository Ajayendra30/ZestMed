import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMedicineImageFile } from '../src/utils/medicineImageValidation.js';

const makeFile = (name, type, size = 1024) => ({ name, type, size });

test('medicine image validation accepts JPG, JPEG, PNG and WebP', () => {
  for (const file of [
    makeFile('product.jpg', 'image/jpeg'),
    makeFile('product.jpeg', 'image/jpeg'),
    makeFile('product.png', 'image/png'),
    makeFile('product.webp', 'image/webp'),
  ]) {
    assert.deepEqual(validateMedicineImageFile(file), { valid: true });
  }
});

test('medicine image validation rejects unsupported or mismatched file types', () => {
  for (const file of [
    makeFile('product.gif', 'image/gif'),
    makeFile('product.jpg', 'image/png'),
    makeFile('product.svg', 'image/svg+xml'),
  ]) {
    assert.equal(validateMedicineImageFile(file).valid, false);
  }
});

test('medicine image validation accepts 10 MB and rejects larger or empty files', () => {
  assert.deepEqual(
    validateMedicineImageFile(makeFile('product.png', 'image/png', 10 * 1024 * 1024)),
    { valid: true },
  );
  assert.equal(validateMedicineImageFile(makeFile('product.png', 'image/png', 10 * 1024 * 1024 + 1)).valid, false);
  assert.equal(validateMedicineImageFile(makeFile('product.png', 'image/png', 0)).valid, false);
});
