import React, { useState } from 'react';
import {
  X, UploadCloud, AlertTriangle,
  Download, Check, FlaskConical
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { formatCsvString } from '../utils/medicineCsv';
import { parseLabTestImport } from '../utils/labTestCsv';

export default function UploadPackagesModal({ isOpen, onClose, onImportSuccess }) {
  const { addToast } = useToast();
  const [fileName, setFileName] = useState('');
  const [fileRows, setFileRows] = useState([]);
  const [validationError, setValidationError] = useState('');
  const [rowWarnings, setRowWarnings] = useState([]);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  if (!isOpen) return null;

  // Sample CSV template data for Diagnostic Tests & Packages
  const samplePackages = [
    { name: 'Comprehensive Senior Citizen Health Checkup', category: 'Popular Tests', price: 1699, mrp: 2499, fasting: 'Yes (10-12 Hrs)', fastingRequired: true, turnaroundTime: 'Same Day (Within 12-24 Hours)', parametersCount: 76, sampleType: 'Blood & Urine' },
    { name: 'Advanced Cardiac Risk Profile', category: 'Heart Tests', price: 1250, mrp: 1800, fasting: 'Yes (12 Hrs)', fastingRequired: true, turnaroundTime: 'Same Day (Within 12-24 Hours)', parametersCount: 8, sampleType: 'Blood (Serum)' },
    { name: 'HbA1c & Fasting Glucose Screening', category: 'Diabetes Tests', price: 450, mrp: 650, fasting: 'Yes (8-10 Hrs)', fastingRequired: true, turnaroundTime: 'Same Day (Within 12-24 Hours)', parametersCount: 3, sampleType: 'Whole Blood EDTA' },
    { name: 'Thyroid Function Profile (T3, T4, TSH)', category: 'Thyroid Tests', price: 550, mrp: 800, fasting: 'No', fastingRequired: false, turnaroundTime: 'Same Day (Within 12-24 Hours)', parametersCount: 3, sampleType: 'Blood (Serum)' },
    { name: 'Complete Liver & Kidney Wellness Panel', category: 'Liver Tests', price: 899, mrp: 1300, fasting: 'Yes (8-10 Hrs)', fastingRequired: true, turnaroundTime: 'Same Day (Within 12-24 Hours)', parametersCount: 18, sampleType: 'Blood & Spot Urine' }
  ];

  const handleDownloadSample = () => {
    const headers = ['TestName', 'Category', 'Price', 'MRP', 'FastingRequired', 'TurnaroundTime', 'ParametersCount', 'SpecimenType'];
    const rows = samplePackages.map((r) => [
      r.name,
      r.category,
      r.price,
      r.mrp,
      r.fasting,
      r.turnaroundTime,
      r.parametersCount,
      r.sampleType,
    ]);
    const csvContent = formatCsvString(headers, rows);
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'zestmed_diagnostic_tests_template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    addToast('Downloaded diagnostic tests CSV template', 'info');
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
      setValidationError('Excel binary (.xlsx/.xls) files are not supported directly. Please save as CSV (.csv) and upload again.');
      setFileRows([]);
      setFileName(file.name);
      addToast('Please upload a .csv or .json diagnostic catalog file.', 'error');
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
        const { items, errors } = parseLabTestImport(text, file.name);
        setIsParsing(false);

        if (items.length === 0) {
          setFileRows([]);
          setValidationError(errors[0] || 'No valid diagnostic test rows were found in the uploaded file.');
          setRowWarnings(errors.slice(0, 5));
          addToast(errors[0] || 'No valid test records found in file.', 'error');
          return;
        }

        setFileRows(items);
        setRowWarnings(errors);
        setValidationError('');
        addToast(`Validated ${items.length} diagnostic tests from ${file.name}`, 'success');
      } catch (err) {
        setIsParsing(false);
        setFileRows([]);
        setValidationError(err?.message || 'Could not parse uploaded file.');
        addToast('Failed to parse diagnostic catalog CSV.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleLoadDemoSample = () => {
    setFileName('guwahati_diagnostic_tests_batch_2026.csv');
    setValidationError('');
    setRowWarnings([]);
    setFileRows(samplePackages.map((s) => ({ ...s, categoryName: s.category })));
    addToast('Sample catalog of 5 diagnostic tests loaded', 'info');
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
      addToast(err?.message || 'Failed to save imported diagnostic tests to database.', 'error');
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
              <FlaskConical className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900">
                Bulk Upload Diagnostic Tests & Packages
              </h3>
              <p className="text-xs text-slate-500">
                Import diagnostic test offerings with single-day report turnaround and pricing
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
              <h4 className="text-xs font-bold text-teal-900">Download Diagnostic CSV Template</h4>
              <p className="text-[11px] text-teal-700 mt-0.5">
                Pre-configured headers with single-day report indicators & parameters count.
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
              {isParsing ? 'Validating file...' : fileName || 'Click to Browse or Drag & Drop Diagnostic Catalog File'}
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
                <span className="font-bold text-slate-800">Preview ({fileRows.length} Tests Validated):</span>
                <span className="text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-0.5 rounded-md">
                  {rowWarnings.length > 0 ? `${rowWarnings.length} invalid row(s) skipped` : 'Validation: Passed'}
                </span>
              </div>
              <div className="border border-slate-200 rounded-2xl overflow-x-auto max-h-52 overflow-y-auto">
                <table className="w-full text-left text-[11px] min-w-[560px]">
                  <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="py-2 px-3">Test / Package Name</th>
                      <th className="py-2 px-3">Category</th>
                      <th className="py-2 px-3">Sample</th>
                      <th className="py-2 px-3">Price</th>
                      <th className="py-2 px-3">Turnaround</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {fileRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 align-top">
                        <td className="py-2 px-3 font-semibold text-slate-900">{row.name || row.title}</td>
                        <td className="py-2 px-3 text-slate-600">{row.categoryName || row.category}</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">{row.sampleType || 'Blood (Serum)'}</td>
                        <td className="py-2 px-3 font-bold text-slate-800 whitespace-nowrap">₹{row.price}</td>
                        <td className="py-2 px-3 text-emerald-600 font-semibold">{row.turnaroundTime || '24 Hours'}</td>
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
              <span>{isImporting ? 'Importing Packages...' : `Import ${fileRows.length} Packages to Catalog`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
