import test from 'node:test';
import assert from 'node:assert/strict';
import { ASSAM_DELIVERY_CITIES, resolveAssamCitySelection } from '../src/utils/assamDeliveryCities.js';

test('resolveAssamCitySelection resolves all 8 Assam district dropdown options with valid 78xxxx PIN codes', () => {
  assert.equal(ASSAM_DELIVERY_CITIES.length, 8);
  for (const entry of ASSAM_DELIVERY_CITIES) {
    const resolved = resolveAssamCitySelection(entry.value, [{ city: 'Guwahati - Dispur', district: 'Kamrup Metro', pincode: '781005' }]);
    assert.equal(resolved.city, entry.value);
    assert.equal(resolved.district, entry.district);
    assert.match(resolved.pincode, /^78\d{4}$/);
  }
});

test('resolveAssamCitySelection tolerates LocationContext objects with city instead of name', () => {
  const resolved = resolveAssamCitySelection('Dispur', [{ city: 'Guwahati - Dispur / Secretariat', district: 'Kamrup Metro', pincode: '781005' }]);
  assert.equal(resolved.city, 'Dispur');
  assert.equal(resolved.district, 'Kamrup Metro');
  assert.equal(resolved.pincode, '781005');
});
