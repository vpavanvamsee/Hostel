import { CheckCircle2, Info, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'info' | 'error';
  text: string;
}

interface ToastHostProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastHost({ toasts, onDismiss }: ToastHostProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="no-print fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 max-w-sm sm:w-full pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'error'
              ? AlertCircle
              : Info;
        const toneClasses =
          toast.tone === 'success'
            ? 'border-emerald-200 dark:border-emerald-800/80 text-emerald-900 dark:text-emerald-100'
            : toast.tone === 'error'
              ? 'border-red-200 dark:border-red-800/80 text-red-900 dark:text-red-100'
              : 'border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100';
        const iconClasses =
          toast.tone === 'success'
            ? 'text-emerald-600 dark:text-emerald-400'
            : toast.tone === 'error'
              ? 'text-red-600 dark:text-red-400'
              : 'text-teal-700 dark:text-teal-400';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3.5 py-3 shadow-lg ${toneClasses}`}
          >
            <Icon className={`h-4 w-4 shrink-0 mt-0.5 ${iconClasses}`} />
            <p className="flex-1 text-sm leading-snug">{toast.text}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="Dismiss message"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
