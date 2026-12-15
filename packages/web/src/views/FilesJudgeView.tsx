import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  FileCode2,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Shield,
  TerminalSquare,
  Upload,
  Wrench,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import {
  cn,
  COMMON_SOURCE_TYPES,
  formatBytes,
  formatTimestamp,
  STANDARD_CHECKERS,
} from '../lib/utils';
import { Badge } from '../components/Badge';
import { CodeEditor } from '../components/CodeEditor';
import { EmptyProblemState } from '../components/EmptyProblemState';
import { Modal } from '../components/Modal';
import type {
  PolygonFile,
  PolygonFilesResponse,
  PolygonValidatorTest,
} from '../types/polygon';

type SubTab = 'files' | 'checker' | 'validator' | 'interactor';
type FileCategory = 'source' | 'resource' | 'aux';

export function FilesJudgeView() {
  const { activeProblemId, toast } = useApp();
  const { t } = useI18n();

  const [subTab, setSubTab] = useState<SubTab>('files');
  const [fileCategory, setFileCategory] = useState<FileCategory>('source');

  const [loading, setLoading] = useState(false);
  const [filesData, setFilesData] = useState<PolygonFilesResponse>({
    sourceFiles: [],
    resourceFiles: [],
    auxFiles: [],
  });
  const [checker, setChecker] = useState('');
  const [checkerInput, setCheckerInput] = useState('');
  const [validator, setValidator] = useState('');
  const [validatorInput, setValidatorInput] = useState('');
  const [interactor, setInteractor] = useState('');
  const [interactorInput, setInteractorInput] = useState('');
  const [validatorTests, setValidatorTests] = useState<PolygonValidatorTest[]>([]);

  // File editor / upload modal
  const [fileModalOpen, setFileModalOpen] = useState(false);
  const [fileModalMode, setFileModalMode] = useState<'create' | 'edit' | 'upload'>('create');
  const [editFileType, setEditFileType] = useState<FileCategory>('source');
  const [editFileName, setEditFileName] = useState('');
  const [editFileContent, setEditFileContent] = useState('');
  const [editSourceType, setEditSourceType] = useState('');
  const [editForTypes, setEditForTypes] = useState('');
  const [editStages, setEditStages] = useState<string[]>([]);
  const [editAssets, setEditAssets] = useState<string[]>([]);
  const [uploadBinaryFile, setUploadBinaryFile] = useState<File | null>(null);
  const [savingFile, setSavingFile] = useState(false);
  const [loadingFileContent, setLoadingFileContent] = useState(false);

  // Validator test modal
  const [valTestModalOpen, setValTestModalOpen] = useState(false);
  const [valTestIndex, setValTestIndex] = useState<number>(1);
  const [valTestInput, setValTestInput] = useState('');
  const [valTestVerdict, setValTestVerdict] = useState<'VALID' | 'INVALID'>('VALID');
  const [valTestGroup, setValTestGroup] = useState('');
  const [valTestTestset, setValTestTestset] = useState('');
  const [savingValTest, setSavingValTest] = useState(false);

  const [settingJudge, setSettingJudge] = useState(false);

  const loadAll = useCallback(async () => {
    if (!activeProblemId) return;
    setLoading(true);
    try {
      const [filesRes, chkRes, valRes, intRes, valTestsRes] = await Promise.all([
        api
          .callPolygon<PolygonFilesResponse>('problem.files', { problemId: activeProblemId })
          .catch(() => ({ sourceFiles: [], resourceFiles: [], auxFiles: [] })),
        api
          .callPolygon<string>('problem.checker', { problemId: activeProblemId })
          .catch(() => ''),
        api
          .callPolygon<string>('problem.validator', { problemId: activeProblemId })
          .catch(() => ''),
        api
          .callPolygon<string>('problem.interactor', { problemId: activeProblemId })
          .catch(() => ''),
        api
          .callPolygon<PolygonValidatorTest[]>('problem.validatorTests', {
            problemId: activeProblemId,
          })
          .catch(() => []),
      ]);

      setFilesData({
        sourceFiles: filesRes?.sourceFiles ?? [],
        resourceFiles: filesRes?.resourceFiles ?? [],
        auxFiles: filesRes?.auxFiles ?? [],
      });
      const chk = typeof chkRes === 'string' ? chkRes : '';
      const val = typeof valRes === 'string' ? valRes : '';
      const inter = typeof intRes === 'string' ? intRes : '';
      setChecker(chk);
      setCheckerInput(chk);
      setValidator(val);
      setValidatorInput(val);
      setInteractor(inter);
      setInteractorInput(inter);
      setValidatorTests(Array.isArray(valTestsRes) ? valTestsRes : []);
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

  const currentFiles: PolygonFile[] =
    fileCategory === 'source'
      ? filesData.sourceFiles
      : fileCategory === 'resource'
        ? filesData.resourceFiles
        : filesData.auxFiles;

  const openNewFileModal = (mode: 'create' | 'upload') => {
    setFileModalMode(mode);
    setEditFileType(fileCategory);
    setEditFileName('');
    setEditFileContent('');
    setEditSourceType(fileCategory === 'source' ? 'cpp.g++17' : '');
    setEditForTypes('');
    setEditStages([]);
    setEditAssets([]);
    setUploadBinaryFile(null);
    setFileModalOpen(true);
  };

  const openEditFileModal = async (file: PolygonFile, cat: FileCategory) => {
    setFileModalMode('edit');
    setEditFileType(cat);
    setEditFileName(file.name);
    setEditSourceType(file.sourceType ?? '');
    setEditForTypes(file.resourceAdvancedProperties?.forTypes ?? '');
    setEditStages(file.resourceAdvancedProperties?.stages ?? []);
    setEditAssets(file.resourceAdvancedProperties?.assets ?? []);
    setEditFileContent('');
    setFileModalOpen(true);
    setLoadingFileContent(true);
    try {
      const content = await api.callPolygon<string>('problem.viewFile', {
        problemId: activeProblemId,
        type: cat,
        name: file.name,
      });
      setEditFileContent(typeof content === 'string' ? content : String(content ?? ''));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingFileContent(false);
    }
  };

  const handleSaveFile = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetName = editFileName.trim() || uploadBinaryFile?.name || '';
    if (!targetName) {
      toast.warning(`${t('files.filename')} ${t('common.required')}`);
      return;
    }
    setSavingFile(true);
    try {
      const commonParams: Record<string, unknown> = {
        problemId: activeProblemId,
        type: editFileType,
        name: targetName,
        sourceType: editFileType === 'source' && editSourceType ? editSourceType : undefined,
        forTypes: editFileType === 'resource' && editForTypes ? editForTypes : undefined,
        stages:
          editFileType === 'resource' && editStages.length > 0
            ? editStages.join(';')
            : undefined,
        assets:
          editFileType === 'resource' && editAssets.length > 0
            ? editAssets.join(';')
            : undefined,
      };

      if (fileModalMode === 'upload' && uploadBinaryFile) {
        await api.uploadPolygonFile('problem.saveFile', {
          file: uploadBinaryFile,
          fileField: 'file',
          params: commonParams,
        });
      } else {
        await api.callPolygon('problem.saveFile', {
          ...commonParams,
          file: editFileContent,
        });
      }

      toast.success(t('files.fileSaved', { name: targetName }));
      setFileModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingFile(false);
    }
  };

  const handleDownloadFile = async (file: PolygonFile, cat: FileCategory) => {
    try {
      const res = await api.downloadPolygon(
        'problem.viewFile',
        { problemId: activeProblemId, type: cat, name: file.name },
        file.name
      );
      if (res.savedPath) toast.success(`Saved to ${res.savedPath}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSetChecker = async (target?: string) => {
    const val = (target ?? checkerInput).trim();
    if (!val) return;
    setSettingJudge(true);
    try {
      await api.callPolygon('problem.setChecker', {
        problemId: activeProblemId,
        checker: val,
      });
      setChecker(val);
      setCheckerInput(val);
      toast.success(`${t('files.checker')}: ${val}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSettingJudge(false);
    }
  };

  const handleSetValidator = async (target?: string) => {
    const val = (target ?? validatorInput).trim();
    if (!val) return;
    setSettingJudge(true);
    try {
      await api.callPolygon('problem.setValidator', {
        problemId: activeProblemId,
        validator: val,
      });
      setValidator(val);
      setValidatorInput(val);
      toast.success(`${t('files.validator')}: ${val}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSettingJudge(false);
    }
  };

  const handleSetInteractor = async (target?: string) => {
    const val = (target ?? interactorInput).trim();
    if (!val) return;
    setSettingJudge(true);
    try {
      await api.callPolygon('problem.setInteractor', {
        problemId: activeProblemId,
        interactor: val,
      });
      setInteractor(val);
      setInteractorInput(val);
      toast.success(`${t('files.interactor')}: ${val}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSettingJudge(false);
    }
  };

  const openAddValidatorTest = () => {
    const nextIdx =
      validatorTests.reduce((mx, item) => Math.max(mx, item.index), 0) + 1;
    setValTestIndex(nextIdx);
    setValTestInput('');
    setValTestVerdict('VALID');
    setValTestGroup('');
    setValTestTestset('');
    setValTestModalOpen(true);
  };

  const openEditValidatorTest = (vt: PolygonValidatorTest) => {
    setValTestIndex(vt.index);
    setValTestInput(vt.input || '');
    const v = vt.expectedVerdict ?? vt.verdict;
    setValTestVerdict(v === 'INVALID' ? 'INVALID' : 'VALID');
    setValTestGroup(vt.group || '');
    setValTestTestset(vt.testset || '');
    setValTestModalOpen(true);
  };

  const handleSaveValidatorTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingValTest(true);
    try {
      await api.callPolygon('problem.saveValidatorTest', {
        problemId: activeProblemId,
        testIndex: valTestIndex,
        testInput: valTestInput,
        testVerdict: valTestVerdict,
        testGroup: valTestGroup.trim() || undefined,
        testset: valTestTestset.trim() || undefined,
      });
      toast.success(t('tests.testSaved', { index: valTestIndex }));
      setValTestModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingValTest(false);
    }
  };

  const toggleMulti = (list: string[], value: string, setter: (next: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <FileCode2 className="w-5 h-5 text-indigo-500" />
            {t('files.title')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 font-mono">
            Problem #{activeProblemId}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-100/80 dark:bg-zinc-900 p-0.5 text-xs">
            {(
              [
                { id: 'files', label: t('nav.files'), icon: FileCode2 },
                { id: 'checker', label: t('files.checker'), icon: CheckCircle2 },
                { id: 'validator', label: t('files.validator'), icon: Shield },
                { id: 'interactor', label: t('files.interactor'), icon: TerminalSquare },
              ] as Array<{ id: SubTab; label: string; icon: React.ComponentType<{ className?: string }> }>
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition-colors',
                    subTab === tab.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAll()}
            className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* FILES TAB */}
      {subTab === 'files' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-0.5 text-xs">
              {(
                [
                  { id: 'source', label: t('files.sourceFiles'), count: filesData.sourceFiles.length },
                  { id: 'resource', label: t('files.resourceFiles'), count: filesData.resourceFiles.length },
                  { id: 'aux', label: t('files.auxFiles'), count: filesData.auxFiles.length },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFileCategory(cat.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium',
                    fileCategory === cat.id
                      ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'text-slate-600 dark:text-zinc-400'
                  )}
                >
                  <span>{cat.label}</span>
                  <span className="font-mono text-[10px] opacity-75">({cat.count})</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openNewFileModal('create')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('files.newFile')}</span>
              </button>
              <button
                type="button"
                onClick={() => openNewFileModal('upload')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-500" />
                <span>{t('files.uploadFile')}</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/60 text-[11px] uppercase text-slate-500">
                    <th className="py-2.5 px-3 font-semibold">{t('files.filename')}</th>
                    <th className="py-2.5 px-3 font-semibold">{t('files.sourceType')}</th>
                    <th className="py-2.5 px-3 font-semibold">{t('files.size')}</th>
                    <th className="py-2.5 px-3 font-semibold">Modified</th>
                    <th className="py-2.5 px-3 font-semibold text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-zinc-800/80">
                  {currentFiles.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-500">
                        {t('files.noFiles')}
                      </td>
                    </tr>
                  ) : (
                    currentFiles.map((file) => (
                      <tr
                        key={file.name}
                        className="hover:bg-slate-50 dark:hover:bg-zinc-800/40"
                      >
                        <td className="py-2.5 px-3 font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                          <div className="flex items-center gap-2">
                            <span>{file.name}</span>
                            {file.name === checker && <Badge tone="emerald">Checker</Badge>}
                            {file.name === validator && <Badge tone="sky">Validator</Badge>}
                            {file.name === interactor && <Badge tone="purple">Interactor</Badge>}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-500">
                          {file.sourceType ||
                            file.resourceAdvancedProperties?.forTypes ||
                            '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono">{formatBytes(file.length)}</td>
                        <td className="py-2.5 px-3 text-slate-500">
                          {formatTimestamp(file.modificationTimeSeconds)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openEditFileModal(file, fileCategory)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>{t('common.edit')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDownloadFile(file, fileCategory)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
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
          </div>
        </div>
      )}

      {/* CHECKER TAB */}
      {subTab === 'checker' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">{t('files.currentChecker')}</h2>
                <div className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {checker || t('common.none')}
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  type="text"
                  value={checkerInput}
                  onChange={(e) => setCheckerInput(e.target.value)}
                  placeholder="std::ncmp.cpp or check.cpp"
                  className="w-60 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
                />
                <button
                  type="button"
                  disabled={settingJudge || !checkerInput.trim()}
                  onClick={() => void handleSetChecker()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>{t('files.setChecker')}</span>
                </button>
              </div>
            </div>

            {/* Uploaded source files as custom checkers */}
            {filesData.sourceFiles.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-slate-500 mb-2">
                  {t('files.customCheckers')}
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {filesData.sourceFiles.map((f) => (
                    <button
                      key={f.name}
                      type="button"
                      onClick={() => void handleSetChecker(f.name)}
                      className={cn(
                        'px-2.5 py-1.5 text-xs font-mono rounded-lg border transition-colors',
                        checker === f.name
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold'
                          : 'border-slate-200 dark:border-zinc-700 hover:border-indigo-400'
                      )}
                    >
                      {f.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Standard testlib checkers */}
            <div>
              <h3 className="text-xs font-semibold text-slate-500 mb-2">
                {t('files.standardCheckers')}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {STANDARD_CHECKERS.map((sc) => {
                  const active = checker === sc.id;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      disabled={settingJudge}
                      onClick={() => void handleSetChecker(sc.id)}
                      className={cn(
                        'p-3 rounded-lg border text-left transition-colors',
                        active
                          ? 'border-emerald-500 bg-emerald-500/10'
                          : 'border-slate-200 dark:border-zinc-800 hover:border-indigo-400 bg-slate-50/50 dark:bg-zinc-950/50'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                          {sc.label}
                        </span>
                        {active && <Badge tone="emerald">Active</Badge>}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400 mt-1">
                        {sc.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VALIDATOR & VALIDATOR TESTS TAB */}
      {subTab === 'validator' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">{t('files.currentValidator')}</h2>
                <div className="font-mono text-sm font-bold text-sky-600 dark:text-sky-400 mt-0.5">
                  {validator || t('common.none')}
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  value={validatorInput}
                  onChange={(e) => setValidatorInput(e.target.value)}
                  className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
                >
                  <option value="">— select source file —</option>
                  {filesData.sourceFiles.map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={validatorInput}
                  onChange={(e) => setValidatorInput(e.target.value)}
                  placeholder="val.cpp"
                  className="w-40 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
                />
                <button
                  type="button"
                  disabled={settingJudge || !validatorInput.trim()}
                  onClick={() => void handleSetValidator()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
                >
                  <span>{t('files.setValidator')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Validator Tests Table */}
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-sky-500" />
                <h2 className="text-sm font-semibold">{t('files.validatorTests')}</h2>
                <Badge tone="neutral">{validatorTests.length}</Badge>
              </div>
              <button
                type="button"
                onClick={openAddValidatorTest}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('files.addValidatorTest')}</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/60 text-[11px] uppercase text-slate-500">
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">{t('files.verdict')}</th>
                    <th className="py-2.5 px-3">{t('tests.testset')} / {t('tests.group')}</th>
                    <th className="py-2.5 px-3">{t('files.testInput')}</th>
                    <th className="py-2.5 px-3 text-right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-zinc-800/80">
                  {validatorTests.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        {t('common.empty')}
                      </td>
                    </tr>
                  ) : (
                    validatorTests.map((vt) => {
                      const v = vt.expectedVerdict ?? vt.verdict ?? 'VALID';
                      return (
                      <tr key={vt.index} className="hover:bg-slate-50 dark:hover:bg-zinc-800/40">
                        <td className="py-2.5 px-3 font-mono font-bold">#{vt.index}</td>
                        <td className="py-2.5 px-3">
                          <Badge tone={v === 'VALID' ? 'emerald' : 'rose'}>
                            {v}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-500">
                          {vt.testset || '—'} / {vt.group || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] max-w-md truncate">
                          {(vt.input || '').replace(/\n/g, ' ↵ ').slice(0, 120)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => openEditValidatorTest(vt)}
                            className="px-2.5 py-1 text-[11px] rounded-md border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                          >
                            {t('common.edit')}
                          </button>
                        </td>
                      </tr>
                    );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* INTERACTOR TAB */}
      {subTab === 'interactor' && (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">{t('files.currentInteractor')}</h2>
              <div className="font-mono text-sm font-bold text-purple-600 dark:text-purple-400 mt-0.5">
                {interactor || t('common.none')}
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={interactorInput}
                onChange={(e) => setInteractorInput(e.target.value)}
                className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              >
                <option value="">— select source file —</option>
                {filesData.sourceFiles.map((f) => (
                  <option key={f.name} value={f.name}>
                    {f.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={interactorInput}
                onChange={(e) => setInteractorInput(e.target.value)}
                placeholder="interactor.cpp"
                className="w-44 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              />
              <button
                type="button"
                disabled={settingJudge || !interactorInput.trim()}
                onClick={() => void handleSetInteractor()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
              >
                <span>{t('files.setInteractor')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit / Upload File Modal */}
      <Modal
        open={fileModalOpen}
        onClose={() => setFileModalOpen(false)}
        title={
          fileModalMode === 'edit'
            ? `${t('files.editFile')}: ${editFileName}`
            : fileModalMode === 'upload'
              ? t('files.uploadFile')
              : t('files.newFile')
        }
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFileModalOpen(false)}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="file-save-form"
              disabled={savingFile}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              {savingFile ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{t('common.save')}</span>
            </button>
          </>
        }
      >
        <form id="file-save-form" onSubmit={handleSaveFile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">{t('files.fileType')}</label>
              <select
                value={editFileType}
                disabled={fileModalMode === 'edit'}
                onChange={(e) => setEditFileType(e.target.value as FileCategory)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              >
                <option value="source">source</option>
                <option value="resource">resource</option>
                <option value="aux">aux</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t('files.filename')}</label>
              <input
                type="text"
                value={editFileName}
                disabled={fileModalMode === 'edit'}
                onChange={(e) => setEditFileName(e.target.value)}
                placeholder="gen.cpp"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 disabled:opacity-60"
              />
            </div>
            {editFileType === 'source' && (
              <div>
                <label className="block text-xs font-medium mb-1">{t('files.sourceType')}</label>
                <input
                  list="source-types-datalist"
                  value={editSourceType}
                  onChange={(e) => setEditSourceType(e.target.value)}
                  placeholder="cpp.g++17"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
                />
                <datalist id="source-types-datalist">
                  {COMMON_SOURCE_TYPES.map((st) => (
                    <option key={st} value={st} />
                  ))}
                </datalist>
              </div>
            )}
          </div>

          {editFileType === 'resource' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/50">
              <div>
                <label className="block text-[11px] font-medium mb-1">{t('files.forTypes')}</label>
                <input
                  type="text"
                  value={editForTypes}
                  onChange={(e) => setEditForTypes(e.target.value)}
                  placeholder="cpp.*"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">{t('files.stages')}</label>
                <div className="flex gap-2 pt-1">
                  {['COMPILE', 'RUN'].map((st) => (
                    <label key={st} className="inline-flex items-center gap-1 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editStages.includes(st)}
                        onChange={() => toggleMulti(editStages, st, setEditStages)}
                      />
                      <span>{st}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium mb-1">{t('files.assets')}</label>
                <div className="flex flex-wrap gap-2 pt-1">
                  {['VALIDATOR', 'INTERACTOR', 'CHECKER', 'SOLUTION'].map((as) => (
                    <label key={as} className="inline-flex items-center gap-1 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editAssets.includes(as)}
                        onChange={() => toggleMulti(editAssets, as, setEditAssets)}
                      />
                      <span>{as}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {fileModalMode === 'upload' ? (
            <div className="p-6 rounded-lg border-2 border-dashed border-slate-300 dark:border-zinc-700 text-center">
              <input
                type="file"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setUploadBinaryFile(f);
                  if (f && !editFileName) setEditFileName(f.name);
                }}
                className="text-xs"
              />
              {uploadBinaryFile && (
                <div className="text-xs font-mono text-emerald-500 mt-2">
                  {uploadBinaryFile.name} ({formatBytes(uploadBinaryFile.size)})
                </div>
              )}
            </div>
          ) : loadingFileContent ? (
            <div className="py-10 text-center text-xs text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
              {t('common.loading')}
            </div>
          ) : (
            <CodeEditor
              value={editFileContent}
              onChange={setEditFileContent}
              label={editFileName || t('files.content')}
              minHeight="320px"
            />
          )}
        </form>
      </Modal>

      {/* Validator Test Modal */}
      <Modal
        open={valTestModalOpen}
        onClose={() => setValTestModalOpen(false)}
        title={t('files.editValidatorTest')}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setValTestModalOpen(false)}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="val-test-form"
              disabled={savingValTest}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              {savingValTest ? t('common.saving') : t('common.save')}
            </button>
          </>
        }
      >
        <form id="val-test-form" onSubmit={handleSaveValidatorTest} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">{t('tests.testIndex')}</label>
              <input
                type="number"
                min={1}
                value={valTestIndex}
                onChange={(e) => setValTestIndex(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t('files.verdict')}</label>
              <select
                value={valTestVerdict}
                onChange={(e) => setValTestVerdict(e.target.value as 'VALID' | 'INVALID')}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              >
                <option value="VALID">{t('files.verdictValid')}</option>
                <option value="INVALID">{t('files.verdictInvalid')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t('tests.testset')}</label>
              <input
                type="text"
                value={valTestTestset}
                onChange={(e) => setValTestTestset(e.target.value)}
                placeholder="tests"
                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t('tests.group')}</label>
              <input
                type="text"
                value={valTestGroup}
                onChange={(e) => setValTestGroup(e.target.value)}
                placeholder="subtask1"
                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              />
            </div>
          </div>

          <CodeEditor
            value={valTestInput}
            onChange={setValTestInput}
            label={t('files.testInput')}
            minHeight="220px"
          />
        </form>
      </Modal>
    </div>
  );
}
