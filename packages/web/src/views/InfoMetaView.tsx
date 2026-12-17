import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Plus, RefreshCw, Save, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import { Badge } from '../components/Badge';
import { EmptyProblemState } from '../components/EmptyProblemState';
import { ProblemAccessPanel } from '../components/ProblemAccessPanel';
import type { ProblemInfo } from '../types/polygon';

const POPULAR_TAGS = [
  'dp',
  'graphs',
  'greedy',
  'math',
  'data structures',
  'trees',
  'binary search',
  'strings',
  'implementation',
  'constructive algorithms',
  'number theory',
  'geometry',
  'interactive',
  'flows',
];

const DEFAULT_INFO: ProblemInfo = {
  inputFile: 'stdin',
  outputFile: 'stdout',
  timeLimit: 1000,
  memoryLimit: 256,
  interactive: false,
};

const PANEL_CLS =
  'rounded-lg border border-[#e4e7ec] dark:border-[#2a2e35] bg-white dark:bg-[#1c1f24]';
const INPUT_CLS =
  'w-full h-9 px-3 text-sm rounded-md border border-[#d6dae2] dark:border-[#2a2e35] bg-white dark:bg-[#111316] text-neutral-900 dark:text-[#eceef2] placeholder:text-neutral-400 dark:placeholder:text-[#6b7280] focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-colors';
const TEXTAREA_CLS =
  'w-full p-3 text-sm font-mono leading-relaxed rounded-md border border-[#d6dae2] dark:border-[#2a2e35] bg-white dark:bg-[#111316] text-neutral-900 dark:text-[#eceef2] placeholder:text-neutral-400 dark:placeholder:text-[#6b7280] focus:outline-none focus:border-blue-600 dark:focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 resize-y transition-colors';
const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-sm font-medium rounded-md bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-neutral-100 dark:hover:bg-white dark:text-neutral-950 disabled:opacity-50 transition-colors';
const BTN_BLUE =
  'inline-flex items-center justify-center gap-1.5 h-9 px-4 text-sm font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50 transition-colors';
const BTN_OUTLINE =
  'inline-flex items-center justify-center gap-1.5 h-9 px-3 text-sm font-medium rounded-md border border-[#e4e7ec] dark:border-[#2a2e35] bg-white dark:bg-[#1c1f24] text-neutral-700 dark:text-[#eceef2] hover:bg-[#f1f3f6] dark:hover:bg-[#23272e] disabled:opacity-50 transition-colors';

export function InfoMetaView() {
  const { activeProfile, activeProblemId } = useApp();
  return <InfoMetaPanel key={JSON.stringify([activeProfile, activeProblemId])} />;
}

