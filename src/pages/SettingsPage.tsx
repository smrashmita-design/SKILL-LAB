import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Database,
  Loader2,
  Server,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { extractApiErrorMessage, invoiceApi } from '../services/api.ts';
import type { SystemStatus } from '../types/invoice.ts';

const FIXED_SCHEMA_SAMPLE = `{
  "vendor": { "name": null, "address": null },
  "invoice_number": null,
  "invoice_date": null,
  "due_date": null,
  "currency": null,
  "line_items": [
    {
      "description": "Widgets",
      "quantity": 4,
      "unit_price": 10.00,
      "amount": 40.00
    }
  ],
  "subtotal": 40.00,
  "tax": 5.00,
  "discount": 0.00,
  "additional_charges": 0.00,
  "total": 45.00
}`;

export function SettingsPage() {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    invoiceApi
      .getSystemStatus()
      .then((data) => {
        if (!active) return;
        setStatus(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(extractApiErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 tracking-tight">
          System Configuration & Architecture
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Live runtime diagnostics for Gemini AI extraction, MongoDB persistence, and the FastAPI Pydantic validator.
        </p>
      </div>

      {loading ? (
        <div className="py-12 flex items-center text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600 mr-2" />
          <span>Checking runtime integrations...</span>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      ) : (
        status && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Gemini AI */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <Cpu className="w-5 h-5 text-blue-600" />
                {status.geminiConfigured ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Connected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
                    <XCircle className="w-3.5 h-3.5" />
                    Key Missing
                  </span>
                )}
              </div>
              <h3 className="text-sm font-semibold text-slate-900">
                Gemini AI + LangChain
              </h3>
              <p className="text-xs text-slate-500 font-mono-tabular">
                Model: {status.aiModel}
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Configured via server-side environment secret (`GEMINI_API_KEY`).
              </p>
            </div>

            {/* MongoDB */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <Database className="w-5 h-5 text-violet-600" />
                {status.database.connected ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    MongoDB Active
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Local Fallback
                  </span>
                )}
              </div>
              <h3 className="text-sm font-semibold text-slate-900">
                Database Storage
              </h3>
              <p className="text-xs text-slate-500 font-mono-tabular">
                Mode: {status.database.mode}
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Uses Mongoose with `MONGO_URI` when configured; persists locally to `/data/invoices.json` otherwise.
              </p>
            </div>

            {/* Python FastAPI */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <Server className="w-5 h-5 text-slate-700" />
                {status.pythonValidator.reachable ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    FastAPI Online
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Parity Engine
                  </span>
                )}
              </div>
              <h3 className="text-sm font-semibold text-slate-900">
                Pydantic Validation Service
              </h3>
              <p className="text-xs text-slate-500 font-mono-tabular truncate">
                {status.pythonValidator.url}
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Calls `POST /validate-invoice` when FastAPI is running; falls back to parity 6-rule TypeScript engine.
              </p>
            </div>
          </div>
        )
      )}

      {/* Rules & Schema Reference */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              6-Rule Validation Specification
            </h3>
          </div>
          <ul className="space-y-2.5 text-xs text-slate-600">
            <li>
              <strong className="text-slate-900">Rule 1 (Line Items):</strong> Verifies{' '}
              <code className="font-mono-tabular">quantity × unit_price = amount</code> (±0.01).
            </li>
            <li>
              <strong className="text-slate-900">Rule 2 (Subtotal):</strong> Sums all line-item amounts and compares with extracted subtotal.
            </li>
            <li>
              <strong className="text-slate-900">Rule 3 (Grand Total):</strong> Verifies{' '}
              <code className="font-mono-tabular">Subtotal + Tax − Discount + Charges = Total</code> (±0.01).
            </li>
            <li>
              <strong className="text-slate-900">Rule 4 (Missing Fields):</strong> Audits vendor name, invoice number, invoice date, line items, and total.
            </li>
            <li>
              <strong className="text-slate-900">Rule 5 (Dates):</strong> Checks calendar validity, flags future invoice dates, and rejects due dates earlier than invoice date.
            </li>
            <li>
              <strong className="text-slate-900">Rule 6 (Confidence):</strong> Computes completeness + model confidence independently from rule pass/fail status.
            </li>
          </ul>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Enforced Extraction JSON Schema
          </h3>
          <pre className="text-[11px] font-mono-tabular bg-slate-950 text-slate-100 rounded-lg p-4 overflow-x-auto leading-relaxed">
            {FIXED_SCHEMA_SAMPLE}
          </pre>
        </div>
      </div>
    </div>
  );
}
