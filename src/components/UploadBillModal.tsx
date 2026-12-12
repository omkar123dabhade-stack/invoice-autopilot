import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { extractInvoiceFromFile, isGeminiConfigured } from '../lib/gemini';
import { todayIsoDate } from '../lib/formatters';
import { supabase } from '../lib/supabase';
import {
  DIRECTION_LABELS,
  type Invoice,
  type InvoiceDirection,
  type InvoiceStatus,
} from '../types/invoice';

interface UploadBillModalProps {
  isOpen: boolean;
  userId: string;
  onClose: () => void;
  onSaved: (invoice: Invoice) => void;
}

export function UploadBillModal({
  isOpen,
  userId,
  onClose,
  onSaved,
}: UploadBillModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [direction, setDirection] = useState<InvoiceDirection>('expense');
  const [counterpartyName, setCounterpartyName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [issueDate, setIssueDate] = useState(todayIsoDate());
  const [dueDate, setDueDate] = useState(todayIsoDate());
  const [subtotal, setSubtotal] = useState('0.00');
  const [tax, setTax] = useState('0.00');
  const [total, setTotal] = useState('0.00');
  const [currency, setCurrency] = useState('USD');
  const [status, setStatus] = useState<InvoiceStatus>('pending');
  const [notes, setNotes] = useState('');

  const [extracting, setExtracting] = useState(false);
  const [extractedBadge, setExtractedBadge] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (!isOpen) return null;

  function resetForm() {
    setFile(null);
    setPreviewUrl(null);
    setDirection('expense');
    setCounterpartyName('');
    setPhone('');
    setEmail('');
    setInvoiceNumber('');
    setIssueDate(todayIsoDate());
    setDueDate(todayIsoDate());
    setSubtotal('0.00');
    setTax('0.00');
    setTotal('0.00');
    setCurrency('USD');
    setStatus('pending');
    setNotes('');
    setExtracting(false);
    setExtractedBadge(false);
    setError(null);
  }

  function handleClose() {
    if (saving) return;
    resetForm();
    onClose();
  }

  async function runGeminiExtraction(targetFile: File) {
    setError(null);
    setExtractedBadge(false);
    setExtracting(true);

    try {
      const data = await extractInvoiceFromFile(targetFile);
      setCounterpartyName(data.counterparty_name);
      setPhone(data.phone);
      setEmail(data.email);
      setInvoiceNumber(data.invoice_number);
      setIssueDate(data.issue_date);
      setDueDate(data.due_date);
      setSubtotal(data.subtotal.toFixed(2));
      setTax(data.tax.toFixed(2));
      setTotal(data.total.toFixed(2));
      setCurrency(data.currency || 'USD');
      setDirection(data.suggested_direction);
      if (data.due_date && data.due_date < todayIsoDate()) {
        setStatus('overdue');
      } else {
        setStatus('pending');
      }
      setExtractedBadge(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not extract receipt fields. You can fill them in manually.'
      );
    } finally {
      setExtracting(false);
    }
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0];
    if (!selected) return;

    const allowed = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/heic',
      'application/pdf',
    ];
    if (selected.type && !allowed.includes(selected.type)) {
      setError('Unsupported file format. Please upload JPG, PNG, WebP, HEIC, or PDF.');
      return;
    }

    setFile(selected);
    setError(null);

    if (isGeminiConfigured) {
      await runGeminiExtraction(selected);
    }
  }

  function handleSubtotalOrTaxChange(nextSub: string, nextTax: string) {
    setSubtotal(nextSub);
    setTax(nextTax);
    const subNum = Number(nextSub);
    const taxNum = Number(nextTax);
    if (Number.isFinite(subNum) && Number.isFinite(taxNum)) {
      setTotal((subNum + taxNum).toFixed(2));
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!supabase) {
      setError('Supabase is not configured.');
      return;
    }

    if (!counterpartyName.trim()) {
      setError('Please enter a vendor or customer name.');
      return;
    }

    setSaving(true);
    try {
      let receiptPath: string | null = null;
      let receiptMimeType: string | null = null;

      if (file) {
        const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${userId}/${crypto.randomUUID()}-${sanitizedName}`;
        const { error: uploadError } = await supabase.storage
          .from('receipts')
          .upload(path, file, {
            contentType: file.type || 'application/octet-stream',
            upsert: false,
          });
        if (uploadError) throw uploadError;
        receiptPath = path;
        receiptMimeType = file.type || 'application/octet-stream';
      }

      const payload = {
        user_id: userId,
        direction,
        counterparty_name: counterpartyName.trim(),
        counterparty_phone: phone.trim() || null,
        counterparty_email: email.trim() || null,
        invoice_number: invoiceNumber.trim() || null,
        issue_date: issueDate || todayIsoDate(),
        due_date: dueDate || issueDate || todayIsoDate(),
        subtotal: Math.max(0, Number(subtotal) || 0),
        tax: Math.max(0, Number(tax) || 0),
        total: Math.max(0, Number(total) || 0),
        currency: (currency || 'USD').trim().toUpperCase().slice(0, 3),
        status,
        receipt_path: receiptPath,
        receipt_mime_type: receiptMimeType,
        notes: notes.trim() || null,
      };

      const { data: inserted, error: insertError } = await supabase
        .from('invoices')
        .insert(payload)
        .select('*')
        .single();

      if (insertError) throw insertError;

      onSaved(inserted as Invoice);
      resetForm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save invoice.');
    } finally {
      setSaving(false);
    }
  }

  const isPdf = file?.type === 'application/pdf';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-bill-title"
    >
      <div className="glass-panel w-full max-w-5xl max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div>
            <h2 id="upload-bill-title" className="text-lg sm:text-xl font-bold text-white">
              Upload Bill or Invoice
            </h2>
            <p className="text-xs text-slate-400">
              Upload a receipt photo or PDF, extract fields with Gemini AI, and verify side-by-side before saving.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="rounded-xl border border-white/10 bg-white/[0.05] p-2 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/35 bg-rose-500/15 p-3.5 text-xs sm:text-sm text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-300" />
            <span>{error}</span>
          </div>
        )}

        {extractedBadge && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              Gemini extracted the fields below. Review or edit anything before saving.
            </span>
          </div>
        )}

        {/* Side-by-side Preview + Editable Fields */}
        <form onSubmit={handleSave} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left Column: Receipt Preview & Upload */}
          <div className="space-y-3 flex flex-col">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Receipt Photo / PDF Preview
              </span>
              {file && (
                <button
                  type="button"
                  disabled={extracting}
                  onClick={() => runGeminiExtraction(file)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/20 px-3 py-1.5 text-xs font-semibold text-indigo-100 hover:bg-indigo-500/30 disabled:opacity-50 cursor-pointer"
                >
                  {extracting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
                  )}
                  {extracting ? 'Extracting...' : 'Extract with Gemini'}
                </button>
              )}
            </div>

            {!previewUrl ? (
              <label className="flex flex-1 min-h-[280px] sm:min-h-[380px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-white/15 bg-slate-950/45 p-6 text-center transition hover:border-indigo-400/50 hover:bg-indigo-500/[0.04] cursor-pointer">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 border border-indigo-400/30 text-indigo-300">
                  <Upload className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-white">
                  Tap to upload receipt photo or PDF
                </p>
                <p className="mt-1 text-xs text-slate-400 max-w-xs">
                  Supports JPG, PNG, WebP, HEIC, or PDF up to 10 MB.
                </p>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            ) : (
              <div className="flex-1 flex flex-col rounded-2xl border border-white/10 bg-slate-950/70 overflow-hidden min-h-[280px] sm:min-h-[420px]">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs">
                  <span className="truncate text-slate-300 flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                    {file?.name}
                  </span>
                  <label className="shrink-0 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10 cursor-pointer">
                    Replace
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="relative flex-1 flex items-center justify-center p-2 bg-slate-950/60">
                  {extracting && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-950/75 backdrop-blur-sm">
                      <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
                      <p className="text-xs font-medium text-cyan-200">
                        Gemini is reading your receipt...
                      </p>
                    </div>
                  )}

                  {isPdf ? (
                    <iframe
                      src={previewUrl}
                      title="PDF Receipt Preview"
                      className="h-[340px] sm:h-[420px] w-full rounded-xl bg-white"
                    />
                  ) : (
                    <img
                      src={previewUrl}
                      alt="Uploaded receipt preview"
                      className="max-h-[380px] sm:max-h-[440px] w-auto rounded-xl object-contain"
                    />
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Editable Fields */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
                Invoice Tag
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(['income', 'expense'] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => setDirection(dir)}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-semibold text-left transition cursor-pointer ${
                      direction === dir
                        ? dir === 'income'
                          ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                          : 'border-purple-400/50 bg-purple-500/20 text-purple-100'
                        : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {DIRECTION_LABELS[dir]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2 space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Vendor / Customer Name *
                </label>
                <input
                  type="text"
                  required
                  value={counterpartyName}
                  onChange={(e) => setCounterpartyName(e.target.value)}
                  placeholder="Acme Studio or Cloud Hosting Inc."
                  className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Phone
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 555 234 5678"
                  className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="billing@client.com"
                  className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Invoice #
                </label>
                <input
                  type="text"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="INV-2026-001"
                  className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as InvoiceStatus)}
                  className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                >
                  <option value="pending">Pending</option>
                  <option value="overdue">Overdue</option>
                  <option value="paid">Paid</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Issue Date
                </label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Due Date *
                </label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Subtotal
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={subtotal}
                  onChange={(e) => handleSubtotalOrTaxChange(e.target.value, tax)}
                  className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Tax
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={tax}
                  onChange={(e) => handleSubtotalOrTaxChange(subtotal, e.target.value)}
                  className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Total *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={total}
                  onChange={(e) => setTotal(e.target.value)}
                  className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Currency
                </label>
                <input
                  type="text"
                  maxLength={3}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  placeholder="USD"
                  className="glass-input w-full rounded-xl px-3.5 py-2.5 text-sm uppercase"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional line items or tax note for your accountant..."
                  className="glass-input w-full rounded-xl px-3.5 py-2 text-sm resize-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={handleClose}
                disabled={saving}
                className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || extracting}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? 'Saving...' : 'Save Invoice'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
