import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ClipboardPaste,
  FileCheck2,
  FileText,
  Loader2,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { PdfDocumentPreview } from '../components/PdfDocumentPreview.tsx';
import { extractApiErrorMessage, invoiceApi } from '../services/api.ts';
import { formatFileSize } from '../utils/formatters.ts';
import { getInvoiceReviewPath } from '../utils/invoiceId.ts';

const SAMPLE_INVOICE_TEXT = `NORTHBRIDGE CLOUD & INFRASTRUCTURE LTD.
420 Westlake Ave N, Seattle, WA 98109

INVOICE #NB-2026-4418
Invoice Date: 2026-02-19
Due Date: 2026-03-21
Currency: USD

Bill To: Crestline Retail Group

Line Items:
1. Dedicated PostgreSQL Cluster (Primary + Replica) | Qty: 1 | Unit Price: $640.00 | Amount: $640.00
2. Edge CDN Traffic (TB) | Qty: 18 | Unit Price: $14.50 | Amount: $261.00
3. Automated Daily Snapshot Storage | Qty: 4 | Unit Price: $25.00 | Amount: $100.00

Subtotal: $1,001.00
Tax (8.5%): $85.09
Discount: -$50.00
Additional Charges (Priority Support): $75.00
Grand Total: $1,111.09`;

type InputMode = 'upload' | 'text';
type EngineMode = 'gemini' | 'demo';

const ACCEPTED_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'text/plain',
  'application/json',
  'text/json',
]);

const ACCEPTED_EXTENSIONS = new Set(['pdf', 'jpg', 'jpeg', 'png', 'txt', 'json']);

