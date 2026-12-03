import { ALL_PHYSIO_SERVICES } from '../src/mock-data/allPhysioServicesData.js';
import { executeSqliteQuery, sqliteDatabasePath } from '../server/config/database.js';

// Restore the original project physiotherapy catalog to SQLite. Existing
// administrator-managed records are kept as-is; only missing records are added.
const existingResult = executeSqliteQuery(
  { table: 'physiotherapy_services', operation: 'select', limit: null },
  null,
  { trusted: true },
);
if (existingResult.error) throw new Error(existingResult.error.message);

const existingRows = existingResult.data || [];
const normalize = (value) => String(value || '').trim().toLowerCase();
const serviceRows = ALL_PHYSIO_SERVICES.map((service) => {
  const price = Number(service.price || 0);
  const mrp = Number(service.mrp || price);
  const included = Array.isArray(service.keyBenefits) ? service.keyBenefits : [];
  const image = service.fallback || service.image || '';
  return {
    ...service,
    id: service.id,
    service_code: service.id,
    name: service.title,
    service_name: service.title,
    description: service.shortDesc || service.tagline || '',
    treatment_details: service.fullDesc || '',
    session_duration: service.duration || '',
    price,
    mrp,
    discount_percentage: mrp > price && mrp ? Math.round((mrp - price) / mrp * 100) : 0,
    availability: Array.isArray(service.sessionTypes) ? service.sessionTypes.join(', ') : String(service.sessionTypes || ''),
    session_types: Array.isArray(service.sessionTypes) ? service.sessionTypes : [],
    recommended_sessions: service.recommendedSessions || '',
    therapist_name: service.expert?.name || '',
    therapist_qualification: service.expert?.degree || '',
    therapist_experience: service.expert?.experience || '',
    hospital: service.expert?.hospital || '',
    image_url: image,
    image,
    source_image_url: service.image || '',
    included_services: included,
    key_benefits: included,
    conditions_treated: Array.isArray(service.conditionsTreated) ? service.conditionsTreated : [],
    process: Array.isArray(service.process) ? service.process : [],
    faqs: Array.isArray(service.faqs) ? service.faqs : [],
    is_active: true,
    is_available: true,
  };
});

const toInsert = serviceRows.filter((candidate) => !existingRows.some((row) => {
  const savedIds = [row.id, row.service_code, row.service_id, row.name, row.service_name].map(normalize);
  return [candidate.id, candidate.service_code, candidate.name].map(normalize)
    .some((value) => value && savedIds.includes(value));
}));

if (toInsert.length) {
  const insertResult = executeSqliteQuery(
    { table: 'physiotherapy_services', operation: 'insert', rows: toInsert },
    null,
    { trusted: true },
  );
  if (insertResult.error) throw new Error(insertResult.error.message);
}

console.log(`SQLite database: ${sqliteDatabasePath}`);
console.log(`Original project physiotherapy services: ${serviceRows.length}`);
console.log(`Inserted without overwriting: ${toInsert.length}`);
console.log(`Already present and preserved: ${serviceRows.length - toInsert.length}`);
