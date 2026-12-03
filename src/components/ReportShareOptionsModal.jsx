import React from 'react';
import { X, Share2, MessageCircle, Mail, Download, Smartphone } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { saveDownloadedReport } from '../services/patientReportsService';

export default function ReportShareOptionsModal({ file, title = 'ZESTMED report', onClose }) {
  const { addToast } = useToast();
  if (!file) return null;

  let canShareFile = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  if (canShareFile && typeof navigator.canShare === 'function') {
    try { canShareFile = navigator.canShare({ files: [file] }); } catch { canShareFile = false; }
  }

  const shareWithDevice = async () => {
    if (!canShareFile) {
      addToast('Your browser does not support sharing report files. Choose WhatsApp or email to download and attach the file.', 'info');
      return;
    }
    try {
      await navigator.share({ title, files: [file] });
      addToast('Report shared using your device share options.', 'success');
      onClose();
    } catch (error) {
      if (error?.name !== 'AbortError') addToast(error?.message || 'The report could not be shared.', 'error');
    }
  };

  const downloadAndOpen = (target) => {
    saveDownloadedReport({ blob: file, fileName: file.name });
    const message = 'I am sharing a ZESTMED report. Please attach the downloaded report file before sending.';
    if (target === 'whatsapp') {
      window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
    } else {
      const subject = encodeURIComponent('ZESTMED report file');
      window.location.href = `mailto:?subject=${subject}&body=${encodeURIComponent(`${message}\n\nAttach this file: ${file.name}`)}`;
    }
    addToast('The report was downloaded. Attach it in the WhatsApp or email composer before sending.', 'info');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <button type="button" aria-label="Close share options" className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm" onClick={onClose} />
      <section role="dialog" aria-modal="true" aria-labelledby="report-share-title" className="relative w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700"><Share2 className="h-5 w-5" /></span>
            <div className="min-w-0">
              <h2 id="report-share-title" className="text-base font-bold text-slate-900">Share report</h2>
              <p className="truncate text-xs text-slate-500">{file.name}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-200" aria-label="Close"><X className="h-5 w-5" /></button>
        </header>
        <div className="space-y-3 p-5">
          <p className="text-sm leading-relaxed text-slate-600">Choose a sharing option. Your report is fetched through your signed-in account and is not placed at a public URL.</p>
          {canShareFile && (
            <button type="button" onClick={shareWithDevice} className="flex w-full items-center gap-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-left font-semibold text-teal-900 hover:bg-teal-100">
              <Smartphone className="h-5 w-5 shrink-0" /> Share file with device apps
            </button>
          )}
          <button type="button" onClick={() => downloadAndOpen('whatsapp')} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-left font-semibold text-slate-800 hover:bg-slate-50">
            <MessageCircle className="h-5 w-5 shrink-0 text-green-600" /> Download and open WhatsApp
          </button>
          <button type="button" onClick={() => downloadAndOpen('email')} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-left font-semibold text-slate-800 hover:bg-slate-50">
            <Mail className="h-5 w-5 shrink-0 text-blue-600" /> Download and compose email
          </button>
          <button type="button" onClick={() => { saveDownloadedReport({ blob: file, fileName: file.name }); addToast(`Downloaded ${file.name}.`, 'success'); onClose(); }} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-left font-semibold text-slate-800 hover:bg-slate-50">
            <Download className="h-5 w-5 shrink-0 text-teal-700" /> Download file
          </button>
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">Browsers do not allow a website to attach files to WhatsApp or email automatically. The file downloads first; attach it in the composer that opens.</p>
        </div>
      </section>
    </div>
  );
}
