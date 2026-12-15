import React from 'react';
import { cn, SOLUTION_TAGS } from '../lib/utils';

type BadgeTone = 'neutral' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky' | 'purple';

const TONE_MAP: Record<BadgeTone, string> = {
  neutral:
    'bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-zinc-700',
  indigo:
    'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  emerald:
    'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
  amber:
    'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
  rose:
    'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
  sky:
    'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35',
  purple:
    'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/35',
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
        'inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md border leading-tight tracking-wide',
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
        'inline-flex items-center px-2 py-0.5 text-[11px] font-bold font-mono rounded-md border',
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
