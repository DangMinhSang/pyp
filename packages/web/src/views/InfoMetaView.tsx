import React, { useCallback, useEffect, useState } from 'react';
import { Info, Loader2, Plus, RefreshCw, Save, Tag, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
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

export function InfoMetaView() {
  const { activeProblemId, toast } = useApp();
  const { t } = useI18n();

  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<ProblemInfo>({
    inputFile: 'stdin',
    outputFile: 'stdout',
    timeLimit: 1000,
    memoryLimit: 256,
    interactive: false,
  });
  const [description, setDescription] = useState('');
  const [tutorial, setTutorial] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');

  const [savingInfo, setSavingInfo] = useState(false);
  const [savingDesc, setSavingDesc] = useState(false);
  const [savingTut, setSavingTut] = useState(false);
  const [savingTags, setSavingTags] = useState(false);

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
      if (infoRes) setInfo(infoRes);
      setDescription(typeof descRes === 'string' ? descRes : '');
      setTutorial(typeof tutRes === 'string' ? tutRes : '');
      setTags(Array.isArray(tagsRes) ? tagsRes : []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [activeProblemId, toast]);

  useEffect(() => {
    if (activeProblemId) void loadAll();
  }, [activeProblemId, loadAll]);

  if (!activeProblemId) {
    return <EmptyProblemState />;
  }

  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingInfo(true);
    try {
      await api.callPolygon('problem.updateInfo', {
        problemId: activeProblemId,
        inputFile: info.inputFile.trim() || 'stdin',
        outputFile: info.outputFile.trim() || 'stdout',
        timeLimit: Number(info.timeLimit),
        memoryLimit: Number(info.memoryLimit),
        interactive: info.interactive,
      });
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
      toast.success(t('common.saved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingTags(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Info className="w-5 h-5 text-indigo-500" />
            {t('info.title')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 font-mono">
            Problem #{activeProblemId}
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800"
        >
          <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
          <span>{t('common.refresh')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Limits & I/O */}
        <form
          onSubmit={handleSaveInfo}
          className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold">{t('info.basicSettings')}</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">{t('info.inputFile')}</label>
              <input
                type="text"
                value={info.inputFile}
                onChange={(e) => setInfo({ ...info, inputFile: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              />
              <p className="text-[11px] text-slate-400 mt-1">{t('info.stdinHint')}</p>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">{t('info.outputFile')}</label>
              <input
                type="text"
                value={info.outputFile}
                onChange={(e) => setInfo({ ...info, outputFile: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              />
              <p className="text-[11px] text-slate-400 mt-1">{t('info.stdoutHint')}</p>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">{t('info.timeLimit')}</label>
              <input
                type="number"
                min={250}
                max={15000}
                step={50}
                value={info.timeLimit}
                onChange={(e) => setInfo({ ...info, timeLimit: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">{t('info.memoryLimit')}</label>
              <input
                type="number"
                min={4}
                max={2048}
                step={4}
                value={info.memoryLimit}
                onChange={(e) => setInfo({ ...info, memoryLimit: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 cursor-pointer">
            <input
              type="checkbox"
              checked={info.interactive}
              onChange={(e) => setInfo({ ...info, interactive: e.target.checked })}
              className="mt-0.5 rounded text-indigo-600"
            />
            <div>
              <div className="text-xs font-semibold">{t('info.interactive')}</div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                {t('info.interactiveHint')}
              </div>
            </div>
          </label>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingInfo}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              {savingInfo ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{t('info.saveInfo')}</span>
            </button>
          </div>
        </form>

        {/* Tag Chip Editor */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Tag className="w-4 h-4 text-emerald-500" />
              {t('info.tags')}
            </h2>
            <button
              type="button"
              disabled={savingTags}
              onClick={() => void handleSaveTags()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingTags ? t('common.saving') : t('info.saveTags')}</span>
            </button>
          </div>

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
              className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            <button
              type="button"
              onClick={() => addTag(tagInput)}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('info.addTag')}</span>
            </button>
          </div>

          {/* Current Tags */}
          <div className="flex flex-wrap gap-1.5 min-h-[42px] p-2.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60">
            {tags.length === 0 ? (
              <span className="text-xs text-slate-400 italic">{t('common.none')}</span>
            ) : (
              tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-xs font-medium"
                >
                  <span>{tag}</span>
                  <button
                    type="button"
                    onClick={() => removeTag(tag)}
                    className="hover:text-rose-500"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))
            )}
          </div>

          {/* Quick Add Popular Tags */}
          <div>
            <div className="text-[11px] text-slate-500 mb-1.5">Quick add:</div>
            <div className="flex flex-wrap gap-1">
              {POPULAR_TAGS.filter((pt) => !tags.includes(pt)).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => addTag(pt)}
                  className="px-2 py-0.5 text-[11px] rounded border border-slate-200 dark:border-zinc-800 hover:border-indigo-400 text-slate-600 dark:text-zinc-400"
                >
                  + {pt}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* General Description */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{t('info.generalDescription')}</h2>
            <button
              type="button"
              disabled={savingDesc}
              onClick={() => void handleSaveDescription()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingDesc ? t('common.saving') : t('info.saveDescription')}</span>
            </button>
          </div>
          <textarea
            rows={7}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('info.generalDescriptionPlaceholder')}
            className="w-full p-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
        </div>

        {/* General Tutorial */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{t('info.generalTutorial')}</h2>
            <button
              type="button"
              disabled={savingTut}
              onClick={() => void handleSaveTutorial()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingTut ? t('common.saving') : t('info.saveTutorial')}</span>
            </button>
          </div>
          <textarea
            rows={7}
            value={tutorial}
            onChange={(e) => setTutorial(e.target.value)}
            placeholder={t('info.generalTutorialPlaceholder')}
            className="w-full p-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
        </div>
      </div>
    </div>
  );
}
