import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type {
  AuditLog,
  Category,
  EventItem,
  Member,
  MemberRole,
  ReceiptBlobRecord,
  ReceiptMeta,
  Student,
  TaskItem,
  Transaction,
  WorkspaceData,
  WorkspaceSettings,
} from '../types/ledger';
import { db, handleFirestoreError, OperationType } from './firebase';
import { buildDefaultCategories } from './demoData';
import { generateId } from './crypto';

export interface CloudHostelRef {
  hostelId: string;
  hostelName: string;
  role: MemberRole;
  canViewPnL: boolean;
  addedByEmail: string;
  isDeleted?: boolean;
  updatedAt: string;
}

function toIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

export function subscribeMyHostels(
  email: string,
  onUpdate: (hostels: CloudHostelRef[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const cleanEmail = email.trim().toLowerCase();
  const path = `userMemberships/${cleanEmail}/hostels`;
  const q = query(collection(db, path), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const list: CloudHostelRef[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (d.isDeleted === true) return;
        list.push({
          hostelId: String(d.hostelId ?? docSnap.id),
          hostelName: String(d.hostelName ?? 'Hostel'),
          role: (d.role as MemberRole) ?? 'view',
          canViewPnL: Boolean(d.canViewPnL),
          addedByEmail: String(d.addedByEmail ?? ''),
          updatedAt: toIso(d.updatedAt),
        });
      });
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onUpdate(list);
    },
    (err) => {
      console.error('subscribeMyHostels error:', err);
      onError(err);
    }
  );
}

