import React from 'react';
import { cn } from '../lib/utils';

export function DualRingSpinner({
  size = 'md',
  className,
}: {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const dims =
    size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-12 h-12' : 'w-8 h-8';
  const border = size === 'sm' ? 'border-2' : size === 'lg' ? 'border-[3.5px]' : 'border-[3px]';

  return (
    <span
      className={cn('relative inline-flex items-center justify-center shrink-0', dims, className)}
      aria-hidden="true"
    >
      <span
        className={cn(
          'absolute inset-0 rounded-full border-slate-200 dark:border-slate-700',
          border
        )}
      />
      <span
        className={cn(
          'absolute inset-0 rounded-full border-transparent border-t-indigo-500 border-r-emerald-500 animate-spin',
          border
        )}
      />
    </span>
  );
}

export function FetchingCard({
  title,
  subtitle,
  progress,
  className,
}: {
  title: string;
  subtitle?: string;
  progress?: { loaded: number; total: number };
  className?: string;
}) {
  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.loaded / progress.total) * 100))
      : null;

  return (
    <div
      className={cn(
        'rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-10 text-center shadow-sm dark:shadow-none flex flex-col items-center justify-center gap-4',
        className
      )}
    >
      <DualRingSpinner size="lg" />
      <div className="space-y-1 max-w-md">
        <div className="text-base font-semibold text-slate-900 dark:text-white">{title}</div>
        {subtitle && (
          <div className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {subtitle}
          </div>
        )}
      </div>
      {pct !== null && progress && (
        <div className="w-full max-w-xs space-y-1.5">
          <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {progress.loaded} / {progress.total} ({pct}%)
          </div>
        </div>
      )}
    </div>
  );
}
