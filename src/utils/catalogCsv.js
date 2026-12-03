import { formatCsvString, parseCsvText } from './medicineCsv.js';

const PIPE_SPLIT_REGEX = /\s*(?:\||\r?\n)\s*/;

const splitListField = (value) => {
  if (Array.isArray(value)) return value.map((v) => String(v || '').trim()).filter(Boolean);
  const raw = String(value || '').trim();
  if (!raw) return [];
  if (raw.includes('|') || raw.includes('\n')) {
    return raw.split(PIPE_SPLIT_REGEX).map((v) => v.trim()).filter(Boolean);
  }
  return raw.split(',').map((v) => v.trim()).filter(Boolean);
};

const joinListField = (value) => {
  if (Array.isArray(value)) return value.map((v) => String(v || '').trim()).filter(Boolean).join(' | ');
  return String(value || '').trim();
};

const formatBool = (val, defaultTrue = true) => {
  if (val === undefined || val === null || val === '') return defaultTrue ? 'Yes' : 'No';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (val === 0 || String(val).toLowerCase() === 'false' || String(val).toLowerCase() === 'no' || String(val) === '0') return 'No';
  return 'Yes';
};

const parseAvailabilityBool = (val, defaultVal = true) => {
  const s = String(val ?? '').trim().toLowerCase();
  if (!s) return defaultVal;
  if (['no', 'false', '0', 'unavailable', 'inactive', 'disabled'].includes(s)) return false;
  if (['yes', 'true', '1', 'available', 'active', 'enabled'].includes(s)) return true;
  return defaultVal;
};

const cleanNumber = (raw, label, { required = false, defaultValue = null } = {}) => {
  const cleaned = String(raw ?? '').replace(/[₹,\s]/g, '').trim();
  if (cleaned === '') {
    if (required) return { error: `${label} is required.` };
    return { value: defaultValue };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return { error: `${label} must be a non-negative number (received "${raw}").` };
  }
  return { value: num };
};

