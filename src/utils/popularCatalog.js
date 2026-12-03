/**
 * Helpers for selecting live Popular Medicines & Popular Diagnostic Tests
 * from the synchronized Medicine Store and Lab Test catalogs.
 */

function deduplicateByName(items = []) {
  const seen = new Set();
  return (items || []).filter((item) => {
    const key = String(item?.name || '').toLowerCase().trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function selectPopularMedicines(medicinesList = [], limit = 3) {
  const unique = deduplicateByName(medicinesList);
  const inStock = unique.filter((item) => item.inStock !== false);
  const pool = inStock.length >= limit ? inStock : unique;
  return [...pool]
    .sort((a, b) => (a.popularityRank || 999) - (b.popularityRank || 999))
    .slice(0, limit);
}

export function selectPopularLabTests(testsList = [], limit = 3) {
  const unique = deduplicateByName(testsList);
  return [...unique]
    .sort((a, b) => (a.popularRank || 50) - (b.popularRank || 50))
    .slice(0, limit);
}

export function formatCatalogAmount(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Number.isInteger(num) ? num : Number(num.toFixed(2));
}

export function formatDiscountLabel(item = {}) {
  if (typeof item.discount === 'string' && item.discount.includes('%')) {
    return item.discount;
  }
  const explicit = item.discountPercent ?? item.discount ?? item.discount_percentage;
  if (explicit !== undefined && explicit !== '' && Number.isFinite(Number(explicit))) {
    return `${Math.min(100, Math.max(0, Math.round(Number(explicit))))}% OFF`;
  }
  const price = Number(item.price || 0);
  const mrp = Number(item.mrp || 0);
  if (mrp > price && mrp > 0) {
    return `${Math.round(((mrp - price) / mrp) * 100)}% OFF`;
  }
  return '0% OFF';
}
