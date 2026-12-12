import { GoogleGenAI, Type } from '@google/genai';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { z } from 'zod';
import type { ExtractedInvoiceData } from '../types/invoice.ts';
import type { ProcessedDocument } from './documentProcessor.ts';

export const GEMINI_MODEL = 'gemini-4-hydrogen';

const LineItemZod = z.object({
  description: z.string().nullable().describe('Line item description exactly as shown'),
  quantity: z.number().nullable().describe('Numeric quantity of items'),
  unit_price: z.number().nullable().describe('Price per unit with decimal precision'),
  amount: z.number().nullable().describe('Line total amount shown on the document'),
});

const InvoiceExtractionZod = z.object({
  vendor: z.object({
    name: z.string().nullable().describe('Vendor or supplier legal/business name'),
    address: z.string().nullable().describe('Vendor mailing address if present'),
  }),
  invoice_number: z.string().nullable().describe('Invoice or receipt identifier'),
  invoice_date: z.string().nullable().describe('Invoice issue date (prefer YYYY-MM-DD when unambiguous, otherwise as printed)'),
  due_date: z.string().nullable().describe('Payment due date if present, otherwise null'),
  currency: z.string().nullable().describe('Currency code or symbol e.g. USD, EUR, INR, GBP, $'),
  line_items: z.array(LineItemZod).describe('All line items present on the invoice'),
  subtotal: z.number().nullable().describe('Subtotal before tax/discount/additional charges, or null if absent'),
  tax: z.number().nullable().describe('Tax amount (VAT/GST/sales tax) or null if absent'),
  discount: z.number().nullable().describe('Discount amount (positive number) or null if absent'),
  additional_charges: z.number().nullable().describe('Shipping, handling, service fee, or other additional charges, or null if absent'),
  total: z.number().nullable().describe('Final grand total amount on the invoice'),
  extraction_confidence: z.number().min(0).max(1).nullable().describe('Self-assessed extraction confidence from 0.0 to 1.0'),
});

const SYSTEM_PROMPT = `You are a professional invoice and receipt data extraction engine.
Read the provided invoice carefully and extract ONLY information explicitly present in the document.
Rules:
1. Never invent, guess, or fabricate missing information. Use null for any unavailable field.
2. Never auto-correct arithmetic errors on the invoice—extract the exact printed numbers (quantity, unit_price, amount, subtotal, tax, discount, additional_charges, total) so downstream validation can detect discrepancies.
3. Preserve exact decimal precision from the document.
4. Identify the currency code or symbol accurately (e.g., USD, EUR, GBP, INR, CAD, JPY).
5. Extract all line items completely.
6. Handle varied layouts (corporate invoices, thermal receipts, SaaS bills, freight invoices, multi-tax formats).
7. Distinguish clearly between subtotal, tax, discount, additional_charges, and grand total.
8. Return structured JSON matching the exact schema only.`;

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(String(value).replace(/,/g, '').trim());
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 10000) / 10000;
}

function toNullableString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const str = String(value).trim();
  return str.length > 0 ? str : null;
}

export function normalizeExtractedInvoice(raw: any): {
  extractedData: ExtractedInvoiceData;
  aiConfidence: number | null;
} {
  const vendorObj = raw?.vendor && typeof raw.vendor === 'object' ? raw.vendor : {};
  const rawItems = Array.isArray(raw?.line_items) ? raw.line_items : [];

  const extractedData: ExtractedInvoiceData = {
    vendor: {
      name: toNullableString(vendorObj.name),
      address: toNullableString(vendorObj.address),
    },
    invoice_number: toNullableString(raw?.invoice_number),
    invoice_date: toNullableString(raw?.invoice_date),
    due_date: toNullableString(raw?.due_date),
    currency: toNullableString(raw?.currency),
    line_items: rawItems.map((item: any) => ({
      description: toNullableString(item?.description),
      quantity: toNullableNumber(item?.quantity),
      unit_price: toNullableNumber(item?.unit_price),
      amount: toNullableNumber(item?.amount),
    })),
    subtotal: toNullableNumber(raw?.subtotal),
    tax: toNullableNumber(raw?.tax),
    discount: toNullableNumber(raw?.discount),
    additional_charges: toNullableNumber(raw?.additional_charges),
    total: toNullableNumber(raw?.total),
  };

  const rawConf = toNullableNumber(raw?.extraction_confidence);
  const aiConfidence =
    rawConf !== null ? Math.min(1, Math.max(0, rawConf)) : null;

  return { extractedData, aiConfidence };
}

function getApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets to run AI extraction.'
    );
  }
  return apiKey;
}

