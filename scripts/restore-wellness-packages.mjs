import { WELLNESS_PACKAGES_DATA } from '../src/mock-data/wellnessPackagesData.js';
import { executeSqliteQuery, sqliteDatabasePath } from '../server/config/database.js';

// Restore the existing project wellness catalog into SQLite. Insert missing
// rows only; this never overwrites or deletes administrator-managed records.
const existingResult = executeSqliteQuery(
  { table: 'wellness_packages', operation: 'select', limit: null },
  null,
  { trusted: true },
);
if (existingResult.error) throw new Error(existingResult.error.message);

const existingRows = existingResult.data || [];
const normalize = (value) => String(value || '').trim().toLowerCase();
const packageRows = WELLNESS_PACKAGES_DATA.map((pkg) => ({
  ...pkg,
  id: pkg.id,
  package_code: pkg.id,
  package_type: 'wellness',
  name: pkg.name,
  package_name: pkg.name,
  title: pkg.name,
  category: pkg.category,
  category_name: pkg.categoryName,
  description: pkg.subtitle || '',
  included_services: Array.isArray(pkg.tests) ? pkg.tests : [],
  tests: Array.isArray(pkg.tests) ? pkg.tests : [],
  total_tests_count: Number(pkg.testsCount || pkg.tests?.length || 0),
  price: Number(pkg.price || 0),
  mrp: Number(pkg.mrp || pkg.price || 0),
  discount_percentage: Number(pkg.discountPercent || 0),
  image_url: pkg.image || '',
  image: pkg.image || '',
  turnaround_time: pkg.reportsIn || '',
  fasting: pkg.fasting || '',
  is_active: true,
  is_available: true,
}));

const isAlreadyStored = (candidate) => existingRows.some((row) => {
  const identifiers = [row.id, row.package_code, row.name, row.title, row.package_name].map(normalize);
  return [candidate.id, candidate.package_code, candidate.name, candidate.title]
    .map(normalize)
    .some((value) => value && identifiers.includes(value));
});

const toInsert = packageRows.filter((row) => !isAlreadyStored(row));
if (toInsert.length) {
  const insertResult = executeSqliteQuery(
    { table: 'wellness_packages', operation: 'insert', rows: toInsert },
    null,
    { trusted: true },
  );
  if (insertResult.error) throw new Error(insertResult.error.message);
}

console.log(`SQLite database: ${sqliteDatabasePath}`);
console.log(`Existing wellness catalog records: ${packageRows.length}`);
console.log(`Inserted without overwriting: ${toInsert.length}`);
console.log(`Already present and preserved: ${packageRows.length - toInsert.length}`);
