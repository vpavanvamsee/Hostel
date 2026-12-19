import type {
  ReceiptBlobRecord,
  SavedWorkspaceRef,
  WorkspaceData,
  WorkspaceMeta,
} from '../types/ledger';

const REGISTRY_KEY = 'hostelLedger_v1__workspaces';
const ACTIVE_KEY = 'hostelLedger_v1__activeWorkspace';
const THEME_KEY = 'hostelLedger_v1__theme';

const DATA_KEYS = [
  'settings',
  'members',
  'categories',
  'events',
  'students',
  'transactions',
  'tasks',
  'auditLogs',
  'receiptManifest',
  'meta',
] as const;

type DataSliceKey = (typeof DATA_KEYS)[number];

function sliceKey(workspaceKey: string, slice: DataSliceKey): string {
  return `hostelLedger_v1_${workspaceKey}_${slice}`;
}

export function sanitizeWorkspaceKey(input: string): string {
  const cleaned = input.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_').replace(/_+/g, '_');
  return cleaned.slice(0, 48) || 'local_default';
}

export function loadThemePreference(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function listSavedWorkspaces(): SavedWorkspaceRef[] {
  try {
    const raw = localStorage.getItem(REGISTRY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveWorkspaceRegistry(list: SavedWorkspaceRef[]): void {
  try {
    localStorage.setItem(REGISTRY_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors here; caller handles main data save error
  }
}

export function getActiveWorkspaceKey(): string | null {
  try {
    return localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function setActiveWorkspaceKey(workspaceKey: string | null): void {
  try {
    if (workspaceKey) {
      localStorage.setItem(ACTIVE_KEY, workspaceKey);
    } else {
      localStorage.removeItem(ACTIVE_KEY);
    }
  } catch {
    // ignore
  }
}

export function upsertWorkspaceRef(ref: SavedWorkspaceRef): void {
  const current = listSavedWorkspaces();
  const idx = current.findIndex((item) => item.key === ref.key);
  if (idx >= 0) {
    current[idx] = { ...current[idx], ...ref };
  } else {
    current.unshift(ref);
  }
  current.sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt));
  saveWorkspaceRegistry(current);
}

export function saveWorkspaceData(
  workspaceKey: string,
  data: WorkspaceData,
  meta: WorkspaceMeta
): { ok: boolean; error?: string } {
  try {
    localStorage.setItem(sliceKey(workspaceKey, 'settings'), JSON.stringify(data.settings));
    localStorage.setItem(sliceKey(workspaceKey, 'members'), JSON.stringify(data.members));
    localStorage.setItem(sliceKey(workspaceKey, 'categories'), JSON.stringify(data.categories));
    localStorage.setItem(sliceKey(workspaceKey, 'events'), JSON.stringify(data.events));
    localStorage.setItem(sliceKey(workspaceKey, 'students'), JSON.stringify(data.students));
    localStorage.setItem(sliceKey(workspaceKey, 'transactions'), JSON.stringify(data.transactions));
    localStorage.setItem(sliceKey(workspaceKey, 'tasks'), JSON.stringify(data.tasks));
    localStorage.setItem(sliceKey(workspaceKey, 'auditLogs'), JSON.stringify(data.auditLogs));
    localStorage.setItem(
      sliceKey(workspaceKey, 'receiptManifest'),
      JSON.stringify(data.receiptManifest)
    );
    localStorage.setItem(sliceKey(workspaceKey, 'meta'), JSON.stringify(meta));
    upsertWorkspaceRef({
      key: workspaceKey,
      hostelName: data.settings.hostelName,
      ownerEmail: meta.activeEmail,
      lastOpenedAt: new Date().toISOString(),
      createdAt: data.settings.updatedAt,
    });
    return { ok: true };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    return {
      ok: false,
      error: isQuota
        ? 'Browser storage quota reached. Export a backup and clear older unused data or receipts.'
        : 'Could not save data to local storage.',
    };
  }
}

export function loadWorkspaceData(workspaceKey: string): {
  data: WorkspaceData | null;
  meta: WorkspaceMeta | null;
} {
  try {
    const settingsRaw = localStorage.getItem(sliceKey(workspaceKey, 'settings'));
    if (!settingsRaw) return { data: null, meta: null };
    const parseArray = <T,>(slice: DataSliceKey): T[] => {
      const raw = localStorage.getItem(sliceKey(workspaceKey, slice));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    };
    const metaRaw = localStorage.getItem(sliceKey(workspaceKey, 'meta'));
    return {
      data: {
        settings: JSON.parse(settingsRaw),
        members: parseArray('members'),
        categories: parseArray('categories'),
        events: parseArray('events'),
        students: parseArray('students'),
        transactions: parseArray('transactions'),
        tasks: parseArray('tasks'),
        auditLogs: parseArray('auditLogs'),
        receiptManifest: parseArray('receiptManifest'),
      },
      meta: metaRaw ? JSON.parse(metaRaw) : null,
    };
  } catch {
    return { data: null, meta: null };
  }
}

export async function clearWorkspaceStorage(workspaceKey: string): Promise<void> {
  try {
    for (const slice of DATA_KEYS) {
      localStorage.removeItem(sliceKey(workspaceKey, slice));
    }
    const remaining = listSavedWorkspaces().filter((w) => w.key !== workspaceKey);
    saveWorkspaceRegistry(remaining);
    if (getActiveWorkspaceKey() === workspaceKey) {
      setActiveWorkspaceKey(null);
    }
  } catch {
    // ignore
  }
  await clearAllReceiptsIDB(workspaceKey);
}

// ---------- IndexedDB Receipt Photo Vault ----------

const IDB_STORE = 'receipts';
const IDB_VERSION = 1;

function dbName(workspaceKey: string): string {
  return `HostelLedgerMedia_${workspaceKey}`;
}

function openReceiptDB(workspaceKey: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable in this browser'));
      return;
    }
    const request = indexedDB.open(dbName(workspaceKey), IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open receipt database'));
  });
}

export async function putReceiptIDB(
  workspaceKey: string,
  record: ReceiptBlobRecord
): Promise<void> {
  const db = await openReceiptDB(workspaceKey);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to store receipt'));
    };
  });
}

