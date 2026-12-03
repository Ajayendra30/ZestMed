import React, { useMemo, useState } from 'react';
import {
  X, UploadCloud, Download, Check, AlertTriangle, RefreshCw
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import {
  CATALOG_CSV_CONFIGS,
  buildCatalogSampleBatchCsv,
  buildCatalogTemplateCsv,
  parseCatalogCsvImport,
} from '../../utils/catalogCsv';

export default function CatalogCsvUploadModal({
  isOpen,
  onClose,
  kind,
  existingItems = [],
  onImportComplete,
  saveRecord,
}) {
  const { addToast } = useToast();
  const cfg = CATALOG_CSV_CONFIGS[kind];
  const [fileName, setFileName] = useState('');
  const [rawContent, setRawContent] = useState('');
  const [allowOverwrite, setAllowOverwrite] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [fileError, setFileError] = useState('');

  const parsedResult = useMemo(() => {
    if (!rawContent || !cfg) {
      return { validEntries: [], errors: [], skippedDuplicates: [] };
    }
    return parseCatalogCsvImport(kind, rawContent, fileName, existingItems, { allowOverwrite });
  }, [kind, rawContent, fileName, existingItems, allowOverwrite, cfg]);

  if (!isOpen || !cfg) return null;

  const handleDownloadTemplate = () => {
    const csv = buildCatalogTemplateCsv(kind);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', cfg.templateName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    addToast(`Downloaded ${cfg.noun} CSV template`, 'info');
  };

  const handleLoadSampleBatch = () => {
    const csv = buildCatalogSampleBatchCsv(kind);
    const sampleFile = `zestmed_${kind}_sample_batch.csv`;
    setFileName(sampleFile);
    setFileError('');
    setRawContent(csv);
    const previewCheck = parseCatalogCsvImport(kind, csv, sampleFile, existingItems, { allowOverwrite });
    addToast(
      `Loaded ${previewCheck.validEntries.length} sample ${cfg.noun.toLowerCase()} record(s) for preview`,
      'info'
    );
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      setFileName(file.name);
      setRawContent('');
      setFileError('Excel binary (.xlsx/.xls) files are not supported directly. Please save the sheet as CSV (.csv) and upload again.');
      addToast('Please upload a .csv or .json file.', 'error');
      return;
    }

    if (!lower.endsWith('.csv') && !lower.endsWith('.json')) {
      setFileName(file.name);
      setRawContent('');
      setFileError('Unsupported file format. Please upload a valid .csv or .json file.');
      addToast('Unsupported file format.', 'error');
      return;
    }

    if (file.size === 0 || file.size > 10 * 1024 * 1024) {
      setFileName(file.name);
      setRawContent('');
      setFileError('File must be non-empty and 10 MB or smaller.');
      addToast('Invalid file size.', 'error');
      return;
    }

    setFileName(file.name);
    setFileError('');
    setIsReading(true);

    const reader = new FileReader();
    reader.onerror = () => {
      setIsReading(false);
      setRawContent('');
      setFileError('Could not read the selected file.');
      addToast('Failed to read uploaded file.', 'error');
    };
    reader.onload = (evt) => {
      const text = String(evt.target?.result || '');
      setIsReading(false);
      setRawContent(text);
      const previewCheck = parseCatalogCsvImport(kind, text, file.name, existingItems, { allowOverwrite });
      if (previewCheck.validEntries.length === 0 && previewCheck.skippedDuplicates.length === 0) {
        addToast(previewCheck.errors[0] || 'No valid records found in file.', 'error');
      } else {
        addToast(`Processed ${file.name}: ${previewCheck.validEntries.length} ready to import.`, 'info');
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmImport = async () => {
    if (parsedResult.validEntries.length === 0) {
      addToast('No new or updatable valid records to import.', 'error');
      return;
    }

    setIsImporting(true);
    let createdCount = 0;
    let updatedCount = 0;
    const failedMessages = [];

    try {
      for (const entry of parsedResult.validEntries) {
        try {
          await saveRecord(kind, entry.record, entry.existingId);
          if (entry.existingId) updatedCount += 1;
          else createdCount += 1;
        } catch (err) {
          failedMessages.push(`${entry.record.name}: ${err?.message || 'Save failed'}`);
        }
      }

      if (createdCount + updatedCount === 0) {
        addToast(failedMessages[0] || `Failed to save ${cfg.noun.toLowerCase()} CSV records.`, 'error');
        setFileError(failedMessages[0] || 'Database write failed for uploaded rows.');
        return;
      }

      if (onImportComplete) {
        await onImportComplete({
          createdCount,
          updatedCount,
          skippedCount: parsedResult.skippedDuplicates.length,
          failedCount: failedMessages.length,
        });
      }

      const parts = [];
      if (createdCount > 0) parts.push(`${createdCount} created`);
      if (updatedCount > 0) parts.push(`${updatedCount} updated`);
      if (parsedResult.skippedDuplicates.length > 0) parts.push(`${parsedResult.skippedDuplicates.length} duplicate(s) skipped`);
      if (failedMessages.length > 0) parts.push(`${failedMessages.length} failed`);

      addToast(`${cfg.noun} CSV import complete: ${parts.join(', ')}.`, failedMessages.length > 0 ? 'info' : 'success');
      onClose();
    } finally {
      setIsImporting(false);
    }
  };

  const { validEntries, errors, skippedDuplicates } = parsedResult;
  const displayError = fileError || (validEntries.length === 0 && errors.length > 0 ? errors[0] : '');

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isImporting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#008F83]/10 text-[#008F83] flex items-center justify-center shrink-0">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900">
                Upload {cfg.noun} CSV
              </h3>
              <p className="text-xs text-slate-500">
                Validate &amp; save {cfg.noun.toLowerCase()} records directly to the database with duplicate protection
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isImporting}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Template Download */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-teal-50 border border-teal-200/80 rounded-2xl p-4">
            <div>
              <h4 className="text-xs font-bold text-teal-900">Standardized {cfg.noun} CSV Template</h4>
              <p className="text-[11px] text-teal-700 mt-0.5">
                Download the CSV template with all required columns and formatting for {cfg.noun.toLowerCase()} records.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="px-3.5 py-2 bg-white text-teal-800 border border-teal-300 rounded-xl text-xs font-bold hover:bg-teal-100 transition flex items-center gap-1.5 shadow-xs whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Template</span>
              </button>
              <button
                type="button"
                onClick={handleLoadSampleBatch}
                className="px-3 py-2 bg-[#008F83] text-white rounded-xl text-xs font-bold hover:bg-[#007a70] transition shadow-xs whitespace-nowrap cursor-pointer"
              >
                Load Sample Batch
              </button>
            </div>
          </div>

          {/* File Dropzone */}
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
              {isReading ? 'Validating CSV...' : fileName || `Click to Browse or Drop ${cfg.noun} CSV File`}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Supports CSV (.csv) or JSON (.json) up to 10 MB
            </p>
          </div>

          {/* Duplicate Overwrite Toggle (Safely OFF by default) */}
          <label className="flex items-start gap-2.5 bg-slate-50 border border-slate-200/80 rounded-xl p-3 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={allowOverwrite}
              onChange={(e) => setAllowOverwrite(e.target.checked)}
              className="mt-0.5 accent-[#008F83]"
            />
            <span>
              <strong className="text-slate-900">Overwrite matching existing records</strong>
              <span className="block text-[11px] text-slate-500 mt-0.5">
                Leave unchecked to automatically skip duplicates and preserve all existing database entries.
              </span>
            </span>
          </label>

          {/* Validation Errors */}
          {(displayError || errors.length > 0) && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-xs text-rose-700 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <p className="font-bold">{displayError || `${errors.length} invalid row(s) detected and excluded:`}</p>
                {errors.length > 0 && (
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                    {errors.slice(0, 6).map((errMsg, idx) => (
                      <li key={idx}>{errMsg}</li>
                    ))}
                    {errors.length > 6 && <li>+{errors.length - 6} more validation issue(s)</li>}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* Skipped Duplicates Notice */}
          {skippedDuplicates.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs text-amber-800 space-y-1">
              <p className="font-bold">
                {skippedDuplicates.length} duplicate record(s) skipped to prevent overwriting existing data:
              </p>
              <p className="text-[11px] text-amber-700">
                {skippedDuplicates.slice(0, 5).map((d) => d.name).join(', ')}
                {skippedDuplicates.length > 5 ? `, +${skippedDuplicates.length - 5} more` : ''}
              </p>
            </div>
          )}

          {/* Valid Preview Table */}
          {validEntries.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800">
                  Ready to Import ({validEntries.length} Valid Record{validEntries.length === 1 ? '' : 's'})
                </span>
                <span className="text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-0.5 rounded-md">
                  Validation Passed
                </span>
              </div>
              <div className="border border-slate-200 rounded-2xl overflow-x-auto max-h-56 overflow-y-auto">
                <table className="w-full text-left text-[11px] min-w-[540px]">
                  <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="py-2 px-3">{cfg.noun} Name</th>
                      <th className="py-2 px-3">{kind === 'doctors' ? 'Specialty' : 'Category'}</th>
                      <th className="py-2 px-3">{kind === 'doctors' ? 'Fee' : 'Price'}</th>
                      <th className="py-2 px-3">Availability</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {validEntries.map((entry, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 align-top">
                        <td className="py-2 px-3 font-semibold text-slate-900">{entry.record.name}</td>
                        <td className="py-2 px-3 text-slate-600">
                          {entry.record.specialty || entry.record.category || '—'}
                        </td>
                        <td className="py-2 px-3 font-bold text-slate-800 whitespace-nowrap">
                          ₹{Number(entry.record.price ?? entry.record.fee ?? 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                          {entry.record.is_available ? 'Available' : 'Unavailable'}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                            entry.mode === 'update'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}>
                            {entry.mode === 'update' ? 'Update Existing' : 'Create New'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Modal Buttons */}
          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isImporting}
              className="w-1/3 py-2.5 border border-slate-200 hover:bg-slate-100 rounded-xl text-xs font-bold text-slate-700 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={validEntries.length === 0 || isImporting}
              onClick={handleConfirmImport}
              className="w-2/3 py-2.5 bg-[#008F83] hover:bg-[#007a70] text-white rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isImporting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>
                {isImporting
                  ? 'Saving to Database...'
                  : `Import ${validEntries.length} ${cfg.noun}${validEntries.length === 1 ? '' : 's'}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
