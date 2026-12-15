import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Download,
  ExternalLink,
  FolderOpen,
  KeyRound,
  LayoutGrid,
  Loader2,
  RefreshCw,
  Search,
  Star,
  Trophy,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import { AccessBadge, Badge } from '../components/Badge';
import type { PolygonProblem } from '../types/polygon';

export function ProblemsDashboardView() {
  const { activeProfile, activeProblemId, selectProblem, setActiveTab, workspaceDir, toast } =
    useApp();
  const { t } = useI18n();

  const [subTab, setSubTab] = useState<'problems' | 'contests'>('problems');

  // Problems list state
  const [problems, setProblems] = useState<PolygonProblem[]>([]);
  const [loading, setLoading] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);
  const [query, setQuery] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [accessFilter, setAccessFilter] = useState<string>('ALL');
  const [openById, setOpenById] = useState('');
  const [pullingId, setPullingId] = useState<number | null>(null);

  // Contests tab state
  const [contestId, setContestId] = useState('');
  const [contestProblems, setContestProblems] = useState<Record<string, PolygonProblem>>({});
  const [loadingContest, setLoadingContest] = useState(false);

  const fetchProblems = useCallback(async () => {
    if (!activeProfile) return;
    setLoading(true);
    try {
      const res = await api.callPolygon<PolygonProblem[]>('problems.list', {
        showDeleted,
      });
      setProblems(Array.isArray(res) ? res : []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [activeProfile, showDeleted, toast]);

  useEffect(() => {
    if (activeProfile) {
      void fetchProblems();
    }
  }, [activeProfile, fetchProblems]);

  const filteredProblems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const o = ownerFilter.trim().toLowerCase();
    return problems.filter((p) => {
      if (q && !String(p.id).includes(q) && !p.name.toLowerCase().includes(q)) {
        return false;
      }
      if (o && !p.owner.toLowerCase().includes(o)) {
        return false;
      }
      if (accessFilter !== 'ALL' && (p.accessType || '').toUpperCase() !== accessFilter) {
        return false;
      }
      return true;
    });
  }, [problems, query, ownerFilter, accessFilter]);

  const handleOpenInStudio = (problem: PolygonProblem) => {
    selectProblem(problem);
    setActiveTab('statements');
  };

  const handlePullProblem = async (problem: PolygonProblem) => {
    setPullingId(problem.id);
    try {
      selectProblem(problem);
      const res = await api.pullWorkspace({
        problemId: problem.id,
        dir: workspaceDir || undefined,
        includeTests: true,
        includeResources: true,
      });
      toast.success(t('workspace.pullComplete', { problemId: problem.id, dir: res.dir }));
      setActiveTab('workspace');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setPullingId(null);
    }
  };

  const handleLoadContest = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = Number(contestId.trim());
    if (!Number.isInteger(cid) || cid <= 0) {
      toast.warning(t('problems.contestIdPlaceholder'));
      return;
    }
    setLoadingContest(true);
    try {
      const res = await api.callPolygon<Record<string, PolygonProblem>>('contest.problems', {
        contestId: cid,
      });
      setContestProblems(res && typeof res === 'object' ? res : {});
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingContest(false);
    }
  };

  const handleQuickOpenById = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(openById.trim());
    if (Number.isInteger(n) && n > 0) {
      selectProblem(n);
      setActiveTab('statements');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <LayoutGrid className="w-5 h-5 text-indigo-500" />
            {t('problems.title')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">{t('app.tagline')}</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-100/80 dark:bg-zinc-900 p-0.5">
            <button
              type="button"
              onClick={() => setSubTab('problems')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
                subTab === 'problems'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              )}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {t('problems.list')}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('contests')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
                subTab === 'contests'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
              )}
            >
              <Trophy className="w-3.5 h-3.5" />
              {t('nav.contests')}
            </button>
          </div>
        </div>
      </div>

      {/* No active profile prompt */}
      {!activeProfile && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <KeyRound className="w-5 h-5 text-amber-500 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                {t('auth.noProfile')}
              </div>
              <div className="text-xs text-amber-700/80 dark:text-amber-200/80">
                {t('auth.addFirstProfile')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-500 text-white"
          >
            {t('auth.addProfile')}
          </button>
        </div>
      )}

      {subTab === 'problems' ? (
        <div className="space-y-4">
          {/* Filters Toolbar */}
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-3.5 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('problems.filterByName')}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <input
              type="text"
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              placeholder={t('problems.filterByOwner')}
              className="w-36 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />

            <select
              value={accessFilter}
              onChange={(e) => setAccessFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none"
            >
              <option value="ALL">{t('common.all')} ({t('problems.accessType')})</option>
              <option value="OWNER">{t('problems.accessOwner')}</option>
              <option value="WRITE">{t('problems.accessWrite')}</option>
              <option value="READ">{t('problems.accessRead')}</option>
            </select>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-300 cursor-pointer px-1">
              <input
                type="checkbox"
                checked={showDeleted}
                onChange={(e) => setShowDeleted(e.target.checked)}
                className="rounded border-slate-300 dark:border-zinc-700 text-indigo-600"
              />
              <span>{t('problems.showDeleted')}</span>
            </label>

            <button
              type="button"
              disabled={loading || !activeProfile}
              onClick={() => void fetchProblems()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-50"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
              <span>{t('common.refresh')}</span>
            </button>

            <form
              onSubmit={handleQuickOpenById}
              className="flex items-center gap-1.5 pl-2 border-l border-slate-200 dark:border-zinc-800"
            >
              <input
                type="number"
                min={1}
                value={openById}
                onChange={(e) => setOpenById(e.target.value)}
                placeholder="# ID"
                className="w-24 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none"
              />
              <button
                type="submit"
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                {t('problems.openById')}
              </button>
            </form>
          </div>

          {/* Problems Table */}
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/60 text-[11px] uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    <th className="py-2.5 px-3 font-semibold">{t('problems.problemId')}</th>
                    <th className="py-2.5 px-3 font-semibold">{t('problems.name')}</th>
                    <th className="py-2.5 px-3 font-semibold">{t('problems.owner')}</th>
                    <th className="py-2.5 px-3 font-semibold">{t('problems.accessType')}</th>
                    <th className="py-2.5 px-3 font-semibold">{t('problems.revision')}</th>
                    <th className="py-2.5 px-3 font-semibold">{t('common.status')}</th>
                    <th className="py-2.5 px-3 font-semibold text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-zinc-800/80">
                  {loading && problems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
                        {t('common.loading')}
                      </td>
                    </tr>
                  ) : filteredProblems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        {t('problems.noProblems')}
                      </td>
                    </tr>
                  ) : (
                    filteredProblems.map((p) => {
                      const selected = activeProblemId === p.id;
                      const isPulling = pullingId === p.id;
                      return (
                        <tr
                          key={p.id}
                          className={cn(
                            'hover:bg-slate-50 dark:hover:bg-zinc-800/40 transition-colors',
                            selected && 'bg-indigo-500/[0.06]',
                            p.deleted && 'opacity-60'
                          )}
                        >
                          <td className="py-2.5 px-3 font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                            <div className="flex items-center gap-1.5">
                              {p.favourite && (
                                <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
                              )}
                              <span>#{p.id}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-zinc-100">
                            <div className="flex items-center gap-2">
                              <span className="truncate max-w-[260px]">{p.name}</span>
                              {p.deleted && <Badge tone="rose">{t('problems.deleted')}</Badge>}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-zinc-400 font-mono">
                            {p.owner}
                          </td>
                          <td className="py-2.5 px-3">
                            <AccessBadge accessType={p.accessType} />
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-zinc-300">
                            r{p.revision}
                            {p.latestPackage ? (
                              <span className="ml-1.5 text-[10px] text-slate-400">
                                (pkg {p.latestPackage})
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2.5 px-3">
                            {p.modified ? (
                              <Badge tone="amber">{t('problems.modified')}</Badge>
                            ) : (
                              <Badge tone="emerald">{t('problems.unmodified')}</Badge>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenInStudio(p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-indigo-600 hover:bg-indigo-500 text-white"
                              >
                                <span>{t('problems.openProblem')}</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={isPulling}
                                onClick={() => void handlePullProblem(p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-50"
                              >
                                {isPulling ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Download className="w-3 h-3 text-emerald-500" />
                                )}
                                <span>{t('problems.pullToWorkspace')}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {filteredProblems.length > 0 && (
              <div className="px-4 py-2 border-t border-slate-200 dark:border-zinc-800 bg-slate-50/50 dark:bg-zinc-950/40 text-[11px] text-slate-500">
                {t('common.itemsCount', { count: filteredProblems.length })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Contests Tab */
        <div className="space-y-4">
          <form
            onSubmit={handleLoadContest}
            className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 flex flex-wrap items-center gap-3"
          >
            <div className="flex-1 min-w-[220px]">
              <label className="block text-xs font-medium mb-1">{t('problems.contestId')}</label>
              <input
                type="number"
                min={1}
                value={contestId}
                onChange={(e) => setContestId(e.target.value)}
                placeholder={t('problems.contestIdPlaceholder')}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
            <button
              type="submit"
              disabled={loadingContest || !activeProfile}
              className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              {loadingContest ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trophy className="w-3.5 h-3.5" />
              )}
              <span>{t('problems.loadContest')}</span>
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold">{t('problems.contestProblems')}</h2>
              <Badge tone="indigo">{Object.keys(contestProblems).length}</Badge>
            </div>

            {Object.keys(contestProblems).length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                {t('common.empty')}
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-zinc-800">
                {Object.entries(contestProblems)
                  .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
                  .map(([indexLetter, p]) => (
                    <div
                      key={indexLetter}
                      className="p-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-zinc-800/40"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-indigo-600/15 border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 font-mono font-bold text-sm flex items-center justify-center shrink-0">
                          {indexLetter}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400 font-semibold">
                              #{p.id}
                            </span>
                            <span className="font-semibold text-sm truncate">{p.name}</span>
                            <AccessBadge accessType={p.accessType} />
                            {p.modified && <Badge tone="amber">{t('problems.modified')}</Badge>}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono mt-0.5">
                            {p.owner} &middot; r{p.revision}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenInStudio(p)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
                        >
                          <span>{t('problems.openProblem')}</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={pullingId === p.id}
                          onClick={() => void handlePullProblem(p)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{t('problems.pullToWorkspace')}</span>
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
