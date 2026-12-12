import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FilePlus2,
  FileText,
  FolderKanban,
  Gauge,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StatusIndicator } from '../components/StatusBadge.tsx';
import { extractApiErrorMessage, invoiceApi } from '../services/api.ts';
import type { DashboardStats } from '../types/invoice.ts';
import { formatConfidence, formatMoney, formatShortDate } from '../utils/formatters.ts';
import { getInvoiceId, getInvoiceReviewPath } from '../utils/invoiceId.ts';

const STATUS_CHART_COLORS: Record<string, string> = {
  VERIFIED: '#16A34A',
  NEEDS_REVIEW: '#D97706',
  FLAGGED: '#DC2626',
};

export function DashboardPage() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    invoiceApi
      .getDashboardStats()
      .then((data) => {
        if (!active) return;
        setStats(data);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(extractApiErrorMessage(err));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-white border border-slate-200 p-5" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 rounded-xl bg-white border border-slate-200" />
          <div className="h-80 rounded-xl bg-white border border-slate-200" />
        </div>
        <div className="h-72 rounded-xl bg-white border border-slate-200" />
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
        <h2 className="text-base font-semibold">Unable to load dashboard metrics</h2>
        <p className="mt-1 text-sm text-rose-700">{error || 'Dashboard data is unavailable.'}</p>
      </div>
    );
  }

  const s = stats;

  return (
    <div className="space-y-6">
      {/* Header row with quick action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Operations Overview
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Live extraction volume, rule-based audit outcomes, and recent documents from your database.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/samples"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <FolderKanban className="w-4 h-4 text-violet-600" />
            <span>Try 15 Sample PDFs</span>
          </Link>
          <Link
            to="/extract"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>Extract Invoice</span>
          </Link>
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Invoices Processed</span>
            <FileText className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900 font-mono-tabular">
            {s.totalInvoices}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Stored in active ledger</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Successfully Validated</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900 font-mono-tabular">
            {s.verifiedInvoices}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {s.totalInvoices > 0
              ? `${Math.round((s.verifiedInvoices / s.totalInvoices) * 100)}% pass rate`
              : 'All 6 math & date rules passed'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Invoices Requiring Review</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900 font-mono-tabular">
            {s.reviewRequiredInvoices}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            <span className="font-mono-tabular">{s.flaggedInvoices}</span> flagged ·{' '}
            <span className="font-mono-tabular">{s.needsReviewInvoices}</span> needs review
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Average Confidence</span>
            <Gauge className="w-4 h-4 text-violet-600" />
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900 font-mono-tabular">
            {formatConfidence(s.averageConfidence)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">Combined AI & completeness score</p>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Invoice Processing Activity (7 Days)
              </h3>
              <p className="text-xs text-slate-500">
                Daily verified vs flagged/review volume
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer
              width="100%"
              height="100%"
              minWidth={0}
              initialDimension={{ width: 520, height: 256 }}
            >
              <AreaChart data={s.activitySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="verifiedFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="flaggedFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#7C3AED" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#7C3AED" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="verified"
                  name="Verified"
                  stroke="#2563EB"
                  strokeWidth={2}
                  fill="url(#verifiedFill)"
                />
                <Area
                  type="monotone"
                  dataKey="flagged"
                  name="Flagged / Review"
                  stroke="#7C3AED"
                  strokeWidth={2}
                  fill="url(#flaggedFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Verified vs Flagged Breakdown
            </h3>
            <p className="text-xs text-slate-500">
              Distribution by validation status
            </p>
          </div>
          <div className="h-52 w-full mt-4 flex-1">
            <ResponsiveContainer
              width="100%"
              height="100%"
              minWidth={0}
              initialDimension={{ width: 320, height: 208 }}
            >
              <BarChart data={s.statusDistribution} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="value" name="Invoices" radius={[6, 6, 0, 0]} maxBarSize={44}>
                  {s.statusDistribution.map((entry) => (
                    <Cell
                      key={entry.status}
                      fill={STATUS_CHART_COLORS[entry.status] || '#2563EB'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Invoices Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Recent Invoices</h3>
            <p className="text-xs text-slate-500">
              Click any invoice to inspect side-by-side and edit extracted line items.
            </p>
          </div>
          <Link
            to="/history"
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap"
          >
            <span>View all history</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {s.recentInvoices.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <FileText className="w-10 h-10 text-slate-300 mx-auto" />
            <h4 className="mt-3 text-sm font-semibold text-slate-900">
              No invoices extracted yet
            </h4>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Upload a PDF or image invoice, paste raw invoice text, or run one of the 15 synthetic sample invoices to see real metrics here.
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <Link
                to="/extract"
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors"
              >
                Upload First Invoice
              </Link>
              <Link
                to="/samples"
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
              >
                Explore 15 Samples
              </Link>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-5">Vendor</th>
                  <th className="py-2.5 px-4">Invoice #</th>
                  <th className="py-2.5 px-4">Invoice Date</th>
                  <th className="py-2.5 px-4 text-right">Total</th>
                  <th className="py-2.5 px-4 text-right">Confidence</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {s.recentInvoices.map((inv, idx) => {
                  const invId = getInvoiceId(inv);
                  const reviewPath = getInvoiceReviewPath(inv);
                  return (
                    <tr
                      key={invId ?? `recent-${idx}`}
                      onClick={() => {
                        if (!reviewPath) {
                          console.error(
                            '[DashboardPage] Missing valid invoice ID for Recent Invoice row:',
                            inv
                          );
                          return;
                        }
                        navigate(reviewPath);
                      }}
                      className={`${
                        reviewPath ? 'hover:bg-slate-50/90 cursor-pointer' : 'opacity-70'
                      } transition-colors`}
                    >
                      <td className="py-3 px-5">
                        <div className="font-medium text-slate-900 truncate max-w-[220px]">
                          {inv.extractedData.vendor?.name || 'Unknown Vendor'}
                        </div>
                        <div className="text-xs text-slate-500 truncate max-w-[220px]">
                          {inv.originalFilename}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700">
                        {inv.extractedData.invoice_number || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600">
                        {formatShortDate(inv.extractedData.invoice_date)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-xs font-semibold text-slate-900">
                        {formatMoney(inv.extractedData.total, inv.extractedData.currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-xs text-slate-600">
                        {formatConfidence(inv.confidenceScore)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={inv.processingStatus} compact />
                      </td>
                      <td className="py-3 px-5 text-right">
                        {reviewPath ? (
                          <Link
                            to={reviewPath}
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                          >
                            Review
                          </Link>
                        ) : (
                          <span className="text-xs text-slate-400">Unavailable</span>
                        )}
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
