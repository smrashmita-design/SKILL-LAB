import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  FilePlus2,
  FileSpreadsheet,
  FolderKanban,
  History,
  LayoutDashboard,
  Menu,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { invoiceApi } from '../services/api.ts';
import type { InvoiceRecord } from '../types/invoice.ts';
import { StatusIndicator } from '../components/StatusBadge.tsx';
import { getInvoiceId, getInvoiceReviewPath } from '../utils/invoiceId.ts';

const NAV_ITEMS = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard },
  { label: 'Extract Invoice', to: '/extract', icon: FilePlus2 },
  { label: 'Invoice History', to: '/history', icon: History },
  { label: 'Sample Invoices', to: '/samples', icon: FolderKanban },
  { label: 'Settings', to: '/settings', icon: Settings },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/extract': 'Extract Invoice',
  '/history': 'Invoice History',
  '/samples': 'Sample Invoices',
  '/settings': 'Settings',
};

export function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [attentionInvoices, setAttentionInvoices] = useState<InvoiceRecord[]>([]);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const pageTitle = location.pathname.startsWith('/invoices/')
    ? 'Invoice Review'
    : ROUTE_TITLES[location.pathname] ?? 'InvoiceIQ';

  useEffect(() => {
    setMobileMenuOpen(false);
    setAlertsOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    invoiceApi
      .listInvoices({ sortBy: 'createdAt', sortOrder: 'desc' })
      .then((records) => {
        if (!active) return;
        const needingAttention = records.filter(
          (r) =>
            r.processingStatus === 'FLAGGED' ||
            r.processingStatus === 'NEEDS_REVIEW'
        );
        setAttentionInvoices(needingAttention.slice(0, 6));
      })
      .catch(() => {
        // Ignore silent header poll error
      });
    return () => {
      active = false;
    };
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/30 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center text-white shadow-xs">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              InvoiceIQ
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.to === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-50/90 text-blue-700'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-blue-600' : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200">
          <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <ShieldCheck className="w-4 h-4 text-violet-600 shrink-0" />
              <span>6-Rule Audit Engine</span>
            </div>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Every extraction is verified independently for line math, subtotals, dates, and grand totals.
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="lg:hidden text-sm font-bold text-slate-900 whitespace-nowrap">
                InvoiceIQ
              </span>
              <span className="lg:hidden text-slate-300">/</span>
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/extract"
              className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Extract Invoice</span>
            </Link>

            {/* Notifications popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAlertsOpen((prev) => !prev)}
                className="relative p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                aria-label="Validation alerts"
              >
                <Bell className="w-5 h-5" />
                {attentionInvoices.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-600 ring-2 ring-white" />
                )}
              </button>

              {alertsOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">
                      Attention Required ({attentionInvoices.length})
                    </span>
                    <Link
                      to="/history"
                      className="text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      View all
                    </Link>
                  </div>
                  {attentionInvoices.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      No flagged or pending-review invoices right now.
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                      {attentionInvoices.map((inv, idx) => {
                        const invId = getInvoiceId(inv);
                        const reviewPath = getInvoiceReviewPath(inv);
                        return (
                          <li key={invId ?? `attention-${idx}`}>
                            <button
                              type="button"
                              onClick={() => {
                                if (!reviewPath) {
                                  console.error(
                                    '[AppLayout] Cannot open notification item without valid invoice ID:',
                                    inv
                                  );
                                  return;
                                }
                                navigate(reviewPath);
                              }}
                              className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900 truncate">
                                  {inv.extractedData.vendor?.name || inv.originalFilename}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                  {inv.validation.issues[0]?.message || 'Review requested'}
                                </p>
                              </div>
                              <StatusIndicator status={inv.processingStatus} compact />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* User Profile Avatar */}
            <Link
              to="/settings"
              className="flex items-center gap-2.5 pl-2 border-l border-slate-200 group"
              title="Finance Operations Lead · System Settings"
            >
              {!avatarFailed ? (
                <img
                  src="/src/assets/images/avatar_finance_lead_1797052681964.jpg"
                  alt="Finance Lead profile"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-8 h-8 rounded-full object-cover border border-slate-200"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center">
                  FL
                </div>
              )}
              <span className="hidden md:block text-xs font-medium text-slate-700 group-hover:text-slate-900 whitespace-nowrap">
                Finance Ops
              </span>
            </Link>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
