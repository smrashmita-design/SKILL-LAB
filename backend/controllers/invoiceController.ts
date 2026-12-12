import fs from 'fs';
import path from 'path';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { getDatabaseStatus } from '../config/db.ts';
import {
  deleteUploadedFileSafely,
  safeResolveUploadPath,
  verifyFileMagicBytes,
} from '../middleware/upload.ts';
import { invoicesToCsv } from '../services/csvExporter.ts';
import {
  processRawTextDocument,
  processUploadedDocument,
} from '../services/documentProcessor.ts';
import {
  extractInvoiceWithGemini,
  GEMINI_MODEL,
  normalizeExtractedInvoice,
} from '../services/geminiExtractor.ts';
import { invoiceStore } from '../services/invoiceStore.ts';
import { parseInvoiceTextLocally } from '../services/localTextParser.ts';
import {
  getSampleById,
  getSampleDemoExtractedData,
  getSampleInvoicesList,
  safeResolveSamplePath,
} from '../services/sampleGenerator.ts';
import {
  checkPythonValidatorHealth,
  validateInvoiceWithService,
} from '../services/validationClient.ts';
import type { DashboardStatsResponse, ExtractedInvoiceData, ValidationStatus } from '../types/invoice.ts';

const ExtractedDataInputSchema = z.object({
  vendor: z.object({
    name: z.string().nullable(),
    address: z.string().nullable(),
  }),
  invoice_number: z.string().nullable(),
  invoice_date: z.string().nullable(),
  due_date: z.string().nullable(),
  currency: z.string().nullable(),
  line_items: z.array(
    z.object({
      description: z.string().nullable(),
      quantity: z.number().nullable(),
      unit_price: z.number().nullable(),
      amount: z.number().nullable(),
    })
  ),
  subtotal: z.number().nullable(),
  tax: z.number().nullable(),
  discount: z.number().nullable(),
  additional_charges: z.number().nullable(),
  total: z.number().nullable(),
});

function isValidInvoiceParamId(rawId: unknown): rawId is string {
  if (typeof rawId !== 'string') return false;
  const trimmed = rawId.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return false;
  return /^[a-zA-Z0-9_-]{8,64}$/.test(trimmed);
}

function isSampleTemplateId(rawId: unknown): rawId is string {
  return typeof rawId === 'string' && /^sample-\d+$/i.test(rawId.trim());
}

function assertSavedRecordHasId<T extends { _id?: string; id?: string }>(
  saved: T | null | undefined,
  context: string
): T {
  const id = saved?._id ?? saved?.id;
  if (!saved || !id || id === 'undefined' || id === 'null') {
    console.error(`[InvoiceController] Persisted invoice missing valid ID (${context}):`, saved);
    throw new Error('Invoice was processed but failed to persist with a valid database ID.');
  }
  return saved;
}

export async function uploadInvoiceFile(req: Request, res: Response): Promise<void> {
  if (!req.file) {
    res.status(400).json({ error: 'No invoice file provided.' });
    return;
  }

  const validMagic = verifyFileMagicBytes(
    req.file.path,
    req.file.mimetype,
    req.file.originalname
  );
  if (!validMagic) {
    deleteUploadedFileSafely(req.file.filename);
    res.status(400).json({
      error:
        'The uploaded file content does not match a valid PDF, TXT, JSON, JPG, or PNG file.',
    });
    return;
  }

  res.status(201).json({
    storageKey: req.file.filename,
    originalFilename: req.file.originalname,
    mimeType: req.file.mimetype,
    fileSize: req.file.size,
    fileUrl: `/api/files/${encodeURIComponent(req.file.filename)}`,
  });
}

