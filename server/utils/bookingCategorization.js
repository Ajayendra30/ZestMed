import {
  getExplicitBookingCategory,
  isLabTestOrPackage,
  isWellnessPackage,
} from '../../src/utils/itemClassification.js';

export const classifyCartItem = (item) => {
  const explicitCategory = getExplicitBookingCategory(item);
  if (explicitCategory) return explicitCategory;
  if (isWellnessPackage(item)) return 'wellness';
  return isLabTestOrPackage(item) ? 'lab' : 'medicine';
};

export const getMedicineItems = (items) => (Array.isArray(items) ? items : [])
  .filter((item) => classifyCartItem(item) === 'medicine');

export const getItemSubtotal = (items) => (Array.isArray(items) ? items : []).reduce(
  (sum, item) => sum + (Number(item?.price) || 0) * (Number(item?.quantity) || 1),
  0,
);
