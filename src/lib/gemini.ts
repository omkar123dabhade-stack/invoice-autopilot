import { GoogleGenAI, Type, type Schema } from '@google/genai';
import { todayIsoDate } from './formatters';
import type { ExtractedInvoiceData } from '../types/invoice';

const geminiApiKey =
  (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim() ?? '';

export const isGeminiConfigured =
  Boolean(geminiApiKey) && !geminiApiKey.includes('your-gemini-api-key');

const INVOICE_EXTRACTION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    counterparty_name: {
      type: Type.STRING,
      description: 'Vendor, merchant, supplier, or customer name on the invoice/receipt.',
    },
    phone: {
      type: Type.STRING,
      description: 'Phone number of the vendor or customer, or empty string if absent.',
    },
    email: {
      type: Type.STRING,
      description: 'Email address of the vendor or customer, or empty string if absent.',
    },
    invoice_number: {
      type: Type.STRING,
      description: 'Invoice or receipt reference number, or empty string if absent.',
    },
    issue_date: {
      type: Type.STRING,
      description: 'Invoice/receipt date in YYYY-MM-DD format, or empty string if unknown.',
    },
    due_date: {
      type: Type.STRING,
      description: 'Payment due date in YYYY-MM-DD format, or empty string if unknown.',
    },
    subtotal: {
      type: Type.NUMBER,
      description: 'Subtotal before tax as a numeric value.',
    },
    tax: {
      type: Type.NUMBER,
      description: 'Total tax/VAT/GST amount as a numeric value.',
    },
    total: {
      type: Type.NUMBER,
      description: 'Final total amount due or paid as a numeric value.',
    },
    currency: {
      type: Type.STRING,
      description: '3-letter ISO 4217 currency code such as USD, EUR, GBP, INR.',
    },
    suggested_direction: {
      type: Type.STRING,
      enum: ['income', 'expense'],
      description:
        "Use 'income' if this looks like an invoice billed to a customer; use 'expense' if it looks like a vendor receipt or supplier bill.",
    },
  },
  required: [
    'counterparty_name',
    'phone',
    'email',
    'invoice_number',
    'issue_date',
    'due_date',
    'subtotal',
    'tax',
    'total',
    'currency',
    'suggested_direction',
  ],
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (!base64) {
        reject(new Error('Failed to encode file as base64.'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function normalizeIsoDate(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : fallback;
}

function toSafeMoney(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100) / 100;
}

export async function extractInvoiceFromFile(
  file: File
): Promise<ExtractedInvoiceData> {
  if (!isGeminiConfigured) {
    throw new Error(
      'Gemini API key is not configured. Add VITE_GEMINI_API_KEY to your .env file.'
    );
  }

  const base64Data = await fileToBase64(file);
  const mimeType = file.type || 'image/jpeg';

  const ai = new GoogleGenAI({ apiKey: geminiApiKey });
  const models = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;
  let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
  let lastError: unknown;

  for (const model of models) {
    try {
      response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  data: base64Data,
                  mimeType,
                },
              },
              {
                text: `Extract the billing details from this receipt or invoice image/PDF. Return strict JSON matching the schema. Use YYYY-MM-DD for dates (today is ${todayIsoDate()}). If due_date is missing on a receipt, leave it empty string. If subtotal is missing but total and tax are shown, compute subtotal = total - tax.`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: INVOICE_EXTRACTION_SCHEMA,
          temperature: 0.1,
        },
      });
      break;
    } catch (err) {
      lastError = err;
      const message = err instanceof Error ? err.message : String(err);
      const isNotFound = message.includes('404') || /not found/i.test(message);
      if (!isNotFound) {
        throw err;
      }
    }
  }

  if (!response) {
    throw lastError instanceof Error
      ? lastError
      : new Error('Gemini model request failed.');
  }

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const today = todayIsoDate();

  const total = toSafeMoney(parsed.total);
  const tax = toSafeMoney(parsed.tax);
  const rawSubtotal = toSafeMoney(parsed.subtotal);
  const subtotal =
    rawSubtotal > 0 ? rawSubtotal : Math.max(0, Math.round((total - tax) * 100) / 100);

  const issueDate = normalizeIsoDate(parsed.issue_date, today);
  const dueDate = normalizeIsoDate(parsed.due_date, issueDate);

  const currencyRaw =
    typeof parsed.currency === 'string' && parsed.currency.trim().length === 3
      ? parsed.currency.trim().toUpperCase()
      : 'USD';

  return {
    counterparty_name:
      typeof parsed.counterparty_name === 'string' && parsed.counterparty_name.trim()
        ? parsed.counterparty_name.trim()
        : 'Unknown Party',
    phone: typeof parsed.phone === 'string' ? parsed.phone.trim() : '',
    email: typeof parsed.email === 'string' ? parsed.email.trim() : '',
    invoice_number:
      typeof parsed.invoice_number === 'string' ? parsed.invoice_number.trim() : '',
    issue_date: issueDate,
    due_date: dueDate,
    subtotal,
    tax,
    total: total > 0 ? total : Math.round((subtotal + tax) * 100) / 100,
    currency: currencyRaw,
    suggested_direction:
      parsed.suggested_direction === 'income' ? 'income' : 'expense',
  };
}
