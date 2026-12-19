import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type {
  AuditLog,
  Category,
  EventItem,
  Member,
  NavTab,
  ReceiptBlobRecord,
  Student,
  TaskItem,
  Transaction,
  WorkspaceData,
  WorkspaceSettings,
} from './types/ledger';
import { loadThemePreference, saveThemePreference } from './lib/storage';
import { auth, signInWithGoogle, signOutFirebase } from './lib/firebase';
import {
  applyImportToCloudHostel,
  createCloudHostel,
  deleteHostelCloud,
  deleteReceiptCloud,
  isCloudSafeDataUrl,
  removeMemberCloud,
  saveCategoryCloud,
  saveEventCloud,
  saveReceiptCloud,
  saveSettingsCloud,
  saveStudentCloud,
  saveTaskCloud,
  saveTransactionCloud,
  subscribeHostelWorkspace,
  subscribeMyHostels,
  upsertMemberCloud,
  writeAuditLogCloud,
  type CloudHostelRef,
} from './lib/firestoreSync';
import { createSampleDemoWorkspace } from './lib/demoData';
import { buildBackupPayload, validateBackupJson } from './lib/merge';
import {
  downloadTextFile,
  formatINR,
  formatMonthLabel,
  getCurrentMonthIST,
  getTodayIST,
} from './lib/format';
import { generateId } from './lib/crypto';
import { AuthGate } from './components/AuthGate';
import { CloudWorkspacePicker } from './components/CloudWorkspacePicker';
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

const ACTIVE_HOSTEL_STORAGE_KEY = 'hl_active_cloud_hostel_id';

