const toPdfText = (value) => String(value ?? '')
  .normalize('NFKD')
  .replace(/[^\x20-\x7E]/g, '?');

const escapePdfText = (value) => toPdfText(value)
  .replaceAll('\\', '\\\\')
  .replaceAll('(', '\\(')
  .replaceAll(')', '\\)');

const wrap = (value, width = 92) => {
  const text = toPdfText(value).replace(/\s+/g, ' ').trim();
  if (!text) return [''];
  const output = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (word.length > width) {
      if (line) output.push(line);
      line = '';
      for (let offset = 0; offset < word.length; offset += width) output.push(word.slice(offset, offset + width));
      continue;
    }
    if (line && `${line} ${word}`.length > width) {
      output.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) output.push(line);
  return output;
};

const makePdf = (lines) => {
  const pageLines = 50;
  const chunks = [];
  for (let index = 0; index < lines.length; index += pageLines) chunks.push(lines.slice(index, index + pageLines));
  const pageCount = Math.max(1, chunks.length);
  const fontObjectId = 3 + pageCount * 2;
  const objects = new Map();
  objects.set(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objects.set(2, `<< /Type /Pages /Kids [${chunks.map((_, index) => `${3 + index * 2} 0 R`).join(' ')}] /Count ${pageCount} >>`);

  chunks.forEach((chunk, index) => {
    const pageId = 3 + index * 2;
    const contentId = pageId + 1;
    const pageText = [...chunk, '', `Page ${index + 1} of ${pageCount}`];
    const stream = [
      'BT',
      '/F1 10 Tf',
      '50 790 Td',
      '14 TL',
      ...pageText.map((line) => `(${escapePdfText(line)}) Tj T*`),
      'ET',
      '',
    ].join('\n');
    objects.set(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 ${fontObjectId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    objects.set(contentId, `<< /Length ${Buffer.byteLength(stream, 'ascii')} >>\nstream\n${stream}endstream`);
  });
  objects.set(fontObjectId, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  let output = '%PDF-1.4\n%ZESTMED\n';
  const offsets = [0];
  for (let id = 1; id <= fontObjectId; id += 1) {
    offsets.push(Buffer.byteLength(output, 'ascii'));
    output += `${id} 0 obj\n${objects.get(id)}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(output, 'ascii');
  output += `xref\n0 ${fontObjectId + 1}\n0000000000 65535 f \n`;
  for (let id = 1; id <= fontObjectId; id += 1) output += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  output += `trailer\n<< /Size ${fontObjectId + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(output, 'ascii');
};

export const createReportSummaryPdf = (report) => {
  const isWellness = report?.category === 'wellness_package';
  const label = isWellness ? 'Wellness Package' : 'Diagnostic Test';
  const lines = [
    'ZESTMED - PATIENT REPORT SUMMARY',
    'Generated from published results saved in the patient record.',
    'This summary is not a replacement for an original signed laboratory document.',
    '',
    `Report type: ${label}`,
    `Test / package: ${report?.testName || report?.test || 'Not provided'}`,
    `Booking ID: ${report?.bookingId || 'Not provided'}`,
    `Lab ID: ${report?.labId || 'Not provided'}`,
    `Report status: ${report?.status || 'Published'}`,
    `Test date: ${report?.date || 'Not provided'}`,
    `Published: ${report?.publishedAt || 'Not provided'}`,
    '',
    'PATIENT',
    `Name: ${report?.patientName || 'Not provided'}`,
    `Patient ID: ${report?.patientId || 'Not provided'}`,
    `Age: ${report?.patientAge || 'Not provided'}`,
    `Gender: ${report?.patientGender || 'Not provided'}`,
    '',
    'LABORATORY',
    `Name: ${report?.labName || 'Not assigned'}`,
    `Location: ${report?.labLocation || 'Not provided'}`,
    `Reporting pathologist: ${report?.pathologist || 'Not provided'}`,
    '',
    'PUBLISHED RESULTS',
    'Parameter | Result | Reference range | Unit | Reported status',
    ...(Array.isArray(report?.reportData) ? report.reportData.slice(0, 500).flatMap((item) => wrap(
      `${item?.name || 'Not provided'} | ${item?.value || 'Not provided'} | ${item?.normalRange || 'Not provided'} | ${item?.unit || 'Not provided'} | ${item?.status || 'Not provided'}`,
    )) : []),
    '',
    ...wrap(`Laboratory note: ${report?.pathologistNote || 'No laboratory note was saved.'}`),
  ];
  const pdf = makePdf(lines.flatMap((line) => wrap(line)));
  if (pdf.length > 20 * 1024 * 1024) throw new Error('The report summary exceeds the 20 MB file limit.');
  return pdf;
};
