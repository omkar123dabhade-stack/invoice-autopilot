import { useState } from 'react';
import {
  AlertCircle,
  CheckCheck,
  CheckCircle2,
  Clock,
  Mail,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import {
  daysOverdue,
  formatCurrency,
  formatDate,
  formatDateTime,
  sanitizePhoneForWhatsApp,
} from '../lib/formatters';
import type { Invoice, ReminderChannel, ReminderLog } from '../types/invoice';

interface OverdueQueueViewProps {
  invoices: Invoice[];
  reminderLogs: ReminderLog[];
  onMarkReminderSent: (
    invoice: Invoice,
    channel: ReminderChannel,
    recipient: string | null,
    messagePreview: string
  ) => Promise<void>;
  onMarkPaid: (invoice: Invoice) => Promise<void>;
}

function buildReminderMessage(invoice: Invoice, overdueDays: number): string {
  const ref = invoice.invoice_number ? ` (#${invoice.invoice_number})` : '';
  const amount = formatCurrency(invoice.total, invoice.currency);
  const due = formatDate(invoice.due_date);
  return `Hi ${invoice.counterparty_name},\n\nFriendly reminder that invoice${ref} for ${amount} was due on ${due} (${overdueDays} day${overdueDays === 1 ? '' : 's'} ago).\n\nPlease let me know when payment is scheduled or if you need another copy of the invoice.\n\nThank you!`;
}

export function OverdueQueueView({
  invoices,
  reminderLogs,
  onMarkReminderSent,
  onMarkPaid,
}: OverdueQueueViewProps) {
  const [selectedChannels, setSelectedChannels] = useState<
    Record<string, ReminderChannel>
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const overdueIncomeInvoices = invoices
    .filter((inv) => inv.direction === 'income' && inv.status === 'overdue')
    .sort((a, b) => a.due_date.localeCompare(b.due_date));

  const pastDuePendingIncomeCount = invoices.filter(
    (inv) =>
      inv.direction === 'income' &&
      inv.status === 'pending' &&
      daysOverdue(inv.due_date) > 0
  ).length;

  function setDraftChannel(invoiceId: string, channel: ReminderChannel) {
    setSelectedChannels((prev) => ({ ...prev, [invoiceId]: channel }));
  }

  async function handleConfirmSent(invoice: Invoice, messagePreview: string) {
    const channel = selectedChannels[invoice.id] ?? 'manual';
    const recipient =
      channel === 'email'
        ? invoice.counterparty_email
        : channel === 'whatsapp'
          ? invoice.counterparty_phone
          : invoice.counterparty_email || invoice.counterparty_phone;

    setBusyId(invoice.id);
    try {
      await onMarkReminderSent(invoice, channel, recipient, messagePreview);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-5">
      <div className="glass-panel rounded-3xl p-5 sm:p-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
            <ShieldCheck className="h-4 w-4" />
            Manual-Approval Guardrail Active
          </div>
          <h2 className="text-xl font-bold text-white">Overdue Approval Queue</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Nothing sends automatically. Draft an email or WhatsApp message, review it in your own app, then log the reminder.
          </p>
        </div>

        <div className="shrink-0 rounded-2xl border border-rose-400/30 bg-rose-500/15 px-4 py-3 text-center">
          <p className="text-2xl font-bold text-rose-200">{overdueIncomeInvoices.length}</p>
          <p className="text-[11px] font-medium uppercase tracking-wider text-rose-300/80">
            Awaiting Action
          </p>
        </div>
      </div>

      {pastDuePendingIncomeCount > 0 && (
        <div className="glass-card rounded-2xl border-amber-400/25 bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
          <p>
            You also have {pastDuePendingIncomeCount} pending Income invoice
            {pastDuePendingIncomeCount === 1 ? '' : 's'} past due date that the daily{' '}
            <code className="rounded bg-black/40 px-1 py-0.5">pg_cron</code> job will
            promote to overdue at midnight UTC.
          </p>
        </div>
      )}

      {overdueIncomeInvoices.length === 0 ? (
        <div className="glass-panel rounded-3xl py-14 px-6 text-center space-y-2.5">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
          <h3 className="text-base font-semibold text-white">
            All caught up on overdue receivables
          </h3>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
            Any Income invoice marked overdue (manually or by the daily pg_cron job) will appear here with one-click Email and WhatsApp drafts.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {overdueIncomeInvoices.map((inv) => {
            const overdueDays = Math.max(1, daysOverdue(inv.due_date));
            const message = buildReminderMessage(inv, overdueDays);
            const subject = `Payment Reminder: Invoice ${inv.invoice_number ? `#${inv.invoice_number}` : ''} (${formatCurrency(inv.total, inv.currency)})`;

            const emailTarget = inv.counterparty_email?.trim() ?? '';
            const gmailHref = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(emailTarget)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;

            const waDigits = sanitizePhoneForWhatsApp(inv.counterparty_phone);
            const waHref = waDigits
              ? `https://wa.me/${waDigits}?text=${encodeURIComponent(message)}`
              : `https://wa.me/?text=${encodeURIComponent(message)}`;

            const logsForInvoice = reminderLogs.filter(
              (log) => log.invoice_id === inv.id
            );
            const chosenChannel = selectedChannels[inv.id] ?? 'manual';
            const isBusy = busyId === inv.id;

            return (
              <article
                key={inv.id}
                className="glass-panel rounded-3xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-bold text-white">
                        {inv.counterparty_name}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {inv.invoice_number ? `Invoice #${inv.invoice_number} · ` : ''}
                        Due {formatDate(inv.due_date)}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-rose-400/35 bg-rose-500/15 px-3 py-1 text-xs font-semibold text-rose-200">
                      {overdueDays}d overdue
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-950/55 border border-white/10 px-4 py-3">
                    <div>
                      <span className="text-[11px] uppercase tracking-wider text-slate-400">
                        Amount Due
                      </span>
                      <p className="text-xl font-bold text-white">
                        {formatCurrency(inv.total, inv.currency)}
                      </p>
                    </div>
                    <div className="text-right text-xs text-slate-400 space-y-0.5">
                      <div>{emailTarget || 'No email saved'}</div>
                      <div>{inv.counterparty_phone || 'No phone saved'}</div>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3 text-xs text-slate-300 whitespace-pre-line leading-relaxed max-h-32 overflow-y-auto">
                    {message}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-slate-500" />
                      Last reminder: {formatDateTime(inv.last_reminder_sent_at)}
                    </span>
                    <span>
                      {logsForInvoice.length} logged reminder
                      {logsForInvoice.length === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-white/10">
                  <div className="grid grid-cols-2 gap-2.5">
                    <a
                      href={gmailHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setDraftChannel(inv.id, 'email')}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-400/35 bg-indigo-500/20 px-3 py-2.5 text-xs sm:text-sm font-semibold text-indigo-100 transition hover:bg-indigo-500/30"
                    >
                      <Mail className="h-4 w-4 shrink-0" />
                      Draft Email
                    </a>

                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setDraftChannel(inv.id, 'whatsapp')}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/20 px-3 py-2.5 text-xs sm:text-sm font-semibold text-emerald-100 transition hover:bg-emerald-500/30"
                    >
                      <MessageCircle className="h-4 w-4 shrink-0" />
                      Draft WhatsApp
                    </a>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleConfirmSent(inv, message)}
                      className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3 py-2.5 text-xs sm:text-sm font-semibold text-cyan-100 transition hover:bg-cyan-500/25 disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCheck className="h-4 w-4" />
                      {isBusy
                        ? 'Logging...'
                        : `Mark Reminder Sent (${chosenChannel})`}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyId(inv.id);
                        try {
                          await onMarkPaid(inv);
                        } finally {
                          setBusyId(null);
                        }
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2.5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      Paid
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
