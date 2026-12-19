import { useRef, useState } from 'react';
import {
  ArrowRight,
  Copy,
  Check,
  LogOut,
  Moon,
  Plus,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CloudHostelRef } from '../lib/firestoreSync';

interface CloudWorkspacePickerProps {
  user: User;
  hostels: CloudHostelRef[];
  loading: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSignOut: () => void;
  onOpenHostel: (hostelId: string) => void;
  onCreateHostel: (params: {
    hostelName: string;
    address: string;
    phone: string;
    upiId: string;
  }) => Promise<void>;
  onLoadDemoHostel: () => Promise<void>;
  onImportJsonToCloud: (file: File) => Promise<void>;
}

export function CloudWorkspacePicker({
  user,
  hostels,
  loading,
  theme,
  onToggleTheme,
  onSignOut,
  onOpenHostel,
  onCreateHostel,
  onLoadDemoHostel,
  onImportJsonToCloud,
}: CloudWorkspacePickerProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [hostelName, setHostelName] = useState('');
  const [phone, setPhone] = useState('');
  const [upiId, setUpiId] = useState('');
  const [address, setAddress] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const email = (user.email ?? '').toLowerCase();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostelName.trim()) return;
    setBusy(true);
    try {
      await onCreateHostel({ hostelName, address, phone, upiId });
      setShowCreate(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between gap-6 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          HostelLedger
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
            {email}
          </span>
          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 px-3 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main className="flex-1 px-4 py-10 sm:py-12 max-w-4xl w-full mx-auto space-y-8">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Your shared hostels
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Signed in as <span className="font-medium text-slate-900 dark:text-slate-100">{email}</span>
            . Open a hostel you were invited to or create a new one.
          </p>
        </div>

        {/* Shared Hostels List */}
        {loading ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
            Loading your shared hostels…
          </div>
        ) : hostels.length > 0 ? (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
            {hostels.map((h) => (
              <button
                key={h.hostelId}
                type="button"
                onClick={() => onOpenHostel(h.hostelId)}
                className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left transition-colors"
              >
                <div className="min-w-0">
                  <div className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                    {h.hostelName}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Role: <span className="font-medium capitalize">{h.role}</span> ·{' '}
                    {h.canViewPnL || h.role === 'admin' ? 'P&L visible' : 'P&L restricted'} · Added by{' '}
                    {h.addedByEmail}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0">
                  Open
                  <ArrowRight className="h-4 w-4" />
                </span>
              </button>
            ))}
          </section>
        ) : (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-sm text-slate-600 dark:text-slate-400">
              <div className="font-semibold text-slate-900 dark:text-white">
                Waiting for an admin invite?
              </div>
              <p className="mt-0.5 text-xs">
                Share your Google email with your hostel admin so they can add you under{' '}
                <span className="font-medium">Settings → Members &amp; Roles</span>. As soon as
                they add it, the hostel will appear here automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied email' : 'Copy email'}</span>
            </button>
          </div>
        )}

        {/* Create / Demo / Import Actions */}
        {!showCreate ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowCreate(true)}
              className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-teal-600 dark:hover:border-teal-500 transition-colors"
            >
              <Plus className="h-5 w-5 text-teal-700 dark:text-teal-400 mb-3" />
              <div className="font-display font-semibold text-slate-900 dark:text-white">
                Create New Hostel
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Start a live cloud workspace where you are the admin and can invite partners by
                Gmail.
              </p>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onLoadDemoHostel();
                } finally {
                  setBusy(false);
                }
              }}
              className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-teal-600 dark:hover:border-teal-500 transition-colors disabled:opacity-50"
            >
              <Sparkles className="h-5 w-5 text-slate-700 dark:text-slate-300 mb-3" />
              <div className="font-display font-semibold text-slate-900 dark:text-white">
                {busy ? 'Creating demo…' : 'Create Demo Hostel'}
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Seeds Sri Sai Boys &amp; PG Hostel into your live cloud account to test roles and
                charts.
              </p>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-teal-600 dark:hover:border-teal-500 transition-colors disabled:opacity-50"
            >
              <Upload className="h-5 w-5 text-slate-700 dark:text-slate-300 mb-3" />
              <div className="font-display font-semibold text-slate-900 dark:text-white">
                Import .json to Cloud
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Upload an existing HostelLedger `.json` backup to turn it into a shared live hostel.
              </p>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setBusy(true);
                  try {
                    await onImportJsonToCloud(file);
                  } finally {
                    setBusy(false);
                  }
                }
                e.target.value = '';
              }}
            />
          </div>
        ) : (
          <form
            onSubmit={handleCreateSubmit}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 max-w-xl"
          >
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Create shared hostel
            </h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Hostel name *
              </label>
              <input
                required
                value={hostelName}
                onChange={(e) => setHostelName(e.target.value)}
                placeholder="e.g. Sri Sai Boys & PG Hostel"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Contact phone
                </label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  UPI ID (optional)
                </label>
                <input
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="myhostel@upi"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Address (optional)
              </label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="min-h-[40px] rounded-xl px-4 text-sm font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] rounded-xl px-5 text-sm font-medium bg-teal-700 hover:bg-teal-800 text-white disabled:opacity-50"
              >
                {busy ? 'Creating…' : 'Create hostel'}
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
