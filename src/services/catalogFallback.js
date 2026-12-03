import { MOCK_DOCTORS } from '../mock-data/doctorsData.js';
import { DETAILED_SURGERY_PACKAGES } from '../mock-data/surgeryPackagesData.js';
import { WELLNESS_PACKAGES_DATA } from '../mock-data/wellnessPackagesData.js';
import { ALL_PHYSIO_SERVICES } from '../mock-data/allPhysioServicesData.js';

const DEFAULT_DOCTOR_DAYS = 'Monday, Tuesday, Wednesday, Thursday, Friday, Saturday';
const DEFAULT_DOCTOR_OPD_TIME = '10:00 AM – 2:00 PM, 5:00 PM – 8:00 PM';
const DEFAULT_DOCTOR_SLOTS = [
  '10:00 AM',
  '10:30 AM',
  '11:00 AM',
  '11:30 AM',
  '12:00 PM',
  '05:00 PM',
  '05:30 PM',
  '06:00 PM',
  '06:30 PM',
];

const FALLBACK_SURGERY_IDS = new Set([
  'surg-gallbladder',
  'surg-appendix',
  'surg-hernia',
  'surg-knee',
  'surg-hip',
  'surg-cataract',
]);

export function shouldUseCatalogFallbackResponse(response) {
  if (!response) return true;
  if ([404, 405, 502, 503, 504].includes(response.status)) return true;
  const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
  if (response.ok && contentType && !contentType.includes('application/json')) {
    return true;
  }
  return false;
}

const buildFallbackDoctors = () =>
  MOCK_DOCTORS.map((doc) => {
    const fee = Number(doc.fee || 0);
    return {
      ...doc,
      qualification: doc.degree || doc.qualification || '',
      specialization: doc.specialization || doc.specialty || '',
      department: doc.department || doc.specialty || '',
      designation: doc.designation || doc.specialty || '',
      consultation_fee: fee,
      mrp: Number(doc.mrp || Math.round(fee / 0.8)),
      discount_percentage: 20,
      discount: 20,
      opd_days: doc.opd_days || DEFAULT_DOCTOR_DAYS,
      opd_time: doc.opd_time || DEFAULT_DOCTOR_OPD_TIME,
      available_slots: Array.isArray(doc.available_slots) && doc.available_slots.length ? doc.available_slots : DEFAULT_DOCTOR_SLOTS,
      consultation_modes: Array.isArray(doc.modes) && doc.modes.length ? doc.modes : ['Clinic Visit', 'Online Consultation'],
      image_url: doc.avatar || '',
      is_active: true,
      is_available: true,
    };
  });

const buildFallbackSurgeryPackages = () =>
  DETAILED_SURGERY_PACKAGES
    .filter((pkg) => FALLBACK_SURGERY_IDS.has(pkg.id))
    .map((pkg) => {
      const price = Number(pkg.startingPrice ?? 0);
      return {
        ...pkg,
        package_type: 'surgery',
        package_code: pkg.id,
        name: pkg.shortTitle || pkg.title,
        short_title: pkg.shortTitle || pkg.title,
        package_name: pkg.title,
        price,
        starting_price: price,
        mrp: Number(pkg.mrp ?? price),
        discount_percentage: Number(pkg.discountPercent ?? 20),
        image_url: pkg.image || '',
        included_services: Array.isArray(pkg.inclusions) ? pkg.inclusions : [],
        includes: Array.isArray(pkg.inclusions) ? pkg.inclusions.join(', ') : '',
        duration: pkg.stay || '',
        hospital: pkg.hospitalLocation || '',
        description: pkg.overview || pkg.description || '',
        surgeon_name: pkg.surgeon?.name || '',
        is_active: true,
        is_available: true,
      };
    });

const buildFallbackWellnessPackages = () =>
  WELLNESS_PACKAGES_DATA.map((pkg) => ({
    ...pkg,
    package_code: pkg.id,
    package_name: pkg.name,
    category_name: pkg.categoryName || pkg.category || '',
    description: pkg.subtitle || '',
    included_services: Array.isArray(pkg.tests) ? pkg.tests : [],
    total_tests_count: Number(pkg.testsCount ?? pkg.tests?.length ?? 0),
    discount_percentage: Number(pkg.discountPercent ?? 20),
    image_url: pkg.image || '',
    turnaround_time: pkg.reportsIn || '',
    is_active: true,
    is_available: true,
  }));

const buildFallbackPhysiotherapyServices = () =>
  ALL_PHYSIO_SERVICES.map((srv) => {
    const price = Number(srv.price ?? 1200);
    return {
      ...srv,
      service_code: srv.id,
      package_type: 'physiotherapy',
      name: srv.title,
      service_name: srv.title,
      short_title: srv.title,
      description: srv.shortDesc || srv.tagline || '',
      treatment_details: srv.fullDesc || srv.shortDesc || '',
      price,
      fee: price,
      mrp: Number(srv.mrp ?? Math.round(price / 0.8)),
      discount_percentage: 20,
      session_duration: srv.duration || '60 mins',
      availability: Array.isArray(srv.sessionTypes) ? srv.sessionTypes.join(', ') : 'In-Clinic Session, At-Home Session',
      session_types: Array.isArray(srv.sessionTypes) ? srv.sessionTypes : ['In-Clinic Session', 'At-Home Session'],
      recommended_sessions: srv.recommendedSessions || '',
      key_benefits: Array.isArray(srv.keyBenefits) ? srv.keyBenefits : [],
      conditions_treated: Array.isArray(srv.conditionsTreated) ? srv.conditionsTreated : [],
      image_url: srv.image || '',
      fallback_image_url: srv.fallback || '',
      therapist_name: srv.expert?.name || '',
      therapist_qualification: srv.expert?.degree || '',
      therapist_experience: srv.expert?.experience || '',
      therapist_avatar: srv.expert?.avatar || '',
      hospital: srv.expert?.hospital || '',
      is_active: true,
      is_available: true,
    };
  });

const catalogFallbackBuilders = {
  doctors: buildFallbackDoctors,
  surgery: buildFallbackSurgeryPackages,
  wellness: buildFallbackWellnessPackages,
  physiotherapy: buildFallbackPhysiotherapyServices,
};

export function getStaticCatalogRecords(kind) {
  const build = catalogFallbackBuilders[kind];
  return build ? build() : [];
}
