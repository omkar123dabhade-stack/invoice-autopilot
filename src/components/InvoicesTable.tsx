import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  Mail,
  Phone,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { formatCurrency, formatDate } from '../lib/formatters';
import {
  DIRECTION_LABELS,
  type Invoice,
  type InvoiceDirection,
  type InvoiceStatus,
} from '../types/invoice';

interface InvoicesTableProps {
  invoices: Invoice[];
  loading: boolean;
  onUpdateStatus: (invoice: Invoice, nextStatus: InvoiceStatus) => Promise<void>;
  onDelete: (invoice: Invoice) => Promise<void>;
  onViewReceipt: (invoice: Invoice) => Promise<void>;
}

const STATUS_BADGE: Record<InvoiceStatus, string> = {
  pending: 'bg-amber-500/15 text-amber-200 border-amber-400/30',
  overdue: 'bg-rose-500/15 text-rose-200 border-rose-400/35',
  paid: 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30',
};

const DIRECTION_BADGE: Record<InvoiceDirection, string> = {
  income: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/30',
  expense: 'bg-purple-500/15 text-purple-200 border-purple-400/30',
};

export function InvoicesTable({
  invoices,
  loading,
  onUpdateStatus,
  onDelete,
  onViewReceipt,
}: InvoicesTableProps) {
  const [search, setSearch] = useState('');
  const [directionFilter, setDirectionFilter] = useState<'all' | InvoiceDirection>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const normalizedQuery = search.trim().toLowerCase();

  const filtered = invoices.filter((inv) => {
    if (directionFilter !== 'all' && inv.direction !== directionFilter) return false;
    if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
    if (!normalizedQuery) return true;

    const haystack = [
      inv.counterparty_name,
      inv.counterparty_email,
      inv.counterparty_phone,
      inv.invoice_number,
      inv.notes,
      inv.status,
      DIRECTION_LABELS[inv.direction],
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return haystack.includes(normalizedQuery);
  });

  async function handleAction(id: string, fn: () => Promise<void>) {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="glass-panel rounded-3xl p-4 sm:p-6 space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white">All Invoices & Bills</h2>
          <p className="text-xs text-slate-400">
            Search and filter across customer receivables and supplier payables.
          </p>
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, phone, #..."
            className="glass-input w-full rounded-xl py-2.5 pl-10 pr-4 text-sm placeholder:text-slate-500"
          />
        </div>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { value: 'all', label: 'All Types' },
              { value: 'income', label: DIRECTION_LABELS.income },
              { value: 'expense', label: DIRECTION_LABELS.expense },
            ] as const
          ).map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setDirectionFilter(item.value)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium border transition cursor-pointer ${
                directionFilter === item.value
                  ? 'bg-indigo-500/25 border-indigo-400/50 text-white'
                  : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['all', 'pending', 'overdue', 'paid'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-xl px-2.5 py-1.5 text-xs font-medium capitalize border transition cursor-pointer ${
                statusFilter === status
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-100'
                  : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-slate-200'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-400">Loading invoices...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] py-12 px-4 text-center space-y-2">
          <FileText className="mx-auto h-8 w-8 text-slate-500" />
          <p className="text-sm font-medium text-slate-300">
            {invoices.length === 0
              ? 'No invoices saved yet'
              : 'No invoices match your search or filters'}
          </p>
          <p className="text-xs text-slate-500">
            {invoices.length === 0
              ? 'Tap "Upload Bill" to scan a receipt photo or PDF with Gemini.'
              : 'Try clearing the search bar or changing your filter pills.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile-first card list */}
          <div className="space-y-3 md:hidden">
            {filtered.map((inv) => {
              const isBusy = busyId === inv.id;
              return (
                <article
                  key={inv.id}
                  className="glass-card rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-white">
                        {inv.counterparty_name}
                      </h3>
                      {inv.invoice_number && (
                        <p className="text-xs text-slate-400">#{inv.invoice_number}</p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${STATUS_BADGE[inv.status]}`}
                    >
                      {inv.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${DIRECTION_BADGE[inv.direction]}`}
                    >
                      {DIRECTION_LABELS[inv.direction]}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-950/50 p-3 text-xs">
                    <div>
                      <span className="text-slate-400">Total</span>
                      <p className="text-base font-bold text-white">
                        {formatCurrency(inv.total, inv.currency)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Sub {formatCurrency(inv.subtotal, inv.currency)} · Tax{' '}
                        {formatCurrency(inv.tax, inv.currency)}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-400">Due Date</span>
                      <p className="font-medium text-slate-200">{formatDate(inv.due_date)}</p>
                      <p className="text-[11px] text-slate-500">
                        Issued {formatDate(inv.issue_date)}
                      </p>
                    </div>
                  </div>

                  {(inv.counterparty_email || inv.counterparty_phone) && (
                    <div className="flex flex-wrap gap-3 text-xs text-slate-400">
                      {inv.counterparty_email && (
                        <span className="inline-flex items-center gap-1 truncate">
                          <Mail className="h-3.5 w-3.5 text-slate-500" />
                          {inv.counterparty_email}
                        </span>
                      )}
                      {inv.counterparty_phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5 text-slate-500" />
                          {inv.counterparty_phone}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {inv.status !== 'paid' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleAction(inv.id, () => onUpdateStatus(inv, 'paid'))
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark Paid
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleAction(inv.id, () => onUpdateStatus(inv, 'pending'))
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-50 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reopen
                      </button>
                    )}

                    {inv.receipt_path && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAction(inv.id, () => onViewReceipt(inv))}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-50 cursor-pointer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Receipt
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAction(inv.id, () => onDelete(inv))}
                      aria-label={`Delete invoice ${inv.counterparty_name}`}
                      className="ml-auto inline-flex items-center gap-1 rounded-xl bg-rose-500/10 border border-rose-400/20 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop glass table */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-white/10 bg-slate-950/35">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/10 bg-white/[0.03] text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3.5 font-semibold">Party & Contact</th>
                  <th className="px-4 py-3.5 font-semibold">Tag</th>
                  <th className="px-4 py-3.5 font-semibold">Due Date</th>
                  <th className="px-4 py-3.5 font-semibold text-right">Subtotal / Tax</th>
                  <th className="px-4 py-3.5 font-semibold text-right">Total</th>
                  <th className="px-4 py-3.5 font-semibold">Status</th>
                  <th className="px-4 py-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {filtered.map((inv) => {
                  const isBusy = busyId === inv.id;
                  return (
                    <tr key={inv.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="px-4 py-3.5 align-top">
                        <div className="font-semibold text-white">
                          {inv.counterparty_name}
                          {inv.invoice_number && (
                            <span className="ml-2 text-xs font-normal text-slate-400">
                              #{inv.invoice_number}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-400">
                          {inv.counterparty_email && <span>{inv.counterparty_email}</span>}
                          {inv.counterparty_phone && <span>{inv.counterparty_phone}</span>}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`inline-block rounded-lg border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${DIRECTION_BADGE[inv.direction]}`}
                        >
                          {DIRECTION_LABELS[inv.direction]}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <div className="text-slate-200 font-medium">
                          {formatDate(inv.due_date)}
                        </div>
                        <div className="text-xs text-slate-500">
                          Issued {formatDate(inv.issue_date)}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top text-right whitespace-nowrap text-xs text-slate-400">
                        <div>{formatCurrency(inv.subtotal, inv.currency)}</div>
                        <div>+ {formatCurrency(inv.tax, inv.currency)} tax</div>
                      </td>

                      <td className="px-4 py-3.5 align-top text-right whitespace-nowrap font-bold text-white">
                        {formatCurrency(inv.total, inv.currency)}
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_BADGE[inv.status]}`}
                        >
                          {inv.status}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {inv.receipt_path && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleAction(inv.id, () => onViewReceipt(inv))
                              }
                              title="View Receipt"
                              className="rounded-lg border border-white/10 bg-white/[0.05] p-1.5 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-50 cursor-pointer"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </button>
                          )}

                          {inv.status !== 'paid' ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleAction(inv.id, () => onUpdateStatus(inv, 'paid'))
                              }
                              title="Mark Paid"
                              className="rounded-lg border border-emerald-400/25 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50 cursor-pointer"
                            >
                              Mark Paid
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleAction(inv.id, () => onUpdateStatus(inv, 'pending'))
                              }
                              title="Reopen as Pending"
                              className="rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-white/10 disabled:opacity-50 cursor-pointer"
                            >
                              Reopen
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAction(inv.id, () => onDelete(inv))}
                            title="Delete Invoice"
                            className="rounded-lg border border-rose-400/20 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