function InfoMetaPanel() {
  const {
    activeProblemId,
    activeProfile,
    activeProblemBundle,
    problemPrefetchState,
    updateProblemCache: updateCache,
    toast: appToast,
  } = useApp();
  const { t } = useI18n();
  const dirtyRef = useRef(new Set<string>());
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

  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<ProblemInfo>(
    () => activeProblemBundle?.info ?? DEFAULT_INFO
  );
  const [description, setDescription] = useState(
    () => activeProblemBundle?.generalDescription ?? ''
  );
  const [tutorial, setTutorial] = useState(
    () => activeProblemBundle?.generalTutorial ?? ''
  );
  const [tags, setTags] = useState<string[]>(() => activeProblemBundle?.tags ?? []);
  const [tagInput, setTagInput] = useState('');
  const draftRef = useRef({ info, description, tutorial, tags });
  draftRef.current = { info, description, tutorial, tags };
  const savingRef = useRef(new Set<string>());

  const [savingInfo, setSavingInfo] = useState(false);
  const [savingDesc, setSavingDesc] = useState(false);
  const [savingTut, setSavingTut] = useState(false);
  const [savingTags, setSavingTags] = useState(false);

  const fallbackFetchedRef = useRef<number | null>(null);
  const loadSeqRef = useRef(0);
  const activeProblemIdRef = useRef<number | null>(activeProblemId);
  activeProblemIdRef.current = activeProblemId;

  const isPrefetchingThis = Boolean(
    problemPrefetchState?.loading && problemPrefetchState.problemId === activeProblemId
  );

  const loadAll = useCallback(async () => {
    if (!activeProblemId || !mountedRef.current) return;
    const targetProblemId = activeProblemId;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const [infoRes, descRes, tutRes, tagsRes] = await Promise.allSettled([
        callPolygon<ProblemInfo>('problem.info', { problemId: targetProblemId }),
        callPolygon<string>('problem.viewGeneralDescription', {
          problemId: targetProblemId,
        }),
        callPolygon<string>('problem.viewGeneralTutorial', {
          problemId: targetProblemId,
        }),
        callPolygon<string[]>('problem.viewTags', { problemId: targetProblemId }),
      ]);

      if (loadSeqRef.current !== seq || (!mountedRef.current || activeProblemIdRef.current !== targetProblemId)) {
        return;
      }

      const patch: Partial<{
        info: ProblemInfo;
        generalDescription: string;
        generalTutorial: string;
        tags: string[];
      }> = {};

      if (infoRes.status === 'fulfilled' && infoRes.value) {
        if (!dirtyRef.current.has('info')) setInfo(infoRes.value);
        patch.info = infoRes.value;
      } else if (infoRes.status === 'rejected') {
        const msg =
          infoRes.reason instanceof Error ? infoRes.reason.message : String(infoRes.reason);
        toast.error(msg);
      }

      if (descRes.status === 'fulfilled' && typeof descRes.value === 'string') {
        if (!dirtyRef.current.has('description')) setDescription(descRes.value);
        patch.generalDescription = descRes.value;
      }

      if (tutRes.status === 'fulfilled' && typeof tutRes.value === 'string') {
        if (!dirtyRef.current.has('tutorial')) setTutorial(tutRes.value);
        patch.generalTutorial = tutRes.value;
      }

      if (tagsRes.status === 'fulfilled' && Array.isArray(tagsRes.value)) {
        if (!dirtyRef.current.has('tags')) setTags(tagsRes.value);
        patch.tags = tagsRes.value;
      }

      if (Object.keys(patch).length > 0) {
        updateProblemCache(targetProblemId, patch);
      }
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

  // Reset local state cleanly on problem switch
  useEffect(() => {
    loadSeqRef.current++;
    fallbackFetchedRef.current = null;
    setLoading(false);
    setTagInput('');
    setInfo(activeProblemBundle?.info ?? DEFAULT_INFO);
    setDescription(activeProblemBundle?.generalDescription ?? '');
    setTutorial(activeProblemBundle?.generalTutorial ?? '');
    setTags(activeProblemBundle?.tags ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProblemId]);

  // Hydrate each slice immediately from activeProblemBundle as batches arrive
  useEffect(() => {
    if (activeProblemBundle?.info && !dirtyRef.current.has('info')) {
      setInfo(activeProblemBundle.info);
    }
  }, [activeProblemId, activeProblemBundle?.info]);

  useEffect(() => {
    if (activeProblemBundle?.generalDescription !== undefined && !dirtyRef.current.has('description')) {
      setDescription(activeProblemBundle.generalDescription);
    }
  }, [activeProblemId, activeProblemBundle?.generalDescription]);

  useEffect(() => {
    if (activeProblemBundle?.generalTutorial !== undefined && !dirtyRef.current.has('tutorial')) {
      setTutorial(activeProblemBundle.generalTutorial);
    }
  }, [activeProblemId, activeProblemBundle?.generalTutorial]);

  useEffect(() => {
    if (activeProblemBundle?.tags !== undefined && !dirtyRef.current.has('tags')) {
      setTags(activeProblemBundle.tags);
    }
  }, [activeProblemId, activeProblemBundle?.tags]);

  // Fallback individual fetch ONLY when bundle hasn't been fetched yet AND not currently prefetching
  useEffect(() => {
    if (!activeProblemId || isPrefetchingThis) return;
    const bundleLoaded = Boolean(activeProblemBundle?.loadedAt);
    const hasCoreInfo = activeProblemBundle?.info !== undefined;
    if (!bundleLoaded && !hasCoreInfo && fallbackFetchedRef.current !== activeProblemId) {
      fallbackFetchedRef.current = activeProblemId;
      void loadAll();
    }
  }, [
    activeProblemId,
    activeProblemBundle?.loadedAt,
    activeProblemBundle?.info,
    isPrefetchingThis,
    loadAll,
  ]);

  if (!activeProblemId) {
    return <EmptyProblemState />;
  }

  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetProblemId = activeProblemId;
    if (savingRef.current.has('info')) return;
    savingRef.current.add('info');
    setSavingInfo(true);
    const clampedMemory = Math.min(1024, Math.max(4, Number(info.memoryLimit) || 256));
    const clampedTime = Math.min(15000, Math.max(250, Number(info.timeLimit) || 1000));
    const updatedInfo: ProblemInfo = {
      inputFile: info.inputFile.trim() || 'stdin',
      outputFile: info.outputFile.trim() || 'stdout',
      timeLimit: clampedTime,
      memoryLimit: clampedMemory,
      interactive: info.interactive,
    };
    try {
      await callPolygon('problem.updateInfo', {
        problemId: targetProblemId,
        ...updatedInfo,
      });
      if (!mountedRef.current) return;
      loadSeqRef.current++;
      setLoading(false);
      if (draftRef.current.info === info) {
        dirtyRef.current.delete('info');
        setInfo(updatedInfo);
      }
      updateProblemCache(targetProblemId, { info: updatedInfo });
      toast.success(t('info.infoSaved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('info');
      if (mountedRef.current) setSavingInfo(false);
    }
  };

  const handleSaveDescription = async () => {
    const targetProblemId = activeProblemId;
    if (savingRef.current.has('description')) return;
    savingRef.current.add('description');
    setSavingDesc(true);
    try {
      await callPolygon('problem.saveGeneralDescription', {
        problemId: targetProblemId,
        description,
      });
      if (!mountedRef.current) return;
      loadSeqRef.current++;
      setLoading(false);
      if (draftRef.current.description === description) dirtyRef.current.delete('description');
      updateProblemCache(targetProblemId, { generalDescription: description });
      toast.success(t('common.saved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('description');
      if (mountedRef.current) setSavingDesc(false);
    }
  };

  const handleSaveTutorial = async () => {
    const targetProblemId = activeProblemId;
    if (savingRef.current.has('tutorial')) return;
    savingRef.current.add('tutorial');
    setSavingTut(true);
    try {
      await callPolygon('problem.saveGeneralTutorial', {
        problemId: targetProblemId,
        tutorial,
      });
      if (!mountedRef.current) return;
      loadSeqRef.current++;
      setLoading(false);
      if (draftRef.current.tutorial === tutorial) dirtyRef.current.delete('tutorial');
      updateProblemCache(targetProblemId, { generalTutorial: tutorial });
      toast.success(t('common.saved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('tutorial');
      if (mountedRef.current) setSavingTut(false);
    }
  };

  const addTag = (raw: string) => {
    const cleaned = raw.trim().toLowerCase();
    if (!cleaned) return;
    if (!tags.includes(cleaned)) {
      dirtyRef.current.add('tags');
      setTags((prev) => [...prev, cleaned]);
    }
    setTagInput('');
  };

  const removeTag = (tag: string) => {
    dirtyRef.current.add('tags');
    setTags((prev) => prev.filter((item) => item !== tag));
  };

  const handleSaveTags = async () => {
    const targetProblemId = activeProblemId;
    if (savingRef.current.has('tags')) return;
    savingRef.current.add('tags');
    setSavingTags(true);
    try {
      await callPolygon('problem.saveTags', {
        problemId: targetProblemId,
        tags: tags.join(','),
      });
      if (!mountedRef.current) return;
      loadSeqRef.current++;
      setLoading(false);
      if (draftRef.current.tags === tags) dirtyRef.current.delete('tags');
      updateProblemCache(targetProblemId, { tags });
      toast.success(t('common.saved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('tags');
      if (mountedRef.current) setSavingTags(false);
    }
  };

  const hasInfoData = activeProblemBundle?.info !== undefined;
  const showInitialSpinner =
    !hasInfoData && !activeProblemBundle?.loadedAt && (loading || isPrefetchingThis);
  const suggestedTags = POPULAR_TAGS.filter((pt) => !tags.includes(pt));

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#e4e7ec] dark:border-[#2a2e35]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-semibold tracking-tight text-neutral-900 dark:text-[#eceef2]">
              {t('info.title')}
            </h1>
            <span className="font-mono text-xs tabular-nums px-2 py-0.5 rounded-md border border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#16181c] text-neutral-600 dark:text-[#9ca3af]">
              #{activeProblemId}
            </span>
            {info.interactive && <Badge tone="sky">{t('info.interactive')}</Badge>}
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
          {hasInfoData && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500 dark:text-[#9ca3af] font-mono tabular-nums">
              <span>{info.timeLimit} ms</span>
              <span className="text-neutral-300 dark:text-[#2a2e35]">/</span>
              <span>{info.memoryLimit} MB</span>
              <span className="text-neutral-300 dark:text-[#2a2e35]">/</span>
              <span>
                {info.inputFile || 'stdin'} → {info.outputFile || 'stdout'}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadAll()}
          className={BTN_OUTLINE}
        >
          <RefreshCw
            className={cn('w-3.5 h-3.5', (loading || isPrefetchingThis) && 'animate-spin')}
          />
          <span>{t('common.refresh')}</span>
        </button>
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
          {/* Top Row: Limits & I/O + Tags */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            {/* Limits & I/O */}
            <form
              onSubmit={handleSaveInfo}
              onChangeCapture={() => dirtyRef.current.add('info')}
              className={cn(PANEL_CLS, 'xl:col-span-6 flex flex-col justify-between')}
            >
              <div>
                <div className="px-5 py-3.5 border-b border-[#e4e7ec] dark:border-[#2a2e35] flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#eceef2]">
                    {t('info.basicSettings')}
                  </h2>
                  <span className="text-xs font-mono text-neutral-500 dark:text-[#9ca3af]">
                    {info.inputFile || 'stdin'} → {info.outputFile || 'stdout'}
                  </span>
                </div>

                <div className="p-5 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
                        {t('info.inputFile')}
                      </label>
                      <input
                        type="text"
                        value={info.inputFile}
                        onChange={(e) => setInfo({ ...info, inputFile: e.target.value })}
                        className={cn(INPUT_CLS, 'font-mono')}
                      />
                      <p className="text-xs text-neutral-500 dark:text-[#6b7280] mt-1 leading-relaxed">
                        {t('info.stdinHint')}
                      </p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
                        {t('info.outputFile')}
                      </label>
                      <input
                        type="text"
                        value={info.outputFile}
                        onChange={(e) => setInfo({ ...info, outputFile: e.target.value })}
                        className={cn(INPUT_CLS, 'font-mono')}
                      />
                      <p className="text-xs text-neutral-500 dark:text-[#6b7280] mt-1 leading-relaxed">
                        {t('info.stdoutHint')}
                      </p>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
                        {t('info.timeLimit')}
                      </label>
                      <input
                        type="number"
                        min={250}
                        max={15000}
                        step={50}
                        value={info.timeLimit}
                        onChange={(e) => setInfo({ ...info, timeLimit: Number(e.target.value) })}
                        className={cn(INPUT_CLS, 'font-mono tabular-nums')}
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
                        {t('info.memoryLimit')}
                      </label>
                      <input
                        type="number"
                        min={4}
                        max={1024}
                        step={4}
                        value={info.memoryLimit}
                        onChange={(e) =>
                          setInfo({ ...info, memoryLimit: Number(e.target.value) })
                        }
                        className={cn(INPUT_CLS, 'font-mono tabular-nums')}
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-3 p-3.5 rounded-md border border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#111316] hover:border-neutral-300 dark:hover:border-[#3b414c] cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={info.interactive}
                      onChange={(e) => setInfo({ ...info, interactive: e.target.checked })}
                      className="mt-0.5 h-4 w-4 rounded border-neutral-300 dark:border-[#3b414c] text-blue-600 focus:ring-blue-500"
                    />
                    <div>
                      <div className="text-sm font-medium text-neutral-900 dark:text-[#eceef2]">
                        {t('info.interactive')}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-[#9ca3af] mt-0.5 leading-relaxed">
                        {t('info.interactiveHint')}
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              <div className="px-5 py-3 border-t border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#16181c] flex justify-end rounded-b-lg">
                <button type="submit" disabled={savingInfo} className={BTN_BLUE}>
                  {savingInfo ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>{t('info.saveInfo')}</span>
                </button>
              </div>
            </form>

            {/* Tags Panel */}
            <div className={cn(PANEL_CLS, 'xl:col-span-6 flex flex-col justify-between')}>
              <div>
                <div className="px-5 py-3.5 border-b border-[#e4e7ec] dark:border-[#2a2e35] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#eceef2]">
                      {t('info.tags')}
                    </h2>
                    <span className="text-xs font-mono tabular-nums text-neutral-500 dark:text-[#9ca3af]">
                      {tags.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={savingTags}
                    onClick={() => void handleSaveTags()}
                    className={BTN_PRIMARY}
                  >
                    {savingTags ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>{savingTags ? t('common.saving') : t('info.saveTags')}</span>
                  </button>
                </div>

                <div className="p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          addTag(tagInput);
                        }
                      }}
                      placeholder={t('info.tagsPlaceholder')}
                      className={cn(INPUT_CLS, 'flex-1')}
                    />
                    <button
                      type="button"
                      onClick={() => addTag(tagInput)}
                      className={cn(BTN_OUTLINE, 'shrink-0')}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t('info.addTag')}</span>
                    </button>
                  </div>

                  {/* Active Tags */}
                  <div className="flex flex-wrap gap-1.5 min-h-[56px] p-3 rounded-md border border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#111316] content-start">
                    {tags.length === 0 ? (
                      <span className="text-sm text-neutral-400 dark:text-[#6b7280] italic self-center">
                        {t('common.none')}
                      </span>
                    ) : (
                      tags.map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#d6dae2] dark:border-[#343a44] bg-white dark:bg-[#23272e] text-neutral-800 dark:text-[#eceef2] text-xs font-medium"
                        >
                          <span>{tag}</span>
                          <button
                            type="button"
                            onClick={() => removeTag(tag)}
                            aria-label={`${t('common.remove')} ${tag}`}
                            className="p-0.5 rounded text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>

                  {/* Suggested Tags */}
                  {suggestedTags.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-neutral-500 dark:text-[#6b7280]">
                        {t('info.addTag')}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {suggestedTags.map((pt) => (
                          <button
                            key={pt}
                            type="button"
                            onClick={() => addTag(pt)}
                            className="px-2 py-1 text-xs font-medium rounded-md border border-[#e4e7ec] dark:border-[#2a2e35] bg-white dark:bg-[#16181c] text-neutral-600 dark:text-[#9ca3af] hover:text-neutral-900 dark:hover:text-[#eceef2] hover:bg-[#f1f3f6] dark:hover:bg-[#23272e] transition-colors"
                          >
                            + {pt}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <ProblemAccessPanel />

          {/* Bottom Row: General Description & General Tutorial */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className={cn(PANEL_CLS, 'xl:col-span-6 flex flex-col')}>
              <div className="px-5 py-3.5 border-b border-[#e4e7ec] dark:border-[#2a2e35] flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#eceef2]">
                  {t('info.generalDescription')}
                </h2>
                <button
                  type="button"
                  disabled={savingDesc}
                  onClick={() => void handleSaveDescription()}
                  className={BTN_PRIMARY}
                >
                  {savingDesc ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{savingDesc ? t('common.saving') : t('info.saveDescription')}</span>
                </button>
              </div>
              <div className="p-5 flex-1">
                <textarea
                  rows={9}
                  value={description}
                  onChange={(e) => { dirtyRef.current.add('description'); setDescription(e.target.value); }}
                  placeholder={t('info.generalDescriptionPlaceholder')}
                  className={TEXTAREA_CLS}
                />
              </div>
            </div>

            <div className={cn(PANEL_CLS, 'xl:col-span-6 flex flex-col')}>
              <div className="px-5 py-3.5 border-b border-[#e4e7ec] dark:border-[#2a2e35] flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#eceef2]">
                  {t('info.generalTutorial')}
                </h2>
                <button
                  type="button"
                  disabled={savingTut}
                  onClick={() => void handleSaveTutorial()}
                  className={BTN_PRIMARY}
                >
                  {savingTut ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{savingTut ? t('common.saving') : t('info.saveTutorial')}</span>
                </button>
              </div>
              <div className="p-5 flex-1">
                <textarea
                  rows={9}
                  value={tutorial}
                  onChange={(e) => { dirtyRef.current.add('tutorial'); setTutorial(e.target.value); }}
                  placeholder={t('info.generalTutorialPlaceholder')}
                  className={TEXTAREA_CLS}
                />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
