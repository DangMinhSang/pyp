import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Tags,
  Trash2,
  Upload,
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
import { SolutionTagBadge } from '../components/Badge';
import { CodeEditor } from '../components/CodeEditor';
import { EmptyProblemState } from '../components/EmptyProblemState';
import { Modal } from '../components/Modal';
import type { PolygonSolution, SolutionTag } from '../types/polygon';

const FALLBACK_OFFICIAL_TAGS = [
  {
    tag: 'TM',
    label: 'TM',
    shortDesc: 'Time Limit Exceeded or Memory Limit Exceeded',
    color: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
  },
  {
    tag: 'NR',
    label: 'NR',
    shortDesc: 'Do Not Run',
    color: 'bg-neutral-500/15 text-neutral-700 dark:text-neutral-300 border-neutral-500/35',
  },
];

const PANEL_CLS =
  'rounded-lg border border-[#e4e7ec] dark:border-[#2a2e35] bg-white dark:bg-[#1c1f24]';
const INPUT_CLS =
  'w-full h-9 px-3 text-sm rounded-md border border-[#d6dae2] dark:border-[#2a2e35] bg-white dark:bg-[#111316] text-neutral-900 dark:text-[#eceef2] placeholder:text-neutral-400 dark:placeholder:text-[#6b7280] focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors';
const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-sm font-medium rounded-md bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-neutral-100 dark:hover:bg-white dark:text-neutral-950 disabled:opacity-50 transition-colors';
const BTN_BLUE =
  'inline-flex items-center justify-center gap-1.5 h-9 px-4 text-sm font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50 transition-colors';
const BTN_OUTLINE =
  'inline-flex items-center justify-center gap-1.5 h-9 px-3 text-sm font-medium rounded-md border border-[#e4e7ec] dark:border-[#2a2e35] bg-white dark:bg-[#1c1f24] text-neutral-700 dark:text-[#eceef2] hover:bg-[#f1f3f6] dark:hover:bg-[#23272e] disabled:opacity-50 transition-colors';
const BTN_GHOST =
  'inline-flex items-center justify-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-md text-neutral-600 dark:text-[#9ca3af] hover:text-neutral-900 dark:hover:text-[#eceef2] hover:bg-[#f1f3f6] dark:hover:bg-[#23272e] disabled:opacity-40 transition-colors';

export function SolutionsView() {
  const { activeProfile, activeProblemId } = useApp();
  return <SolutionsPanel key={JSON.stringify([activeProfile, activeProblemId])} />;
}

