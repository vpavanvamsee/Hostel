import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AuditLog,
  Category,
  EventItem,
  Member,
  NavTab,
  ReceiptBlobRecord,
  ReceiptMeta,
  SavedWorkspaceRef,
  Student,
  TaskItem,
  Transaction,
  WorkspaceData,
  WorkspaceMeta,
  WorkspaceSettings,
} from './types/ledger';
import {
  clearWorkspaceStorage,
  deleteReceiptIDB,
  getActiveWorkspaceKey,
  getAllReceiptsIDB,
  listSavedWorkspaces,
  loadThemePreference,
  loadWorkspaceData,
  putReceiptIDB,
  sanitizeWorkspaceKey,
  saveThemePreference,
  saveWorkspaceData,
  setActiveWorkspaceKey,
} from './lib/storage';
import { createEmptyWorkspaceData, createSampleDemoWorkspace } from './lib/demoData';
import { buildBackupPayload, validateBackupJson } from './lib/merge';
import { downloadTextFile, formatINR, formatMonthLabel, getCurrentMonthIST, getTodayIST } from './lib/format';
import { generateId } from './lib/crypto';
import { WorkspaceSetup } from './components/WorkspaceSetup';
import { AppShell } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { LedgerView, type LedgerPrefill } from './components/LedgerView';
import { BillVaultView } from './components/BillVaultView';
import { StudentsView } from './components/StudentsView';
import { PartnersView } from './components/PartnersView';
import { TasksView } from './components/TasksView';
import { BackupView } from './components/BackupView';
import { SettingsView } from './components/SettingsView';
import { PrintPnLStatement } from './components/PrintPnLStatement';
import { ToastHost, type ToastMessage } from './components/ToastHost';

