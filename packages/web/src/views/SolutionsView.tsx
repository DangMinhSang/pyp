import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Download,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Tags,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import {
  cn,
  COMMON_SOURCE_TYPES,
  formatBytes,
  formatTimestamp,
  SOLUTION_TAGS,
} from '../lib/utils';
import { Badge, SolutionTagBadge } from '../components/Badge';
import { CodeEditor } from '../components/CodeEditor';
import { EmptyProblemState } from '../components/EmptyProblemState';
import { Modal } from '../components/Modal';
import type { PolygonSolution, SolutionTag } from '../types/polygon';

const CARD_CLS =
  'rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-sm dark:shadow-none';
const INPUT_CLS =
  'w-full h-10 px-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-colors';

export function SolutionsView() {
  const {
    activeProblemId,
    activeProblemBundle,
    problemPrefetchState,
    updateProblemCache,
    toast,
  } = useApp();
  const { t } = useI18n();

  const [solutions, setSolutions] = useState<PolygonSolution[]>(
    () => activeProblemBundle?.solutions ?? []
  );
  const [loading, setLoading] = useState(false);
  const [tagFilter, setTagFilter] = useState<string>('ALL');

  // Add / Edit Solution modal
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'upload'>('create');
  const [solName, setSolName] = useState('');
  const [solTag, setSolTag] = useState<SolutionTag>('OK');
  const [solSourceType, setSolSourceType] = useState('cpp.g++17');
  const [solCode, setSolCode] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [loadingCode, setLoadingCode] = useState(false);
  const [savingSol, setSavingSol] = useState(false);

  // Extra tags modal
  const [extraModalSol, setExtraModalSol] = useState<PolygonSolution | null>(null);
  const [extraScope, setExtraScope] = useState<'testset' | 'testGroup'>('testGroup');
  const [extraScopeValue, setExtraScopeValue] = useState('');
  const [extraTag, setExtraTag] = useState<SolutionTag>('OK');
  const [savingExtra, setSavingExtra] = useState(false);

  const fallbackFetchedRef = useRef<number | null>(null);

  const isPrefetchingThis = Boolean(
    problemPrefetchState?.loading && problemPrefetchState.problemId === activeProblemId
  );

  const loadSolutions = useCallback(async () => {
    if (!activeProblemId) return;
    setLoading(true);
    try {
      const res = await api.callPolygon<PolygonSolution[]>('problem.solutions', {
        problemId: activeProblemId,
      });
      const list = Array.isArray(res) ? res : [];
      setSolutions(list);
      updateProblemCache(activeProblemId, { solutions: list });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [activeProblemId, toast, updateProblemCache]);

  // Reset on problem change
  useEffect(() => {
    fallbackFetchedRef.current = null;
    setTagFilter('ALL');
    if (activeProblemBundle?.solutions === undefined) {
      setSolutions([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProblemId]);

  // Instant hydration from activeProblemBundle
  useEffect(() => {
    if (activeProblemBundle?.solutions !== undefined) {
      setSolutions(activeProblemBundle.solutions);
    }
  }, [activeProblemId, activeProblemBundle?.solutions]);

  // Fallback individual fetch ONLY when not cached AND not prefetching
  useEffect(() => {
    if (!activeProblemId || isPrefetchingThis) return;
    if (
      activeProblemBundle?.solutions === undefined &&
      fallbackFetchedRef.current !== activeProblemId
    ) {
      fallbackFetchedRef.current = activeProblemId;
      void loadSolutions();
    }
  }, [activeProblemId, activeProblemBundle?.solutions, isPrefetchingThis, loadSolutions]);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const sol of solutions) {
      counts.set(sol.tag, (counts.get(sol.tag) ?? 0) + 1);
    }
    return counts;
  }, [solutions]);

  const filteredSolutions = useMemo(() => {
    if (tagFilter === 'ALL') return solutions;
    return solutions.filter((s) => s.tag === tagFilter);
  }, [solutions, tagFilter]);

  const mainSolution = useMemo(
    () => solutions.find((s) => s.tag === 'MA'),
    [solutions]
  );

  if (!activeProblemId) {
    return <EmptyProblemState />;
  }

  const openAddSolution = (mode: 'create' | 'upload') => {
    setModalMode(mode);
    setSolName('');
    setSolTag('OK');
    setSolSourceType('cpp.g++17');
    setSolCode('');
    setUploadFile(null);
    setModalOpen(true);
  };

  const openEditSolution = async (sol: PolygonSolution) => {
    setModalMode('edit');
    setSolName(sol.name);
    setSolTag(sol.tag);
    setSolSourceType(sol.sourceType || '');
    setSolCode('');
    setModalOpen(true);
    setLoadingCode(true);
    try {
      const code = await api.callPolygon<string>('problem.viewSolution', {
        problemId: activeProblemId,
        name: sol.name,
      });
      setSolCode(typeof code === 'string' ? code : String(code ?? ''));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingCode(false);
    }
  };

  const handleSaveSolution = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetName = solName.trim() || uploadFile?.name || '';
    if (!targetName) {
      toast.warning(`${t('solutions.name')} ${t('common.required')}`);
      return;
    }
    setSavingSol(true);
    try {
      if (modalMode === 'upload' && uploadFile) {
        await api.uploadPolygonFile('problem.saveSolution', {
          file: uploadFile,
          fileField: 'file',
          params: {
            problemId: activeProblemId,
            name: targetName,
            tag: solTag,
            sourceType: solSourceType.trim() || undefined,
          },
        });
      } else {
        await api.callPolygon('problem.saveSolution', {
          problemId: activeProblemId,
          name: targetName,
          file: solCode,
          tag: solTag,
          sourceType: solSourceType.trim() || undefined,
        });
      }
      toast.success(t('solutions.solutionSaved', { name: targetName }));
      setModalOpen(false);
      await loadSolutions();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingSol(false);
    }
  };

  const handleExtraTagAction = async (remove: boolean) => {
    if (!extraModalSol || !extraScopeValue.trim()) return;
    setSavingExtra(true);
    try {
      await api.callPolygon('problem.editSolutionExtraTags', {
        problemId: activeProblemId,
        name: extraModalSol.name,
        remove,
        testset: extraScope === 'testset' ? extraScopeValue.trim() : undefined,
        testGroup: extraScope === 'testGroup' ? extraScopeValue.trim() : undefined,
        tag: remove ? undefined : extraTag,
      });
      toast.success(t('common.saved'));
      setExtraModalSol(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingExtra(false);
    }
  };

  const handleDownloadSolution = async (solNameToDownload: string) => {
    try {
      const res = await api.downloadPolygon(
        'problem.viewSolution',
        { problemId: activeProblemId, name: solNameToDownload },
        solNameToDownload
      );
      if (res.savedPath) toast.success(`Saved to ${res.savedPath}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const hasSolutionsData = activeProblemBundle?.solutions !== undefined;
  const showInitialSpinner = !hasSolutionsData && (loading || isPrefetchingThis);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25">
              <Code2 className="w-5 h-5" />
            </span>
            <span>{t('solutions.title')}</span>
          </h1>
          <div className="flex flex-wrap items-center gap-2.5 mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
              Problem #{activeProblemId}
            </span>
            <span className="text-slate-300 dark:text-slate-600">•</span>
            <span>{t('common.itemsCount', { count: solutions.length })}</span>
            {isPrefetchingThis && problemPrefetchState ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>
                  {t('problems.fetchingProblem', {
                    id: activeProblemId,
                    loaded: problemPrefetchState.loadedCount,
                    total: problemPrefetchState.totalCount,
                  })}
                </span>
              </span>
            ) : hasSolutionsData && !loading ? (
              <Badge tone="emerald">
                <Zap className="w-3 h-3" />
                {t('problems.cachedReady')}
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openAddSolution('create')}
            className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{t('solutions.addSolution')}</span>
          </button>
          <button
            type="button"
            onClick={() => openAddSolution('upload')}
            className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Upload className="w-4 h-4 text-emerald-500" />
            <span>{t('solutions.uploadSolution')}</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadSolutions()}
            title={t('common.refresh')}
            className="inline-flex items-center justify-center h-10 w-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={cn('w-4 h-4', (loading || isPrefetchingThis) && 'animate-spin')} />
          </button>
        </div>
      </div>

      {showInitialSpinner ? (
        <div
          className={cn(
            CARD_CLS,
            'py-20 px-6 flex flex-col items-center justify-center gap-4 text-center'
          )}
        >
          <div className="relative flex items-center justify-center w-14 h-14">
            <span className="absolute inset-0 rounded-full border-4 border-indigo-500/20 border-t-indigo-500 animate-spin" />
            <Loader2 className="w-6 h-6 text-indigo-500 animate-spin" />
          </div>
          <div className="space-y-1">
            <div className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {isPrefetchingThis && problemPrefetchState
                ? t('problems.fetchingProblem', {
                    id: activeProblemId,
                    loaded: problemPrefetchState.loadedCount,
                    total: problemPrefetchState.totalCount,
                  })
                : t('common.fetching')}
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 font-mono">
              Problem #{activeProblemId}
            </p>
          </div>
          {isPrefetchingThis && problemPrefetchState && problemPrefetchState.totalCount > 0 && (
            <div className="w-full max-w-xs h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-indigo-500 transition-all duration-300 rounded-full"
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
        <>
          {/* Verdict Summary & Filter Bar */}
          <div className={cn(CARD_CLS, 'p-4 space-y-3')}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTagFilter('ALL')}
                  className={cn(
                    'inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-sm font-semibold border transition-colors',
                    tagFilter === 'ALL'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                  )}
                >
                  <span>{t('common.all')}</span>
                  <span
                    className={cn(
                      'font-mono text-xs px-1.5 py-0.5 rounded-md',
                      tagFilter === 'ALL'
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    )}
                  >
                    {solutions.length}
                  </span>
                </button>

                {SOLUTION_TAGS.map((item) => {
                  const count = tagCounts.get(item.tag) ?? 0;
                  const active = tagFilter === item.tag;
                  return (
                    <button
                      key={item.tag}
                      type="button"
                      onClick={() => setTagFilter(active ? 'ALL' : item.tag)}
                      title={t.raw(`solutions.tags.${item.tag}`)}
                      className={cn(
                        'inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all',
                        active
                          ? 'ring-2 ring-indigo-500 border-indigo-500 bg-indigo-500/10 dark:bg-indigo-500/20'
                          : count > 0
                            ? 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                            : 'bg-slate-50/50 dark:bg-slate-950/40 border-slate-200/70 dark:border-slate-800 opacity-60 hover:opacity-100'
                      )}
                    >
                      <SolutionTagBadge tag={item.tag} />
                      <span className="font-mono text-xs text-slate-700 dark:text-slate-200">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  MAIN:
                </span>
                <span className="font-mono text-sm font-bold text-emerald-800 dark:text-emerald-200">
                  {mainSolution?.name || t('common.none')}
                </span>
              </div>
            </div>
          </div>

          {/* Solutions Table */}
          <div className={cn(CARD_CLS, 'overflow-hidden')}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    <th className="py-3.5 px-4">{t('solutions.name')}</th>
                    <th className="py-3.5 px-4">{t('solutions.tag')}</th>
                    <th className="py-3.5 px-4">{t('solutions.sourceType')}</th>
                    <th className="py-3.5 px-4">{t('files.size')}</th>
                    <th className="py-3.5 px-4">Modified</th>
                    <th className="py-3.5 px-4 text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredSolutions.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-14 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        {t('solutions.noSolutions')}
                      </td>
                    </tr>
                  ) : (
                    filteredSolutions.map((sol) => (
                      <tr
                        key={sol.name}
                        className="hover:bg-indigo-50/50 dark:hover:bg-slate-800/60 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <button
                            type="button"
                            onClick={() => void openEditSolution(sol)}
                            className="font-mono font-semibold text-indigo-600 dark:text-indigo-400 hover:underline text-left"
                          >
                            {sol.name}
                          </button>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <SolutionTagBadge tag={sol.tag} />
                            <span className="hidden xl:inline text-xs text-slate-500 dark:text-slate-400">
                              {t.raw(`solutions.tags.${sol.tag}`)}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                          {sol.sourceType || '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-slate-700 dark:text-slate-200">
                          {formatBytes(sol.length)}
                        </td>
                        <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400">
                          {formatTimestamp(sol.modificationTimeSeconds)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void openEditSolution(sol)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{t('common.edit')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setExtraModalSol(sol);
                                setExtraScope('testGroup');
                                setExtraScopeValue('');
                                setExtraTag('OK');
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                            >
                              <Tags className="w-3.5 h-3.5 text-amber-500" />
                              <span>{t('solutions.extraTags')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDownloadSolution(sol.name)}
                              className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                              title={t('common.download')}
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {solutions.length > 0 && (
              <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {tagFilter === 'ALL'
                    ? t('common.itemsCount', { count: solutions.length })
                    : `${filteredSolutions.length} / ${solutions.length} (${tagFilter})`}
                </span>
                <Badge tone="emerald">
                  MAIN: {mainSolution?.name || t('common.none')}
                </Badge>
              </div>
            )}
          </div>
        </>
      )}

      {/* Add / Edit / Upload Solution Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          modalMode === 'edit'
            ? `${t('solutions.editSolution')}: ${solName}`
            : modalMode === 'upload'
              ? t('solutions.uploadSolution')
              : t('solutions.addSolution')
        }
        size="xl"
        footer={
          <>
            {modalMode === 'edit' && solName && (
              <button
                type="button"
                onClick={() => void handleDownloadSolution(solName)}
                className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 mr-auto transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>{t('common.download')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="solution-form"
              disabled={savingSol}
              className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm disabled:opacity-50 transition-colors"
            >
              {savingSol ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{t('common.save')}</span>
            </button>
          </>
        }
      >
        <form id="solution-form" onSubmit={handleSaveSolution} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                {t('solutions.name')}
              </label>
              <input
                type="text"
                value={solName}
                disabled={modalMode === 'edit'}
                onChange={(e) => setSolName(e.target.value)}
                placeholder="sol_main.cpp"
                className={cn(INPUT_CLS, 'font-mono disabled:opacity-60')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                {t('solutions.tag')}
              </label>
              <select
                value={solTag}
                onChange={(e) => setSolTag(e.target.value)}
                className={INPUT_CLS}
              >
                {SOLUTION_TAGS.map((st) => (
                  <option key={st.tag} value={st.tag}>
                    {st.tag} — {t.raw(`solutions.tags.${st.tag}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                {t('solutions.sourceType')}
              </label>
              <input
                list="sol-source-types"
                value={solSourceType}
                onChange={(e) => setSolSourceType(e.target.value)}
                placeholder="cpp.g++17"
                className={cn(INPUT_CLS, 'font-mono')}
              />
              <datalist id="sol-source-types">
                {COMMON_SOURCE_TYPES.map((st) => (
                  <option key={st} value={st} />
                ))}
              </datalist>
            </div>
          </div>

          {modalMode === 'upload' ? (
            <div className="p-8 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-center space-y-3">
              <Upload className="w-8 h-8 text-indigo-500 mx-auto" />
              <div>
                <input
                  type="file"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setUploadFile(f);
                    if (f && !solName) setSolName(f.name);
                  }}
                  className="text-sm text-slate-700 dark:text-slate-200 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500"
                />
              </div>
              {uploadFile && (
                <div className="text-sm font-mono font-medium text-emerald-600 dark:text-emerald-400">
                  {uploadFile.name} ({formatBytes(uploadFile.size)})
                </div>
              )}
            </div>
          ) : loadingCode ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-center text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-500" />
              <span>{t('common.fetching')}</span>
            </div>
          ) : (
            <CodeEditor
              value={solCode}
              onChange={setSolCode}
              label={solName || t('solutions.sourceCode')}
              minHeight="420px"
              className="[&_textarea]:text-sm [&_textarea]:leading-6"
            />
          )}
        </form>
      </Modal>

      {/* Extra Tags Modal */}
      <Modal
        open={Boolean(extraModalSol)}
        onClose={() => setExtraModalSol(null)}
        title={t('solutions.extraTags')}
        subtitle={extraModalSol?.name}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={savingExtra || !extraScopeValue.trim()}
              onClick={() => void handleExtraTagAction(true)}
              className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl bg-rose-600 hover:bg-rose-500 text-white shadow-sm disabled:opacity-50 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              <span>{t('common.remove')}</span>
            </button>
            <button
              type="button"
              disabled={savingExtra || !extraScopeValue.trim()}
              onClick={() => void handleExtraTagAction(false)}
              className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm disabled:opacity-50 transition-colors"
            >
              {savingExtra ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{t('solutions.addExtraTag')}</span>
            </button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setExtraScope('testGroup')}
              className={cn(
                'py-2 text-sm font-semibold rounded-lg transition-colors',
                extraScope === 'testGroup'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              )}
            >
              {t('tests.group')}
            </button>
            <button
              type="button"
              onClick={() => setExtraScope('testset')}
              className={cn(
                'py-2 text-sm font-semibold rounded-lg transition-colors',
                extraScope === 'testset'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              )}
            >
              {t('tests.testset')}
            </button>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              {extraScope === 'testGroup' ? t('tests.groupName') : t('tests.testset')}
            </label>
            <input
              type="text"
              value={extraScopeValue}
              onChange={(e) => setExtraScopeValue(e.target.value)}
              placeholder={extraScope === 'testGroup' ? 'subtask1' : 'tests'}
              className={cn(INPUT_CLS, 'font-mono')}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              {t('solutions.tag')}
            </label>
            <select
              value={extraTag}
              onChange={(e) => setExtraTag(e.target.value)}
              className={INPUT_CLS}
            >
              {SOLUTION_TAGS.map((st) => (
                <option key={st.tag} value={st.tag}>
                  {st.tag} — {t.raw(`solutions.tags.${st.tag}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Modal>
    </div>
  );
}
