import type {
  ExtractedInvoiceData,
  ValidationIssue,
  ValidationResult,
  ValidationStatus,
} from '../types/invoice.ts';

const TOLERANCE = 0.01;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function isValidCalendarYMD(year: number, monthIndex: number, day: number): boolean {
  if (year < 1900 || year > 2100 || monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, monthIndex, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === monthIndex &&
    d.getUTCDate() === day
  );
}

export function parseFlexibleDate(
  raw: string | null | undefined,
  preferDayFirst = false
): { date: Date | null; error: string | null } {
  if (!raw || !raw.trim()) return { date: null, error: null };
  const s = raw.trim();

  // YYYY-MM-DD or YYYY/MM/DD
  let match = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]) - 1;
    const d = Number(match[3]);
    if (!isValidCalendarYMD(y, m, d)) {
      return { date: null, error: `Invalid calendar date '${s}'.` };
    }
    return { date: new Date(Date.UTC(y, m, d)), error: null };
  }

  // DD-MM-YYYY or MM-DD-YYYY or DD/MM/YYYY or MM/DD/YYYY
  match = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (match) {
    const p1 = Number(match[1]);
    const p2 = Number(match[2]);
    const y = Number(match[3]);
    if (p1 > 12) {
      if (!isValidCalendarYMD(y, p2 - 1, p1)) {
        return { date: null, error: `Invalid calendar date '${s}'.` };
      }
      return { date: new Date(Date.UTC(y, p2 - 1, p1)), error: null };
    }
    if (p2 > 12) {
      if (!isValidCalendarYMD(y, p1 - 1, p2)) {
        return { date: null, error: `Invalid calendar date '${s}'.` };
      }
      return { date: new Date(Date.UTC(y, p1 - 1, p2)), error: null };
    }
    if (preferDayFirst) {
      if (isValidCalendarYMD(y, p2 - 1, p1)) {
        return { date: new Date(Date.UTC(y, p2 - 1, p1)), error: null };
      }
      if (isValidCalendarYMD(y, p1 - 1, p2)) {
        return { date: new Date(Date.UTC(y, p1 - 1, p2)), error: null };
      }
    } else {
      if (isValidCalendarYMD(y, p1 - 1, p2)) {
        return { date: new Date(Date.UTC(y, p1 - 1, p2)), error: null };
      }
      if (isValidCalendarYMD(y, p2 - 1, p1)) {
        return { date: new Date(Date.UTC(y, p2 - 1, p1)), error: null };
      }
    }
    return { date: null, error: `Invalid calendar date '${s}'.` };
  }

  // "DD MMM YYYY" e.g. "15 Mar 2025"
  match = s.match(/^(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})$/);
  if (match) {
    const d = Number(match[1]);
    const m = MONTHS[match[2].toLowerCase()];
    const y = Number(match[3]);
    if (m === undefined || !isValidCalendarYMD(y, m, d)) {
      return { date: null, error: `Invalid calendar date '${s}'.` };
    }
    return { date: new Date(Date.UTC(y, m, d)), error: null };
  }

  // "MMM DD, YYYY" e.g. "March 15, 2025"
  match = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (match) {
    const m = MONTHS[match[1].toLowerCase()];
    const d = Number(match[2]);
    const y = Number(match[3]);
    if (m === undefined || !isValidCalendarYMD(y, m, d)) {
      return { date: null, error: `Invalid calendar date '${s}'.` };
    }
    return { date: new Date(Date.UTC(y, m, d)), error: null };
  }

  return { date: null, error: `Unrecognized or invalid date format '${s}'.` };
}