export async function extractInvoiceFromUpload(req: Request, res: Response): Promise<void> {
  let storageKey: string | null = null;
  let originalFilename = 'uploaded-invoice';
  let mimeType = 'application/pdf';
  let fileSize = 0;
  let cleanupOnFailure = false;

  try {
    // Allow raw text/plain or JSON { text } directly on /api/invoices/extract as well
    if (!req.file && (typeof req.body === 'string' || typeof req.body?.text === 'string')) {
      return await extractInvoiceFromText(req, res);
    }

    if (req.file) {
      storageKey = req.file.filename;
      originalFilename = req.file.originalname;
      mimeType = req.file.mimetype;
      fileSize = req.file.size;
      cleanupOnFailure = true;

      if (!verifyFileMagicBytes(req.file.path, mimeType, originalFilename)) {
        deleteUploadedFileSafely(storageKey);
        res.status(400).json({
          error: 'File content signature is invalid for the declared file type.',
        });
        return;
      }
    } else if (req.body?.storageKey) {
      storageKey = String(req.body.storageKey);
      originalFilename = String(req.body.originalFilename || storageKey);
      mimeType = String(req.body.mimeType || 'application/pdf');
      fileSize = Number(req.body.fileSize || 0);
    } else {
      res.status(400).json({
        error: 'Please attach a PDF, TXT, image, or JSON invoice file, or provide invoice text.',
      });
      return;
    }

    const filePath = safeResolveUploadPath(storageKey);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Uploaded invoice file could not be found on the server.' });
      return;
    }

    const processed = await processUploadedDocument(filePath, mimeType, originalFilename);

    let extractedData: ExtractedInvoiceData;
    let aiConfidence: number | null = null;
    let aiModelUsed = GEMINI_MODEL;

    // If user uploaded a structured InvoiceIQ JSON file directly, normalize & validate it directly
    let handledStructuredJson = false;
    if (processed.kind === 'json') {
      try {
        const parsedJson = JSON.parse(processed.extractedText);
        const candidate = parsedJson?.extractedData ?? parsedJson;
        if (
          candidate &&
          typeof candidate === 'object' &&
          ('line_items' in candidate || 'total' in candidate || 'invoice_number' in candidate)
        ) {
          const normalized = normalizeExtractedInvoice(candidate);
          extractedData = normalized.extractedData;
          aiConfidence = normalized.aiConfidence ?? 0.95;
          aiModelUsed = 'direct-json-import';
          handledStructuredJson = true;
        }
      } catch {
        // Fallback to Gemini extraction below
      }
    }

    if (!handledStructuredJson) {
      const result = await extractInvoiceWithGemini(processed);
      extractedData = result.extractedData;
      aiConfidence = result.aiConfidence;
    }

    const { validation, validationSource } = await validateInvoiceWithService(
      extractedData!,
      aiConfidence
    );

    const saved = assertSavedRecordHasId(
      await invoiceStore.create({
        originalFilename,
        mimeType,
        fileSize,
        fileUrl: `/api/files/${encodeURIComponent(storageKey)}`,
        fileStorageKey: storageKey,
        sourceType: 'upload',
        rawText: processed.extractedText || null,
        extractedData: extractedData!,
        validation,
        confidenceScore: validation.confidence,
        processingStatus: validation.status,
        validationSource,
        aiModel: aiModelUsed,
        isSyntheticSample: false,
      }),
      'extractInvoiceFromUpload'
    );

    res.status(201).json(saved);
  } catch (err) {
    if (cleanupOnFailure && storageKey) {
      deleteUploadedFileSafely(storageKey);
    }
    const message = err instanceof Error ? err.message : 'Invoice extraction failed.';
    const status = message.includes('GEMINI_API_KEY')
      ? 503
      : message.includes('429')
        ? 429
        : 502;
    res.status(status).json({ error: message });
  }
}

