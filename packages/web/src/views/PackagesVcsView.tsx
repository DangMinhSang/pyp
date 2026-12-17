import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Download,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequestArrow,
  Loader2,
  Package,
  Play,
  RefreshCw,
  RotateCcw,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cn, formatTimestamp } from '../lib/utils';
import { Badge, PackageStateBadge } from '../components/Badge';
import { EmptyProblemState } from '../components/EmptyProblemState';
import { Modal } from '../components/Modal';
import type { PolygonPackage } from '../types/polygon';

const CARD_CLS =
  'rounded-lg border border-neutral-200 dark:border-neutral-700/80 bg-white dark:bg-neutral-900';

function sortPackagesDesc(list: PolygonPackage[] | undefined): PolygonPackage[] {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => b.id - a.id);
}

export function PackagesVcsView() {
  const { activeProfile, activeProblemId } = useApp();
  return <PackagesVcsPanel key={JSON.stringify([activeProfile, activeProblemId])} />;
}

function PackagesVcsPanel() {
  const {
    activeProblemId,
    activeProfile,
    activeProblemBundle,
    problemPrefetchState,
    prefetchProblem,
    updateProblemCache: updateCache,
    toast: appToast,
  } = useApp();
  const { t } = useI18n();
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const toast = useMemo(() => ({
    success: (...args: Parameters<typeof appToast.success>) => {
      if (mountedRef.current) appToast.success(...args);
    },
    error: (...args: Parameters<typeof appToast.error>) => {
      if (mountedRef.current) appToast.error(...args);
    },
    warning: (...args: Parameters<typeof appToast.warning>) => {
      if (mountedRef.current) appToast.warning(...args);
    },
  }), [appToast]);
  const updateProblemCache = useCallback<typeof updateCache>((id, patch) => {
    if (mountedRef.current) updateCache(id, patch);
  }, [updateCache]);
  const callPolygon = useCallback(<T,>(method: string, params: Record<string, unknown>) =>
    api.callPolygon<T>(method, params, activeProfile ?? undefined), [activeProfile]);

  const [packages, setPackages] = useState<PolygonPackage[]>(() =>
    sortPackagesDesc(activeProblemBundle?.packages)
  );
  const [loading, setLoading] = useState(false);

  // Build package form
  const [buildFull, setBuildFull] = useState(true);
  const [buildVerify, setBuildVerify] = useState(true);
  const [building, setBuilding] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  // Working copy VCS form
  const [commitMessage, setCommitMessage] = useState('');
  const [minorChanges, setMinorChanges] = useState(false);
  const [vcsBusy, setVcsBusy] = useState<'update' | 'commit' | 'discard' | null>(null);
  const [discardModalOpen, setDiscardModalOpen] = useState(false);

  const loadSeqRef = useRef(0);
  const pendingRef = useRef(new Set<string>());
  const commitDraftRef = useRef({ commitMessage, minorChanges });
  commitDraftRef.current = { commitMessage, minorChanges };
  const fallbackFetchedRef = useRef<number | null>(null);

  const isPrefetchingThis = Boolean(
    problemPrefetchState?.loading && problemPrefetchState.problemId === activeProblemId
  );

  const loadPackages = useCallback(async () => {
    if (!activeProblemId || !mountedRef.current) return;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const res = await callPolygon<PolygonPackage[]>('problem.packages', {
        problemId: activeProblemId,
      });
      if (!mountedRef.current || loadSeqRef.current !== seq) return;
      const sorted = sortPackagesDesc(Array.isArray(res) ? res : []);
      setPackages(sorted);
      updateProblemCache(activeProblemId, { packages: sorted });
    } catch (err) {
      if (mountedRef.current && loadSeqRef.current === seq) toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current && loadSeqRef.current === seq) setLoading(false);
    }
  }, [activeProblemId, callPolygon, toast, updateProblemCache]);

  // Reset on problem change
  useEffect(() => {
    fallbackFetchedRef.current = null;
    if (activeProblemBundle?.packages === undefined) {
      setPackages([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProblemId]);

  // Instant hydration from activeProblemBundle
  useEffect(() => {
    if (activeProblemBundle?.packages !== undefined) {
      setPackages(sortPackagesDesc(activeProblemBundle.packages));
    }
  }, [activeProblemId, activeProblemBundle?.packages]);

  // Fallback fetch ONLY when not cached AND not prefetching
  useEffect(() => {
    if (!activeProblemId || isPrefetchingThis) return;
    if (
      activeProblemBundle?.packages === undefined &&
      fallbackFetchedRef.current !== activeProblemId
    ) {
      fallbackFetchedRef.current = activeProblemId;
      void loadPackages();
    }
  }, [activeProblemId, activeProblemBundle?.packages, isPrefetchingThis, loadPackages]);

  if (!activeProblemId) {
    return <EmptyProblemState />;
  }

  const handleBuildPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pendingRef.current.has('build')) return;
    pendingRef.current.add('build');
    setBuilding(true);
    try {
      await callPolygon('problem.buildPackage', {
        problemId: activeProblemId,
        full: buildFull,
        verify: buildVerify,
      });
      toast.success(t('packages.buildStarted'));
      await loadPackages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      pendingRef.current.delete('build');
      if (mountedRef.current) setBuilding(false);
    }
  };

  const handleDownloadPackage = async (pkg: PolygonPackage) => {
    if (pendingRef.current.has('download')) return;
    pendingRef.current.add('download');
    setDownloadingId(pkg.id);
    try {
      const filename = `problem-${activeProblemId}-pkg-${pkg.id}-${pkg.type}.zip`;
      const res = await api.downloadPolygon(
        'problem.package',
        {
          problemId: activeProblemId,
          packageId: pkg.id,
          type: pkg.type,
        },
        filename,
        activeProfile ?? undefined
      );
      if (res.savedPath) {
        toast.success(`Saved to ${res.savedPath}`);
      } else if (!res.canceled) {
        toast.success(`${t('packages.downloadPackage')}: ${filename}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      pendingRef.current.delete('download');
      if (mountedRef.current) setDownloadingId(null);
    }
  };

  const handleUpdateWorkingCopy = async () => {
    if (pendingRef.current.has('vcs')) return;
    pendingRef.current.add('vcs');
    setVcsBusy('update');
    try {
      await callPolygon('problem.updateWorkingCopy', { problemId: activeProblemId });
      toast.success(t('vcs.updated'));
      if (!mountedRef.current) return;
      void prefetchProblem(activeProblemId, { force: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      pendingRef.current.delete('vcs');
      if (mountedRef.current) setVcsBusy(null);
    }
  };

  const handleCommitChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pendingRef.current.has('vcs')) return;
    pendingRef.current.add('vcs');
    setVcsBusy('commit');
    try {
      await callPolygon('problem.commitChanges', {
        problemId: activeProblemId,
        message: commitMessage.trim() || undefined,
        minorChanges,
      });
      toast.success(t('vcs.committed'));
      if (!mountedRef.current) return;
      if (commitDraftRef.current.commitMessage === commitMessage) setCommitMessage('');
      if (commitDraftRef.current.minorChanges === minorChanges) setMinorChanges(false);
      await loadPackages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      pendingRef.current.delete('vcs');
      if (mountedRef.current) setVcsBusy(null);
    }
  };

  const handleDiscardWorkingCopy = async () => {
    if (pendingRef.current.has('vcs')) return;
    pendingRef.current.add('vcs');
    setVcsBusy('discard');
    try {
      await callPolygon('problem.discardWorkingCopy', { problemId: activeProblemId });
      toast.success(t('vcs.discarded'));
      if (!mountedRef.current) return;
      setDiscardModalOpen(false);
      if (!mountedRef.current) return;
      void prefetchProblem(activeProblemId, { force: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      pendingRef.current.delete('vcs');
      if (mountedRef.current) setVcsBusy(null);
    }
  };

  const hasPackagesData = activeProblemBundle?.packages !== undefined;
  const showPackagesSpinner = !hasPackagesData && (loading || isPrefetchingThis);
  const latestPackage = packages[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-50 flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-md bg-neutral-500/15 text-neutral-600 dark:text-neutral-400 border border-neutral-500/25">
              <Package className="w-5 h-5" />
            </span>
            <span>
              {t('packages.title')} &amp; {t('vcs.title')}
            </span>
          </h1>
          <div className="flex flex-wrap items-center gap-2.5 mt-1.5 text-sm text-neutral-600 dark:text-neutral-300">
            <span className="font-mono font-semibold text-neutral-600 dark:text-neutral-400">
              Problem #{activeProblemId}
            </span>
            <span className="text-neutral-300 dark:text-neutral-600">•</span>
            <span>{t('common.itemsCount', { count: packages.length })}</span>
            {isPrefetchingThis && problemPrefetchState ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-neutral-500/15 border border-neutral-500/30 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>
                  {t('problems.fetchingProblem', {
                    id: activeProblemId,
                    loaded: problemPrefetchState.loadedCount,
                    total: problemPrefetchState.totalCount,
                  })}
                </span>
              </span>
            ) : hasPackagesData && !loading ? (
              <Badge tone="emerald">
                <Zap className="w-3 h-3" />
                {t('problems.cachedReady')}
              </Badge>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadPackages()}
          className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={cn('w-4 h-4', (loading || isPrefetchingThis) && 'animate-spin')} />
          <span>{t('common.refresh')}</span>
        </button>
      </div>

      {/* Side-by-Side Top Section: VCS Actions (Left) + Package Builder (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Working Copy VCS Panel */}
        <div className={cn(CARD_CLS, 'xl:col-span-7 p-6 space-y-5 flex flex-col')}>
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2.5">
              <GitBranch className="w-5 h-5 text-emerald-500" />
              <span>{t('vcs.title')}</span>
            </h2>
          </div>

          {/* Commit Changes Card (Emerald) */}
          <form
            onSubmit={handleCommitChanges}
            className="rounded-md border border-emerald-500/35 bg-emerald-500/[0.06] dark:bg-emerald-500/[0.08] p-4 space-y-3.5"
          >
            <div className="text-sm font-semibold flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
              <GitCommitHorizontal className="w-4 h-4" />
              <span>{t('vcs.commitChanges')}</span>
            </div>
            <textarea
              rows={3}
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder={t('vcs.commitMessagePlaceholder')}
              className="w-full px-3.5 py-2.5 text-sm leading-relaxed rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 transition-colors"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2.5 text-sm text-neutral-700 dark:text-neutral-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={minorChanges}
                  onChange={(e) => setMinorChanges(e.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 text-emerald-600"
                />
                <span>{t('vcs.minorChanges')}</span>
              </label>
              <button
                type="submit"
                disabled={vcsBusy !== null}
                className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-md bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 transition-colors"
              >
                {vcsBusy === 'commit' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <GitCommitHorizontal className="w-4 h-4" />
                )}
                <span>{t('vcs.commitChanges')}</span>
              </button>
            </div>
          </form>

          {/* Update (Sky) & Discard (Rose) Side-by-Side */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1">
            {/* Update Working Copy */}
            <div className="rounded-md border border-sky-500/35 bg-sky-500/[0.06] dark:bg-sky-500/[0.08] p-4 flex flex-col justify-between gap-4">
              <div>
                <div className="text-sm font-semibold flex items-center gap-2 text-sky-700 dark:text-sky-300">
                  <GitPullRequestArrow className="w-4 h-4" />
                  <span>{t('vcs.updateWorkingCopy')}</span>
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-1.5 leading-relaxed">
                  {t('vcs.updateDescription')}
                </p>
              </div>
              <button
                type="button"
                disabled={vcsBusy !== null}
                onClick={() => void handleUpdateWorkingCopy()}
                className="w-full inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-semibold rounded-md bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50 transition-colors"
              >
                {vcsBusy === 'update' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <GitPullRequestArrow className="w-4 h-4" />
                )}
                <span>{t('vcs.updateWorkingCopy')}</span>
              </button>
            </div>

            {/* Discard Working Copy */}
            <div className="rounded-md border border-rose-500/35 bg-rose-500/[0.06] dark:bg-rose-500/[0.08] p-4 flex flex-col justify-between gap-4">
              <div>
                <div className="text-sm font-semibold flex items-center gap-2 text-rose-700 dark:text-rose-300">
                  <RotateCcw className="w-4 h-4" />
                  <span>{t('vcs.discardWorkingCopy')}</span>
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-1.5 leading-relaxed">
                  {t('vcs.discardDescription')}
                </p>
              </div>
              <button
                type="button"
                disabled={vcsBusy !== null}
                onClick={() => setDiscardModalOpen(true)}
                className="w-full inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-semibold rounded-md bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{t('vcs.discardWorkingCopy')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Build Package Panel */}
        <form
          onSubmit={handleBuildPackage}
          className={cn(CARD_CLS, 'xl:col-span-5 p-6 flex flex-col justify-between gap-5')}
        >
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2.5">
                <Archive className="w-5 h-5 text-neutral-500" />
                <span>{t('packages.buildPackage')}</span>
              </h2>
              <Badge tone="neutral">
                {buildFull ? t('packages.full') : t('packages.standard')}
              </Badge>
            </div>

            {/* Package Type Segmented Toggle */}
            <div className="space-y-2">
              <div className="text-sm font-medium text-neutral-700 dark:text-neutral-200">
                {t('packages.type')}
              </div>
              <div className="grid grid-cols-2 gap-1.5 rounded-md border border-neutral-200 dark:border-neutral-700/80 bg-neutral-100 dark:bg-neutral-950 p-1">
                <button
                  type="button"
                  onClick={() => setBuildFull(false)}
                  className={cn(
                    'py-2.5 px-3 rounded-lg text-sm font-semibold transition-colors',
                    !buildFull
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                      : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                  )}
                >
                  {t('packages.standard')}
                </button>
                <button
                  type="button"
                  onClick={() => setBuildFull(true)}
                  className={cn(
                    'py-2.5 px-3 rounded-lg text-sm font-semibold transition-colors',
                    buildFull
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                      : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                  )}
                >
                  {t('packages.full')}
                </button>
              </div>
            </div>

            {/* Verify Option */}
            <label className="flex items-start gap-3 p-4 rounded-md border border-neutral-200 dark:border-neutral-700/80 bg-neutral-50 dark:bg-neutral-950/70 hover:border-neutral-400/60 cursor-pointer transition-colors">
              <input
                type="checkbox"
                checked={buildVerify}
                onChange={(e) => setBuildVerify(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 text-neutral-600"
              />
              <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200 leading-relaxed">
                {t('packages.verify')}
              </span>
            </label>

            {/* Latest Package Quick Status */}
            {latestPackage && (
              <div className="p-4 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-950/60 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    {t('problems.latestPackage')}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-sm font-semibold text-neutral-600 dark:text-neutral-400">
                      #{latestPackage.id}
                    </span>
                    <span className="font-mono text-xs text-neutral-600 dark:text-neutral-300">
                      r{latestPackage.revision}
                    </span>
                    <PackageStateBadge state={latestPackage.state} />
                  </div>
                </div>
                {latestPackage.state === 'READY' && (
                  <button
                    type="button"
                    disabled={downloadingId === latestPackage.id}
                    onClick={() => void handleDownloadPackage(latestPackage)}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 transition-colors"
                  >
                    {downloadingId === latestPackage.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>{t('packages.downloadPackage')}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={building}
            className="w-full inline-flex items-center justify-center gap-2 h-11 px-5 text-sm font-semibold rounded-md bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-neutral-100 dark:hover:bg-white dark:text-neutral-950 disabled:opacity-50 transition-colors"
          >
            {building ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            <span>{building ? t('packages.building') : t('packages.buildPackage')}</span>
          </button>
        </form>
      </div>

      {/* Packages Table / Animated Spinner */}
      <div className={cn(CARD_CLS, 'overflow-hidden')}>
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Package className="w-5 h-5 text-neutral-500" />
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              {t('packages.title')}
            </h2>
            <Badge tone="neutral">{packages.length}</Badge>
          </div>
        </div>

        {showPackagesSpinner ? (
          <div className="py-16 px-6 flex flex-col items-center justify-center gap-4 text-center">
            <div className="relative flex items-center justify-center w-14 h-14">
              <Loader2 className="w-6 h-6 text-neutral-500 animate-spin" />
            </div>
            <div className="space-y-1">
              <div className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                {isPrefetchingThis && problemPrefetchState
                  ? t('problems.fetchingProblem', {
                      id: activeProblemId,
                      loaded: problemPrefetchState.loadedCount,
                      total: problemPrefetchState.totalCount,
                    })
                  : t('common.fetching')}
              </div>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 font-mono">
                Problem #{activeProblemId}
              </p>
            </div>
            {isPrefetchingThis && problemPrefetchState && problemPrefetchState.totalCount > 0 && (
              <div className="w-full max-w-xs h-2 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                <div
                  className="h-full bg-neutral-500 transition-all duration-300 rounded-full"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (problemPrefetchState.loadedCount / problemPrefetchState.totalCount) * 100
                      )
                    )}%`,
                  }}
                />
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-700/80 bg-neutral-50 dark:bg-neutral-800/70 text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
                  <th className="py-3.5 px-4">{t('packages.packageId')}</th>
                  <th className="py-3.5 px-4">{t('packages.type')}</th>
                  <th className="py-3.5 px-4">{t('packages.revision')}</th>
                  <th className="py-3.5 px-4">{t('packages.state')}</th>
                  <th className="py-3.5 px-4">{t('packages.creationTime')}</th>
                  <th className="py-3.5 px-4">{t('packages.comment')}</th>
                  <th className="py-3.5 px-4 text-right">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {packages.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-14 text-center text-sm text-neutral-500 dark:text-neutral-400"
                    >
                      {t('packages.noPackages')}
                    </td>
                  </tr>
                ) : (
                  packages.map((pkg) => (
                    <tr
                      key={pkg.id}
                      className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/60 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-mono font-semibold text-neutral-600 dark:text-neutral-400">
                        #{pkg.id}
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge tone="neutral">{pkg.type}</Badge>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-medium text-neutral-800 dark:text-neutral-200">
                        r{pkg.revision}
                      </td>
                      <td className="py-3.5 px-4">
                        <PackageStateBadge state={pkg.state} />
                      </td>
                      <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300">
                        {formatTimestamp(pkg.creationTimeSeconds)}
                      </td>
                      <td className="py-3.5 px-4 text-neutral-600 dark:text-neutral-300 max-w-xs truncate">
                        {pkg.comment || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          disabled={pkg.state !== 'READY' || downloadingId === pkg.id}
                          onClick={() => void handleDownloadPackage(pkg)}
                          className="inline-flex items-center gap-2 h-9 px-4 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40 transition-colors"
                        >
                          {downloadingId === pkg.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Download className="w-4 h-4" />
                          )}
                          <span>{t('packages.downloadPackage')}</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Discard Confirmation Modal */}
      <Modal
        open={discardModalOpen}
        onClose={() => setDiscardModalOpen(false)}
        title={t('vcs.discardWorkingCopy')}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDiscardModalOpen(false)}
              className="h-10 px-4 text-sm font-medium rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={vcsBusy === 'discard'}
              onClick={() => void handleDiscardWorkingCopy()}
              className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-md bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50 transition-colors"
            >
              {vcsBusy === 'discard' && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{t('vcs.discardWorkingCopy')}</span>
            </button>
          </>
        }
      >
        <div className="flex items-start gap-3.5">
          <div className="p-2 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-200">
            {t('vcs.discardConfirm', { problemId: activeProblemId })}
          </p>
        </div>
      </Modal>
    </div>
  );
}
