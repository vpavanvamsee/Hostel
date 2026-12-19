import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ExternalLink,
  Image as ImageIcon,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Member,
  PaymentMode,
  ReceiptBlobRecord,
  Transaction,
  TransactionType,
  WorkspaceData,
} from '../types/ledger';
import {
  formatBytes,
  formatDateIST,
  formatINR,
  formatMonthLabel,
  getTodayIST,
  isValidHttpsUrl,
} from '../lib/format';
import { compressReceiptImage } from '../lib/compress';
import { generateId } from '../lib/crypto';

export interface LedgerPrefill {
  type?: TransactionType;
  categoryId?: string;
  amount?: number;
  description?: string;
  taskId?: string;
  receiptId?: string;
  studentId?: string;
  forMonth?: string;
  paidByEmail?: string;
  settledToEmail?: string;
}

interface LedgerViewProps {
  data: WorkspaceData;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  activeMember: Member;
  prefill: LedgerPrefill | null;
  onClearPrefill: () => void;
  onSaveTransaction: (tx: Transaction, newReceipt?: ReceiptBlobRecord, isEdit?: boolean) => Promise<void>;
  onToggleDeleteTransaction: (txId: string, isDeleted: boolean) => void;
  onOpenReceipt: (receiptId: string) => void;
}

