import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  HardDrive,
  Trash2,
  X,
} from 'lucide-react';
import type { Member, ReceiptBlobRecord, Transaction, WorkspaceData } from '../types/ledger';
import { formatBytes, formatDateIST, formatINR, getTodayIST } from '../lib/format';
import { compressReceiptImage } from '../lib/compress';
import { generateId } from '../lib/crypto';
import { getBrowserStorageEstimate, type StorageEstimateInfo } from '../lib/storage';

interface BillVaultViewProps {
  data: WorkspaceData;
  receipts: ReceiptBlobRecord[];
  activeMember: Member;
  focusedReceiptId: string | null;
  onClearFocusedReceipt: () => void;
  onAddReceipt: (receipt: ReceiptBlobRecord, linkTransactionId?: string) => Promise<void>;
  onDeleteReceipt: (receiptId: string) => Promise<void>;
}

const PAGE_SIZE = 12;

export function BillVaultView({
  data,
  receipts,
  activeMember,
  focusedReceiptId,
  onClearFocusedReceipt,
  onAddReceipt,
  onDeleteReceipt,
}: BillVaultViewProps) {
  const [subTab, setSubTab] = useState<'gallery' | 'missing'>('gallery');
  const [page, setPage] = useState(1);
  const [grayscale, setGrayscale] = useState(true);
  const [compressing, setCompressing] = useState(false);
  const [caption, setCaption] = useState('');
  const [attachTargetTxId, setAttachTargetTxId] = useState<string>('');
  const [lightbox, setLightbox] = useState<ReceiptBlobRecord | null>(null);
  const [estimate, setEstimate] = useState<StorageEstimateInfo>({
    usageBytes: 0,
    quotaBytes: 0,
    supported: false,
  });
  const fileRef = useRef<HTMLInputElement | null>(null);

  const canWrite = activeMember.role === 'admin' || activeMember.role === 'write';
  const txMap = useMemo(() => new Map(data.transactions.map((t) => [t.id, t])), [data.transactions]);

  const activeReceipts = useMemo(
    () =>
      receipts
        .filter((r) => !r.isDeleted)
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
    [receipts]
  );

  const missingBills = useMemo(
    () =>
      data.transactions
        .filter((t) => !t.isDeleted && t.type === 'expense' && !t.receiptId && !t.externalDriveLink)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [data.transactions]
  );

  useEffect(() => {
    void getBrowserStorageEstimate().then(setEstimate);
  }, [activeReceipts.length]);

  useEffect(() => {
    if (!focusedReceiptId) return;
    const found = activeReceipts.find((r) => r.id === focusedReceiptId);
    if (found) setLightbox(found);
    onClearFocusedReceipt();
  }, [focusedReceiptId, activeReceipts, onClearFocusedReceipt]);

  const totalPages = Math.max(1, Math.ceil(activeReceipts.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedReceipts = activeReceipts.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const totalReceiptBytes = useMemo(
    () => activeReceipts.reduce((sum, r) => sum + (r.sizeBytes || 0), 0),
    [activeReceipts]
  );

  const handleUploadFile = async (file: File) => {
    setCompressing(true);
    try {
      const compressed = await compressReceiptImage(file, { grayscale });
      const now = new Date().toISOString();
      const targetTx = attachTargetTxId ? txMap.get(attachTargetTxId) : undefined;
      const rec: ReceiptBlobRecord = {
        id: generateId('rcpt'),
        filename: file.name || `bill_${getTodayIST()}.jpg`,
        mimeType: 'image/jpeg',
        sizeBytes: compressed.sizeBytes,
        originalSizeBytes: compressed.originalSizeBytes,
        width: compressed.width,
        height: compressed.height,
        grayscale: compressed.grayscale,
        uploadedAt: now,
        uploadedByEmail: activeMember.email,
        linkedTransactionId: targetTx?.id,
        caption: caption.trim() || targetTx?.description || file.name,
        updatedAt: now,
        dataUrl: compressed.dataUrl,
      };
      await onAddReceipt(rec, targetTx?.id);
      setCaption('');
      setAttachTargetTxId('');
      setSubTab('gallery');
      setPage(1);
    } finally {
      setCompressing(false);
    }
  };

  const triggerAttachForTx = (tx: Transaction) => {
    setAttachTargetTxId(tx.id);
    setCaption(tx.description);
    fileRef.current?.click();
  };

  const downloadReceipt = (rec: ReceiptBlobRecord) => {
    const a = document.createElement('a');
    a.href = rec.dataUrl;
    a.download = rec.filename.endsWith('.jpg') ? rec.filename : `${rec.id}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Bill &amp; Receipt Vault
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            {activeReceipts.length} stored locally · {formatBytes(totalReceiptBytes)} compressed
            photos
          </p>
        </div>

        <div className="flex items-center gap-2 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 self-start">
          <button
            type="button"
            onClick={() => setSubTab('gallery')}
            className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'gallery'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Gallery ({activeReceipts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('missing')}
            className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'missing'
                ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Missing Bills ({missingBills.length})
          </button>
        </div>
      </div>

      {/* Upload & Compression Bar */}
      {canWrite && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <div className="flex flex-col md:flex-row md:items-center gap-3">
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Optional caption (e.g. LPG refill bill, Dec)"
              className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-slate-100"
            />
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap cursor-pointer">
              <input
                type="checkbox"
                checked={grayscale}
                onChange={(e) => setGrayscale(e.target.checked)}
                className="rounded border-slate-300 text-teal-700"
              />
              B&amp;W high-contrast mode (&le; 180 KB)
            </label>
            <button
              type="button"
              disabled={compressing}
              onClick={() => {
                setAttachTargetTxId('');
                fileRef.current?.click();
              }}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 text-sm font-medium text-white whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Camera className="h-4 w-4" />
              <span>{compressing ? 'Compressing...' : 'Capture / Upload Bill'}</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadFile(file);
                e.target.value = '';
              }}
            />
          </div>

          {estimate.supported && estimate.quotaBytes > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <HardDrive className="h-3.5 w-3.5" />
                Browser storage used: {formatBytes(estimate.usageBytes)} of{' '}
                {formatBytes(estimate.quotaBytes)}
              </span>
              <div className="w-full sm:w-48 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-600 rounded-full"
                  style={{
                    width: `${Math.min(100, Math.max(2, (estimate.usageBytes / estimate.quotaBytes) * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'gallery' ? (
        activeReceipts.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No bill photos saved yet. Capture a receipt above or attach one when recording an
              expense.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {pagedReceipts.map((rec) => {
                const linkedTx = rec.linkedTransactionId
                  ? txMap.get(rec.linkedTransactionId)
                  : undefined;
                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => setLightbox(rec)}
                    className="group text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden hover:border-teal-600/70 transition-colors"
                  >
                    <div className="aspect-[4/3] bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <img
                        src={rec.dataUrl}
                        alt={rec.caption || rec.filename}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="p-3">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {rec.caption || rec.filename}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                        {formatBytes(rec.sizeBytes)} · Local saved
                        {linkedTx ? ` · ${formatINR(linkedTx.amount)}` : ''}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                  Page {safePage} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </>
        )
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {missingBills.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Every active expense has a receipt photo or external link attached.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {missingBills.map((tx) => (
                <div
                  key={tx.id}
                  className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {tx.description}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-mono tabular-nums">
                      <AlertCircle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>{formatDateIST(tx.date)}</span>
                      <span>·</span>
                      <span>{formatINR(tx.amount)}</span>
                    </div>
                  </div>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => triggerAttachForTx(tx)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-teal-50 hover:text-teal-800 dark:hover:bg-teal-950/50 whitespace-nowrap shrink-0"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>Attach Bill</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Lightbox Modal */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightbox(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {lightbox.caption || lightbox.filename}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {formatDateIST(lightbox.uploadedAt, true)} · {formatBytes(lightbox.sizeBytes)}
                  {lightbox.grayscale ? ' · B&W bill mode' : ''}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => downloadReceipt(lightbox)}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Download receipt"
                >
                  <Download className="h-4 w-4" />
                </button>
                {canWrite && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteReceipt(lightbox.id);
                      setLightbox(null);
                    }}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                    aria-label="Delete receipt"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  aria-label="Close viewer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="bg-slate-100 dark:bg-slate-950 flex items-center justify-center max-h-[70vh] overflow-auto p-3">
              <img
                src={lightbox.dataUrl}
                alt={lightbox.caption || lightbox.filename}
                className="max-h-[65vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
