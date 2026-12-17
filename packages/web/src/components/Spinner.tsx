import React from 'react';
import { cn } from '../lib/utils';

export function DualRingSpinner({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return <span aria-hidden="true" className={cn(
    'inline-block shrink-0 animate-spin rounded-full border-2 border-neutral-300 border-t-blue-600 dark:border-[#3b414c] dark:border-t-blue-400',
    size === 'sm' ? 'h-3.5 w-3.5' : size === 'lg' ? 'h-7 w-7' : 'h-5 w-5', className
  )} />;
}

export function FetchingCard({ title, subtitle, progress, className }: {
  title: string;
  subtitle?: string;
  progress?: { loaded: number; total: number };
  className?: string;
}) {
  const percent = progress && progress.total > 0 ? Math.max(0, Math.min(100, Math.round(progress.loaded / progress.total * 100))) : null;
  return (
    <div role="status" aria-live="polite" className={cn('panel flex flex-col items-center justify-center gap-3 px-5 py-12 text-center', className)}>
      <DualRingSpinner size="lg" />
      <div className="max-w-md">
        <div className="text-sm font-medium">{title}</div>
        {subtitle && <p className="text-muted mt-1 text-sm">{subtitle}</p>}
      </div>
      {percent !== null && progress && <div className="w-full max-w-xs space-y-2">
        <div role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="progress-track">
          <div className="progress-fill" style={{ width: `${percent}%` }} />
        </div>
        <div className="text-muted font-mono text-xs tabular-nums">{progress.loaded} / {progress.total} ({percent}%)</div>
      </div>}
    </div>
  );
}
