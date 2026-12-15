import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequestArrow,
  Loader2,
  Package,
  Play,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cn, formatTimestamp } from '../lib/utils';
import { Badge, PackageStateBadge } from '../components/Badge';
import { EmptyProblemState } from '../components/EmptyProblemState';
import { Modal } from '../components/Modal';
import type { PolygonPackage } from '../types/polygon';

export function PackagesVcsView() {
  const { activeProblemId, toast } = useApp();
  const { t } = useI18n();

  const [packages, setPackages] = useState<PolygonPackage[]>([]);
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

  const loadPackages = useCallback(async () => {
    if (!activeProblemId) return;
    setLoading(true);
    try {
      const res = await api.callPolygon<PolygonPackage[]>('problem.packages', {
        problemId: activeProblemId,
      });
      const list = Array.isArray(res) ? res : [];
      setPackages(list.sort((a, b) => b.id - a.id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [activeProblemId, toast]);

  useEffect(() => {
    if (activeProblemId) void loadPackages();
  }, [activeProblemId, loadPackages]);

  if (!activeProblemId) {
    return <EmptyProblemState />;
  }

  const handleBuildPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    setBuilding(true);
    try {
      await api.callPolygon('problem.buildPackage', {
        problemId: activeProblemId,
        full: buildFull,
        verify: buildVerify,
      });
      toast.success(t('packages.buildStarted'));
      await loadPackages();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBuilding(false);
    }
  };

  const handleDownloadPackage = async (pkg: PolygonPackage) => {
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
        filename
      );
      if (res.savedPath) {
        toast.success(`Saved to ${res.savedPath}`);
      } else if (!res.canceled) {
        toast.success(`${t('packages.downloadPackage')}: ${filename}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleUpdateWorkingCopy = async () => {
    setVcsBusy('update');
    try {
      await api.callPolygon('problem.updateWorkingCopy', { problemId: activeProblemId });
      toast.success(t('vcs.updated'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setVcsBusy(null);
    }
  };

  const handleCommitChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    setVcsBusy('commit');
    try {
      await api.callPolygon('problem.commitChanges', {
        problemId: activeProblemId,
        message: commitMessage.trim() || undefined,
        minorChanges,
      });
      toast.success(t('vcs.committed'));
      setCommitMessage('');
      setMinorChanges(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setVcsBusy(null);
    }
  };

  const handleDiscardWorkingCopy = async () => {
    setVcsBusy('discard');
    try {
      await api.callPolygon('problem.discardWorkingCopy', { problemId: activeProblemId });
      toast.success(t('vcs.discarded'));
      setDiscardModalOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setVcsBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Package className="w-5 h-5 text-indigo-500" />
            {t('packages.title')} &amp; {t('vcs.title')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 font-mono">
            Problem #{activeProblemId}
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadPackages()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800"
        >
          <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
          <span>{t('common.refresh')}</span>
        </button>
      </div>

      {/* Working Copy VCS Section */}
      <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-4">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-emerald-500" />
          {t('vcs.title')}
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Update Working Copy */}
          <div className="lg:col-span-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/50 p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="text-xs font-semibold flex items-center gap-1.5 text-sky-600 dark:text-sky-400">
                <GitPullRequestArrow className="w-4 h-4" />
                <span>{t('vcs.updateWorkingCopy')}</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                {t('vcs.updateDescription')}
              </p>
            </div>
            <button
              type="button"
              disabled={vcsBusy !== null}
              onClick={() => void handleUpdateWorkingCopy()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50"
            >
              {vcsBusy === 'update' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <GitPullRequestArrow className="w-3.5 h-3.5" />
              )}
              <span>{t('vcs.updateWorkingCopy')}</span>
            </button>
          </div>

          {/* Commit Changes */}
          <form
            onSubmit={handleCommitChanges}
            className="lg:col-span-6 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.04] p-4 space-y-3"
          >
            <div className="text-xs font-semibold flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <GitCommitHorizontal className="w-4 h-4" />
              <span>{t('vcs.commitChanges')}</span>
            </div>
            <textarea
              rows={2}
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder={t('vcs.commitMessagePlaceholder')}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={minorChanges}
                  onChange={(e) => setMinorChanges(e.target.checked)}
                  className="rounded text-emerald-600"
                />
                <span>{t('vcs.minorChanges')}</span>
              </label>
              <button
                type="submit"
                disabled={vcsBusy !== null}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
              >
                {vcsBusy === 'commit' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <GitCommitHorizontal className="w-3.5 h-3.5" />
                )}
                <span>{t('vcs.commitChanges')}</span>
              </button>
            </div>
          </form>

          {/* Discard Working Copy */}
          <div className="lg:col-span-3 rounded-lg border border-rose-500/30 bg-rose-500/[0.04] p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="text-xs font-semibold flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                <RotateCcw className="w-4 h-4" />
                <span>{t('vcs.discardWorkingCopy')}</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
                {t('vcs.discardDescription')}
              </p>
            </div>
            <button
              type="button"
              disabled={vcsBusy !== null}
              onClick={() => setDiscardModalOpen(true)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('vcs.discardWorkingCopy')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Build Package Bar */}
      <form
        onSubmit={handleBuildPackage}
        className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 flex flex-wrap items-center justify-between gap-4"
      >
        <div className="flex flex-wrap items-center gap-4">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-100/80 dark:bg-zinc-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setBuildFull(false)}
              className={cn(
                'px-3 py-1.5 rounded-md font-medium transition-colors',
                !buildFull ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-zinc-400'
              )}
            >
              {t('packages.standard')}
            </button>
            <button
              type="button"
              onClick={() => setBuildFull(true)}
              className={cn(
                'px-3 py-1.5 rounded-md font-medium transition-colors',
                buildFull ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-zinc-400'
              )}
            >
              {t('packages.full')}
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={buildVerify}
              onChange={(e) => setBuildVerify(e.target.checked)}
              className="rounded text-indigo-600"
            />
            <span>{t('packages.verify')}</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={building}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
        >
          {building ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Play className="w-3.5 h-3.5" />
          )}
          <span>{building ? t('packages.building') : t('packages.buildPackage')}</span>
        </button>
      </form>

      {/* Packages Table */}
      <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/60 text-[11px] uppercase text-slate-500">
                <th className="py-2.5 px-3">{t('packages.packageId')}</th>
                <th className="py-2.5 px-3">{t('packages.type')}</th>
                <th className="py-2.5 px-3">{t('packages.revision')}</th>
                <th className="py-2.5 px-3">{t('packages.state')}</th>
                <th className="py-2.5 px-3">{t('packages.creationTime')}</th>
                <th className="py-2.5 px-3">{t('packages.comment')}</th>
                <th className="py-2.5 px-3 text-right">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-zinc-800/80">
              {packages.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    {t('packages.noPackages')}
                  </td>
                </tr>
              ) : (
                packages.map((pkg) => (
                  <tr key={pkg.id} className="hover:bg-slate-50 dark:hover:bg-zinc-800/40">
                    <td className="py-2.5 px-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      #{pkg.id}
                    </td>
                    <td className="py-2.5 px-3">
                      <Badge tone="indigo">{pkg.type}</Badge>
                    </td>
                    <td className="py-2.5 px-3 font-mono">r{pkg.revision}</td>
                    <td className="py-2.5 px-3">
                      <PackageStateBadge state={pkg.state} />
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">
                      {formatTimestamp(pkg.creationTimeSeconds)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-zinc-400 max-w-xs truncate">
                      {pkg.comment || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        disabled={pkg.state !== 'READY' || downloadingId === pkg.id}
                        onClick={() => void handleDownloadPackage(pkg)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold rounded-md bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-40"
                      >
                        {downloadingId === pkg.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Download className="w-3 h-3" />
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
      </div>

      {/* Discard Confirmation Modal */}
      <Modal
        open={discardModalOpen}
        onClose={() => setDiscardModalOpen(false)}
        title={t('vcs.discardWorkingCopy')}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDiscardModalOpen(false)}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={vcsBusy === 'discard'}
              onClick={() => void handleDiscardWorkingCopy()}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
            >
              {t('vcs.discardWorkingCopy')}
            </button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
          <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
            {t('vcs.discardConfirm', { problemId: activeProblemId })}
          </p>
        </div>
      </Modal>
    </div>
  );
}
