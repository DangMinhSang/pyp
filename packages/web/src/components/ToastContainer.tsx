import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useApp, type ToastVariant } from '../context/AppContext';
import { useI18n } from '../lib/i18n';

const ICONS: Record<ToastVariant, React.ReactNode> = {
  success: <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />,
  error: <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />,
  warning: <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />,
  info: <Info className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
};

export function ToastContainer() {
  const { toasts, dismissToast } = useApp();
  const { t } = useI18n();
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed bottom-10 right-4 z-[60] flex max-h-[calc(100dvh-5rem)] w-[min(400px,calc(100vw-2rem))] flex-col gap-2 overflow-y-auto">
      {toasts.map((item) => <div key={item.id} role={item.variant === 'error' ? 'alert' : 'status'} className="toast">
        <span className="mt-0.5 shrink-0">{ICONS[item.variant]}</span>
        <div className="min-w-0 flex-1">
          {item.title && <div className="mb-0.5 font-semibold">{item.title}</div>}
          <div className="text-muted break-words leading-5">{item.message}</div>
        </div>
        <button type="button" onClick={() => dismissToast(item.id)} className="btn btn-ghost btn-icon btn-sm -my-1 -mr-1" aria-label={t('common.close')}>
          <X className="h-4 w-4" />
        </button>
      </div>)}
    </div>
  );
}
