/**
 * Utilities for exporting and validating Medicine Inventory CSV files.
 */

const csvCell = (field) => `"${String(field ?? '').replace(/"/g, '""')}"`;

export const MEDICINE_EXPORT_HEADERS = [
  'Medicine ID',
  'Brand Name',
  'Generic Composition',
  'Category',
  'Current Stock',
  'Threshold',
  'Price',
  'MRP',
  'Batch',
  'Expiry',
  'Pack Size',
  'Prescription Required',
];

export const buildMedicineExportRows = (medicines = []) =>
  (medicines || []).map((m) => [
    m.id || '',
    m.name || '',
    m.genericName || m.composition || '',
    m.categoryName || m.category || 'General Medicines',
    Number.isFinite(Number(m.stock)) ? Number(m.stock) : 0,
    Number.isFinite(Number(m.threshold)) ? Number(m.threshold) : 50,
    Number.isFinite(Number(m.price)) ? Number(m.price) : 0,
    Number.isFinite(Number(m.mrp)) ? Number(m.mrp) : (Number(m.price) || 0),
    m.batchNo || m.batch || 'B-902',
    m.expiry || 'Dec 2027',
    m.packSize || m.pack || 'Standard Pack',
    m.prescriptionRequired ? 'Yes' : 'No',
  ]);

export const formatCsvString = (headers = [], rows = []) =>
  [
    headers.map(csvCell).join(','),
    ...rows.map((row) => row.map(csvCell).join(',')),
  ].join('\r\n');

/**
 * RFC-4180 compliant CSV line tokenizer supporting quoted fields,
 * embedded commas, and escaped double quotes ("").
 */
export const parseCsvText = (rawText) => {
  const clean = String(rawText || '').replace(/^\uFEFF/, '');
  const records = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((v) => v !== '')) records.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((v) => v !== '')) records.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((v) => v !== '')) records.push(row);
  }
  return records;
};