export async function extractInvoiceFromText(req: Request, res: Response): Promise<void> {
  const payload =
    typeof req.body === 'string'
      ? { text: req.body }
      : req.body;

  const schema = z.object({
    text: z.string().trim().min(15, 'Please paste at least 15 characters of invoice text.'),
    filename: z.string().trim().max(120).optional(),
  });

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid text input.' });
    return;
  }

  try {
    const { text, filename } = parsed.data;
    const processed = processRawTextDocument(text);
    const { extractedData, aiConfidence } = await extractInvoiceWithGemini(processed);
    const { validation, validationSource } = await validateInvoiceWithService(
      extractedData,
      aiConfidence
    );

    const saved = assertSavedRecordHasId(
      await invoiceStore.create({
        originalFilename: filename || `pasted-invoice-${Date.now()}.txt`,
        mimeType: 'text/plain',
        fileSize: Buffer.byteLength(text, 'utf8'),
        fileUrl: null,
        fileStorageKey: null,
        sourceType: 'text',
        rawText: text,
        extractedData,
        validation,
        confidenceScore: validation.confidence,
        processingStatus: validation.status,
        validationSource,
        aiModel: GEMINI_MODEL,
        isSyntheticSample: false,
      }),
      'extractInvoiceFromText'
    );

    res.status(201).json(saved);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Text extraction failed.';
    const status = message.includes('GEMINI_API_KEY')
      ? 503
      : message.includes('429')
        ? 429
        : 502;
    res.status(status).json({ error: message });
  }
}

export async function demoExtractInvoice(req: Request, res: Response): Promise<void> {
  let storageKey: string | null = null;
  let cleanupOnFailure = false;

  try {
    if (!req.file && (typeof req.body === 'string' || typeof req.body?.text === 'string')) {
      const rawText = typeof req.body === 'string' ? req.body : String(req.body.text);
      const filename =
        typeof req.body === 'object' && req.body?.filename
          ? String(req.body.filename)
          : `demo-text-${Date.now()}.txt`;

      if (rawText.trim().length < 15) {
        res.status(400).json({ error: 'Please provide at least 15 characters of invoice text.' });
        return;
      }

      const extractedData = parseInvoiceTextLocally(rawText);
      const { validation, validationSource } = await validateInvoiceWithService(
        extractedData,
        0.78
      );

      const saved = assertSavedRecordHasId(
        await invoiceStore.create({
          originalFilename: filename,
          mimeType: 'text/plain',
          fileSize: Buffer.byteLength(rawText, 'utf8'),
          fileUrl: null,
          fileStorageKey: null,
          sourceType: 'text',
          rawText,
          extractedData,
          validation,
          confidenceScore: validation.confidence,
          processingStatus: validation.status,
          validationSource,
          aiModel: 'demo-local-text-parser',
          isSyntheticSample: false,
        }),
        'demoExtractInvoice:text'
      );

      res.status(201).json(saved);
      return;
    }

    if (!req.file) {
      res.status(400).json({
        error: 'Please attach a PDF, TXT, or JSON file, or paste invoice text.',
      });
      return;
    }

    storageKey = req.file.filename;
    cleanupOnFailure = true;
    const originalFilename = req.file.originalname;
    const mimeType = req.file.mimetype || 'application/octet-stream';

    if (!verifyFileMagicBytes(req.file.path, mimeType, originalFilename)) {
      deleteUploadedFileSafely(storageKey);
      res.status(400).json({ error: 'Uploaded file signature is invalid.' });
      return;
    }

    const processed = await processUploadedDocument(req.file.path, mimeType, originalFilename);

    let extractedData: ExtractedInvoiceData;
    if (processed.kind === 'json') {
      const parsedJson = JSON.parse(processed.extractedText);
      extractedData = normalizeExtractedInvoice(
        parsedJson?.extractedData ?? parsedJson
      ).extractedData;
    } else if (processed.kind === 'image') {
      deleteUploadedFileSafely(storageKey);
      res.status(400).json({
        error:
          'Image OCR requires Gemini AI multimodal vision. Please attach a billing-enabled GEMINI_API_KEY in Settings > Secrets, or upload a PDF/TXT invoice in Demo Mode.',
      });
      return;
    } else {
      if (!processed.extractedText || processed.extractedText.trim().length < 10) {
        deleteUploadedFileSafely(storageKey);
        res.status(400).json({
          error:
            'This PDF appears to be a scanned image with no selectable text layer. Image-based OCR requires Gemini AI multimodal vision.',
        });
        return;
      }
      extractedData = parseInvoiceTextLocally(processed.extractedText);
    }

    const { validation, validationSource } = await validateInvoiceWithService(
      extractedData,
      0.8
    );

    const saved = assertSavedRecordHasId(
      await invoiceStore.create({
        originalFilename,
        mimeType,
        fileSize: req.file.size,
        fileUrl: `/api/files/${encodeURIComponent(storageKey)}`,
        fileStorageKey: storageKey,
        sourceType: 'upload',
        rawText: processed.extractedText || null,
        extractedData,
        validation,
        confidenceScore: validation.confidence,
        processingStatus: validation.status,
        validationSource,
        aiModel: 'demo-local-text-parser',
        isSyntheticSample: false,
      }),
      'demoExtractInvoice:upload'
    );

    res.status(201).json(saved);
  } catch (err) {
    if (cleanupOnFailure && storageKey) {
      deleteUploadedFileSafely(storageKey);
    }
    const message = err instanceof Error ? err.message : 'Demo local parsing failed.';
    res.status(500).json({ error: message });
  }
}

