// Patient-facing report actions must use results and files published by the lab.
export const getDiagnosticParameters = () => [];

// Kept as a compatibility export; patient report details must never be synthesized.
export const getMockReportDetails = () => null;

const getPublishedReportUrl = (report) => report?.reportUrl || report?.report_url || report?.fileUrl || report?.file_url || '';

export const downloadClinicalReport = (report, addToast) => {
  const reportUrl = getPublishedReportUrl(report);
  if (!reportUrl) {
    addToast?.('The laboratory has not attached a downloadable report file.', 'info');
    return false;
  }

  const link = document.createElement('a');
  link.href = reportUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.download = report?.reportFileName || report?.fileName || '';
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
};

export const shareClinicalReport = async (report, addToast) => {
  const reportUrl = getPublishedReportUrl(report);
  if (!reportUrl) {
    addToast?.('The laboratory has not attached a shareable report file.', 'info');
    return false;
  }

  const testName = report.test || report.testName || report.serviceName || 'Diagnostic report';
  try {
    if (navigator.share) {
      await navigator.share({ title: testName, text: testName, url: reportUrl });
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(reportUrl);
    } else {
      throw new Error('Sharing is unavailable in this browser.');
    }
    addToast?.('Report link shared.', 'success');
    return true;
  } catch (error) {
    if (error?.name !== 'AbortError') addToast?.(error?.message || 'The report could not be shared.', 'error');
    return false;
  }
};
