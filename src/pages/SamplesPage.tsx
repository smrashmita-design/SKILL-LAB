import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Eye,
  FileCheck2,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { PdfDocumentPreview } from '../components/PdfDocumentPreview.tsx';
import { StatusIndicator } from '../components/StatusBadge.tsx';
import { extractApiErrorMessage, invoiceApi } from '../services/api.ts';
import type { InvoiceRecord, SampleInvoiceMeta } from '../types/invoice.ts';
import { getInvoiceReviewPath } from '../utils/invoiceId.ts';

type FilterMode = 'ALL' | 'CLEAN' | 'DISCREPANCY';

export function SamplesPage() {
  const navigate = useNavigate();

  const [samples, setSamples] = useState<SampleInvoiceMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterMode>('ALL');

  const [previewSample, setPreviewSample] = useState<SampleInvoiceMeta | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [lastFailedSample, setLastFailedSample] = useState<SampleInvoiceMeta | null>(null);
  const [extractedResults, setExtractedResults] = useState<Record<string, InvoiceRecord>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    invoiceApi
      .listSamples()
      .then((list) => {
        if (!active) return;
        setSamples(list);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        console.error('[SamplesPage] Failed to list sample invoices:', err);
        setError(extractApiErrorMessage(err));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleRunPipeline(
    sample: SampleInvoiceMeta,
    navigateOnFinish: boolean
  ) {
    setError(null);
    setLastFailedSample(null);
    setProcessingId(sample.id);
    try {
      const record = await invoiceApi.extractSample(sample.id);
      const reviewPath = getInvoiceReviewPath(record);
      if (!reviewPath) {
        console.error('[SamplesPage] Extracted sample missing valid database ID:', record);
        setError('Sample invoice was processed, but failed to return a valid database ID.');
        setProcessingId(null);
        return;
      }
      setExtractedResults((prev) => ({ ...prev, [sample.id]: record }));
      setProcessingId(null);
      if (navigateOnFinish) {
        navigate(reviewPath);
      }
    } catch (err) {
      console.error('[SamplesPage] Sample extraction failed:', sample.id, err);
      setError(extractApiErrorMessage(err));
      setLastFailedSample(sample);
      setProcessingId(null);
    }
  }

  async function handleDemoMode(sample: SampleInvoiceMeta) {
    setError(null);
    setProcessingId(sample.id);
    try {
      const record = await invoiceApi.loadSampleDemo(sample.id);
      const reviewPath = getInvoiceReviewPath(record);
      if (!reviewPath) {
        console.error('[SamplesPage] Demo sample record missing valid database ID:', record);
        setError('Demo sample could not be saved with a valid database ID.');
        setProcessingId(null);
        return;
      }
      setExtractedResults((prev) => ({ ...prev, [sample.id]: record }));
      setLastFailedSample(null);
      setProcessingId(null);
      navigate(reviewPath);
    } catch (err) {
      console.error('[SamplesPage] Demo mode sample load failed:', sample.id, err);
      setError(extractApiErrorMessage(err));
      setProcessingId(null);
    }
  }

  const filteredSamples = samples.filter((s) => {
    if (filter === 'CLEAN') return s.expectedOutcome === 'VERIFIED';
    if (filter === 'DISCREPANCY') return s.expectedOutcome !== 'VERIFIED';
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Synthetic Sample Invoices (15)
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Generated synthetic PDF invoices with diverse templates, currencies, date formats, and intentional arithmetic errors. All samples run through the real Gemini + LangChain extraction and rule-based validation pipeline.
          </p>
        </div>

        <div className="inline-flex p-1 bg-slate-200/70 rounded-lg shrink-0 self-start">
          <button
            type="button"
            onClick={() => setFilter('ALL')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              filter === 'ALL'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({samples.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('CLEAN')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              filter === 'CLEAN'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Valid Cases ({samples.filter((s) => s.expectedOutcome === 'VERIFIED').length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('DISCREPANCY')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              filter === 'DISCREPANCY'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Discrepancy Cases ({samples.filter((s) => s.expectedOutcome !== 'VERIFIED').length})
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="text-sm text-rose-900">
              <p className="font-semibold">Gemini Extraction Unavailable</p>
              <p className="text-xs sm:text-sm text-rose-700 mt-0.5">{error}</p>
            </div>
          </div>
          {lastFailedSample && (
            <button
              type="button"
              onClick={() => handleDemoMode(lastFailedSample)}
              disabled={processingId !== null}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-amber-900 bg-amber-100 border border-amber-300 hover:bg-amber-200 transition-colors whitespace-nowrap shrink-0"
            >
              Open in Demo Mode (Simulated Extraction)
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="py-16 flex items-center justify-center text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600 mr-2" />
          <span>Loading synthetic sample PDFs...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredSamples.map((sample) => {
            const busy = processingId === sample.id;
            const extracted = extractedResults[sample.id];
            return (
              <div
                key={sample.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-mono-tabular text-slate-500">
                      Synthetic Test Data · {sample.templateStyle}
                    </span>
                    <StatusIndicator status={sample.expectedOutcome} compact />
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {sample.vendorName}
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">{sample.title}</p>
                  </div>

                  <p className="text-xs text-slate-500 leading-relaxed">
                    {sample.scenarioNote}
                  </p>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-mono-tabular">
                      Date: {sample.dateFormatSample}
                    </span>
                    <span className="font-mono-tabular font-semibold text-slate-900">
                      {sample.totalDisplay}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  {extracted && getInvoiceReviewPath(extracted) && (
                    <button
                      type="button"
                      onClick={() => {
                        const reviewPath = getInvoiceReviewPath(extracted);
                        if (!reviewPath) {
                          console.error(
                            '[SamplesPage] Saved sample record missing valid ID:',
                            extracted
                          );
                          setError('Extracted record is missing a valid database ID.');
                          return;
                        }
                        navigate(reviewPath);
                      }}
                      className="w-full py-2 px-3 rounded-lg text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition-colors flex items-center justify-center gap-1.5"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      <span>
                        Extracted ({extracted.validation.status}) — Open Review Workspace
                      </span>
                    </button>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewSample(sample)}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy || processingId !== null}
                      onClick={() => handleRunPipeline(sample, false)}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {busy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>Extract</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy || processingId !== null}
                      onClick={() => handleRunPipeline(sample, true)}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {busy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      )}
                      <span>Validate</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* PDF Preview Modal */}
      {previewSample && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setPreviewSample(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-4xl w-full overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">
                  {previewSample.vendorName} — {previewSample.filename}
                </p>
                <p className="text-xs text-slate-500">
                  Synthetic Test Data · {previewSample.scenarioNote}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = previewSample;
                    setPreviewSample(null);
                    handleRunPipeline(target, true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Extract & Validate</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewSample(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                  aria-label="Close preview"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <PdfDocumentPreview
              url={`/api/samples/${encodeURIComponent(previewSample.id)}/file`}
              filename={previewSample.filename}
              className="h-[75vh]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
