import axios from 'axios';
import type {
  DashboardStats,
  ExtractedInvoiceData,
  InvoiceRecord,
  SampleInvoiceMeta,
  SystemStatus,
  ValidationStatus,
} from '../types/invoice.ts';
import { getInvoiceId, isStaticSampleId, isValidInvoiceId } from '../utils/invoiceId.ts';

const apiClient = axios.create({
  baseURL: '/api',
  timeout: 90000,
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = axios.isAxiosError(error) ? error.config?.url : undefined;
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    const message = axios.isAxiosError(error)
      ? error.response?.data?.error || error.message
      : error instanceof Error
        ? error.message
        : String(error);
    console.error('[InvoiceIQ API Error]', { url, status, message });
    return Promise.reject(error);
  }
);

function normalizeInvoiceRecord(raw: unknown, context: string): InvoiceRecord {
  let candidate = raw as Record<string, unknown> | null | undefined;
  if (candidate && typeof candidate === 'object') {
    if ('invoice' in candidate && candidate.invoice && typeof candidate.invoice === 'object') {
      candidate = candidate.invoice as Record<string, unknown>;
    } else if ('data' in candidate && candidate.data && typeof candidate.data === 'object') {
      candidate = candidate.data as Record<string, unknown>;
    }
  }

  const resolvedId = getInvoiceId(candidate as Partial<InvoiceRecord> | null | undefined);
  if (!candidate || !resolvedId) {
    console.error(`[invoiceApi] Response missing valid invoice ID (${context}):`, raw);
    throw new Error('Invoice response did not include a valid database ID.');
  }

  return {
    ...(candidate as unknown as InvoiceRecord),
    _id: resolvedId,
    id: resolvedId,
  };
}

function assertValidRequestInvoiceId(id: string, context: string): string {
  const trimmed = typeof id === 'string' ? id.trim() : '';
  if (isStaticSampleId(trimmed)) {
    console.error(`[invoiceApi.${context}] Static sample ID cannot be queried as an invoice record:`, id);
    throw new Error(`Sample template "${trimmed}" must be extracted first before opening review.`);
  }
  if (!isValidInvoiceId(trimmed)) {
    console.error(`[invoiceApi.${context}] Refused API request with invalid invoice ID:`, id);
    throw new Error('Invalid or missing invoice ID.');
  }
  return trimmed;
}

export function extractApiErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const serverMsg = err.response?.data?.error;
    if (typeof serverMsg === 'string' && serverMsg.trim()) {
      return serverMsg;
    }
    if (err.message) return err.message;
  }
  if (err instanceof Error) return err.message;
  return 'An unexpected error occurred.';
}

