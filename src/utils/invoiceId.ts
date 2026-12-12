import type { InvoiceRecord } from '../types/invoice.ts';

const VALID_INVOICE_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
const STATIC_SAMPLE_ID_PATTERN = /^sample-\d+$/i;

export function isStaticSampleId(value: unknown): value is string {
  return typeof value === 'string' && STATIC_SAMPLE_ID_PATTERN.test(value.trim());
}

export function isValidInvoiceId(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed === 'undefined' ||
    trimmed === 'null' ||
    trimmed === 'NaN' ||
    isStaticSampleId(trimmed)
  ) {
    return false;
  }
  return VALID_INVOICE_ID_PATTERN.test(trimmed);
}

export function getInvoiceId(
  record: Partial<InvoiceRecord> | null | undefined
): string | null {
  if (!record || typeof record !== 'object') return null;
  const candidate = record._id ?? record.id;
  if (!isValidInvoiceId(candidate)) {
    return null;
  }
  return candidate.trim();
}

export function getInvoiceReviewPath(
  record: Partial<InvoiceRecord> | null | undefined
): string | null {
  const id = getInvoiceId(record);
  if (!id) return null;
  return `/invoices/${encodeURIComponent(id)}`;
}
