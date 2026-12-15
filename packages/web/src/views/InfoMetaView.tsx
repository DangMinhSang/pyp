import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  Cpu,
  FileText,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Tag,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import { Badge } from '../components/Badge';
import { EmptyProblemState } from '../components/EmptyProblemState';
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

const CARD_CLS =
  'rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-sm dark:shadow-none';
const INPUT_CLS =
  'w-full h-10 px-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-colors';

export function InfoMetaView() {
  const {
    activeProblemId,
    activeProblemBundle,
    problemPrefetchState,
    updateProblemCache,
    toast,
  } = useApp();
  const { t } = useI18n();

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

  const [savingInfo, setSavingInfo] = useState(false);
  const [savingDesc, setSavingDesc] = useState(false);
  const [savingTut, setSavingTut] = useState(false);
  const [savingTags, setSavingTags] = useState(false);

  const fallbackFetchedRef = useRef<number | null>(null);

  const isPrefetchingThis = Boolean(
    problemPrefetchState?.loading && problemPrefetchState.problemId === activeProblemId
  );

  const loadAll = useCallback(async () => {
    if (!activeProblemId) return;
    setLoading(true);
    try {
      const [infoRes, descRes, tutRes, tagsRes] = await Promise.all([
        api.callPolygon<ProblemInfo>('problem.info', { problemId: activeProblemId }),
        api
          .callPolygon<string>('problem.viewGeneralDescription', { problemId: activeProblemId })
          .catch(() => ''),
        api
          .callPolygon<string>('problem.viewGeneralTutorial', { problemId: activeProblemId })
          .catch(() => ''),
        api
          .callPolygon<string[]>('problem.viewTags', { problemId: activeProblemId })
          .catch(() => []),
      ]);
      const nextInfo = infoRes ?? DEFAULT_INFO;
      const nextDesc = typeof descRes === 'string' ? descRes : '';
      const nextTut = typeof tutRes === 'string' ? tutRes : '';
      const nextTags = Array.isArray(tagsRes) ? tagsRes : [];

      setInfo(nextInfo);
      setDescription(nextDesc);
      setTutorial(nextTut);
      setTags(nextTags);

      updateProblemCache(activeProblemId, {
        info: nextInfo,
        generalDescription: nextDesc,
        generalTutorial: nextTut,
        tags: nextTags,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [activeProblemId, toast, updateProblemCache]);

  // Reset form defaults when switching to an uncached problem
  useEffect(() => {
    fallbackFetchedRef.current = null;
    setTagInput('');
    if (!activeProblemBundle) {
      setInfo(DEFAULT_INFO);
      setDescription('');
      setTutorial('');
      setTags([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProblemId]);

  // Hydrate each slice immediately from activeProblemBundle as batches arrive
  useEffect(() => {
    if (activeProblemBundle?.info) {
      setInfo(activeProblemBundle.info);
    }
  }, [activeProblemId, activeProblemBundle?.info]);

  useEffect(() => {
    if (activeProblemBundle?.generalDescription !== undefined) {
      setDescription(activeProblemBundle.generalDescription);
    }
  }, [activeProblemId, activeProblemBundle?.generalDescription]);

  useEffect(() => {
    if (activeProblemBundle?.generalTutorial !== undefined) {
      setTutorial(activeProblemBundle.generalTutorial);
    }
  }, [activeProblemId, activeProblemBundle?.generalTutorial]);

  useEffect(() => {
    if (activeProblemBundle?.tags !== undefined) {
      setTags(activeProblemBundle.tags);
    }
  }, [activeProblemId, activeProblemBundle?.tags]);

  // Fallback individual fetch ONLY when not cached AND not currently being prefetched
  useEffect(() => {
    if (!activeProblemId || isPrefetchingThis) return;
    const hasCoreInfo =
      activeProblemBundle?.info !== undefined &&
      activeProblemBundle?.generalDescription !== undefined &&
      activeProblemBundle?.generalTutorial !== undefined &&
      activeProblemBundle?.tags !== undefined;
    if (!hasCoreInfo && fallbackFetchedRef.current !== activeProblemId) {
      fallbackFetchedRef.current = activeProblemId;
      void loadAll();
    }
  }, [
    activeProblemId,
    activeProblemBundle?.info,
    activeProblemBundle?.generalDescription,
    activeProblemBundle?.generalTutorial,
    activeProblemBundle?.tags,
    isPrefetchingThis,
    loadAll,
  ]);

  if (!activeProblemId) {
    return <EmptyProblemState />;
  }

  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingInfo(true);
    const updatedInfo: ProblemInfo = {
      inputFile: info.inputFile.trim() || 'stdin',
      outputFile: info.outputFile.trim() || 'stdout',
      timeLimit: Number(info.timeLimit),
      memoryLimit: Number(info.memoryLimit),
      interactive: info.interactive,
    };
    try {
      await api.callPolygon('problem.updateInfo', {
        problemId: activeProblemId,
        ...updatedInfo,
      });
      setInfo(updatedInfo);
      updateProblemCache(activeProblemId, { info: updatedInfo });
      toast.success(t('info.infoSaved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingInfo(false);
    }
  };

  const handleSaveDescription = async () => {
    setSavingDesc(true);
    try {
      await api.callPolygon('problem.saveGeneralDescription', {
        problemId: activeProblemId,
        description,
      });
      updateProblemCache(activeProblemId, { generalDescription: description });
      toast.success(t('common.saved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingDesc(false);
    }
  };

  const handleSaveTutorial = async () => {
    setSavingTut(true);
    try {
      await api.callPolygon('problem.saveGeneralTutorial', {
        problemId: activeProblemId,
        tutorial,
      });
      updateProblemCache(activeProblemId, { generalTutorial: tutorial });
      toast.success(t('common.saved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingTut(false);
    }
  };

  const addTag = (raw: string) => {
    const cleaned = raw.trim().toLowerCase();
    if (!cleaned) return;
    if (!tags.includes(cleaned)) {
      setTags((prev) => [...prev, cleaned]);
    }
    setTagInput('');
  };

  const removeTag = (tag: string) => {
    setTags((prev) => prev.filter((item) => item !== tag));
  };

  const handleSaveTags = async () => {
    setSavingTags(true);
    try {
      await api.callPolygon('problem.saveTags', {
        problemId: activeProblemId,
        tags: tags.join(','),
      });
      updateProblemCache(activeProblemId, { tags });
      toast.success(t('common.saved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingTags(false);
    }
  };

  const hasInfoData = activeProblemBundle?.info !== undefined;
  const showInitialSpinner = !hasInfoData && (loading || isPrefetchingThis);
  const suggestedTags = POPULAR_TAGS.filter((pt) => !tags.includes(pt));

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25">
              <Info className="w-5 h-5" />
            </span>
            <span>{t('info.title')}</span>
          </h1>
          <div className="flex flex-wrap items-center gap-2.5 mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
              Problem #{activeProblemId}
            </span>
            {hasInfoData && (
              <>
                <span className="text-slate-300 dark:text-slate-600">•</span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-slate-400" />
                  <span className="font-mono">{info.timeLimit} ms</span>
                </span>
                <span className="text-slate-300 dark:text-slate-600">•</span>
                <span className="inline-flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-slate-400" />
                  <span className="font-mono">{info.memoryLimit} MB</span>
                </span>
                {info.interactive && <Badge tone="purple">{t('info.interactive')}</Badge>}
              </>
            )}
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
            ) : hasInfoData && !loading ? (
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
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
        >
          <RefreshCw className={cn('w-4 h-4', (loading || isPrefetchingThis) && 'animate-spin')} />
          <span>{t('common.refresh')}</span>
        </button>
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
          {/* Top Row: Limits & I/O + Tags */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
            {/* Limits & I/O Card */}
            <form
              onSubmit={handleSaveInfo}
              className={cn(CARD_CLS, 'xl:col-span-6 p-6 flex flex-col justify-between gap-5')}
            >
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
                    <SlidersHorizontal className="w-4 h-4 text-indigo-500" />
                    <span>{t('info.basicSettings')}</span>
                  </h2>
                  <Badge tone="neutral">
                    {info.inputFile || 'stdin'} → {info.outputFile || 'stdout'}
                  </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                      {t('info.inputFile')}
                    </label>
                    <input
                      type="text"
                      value={info.inputFile}
                      onChange={(e) => setInfo({ ...info, inputFile: e.target.value })}
                      className={cn(INPUT_CLS, 'font-mono')}
                    />
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                      {t('info.stdinHint')}
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                      {t('info.outputFile')}
                    </label>
                    <input
                      type="text"
                      value={info.outputFile}
                      onChange={(e) => setInfo({ ...info, outputFile: e.target.value })}
                      className={cn(INPUT_CLS, 'font-mono')}
                    />
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                      {t('info.stdoutHint')}
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                      {t('info.timeLimit')}
                    </label>
                    <input
                      type="number"
                      min={250}
                      max={15000}
                      step={50}
                      value={info.timeLimit}
                      onChange={(e) => setInfo({ ...info, timeLimit: Number(e.target.value) })}
                      className={cn(INPUT_CLS, 'font-mono')}
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                      {t('info.memoryLimit')}
                    </label>
                    <input
                      type="number"
                      min={4}
                      max={2048}
                      step={4}
                      value={info.memoryLimit}
                      onChange={(e) => setInfo({ ...info, memoryLimit: Number(e.target.value) })}
                      className={cn(INPUT_CLS, 'font-mono')}
                    />
                  </div>
                </div>

                <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-950/70 hover:border-indigo-400/60 dark:hover:border-indigo-500/50 cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={info.interactive}
                    onChange={(e) => setInfo({ ...info, interactive: e.target.checked })}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t('info.interactive')}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      {t('info.interactiveHint')}
                    </div>
                  </div>
                </label>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="submit"
                  disabled={savingInfo}
                  className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm disabled:opacity-50 transition-colors"
                >
                  {savingInfo ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>{t('info.saveInfo')}</span>
                </button>
              </div>
            </form>

            {/* Tag Chip Card */}
            <div className={cn(CARD_CLS, 'xl:col-span-6 p-6 flex flex-col justify-between gap-5')}>
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
                    <Tag className="w-4 h-4 text-emerald-500" />
                    <span>{t('info.tags')}</span>
                    <Badge tone="emerald">{tags.length}</Badge>
                  </h2>
                  <button
                    type="button"
                    disabled={savingTags}
                    onClick={() => void handleSaveTags()}
                    className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm disabled:opacity-50 transition-colors"
                  >
                    {savingTags ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>{savingTags ? t('common.saving') : t('info.saveTags')}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2.5">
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
                    className="inline-flex items-center gap-1.5 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 shrink-0 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t('info.addTag')}</span>
                  </button>
                </div>

                {/* Active Tags */}
                <div className="flex flex-wrap gap-2 min-h-[60px] p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-950/70 content-start">
                  {tags.length === 0 ? (
                    <span className="text-sm text-slate-500 dark:text-slate-400 italic self-center">
                      {t('common.none')}
                    </span>
                  ) : (
                    tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-500/15 border border-indigo-500/35 text-indigo-700 dark:text-indigo-200 text-sm font-medium"
                      >
                        <span>{tag}</span>
                        <button
                          type="button"
                          onClick={() => removeTag(tag)}
                          aria-label={`Remove ${tag}`}
                          className="p-0.5 rounded hover:bg-rose-500/20 hover:text-rose-600 dark:hover:text-rose-300 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))
                  )}
                </div>

                {/* Suggested Popular Tags */}
                {suggestedTags.length > 0 && (
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                      Quick add
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {suggestedTags.map((pt) => (
                        <button
                          key={pt}
                          type="button"
                          onClick={() => addTag(pt)}
                          className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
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

          {/* Bottom Row: General Description & General Tutorial Side-by-Side */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            {/* General Description */}
            <div className={cn(CARD_CLS, 'xl:col-span-6 p-6 space-y-4')}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
                  <FileText className="w-4 h-4 text-sky-500" />
                  <span>{t('info.generalDescription')}</span>
                </h2>
                <button
                  type="button"
                  disabled={savingDesc}
                  onClick={() => void handleSaveDescription()}
                  className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm disabled:opacity-50 transition-colors"
                >
                  {savingDesc ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>{savingDesc ? t('common.saving') : t('info.saveDescription')}</span>
                </button>
              </div>
              <textarea
                rows={9}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('info.generalDescriptionPlaceholder')}
                className="w-full p-4 text-sm font-mono leading-relaxed rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 resize-y transition-colors"
              />
            </div>

            {/* General Tutorial */}
            <div className={cn(CARD_CLS, 'xl:col-span-6 p-6 space-y-4')}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
                  <FileText className="w-4 h-4 text-amber-500" />
                  <span>{t('info.generalTutorial')}</span>
                </h2>
                <button
                  type="button"
                  disabled={savingTut}
                  onClick={() => void handleSaveTutorial()}
                  className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm disabled:opacity-50 transition-colors"
                >
                  {savingTut ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>{savingTut ? t('common.saving') : t('info.saveTutorial')}</span>
                </button>
              </div>
              <textarea
                rows={9}
                value={tutorial}
                onChange={(e) => setTutorial(e.target.value)}
                placeholder={t('info.generalTutorialPlaceholder')}
                className="w-full p-4 text-sm font-mono leading-relaxed rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 resize-y transition-colors"
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
