export type InvoiceDirection = 'income' | 'expense';

export type InvoiceStatus = 'pending' | 'overdue' | 'paid';

export type ReminderChannel = 'email' | 'whatsapp' | 'manual';

export interface Invoice {
  id: string;
  user_id: string;
  direction: InvoiceDirection;
  counterparty_name: string;
  counterparty_phone: string | null;
  counterparty_email: string | null;
  invoice_number: string | null;
  issue_date: string;
  due_date: string;
  subtotal: number;
  tax: number;
  total: number;
  currency: string;
  status: InvoiceStatus;
  receipt_path: string | null;
  receipt_mime_type: string | null;
  notes: string | null;
  last_reminder_sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReminderLog {
  id: string;
  user_id: string;
  invoice_id: string;
  channel: ReminderChannel;
  recipient: string | null;
  message_preview: string | null;
  sent_at: string;
  created_at: string;
}

export interface ExtractedInvoiceData {
  counterparty_name: string;
  phone: string;
  email: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  subtotal: number;
  tax: number;
  total: number;
  currency: string;
  suggested_direction: InvoiceDirection;
}

export const DIRECTION_LABELS: Record<InvoiceDirection, string> = {
  income: 'Income (Customer owes me)',
  expense: 'Expense (I owe supplier)',
};