function toReceiptMeta(rec: ReceiptBlobRecord): ReceiptMeta {
  const { dataUrl: _omit, ...meta } = rec;
  void _omit;
  return meta;
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadThemePreference());
  const [savedWorkspaces, setSavedWorkspaces] = useState<SavedWorkspaceRef[]>(() =>
    listSavedWorkspaces()
  );
  const [workspaceKey, setWorkspaceKey] = useState<string | null>(null);
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [meta, setMeta] = useState<WorkspaceMeta | null>(null);
  const [receipts, setReceipts] = useState<ReceiptBlobRecord[]>([]);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthIST());
  const [ledgerPrefill, setLedgerPrefill] = useState<LedgerPrefill | null>(null);
  const [focusedReceiptId, setFocusedReceiptId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const notify = useCallback((tone: ToastMessage['tone'], text: string) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  // Restore last active workspace on mount
  useEffect(() => {
    const lastKey = getActiveWorkspaceKey();
    if (lastKey) {
      const loaded = loadWorkspaceData(lastKey);
      if (loaded.data && loaded.meta) {
        setWorkspaceKey(lastKey);
        setData(loaded.data);
        setMeta(loaded.meta);
        void getAllReceiptsIDB(lastKey).then(setReceipts);
      }
    }
    setHydrated(true);
  }, []);

  const activeMember: Member = useMemo(() => {
    if (!data || !meta) {
      return {
        id: 'mem_fallback',
        name: 'Owner',
        email: 'owner@hostel.local',
        role: 'admin',
        canViewPnL: true,
        createdAt: '',
        updatedAt: '',
      };
    }
    const found = data.members.find(
      (m) => !m.isDeleted && m.email.toLowerCase() === meta.activeEmail.toLowerCase()
    );
    return (
      found ??
      data.members.find((m) => !m.isDeleted) ?? {
        id: 'mem_fallback',
        name: 'Owner',
        email: meta.activeEmail,
        role: 'admin',
        canViewPnL: true,
        createdAt: '',
        updatedAt: '',
      }
    );
  }, [data, meta]);

  const persistWorkspace = useCallback(
    (key: string, nextData: WorkspaceData, nextMeta: WorkspaceMeta) => {
      const updatedMeta: WorkspaceMeta = {
        ...nextMeta,
        lastSavedAt: new Date().toISOString(),
      };
      const res = saveWorkspaceData(key, nextData, updatedMeta);
      if (!res.ok) {
        notify('error', res.error ?? 'Failed to save workspace locally.');
        return false;
      }
      setData(nextData);
      setMeta(updatedMeta);
      setSavedWorkspaces(listSavedWorkspaces());
      return true;
    },
    [notify]
  );

  const appendAudit = useCallback(
    (
      action: string,
      entityType: AuditLog['entityType'],
      summary: string,
      entityId?: string
    ): AuditLog => ({
      id: generateId('audit'),
      timestamp: new Date().toISOString(),
      actorEmail: activeMember.email,
      actorName: activeMember.name,
      action,
      entityType,
      entityId,
      summary,
    }),
    [activeMember]
  );

  // ---------- Workspace Lifecycle ----------

  const openWorkspace = useCallback(
    async (key: string) => {
      const loaded = loadWorkspaceData(key);
      if (!loaded.data || !loaded.meta) {
        notify('error', 'Could not load that workspace from browser storage.');
        return;
      }
      setActiveWorkspaceKey(key);
      setWorkspaceKey(key);
      setData(loaded.data);
      setMeta(loaded.meta);
      setActiveTab('dashboard');
      const recs = await getAllReceiptsIDB(key);
      setReceipts(recs);
    },
    [notify]
  );

  const handleCreateNew = useCallback(
    (params: {
      hostelName: string;
      adminName: string;
      adminEmail: string;
      address: string;
      phone: string;
      upiId: string;
    }) => {
      const cleanEmail = params.adminEmail.trim().toLowerCase();
      const key = sanitizeWorkspaceKey(`${cleanEmail}_${Date.now().toString(36)}`);
      const newData = createEmptyWorkspaceData(params);
      const newMeta: WorkspaceMeta = {
        workspaceKey: key,
        activeEmail: cleanEmail,
        lastSavedAt: new Date().toISOString(),
        schemaVersion: 1,
      };
      setActiveWorkspaceKey(key);
      setWorkspaceKey(key);
      setReceipts([]);
      setActiveTab('dashboard');
      persistWorkspace(key, newData, newMeta);
      notify('success', `Workspace "${newData.settings.hostelName}" created locally.`);
    },
    [persistWorkspace, notify]
  );

  const handleLoadDemo = useCallback(() => {
    const demoKey = 'demo_sri_sai_hostel';
    const existing = loadWorkspaceData(demoKey);
    if (existing.data && existing.meta) {
      void openWorkspace(demoKey);
      notify('info', 'Opened Sri Sai Boys & PG Hostel sample ledger.');
      return;
    }
    const { data: demoData, activeEmail } = createSampleDemoWorkspace();
    const demoMeta: WorkspaceMeta = {
      workspaceKey: demoKey,
      activeEmail,
      lastSavedAt: new Date().toISOString(),
      schemaVersion: 1,
    };
    setActiveWorkspaceKey(demoKey);
    setWorkspaceKey(demoKey);
    setReceipts([]);
    setActiveTab('dashboard');
    persistWorkspace(demoKey, demoData, demoMeta);
    notify('success', 'Loaded sample hostel data (12 students, 4 months of ledger history).');
  }, [openWorkspace, persistWorkspace, notify]);

  const handleImportJsonFromSetup = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const res = await validateBackupJson(text);
        if (!res.valid || !res.payload) {
          notify('error', res.error ?? 'Invalid backup file.');
          return;
        }
        const key = sanitizeWorkspaceKey(`${res.payload.data.settings.hostelName}_${Date.now().toString(36)}`);
        const activeEmail =
          res.payload.data.members.find((m) => !m.isDeleted && m.role === 'admin')?.email ??
          res.payload.data.members[0]?.email ??
          'owner@hostel.local';
        const newMeta: WorkspaceMeta = {
          workspaceKey: key,
          activeEmail,
          lastSavedAt: new Date().toISOString(),
          lastBackupAt: res.payload.exportedAt,
          schemaVersion: 1,
        };
        const restoredReceipts: ReceiptBlobRecord[] = [];
        for (const rm of res.payload.data.receiptManifest) {
          const dataUrl = res.payload.receipts?.[rm.id];
          if (dataUrl) {
            const blobRec: ReceiptBlobRecord = { ...rm, dataUrl };
            await putReceiptIDB(key, blobRec);
            restoredReceipts.push(blobRec);
          }
        }
        setActiveWorkspaceKey(key);
        setWorkspaceKey(key);
        setReceipts(restoredReceipts);
        setActiveTab('dashboard');
        persistWorkspace(key, res.payload.data, newMeta);
        notify(
          'success',
          `Restored "${res.payload.data.settings.hostelName}" (${res.payload.counts.transactions} entries, ${restoredReceipts.length} photos).`
        );
      } catch {
        notify('error', 'Failed to import backup file.');
      }
    },
    [persistWorkspace, notify]
  );

  const handleSwitchWorkspace = useCallback(() => {
    setActiveWorkspaceKey(null);
    setWorkspaceKey(null);
    setData(null);
    setMeta(null);
    setReceipts([]);
    setSavedWorkspaces(listSavedWorkspaces());
  }, []);

  // ---------- Domain Mutations ----------

  const handleSaveTransaction = useCallback(
    async (tx: Transaction, newReceipt?: ReceiptBlobRecord, isEdit = false) => {
      if (!workspaceKey || !data || !meta) return;
      let nextManifest = data.receiptManifest;
      if (newReceipt) {
        await putReceiptIDB(workspaceKey, newReceipt);
        setReceipts((prev) => [newReceipt, ...prev.filter((r) => r.id !== newReceipt.id)]);
        nextManifest = [
          toReceiptMeta(newReceipt),
          ...nextManifest.filter((r) => r.id !== newReceipt.id),
        ];
      }

      const nextTxList = isEdit
        ? data.transactions.map((item) => (item.id === tx.id ? tx : item))
        : [tx, ...data.transactions];

      // Mark linked task as converted when applicable
      const nextTasks = tx.taskId
        ? data.tasks.map((t) =>
            t.id === tx.taskId
              ? {
                  ...t,
                  convertedTransactionId: tx.id,
                  status: 'done' as const,
                  updatedAt: new Date().toISOString(),
                }
              : t
          )
        : data.tasks;

      const audit = appendAudit(
        isEdit ? 'UPDATE_TX' : 'CREATE_TX',
        'transaction',
        `${isEdit ? 'Updated' : 'Recorded'} ${tx.type} ${formatINR(tx.amount)} — ${tx.description}`,
        tx.id
      );

      persistWorkspace(
        workspaceKey,
        {
          ...data,
          transactions: nextTxList,
          tasks: nextTasks,
          receiptManifest: nextManifest,
          auditLogs: [audit, ...data.auditLogs],
        },
        meta
      );
      notify('success', isEdit ? 'Entry updated.' : `Recorded ${formatINR(tx.amount)}.`);
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleToggleDeleteTransaction = useCallback(
    (txId: string, isDeleted: boolean) => {
      if (!workspaceKey || !data || !meta) return;
      const target = data.transactions.find((t) => t.id === txId);
      if (!target) return;
      const now = new Date().toISOString();
      const nextTxList = data.transactions.map((t) =>
        t.id === txId ? { ...t, isDeleted, updatedAt: now } : t
      );
      const audit = appendAudit(
        isDeleted ? 'SOFT_DELETE_TX' : 'RESTORE_TX',
        'transaction',
        `${isDeleted ? 'Soft-deleted' : 'Restored'} ${formatINR(target.amount)} — ${target.description}`,
        txId
      );
      persistWorkspace(
        workspaceKey,
        { ...data, transactions: nextTxList, auditLogs: [audit, ...data.auditLogs] },
        meta
      );
      notify('info', isDeleted ? 'Entry moved to deleted history.' : 'Entry restored.');
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleAddReceipt = useCallback(
    async (receipt: ReceiptBlobRecord, linkTransactionId?: string) => {
      if (!workspaceKey || !data || !meta) return;
      await putReceiptIDB(workspaceKey, receipt);
      setReceipts((prev) => [receipt, ...prev.filter((r) => r.id !== receipt.id)]);
      const nextManifest = [
        toReceiptMeta(receipt),
        ...data.receiptManifest.filter((r) => r.id !== receipt.id),
      ];
      const nextTx = linkTransactionId
        ? data.transactions.map((t) =>
            t.id === linkTransactionId
              ? { ...t, receiptId: receipt.id, updatedAt: new Date().toISOString() }
              : t
          )
        : data.transactions;
      const audit = appendAudit(
        'UPLOAD_RECEIPT',
        'receipt',
        `Saved compressed bill "${receipt.caption || receipt.filename}"`,
        receipt.id
      );
      persistWorkspace(
        workspaceKey,
        { ...data, transactions: nextTx, receiptManifest: nextManifest, auditLogs: [audit, ...data.auditLogs] },
        meta
      );
      notify('success', linkTransactionId ? 'Bill photo attached to entry.' : 'Bill photo saved to vault.');
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleDeleteReceipt = useCallback(
    async (receiptId: string) => {
      if (!workspaceKey || !data || !meta) return;
      await deleteReceiptIDB(workspaceKey, receiptId);
      setReceipts((prev) => prev.filter((r) => r.id !== receiptId));
      const now = new Date().toISOString();
      const nextManifest = data.receiptManifest.map((r) =>
        r.id === receiptId ? { ...r, isDeleted: true, updatedAt: now } : r
      );
      const nextTx = data.transactions.map((t) =>
        t.receiptId === receiptId ? { ...t, receiptId: undefined, updatedAt: now } : t
      );
      const audit = appendAudit('DELETE_RECEIPT', 'receipt', `Removed receipt ${receiptId}`, receiptId);
      persistWorkspace(
        workspaceKey,
        { ...data, transactions: nextTx, receiptManifest: nextManifest, auditLogs: [audit, ...data.auditLogs] },
        meta
      );
      notify('info', 'Receipt removed from vault.');
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleSaveStudent = useCallback(
    (student: Student, isEdit: boolean) => {
      if (!workspaceKey || !data || !meta) return;
      const nextStudents = isEdit
        ? data.students.map((s) => (s.id === student.id ? student : s))
        : [...data.students, student];
      const audit = appendAudit(
        isEdit ? 'UPDATE_STUDENT' : 'ADD_STUDENT',
        'student',
        `${isEdit ? 'Updated' : 'Added'} student ${student.name} (Room ${student.roomNumber}-${student.bedNumber})`,
        student.id
      );
      persistWorkspace(
        workspaceKey,
        { ...data, students: nextStudents, auditLogs: [audit, ...data.auditLogs] },
        meta
      );
      notify('success', isEdit ? 'Student updated.' : `Added ${student.name}.`);
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleDeleteStudent = useCallback(
    (studentId: string) => {
      if (!workspaceKey || !data || !meta) return;
      const target = data.students.find((s) => s.id === studentId);
      const now = new Date().toISOString();
      const nextStudents = data.students.map((s) =>
        s.id === studentId ? { ...s, isDeleted: true, active: false, updatedAt: now } : s
      );
      const audit = appendAudit(
        'REMOVE_STUDENT',
        'student',
        `Removed student ${target?.name ?? studentId}`,
        studentId
      );
      persistWorkspace(
        workspaceKey,
        { ...data, students: nextStudents, auditLogs: [audit, ...data.auditLogs] },
        meta
      );
      notify('info', 'Student removed from active directory.');
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleSaveTask = useCallback(
    async (task: TaskItem, proofReceipt?: ReceiptBlobRecord, isEdit = false) => {
      if (!workspaceKey || !data || !meta) return;
      let nextManifest = data.receiptManifest;
      if (proofReceipt) {
        await putReceiptIDB(workspaceKey, proofReceipt);
        setReceipts((prev) => [proofReceipt, ...prev.filter((r) => r.id !== proofReceipt.id)]);
        nextManifest = [
          toReceiptMeta(proofReceipt),
          ...nextManifest.filter((r) => r.id !== proofReceipt.id),
        ];
      }
      const nextTasks = isEdit
        ? data.tasks.map((t) => (t.id === task.id ? task : t))
        : [task, ...data.tasks];
      const audit = appendAudit(
        isEdit ? 'UPDATE_TASK' : 'CREATE_TASK',
        'task',
        `${isEdit ? 'Updated' : 'Created'} task "${task.title}"`,
        task.id
      );
      persistWorkspace(
        workspaceKey,
        { ...data, tasks: nextTasks, receiptManifest: nextManifest, auditLogs: [audit, ...data.auditLogs] },
        meta
      );
      notify('success', isEdit ? 'Task updated.' : 'Task created.');
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleDeleteTask = useCallback(
    (taskId: string) => {
      if (!workspaceKey || !data || !meta) return;
      const target = data.tasks.find((t) => t.id === taskId);
      const nextTasks = data.tasks.map((t) =>
        t.id === taskId ? { ...t, isDeleted: true, updatedAt: new Date().toISOString() } : t
      );
      const audit = appendAudit('DELETE_TASK', 'task', `Deleted task "${target?.title ?? taskId}"`, taskId);
      persistWorkspace(
        workspaceKey,
        { ...data, tasks: nextTasks, auditLogs: [audit, ...data.auditLogs] },
        meta
      );
      notify('info', 'Task deleted.');
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleUpdateSettings = useCallback(
    (nextSettings: WorkspaceSettings) => {
      if (!workspaceKey || !data || !meta) return;
      const audit = appendAudit('UPDATE_SETTINGS', 'settings', `Updated hostel settings for "${nextSettings.hostelName}"`);
      persistWorkspace(
        workspaceKey,
        { ...data, settings: nextSettings, auditLogs: [audit, ...data.auditLogs] },
        meta
      );
      notify('success', 'Settings saved.');
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleSwitchActiveEmail = useCallback(
    (email: string) => {
      if (!workspaceKey || !data || !meta) return;
      const nextMeta: WorkspaceMeta = { ...meta, activeEmail: email.toLowerCase() };
      persistWorkspace(workspaceKey, data, nextMeta);
      const target = data.members.find((m) => m.email.toLowerCase() === email.toLowerCase());
      notify('info', `Switched active profile to ${target?.name ?? email} (${target?.role ?? 'member'}).`);
    },
    [workspaceKey, data, meta, persistWorkspace, notify]
  );

  const handleSaveMember = useCallback(
    (member: Member, isEdit: boolean) => {
      if (!workspaceKey || !data || !meta) return;
      const nextMembers = isEdit
        ? data.members.map((m) => (m.id === member.id ? member : m))
        : [...data.members, member];
      const audit = appendAudit(
        isEdit ? 'UPDATE_MEMBER' : 'ADD_MEMBER',
        'member',
        `${isEdit ? 'Updated' : 'Added'} member ${member.name} (${member.role})`,
        member.id
      );
      persistWorkspace(
        workspaceKey,
        { ...data, members: nextMembers, auditLogs: [audit, ...data.auditLogs] },
        meta
      );
      notify('success', isEdit ? 'Member role updated.' : `Added ${member.name}.`);
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleDeleteMember = useCallback(
    (memberId: string) => {
      if (!workspaceKey || !data || !meta) return;
      const target = data.members.find((m) => m.id === memberId);
      const nextMembers = data.members.map((m) =>
        m.id === memberId ? { ...m, isDeleted: true, updatedAt: new Date().toISOString() } : m
      );
      const audit = appendAudit('REMOVE_MEMBER', 'member', `Removed member ${target?.name ?? memberId}`, memberId);
      persistWorkspace(
        workspaceKey,
        { ...data, members: nextMembers, auditLogs: [audit, ...data.auditLogs] },
        meta
      );
      notify('info', 'Member removed.');
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleAddCategory = useCallback(
    (cat: Category) => {
      if (!workspaceKey || !data || !meta) return;
      const audit = appendAudit('ADD_CATEGORY', 'category', `Added ${cat.kind} category "${cat.name}"`, cat.id);
      persistWorkspace(
        workspaceKey,
        { ...data, categories: [...data.categories, cat], auditLogs: [audit, ...data.auditLogs] },
        meta
      );
      notify('success', `Category "${cat.name}" added.`);
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleAddEvent = useCallback(
    (ev: EventItem) => {
      if (!workspaceKey || !data || !meta) return;
      const audit = appendAudit('ADD_EVENT', 'event', `Added event "${ev.name}"`, ev.id);
      persistWorkspace(
        workspaceKey,
        { ...data, events: [...data.events, ev], auditLogs: [audit, ...data.auditLogs] },
        meta
      );
      notify('success', `Event "${ev.name}" added.`);
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleToggleLockMonth = useCallback(
    (monthKey: string) => {
      if (!workspaceKey || !data || !meta) return;
      const locked = data.settings.lockedMonths.includes(monthKey);
      const nextLocked = locked
        ? data.settings.lockedMonths.filter((m) => m !== monthKey)
        : [...data.settings.lockedMonths, monthKey].sort();
      const audit = appendAudit(
        locked ? 'UNLOCK_MONTH' : 'LOCK_MONTH',
        'month_lock',
        `${locked ? 'Unlocked' : 'Locked'} books for ${formatMonthLabel(monthKey)}`,
        monthKey
      );
      persistWorkspace(
        workspaceKey,
        {
          ...data,
          settings: { ...data.settings, lockedMonths: nextLocked, updatedAt: new Date().toISOString() },
          auditLogs: [audit, ...data.auditLogs],
        },
        meta
      );
      notify('info', `${formatMonthLabel(monthKey)} ${locked ? 'unlocked' : 'locked'}.`);
    },
    [workspaceKey, data, meta, appendAudit, persistWorkspace, notify]
  );

  const handleApplyImport = useCallback(
    async (
      mode: 'merge' | 'replace',
      targetData: WorkspaceData,
      embeddedReceipts: Record<string, string>,
      summaryText: string
    ) => {
      if (!workspaceKey || !meta) return;
      const existingById = new Map(receipts.map((r) => [r.id, r]));
      const nextReceiptsList = mode === 'replace' ? [] : [...receipts];

      for (const rm of targetData.receiptManifest) {
        const dataUrl = embeddedReceipts[rm.id];
        if (!dataUrl) continue;
        // Never overwrite valid existing local blob in merge mode unless missing
        if (mode === 'merge' && existingById.has(rm.id)) continue;
        const rec: ReceiptBlobRecord = { ...rm, dataUrl };
        await putReceiptIDB(workspaceKey, rec);
        const idx = nextReceiptsList.findIndex((r) => r.id === rec.id);
        if (idx >= 0) nextReceiptsList[idx] = rec;
        else nextReceiptsList.push(rec);
      }

      setReceipts(nextReceiptsList);
      const audit = appendAudit(
        mode === 'merge' ? 'IMPORT_MERGE' : 'IMPORT_REPLACE',
        'backup',
        summaryText
      );
      persistWorkspace(
        workspaceKey,
        { ...targetData, auditLogs: [audit, ...targetData.auditLogs] },
        { ...meta, lastBackupAt: new Date().toISOString() }
      );
      notify('success', summaryText);
    },
    [workspaceKey, meta, receipts, appendAudit, persistWorkspace, notify]
  );

  const handleBackupCompleted = useCallback(() => {
    if (!workspaceKey || !data || !meta) return;
    persistWorkspace(workspaceKey, data, { ...meta, lastBackupAt: new Date().toISOString() });
  }, [workspaceKey, data, meta, persistWorkspace]);

  const handleTriggerSafetyBackup = useCallback(async () => {
    if (!data) return;
    const payload = await buildBackupPayload({
      data,
      exportedBy: activeMember.email,
      mode: 'full',
      receiptRecords: receipts,
    });
    downloadTextFile(
      JSON.stringify(payload),
      `hostel_ledger_full_safety_${getTodayIST()}.json`,
      'application/json'
    );
    notify('success', 'Downloaded safety full backup.');
  }, [data, activeMember, receipts, notify]);

  const handleWipeWorkspace = useCallback(async () => {
    if (!workspaceKey) return;
    await clearWorkspaceStorage(workspaceKey);
    setWorkspaceKey(null);
    setData(null);
    setMeta(null);
    setReceipts([]);
    setSavedWorkspaces(listSavedWorkspaces());
    notify('info', 'Workspace permanently wiped from this browser.');
  }, [workspaceKey, notify]);

  const handleOpenReceipt = useCallback((receiptId: string) => {
    setFocusedReceiptId(receiptId);
    setActiveTab('vault');
  }, []);

  const handleConvertTaskToExpense = useCallback((prefill: LedgerPrefill) => {
    setLedgerPrefill(prefill);
    setActiveTab('ledger');
  }, []);

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] flex items-center justify-center text-sm text-slate-500">
        Loading HostelLedger…
      </div>
    );
  }

  if (!workspaceKey || !data || !meta) {
    return (
      <>
        <WorkspaceSetup
          savedWorkspaces={savedWorkspaces}
          theme={theme}
          onToggleTheme={toggleTheme}
          onCreateNew={handleCreateNew}
          onLoadDemo={handleLoadDemo}
          onOpenExisting={(key) => void openWorkspace(key)}
          onImportJsonFile={(file) => void handleImportJsonFromSetup(file)}
        />
        <ToastHost toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <>
      <div className="no-print">
        <AppShell
          hostelName={data.settings.hostelName}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          activeMember={activeMember}
          theme={theme}
          onToggleTheme={toggleTheme}
          onSwitchWorkspace={handleSwitchWorkspace}
        >
          {activeTab === 'dashboard' && (
            <DashboardView
              data={data}
              selectedMonth={selectedMonth}
              onChangeMonth={setSelectedMonth}
              activeMember={activeMember}
              onNavigate={setActiveTab}
              onPrintPnL={() => window.print()}
            />
          )}

          {activeTab === 'ledger' && (
            <LedgerView
              data={data}
              selectedMonth={selectedMonth}
              onChangeMonth={setSelectedMonth}
              activeMember={activeMember}
              prefill={ledgerPrefill}
              onClearPrefill={() => setLedgerPrefill(null)}
              onSaveTransaction={handleSaveTransaction}
              onToggleDeleteTransaction={handleToggleDeleteTransaction}
              onOpenReceipt={handleOpenReceipt}
            />
          )}

          {activeTab === 'vault' && (
            <BillVaultView
              data={data}
              receipts={receipts}
              activeMember={activeMember}
              focusedReceiptId={focusedReceiptId}
              onClearFocusedReceipt={() => setFocusedReceiptId(null)}
              onAddReceipt={handleAddReceipt}
              onDeleteReceipt={handleDeleteReceipt}
            />
          )}

          {activeTab === 'students' && (
            <StudentsView
              data={data}
              selectedMonth={selectedMonth}
              onChangeMonth={setSelectedMonth}
              activeMember={activeMember}
              onSaveStudent={handleSaveStudent}
              onDeleteStudent={handleDeleteStudent}
              onRecordPayment={(tx) => handleSaveTransaction(tx)}
            />
          )}

          {activeTab === 'partners' && (
            <PartnersView
              data={data}
              activeMember={activeMember}
              onRecordSettlement={(tx) => handleSaveTransaction(tx)}
            />
          )}

          {activeTab === 'tasks' && (
            <TasksView
              data={data}
              activeMember={activeMember}
              onSaveTask={handleSaveTask}
              onDeleteTask={handleDeleteTask}
              onConvertToExpense={handleConvertTaskToExpense}
              onOpenReceipt={handleOpenReceipt}
            />
          )}

          {activeTab === 'backup' && (
            <BackupView
              data={data}
              receipts={receipts}
              activeMember={activeMember}
              selectedMonth={selectedMonth}
              lastBackupAt={meta.lastBackupAt}
              onApplyImport={handleApplyImport}
              onBackupCompleted={handleBackupCompleted}
              onPrintPnL={() => window.print()}
              onNotify={notify}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              data={data}
              activeMember={activeMember}
              onUpdateSettings={handleUpdateSettings}
              onSwitchActiveEmail={handleSwitchActiveEmail}
              onSaveMember={handleSaveMember}
              onDeleteMember={handleDeleteMember}
              onAddCategory={handleAddCategory}
              onAddEvent={handleAddEvent}
              onToggleLockMonth={handleToggleLockMonth}
              onTriggerSafetyBackup={handleTriggerSafetyBackup}
              onWipeWorkspace={handleWipeWorkspace}
            />
          )}
        </AppShell>
      </div>

      {/* Print-only Monthly P&L Statement */}
      <PrintPnLStatement data={data} month={selectedMonth} />

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
