import { AlertTriangle, ArrowUpRight, Clock, Wallet } from 'lucide-react';
import { formatCurrency } from '../lib/formatters';
import type { Invoice } from '../types/invoice';

interface SummaryCardsProps {
  invoices: Invoice[];
  onOpenOverdueQueue: () => void;
}

export function SummaryCards({ invoices, onOpenOverdueQueue }: SummaryCardsProps) {
  const incomeInvoices = invoices.filter((inv) => inv.direction === 'income');
  const expenseInvoices = invoices.filter((inv) => inv.direction === 'expense');

  const primaryCurrency =
    incomeInvoices[0]?.currency || invoices[0]?.currency || 'USD';

  const totalBilled = incomeInvoices.reduce((sum, inv) => sum + Number(inv.total || 0), 0);
  const totalExpenses = expenseInvoices.reduce((sum, inv) => sum + Number(inv.total || 0), 0);

  const pendingIncomeInvoices = incomeInvoices.filter(
    (inv) => inv.status === 'pending' || inv.status === 'overdue'
  );
  const pendingDues = pendingIncomeInvoices.reduce(
    (sum, inv) => sum + Number(inv.total || 0),
    0
  );

  const overdueInvoices = invoices.filter((inv) => inv.status === 'overdue');
  const overdueIncomeCount = overdueInvoices.filter(
    (inv) => inv.direction === 'income'
  ).length;

  return (
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <div className="glass-card rounded-2xl p-5 flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Total Billed
          </span>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 border border-indigo-400/25 text-indigo-300">
            <Wallet className="h-4 w-4" />
          </span>
        </div>
        <div>
          <p className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
            {formatCurrency(totalBilled, primaryCurrency)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {incomeInvoices.length} income invoice{incomeInvoices.length === 1 ? '' : 's'}
            {expenseInvoices.length > 0
              ? ` · ${formatCurrency(totalExpenses, primaryCurrency)} in ${expenseInvoices.length} expenses`
              : ''}
          </p>
        </div>
      </div>

      <div className="glass-card rounded-2xl p-5 flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Pending Dues
          </span>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 border border-cyan-400/25 text-cyan-300">
            <Clock className="h-4 w-4" />
          </span>
        </div>
        <div>
          <p className="text-2xl font-bold tracking-tight text-cyan-100 sm:text-3xl">
            {formatCurrency(pendingDues, primaryCurrency)}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {pendingIncomeInvoices.length} unpaid receivable
            {pendingIncomeInvoices.length === 1 ? '' : 's'} awaiting payment
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenOverdueQueue}
        className="glass-card group rounded-2xl p-5 text-left flex flex-col justify-between gap-3 transition hover:border-rose-400/40 hover:bg-rose-500/[0.06] cursor-pointer"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Overdue Count
          </span>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/15 border border-rose-400/25 text-rose-300">
            <AlertTriangle className="h-4 w-4" />
          </span>
        </div>
        <div>
          <div className="flex items-baseline gap-2">
            <p className="text-2xl font-bold tracking-tight text-rose-200 sm:text-3xl">
              {overdueInvoices.length}
            </p>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-300/90 group-hover:translate-x-0.5 transition">
              Open Queue <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {overdueIncomeCount} overdue customer invoice
            {overdueIncomeCount === 1 ? '' : 's'} ready for approval
          </p>
        </div>
      </button>
    </section>
  );
}
