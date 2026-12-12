import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpDown,
  Download,
  Eye,
  FilePlus2,
  Loader2,
  Search,
  Trash2,
} from 'lucide-react';
import { StatusIndicator } from '../components/StatusBadge.tsx';
import { extractApiErrorMessage, invoiceApi } from '../services/api.ts';
import type { InvoiceRecord, ValidationStatus } from '../types/invoice.ts';
import { formatMoney, formatShortDate } from '../utils/formatters.ts';
import { getInvoiceId, getInvoiceReviewPath } from '../utils/invoiceId.ts';

type StatusFilter = ValidationStatus | 'ALL';
type SortField = 'createdAt' | 'invoiceDate' | 'total' | 'vendor' | 'confidence';

export function HistoryPage() {
  const navigate = useNavigate();

  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sortBy, setSortBy] = useState<SortField>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const data = await invoiceApi.listInvoices({
        search: search.trim() || undefined,
        status: statusFilter,
        sortBy,
        sortOrder,
      });
      setInvoices(data);
      setError(null);
      setLoading(false);
    } catch (err) {
      console.error('[HistoryPage] Failed to load invoice history:', err);
      setError(extractApiErrorMessage(err));
      setLoading(false);
    }
  }, [search, statusFilter, sortBy, sortOrder]);

  useEffect(() => {
    const t = window.setTimeout(fetchInvoices, 180);
    return () => window.clearTimeout(t);
  }, [fetchInvoices]);

  function toggleSelect(id: string | null) {
    if (!id) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    const validIds = invoices
      .map((i) => getInvoiceId(i))
      .filter((id): id is string => Boolean(id));
    if (selectedIds.size === validIds.length && validIds.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(validIds));
    }
  }

  async function handleDelete(id: string | null) {
    if (!id) {
      console.error('[HistoryPage] Cannot delete invoice with missing ID.');
      setError('Cannot delete invoice: invalid record ID.');
      return;
    }
    setDeletingId(id);
    try {
      await invoiceApi.deleteInvoice(id);
      setInvoices((prev) => prev.filter((r) => getInvoiceId(r) !== id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setConfirmDeleteId(null);
    } catch (err) {
      console.error('[HistoryPage] Failed to delete invoice:', id, err);
      setError(extractApiErrorMessage(err));
    } finally {
      setDeletingId(null);
    }
  }

  const exportUrl =
    selectedIds.size > 0
      ? invoiceApi.getCsvExportUrl({ ids: Array.from(selectedIds) })
      : invoiceApi.getCsvExportUrl();

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Invoice History
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Search, filter, audit, edit, or export extracted invoices as CSV.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {invoices.length > 0 && (
            <a
              href={exportUrl}
              download
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {selectedIds.size > 0
                  ? `Export Selected (${selectedIds.size})`
                  : 'Export All CSV'}
              </span>
            </a>
          )}
          <Link
            to="/extract"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>New Extraction</span>
          </Link>
        </div>
      </div>

      {/* Filters & Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendor, invoice #, or filename..."
            className="w-full pl-9 pr-3.5 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'VERIFIED', 'NEEDS_REVIEW', 'FLAGGED'] as StatusFilter[]).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL'
                    ? 'All'
                    : st === 'VERIFIED'
                      ? 'Verified'
                      : st === 'NEEDS_REVIEW'
                        ? 'Needs Review'
                        : 'Flagged'}
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortField)}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:border-blue-500"
              aria-label="Sort field"
            >
              <option value="createdAt">Processing Date</option>
              <option value="invoiceDate">Invoice Date</option>
              <option value="total">Grand Total</option>
              <option value="vendor">Vendor Name</option>
              <option value="confidence">Confidence</option>
            </select>
            <button
              type="button"
              onClick={() => setSortOrder((o) => (o === 'desc' ? 'asc' : 'desc'))}
              className="p-2 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50"
              title={`Sort ${sortOrder === 'desc' ? 'descending' : 'ascending'}`}
            >
              <ArrowUpDown className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-16 flex items-center justify-center text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600 mr-2" />
            <span>Loading invoice records...</span>
          </div>
        ) : invoices.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <p className="text-sm font-semibold text-slate-900">No matching invoices found</p>
            <p className="mt-1 text-xs text-slate-500">
              Adjust your search or status filter, or extract a new invoice.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={selectedIds.size === invoices.length && invoices.length > 0}
                      onChange={toggleSelectAll}
                      aria-label="Select all invoices"
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                  </th>
                  <th className="py-3 px-3">Filename</th>
                  <th className="py-3 px-3">Vendor</th>
                  <th className="py-3 px-3">Invoice #</th>
                  <th className="py-3 px-3">Invoice Date</th>
                  <th className="py-3 px-3 text-right">Total</th>
                  <th className="py-3 px-3">Processed</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {invoices.map((inv, idx) => {
                  const invId = getInvoiceId(inv);
                  const reviewPath = getInvoiceReviewPath(inv);
                  return (
                    <tr key={invId ?? `history-${idx}`} className="hover:bg-slate-50/90 transition-colors">
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          disabled={!invId}
                          checked={invId ? selectedIds.has(invId) : false}
                          onChange={() => toggleSelect(invId)}
                          aria-label={`Select ${inv.originalFilename}`}
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => {
                            if (!reviewPath) {
                              console.error('[HistoryPage] Missing valid invoice ID:', inv);
                              setError('This invoice record is missing a valid ID and cannot be opened.');
                              return;
                            }
                            navigate(reviewPath);
                          }}
                          className="text-xs font-medium text-slate-900 hover:text-blue-600 truncate max-w-[180px] block text-left"
                        >
                          {inv.originalFilename}
                        </button>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700 truncate max-w-[180px]">
                        {inv.extractedData.vendor?.name || '—'}
                      </td>
                      <td className="py-3 px-3 font-mono-tabular text-xs text-slate-700">
                        {inv.extractedData.invoice_number || '—'}
                      </td>
                      <td className="py-3 px-3 font-mono-tabular text-xs text-slate-600">
                        {formatShortDate(inv.extractedData.invoice_date)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono-tabular text-xs font-semibold text-slate-900">
                        {formatMoney(inv.extractedData.total, inv.extractedData.currency)}
                      </td>
                      <td className="py-3 px-3 font-mono-tabular text-xs text-slate-500">
                        {formatShortDate(inv.createdAt)}
                      </td>
                      <td className="py-3 px-3">
                        <StatusIndicator status={inv.processingStatus} compact />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {reviewPath && (
                            <Link
                              to={reviewPath}
                              className="p-1.5 rounded-md text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                              title="View & Edit Invoice"
                            >
                              <Eye className="w-4 h-4" />
                            </Link>
                          )}
                          {invId && (
                            <a
                              href={invoiceApi.getCsvExportUrl({ id: invId })}
                              download
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                              title="Export CSV"
                            >
                              <Download className="w-4 h-4" />
                            </a>
                          )}
                          {invId && confirmDeleteId === invId ? (
                            <div className="inline-flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                disabled={deletingId === invId}
                                onClick={() => handleDelete(invId)}
                                className="px-2 py-1 rounded text-[11px] font-semibold bg-rose-600 text-white hover:bg-rose-700"
                              >
                                {deletingId === invId ? '...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded text-[11px] font-medium bg-slate-100 text-slate-700 hover:bg-slate-200"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={!invId}
                              onClick={() => invId && setConfirmDeleteId(invId)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors disabled:opacity-40"
                              title="Delete Invoice"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
