import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Edit3,
  FileCode2,
  FolderOpen,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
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

export function FilesJudgeView() {
  const { activeProfile, activeProblemId } = useApp();
  return <FilesJudgePanel key={JSON.stringify([activeProfile, activeProblemId])} />;
}

function FilesJudgePanel() {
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
  const [origResourceProps, setOrigResourceProps] = useState<{
    forTypes: string;
    stages: string[];
    assets: string[];
  }>({ forTypes: '', stages: [], assets: [] });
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
  const loadSeqRef = useRef(0);
  const fileOpenSeqRef = useRef(0);
  const fileModalSeqRef = useRef(0);
  const validatorModalSeqRef = useRef(0);
  const savingRef = useRef(new Set<string>());
  const judgeDirtyRef = useRef(new Set<string>());
  const judgeDraftRef = useRef({ checkerInput, validatorInput, interactorInput });
  judgeDraftRef.current = { checkerInput, validatorInput, interactorInput };
  const [inlineLoadError, setInlineLoadError] = useState(false);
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
      const [filesRes, chkRes, valRes, intRes, valTestsRes] = await Promise.allSettled([
        callPolygon<PolygonFilesResponse>('problem.files', {
          problemId: targetProblemId,
        }),
        callPolygon<string>('problem.checker', { problemId: targetProblemId }),
        callPolygon<string>('problem.validator', { problemId: targetProblemId }),
        callPolygon<string>('problem.interactor', { problemId: targetProblemId }),
        callPolygon<PolygonValidatorTest[]>('problem.validatorTests', {
          problemId: targetProblemId,
        }),
      ]);

      if (loadSeqRef.current !== seq || (!mountedRef.current || activeProblemIdRef.current !== targetProblemId)) {
        return;
      }

      const patch: Partial<{
        files: PolygonFilesResponse;
        checker: string;
        validator: string;
        interactor: string;
        validatorTests: PolygonValidatorTest[];
      }> = {};

      if (filesRes.status === 'fulfilled' && filesRes.value) {
        const nextFiles: PolygonFilesResponse = {
          sourceFiles: filesRes.value.sourceFiles ?? [],
          resourceFiles: filesRes.value.resourceFiles ?? [],
          auxFiles: filesRes.value.auxFiles ?? [],
        };
        setFilesData(nextFiles);
        patch.files = nextFiles;
      } else if (filesRes.status === 'rejected') {
        const msg =
          filesRes.reason instanceof Error
            ? filesRes.reason.message
            : String(filesRes.reason);
        toast.error(msg);
      }

      if (chkRes.status === 'fulfilled' && typeof chkRes.value === 'string') {
        setChecker(chkRes.value);
        if (!judgeDirtyRef.current.has('checker')) setCheckerInput(chkRes.value);
        patch.checker = chkRes.value;
      }

      if (valRes.status === 'fulfilled' && typeof valRes.value === 'string') {
        setValidator(valRes.value);
        if (!judgeDirtyRef.current.has('validator')) setValidatorInput(valRes.value);
        patch.validator = valRes.value;
      }

      if (intRes.status === 'fulfilled' && typeof intRes.value === 'string') {
        setInteractor(intRes.value);
        if (!judgeDirtyRef.current.has('interactor')) setInteractorInput(intRes.value);
        patch.interactor = intRes.value;
      }

      if (valTestsRes.status === 'fulfilled' && Array.isArray(valTestsRes.value)) {
        setValidatorTests(valTestsRes.value);
        patch.validatorTests = valTestsRes.value;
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

  // Reset editor selection & state cleanly on problem switch
  useEffect(() => {
    loadSeqRef.current++;
    fileOpenSeqRef.current++;
    fallbackFetchedRef.current = null;
    setLoading(false);
    setLoadingInline(false);
    setSelectedFile(null);
    setInlineContent('');
    setOrigResourceProps({ forTypes: '', stages: [], assets: [] });
    setFilesData(activeProblemBundle?.files ?? EMPTY_FILES);
    const chk = activeProblemBundle?.checker ?? '';
    const val = activeProblemBundle?.validator ?? '';
    const inter = activeProblemBundle?.interactor ?? '';
    setChecker(chk);
    setCheckerInput(chk);
    setValidator(val);
    setValidatorInput(val);
    setInteractor(inter);
    setInteractorInput(inter);
    setValidatorTests(activeProblemBundle?.validatorTests ?? []);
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
      if (!judgeDirtyRef.current.has('checker')) setCheckerInput(activeProblemBundle.checker);
    }
  }, [activeProblemId, activeProblemBundle?.checker]);

  useEffect(() => {
    if (activeProblemBundle?.validator !== undefined) {
      setValidator(activeProblemBundle.validator);
      if (!judgeDirtyRef.current.has('validator')) setValidatorInput(activeProblemBundle.validator);
    }
  }, [activeProblemId, activeProblemBundle?.validator]);

  useEffect(() => {
    if (activeProblemBundle?.interactor !== undefined) {
      setInteractor(activeProblemBundle.interactor);
      if (!judgeDirtyRef.current.has('interactor')) setInteractorInput(activeProblemBundle.interactor);
    }
  }, [activeProblemId, activeProblemBundle?.interactor]);

  useEffect(() => {
    if (activeProblemBundle?.validatorTests !== undefined) {
      setValidatorTests(activeProblemBundle.validatorTests);
    }
  }, [activeProblemId, activeProblemBundle?.validatorTests]);

  // Fallback fetch ONLY when bundle hasn't loaded yet AND not currently prefetching
  useEffect(() => {
    if (!activeProblemId || isPrefetchingThis) return;
    const bundleLoaded = Boolean(activeProblemBundle?.loadedAt);
    const hasFiles = activeProblemBundle?.files !== undefined;
    if (!bundleLoaded && !hasFiles && fallbackFetchedRef.current !== activeProblemId) {
      fallbackFetchedRef.current = activeProblemId;
      void loadAll();
    }
  }, [
    activeProblemId,
    activeProblemBundle?.loadedAt,
    activeProblemBundle?.files,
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
    const targetProblemId = activeProblemId;
    const seq = ++fileOpenSeqRef.current;
    setSavingInline(false);
    setInlineLoadError(false);
    const initForTypes = file.resourceAdvancedProperties?.forTypes ?? '';
    const initStages = file.resourceAdvancedProperties?.stages ?? [];
    const initAssets = file.resourceAdvancedProperties?.assets ?? [];

    setSelectedFile({ name: file.name, category: cat });
    setInlineSourceType(file.sourceType ?? '');
    setInlineForTypes(initForTypes);
    setInlineStages(initStages);
    setInlineAssets(initAssets);
    setOrigResourceProps({
      forTypes: initForTypes,
      stages: initStages,
      assets: initAssets,
    });
    setInlineContent('');
    setLoadingInline(true);
    try {
      const content = await callPolygon<string>('problem.viewFile', {
        problemId: targetProblemId,
        type: cat,
        name: file.name,
      });
      if (fileOpenSeqRef.current !== seq || (!mountedRef.current || activeProblemIdRef.current !== targetProblemId)) {
        return;
      }
      setInlineContent(typeof content === 'string' ? content : String(content ?? ''));
    } catch (err) {
      if (fileOpenSeqRef.current === seq && (mountedRef.current && activeProblemIdRef.current === targetProblemId)) {
        setInlineLoadError(true);
        toast.error(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (fileOpenSeqRef.current === seq && (mountedRef.current && activeProblemIdRef.current === targetProblemId)) {
        setLoadingInline(false);
      }
    }
  };

  const handleSaveInlineFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || loadingInline || inlineLoadError || savingRef.current.has('inline')) return;
    savingRef.current.add('inline');
    const seq = fileOpenSeqRef.current;
    const targetProblemId = activeProblemId;
    setSavingInline(true);
    try {
      const trimmedForTypes = inlineForTypes.trim();
      const forTypesParam =
        selectedFile.category === 'resource'
          ? trimmedForTypes
            ? trimmedForTypes
            : origResourceProps.forTypes
              ? ''
              : undefined
          : undefined;
      const stagesParam =
        selectedFile.category === 'resource'
          ? inlineStages.length > 0
            ? inlineStages.join(';')
            : origResourceProps.stages.length > 0
              ? ''
              : undefined
          : undefined;
      const assetsParam =
        selectedFile.category === 'resource'
          ? inlineAssets.length > 0
            ? inlineAssets.join(';')
            : origResourceProps.assets.length > 0
              ? ''
              : undefined
          : undefined;

      await callPolygon('problem.saveFile', {
        problemId: targetProblemId,
        type: selectedFile.category,
        name: selectedFile.name,
        file: inlineContent,
        sourceType:
          selectedFile.category === 'source' && inlineSourceType.trim()
            ? inlineSourceType.trim()
            : undefined,
        forTypes: forTypesParam,
        stages: stagesParam,
        assets: assetsParam,
      });

      if (mountedRef.current && fileOpenSeqRef.current === seq) {
        setOrigResourceProps({
          forTypes: trimmedForTypes,
          stages: [...inlineStages],
          assets: [...inlineAssets],
        });
      }
      toast.success(t('files.fileSaved', { name: selectedFile.name }));
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('inline');
      if (mountedRef.current && fileOpenSeqRef.current === seq) setSavingInline(false);
    }
  };

  const openNewFileModal = (mode: 'create' | 'upload') => {
    fileModalSeqRef.current++;
    setSavingFile(false);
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
    const targetProblemId = activeProblemId;
    if (savingRef.current.has('file')) return;
    savingRef.current.add('file');
    const seq = fileModalSeqRef.current;
    const selectionSeq = fileOpenSeqRef.current;
    setSavingFile(true);
    try {
      const commonParams: Record<string, unknown> = {
        problemId: targetProblemId,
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
          profile: activeProfile ?? undefined,
          fileField: 'file',
          params: commonParams,
        });
      } else {
        await callPolygon('problem.saveFile', {
          ...commonParams,
          file: editFileContent,
        });
      }

      if (!mountedRef.current || fileModalSeqRef.current !== seq) return;
      toast.success(t('files.fileSaved', { name: targetName }));
      setFileModalOpen(false);
      setFileCategory(editFileType);
      await loadAll();
      if (fileModalMode === 'create' && mountedRef.current && fileOpenSeqRef.current === selectionSeq) {
        fileOpenSeqRef.current++;
        setLoadingInline(false);
        setSelectedFile({ name: targetName, category: editFileType });
        setInlineContent(editFileContent);
        setInlineSourceType(editSourceType);
        setInlineForTypes(editForTypes);
        setInlineStages(editStages);
        setInlineAssets(editAssets);
        setOrigResourceProps({
          forTypes: editForTypes.trim(),
          stages: [...editStages],
          assets: [...editAssets],
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('file');
      if (mountedRef.current && fileModalSeqRef.current === seq) setSavingFile(false);
    }
  };

  const handleDownloadFile = async (name: string, cat: FileCategory) => {
    try {
      const res = await api.downloadPolygon(
        'problem.viewFile',
        { problemId: activeProblemId, type: cat, name },
        name,
        activeProfile ?? undefined
      );
      if (res.savedPath) toast.success(`${t('common.saved')} (${res.savedPath})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSetChecker = async (target?: string) => {
    if (savingRef.current.has('judge')) return;
    const val = (target ?? checkerInput).trim();
    if (!val) return;
    const targetProblemId = activeProblemId;
    const source = judgeDraftRef.current.checkerInput;
    loadSeqRef.current++;
    setLoading(false);
    savingRef.current.add('judge');
    setSettingJudge(true);
    try {
      await callPolygon('problem.setChecker', {
        problemId: targetProblemId,
        checker: val,
      });
      if (!mountedRef.current) return;
      loadSeqRef.current++;
      setLoading(false);
      if ((mountedRef.current && activeProblemIdRef.current === targetProblemId)) {
        setChecker(val);
        if (judgeDraftRef.current.checkerInput === source) {
          judgeDirtyRef.current.delete('checker');
          setCheckerInput(val);
        }
      }
      updateProblemCache(targetProblemId, { checker: val });
      toast.success(`${t('files.checker')}: ${val}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('judge');
      if (mountedRef.current) setSettingJudge(false);
    }
  };

  const handleSetValidator = async (target?: string) => {
    if (savingRef.current.has('judge')) return;
    const val = (target ?? validatorInput).trim();
    if (!val) return;
    const targetProblemId = activeProblemId;
    const source = judgeDraftRef.current.validatorInput;
    loadSeqRef.current++;
    setLoading(false);
    savingRef.current.add('judge');
    setSettingJudge(true);
    try {
      await callPolygon('problem.setValidator', {
        problemId: targetProblemId,
        validator: val,
      });
      if (!mountedRef.current) return;
      loadSeqRef.current++;
      setLoading(false);
      if ((mountedRef.current && activeProblemIdRef.current === targetProblemId)) {
        setValidator(val);
        if (judgeDraftRef.current.validatorInput === source) {
          judgeDirtyRef.current.delete('validator');
          setValidatorInput(val);
        }
      }
      updateProblemCache(targetProblemId, { validator: val });
      toast.success(`${t('files.validator')}: ${val}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('judge');
      if (mountedRef.current) setSettingJudge(false);
    }
  };

  const handleSetInteractor = async (target?: string) => {
    if (savingRef.current.has('judge')) return;
    const val = (target ?? interactorInput).trim();
    if (!val) return;
    const targetProblemId = activeProblemId;
    const source = judgeDraftRef.current.interactorInput;
    loadSeqRef.current++;
    setLoading(false);
    savingRef.current.add('judge');
    setSettingJudge(true);
    try {
      await callPolygon('problem.setInteractor', {
        problemId: targetProblemId,
        interactor: val,
      });
      if (!mountedRef.current) return;
      loadSeqRef.current++;
      setLoading(false);
      if ((mountedRef.current && activeProblemIdRef.current === targetProblemId)) {
        setInteractor(val);
        if (judgeDraftRef.current.interactorInput === source) {
          judgeDirtyRef.current.delete('interactor');
          setInteractorInput(val);
        }
      }
      updateProblemCache(targetProblemId, { interactor: val });
      toast.success(`${t('files.interactor')}: ${val}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('judge');
      if (mountedRef.current) setSettingJudge(false);
    }
  };

  const openAddValidatorTest = () => {
    validatorModalSeqRef.current++;
    setSavingValTest(false);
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
    validatorModalSeqRef.current++;
    setSavingValTest(false);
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
    if (savingRef.current.has('validatorTest')) return;
    savingRef.current.add('validatorTest');
    const seq = validatorModalSeqRef.current;
    setSavingValTest(true);
    try {
      await callPolygon('problem.saveValidatorTest', {
        problemId: activeProblemId,
        testIndex: valTestIndex,
        testInput: valTestInput,
        testVerdict: valTestVerdict,
        testGroup: valTestGroup.trim() || undefined,
        testset: valTestTestset.trim() || undefined,
      });
      toast.success(t('tests.testSaved', { index: valTestIndex }));
      if (mountedRef.current && validatorModalSeqRef.current === seq) setValTestModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('validatorTest');
      if (mountedRef.current && validatorModalSeqRef.current === seq) setSavingValTest(false);
    }
  };

  const toggleMulti = (list: string[], value: string, setter: (next: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const bundleLoaded = Boolean(activeProblemBundle?.loadedAt);
  const hasDataForCurrentTab =
    bundleLoaded ||
    (subTab === 'files'
      ? activeProblemBundle?.files !== undefined
      : subTab === 'checker'
        ? activeProblemBundle?.checker !== undefined
        : subTab === 'validator'
          ? activeProblemBundle?.validator !== undefined ||
            activeProblemBundle?.validatorTests !== undefined
          : activeProblemBundle?.interactor !== undefined);

  const showTabSpinner = !hasDataForCurrentTab && (loading || isPrefetchingThis);

  const renderLoadingCard = () => (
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
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#e4e7ec] dark:border-[#2a2e35]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-semibold tracking-tight text-neutral-900 dark:text-[#eceef2]">
              {t('files.title')}
            </h1>
            <span className="font-mono text-xs tabular-nums px-2 py-0.5 rounded-md border border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#16181c] text-neutral-600 dark:text-[#9ca3af]">
              #{activeProblemId}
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
          {(checker || validator || interactor) && (
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-neutral-500 dark:text-[#9ca3af]">
              {checker && (
                <span>
                  {t('files.checker')}:{' '}
                  <span className="text-neutral-800 dark:text-[#eceef2]">{checker}</span>
                </span>
              )}
              {validator && (
                <span>
                  {t('files.validator')}:{' '}
                  <span className="text-neutral-800 dark:text-[#eceef2]">{validator}</span>
                </span>
              )}
              {interactor && (
                <span>
                  {t('files.interactor')}:{' '}
                  <span className="text-neutral-800 dark:text-[#eceef2]">{interactor}</span>
                </span>
              )}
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

      {/* Segmented Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-0.5 rounded-md border border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f6f7f9] dark:bg-[#111316] p-0.5">
          {(
            [
              { id: 'files', label: t('nav.files'), meta: String(totalFilesCount) },
              { id: 'checker', label: t('files.checker'), meta: checker ? '✓' : undefined },
              {
                id: 'validator',
                label: `${t('files.validator')} & ${t('files.validatorTests')}`,
                meta: validatorTests.length > 0 ? String(validatorTests.length) : undefined,
              },
              {
                id: 'interactor',
                label: t('files.interactor'),
                meta: interactor ? '✓' : undefined,
              },
            ] as Array<{ id: SubTab; label: string; meta?: string }>
          ).map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={cn(
                  'inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-sm transition-colors',
                  active
                    ? 'bg-white dark:bg-[#23272e] text-neutral-900 dark:text-[#eceef2] font-medium shadow-sm'
                    : 'text-neutral-600 dark:text-[#9ca3af] hover:text-neutral-900 dark:hover:text-[#eceef2]'
                )}
              >
                <span>{tab.label}</span>
                {tab.meta && (
                  <span className="font-mono text-xs tabular-nums text-neutral-500 dark:text-[#9ca3af]">
                    {tab.meta}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {subTab === 'files' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openNewFileModal('upload')}
              className={BTN_OUTLINE}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t('files.uploadFile')}</span>
            </button>
            <button
              type="button"
              onClick={() => openNewFileModal('create')}
              className={BTN_PRIMARY}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('files.newFile')}</span>
            </button>
          </div>
        )}
      </div>

      {showTabSpinner ? (
        renderLoadingCard()
      ) : (
        <>
          {/* FILES TAB — Edge-aligned VS Code Master-Detail Split */}
          {subTab === 'files' && (
            <div
              className={cn(
                PANEL_CLS,
                'overflow-hidden flex flex-col lg:flex-row min-h-[540px]'
              )}
            >
              {/* Left Explorer Pane */}
              <div className="w-full lg:w-80 shrink-0 border-b lg:border-b-0 lg:border-r border-[#e4e7ec] dark:border-[#2a2e35] flex flex-col bg-[#f8f9fb] dark:bg-[#16181c] max-h-[72vh] lg:max-h-[75vh]">
                <div className="p-3 border-b border-[#e4e7ec] dark:border-[#2a2e35] space-y-2.5 shrink-0">
                  {/* Category Tabs */}
                  <div className="grid grid-cols-3 gap-0.5 rounded-md border border-[#e4e7ec] dark:border-[#2a2e35] bg-white dark:bg-[#111316] p-0.5">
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
                          'flex flex-col items-center justify-center px-1.5 py-1.5 rounded text-xs transition-colors',
                          fileCategory === cat.id
                            ? 'bg-[#f1f3f6] dark:bg-[#23272e] text-neutral-900 dark:text-[#eceef2] font-semibold'
                            : 'text-neutral-500 dark:text-[#9ca3af] hover:text-neutral-900 dark:hover:text-[#eceef2]'
                        )}
                      >
                        <span className="truncate max-w-full">{cat.label}</span>
                        <span className="font-mono tabular-nums opacity-75">{cat.count}</span>
                      </button>
                    ))}
                  </div>

                  {/* Search */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-neutral-400 dark:text-[#6b7280] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={fileSearch}
                      onChange={(e) => setFileSearch(e.target.value)}
                      placeholder={t('common.searchPlaceholder')}
                      className={cn(INPUT_CLS, 'pl-8')}
                    />
                  </div>
                </div>

                {/* File List */}
                <div className="overflow-y-auto flex-1 divide-y divide-[#e4e7ec] dark:divide-[#2a2e35]">
                  {currentFiles.length === 0 ? (
                    <div className="py-12 px-4 text-center text-sm text-neutral-500 dark:text-[#6b7280]">
                      <FolderOpen className="w-6 h-6 mx-auto mb-2 opacity-50" />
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
                            'group w-full px-3.5 py-2.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-2',
                            isSelected
                              ? 'bg-[#eef1f6] dark:bg-[#23272e] border-l-2 border-blue-600 dark:border-blue-500 pl-3'
                              : 'hover:bg-[#f1f3f6] dark:hover:bg-[#1f232a]'
                          )}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={cn(
                                  'font-mono text-sm truncate',
                                  isSelected
                                    ? 'font-semibold text-neutral-900 dark:text-[#eceef2]'
                                    : 'text-neutral-800 dark:text-[#eceef2]'
                                )}
                              >
                                {file.name}
                              </span>
                              {file.name === checker && (
                                <Badge tone="emerald">{t('files.checker')}</Badge>
                              )}
                              {file.name === validator && (
                                <Badge tone="sky">{t('files.validator')}</Badge>
                              )}
                              {file.name === interactor && (
                                <Badge tone="amber">{t('files.interactor')}</Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-[#6b7280] font-mono tabular-nums">
                              <span>{formatBytes(file.length)}</span>
                              {(file.sourceType || file.resourceAdvancedProperties?.forTypes) && (
                                <>
                                  <span>·</span>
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
                            className="p-1.5 rounded-md text-neutral-400 hover:text-neutral-900 dark:hover:text-[#eceef2] hover:bg-white dark:hover:bg-[#16181c] shrink-0 opacity-70 group-hover:opacity-100 transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Editor Pane */}
              <div className="flex-1 min-w-0 flex flex-col">
                {selectedFile ? (
                  <form onSubmit={handleSaveInlineFile} className="flex flex-col flex-1">
                    <div className="px-5 py-3 border-b border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#16181c] flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-semibold text-neutral-900 dark:text-[#eceef2] truncate">
                          {selectedFile.name}
                        </span>
                        <Badge tone="neutral">{selectedFile.category}</Badge>
                        {selectedFile.name === checker && (
                          <Badge tone="emerald">{t('files.checker')}</Badge>
                        )}
                        {selectedFile.name === validator && (
                          <Badge tone="sky">{t('files.validator')}</Badge>
                        )}
                        {selectedFile.name === interactor && (
                          <Badge tone="amber">{t('files.interactor')}</Badge>
                        )}
                        {selectedFileMeta && (
                          <span className="text-xs font-mono tabular-nums text-neutral-500 dark:text-[#6b7280]">
                            {formatBytes(selectedFileMeta.length)} ·{' '}
                            {formatTimestamp(selectedFileMeta.modificationTimeSeconds)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void handleDownloadFile(selectedFile.name, selectedFile.category)
                          }
                          className={BTN_OUTLINE}
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{t('common.download')}</span>
                        </button>
                        <button
                          type="submit"
                          disabled={savingInline || loadingInline || inlineLoadError}
                          className={BTN_BLUE}
                        >
                          {savingInline ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>{savingInline ? t('common.saving') : t('common.save')}</span>
                        </button>
                      </div>
                    </div>

                    <div className="p-5 space-y-4 flex-1 flex flex-col">
                      {selectedFile.category === 'source' && (
                        <div className="max-w-sm">
                          <label className="block text-xs font-medium text-neutral-600 dark:text-[#9ca3af] mb-1">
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
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-3.5 rounded-md border border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#111316]">
                          <div>
                            <label className="block text-xs font-medium text-neutral-600 dark:text-[#9ca3af] mb-1">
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
                            <label className="block text-xs font-medium text-neutral-600 dark:text-[#9ca3af] mb-2">
                              {t('files.stages')}
                            </label>
                            <div className="flex flex-wrap gap-3">
                              {['COMPILE', 'RUN'].map((st) => (
                                <label
                                  key={st}
                                  className="inline-flex items-center gap-1.5 text-sm text-neutral-700 dark:text-[#eceef2] cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={inlineStages.includes(st)}
                                    onChange={() =>
                                      toggleMulti(inlineStages, st, setInlineStages)
                                    }
                                    className="h-4 w-4 rounded border-neutral-300 dark:border-[#3b414c] text-blue-600"
                                  />
                                  <span className="font-mono text-xs">{st}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-neutral-600 dark:text-[#9ca3af] mb-2">
                              {t('files.assets')}
                            </label>
                            <div className="flex flex-wrap gap-2.5">
                              {['VALIDATOR', 'INTERACTOR', 'CHECKER', 'SOLUTION'].map((as) => (
                                <label
                                  key={as}
                                  className="inline-flex items-center gap-1.5 text-xs text-neutral-700 dark:text-[#eceef2] cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={inlineAssets.includes(as)}
                                    onChange={() =>
                                      toggleMulti(inlineAssets, as, setInlineAssets)
                                    }
                                    className="h-4 w-4 rounded border-neutral-300 dark:border-[#3b414c] text-blue-600"
                                  />
                                  <span className="font-mono">{as}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {loadingInline ? (
                        <div className="flex-1 py-20 flex flex-col items-center justify-center gap-2.5 text-center text-sm text-neutral-500 dark:text-[#9ca3af]">
                          <Loader2 className="w-5 h-5 animate-spin text-blue-600 dark:text-blue-400" />
                          <span>{t('common.fetching')}</span>
                        </div>
                      ) : (
                        <CodeEditor
                          value={inlineContent}
                          onChange={setInlineContent}
                          label={selectedFile.name}
                          minHeight="440px"
                          className="flex-1"
                        />
                      )}
                    </div>
                  </form>
                ) : (
                  <div className="flex-1 py-20 px-6 flex flex-col items-center justify-center text-center gap-3">
                    <FileCode2 className="w-8 h-8 text-neutral-300 dark:text-[#3b414c]" />
                    <div className="space-y-1 max-w-sm">
                      <div className="text-sm font-medium text-neutral-900 dark:text-[#eceef2]">
                        {t('files.editFile')}
                      </div>
                      <p className="text-xs text-neutral-500 dark:text-[#9ca3af] leading-relaxed">
                        {currentFiles.length > 0
                          ? t('common.itemsCount', { count: currentFiles.length })
                          : t('files.noFiles')}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* CHECKER TAB */}
          {subTab === 'checker' && (
            <div className={cn(PANEL_CLS, 'divide-y divide-[#e4e7ec] dark:divide-[#2a2e35]')}>
              <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-neutral-500 dark:text-[#9ca3af]">
                    {t('files.currentChecker')}
                  </div>
                  <div className="font-mono text-base font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {checker || t('common.none')}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={checkerInput}
                    onChange={(e) => { judgeDirtyRef.current.add('checker'); setCheckerInput(e.target.value); }}
                    placeholder="std::ncmp.cpp / check.cpp"
                    className={cn(INPUT_CLS, 'w-64 font-mono')}
                  />
                  <button
                    type="button"
                    disabled={settingJudge || !checkerInput.trim()}
                    onClick={() => void handleSetChecker()}
                    className={BTN_BLUE}
                  >
                    {settingJudge && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{t('files.setChecker')}</span>
                  </button>
                </div>
              </div>

              {filesData.sourceFiles.length > 0 && (
                <div className="p-5 space-y-2.5">
                  <div className="text-xs font-medium text-neutral-500 dark:text-[#9ca3af]">
                    {t('files.customCheckers')}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {filesData.sourceFiles.map((f) => (
                      <button
                        key={f.name}
                        type="button"
                        disabled={settingJudge}
                        onClick={() => void handleSetChecker(f.name)}
                        className={cn(
                          'px-3 py-1.5 text-sm font-mono rounded-md border transition-colors',
                          checker === f.name
                            ? 'border-emerald-600/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold'
                            : 'border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#111316] text-neutral-700 dark:text-[#eceef2] hover:bg-[#f1f3f6] dark:hover:bg-[#23272e]'
                        )}
                      >
                        {f.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="p-5 space-y-3">
                <div className="text-xs font-medium text-neutral-500 dark:text-[#9ca3af]">
                  {t('files.standardCheckers')}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                  {STANDARD_CHECKERS.map((sc) => {
                    const active = checker === sc.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        disabled={settingJudge}
                        onClick={() => void handleSetChecker(sc.id)}
                        className={cn(
                          'p-3.5 rounded-md border text-left transition-colors',
                          active
                            ? 'border-emerald-600/60 bg-emerald-500/10'
                            : 'border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#16181c] hover:bg-[#f1f3f6] dark:hover:bg-[#23272e]'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-sm font-semibold text-neutral-900 dark:text-[#eceef2]">
                            {sc.label}
                          </span>
                          {active && <Badge tone="emerald">{t('common.enabled')}</Badge>}
                        </div>
                        <div className="text-xs text-neutral-600 dark:text-[#9ca3af] mt-1 leading-relaxed">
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
            <div className="space-y-5">
              <div className={cn(PANEL_CLS, 'p-5 flex flex-wrap items-center justify-between gap-4')}>
                <div>
                  <div className="text-xs font-medium text-neutral-500 dark:text-[#9ca3af]">
                    {t('files.currentValidator')}
                  </div>
                  <div className="font-mono text-base font-semibold text-neutral-900 dark:text-[#eceef2] mt-0.5">
                    {validator || t('common.none')}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={validatorInput}
                    onChange={(e) => { judgeDirtyRef.current.add('validator'); setValidatorInput(e.target.value); }}
                    className={cn(INPUT_CLS, 'w-52 font-mono')}
                  >
                    <option value="">{t('files.sourceFiles')}</option>
                    {filesData.sourceFiles.map((f) => (
                      <option key={f.name} value={f.name}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={validatorInput}
                    onChange={(e) => { judgeDirtyRef.current.add('validator'); setValidatorInput(e.target.value); }}
                    placeholder="val.cpp"
                    className={cn(INPUT_CLS, 'w-44 font-mono')}
                  />
                  <button
                    type="button"
                    disabled={settingJudge || !validatorInput.trim()}
                    onClick={() => void handleSetValidator()}
                    className={BTN_BLUE}
                  >
                    <span>{t('files.setValidator')}</span>
                  </button>
                </div>
              </div>

              {/* Validator Tests Table */}
              <div className={cn(PANEL_CLS, 'overflow-hidden')}>
                <div className="px-5 py-3 border-b border-[#e4e7ec] dark:border-[#2a2e35] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#eceef2]">
                      {t('files.validatorTests')}
                    </h2>
                    <span className="text-xs font-mono tabular-nums text-neutral-500 dark:text-[#9ca3af]">
                      {validatorTests.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={openAddValidatorTest}
                    className={BTN_PRIMARY}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('files.addValidatorTest')}</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#16181c] text-xs font-medium text-neutral-500 dark:text-[#9ca3af]">
                        <th className="py-2.5 px-4">#</th>
                        <th className="py-2.5 px-4">{t('files.verdict')}</th>
                        <th className="py-2.5 px-4">
                          {t('tests.testset')} / {t('tests.group')}
                        </th>
                        <th className="py-2.5 px-4">{t('files.testInput')}</th>
                        <th className="py-2.5 px-4 text-right">{t('common.actions')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e4e7ec] dark:divide-[#2a2e35]">
                      {validatorTests.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="py-12 text-center text-sm text-neutral-500 dark:text-[#6b7280]"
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
                              className="hover:bg-[#f8f9fb] dark:hover:bg-[#23272e] transition-colors"
                            >
                              <td className="py-2.5 px-4 font-mono tabular-nums font-medium text-neutral-900 dark:text-[#eceef2]">
                                #{vt.index}
                              </td>
                              <td className="py-2.5 px-4">
                                <Badge tone={v === 'VALID' ? 'emerald' : 'rose'}>{v}</Badge>
                              </td>
                              <td className="py-2.5 px-4 font-mono text-xs text-neutral-600 dark:text-[#9ca3af]">
                                {vt.testset || '—'} / {vt.group || '—'}
                              </td>
                              <td className="py-2.5 px-4 font-mono text-sm text-neutral-700 dark:text-[#eceef2] max-w-md truncate">
                                {(vt.input || '').replace(/\n/g, ' ↵ ').slice(0, 120)}
                              </td>
                              <td className="py-2.5 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => openEditValidatorTest(vt)}
                                  className={BTN_GHOST}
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
            <div className={cn(PANEL_CLS, 'divide-y divide-[#e4e7ec] dark:divide-[#2a2e35]')}>
              <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium text-neutral-500 dark:text-[#9ca3af]">
                    {t('files.currentInteractor')}
                  </div>
                  <div className="font-mono text-base font-semibold text-neutral-900 dark:text-[#eceef2] mt-0.5">
                    {interactor || t('common.none')}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={interactorInput}
                    onChange={(e) => { judgeDirtyRef.current.add('interactor'); setInteractorInput(e.target.value); }}
                    className={cn(INPUT_CLS, 'w-52 font-mono')}
                  >
                    <option value="">{t('files.sourceFiles')}</option>
                    {filesData.sourceFiles.map((f) => (
                      <option key={f.name} value={f.name}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={interactorInput}
                    onChange={(e) => { judgeDirtyRef.current.add('interactor'); setInteractorInput(e.target.value); }}
                    placeholder="interactor.cpp"
                    className={cn(INPUT_CLS, 'w-48 font-mono')}
                  />
                  <button
                    type="button"
                    disabled={settingJudge || !interactorInput.trim()}
                    onClick={() => void handleSetInteractor()}
                    className={BTN_BLUE}
                  >
                    <span>{t('files.setInteractor')}</span>
                  </button>
                </div>
              </div>

              {filesData.sourceFiles.length > 0 && (
                <div className="p-5 space-y-2.5">
                  <div className="text-xs font-medium text-neutral-500 dark:text-[#9ca3af]">
                    {t('files.sourceFiles')}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {filesData.sourceFiles.map((f) => (
                      <button
                        key={f.name}
                        type="button"
                        disabled={settingJudge}
                        onClick={() => void handleSetInteractor(f.name)}
                        className={cn(
                          'px-3 py-1.5 text-sm font-mono rounded-md border transition-colors',
                          interactor === f.name
                            ? 'border-blue-600/60 bg-blue-500/10 text-blue-700 dark:text-blue-300 font-semibold'
                            : 'border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#111316] text-neutral-700 dark:text-[#eceef2] hover:bg-[#f1f3f6] dark:hover:bg-[#23272e]'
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
        onClose={() => { if (!savingFile) { fileModalSeqRef.current++; setFileModalOpen(false); } }}
        title={fileModalMode === 'upload' ? t('files.uploadFile') : t('files.newFile')}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => { if (!savingFile) { fileModalSeqRef.current++; setFileModalOpen(false); } }}
              className={BTN_OUTLINE}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="file-save-form"
              disabled={savingFile}
              className={BTN_BLUE}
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
        <form id="file-save-form" onSubmit={handleCreateOrUploadFile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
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
              <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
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
                <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-3.5 rounded-md border border-[#e4e7ec] dark:border-[#2a2e35] bg-[#f8f9fb] dark:bg-[#111316]">
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-[#9ca3af] mb-1">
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
                <label className="block text-xs font-medium text-neutral-600 dark:text-[#9ca3af] mb-2">
                  {t('files.stages')}
                </label>
                <div className="flex gap-3">
                  {['COMPILE', 'RUN'].map((st) => (
                    <label
                      key={st}
                      className="inline-flex items-center gap-1.5 text-sm text-neutral-700 dark:text-[#eceef2] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={editStages.includes(st)}
                        onChange={() => toggleMulti(editStages, st, setEditStages)}
                        className="h-4 w-4 rounded border-neutral-300 dark:border-[#3b414c] text-blue-600"
                      />
                      <span className="font-mono text-xs">{st}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-600 dark:text-[#9ca3af] mb-2">
                  {t('files.assets')}
                </label>
                <div className="flex flex-wrap gap-2.5">
                  {['VALIDATOR', 'INTERACTOR', 'CHECKER', 'SOLUTION'].map((as) => (
                    <label
                      key={as}
                      className="inline-flex items-center gap-1.5 text-xs text-neutral-700 dark:text-[#eceef2] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={editAssets.includes(as)}
                        onChange={() => toggleMulti(editAssets, as, setEditAssets)}
                        className="h-4 w-4 rounded border-neutral-300 dark:border-[#3b414c] text-blue-600"
                      />
                      <span className="font-mono">{as}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {fileModalMode === 'upload' ? (
            <div className="p-8 rounded-md border border-dashed border-[#d6dae2] dark:border-[#3b414c] bg-[#f8f9fb] dark:bg-[#111316] text-center space-y-3">
              <Upload className="w-6 h-6 text-neutral-400 dark:text-[#6b7280] mx-auto" />
              <div>
                <input
                  type="file"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setUploadBinaryFile(f);
                    if (f && !editFileName) setEditFileName(f.name);
                  }}
                  className="text-sm text-neutral-700 dark:text-[#eceef2] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-[#e4e7ec] dark:file:border-[#2a2e35] file:text-sm file:font-medium file:bg-white dark:file:bg-[#1c1f24] file:text-neutral-800 dark:file:text-[#eceef2] hover:file:bg-[#f1f3f6] dark:hover:file:bg-[#23272e]"
                />
              </div>
              {uploadBinaryFile && (
                <div className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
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
            />
          )}
        </form>
      </Modal>

      {/* Validator Test Modal */}
      <Modal
        open={valTestModalOpen}
        onClose={() => { if (!savingValTest) { validatorModalSeqRef.current++; setValTestModalOpen(false); } }}
        title={t('files.editValidatorTest')}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setValTestModalOpen(false)}
              className={BTN_OUTLINE}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="val-test-form"
              disabled={savingValTest}
              className={BTN_BLUE}
            >
              {savingValTest ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{savingValTest ? t('common.saving') : t('common.save')}</span>
            </button>
          </>
        }
      >
        <form id="val-test-form" onSubmit={handleSaveValidatorTest} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
                {t('tests.testIndex')}
              </label>
              <input
                type="number"
                min={1}
                value={valTestIndex}
                onChange={(e) => setValTestIndex(Number(e.target.value))}
                className={cn(INPUT_CLS, 'font-mono tabular-nums')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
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
              <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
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
              <label className="block text-sm font-medium text-neutral-700 dark:text-[#eceef2] mb-1.5">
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
          />
        </form>
      </Modal>
    </div>
  );
}
