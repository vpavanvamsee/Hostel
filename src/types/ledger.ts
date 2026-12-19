export type MemberRole = 'admin' | 'write' | 'view';

export type PaymentMode = 'cash' | 'upi' | 'bank';

export type TransactionType = 'income' | 'expense' | 'deposit' | 'deposit_refund' | 'settlement';

export type TaskPriority = 'high' | 'medium' | 'low';

export type TaskStatus = 'pending' | 'in_progress' | 'done';

export type NavTab =
  | 'dashboard'
  | 'ledger'
  | 'vault'
  | 'students'
  | 'partners'
  | 'tasks'
  | 'backup'
  | 'settings';

export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
  isDeleted?: boolean;
}

export interface WorkspaceSettings {
  id: string;
  hostelName: string;
  address: string;
  phone: string;
  upiId: string;
  currency: 'INR';
  defaultMonthlyFee: number;
  defaultSecurityDeposit: number;
  lockedMonths: string[]; // YYYY-MM
  updatedAt: string;
}

export interface Member extends BaseEntity {
  name: string;
  email: string; // lowercase identifier
  role: MemberRole;
  canViewPnL: boolean;
  phone?: string;
}

export interface Category extends BaseEntity {
  name: string;
  kind: 'income' | 'expense';
  isMess?: boolean;
  isDeposit?: boolean;
  isSystem?: boolean;
}

export interface EventItem extends BaseEntity {
  name: string;
  month: string; // YYYY-MM
  budget?: number;
  notes?: string;
}

export interface Student extends BaseEntity {
  name: string;
  phone: string; // 10-digit Indian mobile number or +91...
  parentPhone?: string;
  roomNumber: string;
  bedNumber: string;
  monthlyFee: number;
  securityDeposit: number;
  joinDate: string; // YYYY-MM-DD
  active: boolean;
  notes?: string;
}

export interface Transaction extends BaseEntity {
  date: string; // YYYY-MM-DD (IST)
  month: string; // YYYY-MM derived from date
  type: TransactionType;
  categoryId: string;
  amount: number; // positive INR number
  description: string;
  paymentMode: PaymentMode;
  paidByEmail?: string; // out-of-pocket partner or settled partner email
  settledToEmail?: string; // for settlement entries
  studentId?: string;
  forMonth?: string; // YYYY-MM fee attribution month
  eventId?: string;
  taskId?: string;
  receiptId?: string;
  externalDriveLink?: string;
  createdByEmail: string;
  vendor?: string;
}

export interface TaskItem extends BaseEntity {
  title: string;
  description?: string;
  categoryId: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string; // YYYY-MM-DD
  assignedToEmail: string;
  estimatedAmount?: number;
  proofReceiptId?: string;
  convertedTransactionId?: string;
  createdByEmail: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType:
    | 'transaction'
    | 'student'
    | 'task'
    | 'member'
    | 'category'
    | 'event'
    | 'receipt'
    | 'settings'
    | 'backup'
    | 'month_lock'
    | 'workspace';
  entityId?: string;
  summary: string;
}

export interface ReceiptMeta {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  originalSizeBytes?: number;
  width?: number;
  height?: number;
  grayscale?: boolean;
  uploadedAt: string;
  uploadedByEmail: string;
  linkedTransactionId?: string;
  linkedTaskId?: string;
  caption?: string;
  driveFileId?: string; // reserved for future external sync metadata
  updatedAt: string;
  isDeleted?: boolean;
}

export interface ReceiptBlobRecord extends ReceiptMeta {
  dataUrl: string;
}

export interface WorkspaceMeta {
  workspaceKey: string;
  lastSavedAt: string;
  lastBackupAt?: string;
  activeEmail: string;
  theme?: 'light' | 'dark';
  schemaVersion: 1;
}

export interface WorkspaceData {
  settings: WorkspaceSettings;
  members: Member[];
  categories: Category[];
  events: EventItem[];
  students: Student[];
  transactions: Transaction[];
  tasks: TaskItem[];
  auditLogs: AuditLog[];
  receiptManifest: ReceiptMeta[];
}

export interface BackupCounts {
  members: number;
  categories: number;
  events: number;
  students: number;
  transactions: number;
  tasks: number;
  auditLogs: number;
  receipts: number;
}

export interface BackupPayload {
  app: 'HostelLedger';
  schemaVersion: 1;
  mode: 'full' | 'lite';
  exportedAt: string;
  exportedBy: string;
  counts: BackupCounts;
  checksum: string;
  data: WorkspaceData;
  receipts?: Record<string, string>; // receiptId -> compressed dataUrl (only in full backups)
}

export interface CollectionMergeDiff {
  added: number;
  updated: number;
  unchanged: number;
  skippedOlder: number;
}

export interface MergePreview {
  totalAdded: number;
  totalUpdated: number;
  totalUnchanged: number;
  totalSkippedOlder: number;
  byCollection: {
    members: CollectionMergeDiff;
    categories: CollectionMergeDiff;
    events: CollectionMergeDiff;
    students: CollectionMergeDiff;
    transactions: CollectionMergeDiff;
    tasks: CollectionMergeDiff;
    auditLogs: CollectionMergeDiff;
    receiptManifest: CollectionMergeDiff;
  };
  embeddedReceiptsCount: number;
  checksumValid: boolean;
  checksumMessage: string;
}

export interface SavedWorkspaceRef {
  key: string;
  hostelName: string;
  ownerEmail: string;
  lastOpenedAt: string;
  createdAt: string;
}
