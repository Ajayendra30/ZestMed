import { formatCsvString, parseCsvText } from './medicineCsv.js';

export const LAB_TEST_EXPORT_HEADERS = [
  'Test ID',
  'Test Name',
  'Sample Type',
  'Category',
  'Turnaround',
  'Fasting Required',
  'Price (INR)',
  'MRP (INR)',
  'Parameters',
];

export const buildLabTestExportRows = (tests = []) =>
  (tests || []).map((t) => [
    t.id || '',
    t.name || '',
    t.sampleType || t.specimenType || 'Blood (2-3 ml)',
    t.categoryName || t.category || 'Blood Tests',
    t.turnaroundTime || t.reportTime || '24 Hours',
    t.fastingRequired ? 'Yes' : 'No',
    Number.isFinite(Number(t.price)) ? Number(t.price) : 0,
    Number.isFinite(Number(t.mrp)) ? Number(t.mrp) : (Number(t.price) ? Math.round(Number(t.price) * 1.25) : 0),
    Array.isArray(t.parameters) ? t.parameters.join(' | ') : (t.parametersCount || t.parameters || ''),
  ]);

const normalizeHeaderKey = (header) =>
  String(header || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

const HEADER_ALIASES = {
  id: ['testid', 'id', 'testcode', 'code'],
  name: ['testname', 'name', 'packagename', 'title', 'diagnostictest'],
  sampleType: ['sampletype', 'specimentype', 'sample', 'specimen'],
  category: ['category', 'categoryname'],
  turnaroundTime: ['turnaroundtime', 'turnaround', 'reporttime', 'delivery'],
  fasting: ['fastingrequired', 'fasting'],
  price: ['priceinr', 'price', 'sellingprice', 'rate'],
  mrp: ['mrpinr', 'mrp', 'maxretailprice'],
  parameters: ['parameters', 'parameterscount', 'tests'],
};

const buildColumnMap = (headers) => {
  const indexMap = {};
  const normalizedHeaders = headers.map(normalizeHeaderKey);
  Object.entries(HEADER_ALIASES).forEach(([field, aliases]) => {
    const foundIdx = normalizedHeaders.findIndex((h) => aliases.includes(h));
    if (foundIdx >= 0) indexMap[field] = foundIdx;
  });
  return indexMap;
};

export const formatLabTestCsv = (tests = []) =>
  formatCsvString(LAB_TEST_EXPORT_HEADERS, buildLabTestExportRows(tests));

export const parseLabTestImport = (rawText, fileName = 'tests.csv') => {
  const lowerName = String(fileName || '').toLowerCase();

  if (lowerName.endsWith('.json')) {
    let parsedJson;
    try {
      parsedJson = JSON.parse(String(rawText || '').replace(/^\uFEFF/, ''));
    } catch {
      return { items: [], errors: ['Invalid JSON syntax in uploaded file.'] };
    }
    const list = Array.isArray(parsedJson) ? parsedJson : Array.isArray(parsedJson?.data) ? parsedJson.data : null;
    if (!list || list.length === 0) {
      return { items: [], errors: ['JSON file must contain a non-empty array of lab tests.'] };
    }
    const items = [];
    const errors = [];
    list.forEach((raw, idx) => {
      const name = String(raw?.name || raw?.testName || raw?.title || '').trim();
      if (!name) {
        errors.push(`Row ${idx + 1}: Missing lab test name.`);
        return;
      }
      const price = Number(raw?.price ?? 0);
      if (!Number.isFinite(price) || price < 0) {
        errors.push(`Row ${idx + 1} (${name}): Invalid price.`);
        return;
      }
      const mrpRaw = Number(raw?.mrp);
      const mrp = Number.isFinite(mrpRaw) && mrpRaw >= 0 ? mrpRaw : Math.round(price * 1.25);
      const fastingStr = String(raw?.fastingRequired ?? raw?.fasting ?? 'No').trim();
      const fastingRequired = /^(yes|true|1)/i.test(fastingStr) || /\d+\s*hr/i.test(fastingStr);
      const turnaround = String(raw?.turnaroundTime || raw?.turnaround || raw?.reportTime || 'Same Day (Within 12-24 Hours)').trim();

      items.push({
        ...(raw?.id ? { id: String(raw.id).trim() } : {}),
        name,
        title: name,
        category: String(raw?.category || raw?.categoryName || 'Blood Tests').trim(),
        categoryName: String(raw?.categoryName || raw?.category || 'Blood Tests').trim(),
        sampleType: String(raw?.sampleType || raw?.specimenType || raw?.specimen || 'Blood (Serum)').trim(),
        turnaroundTime: turnaround,
        reportTime: turnaround,
        fastingRequired,
        fasting: fastingRequired ? 'Yes (8-10 hrs)' : 'Not required',
        price,
        mrp,
        parameters: Array.isArray(raw?.parameters)
          ? raw.parameters
          : String(raw?.parameters || '').split('|').map((s) => s.trim()).filter(Boolean),
        parametersCount: Number(raw?.parametersCount || raw?.parameters) || undefined,
      });
    });
    return { items, errors };
  }

  const rows = parseCsvText(rawText);
  if (rows.length < 2) {
    return { items: [], errors: ['CSV file must contain a header row and at least one diagnostic test row.'] };
  }

  const colMap = buildColumnMap(rows[0]);
  if (colMap.name === undefined) {
    return {
      items: [],
      errors: ['CSV header must include a "TestName" or "Test Name" column (download the template for reference).'],
    };
  }

  const items = [];
  const errors = [];
  const valAt = (cols, field) => (colMap[field] !== undefined ? String(cols[colMap[field]] ?? '').trim() : '');

  for (let i = 1; i < rows.length; i += 1) {
    const cols = rows[i];
    const rowNum = i + 1;
    const name = valAt(cols, 'name');
    if (!name) {
      errors.push(`Row ${rowNum}: Diagnostic test name is missing.`);
      continue;
    }

    const rawPrice = valAt(cols, 'price').replace(/[₹,\s]/g, '');
    const price = rawPrice === '' ? 499 : Number(rawPrice);
    if (!Number.isFinite(price) || price < 0) {
      errors.push(`Row ${rowNum} (${name}): Invalid price "${valAt(cols, 'price')}".`);
      continue;
    }

    const rawMrp = valAt(cols, 'mrp').replace(/[₹,\s]/g, '');
    const mrpParsed = rawMrp === '' ? Math.round(price * 1.25) : Number(rawMrp);
    const mrp = Number.isFinite(mrpParsed) && mrpParsed >= 0 ? mrpParsed : Math.round(price * 1.25);

    const fastingVal = valAt(cols, 'fasting');
    const fastingRequired = /^(yes|true|1)/i.test(fastingVal) || /\d+\s*hr/i.test(fastingVal);
    const turnaround = valAt(cols, 'turnaroundTime') || 'Same Day (Within 12-24 Hours)';
    const paramRaw = valAt(cols, 'parameters');
    const paramNumeric = /^\d+$/.test(paramRaw) ? Number(paramRaw) : undefined;
    const paramList = paramRaw && !/^\d+$/.test(paramRaw)
      ? paramRaw.split('|').map((s) => s.trim()).filter(Boolean)
      : [];

    const idVal = valAt(cols, 'id');
    const categoryVal = valAt(cols, 'category') || 'Blood Tests';

    items.push({
      ...(idVal ? { id: idVal } : {}),
      name,
      title: name,
      category: categoryVal,
      categoryName: categoryVal,
      sampleType: valAt(cols, 'sampleType') || 'Blood (Serum)',
      turnaroundTime: turnaround,
      reportTime: turnaround,
      fastingRequired,
      fasting: fastingRequired ? (fastingVal || 'Yes (8-10 hrs)') : 'Not required',
      price,
      mrp,
      parameters: paramList,
      ...(paramNumeric !== undefined ? { parametersCount: paramNumeric } : {}),
    });
  }

  return { items, errors };
};
