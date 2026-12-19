import { useMemo, useRef, useState } from 'react';
import {
  ArrowRightCircle,
  Camera,
  Image as ImageIcon,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Member,
  ReceiptBlobRecord,
  TaskItem,
  TaskPriority,
  TaskStatus,
  WorkspaceData,
} from '../types/ledger';
import { formatDateIST, formatINR, getTodayIST } from '../lib/format';
import { compressReceiptImage } from '../lib/compress';
import { generateId } from '../lib/crypto';
import type { LedgerPrefill } from './LedgerView';

interface TasksViewProps {
  data: WorkspaceData;
  activeMember: Member;
  onSaveTask: (task: TaskItem, proofReceipt?: ReceiptBlobRecord, isEdit?: boolean) => Promise<void>;
  onDeleteTask: (taskId: string) => void;
  onConvertToExpense: (prefill: LedgerPrefill) => void;
  onOpenReceipt: (receiptId: string) => void;
}

export function TasksView({
  data,
  activeMember,
  onSaveTask,
  onDeleteTask,
  onConvertToExpense,
  onOpenReceipt,
}: TasksViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TaskItem | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('cat_exp_maint');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [status, setStatus] = useState<TaskStatus>('pending');
  const [dueDate, setDueDate] = useState(getTodayIST());
  const [assignedToEmail, setAssignedToEmail] = useState(activeMember.email);
  const [estimatedAmount, setEstimatedAmount] = useState('');
  const [proofReceipt, setProofReceipt] = useState<ReceiptBlobRecord | null>(null);
  const [compressing, setCompressing] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const canWrite = activeMember.role === 'admin' || activeMember.role === 'write';
  const catMap = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const memberMap = useMemo(
    () => new Map(data.members.map((m) => [m.email.toLowerCase(), m])),
    [data.members]
  );

  const tasks = useMemo(() => {
    const rank: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };
    return data.tasks
      .filter((t) => !t.isDeleted)
      .filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter))
      .sort((a, b) => {
        if (a.status === 'done' && b.status !== 'done') return 1;
        if (b.status === 'done' && a.status !== 'done') return -1;
        return a.dueDate.localeCompare(b.dueDate) || rank[a.priority] - rank[b.priority];
      });
  }, [data.tasks, statusFilter]);

  const openAdd = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setCategoryId('cat_exp_maint');
    setPriority('medium');
    setStatus('pending');
    setDueDate(getTodayIST());
    setAssignedToEmail(activeMember.email);
    setEstimatedAmount('');
    setProofReceipt(null);
    setModalOpen(true);
  };

  const openEdit = (t: TaskItem) => {
    setEditing(t);
    setTitle(t.title);
    setDescription(t.description ?? '');
    setCategoryId(t.categoryId);
    setPriority(t.priority);
    setStatus(t.status);
    setDueDate(t.dueDate);
    setAssignedToEmail(t.assignedToEmail);
    setEstimatedAmount(t.estimatedAmount ? String(t.estimatedAmount) : '');
    setProofReceipt(null);
    setModalOpen(true);
  };

  const handleProofFile = async (file: File) => {
    setCompressing(true);
    try {
      const compressed = await compressReceiptImage(file, { grayscale: false });
      const now = new Date().toISOString();
      setProofReceipt({
        id: generateId('rcpt'),
        filename: file.name || `proof_${getTodayIST()}.jpg`,
        mimeType: 'image/jpeg',
        sizeBytes: compressed.sizeBytes,
        originalSizeBytes: compressed.originalSizeBytes,
        width: compressed.width,
        height: compressed.height,
        grayscale: false,
        uploadedAt: now,
        uploadedByEmail: activeMember.email,
        caption: `Task proof: ${title || file.name}`,
        updatedAt: now,
        dataUrl: compressed.dataUrl,
      });
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = new Date().toISOString();
    const taskId = editing?.id ?? generateId('task');
    const finalProof = proofReceipt
      ? { ...proofReceipt, linkedTaskId: taskId, caption: `Task proof: ${title.trim()}` }
      : undefined;
    const task: TaskItem = {
      id: taskId,
      title: title.trim(),
      description: description.trim() || undefined,
      categoryId,
      priority,
      status,
      dueDate,
      assignedToEmail: assignedToEmail.toLowerCase(),
      estimatedAmount: estimatedAmount ? Number(estimatedAmount) : undefined,
      proofReceiptId: finalProof?.id ?? editing?.proofReceiptId,
      convertedTransactionId: editing?.convertedTransactionId,
      createdByEmail: editing?.createdByEmail ?? activeMember.email,
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
    };
    await onSaveTask(task, finalProof, Boolean(editing));
    setModalOpen(false);
  };

  const priorityLabel = (p: TaskPriority) =>
    p === 'high' ? 'High priority' : p === 'medium' ? 'Medium' : 'Low';
  const priorityColor = (p: TaskPriority) =>
    p === 'high'
      ? 'text-red-700 dark:text-red-400'
      : p === 'medium'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-slate-500 dark:text-slate-400';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Task Assignment Board
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Track hostel chores, repairs, and purchases — convert completed tasks into expenses in
            one click.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
            {(
              [
                ['all', 'All'],
                ['pending', 'Pending'],
                ['in_progress', 'In Progress'],
                ['done', 'Done'],
              ] as const
            ).map(([st, lbl]) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {canWrite && (
            <button
              type="button"
              onClick={openAdd}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-4 text-sm font-medium text-white whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Add Task</span>
            </button>
          )}
        </div>
      </div>

      {tasks.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No tasks in this view.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tasks.map((task) => {
            const assignee = memberMap.get(task.assignedToEmail.toLowerCase())?.name ?? task.assignedToEmail;
            const catName = catMap.get(task.categoryId)?.name ?? 'General';
            return (
              <article
                key={task.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className={`text-xs font-semibold ${priorityColor(task.priority)}`}>
                        {priorityLabel(task.priority)} · Due {formatDateIST(task.dueDate)}
                      </div>
                      <h2
                        className={`mt-1 font-display text-base font-semibold ${
                          task.status === 'done'
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {task.title}
                      </h2>
                    </div>
                    {canWrite && (
                      <div className="inline-flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEdit(task)}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
                          aria-label="Edit task"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          aria-label="Delete task"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {task.description && (
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {task.description}
                    </p>
                  )}

                  <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5">
                    <span>{catName}</span>
                    <span>·</span>
                    <span>Assigned to {assignee}</span>
                    {task.estimatedAmount ? (
                      <>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          Est. {formatINR(task.estimatedAmount)}
                        </span>
                      </>
                    ) : null}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300 capitalize">
                      Status: {task.status.replace('_', ' ')}
                    </span>
                    {task.proofReceiptId && (
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(task.proofReceiptId!)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400"
                      >
                        <ImageIcon className="h-3.5 w-3.5" />
                        Proof
                      </button>
                    )}
                  </div>

                  {canWrite && (
                    <button
                      type="button"
                      onClick={() =>
                        onConvertToExpense({
                          type: 'expense',
                          categoryId: task.categoryId,
                          amount: task.estimatedAmount,
                          description: task.title,
                          taskId: task.id,
                          receiptId: task.proofReceiptId,
                          paidByEmail: task.assignedToEmail,
                        })
                      }
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-teal-200 dark:border-teal-800/80 bg-teal-50/70 dark:bg-teal-950/40 px-3 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-950/70 whitespace-nowrap"
                    >
                      <ArrowRightCircle className="h-3.5 w-3.5" />
                      <span>{task.convertedTransactionId ? 'Log Again' : 'Convert to Expense'}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmit}
            className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {editing ? 'Edit Task' : 'New Task'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Title *
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Repair water purifier filter"
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TaskStatus)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="done">Done</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Category
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  >
                    {data.categories
                      .filter((c) => !c.isDeleted && !c.isDeposit && c.id !== 'cat_exp_settlement')
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Due date
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Assignee
                  </label>
                  <select
                    value={assignedToEmail}
                    onChange={(e) => setAssignedToEmail(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  >
                    {data.members
                      .filter((m) => !m.isDeleted)
                      .map((m) => (
                        <option key={m.id} value={m.email}>
                          {m.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Est. amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={estimatedAmount}
                    onChange={(e) => setEstimatedAmount(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>
                    {compressing
                      ? 'Compressing...'
                      : proofReceipt || editing?.proofReceiptId
                        ? 'Replace proof photo'
                        : 'Attach proof photo'}
                  </span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleProofFile(f);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[42px] rounded-xl px-4 text-sm font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={compressing}
                className="min-h-[42px] rounded-xl px-5 text-sm font-medium bg-teal-700 hover:bg-teal-800 text-white"
              >
                Save task
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