export async function listInvoices(req: Request, res: Response): Promise<void> {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'ALL';
    const validStatuses = new Set(['ALL', 'VERIFIED', 'NEEDS_REVIEW', 'FLAGGED']);
    const status = (validStatuses.has(rawStatus) ? rawStatus : 'ALL') as ValidationStatus | 'ALL';

    const rawSortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'createdAt';
    const validSorts = new Set(['createdAt', 'invoiceDate', 'total', 'vendor', 'confidence']);
    const sortBy = (validSorts.has(rawSortBy) ? rawSortBy : 'createdAt') as
      | 'createdAt'
      | 'invoiceDate'
      | 'total'
      | 'vendor'
      | 'confidence';

    const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';

    const records = await invoiceStore.findAll({
      search,
      status,
      sortBy,
      sortOrder,
    });
    res.json({ invoices: records, count: records.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load invoices.';
    res.status(500).json({ error: message });
  }
}

export async function getInvoiceById(req: Request, res: Response): Promise<void> {
  const rawId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  if (isSampleTemplateId(rawId)) {
    console.error('[InvoiceController.getInvoiceById] Static sample ID requested directly:', rawId);
    res.status(400).json({
      error: `Sample template "${rawId}" is static and must be extracted first before opening in the review workspace.`,
    });
    return;
  }
  if (!isValidInvoiceParamId(rawId)) {
    console.error('[InvoiceController.getInvoiceById] Invalid or missing invoice ID:', req.params.id);
    res.status(400).json({
      error: 'Invalid invoice ID. A valid MongoDB invoice identifier is required.',
    });
    return;
  }

  try {
    const record = await invoiceStore.findById(rawId);
    if (!record) {
      console.error('[InvoiceController.getInvoiceById] Invoice record not found:', rawId);
      res.status(404).json({ error: 'Invoice record not found.' });
      return;
    }
    res.json(record);
  } catch (err) {
    console.error('[InvoiceController.getInvoiceById] Failed to retrieve invoice:', rawId, err);
    const message = err instanceof Error ? err.message : 'Failed to retrieve invoice.';
    res.status(500).json({ error: message });
  }
}

export async function updateInvoice(req: Request, res: Response): Promise<void> {
  const rawId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  if (!isValidInvoiceParamId(rawId) || isSampleTemplateId(rawId)) {
    console.error('[InvoiceController.updateInvoice] Invalid invoice ID:', req.params.id);
    res.status(400).json({ error: 'Invalid invoice ID.' });
    return;
  }

  try {
    const existing = await invoiceStore.findById(rawId);
    if (!existing) {
      console.error('[InvoiceController.updateInvoice] Invoice record not found:', rawId);
      res.status(404).json({ error: 'Invoice record not found.' });
      return;
    }

    const normalizedInput = normalizeExtractedInvoice(req.body?.extractedData ?? req.body);
    const parsed = ExtractedDataInputSchema.safeParse(normalizedInput.extractedData);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid invoice payload structure.',
        details: parsed.error.issues,
      });
      return;
    }

    const extractedData = parsed.data as ExtractedInvoiceData;
    const { validation, validationSource } = await validateInvoiceWithService(
      extractedData,
      existing.validation?.confidence ?? existing.confidenceScore
    );

    const updated = await invoiceStore.update(rawId, {
      extractedData,
      validation,
      confidenceScore: validation.confidence,
      processingStatus: validation.status,
      validationSource,
    });

    if (!updated) {
      res.status(404).json({ error: 'Invoice record not found.' });
      return;
    }

    res.json(updated);
  } catch (err) {
    console.error('[InvoiceController.updateInvoice] Failed to update invoice:', rawId, err);
    const message = err instanceof Error ? err.message : 'Failed to update invoice.';
    res.status(500).json({ error: message });
  }
}