export const CATALOG_CSV_CONFIGS = {
  doctors: {
    noun: 'Doctor',
    fileName: 'ZESTMED_Doctors_Catalog.csv',
    templateName: 'zestmed_doctors_template.csv',
    headers: [
      'ID',
      'Doctor Name',
      'Specialization',
      'Qualifications',
      'Experience',
      'Consultation Fee (INR)',
      'Clinic / Hospital',
      'Available Days',
      'Schedule Hours',
      'Bookable Time Slots',
      'Contact Phone',
      'Contact Email',
      'Appointment Modes',
      'Profile Details',
      'Available',
      'Image URL',
    ],
    sampleRow: [
      '',
      'Dr. Ananya Kalita',
      'General Medicine',
      'MBBS, MD (Internal Medicine)',
      '10 Years',
      600,
      'ZESTMED Polyclinic Dispur',
      'Mon - Sat',
      '09:00 AM - 05:00 PM',
      '09:30 AM | 11:00 AM | 04:00 PM',
      '+91 9876543210',
      'ananya.kalita@zestmed.in',
      'Clinic Visit | Video Consult',
      'Senior consultant for internal medicine and chronic care.',
      'Yes',
      '',
    ],
    aliases: {
      id: ['id', 'doctorid', 'code'],
      name: ['doctorname', 'name', 'fullname'],
      specialty: ['specialization', 'specialty', 'department', 'category'],
      qualification: ['qualifications', 'qualification', 'degree'],
      experience: ['experience', 'experienceyears', 'exp'],
      fee: ['consultationfeeinr', 'consultationfee', 'fee', 'price'],
      hospital: ['clinichospital', 'hospital', 'clinic', 'location'],
      opd_days: ['availabledays', 'opddays', 'days'],
      opd_time: ['schedulehours', 'opdtime', 'timings', 'schedule'],
      available_slots: ['bookabletimeslots', 'availableslots', 'slots'],
      phone: ['contactphone', 'phone', 'mobile'],
      email: ['contactemail', 'email'],
      consultation_modes: ['appointmentmodes', 'consultationmodes', 'modes'],
      bio: ['profiledetails', 'bio', 'description'],
      is_available: ['available', 'isavailable', 'availability', 'status'],
      image_url: ['imageurl', 'image', 'photo', 'avatar'],
    },
    exportRow: (r) => [
      r.id || r.doctor_id || '',
      r.name || r.full_name || r.doctor_name || '',
      r.specialty || r.specialization || '',
      r.qualification || r.degree || '',
      r.experience || r.experience_years || '',
      r.fee ?? r.consultation_fee ?? 0,
      r.hospital || '',
      r.opd_days || r.opdDays || '',
      r.opd_time || r.opdTime || '',
      joinListField(r.available_slots || r.availableSlots),
      r.phone || '',
      r.email || '',
      joinListField(r.consultation_modes),
      r.bio || r.description || '',
      formatBool(r.is_available, true),
      r.image_url || r.image || r.avatar || '',
    ],
  },
  surgery: {
    noun: 'Surgery Package',
    fileName: 'ZESTMED_Surgery_Packages_Catalog.csv',
    templateName: 'zestmed_surgery_packages_template.csv',
    headers: [
      'ID',
      'Package Name',
      'Category',
      'Description',
      'Included Services',
      'Price (INR)',
      'MRP (INR)',
      'Discount (%)',
      'Partner Hospital',
      'Duration',
      'Availability Details',
      'Slug',
      'Available',
      'Image URL',
    ],
    sampleRow: [
      '',
      'Laparoscopic Cholecystectomy Package',
      'General Surgery',
      'Minimally invasive gallbladder stone removal surgery with daycare bed and pre-op evaluation.',
      'Surgeon & Anesthetist Fee | OT Charges | Pre-Op Blood Panel | Post-Op Discharge Follow-up',
      45000,
      56000,
      20,
      'ZESTMED Partner Surgical Center Dispur',
      '1 Day Stay',
      'Mon - Sat Surgical Slots',
      'laparoscopic-cholecystectomy',
      'Yes',
      '',
    ],
    aliases: {
      id: ['id', 'packagecode', 'code'],
      name: ['packagename', 'name', 'title', 'surgeryname'],
      category: ['category', 'categoryspecialty', 'specialty'],
      description: ['description', 'details'],
      included_services: ['includedservices', 'includes', 'services', 'includedcare'],
      price: ['priceinr', 'price', 'sellingprice', 'rate'],
      mrp: ['mrpinr', 'mrp', 'originalprice'],
      discount_percentage: ['discount', 'discountpercentage'],
      hospital: ['partnerhospital', 'hospital', 'clinic'],
      duration: ['duration', 'typicalstayduration', 'stay'],
      availability: ['availabilitydetails', 'availability', 'schedule'],
      slug: ['slug', 'pageslug'],
      is_available: ['available', 'isavailable', 'status'],
      image_url: ['imageurl', 'image'],
    },
    exportRow: (r) => [
      r.id || r.package_code || '',
      r.name || r.package_name || r.title || '',
      r.category || '',
      r.description || '',
      joinListField(r.included_services || r.includes),
      r.price ?? 0,
      r.mrp ?? '',
      r.discount_percentage ?? r.discount ?? 0,
      r.hospital || '',
      r.duration || '',
      r.availability || '',
      r.slug || '',
      formatBool(r.is_available, true),
      r.image_url || r.image || '',
    ],
  },
  wellness: {
    noun: 'Wellness Package',
    fileName: 'ZESTMED_Wellness_Packages_Catalog.csv',
    templateName: 'zestmed_wellness_packages_template.csv',
    headers: [
      'ID',
      'Package Name',
      'Category',
      'Description',
      'Included Services',
      'Price (INR)',
      'MRP (INR)',
      'Discount (%)',
      'Included Service Count',
      'Service / Report Duration',
      'Availability Details',
      'Available',
      'Image URL',
    ],
    sampleRow: [
      '',
      'Assam Full Body Executive Preventive Panel',
      'Preventive Care',
      'Comprehensive preventive health screening covering blood, cardiac, liver, kidney, and thyroid profiles.',
      'Complete Blood Count | Lipid Profile | Liver Function Test | Kidney Function Test | Thyroid T3 T4 TSH',
      1799,
      2499,
      28,
      68,
      'Same Day (12-24 Hours)',
      'Home Collection & Walk-in Daily',
      'Yes',
      '',
    ],
    aliases: {
      id: ['id', 'packagecode', 'code'],
      name: ['packagename', 'name', 'title'],
      category: ['category'],
      description: ['description', 'details'],
      included_services: ['includedservices', 'includedservicestests', 'includes', 'tests'],
      price: ['priceinr', 'price', 'sellingprice', 'rate'],
      mrp: ['mrpinr', 'mrp', 'originalprice'],
      discount_percentage: ['discount', 'discountpercentage'],
      total_tests_count: ['includedservicecount', 'totaltestscount', 'testcount', 'count'],
      turnaround_time: ['servicereportduration', 'turnaroundtime', 'turnaround', 'duration'],
      availability: ['availabilitydetails', 'availability', 'schedule'],
      is_available: ['available', 'isavailable', 'status'],
      image_url: ['imageurl', 'image'],
    },
    exportRow: (r) => [
      r.id || r.package_code || '',
      r.name || r.package_name || r.title || '',
      r.category || '',
      r.description || '',
      joinListField(r.included_services || r.includes || r.tests),
      r.price ?? 0,
      r.mrp ?? '',
      r.discount_percentage ?? r.discount ?? 0,
      r.total_tests_count ?? '',
      r.turnaround_time || r.duration || '',
      r.availability || '',
      formatBool(r.is_available, true),
      r.image_url || r.image || '',
    ],
  },
  physiotherapy: {
    noun: 'Physiotherapy Service',
    fileName: 'ZESTMED_Physiotherapy_Catalog.csv',
    templateName: 'zestmed_physiotherapy_template.csv',
    headers: [
      'ID',
      'Service Name',
      'Treatment Category',
      'Description',
      'Treatment Details',
      'Session Duration',
      'Price per Session (INR)',
      'MRP (INR)',
      'Discount (%)',
      'Therapist Name',
      'Therapist Qualifications',
      'Therapist Experience',
      'Availability',
      'Clinic / Service Location',
      'Available',
      'Image URL',
    ],
    sampleRow: [
      '',
      'Post-Operative Knee Rehab Physiotherapy',
      'Orthopedic Rehab',
      'Guided home and clinic joint mobilization and strength recovery sessions after knee surgery.',
      'Range-of-motion exercises, TENS pain relief, quadriceps strengthening protocol.',
      '45 Mins',
      750,
      950,
      21,
      'Dr. Barnali Gogoi (PT)',
      'BPT, MPT (Orthopedics)',
      '7 Years',
      'Mon - Sat (08:00 AM - 07:00 PM)',
      'Guwahati Home Visit & Dispur Clinic',
      'Yes',
      '',
    ],
    aliases: {
      id: ['id', 'servicecode', 'code'],
      name: ['servicename', 'name', 'title'],
      category: ['treatmentcategory', 'category'],
      description: ['description'],
      treatment_details: ['treatmentdetails', 'details'],
      session_duration: ['sessionduration', 'duration'],
      price: ['pricepersessioninr', 'pricepersession', 'price', 'fee'],
      mrp: ['mrpinr', 'mrp', 'originalprice'],
      discount_percentage: ['discount', 'discountpercentage'],
      therapist_name: ['therapistname', 'therapist'],
      therapist_qualification: ['therapistqualifications', 'therapistqualification', 'qualification'],
      therapist_experience: ['therapistexperience', 'experience'],
      availability: ['availability', 'availabilityschedule', 'schedule'],
      hospital: ['clinicservicelocation', 'hospital', 'location'],
      is_available: ['available', 'isavailable', 'status'],
      image_url: ['imageurl', 'image'],
    },
    exportRow: (r) => [
      r.id || r.service_code || '',
      r.name || r.service_name || r.title || '',
      r.category || '',
      r.description || '',
      r.treatment_details || r.details || '',
      r.session_duration || r.duration || '',
      r.price ?? r.fee ?? 0,
      r.mrp ?? '',
      r.discount_percentage ?? r.discount ?? 0,
      r.therapist_name || '',
      r.therapist_qualification || '',
      r.therapist_experience || '',
      r.availability || '',
      r.hospital || '',
      formatBool(r.is_available, true),
      r.image_url || r.image || '',
    ],
  },
};

