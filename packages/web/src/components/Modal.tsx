import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { cn } from '../lib/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
  footer?: React.ReactNode;
}

const SIZE_CLASSES: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  xl: 'max-w-5xl',
};

const modalStack: string[] = [];
let previousBodyOverflow = '';
const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

function focusTargets(dialog: HTMLElement) {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) =>
    element.tabIndex >= 0 && !element.closest('[inert], [hidden]') &&
    element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden'
  );
}

export function Modal({ open, onClose, title, subtitle, size = 'md', children, footer }: ModalProps) {
  const { t } = useI18n();
  const dialogId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (modalStack.length === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    modalStack.push(dialogId);
    const focusFrame = requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (!dialog || modalStack.at(-1) !== dialogId) return;
      const targets = focusTargets(dialog);
      const initial = targets.find((element) => element.hasAttribute('data-autofocus'))
        ?? targets.find((element) => element.matches('input, textarea, select')) ?? targets[0];
      (initial ?? dialog).focus();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (modalStack.at(-1) !== dialogId) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const targets = focusTargets(dialog);
      const first = targets[0];
      const last = targets.at(-1);
      if (!first || !last) {
        event.preventDefault();
        dialog.focus();
      } else if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) {
        event.preventDefault();
        first.focus();
      }
    };
    const onFocus = (event: FocusEvent) => {
      const dialog = dialogRef.current;
      if (modalStack.at(-1) === dialogId && dialog && !dialog.contains(event.target as Node)) {
        (focusTargets(dialog)[0] ?? dialog).focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocus);
    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', onFocus);
      const index = modalStack.indexOf(dialogId);
      const wasTop = index === modalStack.length - 1;
      if (index >= 0) modalStack.splice(index, 1);
      if (modalStack.length === 0) document.body.style.overflow = previousBodyOverflow;
      if (wasTop && previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open, dialogId]);

  if (!open) return null;

  return createPortal(
    <div className="modal-overlay" onMouseDown={(event) => {
      if (event.target === event.currentTarget && modalStack.at(-1) === dialogId) onClose();
    }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={`${dialogId}-title`}
        aria-describedby={subtitle ? `${dialogId}-subtitle` : undefined} tabIndex={-1}
        className={cn('modal-dialog', SIZE_CLASSES[size])}>
        <div className="panel-header shrink-0">
          <div className="min-w-0">
            <h2 id={`${dialogId}-title`} className="text-base font-semibold">{title}</h2>
            {subtitle && <p id={`${dialogId}-subtitle`} className="text-muted mt-0.5 text-sm">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost btn-icon btn-sm" aria-label={t('common.close')}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 text-sm">{children}</div>
        {footer && <div className="panel-footer shrink-0 justify-end gap-2">{footer}</div>}
      </div>
    </div>, document.body
  );
}
