import { DIRECTION_LABELS, type Invoice } from '../types/invoice';

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function filterInvoicesByMonth(invoices: Invoice[], month: string): Invoice[] {
  if (!month || month === 'all') return invoices;
  return invoices.filter((inv) => {
    const issueMonth = (inv.issue_date || '').slice(0, 7);
    const dueMonth = (inv.due_date || '').slice(0, 7);
    return issueMonth === month || (!issueMonth && dueMonth === month);
  });
}

export function exportInvoicesToCsv(invoices: Invoice[], month: string): number {
  const rows = filterInvoicesByMonth(invoices, month);

  const headers = [
    'Invoice ID',
    'Type',
    'Tag',
    'Counterparty Name',
    'Email',
    'Phone',
    'Invoice Number',
    'Issue Date',
    'Due Date',
    'Currency',
    'Subtotal',
    'Tax',
    'Total',
    'Status',
    'Last Reminder Sent',
    'Notes',
  ];

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((inv) =>
      [
        inv.id,
        inv.direction,
        DIRECTION_LABELS[inv.direction],
        inv.counterparty_name,
        inv.counterparty_email ?? '',
        inv.counterparty_phone ?? '',
        inv.invoice_number ?? '',
        inv.issue_date,
        inv.due_date,
        inv.currency || 'USD',
        Number(inv.subtotal).toFixed(2),
        Number(inv.tax).toFixed(2),
        Number(inv.total).toFixed(2),
        inv.status,
        inv.last_reminder_sent_at ?? '',
        inv.notes ?? '',
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  const csvContent = `\uFEFF${csvLines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  const suffix = month === 'all' ? 'all-months' : month;
  anchor.href = url;
  anchor.download = `invoice-autopilot-${suffix}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);

  return rows.length;
}
