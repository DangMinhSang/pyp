import React from 'react';
import { cn, SOLUTION_TAGS } from '../lib/utils';

type BadgeTone = 'neutral' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky' | 'purple';

const TONE_MAP: Record<BadgeTone, string> = {
  neutral:
    'bg-neutral-100 dark:bg-[#24282f] text-neutral-600 dark:text-[#a5acb8] border-neutral-200 dark:border-[#343a44]',
  indigo:
    'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/25',
  emerald:
    'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/25',
  amber:
    'bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/25',
  rose:
    'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/25',
  sky:
    'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/25',
  purple:
    'bg-neutral-100 dark:bg-[#24282f] text-neutral-600 dark:text-[#a5acb8] border-neutral-200 dark:border-[#343a44]',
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
        'inline-flex items-center gap-1 px-1.5 py-0.5 text-xs font-medium rounded border leading-none whitespace-nowrap',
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
        'inline-flex items-center px-1.5 py-0.5 text-xs font-medium font-mono rounded border leading-none',
        tag === 'MA' ? TONE_MAP.sky : tag === 'WA' ? TONE_MAP.rose : tag === 'TL' ? TONE_MAP.amber : TONE_MAP.neutral
      )}
    >
      {tag === 'MA' ? 'MAIN' : tag}
    </span>
  );
}

export function AccessBadge({ accessType }: { accessType: string }) {
  const upper = (accessType || '').toUpperCase();
  const tone: BadgeTone =
    upper === 'OWNER' ? 'sky' : upper === 'WRITE' ? 'emerald' : 'neutral';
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