const normalizeHeaderKey = (header) =>
  String(header || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

const buildColumnMap = (headers, aliases) => {
  const indexMap = {};
  const normalizedHeaders = headers.map(normalizeHeaderKey);
  Object.entries(aliases).forEach(([field, fieldAliases]) => {
    const foundIdx = normalizedHeaders.findIndex((h) => fieldAliases.includes(h));
    if (foundIdx >= 0) indexMap[field] = foundIdx;
  });
  return indexMap;
};

export const buildCatalogExportCsv = (kind, records = []) => {
  const cfg = CATALOG_CSV_CONFIGS[kind];
  if (!cfg) throw new Error(`Unsupported catalog type: ${kind}`);
  return formatCsvString(cfg.headers, (records || []).map(cfg.exportRow));
};

export const buildCatalogTemplateCsv = (kind) => {
  const cfg = CATALOG_CSV_CONFIGS[kind];
  if (!cfg) throw new Error(`Unsupported catalog type: ${kind}`);
  return formatCsvString(cfg.headers, [cfg.sampleRow]);
};

const EXTRA_SAMPLE_BATCH_ROWS = {
  doctors: [
    [
      '',
      'Dr. Siddhartha Baruah',
      'Cardiology',
      'MBBS, MD, DM (Cardiology)',
      '14 Years',
      900,
      'ZESTMED Heart Center Dispur',
      'Mon - Fri',
      '10:00 AM - 04:00 PM',
      '10:30 AM | 12:00 PM | 03:00 PM',
      '+91 9864011122',
      'siddhartha.baruah@zestmed.in',
      'Clinic Visit | Video Consult',
      'Interventional cardiologist specializing in preventive heart care.',
      'Yes',
      '',
    ],
    [
      '',
      'Dr. Meenakshi Devi',
      'Pediatrics',
      'MBBS, MD (Pediatrics)',
      '9 Years',
      550,
      'ZESTMED Polyclinic Dispur',
      'Mon - Sat',
      '09:30 AM - 02:00 PM',
      '10:00 AM | 11:30 AM | 01:00 PM',
      '+91 9864022233',
      'meenakshi.devi@zestmed.in',
      'Clinic Visit | Video Consult',
      'Child health, immunization, and newborn wellness specialist.',
      'Yes',
      '',
    ],
  ],
  surgery: [
    [
      '',
      'Laparoscopic Appendectomy Package',
      'General Surgery',
      'Minimally invasive appendix removal with operation theater charges and recovery ward stay.',
      'Surgeon & Anesthesia Team | Laparoscopy OT | Post-Op Medication | Follow-Up Consult',
      38000,
      46000,
      17,
      'ZESTMED Partner Surgical Center Dispur',
      '1 Day Stay',
      'Mon - Sat Surgical Slots',
      'laparoscopic-appendectomy',
      'Yes',
      '',
    ],
    [
      '',
      'Phaco Cataract Eye Surgery (Foldable IOL)',
      'Ophthalmology',
      'Stitchless phacoemulsification cataract extraction with imported foldable lens.',
      'Ophthalmic Surgeon Fee | Foldable IOL Lens | Daycare Recovery | Post-Op Drops',
      24500,
      30000,
      18,
      'Guwahati Eye & Microsurgery Wing',
      'Same Day Discharge',
      'Mon - Sat Morning Slots',
      'phaco-cataract-surgery',
      'Yes',
      '',
    ],
  ],
  wellness: [
    [
      '',
      'Senior Citizen Complete Wellness Shield',
      'Senior Care',
      'Preventive geriatric health package tracking cardiac, bone, kidney, and metabolic markers.',
      'CBC | Lipid Profile | HbA1c | KFT | LFT | Vitamin D & B12 | ECG Home Screening',
      2499,
      3499,
      29,
      78,
      'Same Day (12-24 Hours)',
      'Home Collection & Walk-in Daily',
      'Yes',
      '',
    ],
    [
      '',
      'Women Vital Hormones & Iron Wellness Panel',
      'Women Wellness',
      'Tailored preventive package assessing anemia, thyroid balance, calcium, and vitamin levels.',
      'CBC | Iron Profile | Ferritin | Thyroid T3 T4 TSH | Calcium | Vitamin D Total',
      1499,
      2100,
      29,
      42,
      'Same Day (12-24 Hours)',
      'Daily Morning Fasting Slots',
      'Yes',
      '',
    ],
  ],
  physiotherapy: [
    [
      '',
      'Cervical & Lumbar Spine Decompression Therapy',
      'Spine Care',
      'Non-invasive manual mobilization, traction, and posture rehabilitation for neck/back pain.',
      'Spinal Mobilization | Interferential Therapy (IFT) | Ergonomic Core Strengthening',
      '45 Mins',
      800,
      1000,
      20,
      'Dr. Raktim Kalita (PT)',
      'BPT, MPT (Musculoskeletal)',
      '9 Years',
      'Mon - Sat (09:00 AM - 06:00 PM)',
      'Dispur Clinic & Guwahati Home Visit',
      'Yes',
      '',
    ],
    [
      '',
      'Neuro & Stroke Mobility Recovery Session',
      'Neuro Rehab',
      'Structured balance training, gait re-education, and functional motor recovery physiotherapy.',
      'PNF Stretching | Balance & Gait Training | Electrical Muscle Stimulation',
      '60 Mins',
      950,
      1200,
      21,
      'Dr. Pallabi Hazarika (PT)',
      'BPT, MPT (Neurology)',
      '6 Years',
      'Mon - Sat (08:30 AM - 05:30 PM)',
      'Guwahati Home Care Service',
      'Yes',
      '',
    ],
  ],
};

export const buildCatalogSampleBatchCsv = (kind) => {
  const cfg = CATALOG_CSV_CONFIGS[kind];
  if (!cfg) throw new Error(`Unsupported catalog type: ${kind}`);
  const rows = [cfg.sampleRow, ...(EXTRA_SAMPLE_BATCH_ROWS[kind] || [])];
  return formatCsvString(cfg.headers, rows);
};

const validateImageUrl = (raw) => {
  const ref = String(raw || '').trim();
  if (!ref) return { valid: true, value: '' };
  if (/^(blob:|data:)/i.test(ref)) {
    return { valid: false, error: 'Image URL cannot be a temporary browser blob/data URI.' };
  }
  if (!ref.startsWith('/')) {
    try {
      const parsed = new URL(ref);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        return { valid: false, error: 'Image URL must use http://, https://, or a /relative path.' };
      }
    } catch {
      return { valid: false, error: `Invalid Image URL "${ref}".` };
    }
  }
  return { valid: true, value: ref };
};

