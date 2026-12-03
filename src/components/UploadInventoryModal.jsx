import React, { useState } from 'react';
import {
  X, UploadCloud, AlertTriangle,
  Download, Check
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { formatCsvString, parseMedicineInventoryImport } from '../utils/medicineCsv';

export default function UploadInventoryModal({ isOpen, onClose, onImportSuccess }) {
  const { addToast } = useToast();
  const [fileName, setFileName] = useState('');
  const [fileRows, setFileRows] = useState([]);
  const [validationError, setValidationError] = useState('');
  const [rowWarnings, setRowWarnings] = useState([]);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  if (!isOpen) return null;

  // Sample CSV template data
  const sampleData = [
    { name: 'Azithromycin 500mg', brand: 'Azee (Cipla)', category: 'Antibiotics', price: 120, mrp: 150, stock: 350, threshold: 50, batchNo: 'B-904', expiry: 'Dec 2027', rackLocation: 'WH-GUW-R04', prescriptionRequired: true },
    { name: 'Telmisartan 40mg', brand: 'Telma (Glenmark)', category: 'Cardiac & BP', price: 145, mrp: 180, stock: 240, threshold: 40, batchNo: 'B-902', expiry: 'Nov 2027', rackLocation: 'WH-GUW-R02', prescriptionRequired: true },
    { name: 'Montelukast + Levocetirizine', brand: 'Montair-LC', category: 'Respiratory Care', price: 190, mrp: 230, stock: 500, threshold: 60, batchNo: 'B-907', expiry: 'Jan 2028', rackLocation: 'WH-GUW-R07', prescriptionRequired: true },
    { name: 'Calcium + Vitamin D3 Tablets', brand: 'Shelcal 500', category: 'Vitamins & Supplements', price: 110, mrp: 135, stock: 420, threshold: 50, batchNo: 'B-909', expiry: 'Oct 2027', rackLocation: 'WH-GUW-R09', prescriptionRequired: false },
    { name: 'Pantoprazole 40mg DSR', brand: 'Pan-D (Alkem)', category: 'Digestive Health', price: 165, mrp: 210, stock: 600, threshold: 75, batchNo: 'B-901', expiry: 'Feb 2028', rackLocation: 'WH-GUW-R01', prescriptionRequired: true }
  ];

  const handleDownloadSample = () => {
    const headers = ['Name', 'Brand', 'Category', 'Price', 'MRP', 'Stock', 'Threshold', 'Batch', 'Expiry', 'RackLocation', 'PrescriptionRequired'];
    const rows = sampleData.map((r) => [
      r.name,
      r.brand,
      r.category,
      r.price,
      r.mrp,
      r.stock,
      r.threshold,
      r.batchNo,
      r.expiry,
      r.rackLocation,
      r.prescriptionRequired ? 'Yes' : 'No',
    ]);
    const csvContent = formatCsvString(headers, rows);
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'zestmed_medicines_inventory_template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    addToast('Downloaded sample inventory CSV template', 'info');
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
      setValidationError('Excel binary (.xlsx/.xls) files are not supported directly. Please export as CSV (.csv) and upload again.');
      setFileRows([]);
      setFileName(file.name);
      addToast('Please upload a .csv or .json inventory file.', 'error');
      return;
    }

    if (!lowerName.endsWith('.csv') && !lowerName.endsWith('.json')) {
      setValidationError('Unsupported file format. Please upload a valid .csv or .json file.');
      setFileRows([]);
      setFileName(file.name);
      addToast('Unsupported file format.', 'error');
      return;
    }

    if (file.size === 0 || file.size > 10 * 1024 * 1024) {
      setValidationError('File must be between 1 byte and 10 MB.');
      setFileRows([]);
      setFileName(file.name);
      addToast('Invalid file size.', 'error');
      return;
    }

    setFileName(file.name);
    setValidationError('');
    setRowWarnings([]);
    setIsParsing(true);

    const reader = new FileReader();
    reader.onerror = () => {
      setIsParsing(false);
      setValidationError('Could not read the selected file. Please check file permissions and retry.');
      setFileRows([]);
      addToast('Failed to read uploaded file.', 'error');
    };
    reader.onload = (evt) => {
      try {
        const text = String(evt.target?.result || '');
        const { items, errors } = parseMedicineInventoryImport(text, file.name);
        setIsParsing(false);

        if (items.length === 0) {
          setFileRows([]);
          setValidationError(errors[0] || 'No valid medicine rows were found in the uploaded file.');
          setRowWarnings(errors.slice(0, 5));
          addToast(errors[0] || 'No valid medicine records found in file.', 'error');
          return;
        }

        setFileRows(items);
        setRowWarnings(errors);
        setValidationError('');
        addToast(`Validated ${items.length} medicine records from ${file.name}`, 'success');
      } catch (err) {
        setIsParsing(false);
        setFileRows([]);
        setValidationError(err?.message || 'Could not parse uploaded file.');
        addToast('Failed to parse inventory CSV.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleLoadDemoSample = () => {
    setFileName('guwahati_central_medicines_batch_2026.csv');
    setValidationError('');
    setRowWarnings([]);
    setFileRows(sampleData.map((s) => ({ ...s })));
    addToast('Sample batch of 5 medicines loaded for preview', 'info');
  };

  const handleConfirmImport = async () => {
    if (fileRows.length === 0) {
      addToast('Please upload a valid CSV or JSON file before importing', 'error');
      return;
    }

    setIsImporting(true);
    try {
      if (onImportSuccess) {
        await onImportSuccess(fileRows);
      }
      onClose();
    } catch (err) {
      addToast(err?.message || 'Failed to save imported inventory to database.', 'error');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm transition-opacity">
      <div 
        className="bg-white rounded-3xl shadow-2xl border border-border w-full max-w-2xl max-h-[92vh] flex flex-col overflow-y-auto animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-surface">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#008F83]/10 text-[#008F83] flex items-center justify-center shrink-0">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900">
                Bulk Upload Medicine Inventory
              </h3>
              <p className="text-xs text-slate-500">
                Import medicine stocks, batch numbers & rack locations via CSV/Excel
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          {/* Download Template Action */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-teal-50 border border-teal-200/80 rounded-2xl p-4">
            <div>
              <h4 className="text-xs font-bold text-teal-900">Need the standardized CSV format?</h4>
              <p className="text-[11px] text-teal-700 mt-0.5">
                Download our pre-formatted template with columns: Name, Brand, Category, Price, Stock & Rack Location.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadSample}
                className="px-3.5 py-2 bg-white text-teal-800 border border-teal-300 rounded-xl text-xs font-bold hover:bg-teal-100 transition flex items-center gap-1.5 shadow-xs whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Download Template</span>
              </button>
              <button
                type="button"
                onClick={handleLoadDemoSample}
                className="px-3 py-2 bg-[#008F83] text-white rounded-xl text-xs font-bold hover:bg-[#007a70] transition shadow-xs whitespace-nowrap"
              >
                Load Sample Batch
              </button>
            </div>
          </div>

          {/* Upload Drag & Drop Area */}
          <div className="border-2 border-dashed border-slate-200 hover:border-[#008F83] rounded-2xl p-6 text-center transition cursor-pointer bg-slate-50/50 hover:bg-teal-50/20 relative">
            <input
              type="file"
              accept=".csv, .json, text/csv, application/json"
              onChange={handleFileChange}
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
            />
            <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 text-[#008F83] flex items-center justify-center mx-auto mb-2 shadow-xs">
              <UploadCloud className="w-6 h-6" />
            </div>
            <p className="text-xs font-bold text-slate-800 break-all">
              {isParsing ? 'Validating file...' : fileName || 'Click to Browse or Drag & Drop File'}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Supports CSV (.csv) or JSON (.json) up to 10 MB
            </p>
          </div>

          {validationError && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-xs text-rose-700 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <p className="font-bold">{validationError}</p>
                {rowWarnings.length > 1 && (
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    {rowWarnings.slice(1).map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* Live Preview Table */}
          {fileRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800">Preview ({fileRows.length} Items Validated):</span>
                <span className="text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-0.5 rounded-md">
                  {rowWarnings.length > 0 ? `${rowWarnings.length} invalid row(s) skipped` : 'Validation: Passed'}
                </span>
              </div>
              <div className="border border-slate-200 rounded-2xl overflow-x-auto max-h-52 overflow-y-auto">
                <table className="w-full text-left text-[11px] min-w-[560px]">
                  <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="py-2 px-3">Item Name</th>
                      <th className="py-2 px-3">Category</th>
                      <th className="py-2 px-3">Price</th>
                      <th className="py-2 px-3">Stock</th>
                      <th className="py-2 px-3">Batch / Expiry</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {fileRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 align-top">
                        <td className="py-2 px-3 font-semibold text-slate-900">
                          <div>{row.name}</div>
                          <div className="text-[10px] text-slate-400 font-normal">{row.brand}</div>
                        </td>
                        <td className="py-2 px-3 text-slate-600">{row.categoryName || row.category}</td>
                        <td className="py-2 px-3 font-bold text-slate-800 whitespace-nowrap">₹{row.price}</td>
                        <td className="py-2 px-3 font-mono font-bold text-teal-700 whitespace-nowrap">{row.stock}</td>
                        <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">
                          <div>{row.batchNo || 'B-902'}</div>
                          <div className="text-[10px] text-slate-400">{row.expiry || 'Dec 2027'}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="w-1/3 py-2.5 border border-slate-200 hover:bg-slate-100 rounded-xl text-xs font-bold text-slate-700 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={fileRows.length === 0 || isImporting}
              onClick={handleConfirmImport}
              className="w-2/3 py-2.5 bg-[#008F83] hover:bg-[#007a70] text-white rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <Check className="w-4 h-4" />
              <span>{isImporting ? 'Importing Items...' : `Import ${fileRows.length} Items to Inventory`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
