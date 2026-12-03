import { apiFetch } from '../lib/databaseClient';

const readApiError = async (response, fallback) => {
  try {
    const result = await response.json();
    return new Error(result?.message || fallback);
  } catch {
    return new Error(fallback);
  }
};

export const fetchPatientReports = async () => {
  const response = await apiFetch('/api/v1/patient/reports', { cache: 'no-store' });
  if (!response.ok) throw await readApiError(response, 'Your reports could not be loaded. Please try again.');
  const result = await response.json();
  return result?.data || { reports: [], counts: {}, labPartner: null };
};

const fileNameFromResponse = (response, fallback) => {
  const disposition = response.headers.get('Content-Disposition') || '';
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  if (encoded) {
    try { return decodeURIComponent(encoded); } catch { return encoded; }
  }
  const plain = /filename="?([^";]+)"?/i.exec(disposition)?.[1];
  return plain || fallback;
};

export const fetchPatientReportFile = async (reportId, { download = false } = {}) => {
  const query = download ? '?download=1' : '';
  const hasStaffToken = Boolean(sessionStorage.getItem('zestmed_staff_token'));
  const hasPatientToken = Boolean(sessionStorage.getItem('zestmed_patient_token'));
  const basePath = hasStaffToken && !hasPatientToken
    ? `/api/v1/lab/reports/${encodeURIComponent(reportId)}/file`
    : `/api/v1/patient/reports/${encodeURIComponent(reportId)}/file`;
  const response = await apiFetch(`${basePath}${query}`, { cache: 'no-store' });
  if (!response.ok) throw await readApiError(response, 'The report file could not be retrieved.');
  return {
    blob: await response.blob(),
    fileName: fileNameFromResponse(response, `ZESTMED_Report_${String(reportId).replace(/[^a-z0-9_-]/gi, '_')}.pdf`),
    contentType: response.headers.get('Content-Type') || 'application/octet-stream',
  };
};

export const fetchPatientReportsArchive = async () => {
  const response = await apiFetch('/api/v1/patient/reports/archive', { cache: 'no-store' });
  if (!response.ok) throw await readApiError(response, 'The report archive could not be downloaded.');
  return {
    blob: await response.blob(),
    fileName: fileNameFromResponse(response, 'ZESTMED_My_Reports.zip'),
    count: Number(response.headers.get('X-Report-Count') || 0),
  };
};

export const saveDownloadedReport = ({ blob, fileName }) => {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
};
