import fs from 'fs';
import path from 'path';
import { extractText, getDocumentProxy } from 'unpdf';

export interface ProcessedDocument {
  kind: 'pdf' | 'image' | 'text' | 'json';
  mimeType: string;
  extractedText: string;
  needsMultimodal: boolean;
  base64Data: string | null;
  pageCount: number;
}

export async function processUploadedDocument(
  filePath: string,
  mimeType: string,
  originalFilename?: string
): Promise<ProcessedDocument> {
  const buffer = fs.readFileSync(filePath);
  const ext = path.extname(originalFilename || filePath).toLowerCase();

  if (ext === '.pdf' || mimeType === 'application/pdf') {
    let pdfText = '';
    let pageCount = 1;
    try {
      const pdf = await getDocumentProxy(new Uint8Array(buffer), {
        verbosity: 0,
      });
      try {
        const result = await extractText(pdf, { mergePages: true });
        pdfText = typeof result.text === 'string' ? result.text.trim() : '';
        pageCount = result.totalPages || 1;
      } finally {
        await pdf.loadingTask.destroy();
      }
    } catch (err) {
      console.warn('[DocProcessor] PDF text extraction warning:', err);
      pdfText = '';
    }

    const nonWhitespaceLen = pdfText.replace(/\s+/g, '').length;
    const needsMultimodal = nonWhitespaceLen < 60;

    return {
      kind: 'pdf',
      mimeType: 'application/pdf',
      extractedText: pdfText,
      needsMultimodal,
      base64Data: buffer.toString('base64'),
      pageCount,
    };
  }

  if (ext === '.txt' || mimeType === 'text/plain') {
    return {
      kind: 'text',
      mimeType: 'text/plain',
      extractedText: buffer.toString('utf-8').trim(),
      needsMultimodal: false,
      base64Data: null,
      pageCount: 1,
    };
  }

  if (ext === '.json' || mimeType === 'application/json' || mimeType === 'text/json') {
    return {
      kind: 'json',
      mimeType: 'application/json',
      extractedText: buffer.toString('utf-8').trim(),
      needsMultimodal: false,
      base64Data: null,
      pageCount: 1,
    };
  }

  return {
    kind: 'image',
    mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
    extractedText: '',
    needsMultimodal: true,
    base64Data: buffer.toString('base64'),
    pageCount: 1,
  };
}

export function processRawTextDocument(text: string): ProcessedDocument {
  return {
    kind: 'text',
    mimeType: 'text/plain',
    extractedText: text.trim(),
    needsMultimodal: false,
    base64Data: null,
    pageCount: 1,
  };
}
