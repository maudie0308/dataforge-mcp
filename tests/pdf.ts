// Small, complete PDF with byte-accurate xref offsets and a standard Type 1 font.
export function makePdf(lines: string[]) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count ' +
      lines.length +
      ' /Kids [' +
      lines.map((_, i) => 4 + 2 * i + ' 0 R').join(' ') +
      '] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  for (const line of lines) {
    const content = 'BT /F1 14 Tf 50 700 Td (' + line + ') Tj ET\n';
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ' +
        (objects.length + 2) +
        ' 0 R >>',
      '<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream',
    );
  }
  let pdf = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f '];
  for (const object of objects) {
    offsets.push(String(pdf.length).padStart(10, '0') + ' 00000 n ');
    pdf += offsets.length - 1 + ' 0 obj\n' + object + '\nendobj\n';
  }
  pdf +=
    'xref\n0 ' +
    offsets.length +
    '\n' +
    offsets.join('\n') +
    '\ntrailer\n<< /Size ' +
    offsets.length +
    ' /Root 1 0 R >>\nstartxref\n' +
    pdf.length +
    '\n%%EOF\n';
  return Buffer.from(pdf).toString('base64');
}
