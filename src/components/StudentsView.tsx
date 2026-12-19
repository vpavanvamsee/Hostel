import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  IndianRupee,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Member, PaymentMode, Student, Transaction, WorkspaceData } from '../types/ledger';
import {
  buildWhatsAppFeeReminderUrl,
  formatINR,
  formatMonthLabel,
  getTodayIST,
} from '../lib/format';
import { generateId } from '../lib/crypto';

interface StudentsViewProps {
  data: WorkspaceData;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  activeMember: Member;
  onSaveStudent: (student: Student, isEdit: boolean) => void;
  onDeleteStudent: (studentId: string) => void;
  onRecordPayment: (tx: Transaction) => Promise<void>;
}

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function StudentsView({
  data,
  selectedMonth,
  onChangeMonth,
  activeMember,
  onSaveStudent,
  onDeleteStudent,
  onRecordPayment,
}: StudentsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'partial' | 'pending'>('all');

  // Student modal
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [bedNumber, setBedNumber] = useState('A');
  const [monthlyFee, setMonthlyFee] = useState(String(data.settings.defaultMonthlyFee || 7500));
  const [securityDeposit, setSecurityDeposit] = useState(
    String(data.settings.defaultSecurityDeposit || 5000)
  );
  const [joinDate, setJoinDate] = useState(getTodayIST());
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState('');

  // Quick payment modal
  const [payStudent, setPayStudent] = useState<{ student: Student; due: number } | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<PaymentMode>('upi');
  const [payDate, setPayDate] = useState(getTodayIST());
  const [payAsDeposit, setPayAsDeposit] = useState(false);

  const canWrite = activeMember.role === 'admin' || activeMember.role === 'write';

  const rows = useMemo(() => {
    const paidMap = new Map<string, number>();
    for (const tx of data.transactions) {
      if (tx.isDeleted || tx.type !== 'income' || !tx.studentId) continue;
      const m = tx.forMonth || tx.month;
      if (m === selectedMonth) {
        paidMap.set(tx.studentId, (paidMap.get(tx.studentId) ?? 0) + tx.amount);
      }
    }

    const q = search.trim().toLowerCase();
    return data.students
      .filter((s) => !s.isDeleted)
      .map((s) => {
        const paid = paidMap.get(s.id) ?? 0;
        const due = Math.max(0, s.monthlyFee - paid);
        const status: 'paid' | 'partial' | 'pending' =
          paid >= s.monthlyFee ? 'paid' : paid > 0 ? 'partial' : 'pending';
        return { student: s, paid, due, status };
      })
      .filter((r) => (statusFilter === 'all' ? true : r.status === statusFilter))
      .filter(
        (r) =>
          !q ||
          r.student.name.toLowerCase().includes(q) ||
          r.student.roomNumber.toLowerCase().includes(q) ||
          r.student.phone.includes(q)
      )
      .sort((a, b) => a.student.roomNumber.localeCompare(b.student.roomNumber) || a.student.bedNumber.localeCompare(b.student.bedNumber));
  }, [data.students, data.transactions, selectedMonth, search, statusFilter]);

  const summary = useMemo(() => {
    let expected = 0;
    let collected = 0;
    let pending = 0;
    for (const r of rows) {
      if (!r.student.active) continue;
      expected += r.student.monthlyFee;
      collected += Math.min(r.paid, r.student.monthlyFee);
      pending += r.due;
    }
    return { expected, collected, pending };
  }, [rows]);

  const openAddStudent = () => {
    setEditingStudent(null);
    setName('');
    setPhone('');
    setParentPhone('');
    setRoomNumber('');
    setBedNumber('A');
    setMonthlyFee(String(data.settings.defaultMonthlyFee || 7500));
    setSecurityDeposit(String(data.settings.defaultSecurityDeposit || 5000));
    setJoinDate(getTodayIST());
    setActive(true);
    setNotes('');
    setStudentModalOpen(true);
  };

  const openEditStudent = (s: Student) => {
    setEditingStudent(s);
    setName(s.name);
    setPhone(s.phone);
    setParentPhone(s.parentPhone ?? '');
    setRoomNumber(s.roomNumber);
    setBedNumber(s.bedNumber);
    setMonthlyFee(String(s.monthlyFee));
    setSecurityDeposit(String(s.securityDeposit));
    setJoinDate(s.joinDate);
    setActive(s.active);
    setNotes(s.notes ?? '');
    setStudentModalOpen(true);
  };

  const handleStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const now = new Date().toISOString();
    const student: Student = {
      id: editingStudent?.id ?? generateId('stu'),
      name: name.trim(),
      phone: phone.trim(),
      parentPhone: parentPhone.trim() || undefined,
      roomNumber: roomNumber.trim(),
      bedNumber: bedNumber.trim() || 'A',
      monthlyFee: Math.max(0, Number(monthlyFee) || 0),
      securityDeposit: Math.max(0, Number(securityDeposit) || 0),
      joinDate: joinDate || getTodayIST(),
      active,
      notes: notes.trim() || undefined,
      createdAt: editingStudent?.createdAt ?? now,
      updatedAt: now,
    };
    onSaveStudent(student, Boolean(editingStudent));
    setStudentModalOpen(false);
  };

  const handleQuickPaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payStudent) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    const now = new Date().toISOString();
    const tx: Transaction = {
      id: generateId('tx'),
      date: payDate,
      month: payDate.slice(0, 7),
      type: payAsDeposit ? 'deposit' : 'income',
      categoryId: payAsDeposit ? 'cat_inc_deposit' : 'cat_inc_student_fee',
      amount: amt,
      description: payAsDeposit
        ? `${payStudent.student.name} — refundable security deposit`
        : `${payStudent.student.name} — ${formatMonthLabel(selectedMonth, true)} fee (Rm ${payStudent.student.roomNumber}${payStudent.student.bedNumber})`,
      paymentMode: payMode,
      studentId: payStudent.student.id,
      forMonth: payAsDeposit ? undefined : selectedMonth,
      createdByEmail: activeMember.email,
      createdAt: now,
      updatedAt: now,
    };
    await onRecordPayment(tx);
    setPayStudent(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Student Fees Directory
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Expected {formatINR(summary.expected)} · Collected {formatINR(summary.collected)} · Due{' '}
            {formatINR(summary.pending)}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonth(selectedMonth, -1))}
              className="min-h-[40px] min-w-[36px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-l-xl"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2.5 text-xs font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap tabular-nums">
              {formatMonthLabel(selectedMonth, true)}
            </span>
            <button
              type="button"
              onClick={() => onChangeMonth(shiftMonth(selectedMonth, 1))}
              className="min-h-[40px] min-w-[36px] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-r-xl"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {canWrite && (
            <button
              type="button"
              onClick={openAddStudent}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 text-sm font-medium text-white whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Add Student</span>
            </button>
          )}
        </div>
      </div>

      {/* Search & Status Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student name, room number, or phone..."
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-3.5 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 self-start">
          {(['all', 'pending', 'partial', 'paid'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Directory List */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No students found. Add residents to start tracking monthly rent and WhatsApp reminders.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map(({ student, paid, due, status }) => {
              const statusText =
                status === 'paid' ? 'Paid' : status === 'partial' ? 'Partial' : 'Pending';
              const statusColor =
                status === 'paid'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : status === 'partial'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-red-700 dark:text-red-400';
              const waUrl = buildWhatsAppFeeReminderUrl({
                phone: student.phone,
                studentName: student.name,
                hostelName: data.settings.hostelName,
                monthLabel: formatMonthLabel(selectedMonth),
                dueAmount: due,
                upiId: data.settings.upiId,
              });

              return (
                <div
                  key={student.id}
                  className={`px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                    !student.active ? 'opacity-60' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {student.name}
                      </span>
                      <span className={`text-xs font-semibold ${statusColor}`}>{statusText}</span>
                      {!student.active && (
                        <span className="text-xs text-slate-400">· Vacated</span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 font-mono tabular-nums">
                      <span>Room {student.roomNumber}-{student.bedNumber}</span>
                      <span>·</span>
                      <span>{student.phone}</span>
                      <span>·</span>
                      <span>Fee {formatINR(student.monthlyFee)}</span>
                      <span>·</span>
                      <span>Deposit {formatINR(student.securityDeposit)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap sm:justify-end">
                    <div className="text-left sm:text-right mr-1">
                      <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {due > 0 ? `Due ${formatINR(due)}` : formatINR(paid)}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        Paid {formatINR(paid)} / {formatINR(student.monthlyFee)}
                      </div>
                    </div>

                    {due > 0 && canWrite && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayStudent({ student, due });
                          setPayAmount(String(due));
                          setPayMode('upi');
                          setPayDate(getTodayIST());
                          setPayAsDeposit(false);
                        }}
                        className="min-h-[38px] inline-flex items-center gap-1 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-3 text-xs font-medium text-white whitespace-nowrap"
                      >
                        <IndianRupee className="h-3.5 w-3.5" />
                        <span>Record Payment</span>
                      </button>
                    )}

                    {due > 0 && student.phone && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 whitespace-nowrap"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>Remind</span>
                      </a>
                    )}

                    {canWrite && (
                      <div className="inline-flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => openEditStudent(student)}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          aria-label="Edit student"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        {activeMember.role === 'admin' && (
                          <button
                            type="button"
                            onClick={() => onDeleteStudent(student.id)}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            aria-label="Remove student"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Student Modal */}
      {studentModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleStudentSubmit}
            className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {editingStudent ? 'Edit Student' : 'Add Student'}
              </h2>
              <button
                type="button"
                onClick={() => setStudentModalOpen(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Full name *
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Mobile number *
                  </label>
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9849012345"
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Parent phone
                  </label>
                  <input
                    value={parentPhone}
                    onChange={(e) => setParentPhone(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Room *
                  </label>
                  <input
                    required
                    value={roomNumber}
                    onChange={(e) => setRoomNumber(e.target.value)}
                    placeholder="101"
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Bed
                  </label>
                  <input
                    value={bedNumber}
                    onChange={(e) => setBedNumber(e.target.value)}
                    placeholder="A"
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Join date
                  </label>
                  <input
                    type="date"
                    value={joinDate}
                    onChange={(e) => setJoinDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Monthly fee (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={monthlyFee}
                    onChange={(e) => setMonthlyFee(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Security deposit (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={securityDeposit}
                    onChange={(e) => setSecurityDeposit(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700"
                />
                Currently staying in hostel
              </label>
            </div>
            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setStudentModalOpen(false)}
                className="min-h-[42px] rounded-xl px-4 text-sm font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] rounded-xl px-5 text-sm font-medium bg-teal-700 hover:bg-teal-800 text-white"
              >
                Save student
              </button>
            </div>
          </form>
        </div>
      )}

      {/* One-Click Record Payment Modal */}
      {payStudent && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleQuickPaySubmit}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Record Payment
              </h2>
              <button
                type="button"
                onClick={() => setPayStudent(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              {payStudent.student.name} · Room {payStudent.student.roomNumber}-
              {payStudent.student.bedNumber} · {formatMonthLabel(selectedMonth)}
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Amount received (₹)
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono tabular-nums"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Mode
                  </label>
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  >
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="bank">Bank</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={payAsDeposit}
                  onChange={(e) => setPayAsDeposit(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700"
                />
                Record as refundable security deposit (excluded from P&amp;L)
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayStudent(null)}
                className="min-h-[42px] rounded-xl px-4 text-sm font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] rounded-xl px-5 text-sm font-medium bg-teal-700 hover:bg-teal-800 text-white"
              >
                Save payment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
