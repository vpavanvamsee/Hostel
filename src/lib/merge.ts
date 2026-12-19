import type {
  AuditLog,
  BackupCounts,
  BackupPayload,
  BaseEntity,
  CollectionMergeDiff,
  MergePreview,
  ReceiptBlobRecord,
  ReceiptMeta,
  WorkspaceData,
} from '../types/ledger';
import { computeSha256 } from './crypto';

export function computeCounts(data: WorkspaceData): BackupCounts {
  return {
    members: data.members.filter((i) => !i.isDeleted).length,
    categories: data.categories.filter((i) => !i.isDeleted).length,
    events: data.events.filter((i) => !i.isDeleted).length,
    students: data.students.filter((i) => !i.isDeleted).length,
    transactions: data.transactions.filter((i) => !i.isDeleted).length,
    tasks: data.tasks.filter((i) => !i.isDeleted).length,
    auditLogs: data.auditLogs.length,
    receipts: data.receiptManifest.filter((i) => !i.isDeleted).length,
  };
}

export async function buildBackupPayload(params: {
  data: WorkspaceData;
  exportedBy: string;
  mode: 'full' | 'lite';
  receiptRecords?: ReceiptBlobRecord[];
}): Promise<BackupPayload> {
  const { data, exportedBy, mode, receiptRecords = [] } = params;
  const receiptsMap: Record<string, string> = {};
  if (mode === 'full') {
    for (const rec of receiptRecords) {
      if (!rec.isDeleted && rec.dataUrl?.startsWith('data:image/')) {
        receiptsMap[rec.id] = rec.dataUrl;
      }
    }
  }
  const checksum = await computeSha256({
    data,
    receiptKeys: Object.keys(receiptsMap).sort(),
  });
  return {
    app: 'HostelLedger',
    schemaVersion: 1,
    mode,
    exportedAt: new Date().toISOString(),
    exportedBy,
    counts: computeCounts(data),
    checksum,
    data,
    ...(mode === 'full' ? { receipts: receiptsMap } : {}),
  };
}

export interface BackupValidationResult {
  valid: boolean;
  payload?: BackupPayload;
  error?: string;
  checksumValid: boolean;
  checksumMessage: string;
}

export async function validateBackupJson(rawText: string): Promise<BackupValidationResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      valid: false,
      error: 'The selected file is not valid JSON.',
      checksumValid: false,
      checksumMessage: 'JSON parse failed',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      valid: false,
      error: 'Backup file format is invalid.',
      checksumValid: false,
      checksumMessage: 'Invalid root object',
    };
  }

  const obj = parsed as Partial<BackupPayload>;
  if (obj.app !== 'HostelLedger') {
    return {
      valid: false,
      error: 'This file is not a HostelLedger backup (missing app identifier).',
      checksumValid: false,
      checksumMessage: 'Unrecognized app',
    };
  }
  if (obj.schemaVersion !== 1) {
    return {
      valid: false,
      error: `Unsupported backup schema version (${String(obj.schemaVersion)}). Expected version 1.`,
      checksumValid: false,
      checksumMessage: 'Unsupported schemaVersion',
    };
  }
  if (!obj.data || typeof obj.data !== 'object' || !obj.data.settings) {
    return {
      valid: false,
      error: 'Backup file is missing required ledger data sections.',
      checksumValid: false,
      checksumMessage: 'Missing data block',
    };
  }

  // Validate embedded receipt data URLs if present
  const safeReceipts: Record<string, string> = {};
  if (obj.receipts && typeof obj.receipts === 'object') {
    for (const [id, dataUrl] of Object.entries(obj.receipts)) {
      if (typeof dataUrl === 'string' && /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(dataUrl)) {
        safeReceipts[id] = dataUrl;
      } else {
        return {
          valid: false,
          error: `Backup contains an invalid embedded receipt image for "${id}".`,
          checksumValid: false,
          checksumMessage: 'Invalid receipt data URL',
        };
      }
    }
  }

  const normalizedData: WorkspaceData = {
    settings: obj.data.settings,
    members: Array.isArray(obj.data.members) ? obj.data.members : [],
    categories: Array.isArray(obj.data.categories) ? obj.data.categories : [],
    events: Array.isArray(obj.data.events) ? obj.data.events : [],
    students: Array.isArray(obj.data.students) ? obj.data.students : [],
    transactions: Array.isArray(obj.data.transactions) ? obj.data.transactions : [],
    tasks: Array.isArray(obj.data.tasks) ? obj.data.tasks : [],
    auditLogs: Array.isArray(obj.data.auditLogs) ? obj.data.auditLogs : [],
    receiptManifest: Array.isArray(obj.data.receiptManifest) ? obj.data.receiptManifest : [],
  };

  const expectedChecksum = await computeSha256({
    data: normalizedData,
    receiptKeys: Object.keys(safeReceipts).sort(),
  });
  const checksumValid = Boolean(obj.checksum && obj.checksum === expectedChecksum);
  const checksumMessage = checksumValid
    ? 'SHA-256 verified'
    : obj.checksum
      ? 'Checksum mismatch (file may have been edited externally)'
      : 'No checksum present';

  return {
    valid: true,
    checksumValid,
    checksumMessage,
    payload: {
      app: 'HostelLedger',
      schemaVersion: 1,
      mode: obj.mode === 'full' ? 'full' : 'lite',
      exportedAt: obj.exportedAt ?? new Date().toISOString(),
      exportedBy: obj.exportedBy ?? 'unknown',
      counts: obj.counts ?? computeCounts(normalizedData),
      checksum: obj.checksum ?? '',
      data: normalizedData,
      ...(Object.keys(safeReceipts).length > 0 ? { receipts: safeReceipts } : {}),
    },
  };
}

