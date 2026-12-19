import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  HardDrive,
  Printer,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type {
  BackupPayload,
  Member,
  MergePreview,
  ReceiptBlobRecord,
  WorkspaceData,
} from '../types/ledger';
import {
  downloadTextFile,
  escapeCsvCell,
  formatBytes,
  formatDateIST,
  formatMonthLabel,
  getTodayIST,
} from '../lib/format';
import {
  buildBackupPayload,
  smartMergeWorkspaceData,
  validateBackupJson,
} from '../lib/merge';
import { getBrowserStorageEstimate, type StorageEstimateInfo } from '../lib/storage';

interface BackupViewProps {
  data: WorkspaceData;
  receipts: ReceiptBlobRecord[];
  activeMember: Member;
  selectedMonth: string;
  lastBackupAt?: string;
  onApplyImport: (
    mode: 'merge' | 'replace',
    mergedData: WorkspaceData,
    embeddedReceipts: Record<string, string>,
    summaryText: string
  ) => Promise<void>;
  onBackupCompleted: () => void;
  onPrintPnL: () => void;
  onNotify: (tone: 'success' | 'info' | 'error', text: string) => void;
}

export function BackupView({
  data,
  receipts,
  activeMember,
  selectedMonth,
  lastBackupAt,
  onApplyImport,
  onBackupCompleted,
  onPrintPnL,
  onNotify,
}: BackupViewProps) {
  const [busyExport, setBusyExport] = useState<'full' | 'lite' | null>(null);
  const [importError, setImportError] = useState('');
  const [stagedPayload, setStagedPayload] = useState<BackupPayload | null>(null);
  const [stagedMerged, setStagedMerged] = useState<WorkspaceData | null>(null);
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [applying, setApplying] = useState(false);
  const [estimate, setEstimate] = useState<StorageEstimateInfo>({
    usageBytes: 0,
    quotaBytes: 0,
    supported: false,
  });
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void getBrowserStorageEstimate().then(setEstimate);
  }, [receipts.length]);

  const handleDownloadJson = async (mode: 'full' | 'lite') => {
    setBusyExport(mode);
    try {
      const payload = await buildBackupPayload({
        data,
        exportedBy: activeMember.email,
        mode,
        receiptRecords: receipts,
      });
      const filename = `hostel_ledger_${mode}_${getTodayIST()}.json`;
      downloadTextFile(JSON.stringify(payload), filename, 'application/json');
      onBackupCompleted();
      onNotify(
        'success',
        mode === 'full'
          ? `Downloaded full backup (${payload.counts.transactions} entries, ${Object.keys(payload.receipts ?? {}).length} bill photos).`
          : `Downloaded lite backup (${payload.counts.transactions} entries, ready for WhatsApp).`
      );
    } catch {
      onNotify('error', 'Failed to generate backup file.');
    } finally {
      setBusyExport(null);
    }
  };

  const handleSelectFile = async (file: File) => {
    setImportError('');
    setStagedPayload(null);
    setStagedMerged(null);
    setPreview(null);
    try {
      const text = await file.text();
      const validation = await validateBackupJson(text);
      if (!validation.valid || !validation.payload) {
        setImportError(validation.error ?? 'Invalid backup file.');
        return;
      }
      const embeddedCount = Object.keys(validation.payload.receipts ?? {}).length;
      const { merged, preview: diffPreview } = smartMergeWorkspaceData(
        data,
        validation.payload.data,
        embeddedCount,
        validation.checksumValid,
        validation.checksumMessage
      );
      setStagedPayload(validation.payload);
      setStagedMerged(merged);
      setPreview(diffPreview);
      setImportMode('merge');
    } catch {
      setImportError('Could not read the selected file.');
    }
  };

  const handleConfirmImport = async () => {
    if (!stagedPayload || !stagedMerged || !preview) return;
    setApplying(true);
    try {
      if (importMode === 'replace') {
        // Auto-download a safety backup before Replace All
        const safety = await buildBackupPayload({
          data,
          exportedBy: activeMember.email,
          mode: 'full',
          receiptRecords: receipts,
        });
        downloadTextFile(
          JSON.stringify(safety),
          `hostel_ledger_safety_before_replace_${getTodayIST()}.json`,
          'application/json'
        );
      }

      const targetData = importMode === 'merge' ? stagedMerged : stagedPayload.data;
      const summaryText =
        importMode === 'merge'
          ? `Merged backup: +${preview.totalAdded} added, ${preview.totalUpdated} updated, ${preview.totalSkippedOlder} older skipped.`
          : `Replaced workspace from backup exported ${formatDateIST(stagedPayload.exportedAt, true)}. Safety backup auto-downloaded.`;
      await onApplyImport(
        importMode,
        targetData,
        stagedPayload.receipts ?? {},
        summaryText
      );
      setStagedPayload(null);
      setStagedMerged(null);
      setPreview(null);
    } finally {
      setApplying(false);
    }
  };

  const handleExportTransactionsCsv = () => {
    const catMap = new Map(data.categories.map((c) => [c.id, c.name]));
    const studentMap = new Map(data.students.map((s) => [s.id, s.name]));
    const headers = [
      'Date',
      'Month',
      'Type',
      'Category',
      'Amount (INR)',
      'Mode',
      'Description',
      'Vendor',
      'Student',
      'Paid By Email',
      'Settled To Email',
      'External Link',
      'Deleted',
    ];
    const rows = data.transactions.map((tx) =>
      [
        tx.date,
        tx.month,
        tx.type,
        catMap.get(tx.categoryId) ?? '',
        tx.amount,
        tx.paymentMode,
        tx.description,
        tx.vendor ?? '',
        tx.studentId ? studentMap.get(tx.studentId) ?? '' : '',
        tx.paidByEmail ?? '',
        tx.settledToEmail ?? '',
        tx.externalDriveLink ?? '',
        tx.isDeleted ? 'Yes' : 'No',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    downloadTextFile(
      [headers.join(','), ...rows].join('\n'),
      `hostel_ledger_transactions_${getTodayIST()}.csv`,
      'text/csv;charset=utf-8;'
    );
    onNotify('success', 'Exported Transactions CSV.');
  };

  const handleExportMonthlyPnLCsv = () => {
    const months = Array.from(
      new Set(data.transactions.filter((t) => !t.isDeleted).map((t) => t.month))
    ).sort();
    const headers = [
      'Month',
      'Operating Income (INR)',
      'Operating Expenses (INR)',
      'Net Profit (INR)',
      'Deposits Received (INR)',
      'Deposits Refunded (INR)',
      'Partner Settlements (INR)',
    ];
    const rows = months.map((m) => {
      let inc = 0;
      let exp = 0;
      let depIn = 0;
      let depOut = 0;
      let settled = 0;
      for (const tx of data.transactions) {
        if (tx.isDeleted || tx.month !== m) continue;
        if (tx.type === 'income') inc += tx.amount;
        if (tx.type === 'expense') exp += tx.amount;
        if (tx.type === 'deposit') depIn += tx.amount;
        if (tx.type === 'deposit_refund') depOut += tx.amount;
        if (tx.type === 'settlement') settled += tx.amount;
      }
      return [m, inc, exp, inc - exp, depIn, depOut, settled].map(escapeCsvCell).join(',');
    });
    downloadTextFile(
      [headers.join(','), ...rows].join('\n'),
      `hostel_ledger_monthly_pnl_${getTodayIST()}.csv`,
      'text/csv;charset=utf-8;'
    );
    onNotify('success', 'Exported Monthly P&L CSV.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Backup &amp; Portability
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Your ledger data and compressed bill photos sync live across invited devices. Download
          periodic `.json` backups for offline archives or merge partner backups via Smart Merge.
        </p>
      </div>

      {/* Honest status banner */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <HardDrive className="h-5 w-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
          <div className="text-sm text-slate-700 dark:text-slate-300">
            <div className="font-semibold text-slate-900 dark:text-white">
              Live cloud sync active (Firebase Spark free plan)
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Changes sync in real time across every invited partner&apos;s phone. Keep periodic Full
              or Lite `.json` backups here for offline archives, audits, or migrating between hostels.
            </p>
          </div>
        </div>
        {lastBackupAt && (
          <div className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            Last export: {formatDateIST(lastBackupAt, true)}
          </div>
        )}
      </div>

      {/* Download JSON Backups */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Full Backup (Data + Bill Photos)
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Downloads a SHA-256 verified `.json` archive including all transactions, students,
              tasks, audit logs, and {receipts.filter((r) => !r.isDeleted).length} compressed receipt
              photos.
            </p>
          </div>
          <button
            type="button"
            disabled={busyExport !== null}
            onClick={() => void handleDownloadJson('full')}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 text-sm font-medium text-white disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>{busyExport === 'full' ? 'Preparing...' : 'Download Full .json'}</span>
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Lite Backup (Data Only for WhatsApp)
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Compact `.json` without embedded photos. Fast to send to a partner over WhatsApp or
              email and merge directly into their device without touching existing local bills.
            </p>
          </div>
          <button
            type="button"
            disabled={busyExport !== null}
            onClick={() => void handleDownloadJson('lite')}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 text-sm font-medium text-slate-900 dark:text-slate-100 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>{busyExport === 'lite' ? 'Preparing...' : 'Download Lite .json'}</span>
          </button>
        </div>
      </section>

      {/* Import / Restore with Dry-Run Preview */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Import / Restore `.json` Backup
            </h2>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              Validates schema, receipt images, and SHA-256 checksum with a Dry-Run Preview before
              modifying any record.
            </p>
          </div>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4" />
            <span>Select .json file</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleSelectFile(f);
              e.target.value = '';
            }}
          />
        </div>

        {importError && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3.5 text-sm text-red-800 dark:text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{importError}</span>
          </div>
        )}

        {stagedPayload && preview && (
          <div className="rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/40 dark:bg-teal-950/20 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                {preview.checksumValid ? (
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                )}
                <span>Dry-Run Preview · {stagedPayload.data.settings.hostelName}</span>
              </div>
              <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                {preview.checksumMessage}
              </span>
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-400">
              Exported {formatDateIST(stagedPayload.exportedAt, true)} by {stagedPayload.exportedBy}{' '}
              · Mode: {stagedPayload.mode} · Embedded bill photos: {preview.embeddedReceiptsCount}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
                <div className="font-mono text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  +{preview.totalAdded}
                </div>
                <div className="text-xs text-slate-500">Added</div>
              </div>
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
                <div className="font-mono text-xl font-semibold text-sky-700 dark:text-sky-400 tabular-nums">
                  {preview.totalUpdated}
                </div>
                <div className="text-xs text-slate-500">Updated</div>
              </div>
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
                <div className="font-mono text-xl font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                  {preview.totalUnchanged}
                </div>
                <div className="text-xs text-slate-500">Unchanged</div>
              </div>
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
                <div className="font-mono text-xl font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                  {preview.totalSkippedOlder}
                </div>
                <div className="text-xs text-slate-500">Skipped older</div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-1.5 pr-3">Collection</th>
                    <th className="py-1.5 px-2 text-right">Added</th>
                    <th className="py-1.5 px-2 text-right">Updated</th>
                    <th className="py-1.5 px-2 text-right">Unchanged</th>
                    <th className="py-1.5 pl-2 text-right">Skipped Older</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {(Object.entries(preview.byCollection) as Array<[string, MergePreview['byCollection']['transactions']]>).map(
                    ([name, diff]) => (
                      <tr key={name}>
                        <td className="py-1.5 pr-3 font-sans capitalize text-slate-700 dark:text-slate-300">
                          {name}
                        </td>
                        <td className="py-1.5 px-2 text-right text-emerald-700 dark:text-emerald-400">
                          {diff.added}
                        </td>
                        <td className="py-1.5 px-2 text-right text-sky-700 dark:text-sky-400">
                          {diff.updated}
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-500">{diff.unchanged}</td>
                        <td className="py-1.5 pl-2 text-right text-amber-700 dark:text-amber-400">
                          {diff.skippedOlder}
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="importMode"
                    checked={importMode === 'merge'}
                    onChange={() => setImportMode('merge')}
                    className="text-teal-700"
                  />
                  <span className="font-medium text-slate-900 dark:text-white">
                    Smart Merge (recommended)
                  </span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="importMode"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                    className="text-red-600"
                  />
                  <span className="text-slate-700 dark:text-slate-300">
                    Replace All (auto-saves safety backup)
                  </span>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setStagedPayload(null);
                    setStagedMerged(null);
                    setPreview(null);
                  }}
                  className="min-h-[40px] rounded-xl px-4 text-sm font-medium bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={applying}
                  onClick={() => void handleConfirmImport()}
                  className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-4 text-sm font-medium text-white disabled:opacity-50 ${
                    importMode === 'replace'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-teal-700 hover:bg-teal-800'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {applying
                      ? 'Applying...'
                      : importMode === 'merge'
                        ? 'Apply Smart Merge'
                        : 'Replace Workspace'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* CSV & Print Reports */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1">
          Reports &amp; Spreadsheet Exports
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          Export clean CSV sheets for Excel/Google Sheets or print the {formatMonthLabel(selectedMonth)} P&amp;L.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportTransactionsCsv}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <span>Transactions CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportMonthlyPnLCsv}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <span>Monthly P&amp;L CSV</span>
          </button>
          <button
            type="button"
            onClick={onPrintPnL}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            <span>Print Monthly P&amp;L</span>
          </button>
        </div>

        {estimate.supported && estimate.quotaBytes > 0 && (
          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-4">
            <span>Browser storage estimate</span>
            <span className="font-mono tabular-nums">
              {formatBytes(estimate.usageBytes)} used / {formatBytes(estimate.quotaBytes)} available
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