export const invoiceApi = {
  async getDashboardStats(): Promise<DashboardStats> {
    const { data } = await apiClient.get<DashboardStats>('/dashboard/stats');
    const recentInvoices = Array.isArray(data?.recentInvoices)
      ? data.recentInvoices
          .filter((item) => Boolean(getInvoiceId(item)))
          .map((item) => normalizeInvoiceRecord(item, 'getDashboardStats.recentInvoices'))
      : [];
    return {
      ...data,
      recentInvoices,
    };
  },

  async listInvoices(params?: {
    search?: string;
    status?: ValidationStatus | 'ALL';
    sortBy?: 'createdAt' | 'invoiceDate' | 'total' | 'vendor' | 'confidence';
    sortOrder?: 'asc' | 'desc';
  }): Promise<InvoiceRecord[]> {
    const { data } = await apiClient.get<{ invoices: InvoiceRecord[] }>('/invoices', {
      params,
    });
    const list = Array.isArray(data?.invoices) ? data.invoices : [];
    return list
      .filter((item) => {
        const valid = Boolean(getInvoiceId(item));
        if (!valid) {
          console.error('[invoiceApi.listInvoices] Skipping invoice record without valid ID:', item);
        }
        return valid;
      })
      .map((item) => normalizeInvoiceRecord(item, 'listInvoices'));
  },

  async getInvoice(id: string): Promise<InvoiceRecord> {
    const validId = assertValidRequestInvoiceId(id, 'getInvoice');
    const { data } = await apiClient.get<InvoiceRecord>(
      `/invoices/${encodeURIComponent(validId)}`
    );
    return normalizeInvoiceRecord(data, 'getInvoice');
  },

  async extractFile(file: File): Promise<InvoiceRecord> {
    const formData = new FormData();
    formData.append('file', file);
    const { data } = await apiClient.post<InvoiceRecord>('/invoices/extract', formData);
    return normalizeInvoiceRecord(data, 'extractFile');
  },

  async extractText(text: string, filename?: string): Promise<InvoiceRecord> {
    const { data } = await apiClient.post<InvoiceRecord>('/invoices/text-extract', {
      text,
      filename,
    });
    return normalizeInvoiceRecord(data, 'extractText');
  },

  async demoExtractFile(file: File): Promise<InvoiceRecord> {
    const formData = new FormData();
    formData.append('file', file);
    const { data } = await apiClient.post<InvoiceRecord>('/invoices/demo-extract', formData);
    return normalizeInvoiceRecord(data, 'demoExtractFile');
  },

  async demoExtractText(text: string, filename?: string): Promise<InvoiceRecord> {
    const { data } = await apiClient.post<InvoiceRecord>('/invoices/demo-extract', {
      text,
      filename,
    });
    return normalizeInvoiceRecord(data, 'demoExtractText');
  },

  async updateInvoice(
    id: string,
    extractedData: ExtractedInvoiceData
  ): Promise<InvoiceRecord> {
    const validId = assertValidRequestInvoiceId(id, 'updateInvoice');
    const { data } = await apiClient.put<InvoiceRecord>(
      `/invoices/${encodeURIComponent(validId)}`,
      {
        extractedData,
      }
    );
    return normalizeInvoiceRecord(data, 'updateInvoice');
  },

  async revalidateInvoice(
    id: string,
    extractedData?: ExtractedInvoiceData
  ): Promise<InvoiceRecord> {
    const validId = assertValidRequestInvoiceId(id, 'revalidateInvoice');
    const { data } = await apiClient.post<InvoiceRecord>(
      `/invoices/${encodeURIComponent(validId)}/revalidate`,
      extractedData ? { extractedData } : {}
    );
    return normalizeInvoiceRecord(data, 'revalidateInvoice');
  },

  async deleteInvoice(id: string): Promise<void> {
    const validId = assertValidRequestInvoiceId(id, 'deleteInvoice');
    await apiClient.delete(`/invoices/${encodeURIComponent(validId)}`);
  },

  getCsvExportUrl(options?: { id?: string; ids?: string[] }): string {
    if (options?.id && isValidInvoiceId(options.id)) {
      return `/api/invoices/export/csv?id=${encodeURIComponent(options.id.trim())}`;
    }
    if (options?.ids && options.ids.length > 0) {
      const validIds = options.ids.filter((item) => isValidInvoiceId(item));
      if (validIds.length > 0) {
        return `/api/invoices/export/csv?ids=${encodeURIComponent(validIds.join(','))}`;
      }
    }
    return '/api/invoices/export/csv';
  },

  async listSamples(): Promise<SampleInvoiceMeta[]> {
    const { data } = await apiClient.get<{ samples: SampleInvoiceMeta[] }>('/samples');
    return Array.isArray(data?.samples) ? data.samples : [];
  },

  async extractSample(sampleId: string): Promise<InvoiceRecord> {
    const { data } = await apiClient.post<InvoiceRecord>(
      `/samples/${encodeURIComponent(sampleId)}/extract`
    );
    return normalizeInvoiceRecord(data, 'extractSample');
  },

  async loadSampleDemo(sampleId: string): Promise<InvoiceRecord> {
    const { data } = await apiClient.post<InvoiceRecord>(
      `/samples/${encodeURIComponent(sampleId)}/demo`
    );
    return normalizeInvoiceRecord(data, 'loadSampleDemo');
  },

  async getSystemStatus(): Promise<SystemStatus> {
    const { data } = await apiClient.get<SystemStatus>('/system/status');
    return data;
  },
};
