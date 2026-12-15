import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useApp, type ToastVariant } from '../context/AppContext';
import { cn } from '../lib/utils';

const VARIANT_STYLES: Record<ToastVariant, { icon: React.ReactNode; classes: string }> = {
  success: {
    icon: <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />,
    classes: 'border-emerald-500/30 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100',
  },
  error: {
    icon: <XCircle className="w-4 h-4 text-rose-500 shrink-0" />,
    classes: 'border-rose-500/40 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100',
  },
  warning: {
    icon: <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />,
    classes: 'border-amber-500/40 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100',
  },
  info: {
    icon: <Info className="w-4 h-4 text-indigo-500 shrink-0" />,
    classes: 'border-indigo-500/30 bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100',
  },
};

export function ToastContainer() {
  const { toasts, dismissToast } = useApp();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-md w-full pointer-events-none">
      {toasts.map((item) => {
        const style = VARIANT_STYLES[item.variant];
        return (
          <div
            key={item.id}
            role="status"
            className={cn(
              'pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg border shadow-lg text-sm transition-all',
              style.classes
            )}
          >
            <div className="mt-0.5">{style.icon}</div>
            <div className="flex-1 min-w-0">
              {item.title && <div className="font-semibold text-xs mb-0.5">{item.title}</div>}
              <div className="text-xs leading-relaxed break-words text-slate-700 dark:text-zinc-300">
                {item.message}
              </div>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(item.id)}
              className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200"
              aria-label="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
