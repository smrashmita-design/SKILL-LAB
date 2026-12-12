import { useEffect, useRef, useState } from 'react';
import { Download, FileText, Loader2 } from 'lucide-react';

interface PdfDocumentPreviewProps {
  file?: File | null;
  url?: string | null;
  filename?: string;
  zoom?: number;
  fallbackText?: string | null;
  className?: string;
}

export function PdfDocumentPreview({
  file,
  url,
  filename = 'document.pdf',
  zoom = 1,
  fallbackText,
  className = 'h-[380px]',
}: PdfDocumentPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [pageCount, setPageCount] = useState(0);
  const [renderError, setRenderError] = useState<string | null>(null);

  // Step 1: Load raw PDF bytes from File or URL
  useEffect(() => {
    let cancelled = false;
    const abortController = new AbortController();

    async function loadBytes() {
      setLoading(true);
      setRenderError(null);
      setPdfBytes(null);
      setPageCount(0);

      try {
        if (file) {
          const buf = await file.arrayBuffer();
          if (!cancelled) {
            setPdfBytes(new Uint8Array(buf));
            setLoading(false);
          }
          return;
        }

        if (url) {
          const response = await fetch(url, { signal: abortController.signal });
          if (!response.ok) {
            throw new Error(`Unable to load PDF preview (${response.status}).`);
          }
          const buf = await response.arrayBuffer();
          if (!cancelled) {
            setPdfBytes(new Uint8Array(buf));
            setLoading(false);
          }
          return;
        }

        if (!cancelled) {
          setRenderError('No PDF source provided.');
          setLoading(false);
        }
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setRenderError(
          err instanceof Error ? err.message : 'Unable to load PDF preview.'
        );
        setLoading(false);
      }
    }

    loadBytes();

    return () => {
      cancelled = true;
      abortController.abort();
    };
  }, [file, url]);

  // Step 2: Render PDF pages directly onto HTML5 canvases via serverless PDF.js
  useEffect(() => {
    if (!pdfBytes || !containerRef.current) return;

    let cancelled = false;
    let loadingTask: { destroy: () => Promise<void> } | null = null;
    const activeTasks: Array<{ cancel: () => void }> = [];

    async function renderPages() {
      const host = containerRef.current;
      if (!host) return;

      setRendering(true);
      setRenderError(null);

      try {
        const pdfjs = await import('unpdf/pdfjs');
        if (cancelled) return;

        // Pass a copy so PDF.js worker transfer never detaches React state buffer
        const dataCopy = new Uint8Array(pdfBytes!);
        const task = pdfjs.getDocument({
          data: dataCopy,
          verbosity: 0,
          useSystemFonts: true,
        });
        loadingTask = task;

        const pdf = await task.promise;
        if (cancelled) {
          await task.destroy().catch(() => {});
          return;
        }

        const totalPages = Math.min(pdf.numPages, 20);
        setPageCount(pdf.numPages);

        // Compute base scale to fit container width cleanly
        const availableWidth = Math.max(host.clientWidth - 32, 320);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        host.innerHTML = '';

        for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
          if (cancelled) break;

          const page = await pdf.getPage(pageNum);
          if (cancelled) break;

          const unscaledViewport = page.getViewport({ scale: 1 });
          const fitScale = availableWidth / unscaledViewport.width;
          const displayScale = Math.max(0.4, fitScale * zoom);
          const viewport = page.getViewport({ scale: displayScale });

          const pageWrapper = document.createElement('div');
          pageWrapper.className =
            'bg-white shadow-sm border border-slate-200 rounded-md overflow-hidden mx-auto';
          pageWrapper.style.width = `${Math.floor(viewport.width)}px`;

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width * dpr);
          canvas.height = Math.floor(viewport.height * dpr);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;
          canvas.className = 'block';

          pageWrapper.appendChild(canvas);
          host.appendChild(pageWrapper);

          const renderTask = page.render({
            canvas,
            viewport,
            transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
          });
          activeTasks.push(renderTask);
          await renderTask.promise;
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : String(err);
          if (!msg.toLowerCase().includes('cancel')) {
            setRenderError('Could not render PDF preview in browser.');
          }
        }
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    }

    renderPages();

    return () => {
      cancelled = true;
      for (const task of activeTasks) {
        try {
          task.cancel();
        } catch {
          // ignore
        }
      }
      if (loadingTask) {
        loadingTask.destroy().catch(() => {});
      }
    };
  }, [pdfBytes, zoom]);

  if (renderError) {
    return (
      <div className={`bg-slate-100 overflow-auto p-5 flex flex-col gap-3 ${className}`}>
        <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-700">
            <FileText className="w-4 h-4 text-slate-500 shrink-0" />
            <span>{renderError}</span>
          </div>
          {url && (
            <a
              href={url}
              download={filename}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </a>
          )}
        </div>
        {fallbackText && (
          <pre className="whitespace-pre-wrap font-mono-tabular text-xs text-slate-800 bg-white border border-slate-200 rounded-lg p-4 leading-relaxed">
            {fallbackText}
          </pre>
        )}
      </div>
    );
  }

  return (
    <div className={`relative bg-slate-100 overflow-auto ${className}`}>
      {(loading || rendering) && (
        <div className="sticky top-0 z-10 flex items-center justify-center gap-2 py-2 bg-slate-100/90 backdrop-blur-[1px] border-b border-slate-200/70 text-xs text-slate-600">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
          <span>{loading ? 'Loading PDF document...' : 'Rendering PDF pages...'}</span>
        </div>
      )}

      {!loading && !rendering && pageCount > 0 && (
        <div className="px-4 pt-3 flex items-center justify-between text-[11px] text-slate-500 font-mono-tabular">
          <span>
            {pageCount} {pageCount === 1 ? 'page' : 'pages'}
          </span>
          {url && (
            <a
              href={url}
              download={filename}
              className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-sans font-medium"
            >
              <Download className="w-3 h-3" />
              <span>Download PDF</span>
            </a>
          )}
        </div>
      )}

      <div ref={containerRef} className="p-4 space-y-4 min-h-full" />
    </div>
  );
}
