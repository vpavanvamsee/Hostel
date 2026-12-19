import { useMemo, useState } from 'react';
import { CheckCircle2, Handshake, X } from 'lucide-react';
import type { Member, PaymentMode, Transaction, WorkspaceData } from '../types/ledger';
import { formatDateIST, formatINR, getTodayIST } from '../lib/format';
import { generateId } from '../lib/crypto';

interface PartnersViewProps {
  data: WorkspaceData;
  activeMember: Member;
  onRecordSettlement: (tx: Transaction) => Promise<void>;
}

export function PartnersView({ data, activeMember, onRecordSettlement }: PartnersViewProps) {
  const [settleTarget, setSettleTarget] = useState<{ member: Member; owed: number } | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleDate, setSettleDate] = useState(getTodayIST());
  const [settleMode, setSettleMode] = useState<PaymentMode>('upi');
  const [settleNote, setSettleNote] = useState('');

  const isAdmin = activeMember.role === 'admin';
  const catMap = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);

  const partnerSummaries = useMemo(() => {
    const activeMembers = data.members.filter((m) => !m.isDeleted);
    const activeTx = data.transactions.filter((t) => !t.isDeleted);

    return activeMembers.map((member) => {
      const email = member.email.toLowerCase();
      const outOfPocketTx = activeTx.filter(
        (t) => t.type === 'expense' && t.paidByEmail?.toLowerCase() === email
      );
      const settlementTx = activeTx.filter(
        (t) => t.type === 'settlement' && t.settledToEmail?.toLowerCase() === email
      );
      const totalSpent = outOfPocketTx.reduce((s, t) => s + t.amount, 0);
      const totalSettled = settlementTx.reduce((s, t) => s + t.amount, 0);
      const owed = totalSpent - totalSettled;
      return {
        member,
        totalSpent,
        totalSettled,
        owed,
        recentItems: [...outOfPocketTx, ...settlementTx]
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 6),
      };
    });
  }, [data.members, data.transactions]);

  const totalPendingLiability = partnerSummaries.reduce((s, p) => s + Math.max(0, p.owed), 0);

  const handleSettleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    const amt = Number(settleAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    const now = new Date().toISOString();
    const tx: Transaction = {
      id: generateId('tx'),
      date: settleDate,
      month: settleDate.slice(0, 7),
      type: 'settlement',
      categoryId: 'cat_exp_settlement',
      amount: amt,
      description:
        settleNote.trim() || `Out-of-pocket reimbursement to ${settleTarget.member.name}`,
      paymentMode: settleMode,
      settledToEmail: settleTarget.member.email.toLowerCase(),
      createdByEmail: activeMember.email,
      createdAt: now,
      updatedAt: now,
    };
    await onRecordSettlement(tx);
    setSettleTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Partner Settlements
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Track out-of-pocket expenses paid personally by partners and record reimbursements.
          </p>
        </div>
        <div className="text-sm font-mono tabular-nums text-slate-700 dark:text-slate-300">
          Total owed: <span className="font-semibold text-amber-700 dark:text-amber-400">{formatINR(totalPendingLiability)}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {partnerSummaries.map(({ member, totalSpent, totalSettled, owed, recentItems }) => (
          <section
            key={member.id}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                    {member.name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {member.email} · {member.role}
                  </p>
                </div>
                {owed > 0 ? (
                  isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setSettleTarget({ member, owed });
                        setSettleAmount(String(owed));
                        setSettleDate(getTodayIST());
                        setSettleMode('upi');
                        setSettleNote('');
                      }}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-3 text-xs font-medium text-white whitespace-nowrap shrink-0"
                    >
                      <Handshake className="h-3.5 w-3.5" />
                      <span>Record Settlement</span>
                    </button>
                  )
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Settled
                  </span>
                )}
              </div>

              <div className="mt-4 py-3 border-y border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="text-sm text-slate-700 dark:text-slate-300">
                  {owed > 0 ? (
                    <>
                      Hostel owes <span className="font-semibold">{member.name}</span>
                    </>
                  ) : owed < 0 ? (
                    <>
                      Over-reimbursed <span className="font-semibold">{member.name}</span>
                    </>
                  ) : (
                    'No pending balance'
                  )}
                </div>
                <div
                  className={`font-mono text-lg font-semibold tabular-nums ${
                    owed > 0
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {formatINR(Math.abs(owed))}
                </div>
              </div>

              <div className="mt-2.5 flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                <span>Paid out-of-pocket {formatINR(totalSpent)}</span>
                <span>·</span>
                <span>Reimbursed {formatINR(totalSettled)}</span>
              </div>

              {recentItems.length > 0 && (
                <div className="mt-4 space-y-2">
                  {recentItems.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300"
                    >
                      <div className="min-w-0 truncate">
                        <span className="font-mono text-slate-400 mr-1.5">
                          {formatDateIST(tx.date).slice(0, 6)}
                        </span>
                        <span>{tx.description}</span>
                        <span className="text-slate-400">
                          {' '}
                          ({tx.type === 'settlement' ? 'Settled' : catMap.get(tx.categoryId)?.name ?? 'Expense'})
                        </span>
                      </div>
                      <span
                        className={`font-mono tabular-nums shrink-0 ${
                          tx.type === 'settlement'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {tx.type === 'settlement' ? '-' : '+'}
                        {formatINR(tx.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        ))}
      </div>

      {!isAdmin && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Only admins can record partner reimbursement settlements. Switch profile role in Settings
          if needed.
        </p>
      )}

      {settleTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSettleSubmit}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Record Settlement
              </h2>
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Reimbursing {settleTarget.member.name} (pending balance {formatINR(settleTarget.owed)}).
              Settlements are excluded from P&amp;L so expenses are never double-counted.
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Amount (₹)
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono tabular-nums"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Mode
                  </label>
                  <select
                    value={settleMode}
                    onChange={(e) => setSettleMode(e.target.value as PaymentMode)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  >
                    <option value="upi">UPI</option>
                    <option value="bank">Bank</option>
                    <option value="cash">Cash</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={settleDate}
                    onChange={(e) => setSettleDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Note (optional)
                </label>
                <input
                  type="text"
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                  placeholder="UPI ref or remark"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="min-h-[42px] rounded-xl px-4 text-sm font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] rounded-xl px-5 text-sm font-medium bg-teal-700 hover:bg-teal-800 text-white"
              >
                Confirm settlement
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
