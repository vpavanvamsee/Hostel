import { useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  FolderOpen,
  Plus,
  Sparkles,
  Upload,
  Moon,
  Sun,
  HardDrive,
} from 'lucide-react';
import type { SavedWorkspaceRef } from '../types/ledger';
import { formatDateIST } from '../lib/format';

interface WorkspaceSetupProps {
  savedWorkspaces: SavedWorkspaceRef[];
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onCreateNew: (params: {
    hostelName: string;
    adminName: string;
    adminEmail: string;
    address: string;
    phone: string;
    upiId: string;
  }) => void;
  onLoadDemo: () => void;
  onOpenExisting: (workspaceKey: string) => void;
  onImportJsonFile: (file: File) => void;
}

export function WorkspaceSetup({
  savedWorkspaces,
  theme,
  onToggleTheme,
  onCreateNew,
  onLoadDemo,
  onOpenExisting,
  onImportJsonFile,
}: WorkspaceSetupProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [hostelName, setHostelName] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [upiId, setUpiId] = useState('');
  const [address, setAddress] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostelName.trim() || !adminEmail.trim()) return;
    onCreateNew({ hostelName, adminName, adminEmail, phone, upiId, address });
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          HostelLedger
        </span>
        <button
          type="button"
          onClick={onToggleTheme}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          aria-label="Toggle light or dark theme"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-4xl">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              Simple, reliable accounts for your hostel
            </h1>
            <p className="mt-3 text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Track student fees, daily mess expenses, receipt photos, partner settlements, and
              monthly profit &amp; loss directly in this browser with full JSON and CSV portability.
            </p>
            <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <HardDrive className="h-3.5 w-3.5 shrink-0" />
              <span>Local-first storage on this device</span>
              <span aria-hidden="true">·</span>
              <span>Google Drive sync disabled</span>
              <span aria-hidden="true">·</span>
              <span>INR &amp; IST ready</span>
            </p>
          </div>

          {!showCreateForm ? (
            <div className="space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(true)}
                  className="group text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 hover:border-teal-600 dark:hover:border-teal-500 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="h-10 w-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center mb-4">
                      <Plus className="h-5 w-5" />
                    </div>
                    <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      Create New Workspace
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      Start a fresh hostel book preloaded with standard Indian mess and rent
                      categories.
                    </p>
                  </div>
                  <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 dark:text-teal-400">
                    <span>Set up hostel</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={onLoadDemo}
                  className="group text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 hover:border-teal-600 dark:hover:border-teal-500 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="h-10 w-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center mb-4">
                      <Sparkles className="h-5 w-5" />
                    </div>
                    <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      Load Sample Demo Data
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      Explore Sri Sai Boys &amp; PG Hostel with 12 students, 4 months of ledger
                      entries, spikes, and tasks.
                    </p>
                  </div>
                  <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                    <span>Open demo ledger</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="group text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 hover:border-teal-600 dark:hover:border-teal-500 transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="h-10 w-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center mb-4">
                      <Upload className="h-5 w-5" />
                    </div>
                    <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      Restore .json Backup
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      Import a full or lite HostelLedger backup received over WhatsApp, email, or
                      another device.
                    </p>
                  </div>
                  <div className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                    <span>Choose backup file</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportJsonFile(file);
                    e.target.value = '';
                  }}
                />
              </div>

              {savedWorkspaces.length > 0 && (
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                    <FolderOpen className="h-4 w-4 text-slate-500" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Saved workspaces on this device
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {savedWorkspaces.map((ws) => (
                      <button
                        key={ws.key}
                        type="button"
                        onClick={() => onOpenExisting(ws.key)}
                        className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors text-left"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {ws.hostelName}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                            <span>{ws.ownerEmail}</span>
                            <span aria-hidden="true"> · </span>
                            <span>Last opened {formatDateIST(ws.lastOpenedAt, true)}</span>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap shrink-0">
                          Open
                          <ArrowRight className="h-4 w-4" />
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="max-w-xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8"
            >
              <div className="flex items-center gap-2.5 mb-6">
                <BookOpenCheck className="h-5 w-5 text-teal-700 dark:text-teal-400" />
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                  New hostel workspace
                </h2>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Hostel name *
                  </label>
                  <input
                    type="text"
                    required
                    value={hostelName}
                    onChange={(e) => setHostelName(e.target.value)}
                    placeholder="e.g. Sri Venkateswara Boys Hostel"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Admin / Partner name *
                    </label>
                    <input
                      type="text"
                      required
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      placeholder="e.g. Ramesh Reddy"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Admin email (workspace key) *
                    </label>
                    <input
                      type="email"
                      required
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="partner@gmail.com"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Contact phone
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98480 00000"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Hostel UPI ID (for fee reminders)
                    </label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="myhostel@upi"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Address (shown on printed P&amp;L)
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street, area, city, PIN"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                  />
                </div>
              </div>

              <div className="mt-7 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="min-h-[42px] rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors"
                >
                  Back
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-xl px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 transition-colors"
                >
                  Create workspace
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