export async function revalidateInvoice(req: Request, res: Response): Promise<void> {
  const rawId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  if (!isValidInvoiceParamId(rawId) || isSampleTemplateId(rawId)) {
    console.error('[InvoiceController.revalidateInvoice] Invalid invoice ID:', req.params.id);
    res.status(400).json({ error: 'Invalid invoice ID.' });
    return;
  }

  try {
    const existing = await invoiceStore.findById(rawId);
    if (!existing) {
      console.error('[InvoiceController.revalidateInvoice] Invoice record not found:', rawId);
      res.status(404).json({ error: 'Invoice record not found.' });
      return;
    }

    let extractedData = existing.extractedData;
    if (req.body?.extractedData) {
      const normalized = normalizeExtractedInvoice(req.body.extractedData);
      const parsed = ExtractedDataInputSchema.safeParse(normalized.extractedData);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid invoice fields submitted for revalidation.' });
        return;
      }
      extractedData = parsed.data as ExtractedInvoiceData;
    }

    const { validation, validationSource } = await validateInvoiceWithService(
      extractedData,
      existing.validation?.confidence ?? existing.confidenceScore
    );

    const updated = await invoiceStore.update(rawId, {
      extractedData,
      validation,
      confidenceScore: validation.confidence,
      processingStatus: validation.status,
      validationSource,
    });

    if (!updated) {
      res.status(404).json({ error: 'Invoice record not found.' });
      return;
    }

    res.json(updated);
  } catch (err) {
    console.error('[InvoiceController.revalidateInvoice] Failed:', rawId, err);
    const message = err instanceof Error ? err.message : 'Failed to revalidate invoice.';
    res.status(500).json({ error: message });
  }
}

export async function deleteInvoice(req: Request, res: Response): Promise<void> {
  const rawId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
  if (!isValidInvoiceParamId(rawId) || isSampleTemplateId(rawId)) {
    console.error('[InvoiceController.deleteInvoice] Invalid invoice ID:', req.params.id);
    res.status(400).json({ error: 'Invalid invoice ID.' });
    return;
  }

  try {
    const removed = await invoiceStore.remove(rawId);
    if (!removed) {
      console.error('[InvoiceController.deleteInvoice] Invoice record not found:', rawId);
      res.status(404).json({ error: 'Invoice record not found.' });
      return;
    }

    if (removed.sourceType === 'upload' && removed.fileStorageKey) {
      deleteUploadedFileSafely(removed.fileStorageKey);
    }

    res.json({ deleted: true, id: rawId });
  } catch (err) {
    console.error('[InvoiceController.deleteInvoice] Failed:', rawId, err);
    const message = err instanceof Error ? err.message : 'Failed to delete invoice.';
    res.status(500).json({ error: message });
  }
}

