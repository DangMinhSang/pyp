import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  FileCode2,
  FileText,
  FolderOpen,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  TerminalSquare,
  Upload,
  Wrench,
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

const EMPTY_FILES: PolygonFilesResponse = {
  sourceFiles: [],
  resourceFiles: [],
  auxFiles: [],
};

const CARD_CLS =
  'rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-sm dark:shadow-none';
const INPUT_CLS =
  'w-full h-10 px-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-colors';

export function FilesJudgeView() {
  const {
    activeProblemId,
    activeProblemBundle,
    problemPrefetchState,
    updateProblemCache,
    toast,
  } = useApp();
  const { t } = useI18n();

  const [subTab, setSubTab] = useState<SubTab>('files');
  const [fileCategory, setFileCategory] = useState<FileCategory>('source');
  const [fileSearch, setFileSearch] = useState('');

  const [loading, setLoading] = useState(false);
  const [filesData, setFilesData] = useState<PolygonFilesResponse>(
    () => activeProblemBundle?.files ?? EMPTY_FILES
  );
  const [checker, setChecker] = useState(() => activeProblemBundle?.checker ?? '');
  const [checkerInput, setCheckerInput] = useState(() => activeProblemBundle?.checker ?? '');
  const [validator, setValidator] = useState(() => activeProblemBundle?.validator ?? '');
  const [validatorInput, setValidatorInput] = useState(
    () => activeProblemBundle?.validator ?? ''
  );
  const [interactor, setInteractor] = useState(() => activeProblemBundle?.interactor ?? '');
  const [interactorInput, setInteractorInput] = useState(
    () => activeProblemBundle?.interactor ?? ''
  );
  const [validatorTests, setValidatorTests] = useState<PolygonValidatorTest[]>(
    () => activeProblemBundle?.validatorTests ?? []
  );

  // Master-detail inline file editor state
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    category: FileCategory;
  } | null>(null);
  const [inlineContent, setInlineContent] = useState('');
  const [inlineSourceType, setInlineSourceType] = useState('');
  const [inlineForTypes, setInlineForTypes] = useState('');
  const [inlineStages, setInlineStages] = useState<string[]>([]);
  const [inlineAssets, setInlineAssets] = useState<string[]>([]);
  const [loadingInline, setLoadingInline] = useState(false);
  const [savingInline, setSavingInline] = useState(false);

  // Create / Upload File modal
  const [fileModalOpen, setFileModalOpen] = useState(false);
  const [fileModalMode, setFileModalMode] = useState<'create' | 'upload'>('create');
  const [editFileType, setEditFileType] = useState<FileCategory>('source');
  const [editFileName, setEditFileName] = useState('');
  const [editFileContent, setEditFileContent] = useState('');
  const [editSourceType, setEditSourceType] = useState('');
  const [editForTypes, setEditForTypes] = useState('');
  const [editStages, setEditStages] = useState<string[]>([]);
  const [editAssets, setEditAssets] = useState<string[]>([]);
  const [uploadBinaryFile, setUploadBinaryFile] = useState<File | null>(null);
  const [savingFile, setSavingFile] = useState(false);

  // Validator test modal
  const [valTestModalOpen, setValTestModalOpen] = useState(false);
  const [valTestIndex, setValTestIndex] = useState<number>(1);
  const [valTestInput, setValTestInput] = useState('');
  const [valTestVerdict, setValTestVerdict] = useState<'VALID' | 'INVALID'>('VALID');
  const [valTestGroup, setValTestGroup] = useState('');
  const [valTestTestset, setValTestTestset] = useState('');
  const [savingValTest, setSavingValTest] = useState(false);

  const [settingJudge, setSettingJudge] = useState(false);

  const fallbackFetchedRef = useRef<number | null>(null);

  const isPrefetchingThis = Boolean(
    problemPrefetchState?.loading && problemPrefetchState.problemId === activeProblemId
  );

  const loadAll = useCallback(async () => {
    if (!activeProblemId) return;
    setLoading(true);
    try {
      const [filesRes, chkRes, valRes, intRes, valTestsRes] = await Promise.all([
        api
          .callPolygon<PolygonFilesResponse>('problem.files', { problemId: activeProblemId })
          .catch(() => EMPTY_FILES),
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

      const nextFiles: PolygonFilesResponse = {
        sourceFiles: filesRes?.sourceFiles ?? [],
        resourceFiles: filesRes?.resourceFiles ?? [],
        auxFiles: filesRes?.auxFiles ?? [],
      };
      const chk = typeof chkRes === 'string' ? chkRes : '';
      const val = typeof valRes === 'string' ? valRes : '';
      const inter = typeof intRes === 'string' ? intRes : '';
      const nextValTests = Array.isArray(valTestsRes) ? valTestsRes : [];

      setFilesData(nextFiles);
      setChecker(chk);
      setCheckerInput(chk);
      setValidator(val);
      setValidatorInput(val);
      setInteractor(inter);
      setInteractorInput(inter);
      setValidatorTests(nextValTests);

      updateProblemCache(activeProblemId, {
        files: nextFiles,
        checker: chk,
        validator: val,
        interactor: inter,
        validatorTests: nextValTests,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [activeProblemId, toast, updateProblemCache]);

  // Reset editor selection on activeProblemId change
  useEffect(() => {
    fallbackFetchedRef.current = null;
    setSelectedFile(null);
    setInlineContent('');
    if (!activeProblemBundle) {
      setFilesData(EMPTY_FILES);
      setChecker('');
      setCheckerInput('');
      setValidator('');
      setValidatorInput('');
      setInteractor('');
      setInteractorInput('');
      setValidatorTests([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProblemId]);

  // Hydrate immediately from activeProblemBundle as batches arrive
  useEffect(() => {
    if (activeProblemBundle?.files) {
      setFilesData(activeProblemBundle.files);
    }
  }, [activeProblemId, activeProblemBundle?.files]);

  useEffect(() => {
    if (activeProblemBundle?.checker !== undefined) {
      setChecker(activeProblemBundle.checker);
      setCheckerInput(activeProblemBundle.checker);
    }
  }, [activeProblemId, activeProblemBundle?.checker]);

  useEffect(() => {
    if (activeProblemBundle?.validator !== undefined) {
      setValidator(activeProblemBundle.validator);
      setValidatorInput(activeProblemBundle.validator);
    }
  }, [activeProblemId, activeProblemBundle?.validator]);

  useEffect(() => {
    if (activeProblemBundle?.interactor !== undefined) {
      setInteractor(activeProblemBundle.interactor);
      setInteractorInput(activeProblemBundle.interactor);
    }
  }, [activeProblemId, activeProblemBundle?.interactor]);

  useEffect(() => {
    if (activeProblemBundle?.validatorTests !== undefined) {
      setValidatorTests(activeProblemBundle.validatorTests);
    }
  }, [activeProblemId, activeProblemBundle?.validatorTests]);

  // Fallback fetch ONLY if missing from cache AND not currently prefetching
  useEffect(() => {
    if (!activeProblemId || isPrefetchingThis) return;
    const hasAll =
      activeProblemBundle?.files !== undefined &&
      activeProblemBundle?.checker !== undefined &&
      activeProblemBundle?.validator !== undefined &&
      activeProblemBundle?.validatorTests !== undefined &&
      activeProblemBundle?.interactor !== undefined;
    if (!hasAll && fallbackFetchedRef.current !== activeProblemId) {
      fallbackFetchedRef.current = activeProblemId;
      void loadAll();
    }
  }, [
    activeProblemId,
    activeProblemBundle?.files,
    activeProblemBundle?.checker,
    activeProblemBundle?.validator,
    activeProblemBundle?.validatorTests,
    activeProblemBundle?.interactor,
    isPrefetchingThis,
    loadAll,
  ]);

  const currentFiles: PolygonFile[] = useMemo(() => {
    const raw =
      fileCategory === 'source'
        ? filesData.sourceFiles
        : fileCategory === 'resource'
          ? filesData.resourceFiles
          : filesData.auxFiles;
    const q = fileSearch.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        (f.sourceType || '').toLowerCase().includes(q)
    );
  }, [fileCategory, filesData, fileSearch]);

  const selectedFileMeta = useMemo(() => {
    if (!selectedFile) return null;
    const list =
      selectedFile.category === 'source'
        ? filesData.sourceFiles
        : selectedFile.category === 'resource'
          ? filesData.resourceFiles
          : filesData.auxFiles;
    return list.find((f) => f.name === selectedFile.name) ?? null;
  }, [selectedFile, filesData]);

  const totalFilesCount =
    filesData.sourceFiles.length +
    filesData.resourceFiles.length +
    filesData.auxFiles.length;

  if (!activeProblemId) {
    return <EmptyProblemState />;
  }

  const selectFileForEditor = async (file: PolygonFile, cat: FileCategory) => {
    setSelectedFile({ name: file.name, category: cat });
    setInlineSourceType(file.sourceType ?? '');
    setInlineForTypes(file.resourceAdvancedProperties?.forTypes ?? '');
    setInlineStages(file.resourceAdvancedProperties?.stages ?? []);
    setInlineAssets(file.resourceAdvancedProperties?.assets ?? []);
    setInlineContent('');
    setLoadingInline(true);
    try {
      const content = await api.callPolygon<string>('problem.viewFile', {
        problemId: activeProblemId,
        type: cat,
        name: file.name,
      });
      setInlineContent(typeof content === 'string' ? content : String(content ?? ''));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingInline(false);
    }
  };

  const handleSaveInlineFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setSavingInline(true);
    try {
      await api.callPolygon('problem.saveFile', {
        problemId: activeProblemId,
        type: selectedFile.category,
        name: selectedFile.name,
        file: inlineContent,
        sourceType:
          selectedFile.category === 'source' && inlineSourceType.trim()
            ? inlineSourceType.trim()
            : undefined,
        forTypes:
          selectedFile.category === 'resource' && inlineForTypes.trim()
            ? inlineForTypes.trim()
            : undefined,
        stages:
          selectedFile.category === 'resource' && inlineStages.length > 0
            ? inlineStages.join(';')
            : undefined,
        assets:
          selectedFile.category === 'resource' && inlineAssets.length > 0
            ? inlineAssets.join(';')
            : undefined,
      });
      toast.success(t('files.fileSaved', { name: selectedFile.name }));
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingInline(false);
    }
  };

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

  const handleCreateOrUploadFile = async (e: React.FormEvent) => {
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
      setFileCategory(editFileType);
      await loadAll();
      if (fileModalMode === 'create') {
        setSelectedFile({ name: targetName, category: editFileType });
        setInlineContent(editFileContent);
        setInlineSourceType(editSourceType);
        setInlineForTypes(editForTypes);
        setInlineStages(editStages);
        setInlineAssets(editAssets);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingFile(false);
    }
  };

  const handleDownloadFile = async (name: string, cat: FileCategory) => {
    try {
      const res = await api.downloadPolygon(
        'problem.viewFile',
        { problemId: activeProblemId, type: cat, name },
        name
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
      updateProblemCache(activeProblemId, { checker: val });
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
      updateProblemCache(activeProblemId, { validator: val });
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
      updateProblemCache(activeProblemId, { interactor: val });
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

  const hasDataForCurrentTab =
    subTab === 'files'
      ? activeProblemBundle?.files !== undefined
      : subTab === 'checker'
        ? activeProblemBundle?.checker !== undefined
        : subTab === 'validator'
          ? activeProblemBundle?.validator !== undefined ||
            activeProblemBundle?.validatorTests !== undefined
          : activeProblemBundle?.interactor !== undefined;

  const showTabSpinner = !hasDataForCurrentTab && (loading || isPrefetchingThis);

  const renderLoadingCard = () => (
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
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25">
              <FileCode2 className="w-5 h-5" />
            </span>
            <span>{t('files.title')}</span>
          </h1>
          <div className="flex flex-wrap items-center gap-2.5 mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
              Problem #{activeProblemId}
            </span>
            {checker && (
              <>
                <span className="text-slate-300 dark:text-slate-600">•</span>
                <span className="text-xs font-mono text-emerald-700 dark:text-emerald-300">
                  {t('files.checker')}: {checker}
                </span>
              </>
            )}
            {validator && (
              <>
                <span className="text-slate-300 dark:text-slate-600">•</span>
                <span className="text-xs font-mono text-sky-700 dark:text-sky-300">
                  {t('files.validator')}: {validator}
                </span>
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
            ) : activeProblemBundle?.files !== undefined && !loading ? (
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

      {/* Top Segmented Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-900/90 p-1.5">
        {(
          [
            {
              id: 'files',
              label: t('nav.files'),
              icon: FileCode2,
              meta: String(totalFilesCount),
            },
            {
              id: 'checker',
              label: t('files.checker'),
              icon: CheckCircle2,
              meta: checker ? '✓' : undefined,
            },
            {
              id: 'validator',
              label: `${t('files.validator')} & ${t('files.validatorTests')}`,
              icon: Shield,
              meta: validatorTests.length > 0 ? String(validatorTests.length) : undefined,
            },
            {
              id: 'interactor',
              label: t('files.interactor'),
              icon: TerminalSquare,
              meta: interactor ? '✓' : undefined,
            },
          ] as Array<{
            id: SubTab;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
            meta?: string;
          }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={cn(
                'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors',
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/70 dark:hover:bg-slate-800'
              )}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.meta && (
                <span
                  className={cn(
                    'px-2 py-0.5 text-xs font-mono font-semibold rounded-md',
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  )}
                >
                  {tab.meta}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {showTabSpinner ? (
        renderLoadingCard()
      ) : (
        <>
          {/* FILES TAB — Master-Detail Split */}
          {subTab === 'files' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Master Pane: File Explorer */}
              <div
                className={cn(
                  CARD_CLS,
                  'lg:col-span-5 xl:col-span-4 overflow-hidden flex flex-col max-h-[75vh]'
                )}
              >
                <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
                  {/* Category Segmented Control */}
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 dark:bg-slate-950 p-1 border border-slate-200 dark:border-slate-800">
                    {(
                      [
                        {
                          id: 'source',
                          label: t('files.sourceFiles'),
                          count: filesData.sourceFiles.length,
                        },
                        {
                          id: 'resource',
                          label: t('files.resourceFiles'),
                          count: filesData.resourceFiles.length,
                        },
                        {
                          id: 'aux',
                          label: t('files.auxFiles'),
                          count: filesData.auxFiles.length,
                        },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setFileCategory(cat.id)}
                        className={cn(
                          'flex flex-col items-center justify-center px-2 py-2 rounded-lg text-xs font-semibold transition-colors text-center',
                          fileCategory === cat.id
                            ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        )}
                      >
                        <span className="truncate max-w-full">{cat.label}</span>
                        <span className="font-mono text-xs opacity-80 mt-0.5">{cat.count}</span>
                      </button>
                    ))}
                  </div>

                  {/* Search + Action buttons */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={fileSearch}
                      onChange={(e) => setFileSearch(e.target.value)}
                      placeholder={t('common.searchPlaceholder')}
                      className={cn(INPUT_CLS, 'pl-10')}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => openNewFileModal('create')}
                      className="inline-flex items-center justify-center gap-1.5 h-10 px-3 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span className="truncate">{t('files.newFile')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openNewFileModal('upload')}
                      className="inline-flex items-center justify-center gap-1.5 h-10 px-3 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                    >
                      <Upload className="w-4 h-4 text-emerald-500" />
                      <span className="truncate">{t('files.uploadFile')}</span>
                    </button>
                  </div>
                </div>

                {/* File List */}
                <div className="overflow-y-auto flex-1 divide-y divide-slate-200 dark:divide-slate-800">
                  {currentFiles.length === 0 ? (
                    <div className="py-12 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
                      <FolderOpen className="w-8 h-8 mx-auto mb-2 opacity-40" />
                      <p>{t('files.noFiles')}</p>
                    </div>
                  ) : (
                    currentFiles.map((file) => {
                      const isSelected =
                        selectedFile?.name === file.name &&
                        selectedFile?.category === fileCategory;
                      return (
                        <div
                          key={file.name}
                          onClick={() => void selectFileForEditor(file, fileCategory)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              void selectFileForEditor(file, fileCategory);
                            }
                          }}
                          className={cn(
                            'w-full px-4 py-3.5 text-left transition-colors cursor-pointer flex items-start justify-between gap-3',
                            isSelected
                              ? 'bg-indigo-500/10 dark:bg-indigo-500/15 border-l-4 border-indigo-500 pl-3'
                              : 'hover:bg-indigo-50/50 dark:hover:bg-slate-800/60'
                          )}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={cn(
                                  'font-mono text-sm font-semibold truncate',
                                  isSelected
                                    ? 'text-indigo-700 dark:text-indigo-300'
                                    : 'text-slate-900 dark:text-slate-100'
                                )}
                              >
                                {file.name}
                              </span>
                              {file.name === checker && <Badge tone="emerald">Checker</Badge>}
                              {file.name === validator && <Badge tone="sky">Validator</Badge>}
                              {file.name === interactor && <Badge tone="purple">Interactor</Badge>}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
                              <span>{formatBytes(file.length)}</span>
                              {(file.sourceType || file.resourceAdvancedProperties?.forTypes) && (
                                <>
                                  <span>•</span>
                                  <span className="truncate">
                                    {file.sourceType || file.resourceAdvancedProperties?.forTypes}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDownloadFile(file.name, fileCategory);
                            }}
                            title={t('common.download')}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 shrink-0 transition-colors"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Detail Pane: Large Readable Code Editor */}
              <div className={cn(CARD_CLS, 'lg:col-span-7 xl:col-span-8 p-6')}>
                {selectedFile ? (
                  <form onSubmit={handleSaveInlineFile} className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <FileText className="w-5 h-5 text-indigo-500 shrink-0" />
                          <h2 className="text-lg font-bold font-mono text-slate-900 dark:text-slate-100 truncate">
                            {selectedFile.name}
                          </h2>
                          <Badge tone="indigo">{selectedFile.category}</Badge>
                          {selectedFile.name === checker && <Badge tone="emerald">Checker</Badge>}
                          {selectedFile.name === validator && <Badge tone="sky">Validator</Badge>}
                          {selectedFile.name === interactor && (
                            <Badge tone="purple">Interactor</Badge>
                          )}
                        </div>
                        {selectedFileMeta && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono">
                            {formatBytes(selectedFileMeta.length)} •{' '}
                            {formatTimestamp(selectedFileMeta.modificationTimeSeconds)}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void handleDownloadFile(selectedFile.name, selectedFile.category)
                          }
                          className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                        >
                          <Download className="w-4 h-4" />
                          <span>{t('common.download')}</span>
                        </button>
                        <button
                          type="submit"
                          disabled={savingInline || loadingInline}
                          className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm disabled:opacity-50 transition-colors"
                        >
                          {savingInline ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Save className="w-4 h-4" />
                          )}
                          <span>{savingInline ? t('common.saving') : t('common.save')}</span>
                        </button>
                      </div>
                    </div>

                    {/* Inline Metadata Controls */}
                    {selectedFile.category === 'source' && (
                      <div className="max-w-md">
                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                          {t('files.sourceType')}
                        </label>
                        <input
                          list="inline-source-types-datalist"
                          value={inlineSourceType}
                          onChange={(e) => setInlineSourceType(e.target.value)}
                          placeholder="cpp.g++17"
                          className={cn(INPUT_CLS, 'font-mono')}
                        />
                        <datalist id="inline-source-types-datalist">
                          {COMMON_SOURCE_TYPES.map((st) => (
                            <option key={st} value={st} />
                          ))}
                        </datalist>
                      </div>
                    )}

                    {selectedFile.category === 'resource' && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70">
                        <div>
                          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                            {t('files.forTypes')}
                          </label>
                          <input
                            type="text"
                            value={inlineForTypes}
                            onChange={(e) => setInlineForTypes(e.target.value)}
                            placeholder="cpp.*"
                            className={cn(INPUT_CLS, 'font-mono')}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">
                            {t('files.stages')}
                          </label>
                          <div className="flex flex-wrap gap-3 pt-1">
                            {['COMPILE', 'RUN'].map((st) => (
                              <label
                                key={st}
                                className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={inlineStages.includes(st)}
                                  onChange={() => toggleMulti(inlineStages, st, setInlineStages)}
                                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600"
                                />
                                <span>{st}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">
                            {t('files.assets')}
                          </label>
                          <div className="flex flex-wrap gap-3 pt-1">
                            {['VALIDATOR', 'INTERACTOR', 'CHECKER', 'SOLUTION'].map((as) => (
                              <label
                                key={as}
                                className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={inlineAssets.includes(as)}
                                  onChange={() => toggleMulti(inlineAssets, as, setInlineAssets)}
                                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600"
                                />
                                <span>{as}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {loadingInline ? (
                      <div className="py-20 flex flex-col items-center justify-center gap-3 text-center text-sm text-slate-500 dark:text-slate-400">
                        <Loader2 className="w-7 h-7 animate-spin text-indigo-500" />
                        <span>{t('common.fetching')}</span>
                      </div>
                    ) : (
                      <CodeEditor
                        value={inlineContent}
                        onChange={setInlineContent}
                        label={selectedFile.name}
                        minHeight="440px"
                        className="[&_textarea]:text-sm [&_textarea]:leading-6"
                      />
                    )}
                  </form>
                ) : (
                  <div className="py-20 px-6 text-center space-y-4">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 dark:text-slate-500">
                      <FileCode2 className="w-7 h-7" />
                    </div>
                    <div className="space-y-1 max-w-md mx-auto">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {t('files.editFile')}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {currentFiles.length > 0
                          ? `${currentFiles.length} ${t('nav.files').toLowerCase()} — select a file on the left to inspect and edit its source code.`
                          : t('files.noFiles')}
                      </p>
                    </div>
                    <div className="flex items-center justify-center gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => openNewFileModal('create')}
                        className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{t('files.newFile')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openNewFileModal('upload')}
                        className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                      >
                        <Upload className="w-4 h-4 text-emerald-500" />
                        <span>{t('files.uploadFile')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* CHECKER TAB */}
          {subTab === 'checker' && (
            <div className={cn(CARD_CLS, 'p-6 space-y-6')}>
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t('files.currentChecker')}
                  </h2>
                  <div className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                    {checker || t('common.none')}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <input
                    type="text"
                    value={checkerInput}
                    onChange={(e) => setCheckerInput(e.target.value)}
                    placeholder="std::ncmp.cpp or check.cpp"
                    className={cn(INPUT_CLS, 'w-72 font-mono')}
                  />
                  <button
                    type="button"
                    disabled={settingJudge || !checkerInput.trim()}
                    onClick={() => void handleSetChecker()}
                    className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm disabled:opacity-50 transition-colors"
                  >
                    {settingJudge ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Wrench className="w-4 h-4" />
                    )}
                    <span>{t('files.setChecker')}</span>
                  </button>
                </div>
              </div>

              {/* Uploaded source files as custom checkers */}
              {filesData.sourceFiles.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t('files.customCheckers')}
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {filesData.sourceFiles.map((f) => (
                      <button
                        key={f.name}
                        type="button"
                        disabled={settingJudge}
                        onClick={() => void handleSetChecker(f.name)}
                        className={cn(
                          'px-3.5 py-2 text-sm font-mono rounded-xl border transition-colors',
                          checker === f.name
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                        )}
                      >
                        {f.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Standard testlib checkers */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t('files.standardCheckers')}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {STANDARD_CHECKERS.map((sc) => {
                    const active = checker === sc.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        disabled={settingJudge}
                        onClick={() => void handleSetChecker(sc.id)}
                        className={cn(
                          'p-4 rounded-xl border text-left transition-colors',
                          active
                            ? 'border-emerald-500 bg-emerald-500/10 dark:bg-emerald-500/15'
                            : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-950/60 hover:border-indigo-400 dark:hover:border-indigo-500/70'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-sm font-bold text-indigo-600 dark:text-indigo-400">
                            {sc.label}
                          </span>
                          {active && <Badge tone="emerald">Active</Badge>}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                          {sc.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* VALIDATOR & VALIDATOR TESTS TAB */}
          {subTab === 'validator' && (
            <div className="space-y-6">
              <div className={cn(CARD_CLS, 'p-6 space-y-4')}>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {t('files.currentValidator')}
                    </h2>
                    <div className="font-mono text-base font-bold text-sky-600 dark:text-sky-400 mt-1">
                      {validator || t('common.none')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <select
                      value={validatorInput}
                      onChange={(e) => setValidatorInput(e.target.value)}
                      className={cn(INPUT_CLS, 'w-56 font-mono')}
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
                      className={cn(INPUT_CLS, 'w-48 font-mono')}
                    />
                    <button
                      type="button"
                      disabled={settingJudge || !validatorInput.trim()}
                      onClick={() => void handleSetValidator()}
                      className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm disabled:opacity-50 transition-colors"
                    >
                      <span>{t('files.setValidator')}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Validator Tests Table */}
              <div className={cn(CARD_CLS, 'overflow-hidden')}>
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Shield className="w-5 h-5 text-sky-500" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {t('files.validatorTests')}
                    </h2>
                    <Badge tone="neutral">{validatorTests.length}</Badge>
                  </div>
                  <button
                    type="button"
                    onClick={openAddValidatorTest}
                    className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t('files.addValidatorTest')}</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        <th className="py-3.5 px-4">#</th>
                        <th className="py-3.5 px-4">{t('files.verdict')}</th>
                        <th className="py-3.5 px-4">
                          {t('tests.testset')} / {t('tests.group')}
                        </th>
                        <th className="py-3.5 px-4">{t('files.testInput')}</th>
                        <th className="py-3.5 px-4 text-right">{t('common.actions')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {validatorTests.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="py-12 text-center text-sm text-slate-500 dark:text-slate-400"
                          >
                            {t('common.empty')}
                          </td>
                        </tr>
                      ) : (
                        validatorTests.map((vt) => {
                          const v = vt.expectedVerdict ?? vt.verdict ?? 'VALID';
                          return (
                            <tr
                              key={vt.index}
                              className="hover:bg-indigo-50/50 dark:hover:bg-slate-800/60 transition-colors"
                            >
                              <td className="py-3.5 px-4 font-mono font-bold text-slate-900 dark:text-slate-100">
                                #{vt.index}
                              </td>
                              <td className="py-3.5 px-4">
                                <Badge tone={v === 'VALID' ? 'emerald' : 'rose'}>{v}</Badge>
                              </td>
                              <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                                {vt.testset || '—'} / {vt.group || '—'}
                              </td>
                              <td className="py-3.5 px-4 font-mono text-sm text-slate-700 dark:text-slate-300 max-w-md truncate">
                                {(vt.input || '').replace(/\n/g, ' ↵ ').slice(0, 120)}
                              </td>
                              <td className="py-3.5 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => openEditValidatorTest(vt)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>{t('common.edit')}</span>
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
            <div className={cn(CARD_CLS, 'p-6 space-y-6')}>
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t('files.currentInteractor')}
                  </h2>
                  <div className="font-mono text-base font-bold text-purple-600 dark:text-purple-400 mt-1">
                    {interactor || t('common.none')}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <select
                    value={interactorInput}
                    onChange={(e) => setInteractorInput(e.target.value)}
                    className={cn(INPUT_CLS, 'w-56 font-mono')}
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
                    className={cn(INPUT_CLS, 'w-52 font-mono')}
                  />
                  <button
                    type="button"
                    disabled={settingJudge || !interactorInput.trim()}
                    onClick={() => void handleSetInteractor()}
                    className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm disabled:opacity-50 transition-colors"
                  >
                    <span>{t('files.setInteractor')}</span>
                  </button>
                </div>
              </div>

              {filesData.sourceFiles.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t('files.sourceFiles')}
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {filesData.sourceFiles.map((f) => (
                      <button
                        key={f.name}
                        type="button"
                        disabled={settingJudge}
                        onClick={() => void handleSetInteractor(f.name)}
                        className={cn(
                          'px-3.5 py-2 text-sm font-mono rounded-xl border transition-colors',
                          interactor === f.name
                            ? 'border-purple-500 bg-purple-500/15 text-purple-700 dark:text-purple-300 font-bold'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                        )}
                      >
                        {f.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Create / Upload File Modal */}
      <Modal
        open={fileModalOpen}
        onClose={() => setFileModalOpen(false)}
        title={fileModalMode === 'upload' ? t('files.uploadFile') : t('files.newFile')}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFileModalOpen(false)}
              className="h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="file-save-form"
              disabled={savingFile}
              className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm disabled:opacity-50 transition-colors"
            >
              {savingFile ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{t('common.save')}</span>
            </button>
          </>
        }
      >
        <form id="file-save-form" onSubmit={handleCreateOrUploadFile} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                {t('files.fileType')}
              </label>
              <select
                value={editFileType}
                onChange={(e) => setEditFileType(e.target.value as FileCategory)}
                className={INPUT_CLS}
              >
                <option value="source">source</option>
                <option value="resource">resource</option>
                <option value="aux">aux</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                {t('files.filename')}
              </label>
              <input
                type="text"
                value={editFileName}
                onChange={(e) => setEditFileName(e.target.value)}
                placeholder="gen.cpp"
                className={cn(INPUT_CLS, 'font-mono')}
              />
            </div>
            {editFileType === 'source' && (
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                  {t('files.sourceType')}
                </label>
                <input
                  list="source-types-datalist"
                  value={editSourceType}
                  onChange={(e) => setEditSourceType(e.target.value)}
                  placeholder="cpp.g++17"
                  className={cn(INPUT_CLS, 'font-mono')}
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-950/70">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                  {t('files.forTypes')}
                </label>
                <input
                  type="text"
                  value={editForTypes}
                  onChange={(e) => setEditForTypes(e.target.value)}
                  placeholder="cpp.*"
                  className={cn(INPUT_CLS, 'font-mono')}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">
                  {t('files.stages')}
                </label>
                <div className="flex gap-3 pt-1">
                  {['COMPILE', 'RUN'].map((st) => (
                    <label
                      key={st}
                      className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={editStages.includes(st)}
                        onChange={() => toggleMulti(editStages, st, setEditStages)}
                        className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600"
                      />
                      <span>{st}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">
                  {t('files.assets')}
                </label>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  {['VALIDATOR', 'INTERACTOR', 'CHECKER', 'SOLUTION'].map((as) => (
                    <label
                      key={as}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={editAssets.includes(as)}
                        onChange={() => toggleMulti(editAssets, as, setEditAssets)}
                        className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600"
                      />
                      <span>{as}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {fileModalMode === 'upload' ? (
            <div className="p-8 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-center space-y-3">
              <Upload className="w-8 h-8 text-indigo-500 mx-auto" />
              <div>
                <input
                  type="file"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setUploadBinaryFile(f);
                    if (f && !editFileName) setEditFileName(f.name);
                  }}
                  className="text-sm text-slate-700 dark:text-slate-200 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500"
                />
              </div>
              {uploadBinaryFile && (
                <div className="text-sm font-mono font-medium text-emerald-600 dark:text-emerald-400">
                  {uploadBinaryFile.name} ({formatBytes(uploadBinaryFile.size)})
                </div>
              )}
            </div>
          ) : (
            <CodeEditor
              value={editFileContent}
              onChange={setEditFileContent}
              label={editFileName || t('files.content')}
              minHeight="340px"
              className="[&_textarea]:text-sm [&_textarea]:leading-6"
            />
          )}
        </form>
      </Modal>

      {/* Validator Test Modal */}
      <Modal
        open={valTestModalOpen}
        onClose={() => setValTestModalOpen(false)}
        title={t('files.editValidatorTest')}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setValTestModalOpen(false)}
              className="h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="val-test-form"
              disabled={savingValTest}
              className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm disabled:opacity-50 transition-colors"
            >
              {savingValTest ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{savingValTest ? t('common.saving') : t('common.save')}</span>
            </button>
          </>
        }
      >
        <form id="val-test-form" onSubmit={handleSaveValidatorTest} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                {t('tests.testIndex')}
              </label>
              <input
                type="number"
                min={1}
                value={valTestIndex}
                onChange={(e) => setValTestIndex(Number(e.target.value))}
                className={cn(INPUT_CLS, 'font-mono')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                {t('files.verdict')}
              </label>
              <select
                value={valTestVerdict}
                onChange={(e) => setValTestVerdict(e.target.value as 'VALID' | 'INVALID')}
                className={INPUT_CLS}
              >
                <option value="VALID">{t('files.verdictValid')}</option>
                <option value="INVALID">{t('files.verdictInvalid')}</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                {t('tests.testset')}
              </label>
              <input
                type="text"
                value={valTestTestset}
                onChange={(e) => setValTestTestset(e.target.value)}
                placeholder="tests"
                className={cn(INPUT_CLS, 'font-mono')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                {t('tests.group')}
              </label>
              <input
                type="text"
                value={valTestGroup}
                onChange={(e) => setValTestGroup(e.target.value)}
                placeholder="subtask1"
                className={cn(INPUT_CLS, 'font-mono')}
              />
            </div>
          </div>

          <CodeEditor
            value={valTestInput}
            onChange={setValTestInput}
            label={t('files.testInput')}
            minHeight="240px"
            className="[&_textarea]:text-sm [&_textarea]:leading-6"
          />
        </form>
      </Modal>
    </div>
  );
}