async function extractViaLangChain(
  doc: ProcessedDocument,
  apiKey: string
): Promise<any> {
  const llm = new ChatGoogleGenerativeAI({
    model: GEMINI_MODEL,
    apiKey,
    customHeaders: {
      'User-Agent': 'aistudio-build',
    },
  });

  const structuredModel = llm.withStructuredOutput(InvoiceExtractionZod, {
    name: 'extract_invoice_data',
  });

  const messages: Array<SystemMessage | HumanMessage> = [
    new SystemMessage(SYSTEM_PROMPT),
  ];

  if (doc.kind === 'image' && doc.base64Data) {
    messages.push(
      new HumanMessage({
        content: [
          {
            type: 'text',
            text: 'Extract all structured invoice/receipt fields from this document image. Follow the exact schema and preserve printed numbers.',
          },
          {
            type: 'image_url',
            image_url: `data:${doc.mimeType};base64,${doc.base64Data}`,
          },
        ],
      })
    );
  } else if (doc.kind === 'pdf' && !doc.needsMultimodal && doc.extractedText) {
    messages.push(
      new HumanMessage(
        `Extract structured invoice data from the following PDF invoice text:\n\n---\n${doc.extractedText}\n---`
      )
    );
  } else if (doc.kind === 'text' || doc.kind === 'json') {
    messages.push(
      new HumanMessage(
        `Extract structured invoice data from the following invoice content:\n\n---\n${doc.extractedText}\n---`
      )
    );
  } else {
    throw new Error('LANGCHAIN_USE_MULTIMODAL_GENAI');
  }

  return await structuredModel.invoke(messages);
}

async function extractViaGoogleGenAI(
  doc: ProcessedDocument,
  apiKey: string
): Promise<any> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (doc.base64Data && (doc.kind === 'image' || doc.needsMultimodal)) {
    parts.push({
      inlineData: {
        mimeType: doc.mimeType,
        data: doc.base64Data,
      },
    });
    parts.push({
      text: doc.extractedText
        ? `Extract structured invoice data from the attached document. Supplemental extracted text:\n${doc.extractedText}`
        : 'Extract all structured invoice and receipt fields from the attached document.',
    });
  } else {
    parts.push({
      text: `Extract structured invoice data from the following invoice content:\n\n---\n${doc.extractedText}\n---`,
    });
  }

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: { parts },
    config: {
      systemInstruction: SYSTEM_PROMPT,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          vendor: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, nullable: true },
              address: { type: Type.STRING, nullable: true },
            },
            required: ['name', 'address'],
          },
          invoice_number: { type: Type.STRING, nullable: true },
          invoice_date: { type: Type.STRING, nullable: true },
          due_date: { type: Type.STRING, nullable: true },
          currency: { type: Type.STRING, nullable: true },
          line_items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                description: { type: Type.STRING, nullable: true },
                quantity: { type: Type.NUMBER, nullable: true },
                unit_price: { type: Type.NUMBER, nullable: true },
                amount: { type: Type.NUMBER, nullable: true },
              },
              required: ['description', 'quantity', 'unit_price', 'amount'],
            },
          },
          subtotal: { type: Type.NUMBER, nullable: true },
          tax: { type: Type.NUMBER, nullable: true },
          discount: { type: Type.NUMBER, nullable: true },
          additional_charges: { type: Type.NUMBER, nullable: true },
          total: { type: Type.NUMBER, nullable: true },
          extraction_confidence: { type: Type.NUMBER, nullable: true },
        },
        required: [
          'vendor',
          'invoice_number',
          'invoice_date',
          'due_date',
          'currency',
          'line_items',
          'subtotal',
          'tax',
          'discount',
          'additional_charges',
          'total',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response during invoice extraction.');
  }

  try {
    return JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned malformed JSON that could not be parsed.');
  }
}

export async function extractInvoiceWithGemini(doc: ProcessedDocument): Promise<{
  extractedData: ExtractedInvoiceData;
  aiConfidence: number | null;
  pipeline: 'langchain-google-genai' | 'google-genai-multimodal';
}> {
  const apiKey = getApiKey();

  try {
    const raw = await extractViaLangChain(doc, apiKey);
    const normalized = normalizeExtractedInvoice(raw);
    return {
      ...normalized,
      pipeline: 'langchain-google-genai',
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Auth / quota errors should surface immediately
    if (
      message.includes('free tier is not available') ||
      message.includes('set up billing')
    ) {
      throw new Error(
        'The Gemini API free tier is not available for the configured project key. Please select a billing-enabled Gemini API key in Settings > Secrets.'
      );
    }
    if (
      message.includes('API_KEY_INVALID') ||
      message.includes('PERMISSION_DENIED') ||
      message.includes('403')
    ) {
      throw new Error(
        'Gemini API authentication failed. Please check GEMINI_API_KEY in Settings > Secrets.'
      );
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      throw new Error(
        'Gemini API rate limit reached (429). Please retry shortly or check your API quota.'
      );
    }

    // For scanned PDFs or LangChain schema compatibility quirks, use @google/genai multimodal structured extraction
    try {
      const raw = await extractViaGoogleGenAI(doc, apiKey);
      const normalized = normalizeExtractedInvoice(raw);
      return {
        ...normalized,
        pipeline: 'google-genai-multimodal',
      };
    } catch (fallbackErr) {
      const fbMsg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
      if (
        fbMsg.includes('free tier is not available') ||
        fbMsg.includes('set up billing')
      ) {
        throw new Error(
          'The Gemini API free tier is not available for the configured project key. Please select a billing-enabled Gemini API key in Settings > Secrets.'
        );
      }
      if (fbMsg.includes('API_KEY_INVALID') || fbMsg.includes('PERMISSION_DENIED')) {
        throw new Error(
          'Gemini API authentication failed. Please verify GEMINI_API_KEY in Settings > Secrets.'
        );
      }
      if (fbMsg.includes('RESOURCE_EXHAUSTED') || fbMsg.includes('429')) {
        throw new Error(
          'Gemini API quota exceeded (429). Please wait a moment and try again.'
        );
      }
      throw new Error(`Invoice extraction failed: ${fbMsg}`);
    }
  }
}