const normalizeHeaderKey = (header) =>
  String(header || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

const HEADER_ALIASES = {
  id: ['medicineid', 'id', 'medid', 'sku'],
  name: ['brandname', 'name', 'medicinename', 'itemname', 'productname', 'title'],
  genericName: ['genericcomposition', 'genericname', 'composition', 'salt', 'generic'],
  brand: ['brand', 'manufacturer', 'company'],
  category: ['category', 'categoryname'],
  stock: ['currentstock', 'stock', 'stockquantity', 'qty', 'quantity'],
  threshold: ['threshold', 'reorderlevel', 'minstock'],
  price: ['price', 'sellingprice', 'discountedprice', 'rate'],
  mrp: ['mrp', 'maxretailprice'],
  batchNo: ['batch', 'batchno', 'batchnumber'],
  expiry: ['expiry', 'expirydate', 'exp'],
  packSize: ['packsize', 'pack', 'packing'],
  rackLocation: ['racklocation', 'rack', 'location', 'bin'],
  prescriptionRequired: ['prescriptionrequired', 'prescription', 'rx', 'rxrequired'],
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

const parseBooleanFlag = (val) => /^(yes|true|1|rx|required)$/i.test(String(val || '').trim());

export const parseMedicineInventoryImport = (rawText, fileName = 'inventory.csv') => {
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
      return { items: [], errors: ['JSON file must contain a non-empty array of medicines.'] };
    }
    const items = [];
    const errors = [];
    list.forEach((raw, idx) => {
      const name = String(raw?.name || raw?.brandName || '').trim();
      if (!name) {
        errors.push(`Row ${idx + 1}: Missing medicine name.`);
        return;
      }
      const price = Number(raw?.price ?? 0);
      const stock = Number(raw?.stock ?? raw?.stockQuantity ?? 100);
      if (!Number.isFinite(price) || price < 0) {
        errors.push(`Row ${idx + 1} (${name}): Price must be a valid non-negative number.`);
        return;
      }
      if (!Number.isFinite(stock) || stock < 0) {
        errors.push(`Row ${idx + 1} (${name}): Stock must be a valid non-negative integer.`);
        return;
      }
      items.push({
        ...(raw?.id ? { id: String(raw.id).trim() } : {}),
        name,
        genericName: String(raw?.genericName || raw?.composition || name).trim(),
        composition: String(raw?.composition || raw?.genericName || name).trim(),
        brand: String(raw?.brand || raw?.manufacturer || 'ZESTMED Partner Lab').trim(),
        manufacturer: String(raw?.manufacturer || raw?.brand || 'ZESTMED Partner Lab').trim(),
        category: String(raw?.category || raw?.categoryName || 'General Medicines').trim(),
        categoryName: String(raw?.categoryName || raw?.category || 'General Medicines').trim(),
        price,
        mrp: Number.isFinite(Number(raw?.mrp)) && Number(raw?.mrp) >= price ? Number(raw.mrp) : Math.round(price * 1.2),
        stock: Math.round(stock),
        threshold: Number.isFinite(Number(raw?.threshold)) ? Math.round(Number(raw.threshold)) : 50,
        batchNo: String(raw?.batchNo || raw?.batch || 'B-902').trim(),
        expiry: String(raw?.expiry || 'Dec 2027').trim(),
        packSize: String(raw?.packSize || raw?.pack || 'Standard Pack').trim(),
        rackLocation: String(raw?.rackLocation || raw?.rack || 'WH-GUW-R01').trim(),
        prescriptionRequired: parseBooleanFlag(raw?.prescriptionRequired ?? raw?.prescription),
        inStock: Math.round(stock) > 0,
      });
    });
    return { items, errors };
  }

  const rows = parseCsvText(rawText);
  if (rows.length < 2) {
    return { items: [], errors: ['CSV file must contain a header row and at least one medicine record.'] };
  }

  const colMap = buildColumnMap(rows[0]);
  if (colMap.name === undefined) {
    return {
      items: [],
      errors: ['CSV header must include a "Name" or "Brand Name" column (download the template for reference).'],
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
      errors.push(`Row ${rowNum}: Medicine name is missing.`);
      continue;
    }

    const rawPrice = valAt(cols, 'price').replace(/[₹,\s]/g, '');
    const price = rawPrice === '' ? 0 : Number(rawPrice);
    if (!Number.isFinite(price) || price < 0) {
      errors.push(`Row ${rowNum} (${name}): Invalid price "${valAt(cols, 'price')}".`);
      continue;
    }

    const rawMrp = valAt(cols, 'mrp').replace(/[₹,\s]/g, '');
    const mrpParsed = rawMrp === '' ? Math.round(price * 1.2) : Number(rawMrp);
    const mrp = Number.isFinite(mrpParsed) && mrpParsed >= 0 ? mrpParsed : Math.round(price * 1.2);

    const rawStock = valAt(cols, 'stock').replace(/[^0-9.-]/g, '');
    const stock = rawStock === '' ? 100 : Number(rawStock);
    if (!Number.isFinite(stock) || stock < 0) {
      errors.push(`Row ${rowNum} (${name}): Invalid stock quantity "${valAt(cols, 'stock')}".`);
      continue;
    }

    const rawThreshold = valAt(cols, 'threshold').replace(/[^0-9.-]/g, '');
    const threshold = rawThreshold !== '' && Number.isFinite(Number(rawThreshold)) && Number(rawThreshold) >= 0
      ? Math.round(Number(rawThreshold))
      : 50;

    const idVal = valAt(cols, 'id');
    const brandVal = valAt(cols, 'brand') || 'ZESTMED Partner Lab';
    const genericVal = valAt(cols, 'genericName') || brandVal;
    const categoryVal = valAt(cols, 'category') || 'General Medicines';

    items.push({
      ...(idVal ? { id: idVal } : {}),
      name,
      brand: brandVal,
      manufacturer: brandVal,
      genericName: genericVal,
      composition: genericVal,
      category: categoryVal,
      categoryName: categoryVal,
      price,
      mrp,
      stock: Math.round(stock),
      threshold,
      batchNo: valAt(cols, 'batchNo') || 'B-902',
      expiry: valAt(cols, 'expiry') || 'Dec 2027',
      packSize: valAt(cols, 'packSize') || 'Standard Pack',
      rackLocation: valAt(cols, 'rackLocation') || 'WH-GUW-R01',
      prescriptionRequired: parseBooleanFlag(valAt(cols, 'prescriptionRequired')),
      inStock: Math.round(stock) > 0,
    });
  }

  return { items, errors };
};