export function runRuleValidation(
  data: ExtractedInvoiceData,
  aiConfidence: number | null = null
): ValidationResult {
  const issues: ValidationIssue[] = [];
  const missing_fields: string[] = [];

  // RULE 4: Missing required fields
  if (!data.vendor?.name || !data.vendor.name.trim()) {
    missing_fields.push('vendor.name');
  }
  if (!data.invoice_number || !data.invoice_number.trim()) {
    missing_fields.push('invoice_number');
  }
  if (!data.invoice_date || !data.invoice_date.trim()) {
    missing_fields.push('invoice_date');
  }
  if (!Array.isArray(data.line_items) || data.line_items.length === 0) {
    missing_fields.push('line_items');
  }
  if (data.total === null || data.total === undefined) {
    missing_fields.push('total');
  }

  for (const field of missing_fields) {
    issues.push({
      field,
      severity: field === 'total' || field === 'line_items' ? 'error' : 'warning',
      message: `Required field '${field}' is missing.`,
    });
  }

  if (!data.currency || !data.currency.trim()) {
    issues.push({
      field: 'currency',
      severity: 'warning',
      message: 'Currency code or symbol is missing.',
    });
  }

  // RULE 1: Line item calculation (quantity * unit_price = amount)
  let calculated_subtotal = 0;
  let itemsWithAmount = 0;

  (data.line_items ?? []).forEach((item, idx) => {
    if (typeof item.amount === 'number' && Number.isFinite(item.amount)) {
      calculated_subtotal += item.amount;
      itemsWithAmount += 1;
    }

    if (
      typeof item.quantity === 'number' &&
      typeof item.unit_price === 'number' &&
      typeof item.amount === 'number'
    ) {
      const expected = round2(item.quantity * item.unit_price);
      const actual = round2(item.amount);
      if (Math.abs(expected - actual) > TOLERANCE) {
        issues.push({
          field: `line_items[${idx}].amount`,
          severity: 'error',
          message: `Line item #${idx + 1} ('${item.description || 'Item'}') calculation mismatch: ${item.quantity} × ${item.unit_price.toFixed(2)} = ${expected.toFixed(2)}, extracted ${actual.toFixed(2)}.`,
          expected,
          actual,
        });
      }
    } else if (item.amount === null || item.amount === undefined) {
      issues.push({
        field: `line_items[${idx}].amount`,
        severity: 'warning',
        message: `Line item #${idx + 1} is missing an amount.`,
      });
    }

    if (typeof item.quantity === 'number' && item.quantity < 0) {
      issues.push({
        field: `line_items[${idx}].quantity`,
        severity: 'error',
        message: `Line item #${idx + 1} has negative quantity (${item.quantity}).`,
      });
    }
  });

  calculated_subtotal = round2(calculated_subtotal);

  // RULE 2: Subtotal
  if (data.subtotal !== null && data.subtotal !== undefined && itemsWithAmount > 0) {
    const extractedSub = round2(data.subtotal);
    if (Math.abs(calculated_subtotal - extractedSub) > TOLERANCE) {
      issues.push({
        field: 'subtotal',
        severity: 'error',
        message: `Subtotal mismatch: sum of line items is ${calculated_subtotal.toFixed(2)}, extracted subtotal is ${extractedSub.toFixed(2)}.`,
        expected: calculated_subtotal,
        actual: extractedSub,
      });
    }
  } else if ((data.subtotal === null || data.subtotal === undefined) && itemsWithAmount > 0) {
    issues.push({
      field: 'subtotal',
      severity: 'warning',
      message: 'Subtotal is missing on the invoice; using sum of line items for total verification.',
      expected: calculated_subtotal,
    });
  }

  // RULE 3: Grand Total = Subtotal + Tax - Discount + Additional Charges
  const baseSubtotal =
    data.subtotal !== null && data.subtotal !== undefined
      ? round2(data.subtotal)
      : calculated_subtotal;
  const taxVal = round2(data.tax ?? 0);
  const discountVal = round2(data.discount ?? 0);
  const chargesVal = round2(data.additional_charges ?? 0);

  const expected_total = round2(baseSubtotal + taxVal - discountVal + chargesVal);
  let total_difference: number | null = null;
  const extracted_total =
    data.total !== null && data.total !== undefined ? round2(data.total) : null;

  if (extracted_total !== null) {
    total_difference = round2(extracted_total - expected_total);
    if (Math.abs(expected_total - extracted_total) > TOLERANCE) {
      issues.push({
        field: 'total',
        severity: 'error',
        message: `Total mismatch detected! Expected ${expected_total.toFixed(2)}, extracted ${extracted_total.toFixed(2)} (difference: ${total_difference >= 0 ? '+' : ''}${total_difference.toFixed(2)}).`,
        expected: expected_total,
        actual: extracted_total,
      });
    }
  }

  // RULE 5: Dates
  const now = new Date();
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );

  const hasDayFirstSlash = [data.invoice_date, data.due_date].some((raw) => {
    const m = raw?.trim().match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    return Boolean(m && Number(m[1]) > 12);
  });
  const nonUsCurrency = Boolean(
    data.currency && ['INR', 'GBP', 'EUR', 'AUD'].includes(data.currency.trim().toUpperCase())
  );
  const preferDayFirst = hasDayFirstSlash || nonUsCurrency;

  const parsedInv = parseFlexibleDate(data.invoice_date, preferDayFirst);
  if (parsedInv.error) {
    issues.push({
      field: 'invoice_date',
      severity: 'error',
      message: parsedInv.error,
    });
  } else if (parsedInv.date && parsedInv.date.getTime() > todayUtc.getTime()) {
    issues.push({
      field: 'invoice_date',
      severity: 'warning',
      message: `Invoice date (${parsedInv.date.toISOString().slice(0, 10)}) is in the future.`,
    });
  }

  const parsedDue = parseFlexibleDate(data.due_date, preferDayFirst);
  if (parsedDue.error) {
    issues.push({
      field: 'due_date',
      severity: 'error',
      message: parsedDue.error,
    });
  } else if (
    parsedInv.date &&
    parsedDue.date &&
    parsedDue.date.getTime() < parsedInv.date.getTime()
  ) {
    issues.push({
      field: 'due_date',
      severity: 'error',
      message: `Due date (${parsedDue.date.toISOString().slice(0, 10)}) is earlier than invoice date (${parsedInv.date.toISOString().slice(0, 10)}).`,
    });
  }

  // RULE 6: Confidence score (separate from pass/fail status)
  const trackedFields = [
    Boolean(data.vendor?.name),
    Boolean(data.vendor?.address),
    Boolean(data.invoice_number),
    Boolean(data.invoice_date),
    Boolean(data.due_date),
    Boolean(data.currency),
    Boolean(data.line_items && data.line_items.length > 0),
    data.subtotal !== null && data.subtotal !== undefined,
    data.tax !== null && data.tax !== undefined,
    data.total !== null && data.total !== undefined,
  ];
  const completeness =
    trackedFields.filter(Boolean).length / trackedFields.length;
  const confidence =
    aiConfidence !== null && Number.isFinite(aiConfidence)
      ? round2(0.55 * aiConfidence + 0.45 * completeness)
      : round2(completeness);

  const hasErrors = issues.some((i) => i.severity === 'error');
  const hasWarnings = issues.some((i) => i.severity === 'warning');

  let status: ValidationStatus;
  let is_valid: boolean;
  if (hasErrors) {
    status = 'FLAGGED';
    is_valid = false;
  } else if (hasWarnings || missing_fields.length > 0) {
    status = 'NEEDS_REVIEW';
    is_valid = false;
  } else {
    status = 'VERIFIED';
    is_valid = true;
  }

  return {
    is_valid,
    status,
    confidence,
    issues,
    missing_fields,
    summary: {
      calculated_subtotal,
      expected_total,
      extracted_total,
      total_difference,
      line_item_count: data.line_items?.length ?? 0,
    },
  };
}
