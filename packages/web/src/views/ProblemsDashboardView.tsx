import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CloudDownload,
  Download,
  ExternalLink,
  FileEdit,
  FolderGit2,
  FolderOpen,
  Hash,
  KeyRound,
  LayoutGrid,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Star,
  Trophy,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import { AccessBadge, Badge } from '../components/Badge';
import { DualRingSpinner, FetchingCard } from '../components/Spinner';
import type { PolygonProblem } from '../types/polygon';

export function ProblemsDashboardView() {
  const {
    activeProfile,
    activeProblemId,
    selectProblem,
    setActiveTab,
    workspaceDir,
    problemsList,
    problemsLoading,
    showDeletedProblems,
    setShowDeletedProblems,
    refreshProblems,
    problemCache,
    problemPrefetchState,
    prefetchAllState,
    prefetchAllProblems,
    cancelPrefetchAll,
    toast,
  } = useApp();
  const { t } = useI18n();

  const [subTab, setSubTab] = useState<'problems' | 'contests'>('problems');

  // Local filter inputs
  const [query, setQuery] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [accessFilter, setAccessFilter] = useState<string>('ALL');
  const [openById, setOpenById] = useState('');
  const [pullingId, setPullingId] = useState<number | null>(null);

  // Contests tab state
  const [contestId, setContestId] = useState('');
  const [contestProblems, setContestProblems] = useState<Record<string, PolygonProblem>>({});
  const [loadingContest, setLoadingContest] = useState(false);

  const stats = useMemo(() => {
    const total = problemsList.length;
    const writable = problemsList.filter((p) => {
      const a = (p.accessType || '').toUpperCase();
      return a === 'OWNER' || a === 'WRITE';
    }).length;
    const cachedCount = problemsList.filter((p) => Boolean(problemCache[p.id])).length;
    const modified = problemsList.filter((p) => p.modified).length;
    return { total, writable, cachedCount, modified };
  }, [problemsList, problemCache]);

  const filteredProblems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const o = ownerFilter.trim().toLowerCase();
    return problemsList.filter((p) => {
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
  }, [problemsList, query, ownerFilter, accessFilter]);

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

  const prefetchPct =
    prefetchAllState.total > 0
      ? Math.min(100, Math.round((prefetchAllState.done / prefetchAllState.total) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Page Header & Segmented Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5 text-slate-900 dark:text-white">
            <LayoutGrid className="w-6 h-6 text-indigo-500" />
            {t('problems.title')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
            {t('app.tagline')}
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 shadow-sm dark:shadow-none">
          <button
            type="button"
            onClick={() => setSubTab('problems')}
            className={cn(
              'inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors',
              subTab === 'problems'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <FolderOpen className="w-4 h-4" />
            <span>{t('problems.list')}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('contests')}
            className={cn(
              'inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors',
              subTab === 'contests'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <Trophy className="w-4 h-4" />
            <span>{t('nav.contests')}</span>
          </button>
        </div>
      </div>

      {/* Friendly 3-Step Onboarding Banner when Not Connected */}
      {!activeProfile && (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-500/35 bg-gradient-to-br from-indigo-50 via-white to-emerald-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/50 p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {t('auth.noProfile')}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  {t('auth.addFirstProfile')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition-colors"
              >
                <KeyRound className="w-4 h-4" />
                <span>{t('auth.addProfile')}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('workspace')}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition-colors"
              >
                <FolderGit2 className="w-4 h-4 text-emerald-500" />
                <span>{t('nav.workspace')}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="p-4 rounded-xl bg-white/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 mb-1.5">
                <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">
                  1
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  {t('auth.title')}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {t('auth.howToGetKeys')}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 mb-1.5">
                <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center">
                  2
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  {t('statements.title')}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {t('statements.utf8Notice')}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white/90 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 mb-1.5">
                <span className="w-6 h-6 rounded-full bg-sky-600 text-white text-xs font-bold flex items-center justify-center">
                  3
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  {t('workspace.pushToPolygon')}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {t('workspace.pullFromPolygon')} &amp; {t('workspace.pushToPolygon')}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* KPI Stat Strip + Quick Open by ID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 shadow-sm dark:shadow-none flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            {problemsLoading ? <DualRingSpinner size="sm" /> : <FolderOpen className="w-5 h-5" />}
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('problems.list')}
            </div>
            <div className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-0.5">
              {stats.total}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 shadow-sm dark:shadow-none flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('problems.accessOwner')} / {t('problems.accessWrite')}
            </div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-bold font-mono text-slate-900 dark:text-white">
                {stats.writable}
              </span>
              {stats.cachedCount > 0 && (
                <Badge tone="emerald">
                  <Zap className="w-3 h-3" />
                  {stats.cachedCount} {t.raw('problems.cachedReady')}
                </Badge>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 shadow-sm dark:shadow-none flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <FileEdit className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {t('problems.modified')}
            </div>
            <div className="text-2xl font-bold font-mono text-slate-900 dark:text-white mt-0.5">
              {stats.modified}
            </div>
          </div>
        </div>

        <form
          onSubmit={handleQuickOpenById}
          className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 shadow-sm dark:shadow-none flex flex-col justify-between gap-2"
        >
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            <Hash className="w-3.5 h-3.5 text-indigo-500" />
            <span>{t('problems.openById')}</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              value={openById}
              onChange={(e) => setOpenById(e.target.value)}
              placeholder="e.g. 123456"
              className="flex-1 min-w-0 h-9 px-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            <button
              type="submit"
              className="h-9 px-3.5 text-sm font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors shrink-0"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>

      {subTab === 'problems' ? (
        <div className="space-y-4">
          {/* Spacious Filters & Prefetch All Toolbar */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 shadow-sm dark:shadow-none space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('problems.filterByName')}
                  className="w-full h-10 pl-10 pr-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500"
                />
              </div>

              <input
                type="text"
                value={ownerFilter}
                onChange={(e) => setOwnerFilter(e.target.value)}
                placeholder={t('problems.filterByOwner')}
                className="w-40 h-10 px-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />

              <select
                value={accessFilter}
                onChange={(e) => setAccessFilter(e.target.value)}
                className="h-10 px-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              >
                <option value="ALL">
                  {t('common.all')} ({t('problems.accessType')})
                </option>
                <option value="OWNER">{t('problems.accessOwner')}</option>
                <option value="WRITE">{t('problems.accessWrite')}</option>
                <option value="READ">{t('problems.accessRead')}</option>
              </select>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer px-1">
                <input
                  type="checkbox"
                  checked={showDeletedProblems}
                  onChange={(e) => setShowDeletedProblems(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-indigo-600"
                />
                <span>{t('problems.showDeleted')}</span>
              </label>

              <button
                type="button"
                disabled={problemsLoading || !activeProfile}
                onClick={() => void refreshProblems()}
                className="inline-flex items-center gap-2 h-10 px-3.5 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={cn('w-4 h-4', problemsLoading && 'animate-spin')} />
                <span>{t('common.refresh')}</span>
              </button>

              {/* Prominent Prefetch All / Stop Button */}
              {prefetchAllState.running ? (
                <button
                  type="button"
                  onClick={cancelPrefetchAll}
                  className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl bg-rose-600 hover:bg-rose-500 text-white shadow-sm transition-colors"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>{t.raw('problems.prefetchStop')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!activeProfile || filteredProblems.length === 0 || problemsLoading}
                  onClick={() => void prefetchAllProblems(filteredProblems)}
                  className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 hover:from-indigo-500 hover:to-emerald-500 text-white shadow-sm disabled:opacity-50 transition-all"
                >
                  <CloudDownload className="w-4 h-4" />
                  <span>{t.raw('problems.prefetchAll')}</span>
                </button>
              )}
            </div>

            {/* Live Prefetch All Progress Strip */}
            {prefetchAllState.running && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
                <DualRingSpinner size="sm" />
                <span className="text-sm font-semibold text-indigo-700 dark:text-indigo-300">
                  {t.raw('problems.prefetchingAll', {
                    done: prefetchAllState.done,
                    total: prefetchAllState.total,
                  })}
                </span>
                {prefetchAllState.currentProblemId && (
                  <Badge tone="indigo" className="font-mono">
                    #{prefetchAllState.currentProblemId}
                  </Badge>
                )}
                <div className="flex-1 min-w-[160px] h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-300"
                    style={{ width: `${prefetchPct}%` }}
                  />
                </div>
                <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
                  {prefetchPct}%
                </span>
              </div>
            )}
          </div>

          {/* Initial Full Loading Spinner Card when fetching problems.list */}
          {problemsLoading && problemsList.length === 0 ? (
            <FetchingCard
              title={t.raw('problems.fetchingList')}
              subtitle={t.raw('common.fetching')}
            />
          ) : (
            /* Spacious Readable Problems Table */
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-sm dark:shadow-none overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      <th className="py-3.5 px-4 font-semibold">{t('problems.problemId')}</th>
                      <th className="py-3.5 px-4 font-semibold">{t('problems.name')}</th>
                      <th className="py-3.5 px-4 font-semibold">{t('problems.owner')}</th>
                      <th className="py-3.5 px-4 font-semibold">{t('problems.accessType')}</th>
                      <th className="py-3.5 px-4 font-semibold">{t('problems.revision')}</th>
                      <th className="py-3.5 px-4 font-semibold">{t('common.status')}</th>
                      <th className="py-3.5 px-4 font-semibold text-right">{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredProblems.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-14 text-center text-slate-500 dark:text-slate-400">
                          {t('problems.noProblems')}
                        </td>
                      </tr>
                    ) : (
                      filteredProblems.map((p) => {
                        const selected = activeProblemId === p.id;
                        const isPulling = pullingId === p.id;
                        const isCached = Boolean(problemCache[p.id]);
                        const isFetchingThis =
                          (prefetchAllState.running &&
                            prefetchAllState.currentProblemId === p.id) ||
                          (problemPrefetchState?.loading &&
                            problemPrefetchState.problemId === p.id);

                        return (
                          <tr
                            key={p.id}
                            className={cn(
                              'hover:bg-indigo-50/50 dark:hover:bg-slate-800/60 transition-colors',
                              selected && 'bg-indigo-50/70 dark:bg-indigo-500/10',
                              p.deleted && 'opacity-65'
                            )}
                          >
                            <td className="py-3.5 px-4 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                              <div className="flex items-center gap-2">
                                {p.favourite && (
                                  <Star className="w-4 h-4 text-amber-400 fill-amber-400 shrink-0" />
                                )}
                                <span>#{p.id}</span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="truncate max-w-[280px]">{p.name}</span>
                                {p.deleted && <Badge tone="rose">{t('problems.deleted')}</Badge>}
                                {isFetchingThis ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-300">
                                    <DualRingSpinner size="sm" />
                                    <span>{t.raw('common.fetching')}</span>
                                  </span>
                                ) : isCached ? (
                                  <Badge tone="emerald">
                                    <Zap className="w-3 h-3" />
                                    <span>{t.raw('problems.cachedReady')}</span>
                                  </Badge>
                                ) : null}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 font-mono">
                              {p.owner}
                            </td>
                            <td className="py-3.5 px-4">
                              <AccessBadge accessType={p.accessType} />
                            </td>
                            <td className="py-3.5 px-4 font-mono text-slate-700 dark:text-slate-300">
                              <span>r{p.revision}</span>
                              {p.latestPackage ? (
                                <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                                  (pkg {p.latestPackage})
                                </span>
                              ) : null}
                            </td>
                            <td className="py-3.5 px-4">
                              {p.modified ? (
                                <Badge tone="amber">{t('problems.modified')}</Badge>
                              ) : (
                                <Badge tone="emerald">{t('problems.unmodified')}</Badge>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleOpenInStudio(p)}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
                                >
                                  <span>{t('problems.openProblem')}</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isPulling}
                                  onClick={() => void handlePullProblem(p)}
                                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-50 transition-colors"
                                >
                                  {isPulling ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Download className="w-3.5 h-3.5 text-emerald-500" />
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
                <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center justify-between">
                  <span>{t('common.itemsCount', { count: filteredProblems.length })}</span>
                  {problemsLoading && (
                    <span className="inline-flex items-center gap-2 text-indigo-600 dark:text-indigo-300">
                      <DualRingSpinner size="sm" />
                      <span>{t.raw('problems.fetchingList')}</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* Contests Tab */
        <div className="space-y-5">
          <form
            onSubmit={handleLoadContest}
            className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-5 shadow-sm dark:shadow-none flex flex-wrap items-end gap-3.5"
          >
            <div className="flex-1 min-w-[240px]">
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                {t('problems.contestId')}
              </label>
              <input
                type="number"
                min={1}
                value={contestId}
                onChange={(e) => setContestId(e.target.value)}
                placeholder={t('problems.contestIdPlaceholder')}
                className="w-full h-10 px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
            <button
              type="submit"
              disabled={loadingContest || !activeProfile}
              className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 transition-colors"
            >
              {loadingContest ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trophy className="w-4 h-4" />
              )}
              <span>{t('problems.loadContest')}</span>
            </button>
          </form>

          {loadingContest ? (
            <FetchingCard title={t.raw('common.fetching')} />
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-sm dark:shadow-none overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  {t('problems.contestProblems')}
                </h2>
                <Badge tone="indigo">{Object.keys(contestProblems).length}</Badge>
              </div>

              {Object.keys(contestProblems).length === 0 ? (
                <div className="p-14 text-center text-sm text-slate-500 dark:text-slate-400">
                  {t('common.empty')}
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {Object.entries(contestProblems)
                    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
                    .map(([indexLetter, p]) => (
                      <div
                        key={indexLetter}
                        className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-indigo-50/40 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-11 h-11 rounded-xl bg-indigo-500/15 border border-indigo-500/35 text-indigo-700 dark:text-indigo-300 font-mono font-bold text-base flex items-center justify-center shrink-0">
                            {indexLetter}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2.5 flex-wrap">
                              <span className="font-mono text-sm text-indigo-600 dark:text-indigo-400 font-bold">
                                #{p.id}
                              </span>
                              <span className="font-semibold text-base text-slate-900 dark:text-white truncate">
                                {p.name}
                              </span>
                              <AccessBadge accessType={p.accessType} />
                              {problemCache[p.id] && (
                                <Badge tone="emerald">
                                  <Zap className="w-3 h-3" />
                                  {t.raw('problems.cachedReady')}
                                </Badge>
                              )}
                              {p.modified && <Badge tone="amber">{t('problems.modified')}</Badge>}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-1">
                              {p.owner} &middot; r{p.revision}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenInStudio(p)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white"
                          >
                            <span>{t('problems.openProblem')}</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={pullingId === p.id}
                            onClick={() => void handlePullProblem(p)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            <Download className="w-4 h-4 text-emerald-500" />
                            <span>{t('problems.pullToWorkspace')}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
