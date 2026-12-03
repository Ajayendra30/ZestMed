import { DETAILED_SURGERY_PACKAGES } from '../src/mock-data/surgeryPackagesData.js';
import { executeSqliteQuery, sqliteDatabasePath } from '../server/config/database.js';

// These six records were the surgery packages displayed by the prior public
// Surgery Packages page. Insert only; this restore never edits existing rows.
const previouslyDisplayedIds = new Set([
  'surg-gallbladder',
  'surg-appendix',
  'surg-hernia',
  'surg-knee',
  'surg-hip',
  'surg-cataract',
]);

const existingResult = executeSqliteQuery(
  { table: 'health_packages', operation: 'select', limit: null },
  null,
  { trusted: true },
);
if (existingResult.error) throw new Error(existingResult.error.message);

const existingRows = existingResult.data || [];
const normalize = (value) => String(value || '').trim().toLowerCase();
const packageRows = DETAILED_SURGERY_PACKAGES
  .filter((pkg) => previouslyDisplayedIds.has(pkg.id))
  .map((pkg) => {
    const price = Number(pkg.startingPrice);
    const includedServices = Array.isArray(pkg.inclusions) ? pkg.inclusions : [];
    return {
      ...pkg,
      id: pkg.id,
      package_code: pkg.id,
      package_type: 'surgery',
      name: pkg.shortTitle || pkg.title,
      title: pkg.title,
      short_title: pkg.shortTitle || pkg.title,
      slug: pkg.slug,
      description: pkg.description || pkg.overview || '',
      overview: pkg.overview || pkg.description || '',
      included_services: includedServices,
      price,
      starting_price: price,
      mrp: Number(pkg.mrp || price),
      discount_percentage: Number(pkg.discountPercent || 0),
      image_url: pkg.image || '',
      image: pkg.image || '',
      duration: pkg.stay || '',
      hospital: pkg.hospitalLocation || '',
      is_active: true,
      is_available: true,
    };
  });

const isAlreadyStored = (candidate) => existingRows.some((row) => {
  const identifiers = [row.id, row.package_code, row.slug, row.name, row.title, row.package_name].map(normalize);
  return [candidate.id, candidate.package_code, candidate.slug, candidate.name, candidate.title]
    .map(normalize)
    .some((value) => value && identifiers.includes(value));
});

const toInsert = packageRows.filter((row) => !isAlreadyStored(row));
if (toInsert.length) {
  const insertResult = executeSqliteQuery(
    { table: 'health_packages', operation: 'insert', rows: toInsert },
    null,
    { trusted: true },
  );
  if (insertResult.error) throw new Error(insertResult.error.message);
}

console.log(`SQLite database: ${sqliteDatabasePath}`);
console.log(`Previously displayed surgery records: ${packageRows.length}`);
console.log(`Inserted without overwriting: ${toInsert.length}`);
console.log(`Already present and preserved: ${packageRows.length - toInsert.length}`);