export function LedgerView({
  data,
  selectedMonth,
  onChangeMonth,
  activeMember,
  prefill,
  onClearPrefill,
  onSaveTransaction,
  onToggleDeleteTransaction,
  onOpenReceipt,
}: LedgerViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [monthScope, setMonthScope] = useState<'selected' | 'all'>('selected');
  const [showDeleted, setShowDeleted] = useState(false);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [date, setDate] = useState(getTodayIST());
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [vendor, setVendor] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('upi');
  const [paidByEmail, setPaidByEmail] = useState('');
  const [settledToEmail, setSettledToEmail] = useState('');
  const [studentId, setStudentId] = useState('');
  const [forMonth, setForMonth] = useState(selectedMonth);
  const [eventId, setEventId] = useState('');
  const [taskId, setTaskId] = useState('');
  const [externalDriveLink, setExternalDriveLink] = useState('');
  const [existingReceiptId, setExistingReceiptId] = useState('');
  const [grayscaleBill, setGrayscaleBill] = useState(true);
  const [pendingReceipt, setPendingReceipt] = useState<ReceiptBlobRecord | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [formError, setFormError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const canWrite = activeMember.role === 'admin' || activeMember.role === 'write';
  const catMap = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const memberMap = useMemo(() => new Map(data.members.map((m) => [m.email.toLowerCase(), m])), [data.members]);
  const studentMap = useMemo(() => new Map(data.students.map((s) => [s.id, s])), [data.students]);
  const eventMap = useMemo(() => new Map(data.events.map((e) => [e.id, e])), [data.events]);

  const activeCategories = useMemo(
    () => data.categories.filter((c) => !c.isDeleted),
    [data.categories]
  );

  // Pick default category when opening or switching type
  const defaultCategoryForType = (t: TransactionType): string => {
    if (t === 'deposit') return 'cat_inc_deposit';
    if (t === 'deposit_refund') return 'cat_exp_deposit_refund';
    if (t === 'settlement') return 'cat_exp_settlement';
    if (t === 'income') {
      return activeCategories.find((c) => c.kind === 'income' && !c.isDeposit)?.id ?? '';
    }
    return activeCategories.find((c) => c.kind === 'expense' && !c.isDeposit && !c.isSystem)?.id ?? '';
  };

  useEffect(() => {
    if (!prefill) return;
    const t = prefill.type ?? 'expense';
    setEditingTx(null);
    setTxType(t);
    setDate(getTodayIST());
    setCategoryId(prefill.categoryId ?? defaultCategoryForType(t));
    setAmount(prefill.amount ? String(prefill.amount) : '');
    setDescription(prefill.description ?? '');
    setVendor('');
    setPaymentMode('upi');
    setPaidByEmail(prefill.paidByEmail ?? '');
    setSettledToEmail(prefill.settledToEmail ?? '');
    setStudentId(prefill.studentId ?? '');
    setForMonth(prefill.forMonth ?? selectedMonth);
    setEventId('');
    setTaskId(prefill.taskId ?? '');
    setExternalDriveLink('');
    setExistingReceiptId(prefill.receiptId ?? '');
    setPendingReceipt(null);
    setFormError('');
    setModalOpen(true);
    onClearPrefill();
  }, [prefill]);

  const openNewModal = (type: TransactionType = 'expense') => {
    setEditingTx(null);
    setTxType(type);
    setDate(getTodayIST());
    setCategoryId(defaultCategoryForType(type));
    setAmount('');
    setDescription('');
    setVendor('');
    setPaymentMode('upi');
    setPaidByEmail('');
    setSettledToEmail('');
    setStudentId('');
    setForMonth(selectedMonth);
    setEventId('');
    setTaskId('');
    setExternalDriveLink('');
    setExistingReceiptId('');
    setPendingReceipt(null);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (tx: Transaction) => {
    setEditingTx(tx);
    setTxType(tx.type);
    setDate(tx.date);
    setCategoryId(tx.categoryId);
    setAmount(String(tx.amount));
    setDescription(tx.description);
    setVendor(tx.vendor ?? '');
    setPaymentMode(tx.paymentMode);
    setPaidByEmail(tx.paidByEmail ?? '');
    setSettledToEmail(tx.settledToEmail ?? '');
    setStudentId(tx.studentId ?? '');
    setForMonth(tx.forMonth ?? tx.month);
    setEventId(tx.eventId ?? '');
    setTaskId(tx.taskId ?? '');
    setExternalDriveLink(tx.externalDriveLink ?? '');
    setExistingReceiptId(tx.receiptId ?? '');
    setPendingReceipt(null);
    setFormError('');
    setModalOpen(true);
  };

  const handleBillFile = async (file: File) => {
    setCompressing(true);
    setFormError('');
    try {
      const compressed = await compressReceiptImage(file, { grayscale: grayscaleBill });
      const now = new Date().toISOString();
      const recId = generateId('rcpt');
      setPendingReceipt({
        id: recId,
        filename: file.name || `bill_${getTodayIST()}.jpg`,
        mimeType: 'image/jpeg',
        sizeBytes: compressed.sizeBytes,
        originalSizeBytes: compressed.originalSizeBytes,
        width: compressed.width,
        height: compressed.height,
        grayscale: compressed.grayscale,
        uploadedAt: now,
        uploadedByEmail: activeMember.email,
        caption: description.trim() || file.name,
        updatedAt: now,
        dataUrl: compressed.dataUrl,
      });
    } catch {
      setFormError('Could not process that image. Please try another photo.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const numAmt = Number(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setFormError('Please enter a valid positive INR amount.');
      return;
    }
    if (!date) {
      setFormError('Please select a transaction date.');
      return;
    }
    const targetMonth = date.slice(0, 7);
    if (data.settings.lockedMonths.includes(targetMonth) && activeMember.role !== 'admin') {
      setFormError(`Books for ${formatMonthLabel(targetMonth)} are locked.`);
      return;
    }
    if (data.settings.lockedMonths.includes(targetMonth) && activeMember.role === 'admin') {
      setFormError(`Books for ${formatMonthLabel(targetMonth)} are locked. Unlock the month in Settings before editing.`);
      return;
    }
    if (externalDriveLink.trim() && !isValidHttpsUrl(externalDriveLink.trim())) {
      setFormError('External Drive link must start with https://');
      return;
    }

    const now = new Date().toISOString();
    const txId = editingTx?.id ?? generateId('tx');
    const finalReceipt = pendingReceipt
      ? { ...pendingReceipt, linkedTransactionId: txId, caption: description.trim() || pendingReceipt.filename }
      : undefined;

    const tx: Transaction = {
      id: txId,
      date,
      month: targetMonth,
      type: txType,
      categoryId: categoryId || defaultCategoryForType(txType),
      amount: Math.round(numAmt * 100) / 100,
      description: description.trim() || (catMap.get(categoryId)?.name ?? txType),
      vendor: vendor.trim() || undefined,
      paymentMode,
      paidByEmail: txType === 'expense' && paidByEmail ? paidByEmail.toLowerCase() : undefined,
      settledToEmail: txType === 'settlement' && settledToEmail ? settledToEmail.toLowerCase() : undefined,
      studentId: studentId || undefined,
      forMonth: studentId && txType === 'income' ? forMonth : undefined,
      eventId: eventId || undefined,
      taskId: taskId || undefined,
      receiptId: finalReceipt?.id || existingReceiptId || undefined,
      externalDriveLink: externalDriveLink.trim() || undefined,
      createdByEmail: editingTx?.createdByEmail ?? activeMember.email,
      createdAt: editingTx?.createdAt ?? now,
      updatedAt: now,
      isDeleted: editingTx?.isDeleted ?? false,
    };

    await onSaveTransaction(tx, finalReceipt, Boolean(editingTx));
    setModalOpen(false);
    if (monthScope === 'selected' && targetMonth !== selectedMonth) {
      onChangeMonth(targetMonth);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.transactions
      .filter((tx) => (showDeleted ? true : !tx.isDeleted))
      .filter((tx) => (monthScope === 'all' ? true : tx.month === selectedMonth))
      .filter((tx) => (typeFilter === 'all' ? true : tx.type === typeFilter))
      .filter((tx) => (modeFilter === 'all' ? true : tx.paymentMode === modeFilter))
      .filter((tx) => (catFilter === 'all' ? true : tx.categoryId === catFilter))
      .filter((tx) => {
        if (!q) return true;
        const catName = catMap.get(tx.categoryId)?.name ?? '';
        const stuName = tx.studentId ? studentMap.get(tx.studentId)?.name ?? '' : '';
        return (
          tx.description.toLowerCase().includes(q) ||
          catName.toLowerCase().includes(q) ||
          (tx.vendor ?? '').toLowerCase().includes(q) ||
          stuName.toLowerCase().includes(q) ||
          (tx.paidByEmail ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  }, [data.transactions, showDeleted, monthScope, selectedMonth, typeFilter, modeFilter, catFilter, search, catMap, studentMap]);

  const totals = useMemo(() => {
    let inc = 0;
    let exp = 0;
    let dep = 0;
    for (const tx of filtered) {
      if (tx.isDeleted) continue;
      if (tx.type === 'income') inc += tx.amount;
      if (tx.type === 'expense') exp += tx.amount;
      if (tx.type === 'deposit') dep += tx.amount;
      if (tx.type === 'deposit_refund') dep -= tx.amount;
    }
    return { inc, exp, dep };
  }, [filtered]);

  const typeLabel = (t: TransactionType): string => {
    switch (t) {
      case 'income':
        return 'Income';
      case 'expense':
        return 'Expense';
      case 'deposit':
        return 'Deposit In';
      case 'deposit_refund':
        return 'Deposit Refund';
      case 'settlement':
        return 'Settlement';
    }
  };

  const amountColor = (t: TransactionType): string => {
    if (t === 'income' || t === 'deposit') return 'text-emerald-700 dark:text-emerald-400';
    if (t === 'settlement') return 'text-sky-700 dark:text-sky-400';
    return 'text-red-700 dark:text-red-400';
  };

  const availableCategoriesForForm = activeCategories.filter((c) => {
    if (txType === 'income') return c.kind === 'income' && !c.isDeposit;
    if (txType === 'expense') return c.kind === 'expense' && !c.isDeposit && c.id !== 'cat_exp_settlement';
    if (txType === 'deposit') return c.id === 'cat_inc_deposit';
    if (txType === 'deposit_refund') return c.id === 'cat_exp_deposit_refund';
    return c.id === 'cat_exp_settlement';
  });

  const isSelectedMonthLocked = data.settings.lockedMonths.includes(selectedMonth);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Cash Ledger
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            In {formatINR(totals.inc)} · Out {formatINR(totals.exp)} · Net deposit {formatINR(totals.dep)}
          </p>
        </div>

        {canWrite && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openNewModal('income')}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Add Income</span>
            </button>
            <button
              type="button"
              onClick={() => openNewModal('expense')}
              className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Add Expense</span>
            </button>
          </div>
        )}
      </div>

      {/* Filters Toolbar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search description, vendor, student, category..."
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={monthScope}
              onChange={(e) => setMonthScope(e.target.value as 'selected' | 'all')}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-800 dark:text-slate-200"
            >
              <option value="selected">{formatMonthLabel(selectedMonth)}</option>
              <option value="all">All months</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-800 dark:text-slate-200"
            >
              <option value="all">All types</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
              <option value="deposit">Deposit In</option>
              <option value="deposit_refund">Deposit Refund</option>
              <option value="settlement">Settlement</option>
            </select>

            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-800 dark:text-slate-200"
            >
              <option value="all">All modes</option>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="bank">Bank Transfer</option>
            </select>

            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-800 dark:text-slate-200 max-w-[190px]"
            >
              <option value="all">All categories</option>
              {activeCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 px-1 cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={showDeleted}
                onChange={(e) => setShowDeleted(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              Show deleted
            </label>
          </div>
        </div>
      </div>

      {/* Ledger Table / Mobile List */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No ledger entries match these filters.
            </p>
            {canWrite && (
              <button
                type="button"
                onClick={() => openNewModal('expense')}
                className="mt-4 min-h-[40px] rounded-xl bg-teal-700 hover:bg-teal-800 px-4 text-sm font-medium text-white"
              >
                Log first entry
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="hidden md:table-header-group border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 pl-5 pr-3">Date</th>
                  <th className="py-3 px-3">Entry &amp; Details</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Mode</th>
                  <th className="py-3 px-3 text-right">Amount</th>
                  <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((tx) => {
                  const locked = data.settings.lockedMonths.includes(tx.month);
                  const catName = catMap.get(tx.categoryId)?.name ?? 'Other';
                  const paidBy = tx.paidByEmail
                    ? memberMap.get(tx.paidByEmail.toLowerCase())?.name ?? tx.paidByEmail
                    : null;
                  const eventName = tx.eventId ? eventMap.get(tx.eventId)?.name : null;

                  return (
                    <tr
                      key={tx.id}
                      className={`transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                        tx.isDeleted ? 'opacity-55 line-through' : ''
                      }`}
                    >
                      <td className="hidden md:table-cell py-3.5 pl-5 pr-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap font-mono tabular-nums">
                        {formatDateIST(tx.date)}
                      </td>
                      <td className="py-3.5 px-4 md:px-3">
                        <div className="flex items-start justify-between md:block gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              {tx.description}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span className="md:hidden font-mono">{formatDateIST(tx.date)} ·</span>
                              <span>{typeLabel(tx.type)}</span>
                              <span className="md:hidden">· {catName}</span>
                              {tx.vendor && <span>· {tx.vendor}</span>}
                              {paidBy && <span>· Paid by {paidBy} (out of pocket)</span>}
                              {eventName && <span>· Event: {eventName}</span>}
                              {locked && (
                                <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400">
                                  · <Lock className="h-3 w-3" /> Locked
                                </span>
                              )}
                            </div>
                          </div>
                          <div
                            className={`md:hidden font-mono text-sm font-semibold tabular-nums whitespace-nowrap shrink-0 ${amountColor(tx.type)}`}
                          >
                            {tx.type === 'income' || tx.type === 'deposit' ? '+' : '-'}
                            {formatINR(tx.amount)}
                          </div>
                        </div>

                        <div className="mt-2 md:hidden flex items-center gap-2 text-xs">
                          <span className="text-slate-500 dark:text-slate-400 uppercase">{tx.paymentMode}</span>
                          {tx.receiptId && (
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(tx.receiptId!)}
                              className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 font-medium"
                            >
                              <ImageIcon className="h-3.5 w-3.5" /> Bill
                            </button>
                          )}
                          {isValidHttpsUrl(tx.externalDriveLink) && (
                            <a
                              href={tx.externalDriveLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300"
                            >
                              <ExternalLink className="h-3 w-3" /> Link
                            </a>
                          )}
                          {canWrite && !locked && (
                            <div className="ml-auto flex items-center gap-1">
                              {!tx.isDeleted && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(tx)}
                                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                                  aria-label="Edit entry"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onToggleDeleteTransaction(tx.id, !tx.isDeleted)}
                                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                aria-label={tx.isDeleted ? 'Restore entry' : 'Delete entry'}
                              >
                                {tx.isDeleted ? (
                                  <RotateCcw className="h-3.5 w-3.5" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="hidden md:table-cell py-3.5 px-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {catName}
                      </td>
                      <td className="hidden md:table-cell py-3.5 px-3 text-xs text-slate-600 dark:text-slate-300 uppercase whitespace-nowrap">
                        {tx.paymentMode === 'bank' ? 'Bank' : tx.paymentMode}
                      </td>
                      <td
                        className={`hidden md:table-cell py-3.5 px-3 text-right font-mono text-sm font-semibold tabular-nums whitespace-nowrap ${amountColor(tx.type)}`}
                      >
                        {tx.type === 'income' || tx.type === 'deposit' ? '+' : '-'}
                        {formatINR(tx.amount)}
                      </td>
                      <td className="hidden md:table-cell py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {tx.receiptId && (
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(tx.receiptId!)}
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                              title="View attached bill"
                              aria-label="View attached bill"
                            >
                              <ImageIcon className="h-4 w-4" />
                            </button>
                          )}
                          {isValidHttpsUrl(tx.externalDriveLink) && (
                            <a
                              href={tx.externalDriveLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
                              title="Open external link"
                              aria-label="Open external link"
                            >
                              <ExternalLink className="h-4 w-4" />
                            </a>
                          )}
                          {canWrite && !locked && (
                            <>
                              {!tx.isDeleted && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(tx)}
                                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-white"
                                  title="Edit"
                                  aria-label="Edit entry"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onToggleDeleteTransaction(tx.id, !tx.isDeleted)}
                                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                title={tx.isDeleted ? 'Restore' : 'Soft delete'}
                                aria-label={tx.isDeleted ? 'Restore entry' : 'Soft delete entry'}
                              >
                                {tx.isDeleted ? (
                                  <RotateCcw className="h-4 w-4" />
                                ) : (
                                  <Trash2 className="h-4 w-4" />
                                )}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isSelectedMonthLocked && monthScope === 'selected' && (
        <p className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
          <Lock className="h-3.5 w-3.5" />
          {formatMonthLabel(selectedMonth)} is locked. Editing and deletion are disabled until an
          admin unlocks the month in Settings.
        </p>
      )}

      {/* Add / Edit Transaction Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmit}
            className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {editingTx ? 'Edit Ledger Entry' : 'New Ledger Entry'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Type Segmented Tabs */}
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-4">
              {(
                [
                  ['expense', 'Expense'],
                  ['income', 'Income'],
                  ['deposit', 'Deposit'],
                  ['deposit_refund', 'Refund'],
                  ['settlement', 'Settle'],
                ] as Array<[TransactionType, string]>
              ).map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTxType(t);
                    setCategoryId(defaultCategoryForType(t));
                  }}
                  className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    txType === t
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="2500"
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Date (IST) *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Category
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {availableCategoriesForForm.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="bank">Bank Transfer</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Description *
                </label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Fresh vegetables wholesale from mandi"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              {txType === 'expense' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Vendor / Shop
                    </label>
                    <input
                      type="text"
                      value={vendor}
                      onChange={(e) => setVendor(e.target.value)}
                      placeholder="Optional"
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Paid out-of-pocket by
                    </label>
                    <select
                      value={paidByEmail}
                      onChange={(e) => setPaidByEmail(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="">Hostel Cash / Bank</option>
                      {data.members
                        .filter((m) => !m.isDeleted)
                        .map((m) => (
                          <option key={m.id} value={m.email}>
                            {m.name} ({m.email})
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              )}

              {txType === 'settlement' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Reimbursed partner *
                  </label>
                  <select
                    required
                    value={settledToEmail}
                    onChange={(e) => setSettledToEmail(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">Select partner...</option>
                    {data.members
                      .filter((m) => !m.isDeleted)
                      .map((m) => (
                        <option key={m.id} value={m.email}>
                          {m.name} ({m.email})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {(txType === 'income' || txType === 'deposit' || txType === 'deposit_refund') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Student (optional)
                    </label>
                    <select
                      value={studentId}
                      onChange={(e) => setStudentId(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                    >
                      <option value="">None</option>
                      {data.students
                        .filter((s) => !s.isDeleted)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} · Rm {s.roomNumber}
                            {s.bedNumber}
                          </option>
                        ))}
                    </select>
                  </div>
                  {txType === 'income' && studentId && (
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        Fee for month
                      </label>
                      <input
                        type="month"
                        value={forMonth}
                        onChange={(e) => setForMonth(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Event tag (optional)
                  </label>
                  <select
                    value={eventId}
                    onChange={(e) => setEventId(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="">None</option>
                    {data.events
                      .filter((ev) => !ev.isDeleted)
                      .map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    External https:// link (optional)
                  </label>
                  <input
                    type="url"
                    value={externalDriveLink}
                    onChange={(e) => setExternalDriveLink(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Bill photo attachment */}
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>{compressing ? 'Compressing...' : pendingReceipt || existingReceiptId ? 'Replace bill photo' : 'Attach bill photo'}</span>
                    </button>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={grayscaleBill}
                        onChange={(e) => setGrayscaleBill(e.target.checked)}
                        className="rounded border-slate-300 text-teal-700"
                      />
                      B&amp;W bill mode
                    </label>
                  </div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleBillFile(f);
                      e.target.value = '';
                    }}
                  />
                </div>
                {pendingReceipt && (
                  <div className="mt-2.5 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                    <img
                      src={pendingReceipt.dataUrl}
                      alt="Compressed bill preview"
                      className="h-12 w-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                    />
                    <div>
                      <div className="font-medium text-slate-800 dark:text-slate-100">Ready to save locally</div>
                      <div className="font-mono">
                        {formatBytes(pendingReceipt.originalSizeBytes ?? 0)} → {formatBytes(pendingReceipt.sizeBytes)}
                      </div>
                    </div>
                  </div>
                )}
                {!pendingReceipt && existingReceiptId && (
                  <div className="mt-2 text-xs text-teal-700 dark:text-teal-400">
                    Existing receipt linked ({existingReceiptId.slice(0, 12)}…)
                  </div>
                )}
              </div>

              {formError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">{formError}</p>
              )}
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[42px] rounded-xl px-4 text-sm font-medium text-slate-700 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={compressing}
                className="min-h-[42px] rounded-xl px-5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50"
              >
                {editingTx ? 'Save changes' : 'Record entry'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
