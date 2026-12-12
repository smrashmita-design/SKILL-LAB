import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PdfDocumentPreview } from '../components/PdfDocumentPreview.tsx';
import { StatusIndicator } from '../components/StatusBadge.tsx';
import { extractApiErrorMessage, invoiceApi } from '../services/api.ts';
import type {
  ExtractedInvoiceData,
  InvoiceLineItem,
  InvoiceRecord,
} from '../types/invoice.ts';
import { formatConfidence, formatFileSize, formatMoney } from '../utils/formatters.ts';
import { getInvoiceId, isStaticSampleId, isValidInvoiceId } from '../utils/invoiceId.ts';

function parseNumOrNull(val: string): number | null {
  const trimmed = val.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

export function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [record, setRecord] = useState<InvoiceRecord | null>(null);
  const [form, setForm] = useState<ExtractedInvoiceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [revalidating, setRevalidating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (!id || !isValidInvoiceId(id)) {
      setRecord(null);
      setForm(null);
      setLoading(false);

      if (isStaticSampleId(id)) {
        console.error(
          '[ReviewPage] Static sample template ID opened directly without extraction:',
          id
        );
        setError(
          `Sample template "${id}" is not a saved invoice record yet. Run Extract or Validate in Sample Invoices first.`
        );
      } else {
        console.error('[ReviewPage] Missing or invalid invoice ID in route:', id);
        setError(
          'Invalid or missing invoice ID in URL. Please select a valid invoice from Dashboard or Invoice History.'
        );
      }
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    invoiceApi
      .getInvoice(id)
      .then((data) => {
        if (!active) return;
        setRecord(data);
        setForm(structuredClone(data.extractedData));
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        console.error('[ReviewPage] Failed to load invoice record:', id, err);
        setRecord(null);
        setForm(null);
        setError(extractApiErrorMessage(err));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  function updateField<K extends keyof ExtractedInvoiceData>(
    key: K,
    value: ExtractedInvoiceData[K]
  ) {
    if (!form) return;
    setForm({ ...form, [key]: value });
  }

  function updateVendor(key: 'name' | 'address', value: string) {
    if (!form) return;
    setForm({
      ...form,
      vendor: {
        ...form.vendor,
        [key]: value.trim() === '' ? null : value,
      },
    });
  }

  function updateLineItem(
    index: number,
    key: keyof InvoiceLineItem,
    rawValue: string
  ) {
    if (!form) return;
    const next = [...form.line_items];
    const current = { ...next[index] };
    if (key === 'description') {
      current.description = rawValue;
    } else {
      current[key] = parseNumOrNull(rawValue);
    }
    next[index] = current;
    setForm({ ...form, line_items: next });
  }

  function addLineItem() {
    if (!form) return;
    setForm({
      ...form,
      line_items: [
        ...form.line_items,
        { description: '', quantity: 1, unit_price: 0, amount: 0 },
      ],
    });
  }

  function removeLineItem(index: number) {
    if (!form) return;
    setForm({
      ...form,
      line_items: form.line_items.filter((_, idx) => idx !== index),
    });
  }

  function autoRecalculateTotals() {
    if (!form) return;
    const updatedItems = form.line_items.map((item) => {
      if (item.quantity !== null && item.unit_price !== null) {
        return {
          ...item,
          amount: Math.round(item.quantity * item.unit_price * 100) / 100,
        };
      }
      return item;
    });
    const subtotal =
      Math.round(
        updatedItems.reduce((acc, item) => acc + (item.amount ?? 0), 0) * 100
      ) / 100;
    const total =
      Math.round(
        (subtotal +
          (form.tax ?? 0) -
          (form.discount ?? 0) +
          (form.additional_charges ?? 0)) *
          100
      ) / 100;

    setForm({
      ...form,
      line_items: updatedItems,
      subtotal,
      total,
    });
    setNotice('Recalculated line-item amounts, subtotal, and grand total. Click Revalidate to update status.');
  }

  async function handleSave() {
    const targetId = getInvoiceId(record) ?? (id && isValidInvoiceId(id) ? id : null);
    if (!targetId || !form) {
      console.error('[ReviewPage] Cannot save invoice without valid ID:', id);
      setError('Cannot save changes: missing valid invoice ID.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await invoiceApi.updateInvoice(targetId, form);
      setRecord(updated);
      setForm(structuredClone(updated.extractedData));
      setNotice('Changes saved and validation updated.');
    } catch (err) {
      console.error('[ReviewPage] Failed to save invoice:', targetId, err);
      setError(extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleRevalidate() {
    const targetId = getInvoiceId(record) ?? (id && isValidInvoiceId(id) ? id : null);
    if (!targetId || !form) {
      console.error('[ReviewPage] Cannot revalidate invoice without valid ID:', id);
      setError('Cannot revalidate: missing valid invoice ID.');
      return;
    }
    setRevalidating(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await invoiceApi.revalidateInvoice(targetId, form);
      setRecord(updated);
      setForm(structuredClone(updated.extractedData));
      setNotice(`Validation complete: status is now ${updated.validation.status}.`);
    } catch (err) {
      console.error('[ReviewPage] Failed to revalidate invoice:', targetId, err);
      setError(extractApiErrorMessage(err));
    } finally {
      setRevalidating(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
        <span className="ml-2 text-sm text-slate-600">Loading invoice review workspace...</span>
      </div>
    );
  }

  if ((error && !record) || !record || !form) {
    const isSampleUrl = isStaticSampleId(id);
    const isInvalidUrl = !id || !isValidInvoiceId(id);
    return (
      <div className="max-w-xl mx-auto rounded-xl border border-rose-200 bg-rose-50 p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-rose-900">
            {isSampleUrl
              ? 'Sample template not yet extracted'
              : isInvalidUrl
                ? 'Invalid invoice URL'
                : 'Invoice not found'}
          </h2>
          <p className="text-sm text-rose-700">
            {error || 'The requested invoice record could not be loaded from the database.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 pt-1">
          <Link
            to="/history"
            className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600 hover:text-blue-700"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Invoice History</span>
          </Link>
          <Link
            to="/"
            className="text-sm font-medium text-slate-700 hover:text-slate-900"
          >
            Dashboard
          </Link>
          {isSampleUrl && (
            <Link
              to="/samples"
              className="text-sm font-semibold text-violet-700 hover:text-violet-800"
            >
              Open Sample Invoices
            </Link>
          )}
        </div>
      </div>
    );
  }

  const resolvedRecordId = getInvoiceId(record);

  const val = record.validation;
  const isPdf = record.mimeType === 'application/pdf';
  const isImage = record.mimeType.startsWith('image/');

  const liveLineSum =
    Math.round(
      form.line_items.reduce((acc, i) => acc + (i.amount ?? 0), 0) * 100
    ) / 100;
  const liveSubtotalBase = form.subtotal !== null ? form.subtotal : liveLineSum;
  const liveExpectedTotal =
    Math.round(
      (liveSubtotalBase +
        (form.tax ?? 0) -
        (form.discount ?? 0) +
        (form.additional_charges ?? 0)) *
        100
    ) / 100;

  const statusTone =
    val.status === 'VERIFIED'
      ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950'
      : val.status === 'FLAGGED'
        ? 'border-rose-200 bg-rose-50/80 text-rose-950'
        : 'border-amber-200 bg-amber-50/80 text-amber-950';

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white border border-slate-200 rounded-xl px-5 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/history')}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            aria-label="Back to history"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-base font-bold text-slate-900 truncate">
                {form.vendor?.name || record.originalFilename}
              </h2>
              <StatusIndicator status={val.status} />
            </div>
            <p className="text-xs text-slate-500 font-mono-tabular truncate mt-0.5">
              {record.originalFilename} · Confidence {formatConfidence(val.confidence)} · Engine:{' '}
              {record.validationSource === 'python-fastapi' ? 'FastAPI Pydantic' : 'Rule Validator'}
              {record.isSyntheticSample ? ' · Synthetic Test Data' : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={autoRecalculateTotals}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors whitespace-nowrap"
            title="Recalculate line amounts, subtotal, and expected grand total from unit prices"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Auto-Fix Totals</span>
          </button>

          <button
            type="button"
            onClick={handleRevalidate}
            disabled={revalidating || saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-violet-700 bg-violet-50 border border-violet-200 hover:bg-violet-100 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {revalidating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5" />
            )}
            <span>Revalidate</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || revalidating}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>Save Changes</span>
          </button>

          {resolvedRecordId && (
            <a
              href={invoiceApi.getCsvExportUrl({ id: resolvedRecordId })}
              download
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </a>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs sm:text-sm text-blue-900">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-900">
          {error}
        </div>
      )}

      {/* Side-by-Side Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT SIDE: Original Document Viewer */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden lg:sticky lg:top-20">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {record.originalFilename}
              </p>
              <p className="text-[11px] text-slate-500 font-mono-tabular">
                {formatFileSize(record.fileSize)} · {record.sourceType.toUpperCase()}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.15) * 100) / 100))}
                className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/70"
                title="Zoom out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono-tabular text-slate-600 w-11 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.2, Math.round((z + 0.15) * 100) / 100))}
                className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/70"
                title="Zoom in"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              {record.fileUrl && (
                <a
                  href={record.fileUrl}
                  download={record.originalFilename}
                  className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/70"
                  title="Download original file"
                >
                  <Download className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>

          {record.fileUrl && isPdf ? (
            <PdfDocumentPreview
              url={record.fileUrl}
              filename={record.originalFilename}
              zoom={zoom}
              fallbackText={record.rawText}
              className="h-[660px]"
            />
          ) : (
            <div className="bg-slate-100 h-[660px] overflow-auto">
              {record.fileUrl && isImage ? (
                <div className="p-4 flex justify-center items-start min-h-full">
                  <img
                    src={record.fileUrl}
                    alt={record.originalFilename}
                    style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
                    className="max-w-full rounded-lg shadow-sm transition-transform duration-150"
                  />
                </div>
              ) : (
                <div className="p-5">
                  <p className="text-xs font-semibold text-slate-500 mb-2">
                    Original Document Text ({record.mimeType})
                  </p>
                  <pre
                    style={{ fontSize: `${Math.round(13 * zoom)}px` }}
                    className="whitespace-pre-wrap font-mono-tabular text-slate-800 bg-white border border-slate-200 rounded-lg p-4 leading-relaxed"
                  >
                    {record.rawText || 'No raw document preview available.'}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT SIDE: Validation Alerts + Editable Extracted Fields */}
        <div className="lg:col-span-7 space-y-5">
          {/* Validation Status & Issues Card */}
          <div className={`rounded-xl border p-5 space-y-3 ${statusTone}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {val.status === 'VERIFIED' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                ) : val.status === 'FLAGGED' ? (
                  <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                )}
                <div>
                  <h3 className="text-sm font-bold">
                    {val.status === 'VERIFIED'
                      ? 'All Validation Rules Passed'
                      : val.status === 'FLAGGED'
                        ? 'Validation Discrepancies Detected'
                        : 'Manual Review Recommended'}
                  </h3>
                  <p className="text-xs opacity-80">
                    Expected total:{' '}
                    <span className="font-mono-tabular font-semibold">
                      {formatMoney(val.summary.expected_total, form.currency)}
                    </span>{' '}
                    · Extracted total:{' '}
                    <span className="font-mono-tabular font-semibold">
                      {formatMoney(val.summary.extracted_total, form.currency)}
                    </span>
                    {val.summary.total_difference !== null &&
                      Math.abs(val.summary.total_difference) > 0.01 && (
                        <>
                          {' '}
                          · Difference:{' '}
                          <span className="font-mono-tabular font-bold">
                            {val.summary.total_difference >= 0 ? '+' : ''}
                            {val.summary.total_difference.toFixed(2)}
                          </span>
                        </>
                      )}
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono-tabular font-semibold">
                Confidence: {formatConfidence(val.confidence)}
              </span>
            </div>

            {val.issues.length > 0 && (
              <ul className="space-y-2 pt-2 border-t border-black/10">
                {val.issues.map((issue, i) => (
                  <li key={`${issue.field}-${i}`} className="flex items-start gap-2 text-xs">
                    {issue.severity === 'error' ? (
                      <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <span className="font-mono-tabular font-semibold">{issue.field}:</span>{' '}
                      <span>{issue.message}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Editable Header & Vendor Fields */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Vendor & Invoice Metadata
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Vendor Name
                </label>
                <input
                  type="text"
                  value={form.vendor?.name ?? ''}
                  onChange={(e) => updateVendor('name', e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Invoice Number
                </label>
                <input
                  type="text"
                  value={form.invoice_number ?? ''}
                  onChange={(e) =>
                    updateField('invoice_number', e.target.value.trim() || null)
                  }
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Vendor Address
                </label>
                <input
                  type="text"
                  value={form.vendor?.address ?? ''}
                  onChange={(e) => updateVendor('address', e.target.value)}
                  placeholder="Optional vendor street address"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Invoice Date
                </label>
                <input
                  type="text"
                  value={form.invoice_date ?? ''}
                  onChange={(e) =>
                    updateField('invoice_date', e.target.value.trim() || null)
                  }
                  placeholder="YYYY-MM-DD"
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Due Date
                </label>
                <input
                  type="text"
                  value={form.due_date ?? ''}
                  onChange={(e) =>
                    updateField('due_date', e.target.value.trim() || null)
                  }
                  placeholder="YYYY-MM-DD"
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Currency
                </label>
                <input
                  type="text"
                  value={form.currency ?? ''}
                  onChange={(e) =>
                    updateField('currency', e.target.value.trim() || null)
                  }
                  placeholder="USD, EUR, INR..."
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Editable Line Items */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Line Items ({form.line_items.length})
              </h3>
              <button
                type="button"
                onClick={addLineItem}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Line Item</span>
              </button>
            </div>

            {form.line_items.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                No line items extracted. Click &ldquo;Add Line Item&rdquo; to insert one manually.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="py-2 pr-3">Description</th>
                      <th className="py-2 px-2 w-20 text-right">Qty</th>
                      <th className="py-2 px-2 w-28 text-right">Unit Price</th>
                      <th className="py-2 px-2 w-28 text-right">Amount</th>
                      <th className="py-2 pl-2 w-10" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {form.line_items.map((item, idx) => {
                      const hasMathError =
                        item.quantity !== null &&
                        item.unit_price !== null &&
                        item.amount !== null &&
                        Math.abs(item.quantity * item.unit_price - item.amount) > 0.01;
                      return (
                        <tr key={idx}>
                          <td className="py-2.5 pr-3">
                            <input
                              type="text"
                              value={item.description ?? ''}
                              onChange={(e) =>
                                updateLineItem(idx, 'description', e.target.value)
                              }
                              className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 focus:outline-none focus:border-blue-500"
                            />
                          </td>
                          <td className="py-2.5 px-2">
                            <input
                              type="number"
                              step="any"
                              value={item.quantity ?? ''}
                              onChange={(e) =>
                                updateLineItem(idx, 'quantity', e.target.value)
                              }
                              className="w-full px-2 py-1.5 text-xs text-right font-mono-tabular rounded-md border border-slate-200 focus:outline-none focus:border-blue-500"
                            />
                          </td>
                          <td className="py-2.5 px-2">
                            <input
                              type="number"
                              step="any"
                              value={item.unit_price ?? ''}
                              onChange={(e) =>
                                updateLineItem(idx, 'unit_price', e.target.value)
                              }
                              className="w-full px-2 py-1.5 text-xs text-right font-mono-tabular rounded-md border border-slate-200 focus:outline-none focus:border-blue-500"
                            />
                          </td>
                          <td className="py-2.5 px-2">
                            <input
                              type="number"
                              step="any"
                              value={item.amount ?? ''}
                              onChange={(e) =>
                                updateLineItem(idx, 'amount', e.target.value)
                              }
                              className={`w-full px-2 py-1.5 text-xs text-right font-mono-tabular rounded-md border focus:outline-none ${
                                hasMathError
                                  ? 'border-rose-400 bg-rose-50 text-rose-900'
                                  : 'border-slate-200 focus:border-blue-500'
                              }`}
                            />
                          </td>
                          <td className="py-2.5 pl-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeLineItem(idx)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                              aria-label={`Remove line item ${idx + 1}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Editable Totals & Live Audit Math */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Financial Totals
              </h3>
              <span className="text-xs font-mono-tabular text-slate-500">
                Calculated line sum: {formatMoney(liveLineSum, form.currency)} · Expected grand total:{' '}
                <strong className="text-slate-900">
                  {formatMoney(liveExpectedTotal, form.currency)}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Subtotal
                </label>
                <input
                  type="number"
                  step="any"
                  value={form.subtotal ?? ''}
                  onChange={(e) => updateField('subtotal', parseNumOrNull(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Tax
                </label>
                <input
                  type="number"
                  step="any"
                  value={form.tax ?? ''}
                  onChange={(e) => updateField('tax', parseNumOrNull(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Discount
                </label>
                <input
                  type="number"
                  step="any"
                  value={form.discount ?? ''}
                  onChange={(e) => updateField('discount', parseNumOrNull(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Add. Charges
                </label>
                <input
                  type="number"
                  step="any"
                  value={form.additional_charges ?? ''}
                  onChange={(e) =>
                    updateField('additional_charges', parseNumOrNull(e.target.value))
                  }
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-200 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-900 mb-1">
                  Grand Total
                </label>
                <input
                  type="number"
                  step="any"
                  value={form.total ?? ''}
                  onChange={(e) => updateField('total', parseNumOrNull(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-bold font-mono-tabular rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