export async function exportInvoicesCsv(req: Request, res: Response): Promise<void> {
  try {
    const singleId = typeof req.query.id === 'string' ? req.query.id : null;
    const multiIds = typeof req.query.ids === 'string' ? req.query.ids : null;

    let records;
    if (singleId) {
      const rec = await invoiceStore.findById(singleId);
      records = rec ? [rec] : [];
    } else if (multiIds) {
      const ids = multiIds
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      records = await invoiceStore.findByIds(ids);
    } else {
      records = await invoiceStore.findAll();
    }

    if (records.length === 0) {
      res.status(404).json({ error: 'No matching invoices found to export.' });
      return;
    }

    const csv = invoicesToCsv(records);
    const filename =
      records.length === 1
        ? `invoiceiq-${(records[0].extractedData.invoice_number || records[0]._id).replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`
        : `invoiceiq-export-${new Date().toISOString().slice(0, 10)}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate CSV export.';
    res.status(500).json({ error: message });
  }
}

export async function getDashboardStats(_req: Request, res: Response): Promise<void> {
  try {
    const all = await invoiceStore.findAll({ sortBy: 'createdAt', sortOrder: 'desc' });
    const totalInvoices = all.length;
    const verifiedInvoices = all.filter((i) => i.processingStatus === 'VERIFIED').length;
    const flaggedInvoices = all.filter((i) => i.processingStatus === 'FLAGGED').length;
    const needsReviewInvoices = all.filter((i) => i.processingStatus === 'NEEDS_REVIEW').length;
    const reviewRequiredInvoices = flaggedInvoices + needsReviewInvoices;

    const averageConfidence =
      totalInvoices > 0
        ? Math.round(
            (all.reduce((acc, cur) => acc + (cur.confidenceScore || 0), 0) / totalInvoices) * 100
          ) / 100
        : 0;

    // Group activity over last 7 days with real records
    const dayMap = new Map<
      string,
      { date: string; label: string; total: number; verified: number; flagged: number }
    >();
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      dayMap.set(iso, { date: iso, label, total: 0, verified: 0, flagged: 0 });
    }

    for (const rec of all) {
      const iso = rec.createdAt.slice(0, 10);
      const bucket = dayMap.get(iso);
      if (bucket) {
        bucket.total += 1;
        if (rec.processingStatus === 'VERIFIED') bucket.verified += 1;
        if (rec.processingStatus === 'FLAGGED' || rec.processingStatus === 'NEEDS_REVIEW') {
          bucket.flagged += 1;
        }
      }
    }

    const stats: DashboardStatsResponse = {
      totalInvoices,
      verifiedInvoices,
      reviewRequiredInvoices,
      flaggedInvoices,
      needsReviewInvoices,
      averageConfidence,
      activitySeries: Array.from(dayMap.values()),
      statusDistribution: [
        { name: 'Verified', value: verifiedInvoices, status: 'VERIFIED' },
        { name: 'Needs Review', value: needsReviewInvoices, status: 'NEEDS_REVIEW' },
        { name: 'Flagged', value: flaggedInvoices, status: 'FLAGGED' },
      ],
      recentInvoices: all.slice(0, 6),
    };

    res.json(stats);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to compute dashboard statistics.';
    res.status(500).json({ error: message });
  }
}

export function listSampleInvoices(_req: Request, res: Response): void {
  res.json({ samples: getSampleInvoicesList() });
}

export function serveSampleFile(req: Request, res: Response): void {
  const sample = getSampleById(String(req.params.id));
  if (!sample) {
    res.status(404).json({ error: 'Sample invoice not found.' });
    return;
  }
  const filePath = safeResolveSamplePath(sample.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Sample PDF file not found on disk.' });
    return;
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${sample.filename}"`);
  res.sendFile(filePath);
}

