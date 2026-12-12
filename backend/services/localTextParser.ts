import type { ExtractedInvoiceData, InvoiceLineItem } from '../types/invoice.ts';

function parseNum(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[,$\u20AC\u00A3\u20B9\u00A5\s]/g, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : null;
}

function detectCurrency(text: string): string | null {
  const codeMatch = text.match(/\b(USD|EUR|GBP|INR|CAD|AUD|CHF|JPY|SGD|AED)\b/i);
  if (codeMatch) return codeMatch[1].toUpperCase();
  if (text.includes('₹') || /\bRs\.?\b/i.test(text)) return 'INR';
  if (text.includes('€')) return 'EUR';
  if (text.includes('£')) return 'GBP';
  if (text.includes('¥')) return 'JPY';
  if (text.includes('$')) return 'USD';
  return null;
}

function extractLabeledField(text: string, patterns: RegExp[]): string | null {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const val = m[1].trim();
      if (val && !/^not specified$/i.test(val) && !/^n\/a$/i.test(val)) {
        return val;
      }
    }
  }
  return null;
}

function extractLabeledAmount(text: string, patterns: RegExp[]): number | null {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const num = parseNum(m[1]);
      if (num !== null) return Math.abs(num);
    }
  }
  return null;
}

export function parseInvoiceTextLocally(rawText: string): ExtractedInvoiceData {
  const text = rawText.replace(/\r\n/g, '\n');
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const currency = detectCurrency(text);

  // Vendor name: explicit label or first meaningful header line
  let vendorName = extractLabeledField(text, [
    /(?:Vendor|Supplier|From|Company|Biller)\s*[:\-]\s*(.+)/i,
  ]);
  if (!vendorName) {
    for (const line of lines.slice(0, 8)) {
      if (
        /^(SYNTHETIC TEST DATA|TAX INVOICE|INVOICE|RECEIPT|BILL TO|SHIP TO|PAGE \d)/i.test(
          line
        )
      ) {
        continue;
      }
      if (/^(Invoice|Date|Due|Currency|Subtotal|Total)/i.test(line)) continue;
      if (line.length >= 3 && line.length <= 90) {
        vendorName = line.replace(/\s+(TAX INVOICE|RECEIPT|INVOICE)$/i, '').trim();
        break;
      }
    }
  }

  const vendorAddress = extractLabeledField(text, [
    /(?:Address|Vendor Address)\s*[:\-]\s*(.+)/i,
  ]);

  const invoiceNumber = extractLabeledField(text, [
    /Invoice\s*(?:Number|No\.?|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-\/_.]{1,35})/i,
    /Receipt\s*(?:Number|No\.?|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-\/_.]{1,35})/i,
    /#\s*([A-Z0-9]{2,}-[A-Z0-9\-]+)/i,
  ]);

  const datePattern =
    '(\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{1,2}[-/]\\d{1,2}[-/]\\d{4}|\\d{1,2}\\s+[A-Za-z]{3,9}\\s+\\d{4}|[A-Za-z]{3,9}\\s+\\d{1,2},?\\s+\\d{4})';

  const invoiceDate = extractLabeledField(text, [
    new RegExp(`Invoice\\s*Date\\s*[:\\-]?\\s*${datePattern}`, 'i'),
    new RegExp(`Issue\\s*Date\\s*[:\\-]?\\s*${datePattern}`, 'i'),
    new RegExp(`(?:^|\\n)\\s*Date\\s*[:\\-]?\\s*${datePattern}`, 'i'),
  ]);

  const dueDate = extractLabeledField(text, [
    new RegExp(`Due\\s*Date\\s*[:\\-]?\\s*${datePattern}`, 'i'),
    new RegExp(`Payment\\s*Due\\s*[:\\-]?\\s*${datePattern}`, 'i'),
  ]);

  const lineItems: InvoiceLineItem[] = [];

  for (const line of lines) {
    // Skip summary / header rows
    if (
      /^(Subtotal|Sub-total|Tax|VAT|GST|Discount|Additional|Shipping|Total|Grand Total|Amount Due|Balance Due|Description|BILL TO|Invoice|Due Date|Currency|Synthetic Sample)/i.test(
        line
      )
    ) {
      continue;
    }

    // Pattern 1: "1. Description | Qty: 2 | Unit Price: $10.00 | Amount: $20.00"
    const pipeMatch = line.match(
      /^(?:\d+[\.\)]\s*)?(.+?)\s*\|\s*Qty\s*[:\-]?\s*([\d.,]+)\s*\|\s*(?:Unit\s*Price|Rate|Price)\s*[:\-]?\s*(?:[A-Z]{3}\s*)?[$€£₹¥]?\s*([\d.,]+)\s*\|\s*(?:Amount|Total)\s*[:\-]?\s*(?:[A-Z]{3}\s*)?[$€£₹¥]?\s*([\d.,]+)/i
    );
    if (pipeMatch) {
      lineItems.push({
        description: pipeMatch[1].trim(),
        quantity: parseNum(pipeMatch[2]),
        unit_price: parseNum(pipeMatch[3]),
        amount: parseNum(pipeMatch[4]),
      });
      continue;
    }

    // Pattern 2: "Description x2 @ 10.00 = 20.00"
    const xMatch = line.match(
      /^(?:\d+[\.\)]\s*)?(.+?)\s+x\s*([\d.,]+)\s*@\s*(?:[A-Z]{3}\s*)?[$€£₹¥]?\s*([\d.,]+)\s*=\s*(?:[A-Z]{3}\s*)?[$€£₹¥]?\s*([\d.,]+)/i
    );
    if (xMatch) {
      lineItems.push({
        description: xMatch[1].trim(),
        quantity: parseNum(xMatch[2]),
        unit_price: parseNum(xMatch[3]),
        amount: parseNum(xMatch[4]),
      });
      continue;
    }

    // Pattern 3: Tabular PDF / text line ending with Qty, Unit Price, Amount
    // e.g. "Managed Kubernetes Cluster 1 USD 420.00 USD 420.00" or "Widgets 4 10.00 40.00"
    const tableMatch = line.match(
      /^(?:\d+[\.\)]\s*)?([A-Za-z][^\t]{2,80}?)\s{1,}([\d]+(?:\.[\d]+)?)\s+(?:[A-Z]{3}\s*|[$€£₹¥]\s*)?([\d,]+(?:\.[\d]+)?)\s+(?:[A-Z]{3}\s*|[$€£₹¥]\s*)?([\d,]+(?:\.[\d]+)?)$/
    );
    if (tableMatch) {
      lineItems.push({
        description: tableMatch[1].trim(),
        quantity: parseNum(tableMatch[2]),
        unit_price: parseNum(tableMatch[3]),
        amount: parseNum(tableMatch[4]),
      });
    }
  }

  const numPat = '(?:[A-Z]{3}\\s*|[$€£₹¥]\\s*|Rs\\.?\\s*)?(-?[\\d,]+(?:\\.\\d{1,4})?)';
  const subtotal = extractLabeledAmount(text, [
    new RegExp(`(?:Subtotal|Sub-total)\\s*[:\\-]?\\s*${numPat}`, 'i'),
  ]);
  const tax = extractLabeledAmount(text, [
    new RegExp(`(?:Tax\\s*(?:\\/\\s*VAT\\s*\\/\\s*GST)?|VAT|GST)(?:\\s*\\([^)]*\\))?\\s*[:\\-]?\\s*${numPat}`, 'i'),
  ]);
  const discount = extractLabeledAmount(text, [
    new RegExp(`Discount(?:\\s*\\([^)]*\\))?\\s*[:\\-]?\\s*-?\\s*${numPat}`, 'i'),
  ]);
  const additionalCharges = extractLabeledAmount(text, [
    new RegExp(`(?:Additional\\s*Charges|Shipping|Handling|Delivery|Service\\s*Fee)(?:\\s*\\([^)]*\\))?\\s*[:\\-]?\\s*${numPat}`, 'i'),
  ]);
  const total = extractLabeledAmount(text, [
    new RegExp(`(?:Grand\\s*Total|Total\\s*Due|Amount\\s*Due|Balance\\s*Due)\\s*[:\\-]?\\s*${numPat}`, 'i'),
    new RegExp(`(?:^|\\n)\\s*Total\\s*[:\\-]?\\s*${numPat}`, 'i'),
  ]);

  return {
    vendor: {
      name: vendorName,
      address: vendorAddress,
    },
    invoice_number: invoiceNumber,
    invoice_date: invoiceDate,
    due_date: dueDate,
    currency,
    line_items: lineItems,
    subtotal,
    tax,
    discount,
    additional_charges: additionalCharges,
    total,
  };
}
