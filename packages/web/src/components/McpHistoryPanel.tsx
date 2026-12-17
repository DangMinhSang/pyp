import React, { useEffect, useMemo, useState } from 'react';
import { History, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import { diffMcpSnapshots, type McpAuditHistory, type McpDiffChunk } from '../lib/mcpHistory';

function Snapshot({ side, chunks }: { side: 'Before' | 'After'; chunks: McpDiffChunk[] }) {
  const highlight = side === 'Before'
    ? 'bg-red-100 text-red-950 dark:bg-red-950 dark:text-red-100'
    : 'bg-emerald-100 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100';
  return (
    <div className="min-w-0 rounded-md border border-neutral-200 dark:border-neutral-700">
      <h4 className="border-b border-neutral-200 px-3 py-2 text-xs font-semibold dark:border-neutral-700">{side}</h4>
      <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words p-3 text-xs leading-relaxed" tabIndex={0} aria-label={`${side} content`}>
        {chunks.length ? chunks.map((chunk, index) => (
          <span key={index} className={chunk.changed ? highlight : undefined}>{chunk.text}</span>
        )) : <span className="text-neutral-500">Empty content</span>}
      </pre>
    </div>
  );
}

export function McpHistoryDiff({ before, after }: { before: string; after: string }) {
  const diff = useMemo(() => diffMcpSnapshots(before, after), [before, after]);
  return (
    <div className="space-y-2 px-3 pb-3">
      <p className="text-xs text-neutral-500 dark:text-neutral-400">
        {before === after ? 'No text changes.' : 'Changed lines are highlighted in each snapshot.'}
      </p>
      <div className="grid gap-2 md:grid-cols-2">
        <Snapshot side="Before" chunks={diff.before} />
        <Snapshot side="After" chunks={diff.after} />
      </div>
    </div>
  );
}

interface HistoryState {
  loading: boolean;
  error?: string;
  history?: McpAuditHistory | null;
}

function WorkspaceHistory({ workspaceDir }: { workspaceDir: string }) {
  const [state, setState] = useState<HistoryState>({ loading: true });
  const [refresh, setRefresh] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ loading: true, history: previous.history }));
    void api.getMcpHistory(workspaceDir, { signal: controller.signal }).then((history) => {
      if (!controller.signal.aborted) setState({ loading: false, history });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setState({ loading: false, error: error instanceof Error ? error.message : 'Could not load history.' });
      }
    });
    return () => controller.abort();
  }, [workspaceDir, refresh]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-neutral-500 dark:text-neutral-400">Committed AI edits to this workspace. Read-only.</p>
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
          disabled={state.loading}
          onClick={() => setRefresh((value) => value + 1)}
        >
          <RefreshCw aria-hidden="true" className="h-4 w-4" /> Refresh
        </button>
      </div>
      {state.loading && <p role="status" className="text-sm">Loading history...</p>}
      {state.error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{state.error}</p>}
      {!state.loading && state.history === null && <p className="text-sm">No problem workspace found.</p>}
      {!state.loading && state.history?.entries.length === 0 && <p className="text-sm">No committed MCP edits found.</p>}
      {state.history?.truncated && <p className="text-sm text-neutral-500 dark:text-neutral-400">History is limited. Some edits were not loaded.</p>}
      {Boolean(state.history?.entries.length) && (
        <ul className="divide-y divide-neutral-200 rounded-md border border-neutral-200 dark:divide-neutral-700 dark:border-neutral-700">
          {state.history?.entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                aria-expanded={expanded === entry.id}
                className="flex w-full flex-wrap items-baseline justify-between gap-x-4 gap-y-1 break-all px-3 py-2 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800"
                onClick={() => setExpanded((active) => active === entry.id ? null : entry.id)}
              >
                <code className="text-sm font-medium">{entry.path}</code>
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  {entry.language} / {entry.section} &middot; <time dateTime={entry.timestamp}>{new Date(entry.timestamp).toLocaleString()}</time>
                </span>
              </button>
              {expanded === entry.id && <McpHistoryDiff before={entry.before.content} after={entry.after.content} />}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function McpHistoryPanel({ workspaceDir }: { workspaceDir: string }) {
  const dir = workspaceDir.trim();
  return (
    <section aria-label="MCP AI edit history" className="mt-4 space-y-3 rounded-lg border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <History aria-hidden="true" className="h-4 w-4" /> MCP AI edit history
      </h2>
      {dir ? <WorkspaceHistory key={dir} workspaceDir={dir} /> : <p className="text-sm">Open a problem workspace to see its edit history.</p>}
    </section>
  );
}
