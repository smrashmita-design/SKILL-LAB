import type { ExtractedInvoiceData, ValidationResult } from '../types/invoice.ts';
import { runRuleValidation } from './ruleValidator.ts';

export async function validateInvoiceWithService(
  extractedData: ExtractedInvoiceData,
  aiConfidence: number | null = null
): Promise<{
  validation: ValidationResult;
  validationSource: 'python-fastapi' | 'node-rule-engine';
}> {
  const pythonUrl = process.env.PYTHON_VALIDATION_URL?.trim();

  if (pythonUrl) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      const endpoint = `${pythonUrl.replace(/\/+$/, '')}/validate-invoice`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          extracted_data: extractedData,
          ai_confidence: aiConfidence,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (response.ok) {
        const result = (await response.json()) as ValidationResult;
        return {
          validation: result,
          validationSource: 'python-fastapi',
        };
      }
    } catch {
      // Standalone Python FastAPI service not active on PYTHON_VALIDATION_URL; fall back to parity rule engine
    }
  }

  return {
    validation: runRuleValidation(extractedData, aiConfidence),
    validationSource: 'node-rule-engine',
  };
}

export async function checkPythonValidatorHealth(): Promise<{
  configured: boolean;
  reachable: boolean;
  url: string;
}> {
  const pythonUrl = (process.env.PYTHON_VALIDATION_URL || 'http://localhost:8000').trim();
  const configured = Boolean(process.env.PYTHON_VALIDATION_URL?.trim());
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${pythonUrl.replace(/\/+$/, '')}/health`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) {
      return { configured, reachable: false, url: pythonUrl };
    }
    const payload = (await res.json().catch(() => null)) as { service?: string } | null;
    const isValidator = payload?.service === 'invoiceiq-pydantic-validator';
    return { configured, reachable: isValidator, url: pythonUrl };
  } catch {
    return { configured, reachable: false, url: pythonUrl };
  }
}
