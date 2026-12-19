import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Lock,
  Plus,
  Search,
  Trash2,
  Unlock,
  UserCheck,
} from 'lucide-react';
import type {
  Category,
  EventItem,
  Member,
  MemberRole,
  WorkspaceData,
  WorkspaceSettings,
} from '../types/ledger';
import {
  formatDateIST,
  formatMonthLabel,
  getCurrentMonthIST,
  getRecentMonths,
} from '../lib/format';
import { generateId } from '../lib/crypto';
import { ConfirmModal } from './ConfirmModal';

interface SettingsViewProps {
  data: WorkspaceData;
  activeMember: Member;
  onUpdateSettings: (settings: WorkspaceSettings) => void;
  onSwitchActiveEmail: (email: string) => void;
  onSaveMember: (member: Member, isEdit: boolean) => void;
  onDeleteMember: (memberId: string) => void;
  onAddCategory: (cat: Category) => void;
  onAddEvent: (ev: EventItem) => void;
  onToggleLockMonth: (monthKey: string) => void;
  onTriggerSafetyBackup: () => Promise<void>;
  onWipeWorkspace: () => Promise<void>;
}

export function SettingsView({
  data,
  activeMember,
  onUpdateSettings,
  onSwitchActiveEmail,
  onSaveMember,
  onDeleteMember,
  onAddCategory,
  onAddEvent,
  onToggleLockMonth,
  onTriggerSafetyBackup,
  onWipeWorkspace,
}: SettingsViewProps) {
  const isAdmin = activeMember.role === 'admin';

  // Hostel settings form
  const [hostelName, setHostelName] = useState(data.settings.hostelName);
  const [address, setAddress] = useState(data.settings.address);
  const [phone, setPhone] = useState(data.settings.phone);
  const [upiId, setUpiId] = useState(data.settings.upiId);
  const [defaultFee, setDefaultFee] = useState(String(data.settings.defaultMonthlyFee));
  const [defaultDep, setDefaultDep] = useState(String(data.settings.defaultSecurityDeposit));

  // New member
  const [memName, setMemName] = useState('');
  const [memEmail, setMemEmail] = useState('');
  const [memRole, setMemRole] = useState<MemberRole>('write');
  const [memPnL, setMemPnL] = useState(false);

  // New category
  const [catName, setCatName] = useState('');
  const [catKind, setCatKind] = useState<'expense' | 'income'>('expense');
  const [catMess, setCatMess] = useState(false);

  // New event
  const [evName, setEvName] = useState('');
  const [evMonth, setEvMonth] = useState(getCurrentMonthIST());
  const [evBudget, setEvBudget] = useState('');

  // Audit log search
  const [logQuery, setLogQuery] = useState('');

  // Danger Zone wipe modal
  const [wipeOpen, setWipeOpen] = useState(false);

  const lockableMonths = useMemo(() => {
    const recent = getRecentMonths(getCurrentMonthIST(), 6);
    const merged = Array.from(new Set([...recent, ...data.settings.lockedMonths]));
    return merged.sort().reverse();
  }, [data.settings.lockedMonths]);

  const filteredLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    return data.auditLogs
      .filter(
        (l) =>
          !q ||
          l.summary.toLowerCase().includes(q) ||
          l.actorName.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [data.auditLogs, logQuery]);

  const handleSaveHostel = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      ...data.settings,
      hostelName: hostelName.trim() || data.settings.hostelName,
      address: address.trim(),
      phone: phone.trim(),
      upiId: upiId.trim(),
      defaultMonthlyFee: Math.max(0, Number(defaultFee) || 0),
      defaultSecurityDeposit: Math.max(0, Number(defaultDep) || 0),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memName.trim() || !memEmail.trim()) return;
    const now = new Date().toISOString();
    onSaveMember(
      {
        id: generateId('mem'),
        name: memName.trim(),
        email: memEmail.trim().toLowerCase(),
        role: memRole,
        canViewPnL: memRole === 'admin' ? true : memPnL,
        createdAt: now,
        updatedAt: now,
      },
      false
    );
    setMemName('');
    setMemEmail('');
    setMemRole('write');
    setMemPnL(false);
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const now = new Date().toISOString();
    onAddCategory({
      id: generateId('cat'),
      name: catName.trim(),
      kind: catKind,
      isMess: catKind === 'expense' ? catMess : false,
      createdAt: now,
      updatedAt: now,
    });
    setCatName('');
    setCatMess(false);
  };

  const handleAddEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evName.trim()) return;
    const now = new Date().toISOString();
    onAddEvent({
      id: generateId('evt'),
      name: evName.trim(),
      month: evMonth,
      budget: evBudget ? Number(evBudget) : undefined,
      createdAt: now,
      updatedAt: now,
    });
    setEvName('');
    setEvBudget('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Settings &amp; Audit Log
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Configure hostel details, partner roles, monthly book locks, and inspect the append-only
          audit history.
        </p>
      </div>

      {/* Hostel Profile */}
      <form
        onSubmit={handleSaveHostel}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Hostel Profile
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Hostel name
            </label>
            <input
              disabled={!isAdmin}
              value={hostelName}
              onChange={(e) => setHostelName(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              UPI ID (used in WhatsApp fee reminders)
            </label>
            <input
              disabled={!isAdmin}
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Contact phone
            </label>
            <input
              disabled={!isAdmin}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Address
            </label>
            <input
              disabled={!isAdmin}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Default monthly fee (₹)
            </label>
            <input
              disabled={!isAdmin}
              type="number"
              value={defaultFee}
              onChange={(e) => setDefaultFee(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Default security deposit (₹)
            </label>
            <input
              disabled={!isAdmin}
              type="number"
              value={defaultDep}
              onChange={(e) => setDefaultDep(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono disabled:opacity-60"
            />
          </div>
        </div>
        {isAdmin && (
          <div className="flex justify-end">
            <button
              type="submit"
              className="min-h-[40px] rounded-xl bg-teal-700 hover:bg-teal-800 px-5 text-sm font-medium text-white"
            >
              Save hostel settings
            </button>
          </div>
        )}
      </form>

      {/* Team Members & Client-side Role Guards */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Members &amp; Roles
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Client-side roles (admin, write, view, and canViewPnL) are UI workflow guards to prevent
            accidental edits on shared devices — they are not server-enforced security boundaries.
          </p>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {data.members
            .filter((m) => !m.isDeleted)
            .map((m) => {
              const isCurrent = m.email.toLowerCase() === activeMember.email.toLowerCase();
              return (
                <div
                  key={m.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {m.name} {isCurrent && <span className="text-xs text-teal-700 dark:text-teal-400">(Active)</span>}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {m.email}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      disabled={!isAdmin || isCurrent}
                      value={m.role}
                      onChange={(e) =>
                        onSaveMember(
                          {
                            ...m,
                            role: e.target.value as MemberRole,
                            canViewPnL: e.target.value === 'admin' ? true : m.canViewPnL,
                            updatedAt: new Date().toISOString(),
                          },
                          true
                        )
                      }
                      className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs disabled:opacity-60"
                    >
                      <option value="admin">admin</option>
                      <option value="write">write</option>
                      <option value="view">view</option>
                    </select>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <input
                        type="checkbox"
                        disabled={!isAdmin || m.role === 'admin'}
                        checked={m.role === 'admin' || m.canViewPnL}
                        onChange={(e) =>
                          onSaveMember(
                            { ...m, canViewPnL: e.target.checked, updatedAt: new Date().toISOString() },
                            true
                          )
                        }
                        className="rounded border-slate-300 text-teal-700"
                      />
                      P&amp;L
                    </label>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => onSwitchActiveEmail(m.email)}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        Use profile
                      </button>
                    )}
                    {isAdmin && !isCurrent && (
                      <button
                        type="button"
                        onClick={() => onDeleteMember(m.id)}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        aria-label="Remove member"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
        </div>

        {isAdmin && (
          <form onSubmit={handleAddMember} className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
            <input
              required
              value={memName}
              onChange={(e) => setMemName(e.target.value)}
              placeholder="Partner / staff name"
              className="flex-1 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
            />
            <input
              required
              type="email"
              value={memEmail}
              onChange={(e) => setMemEmail(e.target.value)}
              placeholder="email@gmail.com"
              className="flex-1 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
            />
            <select
              value={memRole}
              onChange={(e) => setMemRole(e.target.value as MemberRole)}
              className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
            >
              <option value="write">write</option>
              <option value="view">view</option>
              <option value="admin">admin</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
              <input
                type="checkbox"
                checked={memRole === 'admin' || memPnL}
                disabled={memRole === 'admin'}
                onChange={(e) => setMemPnL(e.target.checked)}
                className="rounded border-slate-300 text-teal-700"
              />
              P&amp;L
            </label>
            <button
              type="submit"
              className="min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl bg-teal-700 hover:bg-teal-800 px-4 text-sm font-medium text-white whitespace-nowrap"
            >
              <Plus className="h-4 w-4" /> Add
            </button>
          </form>
        )}
      </section>

      {/* Categories & Events */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Custom Categories
          </h2>
          {isAdmin && (
            <form onSubmit={handleAddCategory} className="flex flex-wrap gap-2">
              <input
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Category name"
                className="flex-1 min-w-[140px] min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
              />
              <select
                value={catKind}
                onChange={(e) => setCatKind(e.target.value as 'expense' | 'income')}
                className="min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </select>
              {catKind === 'expense' && (
                <label className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={catMess}
                    onChange={(e) => setCatMess(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700"
                  />
                  Mess
                </label>
              )}
              <button
                type="submit"
                className="min-h-[38px] rounded-xl bg-teal-700 hover:bg-teal-800 px-3.5 text-xs font-medium text-white"
              >
                Add
              </button>
            </form>
          )}
          <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {data.categories
              .filter((c) => !c.isDeleted)
              .map((c) => (
                <div key={c.id} className="py-2 flex items-center justify-between">
                  <span className="text-slate-800 dark:text-slate-200">{c.name}</span>
                  <span className="text-slate-500 capitalize">
                    {c.kind}
                    {c.isMess ? ' · Mess' : ''}
                    {c.isDeposit ? ' · Non-P&L' : ''}
                  </span>
                </div>
              ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Hostel Events
          </h2>
          {isAdmin && (
            <form onSubmit={handleAddEvent} className="flex flex-wrap gap-2">
              <input
                required
                value={evName}
                onChange={(e) => setEvName(e.target.value)}
                placeholder="e.g. Pongal Celebration"
                className="flex-1 min-w-[140px] min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
              />
              <input
                type="month"
                value={evMonth}
                onChange={(e) => setEvMonth(e.target.value)}
                className="min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 text-xs"
              />
              <input
                type="number"
                value={evBudget}
                onChange={(e) => setEvBudget(e.target.value)}
                placeholder="Budget ₹"
                className="w-24 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs font-mono"
              />
              <button
                type="submit"
                className="min-h-[38px] rounded-xl bg-teal-700 hover:bg-teal-800 px-3.5 text-xs font-medium text-white"
              >
                Add
              </button>
            </form>
          )}
          <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {data.events.filter((e) => !e.isDeleted).length === 0 ? (
              <p className="py-4 text-slate-500">No events added yet.</p>
            ) : (
              data.events
                .filter((e) => !e.isDeleted)
                .map((ev) => (
                  <div key={ev.id} className="py-2 flex items-center justify-between">
                    <span className="text-slate-800 dark:text-slate-200">{ev.name}</span>
                    <span className="text-slate-500 font-mono">
                      {formatMonthLabel(ev.month, true)}
                      {ev.budget ? ` · ₹${ev.budget.toLocaleString('en-IN')}` : ''}
                    </span>
                  </div>
                ))
            )}
          </div>
        </section>
      </div>

      {/* Monthly Book Lock */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Monthly Book Lock
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Lock finalized months to prevent accidental edits or deletions.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
          {lockableMonths.map((m) => {
            const locked = data.settings.lockedMonths.includes(m);
            return (
              <button
                key={m}
                type="button"
                disabled={!isAdmin}
                onClick={() => onToggleLockMonth(m)}
                className={`min-h-[44px] rounded-xl border px-3 text-xs font-medium flex items-center justify-between gap-2 transition-colors disabled:opacity-60 ${
                  locked
                    ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span className="truncate">{formatMonthLabel(m, true)}</span>
                {locked ? <Lock className="h-3.5 w-3.5 shrink-0" /> : <Unlock className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
              </button>
            );
          })}
        </div>
      </section>

      {/* Append-only Audit Log */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Audit Log (Append-Only)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {data.auditLogs.length} recorded actions · Preserved and deduplicated during Smart Merge
            </p>
          </div>
          <div className="relative sm:w-64">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={logQuery}
              onChange={(e) => setLogQuery(e.target.value)}
              placeholder="Filter audit log..."
              className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 text-xs"
            />
          </div>
        </div>
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {filteredLogs.map((log) => (
            <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
              <div className="min-w-0">
                <span className="font-medium text-slate-900 dark:text-slate-100">{log.summary}</span>
                <span className="text-slate-500 dark:text-slate-400">
                  {' '}
                  · {log.actorName} ({log.action})
                </span>
              </div>
              <span className="font-mono text-slate-400 whitespace-nowrap shrink-0">
                {formatDateIST(log.timestamp, true)}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Danger Zone */}
      <section className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-base font-semibold text-red-900 dark:text-red-200">
              Danger Zone — Wipe Workspace
            </h2>
            <p className="text-xs text-red-800/80 dark:text-red-300/80 mt-0.5">
              Permanently deletes this workspace&apos;s local records and IndexedDB receipt photos
              from this browser. Download a backup first.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void onTriggerSafetyBackup()}
            className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap"
          >
            Backup first
          </button>
          <button
            type="button"
            onClick={() => setWipeOpen(true)}
            className="min-h-[40px] rounded-xl bg-red-600 hover:bg-red-700 px-4 text-xs font-medium text-white whitespace-nowrap"
          >
            Wipe workspace
          </button>
        </div>
      </section>

      <ConfirmModal
        open={wipeOpen}
        title="Delete this entire workspace?"
        description="This will remove all transactions, students, tasks, audit logs, and compressed bill photos for this workspace from this browser. This cannot be undone."
        confirmLabel="Permanently Delete"
        danger
        requireTypedWord="DELETE"
        onCancel={() => setWipeOpen(false)}
        onConfirm={async () => {
          setWipeOpen(false);
          await onWipeWorkspace();
        }}
      />
    </div>
  );
}