export async function getReceiptIDB(
  workspaceKey: string,
  id: string
): Promise<ReceiptBlobRecord | null> {
  try {
    const db = await openReceiptDB(workspaceKey);
    return await new Promise<ReceiptBlobRecord | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as ReceiptBlobRecord) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error('Failed to load receipt'));
      };
    });
  } catch {
    return null;
  }
}

export async function getAllReceiptsIDB(workspaceKey: string): Promise<ReceiptBlobRecord[]> {
  try {
    const db = await openReceiptDB(workspaceKey);
    return await new Promise<ReceiptBlobRecord[]>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        db.close();
        resolve((req.result as ReceiptBlobRecord[]) ?? []);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error('Failed to list receipts'));
      };
    });
  } catch {
    return [];
  }
}

export async function deleteReceiptIDB(workspaceKey: string, id: string): Promise<void> {
  try {
    const db = await openReceiptDB(workspaceKey);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Failed to delete receipt'));
      };
    });
  } catch {
    // ignore
  }
}

export async function clearAllReceiptsIDB(workspaceKey: string): Promise<void> {
  try {
    const db = await openReceiptDB(workspaceKey);
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // ignore
  }
}

export interface StorageEstimateInfo {
  usageBytes: number;
  quotaBytes: number;
  supported: boolean;
}

export async function getBrowserStorageEstimate(): Promise<StorageEstimateInfo> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: est.usage ?? 0,
        quotaBytes: est.quota ?? 0,
        supported: true,
      };
    }
  } catch {
    // ignore
  }
  return { usageBytes: 0, quotaBytes: 0, supported: false };
}
