import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePrescriptionFile } from '../src/utils/prescriptionFileValidation.js';

const makeFile = (name, type, size = 1024) => ({ name, type, size });

test('prescription uploads accept supported image and PDF formats', () => {
  for (const file of [
    makeFile('rx.jpg', 'image/jpeg'),
    makeFile('rx.jpeg', 'image/jpeg'),
    makeFile('rx.png', 'image/png'),
    makeFile('rx.pdf', 'application/pdf'),
  ]) {
    assert.deepEqual(validatePrescriptionFile(file), { valid: true });
  }
});

test('prescription uploads reject unsupported file types', () => {
  const result = validatePrescriptionFile(makeFile('rx.webp', 'image/webp'));
  assert.equal(result.valid, false);
  assert.match(result.error, /Invalid file format/);
});

test('prescription uploads accept exactly 10 MB and reject larger files', () => {
  assert.deepEqual(
    validatePrescriptionFile(makeFile('rx.pdf', 'application/pdf', 10 * 1024 * 1024)),
    { valid: true },
  );

  const result = validatePrescriptionFile(makeFile('rx.pdf', 'application/pdf', 10 * 1024 * 1024 + 1));
  assert.equal(result.valid, false);
  assert.match(result.error, /10MB limit/);
});

test('prescription upload validation requires a selected file', () => {
  const result = validatePrescriptionFile(null);
  assert.equal(result.valid, false);
  assert.match(result.error, /select a file/i);
});
