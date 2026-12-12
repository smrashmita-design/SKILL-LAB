import mongoose, { Schema } from 'mongoose';

const LineItemSchema = new Schema(
  {
    description: { type: String, default: null },
    quantity: { type: Number, default: null },
    unit_price: { type: Number, default: null },
    amount: { type: Number, default: null },
  },
  { _id: false }
);

const ValidationIssueSchema = new Schema(
  {
    field: { type: String, required: true },
    severity: { type: String, enum: ['error', 'warning'], required: true },
    message: { type: String, required: true },
    expected: { type: Schema.Types.Mixed, default: null },
    actual: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const InvoiceSchema = new Schema(
  {
    originalFilename: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true },
    fileSize: { type: Number, required: true, default: 0 },
    fileUrl: { type: String, default: null },
    fileStorageKey: { type: String, default: null },
    sourceType: {
      type: String,
      enum: ['upload', 'text', 'sample'],
      required: true,
      default: 'upload',
    },
    rawText: { type: String, default: null },
    extractedData: {
      vendor: {
        name: { type: String, default: null },
        address: { type: String, default: null },
      },
      invoice_number: { type: String, default: null },
      invoice_date: { type: String, default: null },
      due_date: { type: String, default: null },
      currency: { type: String, default: null },
      line_items: { type: [LineItemSchema], default: [] },
      subtotal: { type: Number, default: null },
      tax: { type: Number, default: null },
      discount: { type: Number, default: null },
      additional_charges: { type: Number, default: null },
      total: { type: Number, default: null },
    },
    validation: {
      is_valid: { type: Boolean, required: true, default: false },
      status: {
        type: String,
        enum: ['VERIFIED', 'NEEDS_REVIEW', 'FLAGGED'],
        required: true,
        default: 'NEEDS_REVIEW',
      },
      confidence: { type: Number, required: true, default: 0 },
      issues: { type: [ValidationIssueSchema], default: [] },
      missing_fields: { type: [String], default: [] },
      summary: {
        calculated_subtotal: { type: Number, default: 0 },
        expected_total: { type: Number, default: 0 },
        extracted_total: { type: Number, default: null },
        total_difference: { type: Number, default: null },
        line_item_count: { type: Number, default: 0 },
      },
    },
    confidenceScore: { type: Number, required: true, default: 0 },
    processingStatus: {
      type: String,
      enum: ['VERIFIED', 'NEEDS_REVIEW', 'FLAGGED', 'PENDING', 'ERROR'],
      required: true,
      default: 'NEEDS_REVIEW',
    },
    validationSource: {
      type: String,
      enum: ['python-fastapi', 'node-rule-engine'],
      default: 'node-rule-engine',
    },
    aiModel: { type: String, default: 'gemini-4-hydrogen' },
    isSyntheticSample: { type: Boolean, default: false },
  },
  {
    timestamps: true,
  }
);

InvoiceSchema.index({ createdAt: -1 });
InvoiceSchema.index({ processingStatus: 1 });
InvoiceSchema.index({ 'extractedData.vendor.name': 1 });

export const InvoiceModel =
  mongoose.models.Invoice || mongoose.model('Invoice', InvoiceSchema);
