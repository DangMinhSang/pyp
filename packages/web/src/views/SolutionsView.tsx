import React, { useCallback, useEffect, useState } from 'react';
import {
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

export function SolutionsView() {
  const { activeProblemId, toast } = useApp();
  const { t } = useI18n();

  const [solutions, setSolutions] = useState<PolygonSolution[]>([]);
  const [loading, setLoading] = useState(false);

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

  const loadSolutions = useCallback(async () => {
    if (!activeProblemId) return;
    setLoading(true);
    try {
      const res = await api.callPolygon<PolygonSolution[]>('problem.solutions', {
        problemId: activeProblemId,
      });
      setSolutions(Array.isArray(res) ? res : []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [activeProblemId, toast]);

  useEffect(() => {
    if (activeProblemId) void loadSolutions();
  }, [activeProblemId, loadSolutions]);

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

  const handleDownloadSolution = async (sol: PolygonSolution) => {
    try {
      const res = await api.downloadPolygon(
        'problem.viewSolution',
        { problemId: activeProblemId, name: sol.name },
        sol.name
      );
      if (res.savedPath) toast.success(`Saved to ${res.savedPath}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Code2 className="w-5 h-5 text-indigo-500" />
            {t('solutions.title')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 font-mono">
            Problem #{activeProblemId}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openAddSolution('create')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('solutions.addSolution')}</span>
          </button>
          <button
            type="button"
            onClick={() => openAddSolution('upload')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
          >
            <Upload className="w-3.5 h-3.5 text-emerald-500" />
            <span>{t('solutions.uploadSolution')}</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadSolutions()}
            className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Tag Legend Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        {SOLUTION_TAGS.map((item) => (
          <span
            key={item.tag}
            className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-zinc-400 mr-2"
          >
            <SolutionTagBadge tag={item.tag} />
            <span className="hidden md:inline">{t.raw(`solutions.tags.${item.tag}`)}</span>
          </span>
        ))}
      </div>

      {/* Solutions Table */}
      <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/60 text-[11px] uppercase text-slate-500">
                <th className="py-2.5 px-3 font-semibold">{t('solutions.name')}</th>
                <th className="py-2.5 px-3 font-semibold">{t('solutions.tag')}</th>
                <th className="py-2.5 px-3 font-semibold">{t('solutions.sourceType')}</th>
                <th className="py-2.5 px-3 font-semibold">{t('files.size')}</th>
                <th className="py-2.5 px-3 font-semibold">Modified</th>
                <th className="py-2.5 px-3 font-semibold text-right">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-zinc-800/80">
              {loading && solutions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
                    {t('common.loading')}
                  </td>
                </tr>
              ) : solutions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    {t('solutions.noSolutions')}
                  </td>
                </tr>
              ) : (
                solutions.map((sol) => (
                  <tr
                    key={sol.name}
                    className="hover:bg-slate-50 dark:hover:bg-zinc-800/40"
                  >
                    <td className="py-2.5 px-3 font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                      {sol.name}
                    </td>
                    <td className="py-2.5 px-3">
                      <SolutionTagBadge tag={sol.tag} />
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500">
                      {sol.sourceType || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono">{formatBytes(sol.length)}</td>
                    <td className="py-2.5 px-3 text-slate-500">
                      {formatTimestamp(sol.modificationTimeSeconds)}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openEditSolution(sol)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                        >
                          <Edit3 className="w-3 h-3" />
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
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                        >
                          <Tags className="w-3 h-3 text-amber-500" />
                          <span>{t('solutions.extraTags')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownloadSolution(sol)}
                          className="p-1.5 rounded-md border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                          title={t('common.download')}
                        >
                          <Download className="w-3 h-3" />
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
          <div className="px-4 py-2 border-t border-slate-200 dark:border-zinc-800 text-[11px] text-slate-500 flex items-center justify-between">
            <span>{t('common.itemsCount', { count: solutions.length })}</span>
            <Badge tone="emerald">
              MAIN: {solutions.find((s) => s.tag === 'MA')?.name || 'None'}
            </Badge>
          </div>
        )}
      </div>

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
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="solution-form"
              disabled={savingSol}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">{t('solutions.name')}</label>
              <input
                type="text"
                value={solName}
                disabled={modalMode === 'edit'}
                onChange={(e) => setSolName(e.target.value)}
                placeholder="sol_main.cpp"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t('solutions.tag')}</label>
              <select
                value={solTag}
                onChange={(e) => setSolTag(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              >
                {SOLUTION_TAGS.map((st) => (
                  <option key={st.tag} value={st.tag}>
                    {st.tag} — {t.raw(`solutions.tags.${st.tag}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t('solutions.sourceType')}</label>
              <input
                list="sol-source-types"
                value={solSourceType}
                onChange={(e) => setSolSourceType(e.target.value)}
                placeholder="cpp.g++17"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              />
              <datalist id="sol-source-types">
                {COMMON_SOURCE_TYPES.map((st) => (
                  <option key={st} value={st} />
                ))}
              </datalist>
            </div>
          </div>

          {modalMode === 'upload' ? (
            <div className="p-6 rounded-lg border-2 border-dashed border-slate-300 dark:border-zinc-700 text-center">
              <input
                type="file"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setUploadFile(f);
                  if (f && !solName) setSolName(f.name);
                }}
                className="text-xs"
              />
              {uploadFile && (
                <div className="text-xs font-mono text-emerald-500 mt-2">
                  {uploadFile.name} ({formatBytes(uploadFile.size)})
                </div>
              )}
            </div>
          ) : loadingCode ? (
            <div className="py-10 text-center text-xs text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
              {t('common.loading')}
            </div>
          ) : (
            <CodeEditor
              value={solCode}
              onChange={setSolCode}
              label={solName || t('solutions.sourceCode')}
              minHeight="340px"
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
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={savingExtra || !extraScopeValue.trim()}
              onClick={() => void handleExtraTagAction(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('common.remove')}</span>
            </button>
            <button
              type="button"
              disabled={savingExtra || !extraScopeValue.trim()}
              onClick={() => void handleExtraTagAction(false)}
              className="inline-flex items-center gap-1 px-4 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{t('solutions.addExtraTag')}</span>
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setExtraScope('testGroup')}
              className={cn(
                'flex-1 py-1.5 text-xs font-medium rounded-lg border',
                extraScope === 'testGroup'
                  ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-zinc-700'
              )}
            >
              {t('tests.group')}
            </button>
            <button
              type="button"
              onClick={() => setExtraScope('testset')}
              className={cn(
                'flex-1 py-1.5 text-xs font-medium rounded-lg border',
                extraScope === 'testset'
                  ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-zinc-700'
              )}
            >
              {t('tests.testset')}
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">
              {extraScope === 'testGroup' ? t('tests.groupName') : t('tests.testset')}
            </label>
            <input
              type="text"
              value={extraScopeValue}
              onChange={(e) => setExtraScopeValue(e.target.value)}
              placeholder={extraScope === 'testGroup' ? 'subtask1' : 'tests'}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">{t('solutions.tag')}</label>
            <select
              value={extraTag}
              onChange={(e) => setExtraTag(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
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
