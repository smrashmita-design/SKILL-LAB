import type { InvoiceRecord } from '../types/invoice.ts';

function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Prevent CSV formula injection in spreadsheet tools
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const CSV_HEADERS = [
  'Filename',
  'Vendor',
  'Invoice Number',
  'Invoice Date',
  'Due Date',
  'Currency',
  'Item Description',
  'Quantity',
  'Unit Price',
  'Item Amount',
  'Subtotal',
  'Tax',
  'Discount',
  'Additional Charges',
  'Total',
  'Validation Status',
  'Confidence',
  'Validation Issues',
];

export function invoicesToCsv(records: InvoiceRecord[]): string {
  const rows: string[][] = [CSV_HEADERS];

  for (const rec of records) {
    const d = rec.extractedData;
    const issuesText = (rec.validation?.issues ?? [])
      .map((i) => `[${i.severity.toUpperCase()}] ${i.field}: ${i.message}`)
      .join(' | ');

    const items =
      Array.isArray(d.line_items) && d.line_items.length > 0
        ? d.line_items
        : [{ description: null, quantity: null, unit_price: null, amount: null }];

    for (const item of items) {
      rows.push([
        rec.originalFilename,
        d.vendor?.name ?? '',
        d.invoice_number ?? '',
        d.invoice_date ?? '',
        d.due_date ?? '',
        d.currency ?? '',
        item.description ?? '',
        item.quantity !== null && item.quantity !== undefined ? String(item.quantity) : '',
        item.unit_price !== null && item.unit_price !== undefined ? item.unit_price.toFixed(2) : '',
        item.amount !== null && item.amount !== undefined ? item.amount.toFixed(2) : '',
        d.subtotal !== null && d.subtotal !== undefined ? d.subtotal.toFixed(2) : '',
        d.tax !== null && d.tax !== undefined ? d.tax.toFixed(2) : '',
        d.discount !== null && d.discount !== undefined ? d.discount.toFixed(2) : '',
        d.additional_charges !== null && d.additional_charges !== undefined
          ? d.additional_charges.toFixed(2)
          : '',
        d.total !== null && d.total !== undefined ? d.total.toFixed(2) : '',
        rec.validation?.status ?? rec.processingStatus,
        String(Math.round((rec.confidenceScore ?? 0) * 100)) + '%',
        issuesText,
      ]);
    }
  }

  return rows.map((row) => row.map(sanitizeCsvCell).join(',')).join('\r\n');
}