export async function createCloudHostel(params: {
  user: User;
  hostelName: string;
  address?: string;
  phone?: string;
  upiId?: string;
  seedData?: WorkspaceData;
}): Promise<string> {
  const { user, hostelName, address = '', phone = '', upiId = '', seedData } = params;
  const email = (user.email ?? '').trim().toLowerCase();
  const displayName = user.displayName?.trim() || email.split('@')[0] || 'Admin';
  const hostelId = generateId('hst');
  const nowIso = new Date().toISOString();

  const batch = writeBatch(db);

  // 1. Root hostel doc
  const hostelRef = doc(db, 'hostels', hostelId);
  batch.set(
    hostelRef,
    stripUndefined({
      id: hostelId,
      hostelName: hostelName.trim().slice(0, 120) || 'My Hostel',
      address: address.trim().slice(0, 300),
      phone: phone.trim().slice(0, 30),
      upiId: upiId.trim().slice(0, 120),
      currency: 'INR',
      defaultMonthlyFee: seedData?.settings.defaultMonthlyFee ?? 7500,
      defaultSecurityDeposit: seedData?.settings.defaultSecurityDeposit ?? 5000,
      lockedMonths: (seedData?.settings.lockedMonths ?? []).slice(0, 120),
      ownerUid: user.uid,
      ownerEmail: email,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // 2. Creator member doc (admin)
  batch.set(doc(db, 'hostels', hostelId, 'members', email), {
    id: email,
    hostelId,
    name: displayName.slice(0, 120),
    email,
    role: 'admin',
    canViewPnL: true,
    phone: phone.trim().slice(0, 30),
    isDeleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 3. Creator userMemberships index doc
  batch.set(doc(db, 'userMemberships', email, 'hostels', hostelId), {
    hostelId,
    hostelName: hostelName.trim().slice(0, 120) || 'My Hostel',
    role: 'admin',
    canViewPnL: true,
    addedByEmail: email,
    isDeleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 4. Categories (either seedData or defaults)
  const categories = seedData?.categories?.length ? seedData.categories : buildDefaultCategories(nowIso);
  for (const cat of categories.slice(0, 40)) {
    batch.set(
      doc(db, 'hostels', hostelId, 'categories', cat.id),
      stripUndefined({
        id: cat.id,
        hostelId,
        name: cat.name.slice(0, 80),
        kind: cat.kind,
        isMess: Boolean(cat.isMess),
        isDeposit: Boolean(cat.isDeposit),
        isSystem: Boolean(cat.isSystem),
        isDeleted: Boolean(cat.isDeleted),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  // 5. Initial audit log
  const logId = generateId('audit');
  batch.set(doc(db, 'hostels', hostelId, 'auditLogs', logId), {
    id: logId,
    hostelId,
    timestamp: nowIso,
    actorEmail: email,
    actorUid: user.uid,
    actorName: displayName.slice(0, 120),
    action: 'CREATE_HOSTEL',
    entityType: 'workspace',
    entityId: hostelId,
    summary: `Created shared hostel "${hostelName.trim()}"`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `hostels/${hostelId}`);
  }

  // Seed optional demo/imported records in safe batches of <= 250 ops
  if (seedData) {
    const seedOps: Array<{ path: string; data: Record<string, unknown> }> = [];
    for (const ev of seedData.events) {
      seedOps.push({
        path: `hostels/${hostelId}/events/${ev.id}`,
        data: stripUndefined({
          id: ev.id,
          hostelId,
          name: ev.name.slice(0, 120),
          month: ev.month,
          budget: ev.budget ?? null,
          notes: ev.notes?.slice(0, 500) ?? '',
          isDeleted: Boolean(ev.isDeleted),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      });
    }
    for (const s of seedData.students) {
      seedOps.push({
        path: `hostels/${hostelId}/students/${s.id}`,
        data: stripUndefined({
          id: s.id,
          hostelId,
          name: s.name.slice(0, 120),
          phone: (s.phone || '').slice(0, 30),
          parentPhone: (s.parentPhone || '').slice(0, 30),
          roomNumber: s.roomNumber.slice(0, 20),
          bedNumber: (s.bedNumber || 'A').slice(0, 10),
          monthlyFee: Math.max(0, Number(s.monthlyFee) || 0),
          securityDeposit: Math.max(0, Number(s.securityDeposit) || 0),
          joinDate: s.joinDate,
          active: Boolean(s.active),
          notes: (s.notes || '').slice(0, 500),
          isDeleted: Boolean(s.isDeleted),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      });
    }
    for (const tx of seedData.transactions) {
      seedOps.push({
        path: `hostels/${hostelId}/transactions/${tx.id}`,
        data: stripUndefined({
          id: tx.id,
          hostelId,
          date: tx.date,
          month: tx.month,
          type: tx.type,
          categoryId: tx.categoryId,
          amount: Math.max(1, Number(tx.amount) || 1),
          description: tx.description.slice(0, 300),
          paymentMode: tx.paymentMode,
          paidByEmail: tx.paidByEmail ?? null,
          settledToEmail: tx.settledToEmail ?? null,
          studentId: tx.studentId ?? null,
          forMonth: tx.forMonth ?? null,
          eventId: tx.eventId ?? null,
          taskId: tx.taskId ?? null,
          receiptId: tx.receiptId ?? null,
          externalDriveLink: tx.externalDriveLink ?? null,
          vendor: tx.vendor?.slice(0, 120) ?? null,
          createdByEmail: email,
          createdByUid: user.uid,
          isDeleted: Boolean(tx.isDeleted),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      });
    }
    for (const t of seedData.tasks) {
      seedOps.push({
        path: `hostels/${hostelId}/tasks/${t.id}`,
        data: stripUndefined({
          id: t.id,
          hostelId,
          title: t.title.slice(0, 180),
          description: (t.description || '').slice(0, 1000),
          categoryId: t.categoryId,
          priority: t.priority,
          status: t.status,
          dueDate: t.dueDate,
          assignedToEmail: (t.assignedToEmail || email).toLowerCase(),
          estimatedAmount: t.estimatedAmount ?? null,
          proofReceiptId: t.proofReceiptId ?? null,
          convertedTransactionId: t.convertedTransactionId ?? null,
          createdByEmail: email,
          createdByUid: user.uid,
          isDeleted: Boolean(t.isDeleted),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      });
    }

    for (let i = 0; i < seedOps.length; i += 200) {
      const chunk = writeBatch(db);
      for (const op of seedOps.slice(i, i + 200)) {
        chunk.set(doc(db, op.path), op.data);
      }
      try {
        await chunk.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `hostels/${hostelId}/seed`);
      }
    }
  }

  return hostelId;
}

export function subscribeHostelWorkspace(
  hostelId: string,
  onData: (data: WorkspaceData) => void,
  onReceipts: (receipts: ReceiptBlobRecord[]) => void,
  onError: (message: string) => void
): Unsubscribe {
  let settings: WorkspaceSettings | null = null;
  let members: Member[] = [];
  let categories: Category[] = [];
  let events: EventItem[] = [];
  let students: Student[] = [];
  let transactions: Transaction[] = [];
  let tasks: TaskItem[] = [];
  let auditLogs: AuditLog[] = [];
  let receipts: ReceiptBlobRecord[] = [];

  const emitData = () => {
    if (!settings) return;
    const receiptManifest: ReceiptMeta[] = receipts.map(({ dataUrl: _d, ...rest }) => {
      void _d;
      return rest;
    });
    onData({
      settings,
      members,
      categories,
      events,
      students,
      transactions,
      tasks,
      auditLogs,
      receiptManifest,
    });
  };

  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      doc(db, 'hostels', hostelId),
      (snap) => {
        if (!snap.exists()) {
          onError('This hostel workspace was deleted or you no longer have access.');
          return;
        }
        const d = snap.data();
        settings = {
          id: String(d.id ?? snap.id),
          hostelName: String(d.hostelName ?? 'Hostel'),
          address: String(d.address ?? ''),
          phone: String(d.phone ?? ''),
          upiId: String(d.upiId ?? ''),
          currency: 'INR',
          defaultMonthlyFee: Number(d.defaultMonthlyFee ?? 7500),
          defaultSecurityDeposit: Number(d.defaultSecurityDeposit ?? 5000),
          lockedMonths: Array.isArray(d.lockedMonths) ? d.lockedMonths : [],
          updatedAt: toIso(d.updatedAt),
        };
        emitData();
      },
      (err) => {
        console.error('hostel root listener error:', err);
        onError('Missing permission to read this hostel. Ask an admin to confirm your email is added.');
      }
    )
  );

  const watchCol = <T,>(
    subPath: string,
    maxDocs: number,
    mapper: (id: string, d: Record<string, unknown>) => T,
    apply: (items: T[]) => void
  ) => {
    const q = query(collection(db, 'hostels', hostelId, subPath), limit(maxDocs));
    unsubs.push(
      onSnapshot(
        q,
        (snap) => {
          const items: T[] = [];
          snap.forEach((docSnap) => {
            items.push(mapper(docSnap.id, docSnap.data()));
          });
          apply(items);
        },
        (err) => {
          console.error(`Listener error on ${subPath}:`, err);
        }
      )
    );
  };

  watchCol(
    'members',
    100,
    (id, d) => ({
      id: String(d.id ?? id),
      name: String(d.name ?? ''),
      email: String(d.email ?? id).toLowerCase(),
      role: (d.role as MemberRole) ?? 'view',
      canViewPnL: Boolean(d.canViewPnL),
      phone: d.phone ? String(d.phone) : undefined,
      isDeleted: Boolean(d.isDeleted),
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    }),
    (items) => {
      members = items;
      emitData();
    }
  );

  watchCol(
    'categories',
    100,
    (id, d) => ({
      id: String(d.id ?? id),
      name: String(d.name ?? ''),
      kind: (d.kind as 'income' | 'expense') ?? 'expense',
      isMess: Boolean(d.isMess),
      isDeposit: Boolean(d.isDeposit),
      isSystem: Boolean(d.isSystem),
      isDeleted: Boolean(d.isDeleted),
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    }),
    (items) => {
      categories = items;
      emitData();
    }
  );

  watchCol(
    'events',
    100,
    (id, d) => ({
      id: String(d.id ?? id),
      name: String(d.name ?? ''),
      month: String(d.month ?? ''),
      budget: typeof d.budget === 'number' ? d.budget : undefined,
      notes: d.notes ? String(d.notes) : undefined,
      isDeleted: Boolean(d.isDeleted),
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    }),
    (items) => {
      events = items;
      emitData();
    }
  );

  watchCol(
    'students',
    250,
    (id, d) => ({
      id: String(d.id ?? id),
      name: String(d.name ?? ''),
      phone: String(d.phone ?? ''),
      parentPhone: d.parentPhone ? String(d.parentPhone) : undefined,
      roomNumber: String(d.roomNumber ?? ''),
      bedNumber: String(d.bedNumber ?? 'A'),
      monthlyFee: Number(d.monthlyFee ?? 0),
      securityDeposit: Number(d.securityDeposit ?? 0),
      joinDate: String(d.joinDate ?? ''),
      active: Boolean(d.active),
      notes: d.notes ? String(d.notes) : undefined,
      isDeleted: Boolean(d.isDeleted),
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    }),
    (items) => {
      students = items;
      emitData();
    }
  );

  watchCol(
    'transactions',
    500,
    (id, d) => ({
      id: String(d.id ?? id),
      date: String(d.date ?? ''),
      month: String(d.month ?? ''),
      type: d.type as Transaction['type'],
      categoryId: String(d.categoryId ?? ''),
      amount: Number(d.amount ?? 0),
      description: String(d.description ?? ''),
      paymentMode: (d.paymentMode as Transaction['paymentMode']) ?? 'upi',
      paidByEmail: d.paidByEmail ? String(d.paidByEmail) : undefined,
      settledToEmail: d.settledToEmail ? String(d.settledToEmail) : undefined,
      studentId: d.studentId ? String(d.studentId) : undefined,
      forMonth: d.forMonth ? String(d.forMonth) : undefined,
      eventId: d.eventId ? String(d.eventId) : undefined,
      taskId: d.taskId ? String(d.taskId) : undefined,
      receiptId: d.receiptId ? String(d.receiptId) : undefined,
      externalDriveLink: d.externalDriveLink ? String(d.externalDriveLink) : undefined,
      vendor: d.vendor ? String(d.vendor) : undefined,
      createdByEmail: String(d.createdByEmail ?? ''),
      isDeleted: Boolean(d.isDeleted),
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    }),
    (items) => {
      transactions = items;
      emitData();
    }
  );

  watchCol(
    'tasks',
    250,
    (id, d) => ({
      id: String(d.id ?? id),
      title: String(d.title ?? ''),
      description: d.description ? String(d.description) : undefined,
      categoryId: String(d.categoryId ?? ''),
      priority: (d.priority as TaskItem['priority']) ?? 'medium',
      status: (d.status as TaskItem['status']) ?? 'pending',
      dueDate: String(d.dueDate ?? ''),
      assignedToEmail: String(d.assignedToEmail ?? ''),
      estimatedAmount: typeof d.estimatedAmount === 'number' ? d.estimatedAmount : undefined,
      proofReceiptId: d.proofReceiptId ? String(d.proofReceiptId) : undefined,
      convertedTransactionId: d.convertedTransactionId
        ? String(d.convertedTransactionId)
        : undefined,
      createdByEmail: String(d.createdByEmail ?? ''),
      isDeleted: Boolean(d.isDeleted),
      createdAt: toIso(d.createdAt),
      updatedAt: toIso(d.updatedAt),
    }),
    (items) => {
      tasks = items;
      emitData();
    }
  );

  watchCol(
    'auditLogs',
    150,
    (id, d) => ({
      id: String(d.id ?? id),
      timestamp: String(d.timestamp ?? toIso(d.createdAt)),
      actorEmail: String(d.actorEmail ?? ''),
      actorName: String(d.actorName ?? ''),
      action: String(d.action ?? ''),
      entityType: d.entityType as AuditLog['entityType'],
      entityId: d.entityId ? String(d.entityId) : undefined,
      summary: String(d.summary ?? ''),
    }),
    (items) => {
      auditLogs = items.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      emitData();
    }
  );

  watchCol(
    'receipts',
    80,
    (id, d) => ({
      id: String(d.id ?? id),
      filename: String(d.filename ?? 'bill.jpg'),
      mimeType: String(d.mimeType ?? 'image/jpeg'),
      sizeBytes: Number(d.sizeBytes ?? 0),
      originalSizeBytes: typeof d.originalSizeBytes === 'number' ? d.originalSizeBytes : undefined,
      width: typeof d.width === 'number' ? d.width : undefined,
      height: typeof d.height === 'number' ? d.height : undefined,
      grayscale: Boolean(d.grayscale),
      uploadedAt: String(d.uploadedAt ?? toIso(d.createdAt)),
      uploadedByEmail: String(d.uploadedByEmail ?? ''),
      linkedTransactionId: d.linkedTransactionId ? String(d.linkedTransactionId) : undefined,
      linkedTaskId: d.linkedTaskId ? String(d.linkedTaskId) : undefined,
      caption: d.caption ? String(d.caption) : undefined,
      isDeleted: Boolean(d.isDeleted),
      updatedAt: toIso(d.updatedAt),
      dataUrl: String(d.dataUrl ?? ''),
    }),
    (items) => {
      receipts = items.filter((r) => !r.isDeleted);
      onReceipts(receipts);
      emitData();
    }
  );

  return () => {
    for (const u of unsubs) u();
  };
}

// ---------- Cloud CRUD Mutations ----------

export async function writeAuditLogCloud(hostelId: string, user: User, log: AuditLog): Promise<void> {
  const path = `hostels/${hostelId}/auditLogs/${log.id}`;
  try {
    await setDoc(
      doc(db, path),
      stripUndefined({
        id: log.id,
        hostelId,
        timestamp: log.timestamp,
        actorEmail: (user.email ?? '').toLowerCase(),
        actorUid: user.uid,
        actorName: (log.actorName || user.displayName || 'User').slice(0, 120),
        action: log.action.slice(0, 60),
        entityType: log.entityType,
        entityId: log.entityId ?? null,
        summary: log.summary.slice(0, 400),
        createdAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveSettingsCloud(hostelId: string, settings: WorkspaceSettings): Promise<void> {
  const path = `hostels/${hostelId}`;
  try {
    await updateDoc(doc(db, path), {
      hostelName: settings.hostelName.slice(0, 120),
      address: settings.address.slice(0, 300),
      phone: settings.phone.slice(0, 30),
      upiId: settings.upiId.slice(0, 120),
      defaultMonthlyFee: Math.max(0, Number(settings.defaultMonthlyFee) || 0),
      defaultSecurityDeposit: Math.max(0, Number(settings.defaultSecurityDeposit) || 0),
      lockedMonths: settings.lockedMonths.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function upsertMemberCloud(
  hostelId: string,
  hostelName: string,
  actorEmail: string,
  member: Member,
  isEdit: boolean
): Promise<void> {
  const cleanEmail = member.email.trim().toLowerCase();
  const batch = writeBatch(db);
  const memRef = doc(db, 'hostels', hostelId, 'members', cleanEmail);
  const idxRef = doc(db, 'userMemberships', cleanEmail, 'hostels', hostelId);

  if (isEdit) {
    batch.update(memRef, {
      name: member.name.slice(0, 120),
      role: member.role,
      canViewPnL: Boolean(member.canViewPnL),
      phone: (member.phone ?? '').slice(0, 30),
      isDeleted: Boolean(member.isDeleted),
      updatedAt: serverTimestamp(),
    });
    batch.update(idxRef, {
      hostelName: hostelName.slice(0, 120),
      role: member.role,
      canViewPnL: Boolean(member.canViewPnL),
      isDeleted: Boolean(member.isDeleted),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(memRef, {
      id: cleanEmail,
      hostelId,
      name: member.name.slice(0, 120),
      email: cleanEmail,
      role: member.role,
      canViewPnL: Boolean(member.canViewPnL),
      phone: (member.phone ?? '').slice(0, 30),
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(idxRef, {
      hostelId,
      hostelName: hostelName.slice(0, 120),
      role: member.role,
      canViewPnL: Boolean(member.canViewPnL),
      addedByEmail: actorEmail.toLowerCase(),
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `hostels/${hostelId}/members/${cleanEmail}`);
  }
}

export async function removeMemberCloud(hostelId: string, email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  const batch = writeBatch(db);
  batch.delete(doc(db, 'hostels', hostelId, 'members', cleanEmail));
  batch.delete(doc(db, 'userMemberships', cleanEmail, 'hostels', hostelId));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `hostels/${hostelId}/members/${cleanEmail}`);
  }
}

export async function saveCategoryCloud(hostelId: string, cat: Category): Promise<void> {
  const path = `hostels/${hostelId}/categories/${cat.id}`;
  try {
    await setDoc(doc(db, path), {
      id: cat.id,
      hostelId,
      name: cat.name.slice(0, 80),
      kind: cat.kind,
      isMess: Boolean(cat.isMess),
      isDeposit: Boolean(cat.isDeposit),
      isSystem: Boolean(cat.isSystem),
      isDeleted: Boolean(cat.isDeleted),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveEventCloud(hostelId: string, ev: EventItem): Promise<void> {
  const path = `hostels/${hostelId}/events/${ev.id}`;
  try {
    await setDoc(
      doc(db, path),
      stripUndefined({
        id: ev.id,
        hostelId,
        name: ev.name.slice(0, 120),
        month: ev.month,
        budget: ev.budget ?? null,
        notes: (ev.notes ?? '').slice(0, 500),
        isDeleted: Boolean(ev.isDeleted),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveStudentCloud(
  hostelId: string,
  s: Student,
  isEdit: boolean
): Promise<void> {
  const path = `hostels/${hostelId}/students/${s.id}`;
  try {
    if (isEdit) {
      await updateDoc(doc(db, path), {
        name: s.name.slice(0, 120),
        phone: (s.phone || '').slice(0, 30),
        parentPhone: (s.parentPhone || '').slice(0, 30),
        roomNumber: s.roomNumber.slice(0, 20),
        bedNumber: (s.bedNumber || 'A').slice(0, 10),
        monthlyFee: Math.max(0, Number(s.monthlyFee) || 0),
        securityDeposit: Math.max(0, Number(s.securityDeposit) || 0),
        joinDate: s.joinDate,
        active: Boolean(s.active),
        notes: (s.notes || '').slice(0, 500),
        isDeleted: Boolean(s.isDeleted),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        id: s.id,
        hostelId,
        name: s.name.slice(0, 120),
        phone: (s.phone || '').slice(0, 30),
        parentPhone: (s.parentPhone || '').slice(0, 30),
        roomNumber: s.roomNumber.slice(0, 20),
        bedNumber: (s.bedNumber || 'A').slice(0, 10),
        monthlyFee: Math.max(0, Number(s.monthlyFee) || 0),
        securityDeposit: Math.max(0, Number(s.securityDeposit) || 0),
        joinDate: s.joinDate,
        active: Boolean(s.active),
        notes: (s.notes || '').slice(0, 500),
        isDeleted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveTransactionCloud(
  hostelId: string,
  user: User,
  tx: Transaction,
  isEdit: boolean
): Promise<void> {
  const path = `hostels/${hostelId}/transactions/${tx.id}`;
  const fields = {
    date: tx.date,
    month: tx.month,
    type: tx.type,
    categoryId: tx.categoryId,
    amount: Math.max(0.01, Number(tx.amount) || 0),
    description: tx.description.slice(0, 300),
    paymentMode: tx.paymentMode,
    paidByEmail: tx.paidByEmail ?? null,
    settledToEmail: tx.settledToEmail ?? null,
    studentId: tx.studentId ?? null,
    forMonth: tx.forMonth ?? null,
    eventId: tx.eventId ?? null,
    taskId: tx.taskId ?? null,
    receiptId: tx.receiptId ?? null,
    externalDriveLink: tx.externalDriveLink ?? null,
    vendor: tx.vendor?.slice(0, 120) ?? null,
    isDeleted: Boolean(tx.isDeleted),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isEdit) {
      await updateDoc(doc(db, path), fields);
    } else {
      await setDoc(doc(db, path), {
        id: tx.id,
        hostelId,
        ...fields,
        createdByEmail: (user.email ?? '').toLowerCase(),
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveTaskCloud(
  hostelId: string,
  user: User,
  task: TaskItem,
  isEdit: boolean
): Promise<void> {
  const path = `hostels/${hostelId}/tasks/${task.id}`;
  const fields = {
    title: task.title.slice(0, 180),
    description: (task.description ?? '').slice(0, 1000),
    categoryId: task.categoryId,
    priority: task.priority,
    status: task.status,
    dueDate: task.dueDate,
    assignedToEmail: task.assignedToEmail.toLowerCase(),
    estimatedAmount: task.estimatedAmount ?? null,
    proofReceiptId: task.proofReceiptId ?? null,
    convertedTransactionId: task.convertedTransactionId ?? null,
    isDeleted: Boolean(task.isDeleted),
    updatedAt: serverTimestamp(),
  };
  try {
    if (isEdit) {
      await updateDoc(doc(db, path), fields);
    } else {
      await setDoc(doc(db, path), {
        id: task.id,
        hostelId,
        ...fields,
        createdByEmail: (user.email ?? '').toLowerCase(),
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveReceiptCloud(
  hostelId: string,
  user: User,
  rec: ReceiptBlobRecord
): Promise<void> {
  const path = `hostels/${hostelId}/receipts/${rec.id}`;
  try {
    await setDoc(doc(db, path), {
      id: rec.id,
      hostelId,
      filename: rec.filename.slice(0, 180),
      mimeType: rec.mimeType || 'image/jpeg',
      sizeBytes: Math.min(350000, Number(rec.sizeBytes) || 0),
      originalSizeBytes: rec.originalSizeBytes ?? null,
      width: rec.width ?? null,
      height: rec.height ?? null,
      grayscale: Boolean(rec.grayscale),
      uploadedAt: rec.uploadedAt,
      uploadedByEmail: (user.email ?? '').toLowerCase(),
      uploadedByUid: user.uid,
      linkedTransactionId: rec.linkedTransactionId ?? null,
      linkedTaskId: rec.linkedTaskId ?? null,
      caption: (rec.caption ?? '').slice(0, 240),
      dataUrl: rec.dataUrl,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteReceiptCloud(hostelId: string, receiptId: string): Promise<void> {
  const path = `hostels/${hostelId}/receipts/${receiptId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteHostelCloud(hostelId: string, ownerEmail: string): Promise<void> {
  const cleanEmail = ownerEmail.trim().toLowerCase();
  const batch = writeBatch(db);
  batch.delete(doc(db, 'userMemberships', cleanEmail, 'hostels', hostelId));
  batch.delete(doc(db, 'hostels', hostelId));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `hostels/${hostelId}`);
  }
}

export function isCloudSafeDataUrl(dataUrl: string): boolean {
  return (
    typeof dataUrl === 'string' &&
    dataUrl.length > 0 &&
    dataUrl.length <= 350000 &&
    /^data:image\/(jpeg|jpg|png|webp);base64,/.test(dataUrl)
  );
}

export async function applyImportToCloudHostel(params: {
  hostelId: string;
  user: User;
  currentData: WorkspaceData;
  currentReceiptIds: Set<string>;
  targetData: WorkspaceData;
  embeddedReceipts: Record<string, string>;
  mode: 'merge' | 'replace';
}): Promise<{ skippedReceipts: number }> {
  const { hostelId, user, currentData, currentReceiptIds, targetData, embeddedReceipts, mode } =
    params;
  const email = (user.email ?? '').trim().toLowerCase();

  const existingCatIds = new Set(currentData.categories.map((c) => c.id));
  const existingEvIds = new Set(currentData.events.map((e) => e.id));
  const existingStudentIds = new Set(currentData.students.map((s) => s.id));
  const existingTxIds = new Set(currentData.transactions.map((t) => t.id));
  const existingTaskIds = new Set(currentData.tasks.map((t) => t.id));

  type BatchOp = { kind: 'set' | 'update'; path: string; data: Record<string, unknown> };
  const ops: BatchOp[] = [];

  // Update hostel settings (preserving immutable owner fields)
  ops.push({
    kind: 'update',
    path: `hostels/${hostelId}`,
    data: {
      hostelName: targetData.settings.hostelName.slice(0, 120) || 'My Hostel',
      address: (targetData.settings.address ?? '').slice(0, 300),
      phone: (targetData.settings.phone ?? '').slice(0, 30),
      upiId: (targetData.settings.upiId ?? '').slice(0, 120),
      defaultMonthlyFee: Math.max(0, Number(targetData.settings.defaultMonthlyFee) || 0),
      defaultSecurityDeposit: Math.max(0, Number(targetData.settings.defaultSecurityDeposit) || 0),
      lockedMonths: targetData.settings.lockedMonths.slice(0, 120),
      updatedAt: serverTimestamp(),
    },
  });

  // Categories
  for (const cat of targetData.categories) {
    const path = `hostels/${hostelId}/categories/${cat.id}`;
    if (existingCatIds.has(cat.id)) {
      ops.push({
        kind: 'update',
        path,
        data: {
          name: cat.name.slice(0, 80),
          kind: cat.kind,
          isMess: Boolean(cat.isMess),
          isDeposit: Boolean(cat.isDeposit),
          isDeleted: Boolean(cat.isDeleted),
          updatedAt: serverTimestamp(),
        },
      });
    } else {
      ops.push({
        kind: 'set',
        path,
        data: {
          id: cat.id,
          hostelId,
          name: cat.name.slice(0, 80),
          kind: cat.kind,
          isMess: Boolean(cat.isMess),
          isDeposit: Boolean(cat.isDeposit),
          isSystem: Boolean(cat.isSystem),
          isDeleted: Boolean(cat.isDeleted),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
  }

  // Events
  for (const ev of targetData.events) {
    const path = `hostels/${hostelId}/events/${ev.id}`;
    if (existingEvIds.has(ev.id)) {
      ops.push({
        kind: 'update',
        path,
        data: {
          name: ev.name.slice(0, 120),
          month: ev.month,
          budget: ev.budget ?? null,
          notes: (ev.notes ?? '').slice(0, 500),
          isDeleted: Boolean(ev.isDeleted),
          updatedAt: serverTimestamp(),
        },
      });
    } else {
      ops.push({
        kind: 'set',
        path,
        data: {
          id: ev.id,
          hostelId,
          name: ev.name.slice(0, 120),
          month: ev.month,
          budget: ev.budget ?? null,
          notes: (ev.notes ?? '').slice(0, 500),
          isDeleted: Boolean(ev.isDeleted),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
  }

  // Students
  for (const s of targetData.students) {
    const path = `hostels/${hostelId}/students/${s.id}`;
    const fields = {
      name: s.name.slice(0, 120),
      phone: (s.phone || '').slice(0, 30),
      parentPhone: (s.parentPhone || '').slice(0, 30),
      roomNumber: s.roomNumber.slice(0, 20),
      bedNumber: (s.bedNumber || 'A').slice(0, 10),
      monthlyFee: Math.max(0, Number(s.monthlyFee) || 0),
      securityDeposit: Math.max(0, Number(s.securityDeposit) || 0),
      joinDate: s.joinDate,
      active: Boolean(s.active),
      notes: (s.notes || '').slice(0, 500),
      isDeleted: Boolean(s.isDeleted),
      updatedAt: serverTimestamp(),
    };
    if (existingStudentIds.has(s.id)) {
      ops.push({ kind: 'update', path, data: fields });
    } else {
      ops.push({
        kind: 'set',
        path,
        data: { id: s.id, hostelId, ...fields, createdAt: serverTimestamp() },
      });
    }
  }

  // Transactions
  for (const tx of targetData.transactions) {
    const path = `hostels/${hostelId}/transactions/${tx.id}`;
    const fields = {
      date: tx.date,
      month: tx.month,
      type: tx.type,
      categoryId: tx.categoryId,
      amount: Math.max(0.01, Number(tx.amount) || 0.01),
      description: tx.description.slice(0, 300),
      paymentMode: tx.paymentMode,
      paidByEmail: tx.paidByEmail ?? null,
      settledToEmail: tx.settledToEmail ?? null,
      studentId: tx.studentId ?? null,
      forMonth: tx.forMonth ?? null,
      eventId: tx.eventId ?? null,
      taskId: tx.taskId ?? null,
      receiptId: tx.receiptId ?? null,
      externalDriveLink: tx.externalDriveLink ?? null,
      vendor: tx.vendor?.slice(0, 120) ?? null,
      isDeleted: Boolean(tx.isDeleted),
      updatedAt: serverTimestamp(),
    };
    if (existingTxIds.has(tx.id)) {
      ops.push({ kind: 'update', path, data: fields });
    } else {
      ops.push({
        kind: 'set',
        path,
        data: {
          id: tx.id,
          hostelId,
          ...fields,
          createdByEmail: email,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
        },
      });
    }
  }

  // Tasks
  for (const t of targetData.tasks) {
    const path = `hostels/${hostelId}/tasks/${t.id}`;
    const fields = {
      title: t.title.slice(0, 180),
      description: (t.description ?? '').slice(0, 1000),
      categoryId: t.categoryId,
      priority: t.priority,
      status: t.status,
      dueDate: t.dueDate,
      assignedToEmail: (t.assignedToEmail || email).toLowerCase(),
      estimatedAmount: t.estimatedAmount ?? null,
      proofReceiptId: t.proofReceiptId ?? null,
      convertedTransactionId: t.convertedTransactionId ?? null,
      isDeleted: Boolean(t.isDeleted),
      updatedAt: serverTimestamp(),
    };
    if (existingTaskIds.has(t.id)) {
      ops.push({ kind: 'update', path, data: fields });
    } else {
      ops.push({
        kind: 'set',
        path,
        data: {
          id: t.id,
          hostelId,
          ...fields,
          createdByEmail: email,
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
        },
      });
    }
  }

  // Soft-delete records absent from targetData in replace mode
  if (mode === 'replace') {
    const targetStudentIds = new Set(targetData.students.map((s) => s.id));
    for (const s of currentData.students) {
      if (!s.isDeleted && !targetStudentIds.has(s.id)) {
        ops.push({
          kind: 'update',
          path: `hostels/${hostelId}/students/${s.id}`,
          data: { isDeleted: true, active: false, updatedAt: serverTimestamp() },
        });
      }
    }
    const targetTxIds = new Set(targetData.transactions.map((t) => t.id));
    for (const tx of currentData.transactions) {
      if (!tx.isDeleted && !targetTxIds.has(tx.id)) {
        ops.push({
          kind: 'update',
          path: `hostels/${hostelId}/transactions/${tx.id}`,
          data: { isDeleted: true, updatedAt: serverTimestamp() },
        });
      }
    }
    const targetTaskIds = new Set(targetData.tasks.map((t) => t.id));
    for (const t of currentData.tasks) {
      if (!t.isDeleted && !targetTaskIds.has(t.id)) {
        ops.push({
          kind: 'update',
          path: `hostels/${hostelId}/tasks/${t.id}`,
          data: { isDeleted: true, updatedAt: serverTimestamp() },
        });
      }
    }
  }

  // Receipts (only create missing or overwrite safe blobs within Firestore limits)
  let skippedReceipts = 0;
  for (const rm of targetData.receiptManifest) {
    const dataUrl = embeddedReceipts[rm.id];
    if (!dataUrl) continue;
    if (mode === 'merge' && currentReceiptIds.has(rm.id)) continue;
    if (!isCloudSafeDataUrl(dataUrl)) {
      skippedReceipts += 1;
      continue;
    }
    const path = `hostels/${hostelId}/receipts/${rm.id}`;
    if (currentReceiptIds.has(rm.id)) {
      ops.push({
        kind: 'update',
        path,
        data: {
          linkedTransactionId: rm.linkedTransactionId ?? null,
          linkedTaskId: rm.linkedTaskId ?? null,
          caption: (rm.caption ?? '').slice(0, 240),
          isDeleted: false,
          updatedAt: serverTimestamp(),
        },
      });
    } else {
      ops.push({
        kind: 'set',
        path,
        data: {
          id: rm.id,
          hostelId,
          filename: rm.filename.slice(0, 180),
          mimeType: rm.mimeType || 'image/jpeg',
          sizeBytes: Math.min(350000, Number(rm.sizeBytes) || dataUrl.length),
          originalSizeBytes: rm.originalSizeBytes ?? null,
          width: rm.width ?? null,
          height: rm.height ?? null,
          grayscale: Boolean(rm.grayscale),
          uploadedAt: rm.uploadedAt,
          uploadedByEmail: email,
          uploadedByUid: user.uid,
          linkedTransactionId: rm.linkedTransactionId ?? null,
          linkedTaskId: rm.linkedTaskId ?? null,
          caption: (rm.caption ?? '').slice(0, 240),
          dataUrl,
          isDeleted: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
  }

  // Commit in chunks of 180 ops
  for (let i = 0; i < ops.length; i += 180) {
    const chunk = writeBatch(db);
    for (const op of ops.slice(i, i + 180)) {
      const ref = doc(db, op.path);
      if (op.kind === 'update') {
        chunk.update(ref, op.data);
      } else {
        chunk.set(ref, op.data);
      }
    }
    try {
      await chunk.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `hostels/${hostelId}/import`);
    }
  }

  return { skippedReceipts };
}