export function ExtractPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<InputMode>('upload');
  const [engineMode, setEngineMode] = useState<EngineMode>('gemini');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileTextPreview, setFileTextPreview] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [rawText, setRawText] = useState('');
  const [textFilename, setTextFilename] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [stageLabel, setStageLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      setFileTextPreview(null);
      return;
    }
    const ext = selectedFile.name.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'txt' || ext === 'json' || selectedFile.type === 'text/plain' || selectedFile.type === 'application/json') {
      setPreviewUrl(null);
      selectedFile
        .text()
        .then((txt) => setFileTextPreview(txt))
        .catch(() => setFileTextPreview(null));
      return;
    }

    if (ext === 'pdf' || selectedFile.type === 'application/pdf') {
      setPreviewUrl(null);
      setFileTextPreview(null);
      return;
    }

    setFileTextPreview(null);
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  function acceptFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!ACCEPTED_TYPES.has(file.type) && !ACCEPTED_EXTENSIONS.has(ext)) {
      setError(
        'Unsupported file type. Please choose a PDF, TXT, JPG, JPEG, PNG, or JSON invoice file.'
      );
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('File size exceeds the 15 MB limit.');
      return;
    }
    setSelectedFile(file);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    acceptFile(e.dataTransfer.files?.[0]);
  }

  async function runExtraction(overrideEngine?: EngineMode) {
    const activeEngine = overrideEngine ?? engineMode;
    setError(null);

    if (mode === 'upload' && !selectedFile) {
      setError('Please upload an invoice or receipt file first.');
      return;
    }
    if (mode === 'text' && rawText.trim().length < 15) {
      setError('Please paste invoice text (at least 15 characters) or load the sample text.');
      return;
    }

    setSubmitting(true);
    setStageLabel(
      activeEngine === 'demo'
        ? 'Parsing document locally (Demo Mode) and running 6-rule validation...'
        : mode === 'upload'
          ? 'Uploading document and parsing text/image layout...'
          : 'Sending invoice text to Gemini & LangChain extractor...'
    );

    const timer = window.setTimeout(() => {
      setStageLabel('Structuring JSON schema and running 6-rule validation...');
    }, 1800);

    try {
      let record;
      if (activeEngine === 'demo') {
        record =
          mode === 'upload' && selectedFile
            ? await invoiceApi.demoExtractFile(selectedFile)
            : await invoiceApi.demoExtractText(rawText, textFilename.trim() || undefined);
      } else {
        record =
          mode === 'upload' && selectedFile
            ? await invoiceApi.extractFile(selectedFile)
            : await invoiceApi.extractText(rawText, textFilename.trim() || undefined);
      }

      window.clearTimeout(timer);
      const reviewPath = getInvoiceReviewPath(record);
      if (!reviewPath) {
        console.error('[ExtractPage] Extracted record missing valid invoice ID:', record);
        setError('Invoice was extracted, but the server did not return a valid database ID.');
        setSubmitting(false);
        setStageLabel('');
        return;
      }
      setSubmitting(false);
      setStageLabel('');
      navigate(reviewPath);
    } catch (err) {
      window.clearTimeout(timer);
      console.error('[ExtractPage] Extraction request failed:', err);
      setError(extractApiErrorMessage(err));
      setSubmitting(false);
      setStageLabel('');
    }
  }

  function handleExtract() {
    return runExtraction();
  }

  const isPdf =
    selectedFile &&
    (selectedFile.type === 'application/pdf' ||
      selectedFile.name.toLowerCase().endsWith('.pdf'));

  const isTextLike =
    selectedFile &&
    (selectedFile.type === 'text/plain' ||
      selectedFile.type === 'application/json' ||
      selectedFile.name.toLowerCase().endsWith('.txt') ||
      selectedFile.name.toLowerCase().endsWith('.json'));

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 tracking-tight">
          Extract Invoice Data
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Upload a PDF, text file (.txt), scanned image receipt, or structured JSON, or paste raw invoice text. Gemini AI via LangChain extracts structured JSON, then our rule engine audits every calculation.
        </p>
      </div>

      {/* Mode & Engine Switchers */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-slate-200/70 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('upload');
              setError(null);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'upload'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UploadCloud className="w-4 h-4" />
            <span>Upload File (PDF / Text / Image)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('text');
              setError(null);
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'text'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ClipboardPaste className="w-4 h-4" />
            <span>Paste Invoice Text</span>
          </button>
        </div>

        <div className="inline-flex p-1 bg-slate-200/70 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setEngineMode('gemini');
              setError(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              engineMode === 'gemini'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Gemini AI + LangChain
          </button>
          <button
            type="button"
            onClick={() => {
              setEngineMode('demo');
              setError(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              engineMode === 'demo'
                ? 'bg-amber-50 text-amber-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Demo Mode (Local PDF/Text)
          </button>
        </div>
      </div>

      {/* Input Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        {mode === 'upload' ? (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt,.jpg,.jpeg,.png,.json,application/pdf,text/plain,image/jpeg,image/png,application/json"
              className="hidden"
              onChange={(e) => acceptFile(e.target.files?.[0])}
            />

            {!selectedFile ? (
              <div
                onDragEnter={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                }}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
                }}
                className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition-colors ${
                  dragActive
                    ? 'border-blue-500 bg-blue-50/60'
                    : 'border-slate-300 hover:border-blue-400 hover:bg-slate-50/70'
                }`}
              >
                <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <h3 className="mt-4 text-sm font-semibold text-slate-900">
                  Drag and drop your invoice or receipt here
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Supports PDF, TXT, JPG, JPEG, PNG, and JSON files up to 15 MB. Scanned documents are processed via Gemini multimodal vision.
                </p>
                <span className="mt-4 inline-flex items-center px-4 py-2 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors">
                  Browse Files
                </span>
              </div>
            ) : (
              <div className="space-y-4">
                {/* File details bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-blue-600/10 text-blue-700 flex items-center justify-center shrink-0">
                      <FileCheck2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs text-slate-500 font-mono-tabular">
                        {formatFileSize(selectedFile.size)} · {selectedFile.type || 'document'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={submitting}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors"
                    >
                      Replace File
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      disabled={submitting}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>

                {/* Live Document Preview */}
                {(isPdf || previewUrl || fileTextPreview !== null) && (
                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-100">
                    <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-600">
                        Document Preview
                      </span>
                      <span className="text-xs text-slate-400">
                        {isPdf ? 'PDF Viewer' : isTextLike ? 'Text Preview' : 'Image Preview'}
                      </span>
                    </div>
                    {isPdf ? (
                      <PdfDocumentPreview
                        file={selectedFile}
                        filename={selectedFile.name}
                        className="h-[380px]"
                      />
                    ) : isTextLike && fileTextPreview !== null ? (
                      <pre className="p-4 text-xs font-mono-tabular text-slate-800 bg-white max-h-[380px] overflow-auto whitespace-pre-wrap leading-relaxed">
                        {fileTextPreview}
                      </pre>
                    ) : previewUrl ? (
                      <div className="p-4 flex justify-center max-h-[380px] overflow-auto">
                        <img
                          src={previewUrl}
                          alt={selectedFile.name}
                          className="max-h-[340px] object-contain rounded-lg shadow-xs"
                        />
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <label
                  htmlFor="invoice-raw-text"
                  className="block text-sm font-semibold text-slate-900"
                >
                  Raw Invoice or Receipt Text
                </label>
                <p className="text-xs text-slate-500">
                  Paste email receipts, OCR dumps, or plain-text billing statements.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRawText(SAMPLE_INVOICE_TEXT);
                  setTextFilename('northbridge-cloud-sample.txt');
                  setError(null);
                }}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-violet-700 bg-violet-50 hover:bg-violet-100 transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Load Sample Text</span>
              </button>
            </div>

            <input
              type="text"
              value={textFilename}
              onChange={(e) => setTextFilename(e.target.value)}
              placeholder="Optional reference name (e.g. march-aws-bill.txt)"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />

            <textarea
              id="invoice-raw-text"
              rows={12}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste full invoice text here..."
              className="w-full p-4 text-xs sm:text-sm font-mono-tabular rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-sm text-rose-900">
                <p className="font-semibold">Extraction Error</p>
                <p className="mt-0.5 text-rose-700 text-xs sm:text-sm">{error}</p>
              </div>
            </div>
            {engineMode === 'gemini' && (mode === 'text' || isPdf || isTextLike) && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setEngineMode('demo');
                  runExtraction('demo');
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-amber-900 bg-amber-100 border border-amber-300 hover:bg-amber-200 transition-colors whitespace-nowrap shrink-0"
              >
                Parse with Demo Mode (Local PDF/Text)
              </button>
            )}
          </div>
        )}

        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-slate-100">
          <div className="text-xs text-slate-500">
            {submitting ? (
              <span className="inline-flex items-center gap-2 text-blue-700 font-medium">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{stageLabel}</span>
              </span>
            ) : (
              <span>Output strictly validated against the InvoiceIQ JSON schema & 6 audit rules.</span>
            )}
          </div>

          <button
            type="button"
            onClick={handleExtract}
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 disabled:opacity-60 transition-all shadow-xs whitespace-nowrap"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Extracting Invoice...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Extract Invoice Data</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
