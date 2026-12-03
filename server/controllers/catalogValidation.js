import { ApiError } from '../utils/apiError.js';
import { STANDARD_DISCOUNT_PERCENT, calculateSellingPriceFromMrp } from '../../src/utils/pricing.js';

const nameFor = (kind) => ({ doctors: 'doctor', surgery: 'surgery package', wellness: 'wellness package', physiotherapy: 'physiotherapy service' }[kind]);

const applyAutoMrpDiscountIfMissingSellingPrice = (record, sellingField, existing = null) => {
  const hasNewMrp = record.mrp !== undefined && record.mrp !== null && record.mrp !== '';
  const hasDiscountUpdate = ['discount_percentage', 'discount', 'discountPercent'].some(
    (field) => record[field] !== undefined && record[field] !== null && record[field] !== ''
  );
  const mrpSource = hasNewMrp
    ? record.mrp
    : (hasDiscountUpdate && existing?.mrp !== undefined && existing?.mrp !== null && existing?.mrp !== '' ? existing.mrp : undefined);
  if (mrpSource === undefined) return;
  const mrpNum = Number(mrpSource);
  if (!Number.isFinite(mrpNum) || mrpNum < 0) return;

  const rawDiscount = record.discount_percentage ?? record.discountPercent ?? record.discount
    ?? existing?.discount_percentage ?? existing?.discountPercent ?? existing?.discount;
  let activeDiscount = STANDARD_DISCOUNT_PERCENT;
  if (rawDiscount !== undefined && rawDiscount !== null && rawDiscount !== '') {
    const parsedDiscount = Number(rawDiscount);
    if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0 || parsedDiscount > 100) {
      throw new ApiError(400, 'discount percentage must be between 0 and 100.', 'INVALID_CATALOG_VALUE');
    }
    activeDiscount = parsedDiscount;
  }

  if (record[sellingField] === undefined || record[sellingField] === null || record[sellingField] === '') {
    const calculated = calculateSellingPriceFromMrp(mrpNum, activeDiscount);
    record[sellingField] = calculated;
    if (sellingField === 'fee') record.consultation_fee = calculated;
    if (sellingField === 'price') {
      record.discounted_price = calculated;
    }
    record.discount_percentage = activeDiscount;
    record.discount = activeDiscount;
  }
};

export const inventoryDiscountValidator = (input, { existing = null } = {}) => {
  const record = { ...input };
  applyAutoMrpDiscountIfMissingSellingPrice(record, 'price', existing);
  for (const field of ['price', 'mrp', 'discounted_price', 'discount_percentage', 'discount', 'discountPercent']) {
    if (record[field] === undefined || record[field] === null || record[field] === '') continue;
    const value = Number(record[field]);
    if (!Number.isFinite(value) || value < 0) {
      throw new ApiError(400, `${field.replaceAll('_', ' ')} must be a non-negative number.`, 'INVALID_CATALOG_VALUE');
    }
    if (['discount_percentage', 'discount', 'discountPercent'].includes(field) && value > 100) {
      throw new ApiError(400, `${field.replaceAll('_', ' ')} must not exceed 100.`, 'INVALID_CATALOG_VALUE');
    }
    record[field] = value;
  }
  return record;
};

export const catalogRecordValidator = (kind) => (input, { creating, existing = null }) => {
  const record = { ...input };
  const requiredByKind = {
    doctors: ['name', 'specialty', 'qualification', 'experience', 'hospital', 'opd_days', 'opd_time', 'fee'],
    surgery: ['name', 'category', 'description', 'included_services', 'price'],
    wellness: ['name', 'category', 'description', 'included_services', 'price'],
    physiotherapy: ['name', 'category', 'description', 'treatment_details', 'session_duration', 'price', 'availability'],
  };
  if (!requiredByKind[kind]) throw new ApiError(400, 'Unsupported catalog type.', 'INVALID_CATALOG_TYPE');
  applyAutoMrpDiscountIfMissingSellingPrice(record, kind === 'doctors' ? 'fee' : 'price', existing);
  {
    const missing = requiredByKind[kind].find((field) => {
      const value = record[field];
      const mustBePresent = creating || Object.hasOwn(input, field);
      return mustBePresent && (value === undefined || value === null || (typeof value === 'string' && value.trim() === '') || (Array.isArray(value) && value.length === 0));
    });
    if (missing) throw new ApiError(400, `A ${nameFor(kind)} requires ${missing.replaceAll('_', ' ')}.`, 'CATALOG_FIELD_REQUIRED');
  }
  for (const field of ['fee', 'price', 'mrp', 'discount_percentage', 'total_tests_count']) {
    if (record[field] === undefined || record[field] === null || record[field] === '') continue;
    const value = Number(record[field]);
    if (!Number.isFinite(value) || value < 0) throw new ApiError(400, `${field.replaceAll('_', ' ')} must be a non-negative number.`, 'INVALID_CATALOG_VALUE');
    if (field === 'discount_percentage' && value > 100) {
      throw new ApiError(400, 'discount percentage must not exceed 100.', 'INVALID_CATALOG_VALUE');
    }
    record[field] = value;
  }
  for (const field of ['name', 'specialty', 'category', 'description', 'qualification', 'experience', 'hospital', 'opd_days', 'opd_time', 'treatment_details', 'session_duration', 'availability']) {
    if (record[field] !== undefined && record[field] !== null) record[field] = String(record[field]).trim();
  }
  if (record.image_url && /^(blob:|data:)/i.test(String(record.image_url))) {
    throw new ApiError(400, 'Use an uploaded permanent image URL, not a temporary browser URL.', 'TEMPORARY_IMAGE_REFERENCE');
  }
  if (record.image_url) {
    const imageReference = String(record.image_url).trim();
    if (!imageReference.startsWith('/')) {
      try {
        const parsed = new URL(imageReference);
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid protocol');
      } catch {
        throw new ApiError(400, 'Enter a valid permanent image URL or upload an image file.', 'INVALID_IMAGE_REFERENCE');
      }
    }
  }
  return record;
};