const findMatchingExisting = (kind, candidate, existingRecords = []) => {
  const candId = String(candidate.id || '').trim();
  const candName = String(candidate.name || '').trim().toLowerCase();
  return existingRecords.find((existing) => {
    const exId = String(existing?.id || existing?.doctor_id || existing?.package_code || existing?.service_code || '').trim();
    if (candId && exId && candId === exId) return true;
    const exName = String(existing?.name || existing?.title || existing?.package_name || existing?.service_name || '').trim().toLowerCase();
    return Boolean(candName && exName && candName === exName);
  }) || null;
};

const normalizeCandidateRow = (kind, raw, rowLabel) => {
  const name = String(raw.name || '').trim();
  if (!name) return { error: `${rowLabel}: ${CATALOG_CSV_CONFIGS[kind].noun} name is required.` };

  const imageCheck = validateImageUrl(raw.image_url);
  if (!imageCheck.valid) return { error: `${rowLabel} (${name}): ${imageCheck.error}` };

  const isAvailable = parseAvailabilityBool(raw.is_available, true);

  if (kind === 'doctors') {
    const requiredText = [
      ['specialty', 'Specialization'],
      ['qualification', 'Qualifications'],
      ['experience', 'Experience'],
      ['hospital', 'Clinic / Hospital'],
      ['opd_days', 'Available Days'],
      ['opd_time', 'Schedule Hours'],
    ];
    for (const [key, label] of requiredText) {
      if (!String(raw[key] || '').trim()) {
        return { error: `${rowLabel} (${name}): ${label} is required.` };
      }
    }
    const feeRes = cleanNumber(raw.fee, 'Consultation Fee', { required: true });
    if (feeRes.error) return { error: `${rowLabel} (${name}): ${feeRes.error}` };

    const slots = splitListField(raw.available_slots);
    const modes = splitListField(raw.consultation_modes);

    const record = {
      ...(raw.id ? { id: String(raw.id).trim() } : {}),
      name,
      specialty: String(raw.specialty).trim(),
      specialization: String(raw.specialty).trim(),
      qualification: String(raw.qualification).trim(),
      experience: String(raw.experience).trim(),
      experience_years: Number.parseInt(raw.experience, 10) || String(raw.experience).trim(),
      fee: feeRes.value,
      consultation_fee: feeRes.value,
      hospital: String(raw.hospital).trim(),
      opd_days: String(raw.opd_days).trim(),
      opdDays: String(raw.opd_days).trim(),
      opd_time: String(raw.opd_time).trim(),
      opdTime: String(raw.opd_time).trim(),
      available_slots: slots,
      phone: String(raw.phone || '').trim(),
      email: String(raw.email || '').trim(),
      consultation_modes: modes.length > 0 ? modes : ['Clinic Visit'],
      bio: String(raw.bio || '').trim(),
      image_url: imageCheck.value,
      image: imageCheck.value,
      is_available: isAvailable,
      is_active: true,
    };
    return { record };
  }

  if (kind === 'surgery' || kind === 'wellness') {
    if (!String(raw.category || '').trim()) return { error: `${rowLabel} (${name}): Category is required.` };
    if (!String(raw.description || '').trim()) return { error: `${rowLabel} (${name}): Description is required.` };
    const included = splitListField(raw.included_services);
    if (included.length === 0) return { error: `${rowLabel} (${name}): Included Services are required.` };

    const priceRes = cleanNumber(raw.price, 'Price', { required: true });
    if (priceRes.error) return { error: `${rowLabel} (${name}): ${priceRes.error}` };
    const mrpRes = cleanNumber(raw.mrp, 'MRP');
    if (mrpRes.error) return { error: `${rowLabel} (${name}): ${mrpRes.error}` };
    const discRes = cleanNumber(raw.discount_percentage, 'Discount (%)');
    if (discRes.error) return { error: `${rowLabel} (${name}): ${discRes.error}` };

    const record = {
      ...(raw.id ? { id: String(raw.id).trim() } : {}),
      package_type: kind,
      name,
      package_name: name,
      title: name,
      category: String(raw.category).trim(),
      description: String(raw.description).trim(),
      included_services: included,
      includes: included,
      ...(kind === 'wellness' ? { tests: included } : {}),
      price: priceRes.value,
      ...(mrpRes.value !== null ? { mrp: mrpRes.value } : {}),
      discount_percentage: discRes.value ?? 0,
      discount: discRes.value ?? 0,
      availability: String(raw.availability || '').trim(),
      image_url: imageCheck.value,
      image: imageCheck.value,
      is_available: isAvailable,
      is_active: true,
    };

    if (kind === 'surgery') {
      record.hospital = String(raw.hospital || '').trim();
      record.duration = String(raw.duration || '').trim();
      if (raw.slug) record.slug = String(raw.slug).trim();
    } else {
      const countRes = cleanNumber(raw.total_tests_count, 'Included Service Count');
      if (countRes.error) return { error: `${rowLabel} (${name}): ${countRes.error}` };
      if (countRes.value !== null) record.total_tests_count = Math.round(countRes.value);
      record.turnaround_time = String(raw.turnaround_time || '').trim();
    }
    return { record };
  }

  // kind === 'physiotherapy'
  const physioRequired = [
    ['category', 'Treatment Category'],
    ['description', 'Description'],
    ['treatment_details', 'Treatment Details'],
    ['session_duration', 'Session Duration'],
    ['availability', 'Availability'],
  ];
  for (const [key, label] of physioRequired) {
    if (!String(raw[key] || '').trim()) {
      return { error: `${rowLabel} (${name}): ${label} is required.` };
    }
  }
  const priceRes = cleanNumber(raw.price, 'Price', { required: true });
  if (priceRes.error) return { error: `${rowLabel} (${name}): ${priceRes.error}` };
  const mrpRes = cleanNumber(raw.mrp, 'MRP');
  if (mrpRes.error) return { error: `${rowLabel} (${name}): ${mrpRes.error}` };
  const discRes = cleanNumber(raw.discount_percentage, 'Discount (%)');
  if (discRes.error) return { error: `${rowLabel} (${name}): ${discRes.error}` };

  const record = {
    ...(raw.id ? { id: String(raw.id).trim() } : {}),
    name,
    service_name: name,
    title: name,
    category: String(raw.category).trim(),
    description: String(raw.description).trim(),
    treatment_details: String(raw.treatment_details).trim(),
    session_duration: String(raw.session_duration).trim(),
    duration: String(raw.session_duration).trim(),
    price: priceRes.value,
    fee: priceRes.value,
    ...(mrpRes.value !== null ? { mrp: mrpRes.value } : {}),
    discount_percentage: discRes.value ?? 0,
    discount: discRes.value ?? 0,
    therapist_name: String(raw.therapist_name || '').trim(),
    therapist_qualification: String(raw.therapist_qualification || '').trim(),
    therapist_experience: String(raw.therapist_experience || '').trim(),
    availability: String(raw.availability).trim(),
    hospital: String(raw.hospital || '').trim(),
    image_url: imageCheck.value,
    image: imageCheck.value,
    is_available: isAvailable,
    is_active: true,
  };
  return { record };
};

