import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useApp, type ToastVariant } from '../context/AppContext';
import { cn } from '../lib/utils';

const VARIANT_STYLES: Record<ToastVariant, { icon: React.ReactNode; classes: string }> = {
  success: {
    icon: <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />,
    classes: 'border-emerald-500/40 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100',
  },
  error: {
    icon: <XCircle className="w-5 h-5 text-rose-500 shrink-0" />,
    classes: 'border-rose-500/50 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100',
  },
  warning: {
    icon: <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />,
    classes: 'border-amber-500/45 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100',
  },
  info: {
    icon: <Info className="w-5 h-5 text-indigo-500 shrink-0" />,
    classes: 'border-indigo-500/40 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100',
  },
};

export function ToastContainer() {
  const { toasts, dismissToast } = useApp();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-md w-full pointer-events-none">
      {toasts.map((item) => {
        const style = VARIANT_STYLES[item.variant];
        return (
          <div
            key={item.id}
            role="status"
            className={cn(
              'pointer-events-auto flex items-start gap-3 px-4 py-3.5 rounded-xl border shadow-xl text-sm transition-all',
              style.classes
            )}
          >
            <div className="mt-0.5">{style.icon}</div>
            <div className="flex-1 min-w-0">
              {item.title && <div className="font-semibold text-sm mb-0.5">{item.title}</div>}
              <div className="text-sm leading-relaxed break-words text-slate-700 dark:text-slate-200">
                {item.message}
              </div>
            </div>
            <button
              type="button"
              onClick={() => dismissToast(item.id)}
              className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-100"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
