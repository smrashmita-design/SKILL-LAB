import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { InvoiceModel } from '../models/Invoice.ts';
import type { InvoiceRecord, ValidationStatus } from '../types/invoice.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'invoices.json');

function ensureLocalStore(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, '[]', 'utf-8');
  }
}

function readLocalRecords(): InvoiceRecord[] {
  ensureLocalStore();
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalRecords(records: InvoiceRecord[]): void {
  ensureLocalStore();
  const tempPath = `${DATA_FILE}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(records, null, 2), 'utf-8');
  fs.renameSync(tempPath, DATA_FILE);
}

function useMongo(): boolean {
  return mongoose.connection.readyState === 1;
}

function isValidRecordId(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  const trimmed = id.trim();
  if (
    !trimmed ||
    trimmed === 'undefined' ||
    trimmed === 'null' ||
    /^sample-\d+$/i.test(trimmed)
  ) {
    return false;
  }
  return /^[a-zA-Z0-9_-]{8,64}$/.test(trimmed);
}

function serializeMongoDoc(doc: Record<string, any>): InvoiceRecord {
  const rawId = doc?._id ?? doc?.id;
  const normalizedId = rawId !== undefined && rawId !== null ? String(rawId).trim() : '';
  if (!isValidRecordId(normalizedId)) {
    throw new Error('MongoDB invoice document is missing a valid _id.');
  }

  return {
    _id: normalizedId,
    id: normalizedId,
    originalFilename: String(doc.originalFilename),
    mimeType: String(doc.mimeType),
    fileSize: Number(doc.fileSize ?? 0),
    fileUrl: doc.fileUrl ?? null,
    fileStorageKey: doc.fileStorageKey ?? null,
    sourceType: doc.sourceType ?? 'upload',
    rawText: doc.rawText ?? null,
    extractedData: doc.extractedData,
    validation: doc.validation,
    confidenceScore: Number(doc.confidenceScore ?? 0),
    processingStatus: doc.processingStatus,
    validationSource: doc.validationSource ?? 'node-rule-engine',
    aiModel: doc.aiModel ?? 'gemini-4-hydrogen',
    isSyntheticSample: Boolean(doc.isSyntheticSample),
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : new Date().toISOString(),
  };
}

function normalizeLocalRecord(doc: InvoiceRecord): InvoiceRecord {
  const rawId = doc?._id ?? doc?.id ?? '';
  const normalizedId = String(rawId).trim();
  return {
    ...doc,
    _id: normalizedId,
    id: normalizedId,
  };
}

export interface ListInvoicesFilter {
  search?: string;
  status?: ValidationStatus | 'ALL';
  sortBy?: 'createdAt' | 'invoiceDate' | 'total' | 'vendor' | 'confidence';
  sortOrder?: 'asc' | 'desc';
}

export const invoiceStore = {
  async create(
    payload: Omit<InvoiceRecord, '_id' | 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<InvoiceRecord> {
    if (useMongo()) {
      const created = await InvoiceModel.create(payload);
      const serialized = serializeMongoDoc(created.toObject());
      if (!isValidRecordId(serialized._id)) {
        throw new Error('Failed to persist invoice with a valid MongoDB ObjectId.');
      }
      return serialized;
    }

    const now = new Date().toISOString();
    const generatedId = crypto.randomBytes(12).toString('hex');
    const record: InvoiceRecord = {
      ...payload,
      _id: generatedId,
      id: generatedId,
      createdAt: now,
      updatedAt: now,
    };
    const all = readLocalRecords();
    all.unshift(record);
    writeLocalRecords(all);
    return record;
  },

  async findAll(filter: ListInvoicesFilter = {}): Promise<InvoiceRecord[]> {
    let records: InvoiceRecord[];

    if (useMongo()) {
      const docs = await InvoiceModel.find().sort({ createdAt: -1 }).lean();
      records = docs.map((d) => serializeMongoDoc(d as Record<string, any>));
    } else {
      records = readLocalRecords().map(normalizeLocalRecord);
    }

    const search = filter.search?.trim().toLowerCase();
    if (search) {
      records = records.filter((rec) => {
        const vendor = rec.extractedData.vendor?.name?.toLowerCase() ?? '';
        const invNo = rec.extractedData.invoice_number?.toLowerCase() ?? '';
        const filename = rec.originalFilename.toLowerCase();
        return (
          vendor.includes(search) ||
          invNo.includes(search) ||
          filename.includes(search)
        );
      });
    }

    if (filter.status && filter.status !== 'ALL') {
      records = records.filter((rec) => rec.processingStatus === filter.status);
    }

    const sortBy = filter.sortBy ?? 'createdAt';
    const dir = filter.sortOrder === 'asc' ? 1 : -1;

    records.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'createdAt') {
        cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      } else if (sortBy === 'invoiceDate') {
        cmp = (a.extractedData.invoice_date ?? '').localeCompare(
          b.extractedData.invoice_date ?? ''
        );
      } else if (sortBy === 'total') {
        cmp = (a.extractedData.total ?? 0) - (b.extractedData.total ?? 0);
      } else if (sortBy === 'vendor') {
        cmp = (a.extractedData.vendor?.name ?? '').localeCompare(
          b.extractedData.vendor?.name ?? ''
        );
      } else if (sortBy === 'confidence') {
        cmp = a.confidenceScore - b.confidenceScore;
      }
      return cmp * dir;
    });

    return records;
  },

  async findById(id: string): Promise<InvoiceRecord | null> {
    if (!isValidRecordId(id)) {
      console.error('[invoiceStore.findById] Rejected invalid invoice ID:', id);
      return null;
    }
    const cleanId = id.trim();

    if (useMongo()) {
      if (!mongoose.Types.ObjectId.isValid(cleanId)) {
        console.error('[invoiceStore.findById] Invalid MongoDB ObjectId:', cleanId);
        return null;
      }
      const doc = await InvoiceModel.findById(new mongoose.Types.ObjectId(cleanId)).lean();
      return doc ? serializeMongoDoc(doc as Record<string, any>) : null;
    }

    const all = readLocalRecords().map(normalizeLocalRecord);
    return all.find((r) => r._id === cleanId || r.id === cleanId) ?? null;
  },

  async findByIds(ids: string[]): Promise<InvoiceRecord[]> {
    const validIds = ids.map((s) => s.trim()).filter(isValidRecordId);
    if (validIds.length === 0) return [];
    const all = await this.findAll();
    const idSet = new Set(validIds);
    return all.filter((r) => idSet.has(r._id) || (r.id ? idSet.has(r.id) : false));
  },

  async update(
    id: string,
    patch: Partial<Omit<InvoiceRecord, '_id' | 'id' | 'createdAt'>>
  ): Promise<InvoiceRecord | null> {
    if (!isValidRecordId(id)) {
      console.error('[invoiceStore.update] Rejected invalid invoice ID:', id);
      return null;
    }
    const cleanId = id.trim();

    if (useMongo()) {
      if (!mongoose.Types.ObjectId.isValid(cleanId)) {
        console.error('[invoiceStore.update] Invalid MongoDB ObjectId:', cleanId);
        return null;
      }
      const updated = await InvoiceModel.findByIdAndUpdate(
        new mongoose.Types.ObjectId(cleanId),
        { $set: patch },
        { new: true, runValidators: true }
      ).lean();
      return updated ? serializeMongoDoc(updated as Record<string, any>) : null;
    }

    const all = readLocalRecords().map(normalizeLocalRecord);
    const idx = all.findIndex((r) => r._id === cleanId || r.id === cleanId);
    if (idx === -1) return null;
    const updated: InvoiceRecord = {
      ...all[idx],
      ...patch,
      _id: all[idx]._id,
      id: all[idx]._id,
      updatedAt: new Date().toISOString(),
    };
    all[idx] = updated;
    writeLocalRecords(all);
    return updated;
  },

  async remove(id: string): Promise<InvoiceRecord | null> {
    if (!isValidRecordId(id)) {
      console.error('[invoiceStore.remove] Rejected invalid invoice ID:', id);
      return null;
    }
    const cleanId = id.trim();

    if (useMongo()) {
      if (!mongoose.Types.ObjectId.isValid(cleanId)) {
        console.error('[invoiceStore.remove] Invalid MongoDB ObjectId:', cleanId);
        return null;
      }
      const deleted = await InvoiceModel.findByIdAndDelete(
        new mongoose.Types.ObjectId(cleanId)
      ).lean();
      return deleted ? serializeMongoDoc(deleted as Record<string, any>) : null;
    }

    const all = readLocalRecords().map(normalizeLocalRecord);
    const idx = all.findIndex((r) => r._id === cleanId || r.id === cleanId);
    if (idx === -1) return null;
    const [removed] = all.splice(idx, 1);
    writeLocalRecords(all);
    return removed;
  },
};