export const parseCatalogCsvImport = (
  kind,
  rawText,
  fileName = 'catalog.csv',
  existingRecords = [],
  { allowOverwrite = false } = {}
) => {
  const cfg = CATALOG_CSV_CONFIGS[kind];
  if (!cfg) return { validEntries: [], errors: ['Unsupported catalog section.'], skippedDuplicates: [] };

  let rawObjects = [];
  const lowerName = String(fileName || '').toLowerCase();

  if (lowerName.endsWith('.json')) {
    let parsedJson;
    try {
      parsedJson = JSON.parse(String(rawText || '').replace(/^\uFEFF/, ''));
    } catch {
      return { validEntries: [], errors: ['Invalid JSON syntax in uploaded file.'], skippedDuplicates: [] };
    }
    const list = Array.isArray(parsedJson) ? parsedJson : Array.isArray(parsedJson?.data) ? parsedJson.data : null;
    if (!list || list.length === 0) {
      return { validEntries: [], errors: ['JSON file must contain a non-empty array of records.'], skippedDuplicates: [] };
    }
    rawObjects = list.map((item, idx) => ({ raw: item || {}, rowLabel: `Row ${idx + 1}` }));
  } else {
    const rows = parseCsvText(rawText);
    if (rows.length < 2) {
      return { validEntries: [], errors: ['CSV file must include a header row and at least one data row.'], skippedDuplicates: [] };
    }
    const colMap = buildColumnMap(rows[0], cfg.aliases);
    if (colMap.name === undefined) {
      return {
        validEntries: [],
        errors: [`CSV header must include a "${cfg.headers[1]}" or "Name" column. Download the CSV template to check column headers.`],
        skippedDuplicates: [],
      };
    }
    for (let i = 1; i < rows.length; i += 1) {
      const cols = rows[i];
      const raw = {};
      Object.entries(colMap).forEach(([field, idx]) => {
        raw[field] = cols[idx] ?? '';
      });
      rawObjects.push({ raw, rowLabel: `Row ${i + 1}` });
    }
  }

  const validEntries = [];
  const errors = [];
  const skippedDuplicates = [];
  const seenNamesInBatch = new Set();

  for (const { raw, rowLabel } of rawObjects) {
    const { record, error } = normalizeCandidateRow(kind, raw, rowLabel);
    if (error) {
      errors.push(error);
      continue;
    }

    const nameKey = record.name.toLowerCase();
    if (seenNamesInBatch.has(nameKey)) {
      skippedDuplicates.push({
        name: record.name,
        reason: `${rowLabel} (${record.name}): Duplicate entry within uploaded CSV file skipped.`,
      });
      continue;
    }
    seenNamesInBatch.add(nameKey);

    const existing = findMatchingExisting(kind, record, existingRecords);
    if (existing && !allowOverwrite) {
      skippedDuplicates.push({
        name: record.name,
        reason: `${rowLabel} (${record.name}): Already exists in database (skipped to avoid overwriting).`,
      });
      continue;
    }

    const existingId = existing ? (existing.id || existing.doctor_id || existing.package_code || existing.service_code) : null;
    if (existingId) {
      record.id = existingId;
    }

    validEntries.push({
      record,
      existingId,
      mode: existingId ? 'update' : 'create',
    });
  }

  return { validEntries, errors, skippedDuplicates };
};
