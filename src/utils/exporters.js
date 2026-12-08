import { formatINR, rupees } from '../shared/finance.js';

const bank = () => import.meta.env.VITE_BANK_NAME || 'Cooperative Bank';
const pdfText = (v) => String(v ?? '').replace(/₹/g, 'Rs. '); // built-in PDF fonts lack the rupee glyph
const cell = (c, r) => (c.money ? (r[c.key] == null ? '' : rupees(r[c.key])) : r[c.key] ?? '');

function download(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const fileName = (title) => title.replace(/[^A-Za-z0-9]+/g, '_');

async function newPdf(title, subtitle, landscape) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold').setFontSize(14).text(pdfText(bank()), 12, 14);
  doc.setFontSize(11).text(pdfText(title), 12, 21);
  doc.setFont('helvetica', 'normal').setFontSize(8).text(pdfText(subtitle), 12, 26);
  return doc;
}

function table(doc, columns, rows, y) {
  const width = doc.internal.pageSize.getWidth() - 24;
  const height = doc.internal.pageSize.getHeight() - 12;
  const w = width / columns.length;
  const draw = (values, bold) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(7);
    const lines = values.map((v) => doc.splitTextToSize(pdfText(v), w - 2));
    const h = Math.max(...lines.map((l) => l.length)) * 3.2 + 2;
    if (y + h > height) {
      doc.addPage();
      y = 14;
      if (!bold) draw(columns.map((c) => c.label), true);
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
    }
    lines.forEach((l, i) => doc.text(l, columns[i].money ? 12 + w * (i + 1) - 1 : 12 + w * i + 1, y + 3, { align: columns[i].money ? 'right' : 'left' }));
    y += h;
    doc.setDrawColor(220).line(12, y, 12 + width, y);
  };
  draw(columns.map((c) => c.label), true);
  rows.forEach((r) => draw(columns.map((c) => cell(c, r)), false));
  return y;
}

export async function exportPdf({ title, subtitle = '', columns, rows, totals = [] }) {
  const doc = await newPdf(title, `${subtitle}  Generated ${new Date().toLocaleString('en-IN')}. Amounts in INR.`, columns.length > 6);
  let y = table(doc, columns, rows, 30) + 6;
  for (const [label, value] of totals) {
    if (y > doc.internal.pageSize.getHeight() - 10) { doc.addPage(); y = 14; }
    doc.setFont('helvetica', 'bold').setFontSize(9).text(pdfText(`${label}: ${value}`), 12, y);
    y += 5;
  }
  doc.save(`${fileName(title)}.pdf`);
}

export async function exportExcel({ title, subtitle = '', columns, rows, totals = [] }) {
  const ExcelJS = (await import('exceljs')).default;
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(title.slice(0, 31));
  sheet.addRow([bank()]).font = { bold: true, size: 14 };
  sheet.addRow([title]).font = { bold: true };
  sheet.addRow([subtitle]);
  sheet.addRow(columns.map((c) => c.label)).font = { bold: true };
  rows.forEach((r) => sheet.addRow(columns.map((c) => (c.money ? (r[c.key] == null ? null : r[c.key] / 100) : r[c.key] ?? ''))));
  sheet.addRow([]);
  totals.forEach((t) => (sheet.addRow(t.map(pdfText)).font = { bold: true }));
  columns.forEach((c, i) => {
    const column = sheet.getColumn(i + 1);
    column.width = c.money ? 16 : 20;
    if (c.money) column.numFmt = '#,##0.00';
  });
  download(new Blob([await book.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${fileName(title)}.xlsx`);
}

export async function receiptPdf(title, row, statusText) {
  const doc = await newPdf(`${title} Receipt`, 'Computer generated receipt', false);
  const lines = [
    ['Receipt number', row.receiptNo], ['Date', row.date], ['Customer', row.customerName], ['Account number', row.accountNumber],
    ['Amount', formatINR(row.amountPaise)], ['Payment mode', row.paymentMode], ['Status', statusText], ['UTR / Reference', row.utr || row.reference],
    ['Beneficiary', row.beneficiaryName], ['Beneficiary account', row.beneficiaryAccount], ['Agent', row.agentName], ['Remarks', row.remarks],
  ].filter(([, v]) => v);
  const y = table(doc, [{ key: 'a', label: 'Particular' }, { key: 'b', label: 'Details' }], lines.map(([a, b]) => ({ a, b })), 32);
  if (row.status !== 'successful') doc.setFontSize(10).text('NOT A CONFIRMATION OF PAYMENT - transaction is not completed.', 12, y + 8);
  doc.setFontSize(8).text('Authorised signatory: ______________________', 12, y + 22);
  doc.save(`${fileName(row.receiptNo)}.pdf`);
}