function readStoredActiveHostelId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_HOSTEL_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredActiveHostelId(hostelId: string | null): void {
  try {
    if (hostelId) {
      localStorage.setItem(ACTIVE_HOSTEL_STORAGE_KEY, hostelId);
    } else {
      localStorage.removeItem(ACTIVE_HOSTEL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

function readStoredBackupAt(hostelId: string | null): string | undefined {
  if (!hostelId) return undefined;
  try {
    return localStorage.getItem(`hl_last_backup_${hostelId}`) ?? undefined;
  } catch {
    return undefined;
  }
}

function writeStoredBackupAt(hostelId: string, iso: string): void {
  try {
    localStorage.setItem(`hl_last_backup_${hostelId}`, iso);
  } catch {
    // ignore
  }
}

function formatCloudError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  let detail = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (typeof parsed?.error === 'string') {
      detail = parsed.error;
    }
  } catch {
    // Not JSON
  }
  const lower = detail.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return 'Permission denied. Your role or a locked month prevents this action.';
  }
  if (lower.includes('unauthorized-domain')) {
    return 'This domain is not authorized for Google Sign-In in Firebase Console yet.';
  }
  if (lower.includes('popup-closed-by-user')) {
    return 'Sign-in popup was closed before finishing.';
  }
  if (lower.includes('popup-blocked')) {
    return 'Browser blocked the sign-in popup. Please allow popups and try again.';
  }
  if (lower.includes('network-request-failed') || lower.includes('offline')) {
    return 'Network unavailable. Check your connection and try again.';
  }
  return fallback;
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadThemePreference());
  const [user, setUser] = useState<User | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [myHostels, setMyHostels] = useState<CloudHostelRef[]>([]);
  const [hostelsLoading, setHostelsLoading] = useState(false);
  const [activeHostelId, setActiveHostelId] = useState<string | null>(() =>
    readStoredActiveHostelId()
  );

  const [data, setData] = useState<WorkspaceData | null>(null);
  const [receipts, setReceipts] = useState<ReceiptBlobRecord[]>([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<string | undefined>(undefined);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthIST());
  const [ledgerPrefill, setLedgerPrefill] = useState<LedgerPrefill | null>(null);
  const [focusedReceiptId, setFocusedReceiptId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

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

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setIsCheckingAuth(false);
      if (!firebaseUser) {
        setMyHostels([]);
        setData(null);
        setReceipts([]);
        setWorkspaceLoading(false);
        setActiveHostelId(null);
        writeStoredActiveHostelId(null);
      } else {
        setActiveHostelId(readStoredActiveHostelId());
      }
    });
    return unsub;
  }, []);

  // Subscribe to private per-email membership index when signed in
  useEffect(() => {
    if (!user?.email) {
      setMyHostels([]);
      setHostelsLoading(false);
      return;
    }
    setHostelsLoading(true);
    const unsub = subscribeMyHostels(
      user.email,
      (list) => {
        setMyHostels(list);
        setHostelsLoading(false);
      },
      (err) => {
        setHostelsLoading(false);
        notify('error', formatCloudError(err, 'Could not load your shared hostels.'));
      }
    );
    return unsub;
  }, [user?.email, notify]);

  // Keep activeHostelId synced to localStorage and lastBackupAt
  useEffect(() => {
    writeStoredActiveHostelId(activeHostelId);
    setLastBackupAt(readStoredBackupAt(activeHostelId));
  }, [activeHostelId]);

  // Subscribe to active hostel live Firestore collections
  useEffect(() => {
    if (!user || !activeHostelId) {
      setData(null);
      setReceipts([]);
      setWorkspaceLoading(false);
      return;
    }

    setWorkspaceLoading(true);
    setData(null);
    setReceipts([]);

    const unsub = subscribeHostelWorkspace(
      activeHostelId,
      (nextData) => {
        setData(nextData);
        setWorkspaceLoading(false);
      },
      (nextReceipts) => {
        setReceipts(nextReceipts);
      },
      (errMessage) => {
        setWorkspaceLoading(false);
        setData(null);
        setReceipts([]);
        setActiveHostelId(null);
        writeStoredActiveHostelId(null);
        notify('error', errMessage);
      }
    );

    return unsub;
  }, [user, activeHostelId, notify]);

  const userEmail = (user?.email ?? '').trim().toLowerCase();

  const activeMember: Member = useMemo(() => {
    const invitedRef = myHostels.find((h) => h.hostelId === activeHostelId);
    const found = data?.members.find(
      (m) => !m.isDeleted && m.email.toLowerCase() === userEmail
    );
    if (found) return found;
    return {
      id: userEmail || 'mem_current',
      name: user?.displayName?.trim() || userEmail.split('@')[0] || 'Member',
      email: userEmail,
      role: invitedRef?.role ?? 'view',
      canViewPnL: invitedRef?.canViewPnL ?? invitedRef?.role === 'admin',
      createdAt: '',
      updatedAt: '',
    };
  }, [data, myHostels, activeHostelId, userEmail, user?.displayName]);

  const makeAudit = useCallback(
    (
      action: string,
      entityType: AuditLog['entityType'],
      summary: string,
      entityId?: string
    ): AuditLog => ({
      id: generateId('audit'),
      timestamp: new Date().toISOString(),
      actorEmail: userEmail,
      actorName: activeMember.name || user?.displayName || 'User',
      action,
      entityType,
      entityId,
      summary,
    }),
    [userEmail, activeMember.name, user?.displayName]
  );

  // ---------- Auth ----------

  const handleSignIn = useCallback(async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(formatCloudError(err, 'Google Sign-In failed. Please try again.'));
    } finally {
      setSigningIn(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await signOutFirebase();
      setActiveTab('dashboard');
    } catch (err) {
      notify('error', formatCloudError(err, 'Could not sign out.'));
    }
  }, [notify]);

  // ---------- Workspace Lifecycle ----------

  const handleOpenHostel = useCallback((hostelId: string) => {
    setActiveHostelId(hostelId);
    setActiveTab('dashboard');
    setLedgerPrefill(null);
    setFocusedReceiptId(null);
  }, []);

  const handleSwitchWorkspace = useCallback(() => {
    setActiveHostelId(null);
    setData(null);
    setReceipts([]);
    setLedgerPrefill(null);
    setFocusedReceiptId(null);
  }, []);

  const handleCreateHostel = useCallback(
    async (params: {
      hostelName: string;
      address: string;
      phone: string;
      upiId: string;
    }) => {
      if (!user) return;
      try {
        const newId = await createCloudHostel({ user, ...params });
        setActiveHostelId(newId);
        setActiveTab('dashboard');
        notify('success', `Shared hostel "${params.hostelName.trim()}" created.`);
      } catch (err) {
        notify('error', formatCloudError(err, 'Failed to create shared hostel.'));
      }
    },
    [user, notify]
  );

  const handleLoadDemoHostel = useCallback(async () => {
    if (!user) return;
    try {
      const { data: demoData } = createSampleDemoWorkspace();
      const newId = await createCloudHostel({
        user,
        hostelName: demoData.settings.hostelName,
        address: demoData.settings.address,
        phone: demoData.settings.phone,
        upiId: demoData.settings.upiId,
        seedData: demoData,
      });
      setActiveHostelId(newId);
      setActiveTab('dashboard');
      notify('success', 'Demo hostel seeded into your cloud account.');
    } catch (err) {
      notify('error', formatCloudError(err, 'Failed to create demo hostel.'));
    }
  }, [user, notify]);

  const handleImportJsonToCloud = useCallback(
    async (file: File) => {
      if (!user) return;
      try {
        const text = await file.text();
        const res = await validateBackupJson(text);
        if (!res.valid || !res.payload) {
          notify('error', res.error ?? 'Invalid backup file.');
          return;
        }
        const newId = await createCloudHostel({
          user,
          hostelName: res.payload.data.settings.hostelName,
          address: res.payload.data.settings.address,
          phone: res.payload.data.settings.phone,
          upiId: res.payload.data.settings.upiId,
          seedData: res.payload.data,
        });
        let uploadedPhotos = 0;
        let skippedPhotos = 0;
        for (const rm of res.payload.data.receiptManifest) {
          const dataUrl = res.payload.receipts?.[rm.id];
          if (!dataUrl) continue;
          if (!isCloudSafeDataUrl(dataUrl)) {
            skippedPhotos += 1;
            continue;
          }
          await saveReceiptCloud(newId, user, { ...rm, dataUrl });
          uploadedPhotos += 1;
        }
        setActiveHostelId(newId);
        setActiveTab('dashboard');
        const skipNote = skippedPhotos > 0 ? ` (${skippedPhotos} oversized photo(s) skipped)` : '';
        notify(
          'success',
          `Imported "${res.payload.data.settings.hostelName}" (${res.payload.counts.transactions} entries, ${uploadedPhotos} photos)${skipNote}.`
        );
      } catch (err) {
        notify('error', formatCloudError(err, 'Failed to import backup to cloud.'));
      }
    },
    [user, notify]
  );

  // ---------- Domain Mutations ----------

  const handleSaveTransaction = useCallback(
    async (tx: Transaction, newReceipt?: ReceiptBlobRecord, isEdit = false) => {
      if (!user || !activeHostelId || !data) return;
      try {
        let txToSave = tx;
        if (newReceipt) {
          if (!isCloudSafeDataUrl(newReceipt.dataUrl)) {
            notify('error', 'Compressed bill photo exceeded the 350 KB cloud limit. Try B&W bill mode.');
            return;
          }
          await saveReceiptCloud(activeHostelId, user, newReceipt);
          txToSave = { ...tx, receiptId: newReceipt.id };
        }
        await saveTransactionCloud(activeHostelId, user, txToSave, isEdit);

        if (txToSave.taskId) {
          const linkedTask = data.tasks.find((t) => t.id === txToSave.taskId);
          if (linkedTask) {
            await saveTaskCloud(
              activeHostelId,
              user,
              {
                ...linkedTask,
                convertedTransactionId: txToSave.id,
                status: 'done',
                updatedAt: new Date().toISOString(),
              },
              true
            );
          }
        }

        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit(
            isEdit ? 'UPDATE_TX' : 'CREATE_TX',
            'transaction',
            `${isEdit ? 'Updated' : 'Recorded'} ${txToSave.type} ${formatINR(txToSave.amount)} — ${txToSave.description}`,
            txToSave.id
          )
        );
        notify('success', isEdit ? 'Entry updated.' : `Recorded ${formatINR(txToSave.amount)}.`);
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not save transaction.'));
      }
    },
    [user, activeHostelId, data, makeAudit, notify]
  );

  const handleToggleDeleteTransaction = useCallback(
    async (txId: string, isDeleted: boolean) => {
      if (!user || !activeHostelId || !data) return;
      const target = data.transactions.find((t) => t.id === txId);
      if (!target) return;
      try {
        await saveTransactionCloud(
          activeHostelId,
          user,
          { ...target, isDeleted, updatedAt: new Date().toISOString() },
          true
        );
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit(
            isDeleted ? 'SOFT_DELETE_TX' : 'RESTORE_TX',
            'transaction',
            `${isDeleted ? 'Soft-deleted' : 'Restored'} ${formatINR(target.amount)} — ${target.description}`,
            txId
          )
        );
        notify('info', isDeleted ? 'Entry moved to deleted history.' : 'Entry restored.');
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not update transaction.'));
      }
    },
    [user, activeHostelId, data, makeAudit, notify]
  );

  const handleAddReceipt = useCallback(
    async (receipt: ReceiptBlobRecord, linkTransactionId?: string) => {
      if (!user || !activeHostelId || !data) return;
      if (!isCloudSafeDataUrl(receipt.dataUrl)) {
        notify('error', 'Compressed bill photo exceeded the 350 KB cloud limit. Try B&W bill mode.');
        return;
      }
      try {
        await saveReceiptCloud(activeHostelId, user, receipt);
        if (linkTransactionId) {
          const tx = data.transactions.find((t) => t.id === linkTransactionId);
          if (tx) {
            await saveTransactionCloud(
              activeHostelId,
              user,
              { ...tx, receiptId: receipt.id, updatedAt: new Date().toISOString() },
              true
            );
          }
        }
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit(
            'UPLOAD_RECEIPT',
            'receipt',
            `Saved compressed bill "${receipt.caption || receipt.filename}"`,
            receipt.id
          )
        );
        notify(
          'success',
          linkTransactionId ? 'Bill photo attached to entry.' : 'Bill photo saved to cloud vault.'
        );
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not save bill photo.'));
      }
    },
    [user, activeHostelId, data, makeAudit, notify]
  );

  const handleDeleteReceipt = useCallback(
    async (receiptId: string) => {
      if (!user || !activeHostelId || !data) return;
      try {
        await deleteReceiptCloud(activeHostelId, receiptId);
        const linked = data.transactions.filter((t) => t.receiptId === receiptId);
        for (const tx of linked) {
          await saveTransactionCloud(
            activeHostelId,
            user,
            { ...tx, receiptId: undefined, updatedAt: new Date().toISOString() },
            true
          );
        }
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit('DELETE_RECEIPT', 'receipt', `Removed receipt ${receiptId}`, receiptId)
        );
        notify('info', 'Receipt removed from cloud vault.');
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not delete receipt.'));
      }
    },
    [user, activeHostelId, data, makeAudit, notify]
  );

  const handleSaveStudent = useCallback(
    async (student: Student, isEdit: boolean) => {
      if (!user || !activeHostelId) return;
      try {
        await saveStudentCloud(activeHostelId, student, isEdit);
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit(
            isEdit ? 'UPDATE_STUDENT' : 'ADD_STUDENT',
            'student',
            `${isEdit ? 'Updated' : 'Added'} student ${student.name} (Room ${student.roomNumber}-${student.bedNumber})`,
            student.id
          )
        );
        notify('success', isEdit ? 'Student updated.' : `Added ${student.name}.`);
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not save student.'));
      }
    },
    [user, activeHostelId, makeAudit, notify]
  );

  const handleDeleteStudent = useCallback(
    async (studentId: string) => {
      if (!user || !activeHostelId || !data) return;
      const target = data.students.find((s) => s.id === studentId);
      if (!target) return;
      try {
        await saveStudentCloud(
          activeHostelId,
          { ...target, isDeleted: true, active: false, updatedAt: new Date().toISOString() },
          true
        );
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit('REMOVE_STUDENT', 'student', `Removed student ${target.name}`, studentId)
        );
        notify('info', 'Student removed from active directory.');
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not remove student (admin required).'));
      }
    },
    [user, activeHostelId, data, makeAudit, notify]
  );

  const handleSaveTask = useCallback(
    async (task: TaskItem, proofReceipt?: ReceiptBlobRecord, isEdit = false) => {
      if (!user || !activeHostelId) return;
      try {
        let taskToSave = task;
        if (proofReceipt) {
          if (!isCloudSafeDataUrl(proofReceipt.dataUrl)) {
            notify('error', 'Proof photo exceeded the 350 KB cloud limit. Try B&W bill mode.');
            return;
          }
          await saveReceiptCloud(activeHostelId, user, proofReceipt);
          taskToSave = { ...task, proofReceiptId: proofReceipt.id };
        }
        await saveTaskCloud(activeHostelId, user, taskToSave, isEdit);
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit(
            isEdit ? 'UPDATE_TASK' : 'CREATE_TASK',
            'task',
            `${isEdit ? 'Updated' : 'Created'} task "${taskToSave.title}"`,
            taskToSave.id
          )
        );
        notify('success', isEdit ? 'Task updated.' : 'Task created.');
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not save task.'));
      }
    },
    [user, activeHostelId, makeAudit, notify]
  );

  const handleDeleteTask = useCallback(
    async (taskId: string) => {
      if (!user || !activeHostelId || !data) return;
      const target = data.tasks.find((t) => t.id === taskId);
      if (!target) return;
      try {
        await saveTaskCloud(
          activeHostelId,
          user,
          { ...target, isDeleted: true, updatedAt: new Date().toISOString() },
          true
        );
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit('DELETE_TASK', 'task', `Deleted task "${target.title}"`, taskId)
        );
        notify('info', 'Task deleted.');
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not delete task.'));
      }
    },
    [user, activeHostelId, data, makeAudit, notify]
  );

  const handleUpdateSettings = useCallback(
    async (nextSettings: WorkspaceSettings) => {
      if (!user || !activeHostelId) return;
      try {
        await saveSettingsCloud(activeHostelId, nextSettings);
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit(
            'UPDATE_SETTINGS',
            'settings',
            `Updated hostel settings for "${nextSettings.hostelName}"`
          )
        );
        notify('success', 'Settings saved.');
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not update settings (admin required).'));
      }
    },
    [user, activeHostelId, makeAudit, notify]
  );

  const handleSaveMember = useCallback(
    async (member: Member, isEdit: boolean) => {
      if (!user || !activeHostelId || !data) return;
      try {
        await upsertMemberCloud(
          activeHostelId,
          data.settings.hostelName,
          userEmail,
          member,
          isEdit
        );
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit(
            isEdit ? 'UPDATE_MEMBER' : 'ADD_MEMBER',
            'member',
            `${isEdit ? 'Updated' : 'Invited'} member ${member.name} (${member.role})`,
            member.email.toLowerCase()
          )
        );
        notify(
          'success',
          isEdit
            ? `Updated role for ${member.name}.`
            : `Invited ${member.email}. They will see this hostel after signing in with Google.`
        );
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not update member (admin required).'));
      }
    },
    [user, activeHostelId, data, userEmail, makeAudit, notify]
  );

  const handleDeleteMember = useCallback(
    async (memberId: string) => {
      if (!user || !activeHostelId || !data) return;
      const target = data.members.find((m) => m.id === memberId);
      if (!target) return;
      try {
        await removeMemberCloud(activeHostelId, target.email);
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit('REMOVE_MEMBER', 'member', `Removed member ${target.name} (${target.email})`, target.email)
        );
        notify('info', `Removed ${target.name} from this hostel.`);
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not remove member (admin required).'));
      }
    },
    [user, activeHostelId, data, makeAudit, notify]
  );

  const handleAddCategory = useCallback(
    async (cat: Category) => {
      if (!user || !activeHostelId) return;
      try {
        await saveCategoryCloud(activeHostelId, cat);
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit('ADD_CATEGORY', 'category', `Added ${cat.kind} category "${cat.name}"`, cat.id)
        );
        notify('success', `Category "${cat.name}" added.`);
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not add category (admin required).'));
      }
    },
    [user, activeHostelId, makeAudit, notify]
  );

  const handleAddEvent = useCallback(
    async (ev: EventItem) => {
      if (!user || !activeHostelId) return;
      try {
        await saveEventCloud(activeHostelId, ev);
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit('ADD_EVENT', 'event', `Added event "${ev.name}"`, ev.id)
        );
        notify('success', `Event "${ev.name}" added.`);
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not add event (admin required).'));
      }
    },
    [user, activeHostelId, makeAudit, notify]
  );

  const handleToggleLockMonth = useCallback(
    async (monthKey: string) => {
      if (!user || !activeHostelId || !data) return;
      const locked = data.settings.lockedMonths.includes(monthKey);
      const nextLocked = locked
        ? data.settings.lockedMonths.filter((m) => m !== monthKey)
        : [...data.settings.lockedMonths, monthKey].sort();
      try {
        await saveSettingsCloud(activeHostelId, {
          ...data.settings,
          lockedMonths: nextLocked,
          updatedAt: new Date().toISOString(),
        });
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit(
            locked ? 'UNLOCK_MONTH' : 'LOCK_MONTH',
            'month_lock',
            `${locked ? 'Unlocked' : 'Locked'} books for ${formatMonthLabel(monthKey)}`,
            monthKey
          )
        );
        notify('info', `${formatMonthLabel(monthKey)} ${locked ? 'unlocked' : 'locked'}.`);
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not toggle month lock (admin required).'));
      }
    },
    [user, activeHostelId, data, makeAudit, notify]
  );

  const handleApplyImport = useCallback(
    async (
      mode: 'merge' | 'replace',
      targetData: WorkspaceData,
      embeddedReceipts: Record<string, string>,
      summaryText: string
    ) => {
      if (!user || !activeHostelId || !data) return;
      try {
        const currentReceiptIds = new Set(receipts.map((r) => r.id));
        const { skippedReceipts } = await applyImportToCloudHostel({
          hostelId: activeHostelId,
          user,
          currentData: data,
          currentReceiptIds,
          targetData,
          embeddedReceipts,
          mode,
        });
        const now = new Date().toISOString();
        writeStoredBackupAt(activeHostelId, now);
        setLastBackupAt(now);
        await writeAuditLogCloud(
          activeHostelId,
          user,
          makeAudit(mode === 'merge' ? 'IMPORT_MERGE' : 'IMPORT_REPLACE', 'backup', summaryText)
        );
        const skipNote =
          skippedReceipts > 0 ? ` (${skippedReceipts} oversized bill photo(s) skipped)` : '';
        notify('success', `${summaryText}${skipNote}`);
      } catch (err) {
        notify('error', formatCloudError(err, 'Could not import backup into this hostel.'));
      }
    },
    [user, activeHostelId, data, receipts, makeAudit, notify]
  );

  const handleBackupCompleted = useCallback(() => {
    if (!activeHostelId) return;
    const now = new Date().toISOString();
    writeStoredBackupAt(activeHostelId, now);
    setLastBackupAt(now);
  }, [activeHostelId]);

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
    handleBackupCompleted();
    notify('success', 'Downloaded safety full backup.');
  }, [data, activeMember, receipts, handleBackupCompleted, notify]);

  const handleWipeWorkspace = useCallback(async () => {
    if (!activeHostelId || !userEmail) return;
    try {
      await deleteHostelCloud(activeHostelId, userEmail);
      setActiveHostelId(null);
      setData(null);
      setReceipts([]);
      notify('info', 'Shared hostel deleted from the cloud.');
    } catch (err) {
      notify('error', formatCloudError(err, 'Only the hostel owner can delete this workspace.'));
    }
  }, [activeHostelId, userEmail, notify]);

  const handleOpenReceipt = useCallback((receiptId: string) => {
    setFocusedReceiptId(receiptId);
    setActiveTab('vault');
  }, []);

  const handleConvertTaskToExpense = useCallback((prefill: LedgerPrefill) => {
    setLedgerPrefill(prefill);
    setActiveTab('ledger');
  }, []);

  // ---------- Render States ----------

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] flex items-center justify-center text-sm text-slate-500">
        Loading HostelLedger…
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthGate
          theme={theme}
          onToggleTheme={toggleTheme}
          onSignIn={() => void handleSignIn()}
          signingIn={signingIn}
          error={authError}
        />
        <ToastHost toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (!activeHostelId) {
    return (
      <>
        <CloudWorkspacePicker
          user={user}
          hostels={myHostels}
          loading={hostelsLoading}
          theme={theme}
          onToggleTheme={toggleTheme}
          onSignOut={() => void handleSignOut()}
          onOpenHostel={handleOpenHostel}
          onCreateHostel={handleCreateHostel}
          onLoadDemoHostel={handleLoadDemoHostel}
          onImportJsonToCloud={handleImportJsonToCloud}
        />
        <ToastHost toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (workspaceLoading || !data) {
    return (
      <>
        <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] flex flex-col items-center justify-center gap-4 text-sm text-slate-500 px-4">
          <span>Syncing shared hostel ledger…</span>
          <button
            type="button"
            onClick={handleSwitchWorkspace}
            className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
          >
            Back to hostel list
          </button>
        </div>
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
          onSignOut={() => void handleSignOut()}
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
              onToggleDeleteTransaction={(txId, isDeleted) =>
                void handleToggleDeleteTransaction(txId, isDeleted)
              }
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
              onSaveStudent={(s, isEdit) => void handleSaveStudent(s, isEdit)}
              onDeleteStudent={(id) => void handleDeleteStudent(id)}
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
              onDeleteTask={(id) => void handleDeleteTask(id)}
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
              lastBackupAt={lastBackupAt}
              onApplyImport={handleApplyImport}
              onBackupCompleted={handleBackupCompleted}
              onPrintPnL={() => window.print()}
              onNotify={notify}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              key={activeHostelId}
              data={data}
              activeMember={activeMember}
              onUpdateSettings={(s) => void handleUpdateSettings(s)}
              onSaveMember={(m, isEdit) => void handleSaveMember(m, isEdit)}
              onDeleteMember={(id) => void handleDeleteMember(id)}
              onAddCategory={(c) => void handleAddCategory(c)}
              onAddEvent={(ev) => void handleAddEvent(ev)}
              onToggleLockMonth={(m) => void handleToggleLockMonth(m)}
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
