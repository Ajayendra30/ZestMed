const normalizeStatus = (value) => String(value || '').trim().toLowerCase().replaceAll('_', ' ').replaceAll('-', ' ');

export const getPatientReportStatus = (report) => {
  const status = normalizeStatus(report?.status);
  if (status.includes('action')) return 'action_required';
  if (status.includes('pending')) return 'pending';
  if (status.includes('complete') || status.includes('ready') || status.includes('publish')) return 'completed';
  return report?.isPublished ? 'completed' : 'pending';
};

const reportDate = (report) => {
  const dateValue = report?.testDate || report?.date || report?.publishedAt || report?.created_at;
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const canDownloadPatientReport = (report) => Boolean(report?.isPublished && report?.fileAvailable);

export const filterPatientReports = (reports, { status = 'all', query = '', range = 'all', now = new Date() } = {}) => {
  const normalizedQuery = String(query || '').trim().toLowerCase();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const last30DaysStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  return (Array.isArray(reports) ? reports : []).filter((report) => {
    const reportStatus = getPatientReportStatus(report);
    if (status !== 'all' && reportStatus !== status) return false;

    if (normalizedQuery) {
      const searchable = [report?.testName, report?.test, report?.labId, report?.bookingId, report?.subtitle]
        .map((value) => String(value || '').toLowerCase());
      if (!searchable.some((value) => value.includes(normalizedQuery))) return false;
    }

    if (range !== 'all') {
      const date = reportDate(report);
      if (!date) return false;
      if (range === 'last30days' && (date < last30DaysStart || date > now)) return false;
      if (range === 'month' && (date < monthStart || date > now)) return false;
      if (range === 'year' && (date < yearStart || date > now)) return false;
    }
    return true;
  });
};

export const getPatientReportCounts = (reports) => {
  const items = Array.isArray(reports) ? reports : [];
  return {
    total: items.length,
    completed: items.filter((report) => report?.isPublished || getPatientReportStatus(report) === 'completed' || getPatientReportStatus(report) === 'action_required').length,
    pending: items.filter((report) => getPatientReportStatus(report) === 'pending').length,
    actionRequired: items.filter((report) => getPatientReportStatus(report) === 'action_required').length,
    completedFilter: items.filter((report) => getPatientReportStatus(report) === 'completed').length,
  };
};
