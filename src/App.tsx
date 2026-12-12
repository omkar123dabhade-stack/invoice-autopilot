import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  LayoutDashboard,
  LogOut,
  Plus,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { InvoicesTable } from './components/InvoicesTable';
import { OverdueQueueView } from './components/OverdueQueueView';
import { SummaryCards } from './components/SummaryCards';
import { UploadBillModal } from './components/UploadBillModal';
import { exportInvoicesToCsv, filterInvoicesByMonth } from './lib/csvExport';
import { currentMonthIso } from './lib/formatters';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import type {
  Invoice,
  InvoiceStatus,
  ReminderChannel,
  ReminderLog,
} from './types/invoice';

type ActiveTab = 'dashboard' | 'queue';

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [reminderLogs, setReminderLogs] = useState<ReminderLog[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [exportMonth, setExportMonth] = useState<string>(currentMonthIso());
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let active = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const fetchWorkspaceData = useCallback(async () => {
    if (!supabase || !session?.user) return;
    setDataLoading(true);
    try {
      const [invoicesRes, logsRes] = await Promise.all([
        supabase
          .from('invoices')
          .select('*')
          .order('due_date', { ascending: true })
          .order('created_at', { ascending: false }),
        supabase
          .from('reminder_logs')
          .select('*')
          .order('sent_at', { ascending: false }),
      ]);

      if (invoicesRes.error) throw invoicesRes.error;
      if (logsRes.error) throw logsRes.error;

      setInvoices((invoicesRes.data ?? []) as Invoice[]);
      setReminderLogs((logsRes.data ?? []) as ReminderLog[]);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to load workspace data.'
      );
    } finally {
      setDataLoading(false);
    }
  }, [session?.user, showToast]);

  useEffect(() => {
    if (session?.user) {
      void fetchWorkspaceData();
    } else {
      setInvoices([]);
      setReminderLogs([]);
    }
  }, [session?.user, fetchWorkspaceData]);

  async function handleSignOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
  }

  async function handleUpdateStatus(invoice: Invoice, nextStatus: InvoiceStatus) {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('invoices')
      .update({ status: nextStatus })
      .eq('id', invoice.id)
      .select('*')
      .single();

    if (error) {
      showToast('error', error.message);
      return;
    }

    const updated = data as Invoice;
    setInvoices((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    showToast('success', `Marked "${invoice.counterparty_name}" as ${nextStatus}.`);
  }

  async function handleDelete(invoice: Invoice) {
    if (!supabase) return;
    const { error } = await supabase.from('invoices').delete().eq('id', invoice.id);
    if (error) {
      showToast('error', error.message);
      return;
    }

    if (invoice.receipt_path) {
      await supabase.storage.from('receipts').remove([invoice.receipt_path]);
    }

    setInvoices((prev) => prev.filter((item) => item.id !== invoice.id));
    setReminderLogs((prev) => prev.filter((log) => log.invoice_id !== invoice.id));
    showToast('success', `Deleted "${invoice.counterparty_name}".`);
  }

  async function handleViewReceipt(invoice: Invoice) {
    if (!supabase || !invoice.receipt_path) return;
    const { data, error } = await supabase.storage
      .from('receipts')
      .createSignedUrl(invoice.receipt_path, 300);

    if (error || !data?.signedUrl) {
      showToast('error', error?.message || 'Could not generate receipt link.');
      return;
    }

    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  async function handleMarkReminderSent(
    invoice: Invoice,
    channel: ReminderChannel,
    recipient: string | null,
    messagePreview: string
  ) {
    if (!supabase || !session?.user) return;
    const sentAt = new Date().toISOString();

    const { data: logData, error: logError } = await supabase
      .from('reminder_logs')
      .insert({
        user_id: session.user.id,
        invoice_id: invoice.id,
        channel,
        recipient,
        message_preview: messagePreview.slice(0, 500),
        sent_at: sentAt,
      })
      .select('*')
      .single();

    if (logError) {
      showToast('error', logError.message);
      return;
    }

    const { data: invData, error: invError } = await supabase
      .from('invoices')
      .update({ last_reminder_sent_at: sentAt })
      .eq('id', invoice.id)
      .select('*')
      .single();

    if (invError) {
      showToast('error', invError.message);
      return;
    }

    setReminderLogs((prev) => [logData as ReminderLog, ...prev]);
    setInvoices((prev) =>
      prev.map((item) => (item.id === invoice.id ? (invData as Invoice) : item))
    );
    showToast(
      'success',
      `Reminder logged (${channel}) for ${invoice.counterparty_name}.`
    );
  }

  function handleExportCsv() {
    const count = exportInvoicesToCsv(invoices, exportMonth);
    const label = exportMonth === 'all' ? 'all months' : exportMonth;
    if (count === 0) {
      showToast('error', `No invoices found for ${label}.`);
      return;
    }
    showToast('success', `Exported ${count} invoice${count === 1 ? '' : 's'} (${label}) to CSV.`);
  }

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-400">
        Loading Invoice Autopilot...
      </div>
    );
  }

  if (!isSupabaseConfigured || !session) {
    return <AuthScreen />;
  }

  const overdueIncomeCount = invoices.filter(
    (inv) => inv.direction === 'income' && inv.status === 'overdue'
  ).length;

  const monthlyMatchCount = filterInvoicesByMonth(invoices, exportMonth).length;

  return (
    <div className="min-h-screen pb-24 md:pb-12">
      {/* Top Glass Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-slate-950/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white shadow-md shadow-indigo-500/25">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base sm:text-lg font-bold text-white">
                Invoice Autopilot
              </h1>
              <p className="truncate text-[11px] text-slate-400">
                {session.user.email}
              </p>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1 rounded-2xl border border-white/10 bg-white/[0.04] p-1">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                activeTab === 'dashboard'
                  ? 'bg-indigo-500/25 text-white border border-indigo-400/35'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('queue')}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                activeTab === 'queue'
                  ? 'bg-rose-500/20 text-rose-100 border border-rose-400/35'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Overdue Approval Queue
              {overdueIncomeCount > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {overdueIncomeCount}
                </span>
              )}
            </button>
          </nav>

          {/* Header Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchWorkspaceData()}
              title="Refresh data"
              className="rounded-xl border border-white/10 bg-white/[0.05] p-2 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${dataLoading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-indigo-500/25 hover:brightness-110 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Upload Bill
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl space-y-5 px-4 pt-5 sm:px-6 sm:pt-7">
        {toast && (
          <div
            role="status"
            className={`glass-card flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs sm:text-sm ${
              toast.type === 'success'
                ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-100'
                : 'border-rose-400/35 bg-rose-500/15 text-rose-100'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Accountant Monthly CSV Export Bar */}
        <section className="glass-card rounded-2xl p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Accountant Monthly CSV Export
            </h2>
            <p className="text-xs text-slate-400">
              {monthlyMatchCount} invoice{monthlyMatchCount === 1 ? '' : 's'} matched for{' '}
              {exportMonth === 'all' ? 'all months' : exportMonth}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              aria-label="Export month"
              value={exportMonth === 'all' ? currentMonthIso() : exportMonth}
              onChange={(e) => setExportMonth(e.target.value || currentMonthIso())}
              className="glass-input rounded-xl px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={() =>
                setExportMonth((prev) =>
                  prev === 'all' ? currentMonthIso() : 'all'
                )
              }
              className={`rounded-xl border px-3 py-2 text-xs font-medium transition cursor-pointer ${
                exportMonth === 'all'
                  ? 'border-indigo-400/45 bg-indigo-500/20 text-indigo-100'
                  : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10'
              }`}
            >
              {exportMonth === 'all' ? 'All Months' : 'Switch to All'}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/30 transition cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Export Monthly CSV
            </button>
          </div>
        </section>

        {activeTab === 'dashboard' ? (
          <div className="space-y-5">
            <SummaryCards
              invoices={invoices}
              onOpenOverdueQueue={() => setActiveTab('queue')}
            />
            <InvoicesTable
              invoices={invoices}
              loading={dataLoading}
              onUpdateStatus={handleUpdateStatus}
              onDelete={handleDelete}
              onViewReceipt={handleViewReceipt}
            />
          </div>
        ) : (
          <OverdueQueueView
            invoices={invoices}
            reminderLogs={reminderLogs}
            onMarkReminderSent={handleMarkReminderSent}
            onMarkPaid={(inv) => handleUpdateStatus(inv, 'paid')}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-white/10 bg-slate-950/90 backdrop-blur-xl md:hidden">
        <div className="grid grid-cols-3 gap-1 px-3 py-2">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium ${
              activeTab === 'dashboard' ? 'text-indigo-300 bg-indigo-500/15' : 'text-slate-400'
            }`}
          >
            <LayoutDashboard className="h-4 w-4" />
            Dashboard
          </button>

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="flex flex-col items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 py-1.5 text-[11px] font-semibold text-white shadow-md shadow-indigo-500/25"
          >
            <Plus className="h-4 w-4" />
            Upload Bill
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium ${
              activeTab === 'queue' ? 'text-rose-300 bg-rose-500/15' : 'text-slate-400'
            }`}
          >
            <AlertTriangle className="h-4 w-4" />
            Overdue
            {overdueIncomeCount > 0 && (
              <span className="absolute right-4 top-1 rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">
                {overdueIncomeCount}
              </span>
            )}
          </button>
        </div>
      </nav>

      <UploadBillModal
        isOpen={uploadOpen}
        userId={session.user.id}
        onClose={() => setUploadOpen(false)}
        onSaved={(created) => {
          setInvoices((prev) => [created, ...prev]);
          showToast('success', `Saved invoice for "${created.counterparty_name}".`);
        }}
      />
    </div>
  );
}

export default App;