export async function extractSampleInvoice(req: Request, res: Response): Promise<void> {
  const sample = getSampleById(String(req.params.id));
  if (!sample) {
    res.status(404).json({ error: 'Sample invoice not found.' });
    return;
  }
  const filePath = safeResolveSamplePath(sample.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Sample PDF file is missing.' });
    return;
  }

  try {
    const stats = fs.statSync(filePath);
    const processed = await processUploadedDocument(filePath, 'application/pdf');
    const { extractedData, aiConfidence } = await extractInvoiceWithGemini(processed);
    const { validation, validationSource } = await validateInvoiceWithService(
      extractedData,
      aiConfidence
    );

    const saved = assertSavedRecordHasId(
      await invoiceStore.create({
        originalFilename: sample.filename,
        mimeType: 'application/pdf',
        fileSize: stats.size,
        fileUrl: `/api/samples/${encodeURIComponent(sample.id)}/file`,
        fileStorageKey: sample.filename,
        sourceType: 'sample',
        rawText: processed.extractedText || null,
        extractedData,
        validation,
        confidenceScore: validation.confidence,
        processingStatus: validation.status,
        validationSource,
        aiModel: GEMINI_MODEL,
        isSyntheticSample: true,
      }),
      `extractSampleInvoice:${sample.id}`
    );

    res.status(201).json(saved);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sample extraction failed.';
    const status = message.includes('GEMINI_API_KEY')
      ? 503
      : message.includes('429')
        ? 429
        : 502;
    res.status(status).json({ error: message });
  }
}

export async function loadSampleDemoInvoice(req: Request, res: Response): Promise<void> {
  const sample = getSampleById(String(req.params.id));
  const demoData = getSampleDemoExtractedData(String(req.params.id));
  if (!sample || !demoData) {
    res.status(404).json({ error: 'Sample invoice not found.' });
    return;
  }

  try {
    const filePath = safeResolveSamplePath(sample.filename);
    const fileSize = filePath && fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;

    const { validation, validationSource } = await validateInvoiceWithService(
      demoData,
      0.95
    );

    const saved = assertSavedRecordHasId(
      await invoiceStore.create({
        originalFilename: sample.filename,
        mimeType: 'application/pdf',
        fileSize,
        fileUrl: `/api/samples/${encodeURIComponent(sample.id)}/file`,
        fileStorageKey: sample.filename,
        sourceType: 'sample',
        rawText: null,
        extractedData: demoData,
        validation,
        confidenceScore: validation.confidence,
        processingStatus: validation.status,
        validationSource,
        aiModel: 'demo-mode-simulated',
        isSyntheticSample: true,
      }),
      `loadSampleDemoInvoice:${sample.id}`
    );

    res.status(201).json(saved);
  } catch (err) {
    console.error('[InvoiceController.loadSampleDemoInvoice] Failed:', sample.id, err);
    const message = err instanceof Error ? err.message : 'Failed to load sample invoice.';
    res.status(500).json({ error: message });
  }
}

export function serveUploadedFile(req: Request, res: Response): void {
  const storageKey = String(req.params.storageKey);
  const resolved = safeResolveUploadPath(storageKey);
  if (!resolved || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }

  const ext = path.extname(resolved).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.txt': 'text/plain; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
  };
  res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${path.basename(resolved)}"`);
  res.sendFile(resolved);
}

export async function getSystemStatus(_req: Request, res: Response): Promise<void> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const geminiConfigured = Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY');
  const db = getDatabaseStatus();
  const pythonValidator = await checkPythonValidatorHealth();

  res.json({
    geminiConfigured,
    aiModel: GEMINI_MODEL,
    database: db,
    pythonValidator,
  });
}