function SolutionsPanel() {
  const {
    activeProblemId,
    activeProfile,
    activeProblemBundle,
    problemPrefetchState,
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
  const loadSeqRef = useRef(0);
  const solOpenSeqRef = useRef(0);
  const savingRef = useRef(new Set<string>());
  const extraEditSeqRef = useRef(0);
  const [codeLoadError, setCodeLoadError] = useState(false);
  const activeProblemIdRef = useRef<number | null>(activeProblemId);
  activeProblemIdRef.current = activeProblemId;

  const isPrefetchingThis = Boolean(
    problemPrefetchState?.loading && problemPrefetchState.problemId === activeProblemId
  );

  // Ensure all official Polygon tags (including TM and NR) are always available
  const allSolutionTags = useMemo(() => {
    const existing = new Set(SOLUTION_TAGS.map((item) => item.tag));
    const extras = FALLBACK_OFFICIAL_TAGS.filter((item) => !existing.has(item.tag));
    return [...SOLUTION_TAGS, ...extras];
  }, []);

  // Polygon rejects 'MA' as an extra tag
  const extraTagOptions = useMemo(
    () => allSolutionTags.filter((item) => item.tag !== 'MA'),
    [allSolutionTags]
  );

  const getTagDescription = useCallback(
    (tag: string) => {
      const translated = t.raw(`solutions.tags.${tag}`);
      if (translated && translated !== `solutions.tags.${tag}`) return translated;
      return allSolutionTags.find((item) => item.tag === tag)?.shortDesc ?? tag;
    },
    [allSolutionTags, t]
  );

  const loadSolutions = useCallback(async () => {
    if (!activeProblemId || !mountedRef.current) return;
    const targetProblemId = activeProblemId;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const res = await callPolygon<PolygonSolution[]>('problem.solutions', {
        problemId: targetProblemId,
      });
      if (loadSeqRef.current !== seq || (!mountedRef.current || activeProblemIdRef.current !== targetProblemId)) {
        return;
      }
      const list = Array.isArray(res) ? res : [];
      setSolutions(list);
      updateProblemCache(targetProblemId, { solutions: list });
    } catch (err) {
      if (loadSeqRef.current === seq && (mountedRef.current && activeProblemIdRef.current === targetProblemId)) {
        toast.error(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (loadSeqRef.current === seq && (mountedRef.current && activeProblemIdRef.current === targetProblemId)) {
        setLoading(false);
      }
    }
  }, [activeProblemId, callPolygon, toast, updateProblemCache]);

  // Reset on problem switch
  useEffect(() => {
    loadSeqRef.current++;
    solOpenSeqRef.current++;
    fallbackFetchedRef.current = null;
    setLoading(false);
    setLoadingCode(false);
    setModalOpen(false);
    setExtraModalSol(null);
    setTagFilter('ALL');
    setSolutions(activeProblemBundle?.solutions ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProblemId]);

  // Instant hydration from activeProblemBundle
  useEffect(() => {
    if (activeProblemBundle?.solutions !== undefined) {
      setSolutions(activeProblemBundle.solutions);
    }
  }, [activeProblemId, activeProblemBundle?.solutions]);

  // Fallback individual fetch ONLY when bundle hasn't loaded yet AND not prefetching
  useEffect(() => {
    if (!activeProblemId || isPrefetchingThis) return;
    const bundleLoaded = Boolean(activeProblemBundle?.loadedAt);
    const hasSolutions = activeProblemBundle?.solutions !== undefined;
    if (!bundleLoaded && !hasSolutions && fallbackFetchedRef.current !== activeProblemId) {
      fallbackFetchedRef.current = activeProblemId;
      void loadSolutions();
    }
  }, [
    activeProblemId,
    activeProblemBundle?.loadedAt,
    activeProblemBundle?.solutions,
    isPrefetchingThis,
    loadSolutions,
  ]);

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
    solOpenSeqRef.current++;
    setLoadingCode(false);
    setCodeLoadError(false);
    setSavingSol(false);
    setModalMode(mode);
    setSolName('');
    setSolTag('OK');
    setSolSourceType('cpp.g++17');
    setSolCode('');
    setUploadFile(null);
    setModalOpen(true);
  };

  const openEditSolution = async (sol: PolygonSolution) => {
    const targetProblemId = activeProblemId;
    const seq = ++solOpenSeqRef.current;
    setCodeLoadError(false);
    setSavingSol(false);
    setModalMode('edit');
    setSolName(sol.name);
    setSolTag(sol.tag);
    setSolSourceType(sol.sourceType || '');
    setSolCode('');
    setModalOpen(true);
    setLoadingCode(true);
    try {
      const code = await callPolygon<string>('problem.viewSolution', {
        problemId: targetProblemId,
        name: sol.name,
      });
      if (solOpenSeqRef.current !== seq || (!mountedRef.current || activeProblemIdRef.current !== targetProblemId)) {
        return;
      }
      setSolCode(typeof code === 'string' ? code : String(code ?? ''));
    } catch (err) {
      if (solOpenSeqRef.current === seq && (mountedRef.current && activeProblemIdRef.current === targetProblemId)) {
        setCodeLoadError(true);
        toast.error(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (solOpenSeqRef.current === seq && (mountedRef.current && activeProblemIdRef.current === targetProblemId)) {
        setLoadingCode(false);
      }
    }
  };

  const handleSaveSolution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loadingCode || codeLoadError || savingRef.current.has('solution')) return;
    const targetName = solName.trim() || uploadFile?.name || '';
    if (!targetName) {
      toast.warning(`${t('solutions.name')} ${t('common.required')}`);
      return;
    }
    const targetProblemId = activeProblemId;
    savingRef.current.add('solution');
    const seq = solOpenSeqRef.current;
    setSavingSol(true);
    try {
      if (modalMode === 'upload' && uploadFile) {
        await api.uploadPolygonFile('problem.saveSolution', {
          file: uploadFile,
          profile: activeProfile ?? undefined,
          fileField: 'file',
          params: {
            problemId: targetProblemId,
            name: targetName,
            tag: solTag,
            sourceType: solSourceType.trim() || undefined,
          },
        });
      } else {
        await callPolygon('problem.saveSolution', {
          problemId: targetProblemId,
          name: targetName,
          file: solCode,
          tag: solTag,
          sourceType: solSourceType.trim() || undefined,
        });
      }
      if (!mountedRef.current) return;
      if (solTag === 'MA') {
        updateProblemCache(targetProblemId, { sampleTests: undefined });
      }
      toast.success(t('solutions.solutionSaved', { name: targetName }));
      if (solOpenSeqRef.current === seq) setModalOpen(false);
      await loadSolutions();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('solution');
      if (mountedRef.current && solOpenSeqRef.current === seq) setSavingSol(false);
    }
  };

  const handleExtraTagAction = async (remove: boolean) => {
    if (!extraModalSol || !extraScopeValue.trim() || savingRef.current.has('extra')) return;
    savingRef.current.add('extra');
    const seq = extraEditSeqRef.current;
    const safeExtraTag = extraTagOptions.some((option) => option.tag === extraTag) ? extraTag : 'OK';
    setSavingExtra(true);
    try {
      await callPolygon('problem.editSolutionExtraTags', {
        problemId: activeProblemId,
        name: extraModalSol.name,
        remove,
        testset: extraScope === 'testset' ? extraScopeValue.trim() : undefined,
        testGroup: extraScope === 'testGroup' ? extraScopeValue.trim() : undefined,
        tag: remove ? undefined : safeExtraTag,
      });
      toast.success(t('common.saved'));
      if (mountedRef.current && extraEditSeqRef.current === seq) setExtraModalSol(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('extra');
      if (mountedRef.current && extraEditSeqRef.current === seq) setSavingExtra(false);
    }
  };

  const handleDownloadSolution = async (solNameToDownload: string) => {
    try {
      const res = await api.downloadPolygon(
        'problem.viewSolution',
        { problemId: activeProblemId, name: solNameToDownload },
        solNameToDownload,
        activeProfile ?? undefined
      );
      if (res.savedPath) toast.success(`${t('common.saved')} (${res.savedPath})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const hasSolutionsData =
    activeProblemBundle?.solutions !== undefined || Boolean(activeProblemBundle?.loadedAt);
  const showInitialSpinner = !hasSolutionsData && (loading || isPrefetchingThis);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#e4e7ec] dark:border-[#2a2e35]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-semibold tracking-tight text-neutral-900 dark:text-[#eceef2]">
              {t('solutions.title')}
            </h1>
            <span className="font-mono text-xs tabular-nums px-2 py-0.5 rounded-md border border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#16181c] text-neutral-600 dark:text-[#9ca3af]">
              #{activeProblemId}
            </span>
            <span className="text-xs font-mono tabular-nums text-neutral-500 dark:text-[#9ca3af]">
              {t('common.itemsCount', { count: solutions.length })}
            </span>
            {isPrefetchingThis && problemPrefetchState && (
              <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500 dark:text-[#9ca3af] tabular-nums">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                <span>
                  {t('problems.fetchingProblem', {
                    id: activeProblemId,
                    loaded: problemPrefetchState.loadedCount,
                    total: problemPrefetchState.totalCount,
                  })}
                </span>
              </span>
            )}
          </div>
          {mainSolution && (
            <div className="text-xs text-neutral-500 dark:text-[#9ca3af] font-mono">
              MA: <span className="text-emerald-700 dark:text-emerald-400 font-medium">{mainSolution.name}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openAddSolution('upload')}
            className={BTN_OUTLINE}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{t('solutions.uploadSolution')}</span>
          </button>
          <button
            type="button"
            onClick={() => openAddSolution('create')}
            className={BTN_PRIMARY}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('solutions.addSolution')}</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadSolutions()}
            title={t('common.refresh')}
            className={BTN_OUTLINE}
          >
            <RefreshCw
              className={cn('w-3.5 h-3.5', (loading || isPrefetchingThis) && 'animate-spin')}
            />
          </button>
        </div>
      </div>

      {showInitialSpinner ? (
        <div
          className={cn(
            PANEL_CLS,
            'py-16 px-6 flex flex-col items-center justify-center gap-3 text-center'
          )}
        >
          <Loader2 className="w-6 h-6 text-blue-600 dark:text-blue-400 animate-spin" />
          <div className="space-y-1">
            <div className="text-sm font-medium text-neutral-900 dark:text-[#eceef2]">
              {isPrefetchingThis && problemPrefetchState
                ? t('problems.fetchingProblem', {
                    id: activeProblemId,
                    loaded: problemPrefetchState.loadedCount,
                    total: problemPrefetchState.totalCount,
                  })
                : t('common.fetching')}
            </div>
            <p className="text-xs text-neutral-500 dark:text-[#6b7280] font-mono tabular-nums">
              #{activeProblemId}
            </p>
          </div>
          {isPrefetchingThis && problemPrefetchState && problemPrefetchState.totalCount > 0 && (
            <div className="w-full max-w-xs h-1.5 rounded-full bg-neutral-200 dark:bg-[#2a2e35] overflow-hidden">
              <div
                className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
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
          {/* Compact Verdict Filter Strip */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTagFilter('ALL')}
              className={cn(
                'inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium border transition-colors',
                tagFilter === 'ALL'
                  ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-neutral-100 dark:text-neutral-950 dark:border-neutral-100'
                  : 'bg-white dark:bg-[#1c1f24] text-neutral-700 dark:text-[#9ca3af] border-[#e4e7ec] dark:border-[#2a2e35] hover:bg-[#f1f3f6] dark:hover:bg-[#23272e]'
              )}
            >
              <span>{t('common.all')}</span>
              <span className="font-mono tabular-nums opacity-75">{solutions.length}</span>
            </button>

            {allSolutionTags.map((item) => {
              const count = tagCounts.get(item.tag) ?? 0;
              const active = tagFilter === item.tag;
              return (
                <button
                  key={item.tag}
                  type="button"
                  onClick={() => setTagFilter(active ? 'ALL' : item.tag)}
                  title={getTagDescription(item.tag)}
                  className={cn(
                    'inline-flex items-center gap-1.5 h-8 px-2 rounded-md text-xs border transition-colors',
                    active
                      ? 'border-blue-600 dark:border-blue-500 bg-blue-500/10 text-neutral-900 dark:text-[#eceef2]'
                      : count > 0
                        ? 'bg-white dark:bg-[#1c1f24] border-[#e4e7ec] dark:border-[#2a2e35] hover:bg-[#f1f3f6] dark:hover:bg-[#23272e]'
                        : 'bg-transparent border-[#e4e7ec]/70 dark:border-[#2a2e35]/70 opacity-50 hover:opacity-100'
                  )}
                >
                  <SolutionTagBadge tag={item.tag} />
                  <span className="font-mono tabular-nums text-neutral-600 dark:text-[#9ca3af]">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Solutions Table */}
          <div className={cn(PANEL_CLS, 'overflow-hidden')}>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#16181c] text-xs font-medium text-neutral-500 dark:text-[#9ca3af]">
                    <th className="py-2.5 px-4">{t('solutions.name')}</th>
                    <th className="py-2.5 px-4">{t('solutions.tag')}</th>
                    <th className="py-2.5 px-4">{t('solutions.sourceType')}</th>
                    <th className="py-2.5 px-4">{t('files.size')}</th>
                    <th className="py-2.5 px-4">{t('problems.modified')}</th>
                    <th className="py-2.5 px-4 text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4e7ec] dark:divide-[#2a2e35]">
                  {filteredSolutions.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-12 text-center text-sm text-neutral-500 dark:text-[#6b7280]"
                      >
                        {t('solutions.noSolutions')}
                      </td>
                    </tr>
                  ) : (
                    filteredSolutions.map((sol) => (
                      <tr
                        key={sol.name}
                        className="hover:bg-[#f8f9fb] dark:hover:bg-[#23272e] transition-colors"
                      >
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() => void openEditSolution(sol)}
                            className="font-mono font-medium text-neutral-900 dark:text-[#eceef2] hover:text-blue-600 dark:hover:text-blue-400 hover:underline text-left"
                          >
                            {sol.name}
                          </button>
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="flex items-center gap-2">
                            <SolutionTagBadge tag={sol.tag} />
                            <span className="hidden xl:inline text-xs text-neutral-500 dark:text-[#9ca3af]">
                              {getTagDescription(sol.tag)}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-neutral-600 dark:text-[#9ca3af]">
                          {sol.sourceType || '—'}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-neutral-700 dark:text-[#eceef2]">
                          {formatBytes(sol.length)}
                        </td>
                        <td className="py-2.5 px-4 text-xs tabular-nums text-neutral-500 dark:text-[#9ca3af]">
                          {formatTimestamp(sol.modificationTimeSeconds)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void openEditSolution(sol)}
                              className={BTN_GHOST}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{t('common.edit')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                extraEditSeqRef.current++;
                                setSavingExtra(false);
                                setExtraModalSol(sol);
                                setExtraScope('testGroup');
                                setExtraScopeValue('');
                                setExtraTag('OK');
                              }}
                              className={BTN_GHOST}
                            >
                              <Tags className="w-3.5 h-3.5 text-amber-500" />
                              <span>{t('solutions.extraTags')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDownloadSolution(sol.name)}
                              className={BTN_GHOST}
                              title={t('common.download')}
                            >
                              <Download className="w-3.5 h-3.5" />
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
              <div className="px-4 py-2.5 border-t border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#16181c] text-xs text-neutral-500 dark:text-[#9ca3af] flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <span>
                  {tagFilter === 'ALL'
                    ? t('common.itemsCount', { count: solutions.length })
                    : `${filteredSolutions.length} / ${solutions.length} (${tagFilter})`}
                </span>
                <span className="font-mono">
                  MA: {mainSolution?.name || t('common.none')}
                </span>
              </div>
            )}
          </div>
        </>
      )}

      {/* Add / Edit / Upload Solution Modal */}
      <Modal
        open={modalOpen}
        onClose={() => { if (!savingSol) { solOpenSeqRef.current++; setModalOpen(false); } }}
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
                className={cn(BTN_OUTLINE, 'mr-auto')}
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t('common.download')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => { if (!savingSol) { solOpenSeqRef.current++; setModalOpen(false); } }}
              className={BTN_OUTLINE}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="solution-form"
              disabled={savingSol || loadingCode || codeLoadError}
              className={BTN_BLUE}
            >
              {savingSol ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{t('common.save')}</span>
            </button>
          </>
        }
      >
        <form id="solution-form" onSubmit={handleSaveSolution} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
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
              <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
                {t('solutions.tag')}
              </label>
              <select
                value={solTag}
                onChange={(e) => setSolTag(e.target.value)}
                className={INPUT_CLS}
              >
                {allSolutionTags.map((st) => (
                  <option key={st.tag} value={st.tag}>
                    {st.tag} — {getTagDescription(st.tag)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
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
            <div className="p-8 rounded-md border border-dashed border-[#d6dae2] dark:border-[#3b414c] bg-[#f8f9fb] dark:bg-[#111316] text-center space-y-3">
              <Upload className="w-6 h-6 text-neutral-400 dark:text-[#6b7280] mx-auto" />
              <div>
                <input
                  type="file"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setUploadFile(f);
                    if (f && !solName) setSolName(f.name);
                  }}
                  className="text-sm text-neutral-700 dark:text-[#eceef2] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#e4e7ec] dark:file:border-[#2a2e35] file:text-sm file:font-medium file:bg-white dark:file:bg-[#1c1f24] file:text-neutral-800 dark:file:text-[#eceef2] hover:file:bg-[#f1f3f6] dark:hover:file:bg-[#23272e]"
                />
              </div>
              {uploadFile && (
                <div className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {uploadFile.name} ({formatBytes(uploadFile.size)})
                </div>
              )}
            </div>
          ) : loadingCode ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-center text-sm text-neutral-500 dark:text-[#9ca3af]">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600 dark:text-blue-400" />
              <span>{t('common.fetching')}</span>
            </div>
          ) : (
            <CodeEditor
              value={solCode}
              onChange={setSolCode}
              label={solName || t('solutions.sourceCode')}
              minHeight="420px"
            />
          )}
        </form>
      </Modal>

      {/* Extra Tags Modal (MA excluded per Polygon API spec) */}
      <Modal
        open={Boolean(extraModalSol)}
        onClose={() => { if (!savingExtra) { extraEditSeqRef.current++; setExtraModalSol(null); } }}
        title={t('solutions.extraTags')}
        subtitle={extraModalSol?.name}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={savingExtra || !extraScopeValue.trim()}
              onClick={() => void handleExtraTagAction(true)}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-sm font-medium rounded-md bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('common.remove')}</span>
            </button>
            <button
              type="button"
              disabled={savingExtra || !extraScopeValue.trim()}
              onClick={() => void handleExtraTagAction(false)}
              className={BTN_BLUE}
            >
              {savingExtra ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{t('solutions.addExtraTag')}</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1 p-0.5 rounded-md border border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f6f7f9] dark:bg-[#111316]">
            <button
              type="button"
              onClick={() => setExtraScope('testGroup')}
              className={cn(
                'py-1.5 text-sm font-medium rounded transition-colors',
                extraScope === 'testGroup'
                  ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-[#eceef2] shadow-sm'
                  : 'text-neutral-600 dark:text-[#9ca3af] hover:text-neutral-900 dark:hover:text-[#eceef2]'
              )}
            >
              {t('tests.group')}
            </button>
            <button
              type="button"
              onClick={() => setExtraScope('testset')}
              className={cn(
                'py-1.5 text-sm font-medium rounded transition-colors',
                extraScope === 'testset'
                  ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-[#eceef2] shadow-sm'
                  : 'text-neutral-600 dark:text-[#9ca3af] hover:text-neutral-900 dark:hover:text-[#eceef2]'
              )}
            >
              {t('tests.testset')}
            </button>
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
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
            <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
              {t('solutions.tag')}
            </label>
            <select
              value={extraTag}
              onChange={(e) => setExtraTag(e.target.value)}
              className={INPUT_CLS}
            >
              {extraTagOptions.map((st) => (
                <option key={st.tag} value={st.tag}>
                  {st.tag} — {getTagDescription(st.tag)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Modal>
    </div>
  );
}
