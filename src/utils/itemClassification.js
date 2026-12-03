const normalizeCategoryValue = (value) => String(typeof value === 'object' ? value?.name : value || '')
  .toLowerCase().trim().replaceAll('_', ' ').replaceAll('-', ' ');

export function normalizeBookingCategory(value) {
  const type = normalizeCategoryValue(value);
  if (!type) return null;
  if (type.includes('medicine') || type.includes('pharmacy') || type === 'drug') return 'medicine';
  if (type.includes('wellness') || type.includes('preventive package')) return 'wellness';
  if (type.includes('surgery')) return 'surgery';
  if (type.includes('physio')) return 'physiotherapy';
  if (type.includes('doctor') || type.includes('appointment') || type.includes('consultation')) return 'doctor';
  if (type.includes('lab') || type.includes('diagnostic') || type.includes('pathology') || type === 'test') return 'lab';
  return null;
}

export function getExplicitBookingCategory(record) {
  const fields = [
    record?.itemType,
    record?.bookingType,
    record?.booking_type,
    record?.service_type,
    record?.serviceType,
    record?.displayType,
    record?.type,
    record?.category?.name || record?.category,
    record?.categoryName,
  ];
  for (const field of fields) {
    const category = normalizeBookingCategory(field);
    if (category) return category;
  }
  return null;
}

/**
 * Universal Item Classifier for Zestmed Healthcare
 * Accurately determines if an item is a Diagnostic Lab Test, Wellness Package, or Medicine
 */

export function isLabTestOrPackage(item) {
  if (!item) return false;

  const explicitCategory = getExplicitBookingCategory(item);
  if (explicitCategory) return explicitCategory === 'lab' || explicitCategory === 'wellness';

  const type = String(item.type || item.itemType || '').toLowerCase().trim();
  const cat = String(item.category || item.categoryName || '').toLowerCase().trim();
  const name = String(item.name || item.title || item.testName || '').toLowerCase().trim();
  const id = String(item.id || item.itemId || item.testCode || '').toLowerCase().trim();

  // 1. Explicit Lab/Diagnostic/Package Types
  if (['test', 'diagnostic', 'lab', 'package', 'wellness', 'screening', 'pathology'].includes(type)) {
    return true;
  }

  // 2. Explicit Medicine Types
  if (['medicine', 'pharma', 'pharmacy', 'drug'].includes(type)) {
    return false;
  }

  // 3. ID Prefixes
  if (id.startsWith('test-') || id.startsWith('pkg-') || id.startsWith('lab-') || id.startsWith('dx-') || id.startsWith('wel-')) {
    return true;
  }
  if (id.startsWith('med-') || id.startsWith('drg-')) {
    return false;
  }

  // 4. Diagnostic Categories
  const diagnosticCategories = [
    'diagnostic', 'diagnostic test', 'lab test', 'health package', 'wellness', 'package', 'screening',
    'pathology', 'biochemistry', 'hematology', 'microbiology', 'radiology', 'imaging',
    'liver', 'kidney', 'lipid', 'thyroid', 'diabetes', 'fever', 'bone', 'cardiac', 'urine', 'vitamin', 'blood'
  ];
  if (diagnosticCategories.some(c => cat === c || cat.includes(c))) {
    return true;
  }

  // 5. Test/Package specific attributes
  if (
    Array.isArray(item.tests) ||
    Array.isArray(item.parameters) ||
    Boolean(item.turnaroundTime) ||
    Boolean(item.testCode) ||
    Boolean(item.specimen) ||
    Boolean(item.fastingRequired) ||
    Boolean(item.sampleType)
  ) {
    return true;
  }

  // 6. Keywords in Name
  const testKeywords = [
    'test', 'profile', 'screening', 'package', 'panel',
    'lft', 'kft', 'cbc', 'lipid', 'thyroid', 'hba1c', 'hemoglobin', 'urine routine',
    'blood sugar', 'biopsy', 'culture', 'ultrasound', 'x-ray', 'ct scan', 'mri scan', 'ecg'
  ];
  if (testKeywords.some(kw => name.includes(kw))) {
    return true;
  }

  return false;
}

export function isWellnessPackage(item) {
  if (!item) return false;

  const explicitCategory = getExplicitBookingCategory(item);
  if (explicitCategory) return explicitCategory === 'wellness';

  const type = String(item.type || item.itemType || item.serviceType || item.displayType || '').toLowerCase().trim();
  const cat = String(item.category || item.categoryName || '').toLowerCase().trim();
  const name = String(item.name || item.title || item.testName || item.serviceName || item.test_name || item.package_name || '').toLowerCase().trim();
  const id = String(item.id || item.itemId || item.testCode || item.bookingId || item.booking_number || '').toLowerCase().trim();

  // 1. Explicitly avoid matching pure surgery packages
  if (cat.includes('surgery') || type.includes('surgery') || name.includes('surgery') || id.startsWith('surg-')) {
    return false;
  }

  // 2. Explicitly avoid matching doctor consultations
  if (type === 'doctor' || cat.includes('doctor') || cat.includes('consultation')) {
    return false;
  }

  // 3. Explicitly avoid matching pure physiotherapy
  if (type.includes('physio') || cat.includes('physio') || name.includes('physio')) {
    return false;
  }

  // 4. Explicitly avoid matching pure medicines
  if (['medicine', 'pharma', 'pharmacy', 'drug'].includes(type) || id.startsWith('med-') || id.startsWith('drg-')) {
    return false;
  }

  // 5. Positive matches for wellness packages
  return (
    type === 'package' || type === 'wellness' || type.includes('wellness') ||
    cat.includes('wellness') || cat.includes('health package') || cat.includes('preventive package') ||
    name.includes('wellness') || name.includes('health package') || name.includes('screening package') ||
    name.includes('checkup package') || name.includes('citizen package') || name.includes('full body') ||
    name.includes('heart screen') || name.includes('urological health') ||
    id.startsWith('pkg-') || id.startsWith('wel-') || id.includes('-wel-') || id.includes('wel')
  );
}

export function isMedicineItem(item) {
  return !isLabTestOrPackage(item);
}
