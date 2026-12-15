import React from 'react';
import { cn, SOLUTION_TAGS } from '../lib/utils';

type BadgeTone = 'neutral' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky' | 'purple';

const TONE_MAP: Record<BadgeTone, string> = {
  neutral:
    'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700',
  indigo:
    'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 border-indigo-200 dark:border-indigo-400/35',
  emerald:
    'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-200 border-emerald-200 dark:border-emerald-400/35',
  amber:
    'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-400/35',
  rose:
    'bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-200 border-rose-200 dark:border-rose-400/35',
  sky:
    'bg-sky-50 dark:bg-sky-500/20 text-sky-700 dark:text-sky-200 border-sky-200 dark:border-sky-400/35',
  purple:
    'bg-purple-50 dark:bg-purple-500/20 text-purple-700 dark:text-purple-200 border-purple-200 dark:border-purple-400/35',
};

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-md border leading-snug tracking-wide',
        TONE_MAP[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function SolutionTagBadge({ tag }: { tag: string }) {
  const found = SOLUTION_TAGS.find((t) => t.tag === tag);
  return (
    <span
      title={found?.shortDesc ?? tag}
      className={cn(
        'inline-flex items-center px-2.5 py-0.5 text-xs font-bold font-mono rounded-md border',
        found?.color ?? TONE_MAP.neutral
      )}
    >
      {tag === 'MA' ? 'MAIN' : tag}
    </span>
  );
}

export function AccessBadge({ accessType }: { accessType: string }) {
  const upper = (accessType || '').toUpperCase();
  const tone: BadgeTone =
    upper === 'OWNER' ? 'indigo' : upper === 'WRITE' ? 'emerald' : 'neutral';
  return <Badge tone={tone}>{upper || 'READ'}</Badge>;
}

export function PackageStateBadge({ state }: { state: string }) {
  const upper = (state || '').toUpperCase();
  const tone: BadgeTone =
    upper === 'READY'
      ? 'emerald'
      : upper === 'RUNNING' || upper === 'PENDING'
        ? 'amber'
        : upper === 'FAILED'
          ? 'rose'
          : 'neutral';
  return <Badge tone={tone}>{upper}</Badge>;
}
