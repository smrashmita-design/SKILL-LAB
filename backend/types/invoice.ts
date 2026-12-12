export interface InvoiceVendor {
  name: string | null;
  address: string | null;
}

export interface InvoiceLineItem {
  description: string | null;
  quantity: number | null;
  unit_price: number | null;
  amount: number | null;
}

export interface ExtractedInvoiceData {
  vendor: InvoiceVendor;
  invoice_number: string | null;
  invoice_date: string | null;
  due_date: string | null;
  currency: string | null;
  line_items: InvoiceLineItem[];
  subtotal: number | null;
  tax: number | null;
  discount: number | null;
  additional_charges: number | null;
  total: number | null;
}

export type ValidationStatus = 'VERIFIED' | 'NEEDS_REVIEW' | 'FLAGGED';
export type IssueSeverity = 'error' | 'warning';

export interface ValidationIssue {
  field: string;
  severity: IssueSeverity;
  message: string;
  expected?: number | string | null;
  actual?: number | string | null;
}

export interface ValidationSummary {
  calculated_subtotal: number;
  expected_total: number;
  extracted_total: number | null;
  total_difference: number | null;
  line_item_count: number;
}

export interface ValidationResult {
  is_valid: boolean;
  status: ValidationStatus;
  confidence: number;
  issues: ValidationIssue[];
  missing_fields: string[];
  summary: ValidationSummary;
}

export type InvoiceSourceType = 'upload' | 'text' | 'sample';

export interface InvoiceRecord {
  _id: string;
  id?: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  fileUrl: string | null;
  fileStorageKey: string | null;
  sourceType: InvoiceSourceType;
  rawText: string | null;
  extractedData: ExtractedInvoiceData;
  validation: ValidationResult;
  confidenceScore: number;
  processingStatus: ValidationStatus | 'PENDING' | 'ERROR';
  validationSource: 'python-fastapi' | 'node-rule-engine';
  aiModel: string;
  isSyntheticSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardStatsResponse {
  totalInvoices: number;
  verifiedInvoices: number;
  reviewRequiredInvoices: number;
  flaggedInvoices: number;
  needsReviewInvoices: number;
  averageConfidence: number;
  activitySeries: Array<{
    date: string;
    label: string;
    total: number;
    verified: number;
    flagged: number;
  }>;
  statusDistribution: Array<{
    name: string;
    value: number;
    status: ValidationStatus;
  }>;
  recentInvoices: InvoiceRecord[];
}
