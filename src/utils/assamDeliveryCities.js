// src/utils/assamDeliveryCities.js
// District and default 78xxxx PIN code mapping for Assam delivery addresses.

export const ASSAM_DELIVERY_CITIES = [
  { value: 'Guwahati', label: 'Guwahati (Kamrup Metro)', district: 'Kamrup Metropolitan (Guwahati)', pincode: '781001' },
  { value: 'Dibrugarh', label: 'Dibrugarh', district: 'Dibrugarh', pincode: '786001' },
  { value: 'Silchar', label: 'Silchar (Cachar)', district: 'Cachar (Silchar)', pincode: '788001' },
  { value: 'Jorhat', label: 'Jorhat', district: 'Jorhat', pincode: '785001' },
  { value: 'Nagaon', label: 'Nagaon', district: 'Nagaon', pincode: '782001' },
  { value: 'Tezpur', label: 'Tezpur (Sonitpur)', district: 'Sonitpur (Tezpur)', pincode: '784001' },
  { value: 'Tinsukia', label: 'Tinsukia', district: 'Tinsukia', pincode: '786125' },
  { value: 'Bongaigaon', label: 'Bongaigaon', district: 'Bongaigaon', pincode: '783380' },
];

export function resolveAssamCitySelection(selectedCity, fallbackLocations = [], fallbackPincode = '781001') {
  const query = String(selectedCity || '').trim().toLowerCase();
  const cityMeta = ASSAM_DELIVERY_CITIES.find(
    (entry) =>
      entry.value.toLowerCase() === query ||
      entry.label.toLowerCase().includes(query) ||
      entry.district.toLowerCase().includes(query)
  );
  if (cityMeta) {
    return {
      city: cityMeta.value,
      district: cityMeta.district,
      pincode: cityMeta.pincode,
    };
  }
  const matched = Array.isArray(fallbackLocations)
    ? fallbackLocations.find((d) => String(d?.name || d?.city || '').toLowerCase().includes(query))
    : null;
  return {
    city: selectedCity || 'Guwahati',
    district: matched?.district || selectedCity || 'Kamrup Metropolitan (Guwahati)',
    pincode: matched?.pincode || fallbackPincode || '781001',
  };
}