function mergeByIdAndTimestamp<T extends BaseEntity | ReceiptMeta>(
  local: T[],
  incoming: T[]
): { merged: T[]; diff: CollectionMergeDiff } {
  const map = new Map<string, T>();
  for (const item of local) {
    map.set(item.id, item);
  }
  const diff: CollectionMergeDiff = {
    added: 0,
    updated: 0,
    unchanged: 0,
    skippedOlder: 0,
  };

  for (const inc of incoming) {
    const cur = map.get(inc.id);
    if (!cur) {
      map.set(inc.id, inc);
      diff.added += 1;
      continue;
    }
    const curTime = Date.parse(cur.updatedAt || '1970-01-01T00:00:00.000Z');
    const incTime = Date.parse(inc.updatedAt || '1970-01-01T00:00:00.000Z');
    if (incTime > curTime) {
      map.set(inc.id, inc);
      diff.updated += 1;
    } else if (incTime < curTime) {
      diff.skippedOlder += 1;
    } else {
      // Equal timestamps: if identical JSON, unchanged; otherwise favor tombstone conservatively
      if (JSON.stringify(cur) === JSON.stringify(inc)) {
        diff.unchanged += 1;
      } else if (inc.isDeleted && !cur.isDeleted) {
        map.set(inc.id, inc);
        diff.updated += 1;
      } else {
        diff.unchanged += 1;
      }
    }
  }

  return { merged: Array.from(map.values()), diff };
}

function mergeAuditLogs(
  local: AuditLog[],
  incoming: AuditLog[]
): { merged: AuditLog[]; diff: CollectionMergeDiff } {
  const map = new Map<string, AuditLog>();
  for (const log of local) {
    map.set(log.id, log);
  }
  const diff: CollectionMergeDiff = {
    added: 0,
    updated: 0,
    unchanged: 0,
    skippedOlder: 0,
  };
  for (const inc of incoming) {
    if (map.has(inc.id)) {
      diff.unchanged += 1;
    } else {
      map.set(inc.id, inc);
      diff.added += 1;
    }
  }
  const merged = Array.from(map.values()).sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp)
  );
  return { merged, diff };
}

export function smartMergeWorkspaceData(
  local: WorkspaceData,
  incoming: WorkspaceData,
  embeddedReceiptsCount: number,
  checksumValid: boolean,
  checksumMessage: string
): { merged: WorkspaceData; preview: MergePreview } {
  const membersRes = mergeByIdAndTimestamp(local.members, incoming.members);
  const categoriesRes = mergeByIdAndTimestamp(local.categories, incoming.categories);
  const eventsRes = mergeByIdAndTimestamp(local.events, incoming.events);
  const studentsRes = mergeByIdAndTimestamp(local.students, incoming.students);
  const transactionsRes = mergeByIdAndTimestamp(local.transactions, incoming.transactions);
  const tasksRes = mergeByIdAndTimestamp(local.tasks, incoming.tasks);
  const auditLogsRes = mergeAuditLogs(local.auditLogs, incoming.auditLogs);
  const receiptManifestRes = mergeByIdAndTimestamp(local.receiptManifest, incoming.receiptManifest);

  const localSettingsTime = Date.parse(local.settings.updatedAt || '1970-01-01T00:00:00.000Z');
  const incomingSettingsTime = Date.parse(
    incoming.settings.updatedAt || '1970-01-01T00:00:00.000Z'
  );
  const baseSettings = incomingSettingsTime > localSettingsTime ? incoming.settings : local.settings;
  const lockedMonths = Array.from(
    new Set([...(local.settings.lockedMonths || []), ...(incoming.settings.lockedMonths || [])])
  ).sort();

  const merged: WorkspaceData = {
    settings: { ...baseSettings, lockedMonths },
    members: membersRes.merged,
    categories: categoriesRes.merged,
    events: eventsRes.merged,
    students: studentsRes.merged,
    transactions: transactionsRes.merged,
    tasks: tasksRes.merged,
    auditLogs: auditLogsRes.merged,
    receiptManifest: receiptManifestRes.merged,
  };

  const allDiffs = [
    membersRes.diff,
    categoriesRes.diff,
    eventsRes.diff,
    studentsRes.diff,
    transactionsRes.diff,
    tasksRes.diff,
    auditLogsRes.diff,
    receiptManifestRes.diff,
  ];

  const preview: MergePreview = {
    totalAdded: allDiffs.reduce((s, d) => s + d.added, 0),
    totalUpdated: allDiffs.reduce((s, d) => s + d.updated, 0),
    totalUnchanged: allDiffs.reduce((s, d) => s + d.unchanged, 0),
    totalSkippedOlder: allDiffs.reduce((s, d) => s + d.skippedOlder, 0),
    byCollection: {
      members: membersRes.diff,
      categories: categoriesRes.diff,
      events: eventsRes.diff,
      students: studentsRes.diff,
      transactions: transactionsRes.diff,
      tasks: tasksRes.diff,
      auditLogs: auditLogsRes.diff,
      receiptManifest: receiptManifestRes.diff,
    },
    embeddedReceiptsCount,
    checksumValid,
    checksumMessage,
  };

  return { merged, preview };
}
