import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FilePlus2,
  FolderGit2,
  FolderSearch,
  Globe,
  Loader2,
  RefreshCw,
  Rocket,
  Save,
  Sparkles,
  Upload,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cn, QUICK_STATEMENT_LANGUAGES } from '../lib/utils';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { McpHistoryPanel } from '../components/McpHistoryPanel';
import type { ProblemWorkspace, PushStepResult } from '../types/polygon';

interface PushSectionOption {
  id: string;
  labelKey: Parameters<ReturnType<typeof useI18n>['t']>[0];
}

const PUSH_SECTIONS: PushSectionOption[] = [
  { id: 'info', labelKey: 'workspace.sectionInfo' },
  { id: 'meta', labelKey: 'workspace.sectionMeta' },
  { id: 'statements', labelKey: 'workspace.sectionStatements' },
  { id: 'resources', labelKey: 'workspace.sectionResources' },
  { id: 'files', labelKey: 'workspace.sectionFiles' },
  { id: 'judge', labelKey: 'workspace.sectionJudge' },
  { id: 'solutions', labelKey: 'workspace.sectionSolutions' },
  { id: 'script', labelKey: 'workspace.sectionScript' },
  { id: 'tests', labelKey: 'workspace.sectionTests' },
  { id: 'groups', labelKey: 'tests.testGroups' },
];

const CHECKER_PRESETS = [
  ['exact', 'std::fcmp.cpp', 'Compare lines, including spaces'],
  ['tokens', 'std::wcmp.cpp', 'Compare tokens, ignoring whitespace'],
  ['integers', 'std::ncmp.cpp', 'Compare a sequence of 64-bit integers'],
  ['integer', 'std::icmp.cpp', 'Compare one 32-bit integer'],
  ['float-4', 'std::rcmp4.cpp', 'Real numbers, absolute or relative error 1e-4'],
  ['float-6', 'std::rcmp6.cpp', 'Real numbers, absolute or relative error 1e-6'],
  ['float-9', 'std::rcmp9.cpp', 'Real numbers, absolute or relative error 1e-9'],
  ['yes-no', 'std::yesno.cpp', 'YES or NO, ignoring case'],
  ['custom', 'checker.cpp', 'Editable testlib C++ checker'],
] as const;

const CHECKER_DESCRIPTIONS: Record<string, readonly string[]> = {
  vi: ['So sánh từng dòng, kể cả dấu cách', 'So sánh token, bỏ qua khoảng trắng', 'Dãy số nguyên 64-bit', 'Một số nguyên 32-bit', 'Số thực, sai số tuyệt đối hoặc tương đối 1e-4', 'Số thực, sai số tuyệt đối hoặc tương đối 1e-6', 'Số thực, sai số tuyệt đối hoặc tương đối 1e-9', 'YES hoặc NO, không phân biệt hoa thường', 'Checker C++ dùng testlib, có thể chỉnh sửa'],
  ja: ['空白を含めて行を比較', '空白を無視してトークンを比較', '64ビット整数の列を比較', '32ビット整数を1つ比較', '実数の絶対誤差または相対誤差 1e-4', '実数の絶対誤差または相対誤差 1e-6', '実数の絶対誤差または相対誤差 1e-9', '大文字・小文字を区別せず YES / NO を比較', '編集可能な testlib C++ チェッカー'],
  zh: ['逐行比较，包含空格', '比较词元，忽略空白', '比较一组 64 位整数', '比较一个 32 位整数', '实数绝对或相对误差 1e-4', '实数绝对或相对误差 1e-6', '实数绝对或相对误差 1e-9', '比较 YES 或 NO，不区分大小写', '可编辑的 testlib C++ 检查器'],
  ru: ['Сравнение строк с учётом пробелов', 'Сравнение токенов без учёта пробелов', 'Последовательность 64-битных целых чисел', 'Одно 32-битное целое число', 'Вещественные числа, абсолютная или относительная погрешность 1e-4', 'Вещественные числа, абсолютная или относительная погрешность 1e-6', 'Вещественные числа, абсолютная или относительная погрешность 1e-9', 'YES или NO без учёта регистра', 'Редактируемый C++ чекер на testlib'],
};

type NavigateToWorkspace = (tab: 'workspace') => void;

const pendingProblemCreation = new WeakSet<NavigateToWorkspace>();

export function openProblemCreation(navigate: NavigateToWorkspace) {
  pendingProblemCreation.add(navigate);
  navigate('workspace');
}

export function WorkspaceStudioView() {
  const {
    isDesktop,
    workspaceDir,
    setWorkspaceDir,
    activeProblemId,
    activeProfile,
    selectProblem,
    setActiveTab,
    menuSignal,
    consumeMenuSignal,
    toast,
  } = useApp();
  const { t, polygonLanguages, locale } = useI18n();

  const [dirInput, setDirInput] = useState(workspaceDir);
  const [exists, setExists] = useState(false);
  const [project, setProject] = useState<ProblemWorkspace | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmation, setConfirmation] = useState<{ message: string; action: () => void; title?: string } | null>(null);

  // Init form state
  const [initName, setInitName] = useState('my-problem');
  const [initLangs, setInitLangs] = useState<string[]>(['vietnamese', 'english']);
  const [initTimeLimit, setInitTimeLimit] = useState(1000);
  const [initMemoryLimit, setInitMemoryLimit] = useState(256);
  const [initInteractive, setInitInteractive] = useState(false);
  const [initChecker, setInitChecker] = useState('tokens');
  const [initLibraries, setInitLibraries] = useState(true);
  const [initializing, setInitializing] = useState(false);
  const [focusInitName, setFocusInitName] = useState(false);

  // Pull & Push state
  const [targetProblemId, setTargetProblemId] = useState<string>(
    activeProblemId ? String(activeProblemId) : ''
  );
  const [includeTests, setIncludeTests] = useState(true);
  const [includeResources, setIncludeResources] = useState(true);
  const [pulling, setPulling] = useState(false);

  const [selectedSections, setSelectedSections] = useState<string[]>(
    PUSH_SECTIONS.map((s) => s.id)
  );
  const [selectedLangs, setSelectedLangs] = useState<string[]>([]);
  const [commitAfterPush, setCommitAfterPush] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [minorChanges, setMinorChanges] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [pushSteps, setPushSteps] = useState<PushStepResult[]>([]);
  const [publishUncertainDir, setPublishUncertainDir] = useState<string | null>(null);

  // Local resource upload
  const [uploadingRes, setUploadingRes] = useState(false);

  const pushPanelRef = useRef<HTMLDivElement>(null);
  const pullPanelRef = useRef<HTMLFormElement>(null);
  const initNameRef = useRef<HTMLInputElement>(null);
  const openedForCreation = useRef(pendingProblemCreation.has(setActiveTab) || menuSignal?.action === 'new-problem');
  const dirInputRef = useRef(dirInput);
  const workspaceRequestRef = useRef(0);
  const workspaceControllerRef = useRef<AbortController | null>(null);
  const projectRevisionRef = useRef(0);
  const savedRevisionRef = useRef(0);
  const savingRef = useRef(false);
  const operationRef = useRef(false);
  const mountedRef = useRef(true);
  const profileRef = useRef(activeProfile);
  const profileGenerationRef = useRef(0);
  const problemRef = useRef(activeProblemId);
  const dirEditedRef = useRef(false);
  const targetEditedRef = useRef(false);
  const loadedDirRef = useRef<string | null>(null);
  const workspaceLoadedRef = useRef(false);
  const busy = saving || initializing || pulling || pushing || uploadingRes;
  const workspaceReady = Boolean(project && exists && loadedDirRef.current === dirInput.trim());
  const publishUncertain = publishUncertainDir === dirInput.trim() && !project?.problemId;
  dirInputRef.current = dirInput;
  problemRef.current = activeProblemId;
  if (profileRef.current !== activeProfile) {
    profileRef.current = activeProfile;
    profileGenerationRef.current++;
    workspaceRequestRef.current++;
    workspaceControllerRef.current?.abort();
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      workspaceRequestRef.current++;
      workspaceControllerRef.current?.abort();
    };
  }, []);

  const invalidateWorkspaceRequest = useCallback(() => {
    workspaceRequestRef.current++;
    workspaceControllerRef.current?.abort();
    setLoading(false);
  }, []);

  const editDirectory = (value: string) => {
    dirEditedRef.current = true;
    dirInputRef.current = value;
    invalidateWorkspaceRequest();
    setDirInput(value);
    setConfirmation(null);
  };

  const editProject = (next: ProblemWorkspace) => {
    projectRevisionRef.current++;
    invalidateWorkspaceRequest();
    setProject(next);
  };

  const requestConfirmation = useCallback((message: string, action: () => void, title?: string) => {
    setConfirmation({ message, action, title });
  }, []);

  const requestNewProblem = useCallback(() => {
    const startNew = () => {
      invalidateWorkspaceRequest();
      setProject(null);
      setExists(false);
      setSelectedLangs([]);
      setPushSteps([]);
      loadedDirRef.current = null;
      targetEditedRef.current = true;
      setTargetProblemId('');
      setInitName('my-problem');
      setInitLangs(['vietnamese', 'english']);
      setInitTimeLimit(1000);
      setInitMemoryLimit(256);
      setInitInteractive(false);
      setInitChecker('tokens');
      setInitLibraries(true);
      setSelectedSections(PUSH_SECTIONS.map((section) => section.id));
      setCommitAfterPush(false);
      setCommitMessage('');
      setMinorChanges(false);
      setFocusInitName(true);
      projectRevisionRef.current++;
      savedRevisionRef.current = projectRevisionRef.current;
    };
    if (projectRevisionRef.current !== savedRevisionRef.current) {
      requestConfirmation(t('common.discardChangesConfirm'), startNew);
    } else startNew();
  }, [invalidateWorkspaceRequest, requestConfirmation, t]);

  useEffect(() => {
    if (!dirEditedRef.current && workspaceDir) {
      dirInputRef.current = workspaceDir;
      setDirInput(workspaceDir);
    }
  }, [workspaceDir]);

  useEffect(() => {
    targetEditedRef.current = false;
    setTargetProblemId(activeProblemId ? String(activeProblemId) : '');
    setConfirmation(null);
  }, [activeProblemId, activeProfile]);

  const loadWorkspace = useCallback(
    async (customDir?: string) => {
      if (operationRef.current || savingRef.current) return;
      const target = (customDir ?? dirInputRef.current).trim();
      const requestId = ++workspaceRequestRef.current;
      const profileGeneration = profileGenerationRef.current;
      const problemId = problemRef.current;
      workspaceControllerRef.current?.abort();
      const controller = new AbortController();
      workspaceControllerRef.current = controller;
      const isCurrent = () => mountedRef.current && workspaceRequestRef.current === requestId &&
        profileGenerationRef.current === profileGeneration && !controller.signal.aborted;
      setLoading(true);
      try {
        const res = await api.getWorkspace(target || undefined, { signal: controller.signal });
        if (!isCurrent()) return;
        dirEditedRef.current = false;
        dirInputRef.current = res.dir;
        setDirInput(res.dir);
        setWorkspaceDir(res.dir);
        setExists(res.exists);
        setProject(res.project ?? null);
        loadedDirRef.current = res.dir.trim();
        workspaceLoadedRef.current = true;
        if (res.project?.problemId) setPublishUncertainDir(null);
        projectRevisionRef.current++;
        savedRevisionRef.current = projectRevisionRef.current;
        setSelectedLangs(Object.keys(res.project?.statements ?? {}));
        if (problemRef.current === problemId && !targetEditedRef.current) {
          setTargetProblemId(res.project?.problemId ? String(res.project.problemId) : '');
        }
      } catch (err) {
        if (isCurrent()) toast.error(err instanceof Error ? err.message : String(err));
      } finally {
        if (isCurrent()) {
          workspaceLoadedRef.current = true;
          setLoading(false);
        }
      }
    },
    [setWorkspaceDir, toast]
  );

  useEffect(() => {
    if (pendingProblemCreation.delete(setActiveTab)) requestNewProblem();
    if (openedForCreation.current || menuSignal?.action === 'open-workspace') return;
    void loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!focusInitName) return;
    initNameRef.current?.focus();
    setFocusInitName(false);
  }, [focusInitName]);

  const handleSaveLocal = useCallback(async () => {
    if (!project || !workspaceReady || publishUncertain || savingRef.current || operationRef.current || loading) return;
    savingRef.current = true;
    const requestId = workspaceRequestRef.current;
    const revision = projectRevisionRef.current;
    const profileGeneration = profileGenerationRef.current;
    const target = dirInput.trim();
    const isCurrent = () => mountedRef.current && workspaceRequestRef.current === requestId &&
      profileGenerationRef.current === profileGeneration && dirInputRef.current.trim() === target;
    setSaving(true);
    try {
      const res = await api.saveWorkspace({
        dir: dirInput.trim() || undefined,
        project,
      });
      if (!isCurrent()) return;
      if (projectRevisionRef.current === revision) setProject(res.project);
      savedRevisionRef.current = revision;
      toast.success(t('workspace.savedLocal'));
    } catch (err) {
      if (isCurrent()) toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current = false;
      if (mountedRef.current) setSaving(false);
    }
  }, [dirInput, loading, project, t, toast, workspaceReady, publishUncertain]);

  useEffect(() => {
    if (menuSignal?.action === 'save-workspace' &&
        (!workspaceLoadedRef.current || loading || busy)) return;
    if (busy) return;
    if (!menuSignal || !consumeMenuSignal(menuSignal.nonce)) return;
    if (menuSignal.action === 'open-workspace' && typeof menuSignal.payload === 'string') {
      dirInputRef.current = menuSignal.payload;
      setDirInput(menuSignal.payload);
      void loadWorkspace(menuSignal.payload);
    } else if (menuSignal.action === 'save-workspace') {
      void handleSaveLocal();
    } else if (menuSignal.action === 'push-polygon') {
      pushPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (menuSignal.action === 'pull-polygon') {
      pullPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (menuSignal.action === 'new-problem') {
      requestNewProblem();
    }
  }, [menuSignal, consumeMenuSignal, handleSaveLocal, loadWorkspace, requestNewProblem, busy, loading]);

  const handleBrowseFolder = async () => {
    const requestId = workspaceRequestRef.current;
    try {
      const picked = await api.pickFolder(dirInput || undefined);
      if (picked && mountedRef.current && requestId === workspaceRequestRef.current && !operationRef.current) {
        editDirectory(picked);
        setWorkspaceDir(picked);
        void loadWorkspace(picked);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    }
  };

  const beginOperation = () => {
    if (operationRef.current || savingRef.current || loading) return null;
    operationRef.current = true;
    const requestId = ++workspaceRequestRef.current;
    const generation = profileGenerationRef.current;
    workspaceControllerRef.current?.abort();
    const target = dirInputRef.current.trim();
    return {
      dir: target || undefined,
      isCurrent: () => mountedRef.current && requestId === workspaceRequestRef.current &&
        generation === profileGenerationRef.current && dirInputRef.current.trim() === target,
    };
  };

  const acceptWorkspace = (dir: string, next: ProblemWorkspace) => {
    dirEditedRef.current = false;
    dirInputRef.current = dir;
    loadedDirRef.current = dir.trim();
    workspaceLoadedRef.current = true;
    setDirInput(dir);
    setWorkspaceDir(dir);
    setExists(true);
    setProject(next);
    projectRevisionRef.current++;
    savedRevisionRef.current = projectRevisionRef.current;
    setSelectedLangs(Object.keys(next.statements ?? {}));
    targetEditedRef.current = false;
    setTargetProblemId(next.problemId ? String(next.problemId) : '');
    setPushSteps([]);
    if (next.problemId) setPublishUncertainDir(null);
  };

  const handleInitWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    const operation = beginOperation();
    if (!operation) return;
    setInitializing(true);
    try {
      const res = await api.initWorkspace({
        dir: operation.dir,
        name: initName.trim() || 'my-problem',
        languages: initLangs.length > 0 ? initLangs : ['english'],
        timeLimit: initTimeLimit,
        memoryLimit: initMemoryLimit,
        interactive: initInteractive,
        checker: initChecker,
        includeLibraries: initLibraries,
      });
      if (!operation.isCurrent()) return;
      acceptWorkspace(res.dir, res.project);
      toast.success(t('workspace.initSuccess', { dir: res.dir }));
    } catch (err) {
      if (operation.isCurrent()) toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      operationRef.current = false;
      if (mountedRef.current) setInitializing(false);
    }
  };

  const handlePull = async (e: React.FormEvent) => {
    e.preventDefault();
    const pid = Number(targetProblemId.trim());
    if (!Number.isInteger(pid) || pid <= 0) {
      toast.warning(t('problems.openByIdPlaceholder'));
      return;
    }
    if (!activeProfile) return;
    const operation = beginOperation();
    if (!operation) return;
    setPulling(true);
    try {
      const res = await api.pullWorkspace({
        problemId: pid,
        profile: activeProfile,
        dir: operation.dir,
        includeTests,
        includeResources,
      });
      if (!operation.isCurrent()) return;
      acceptWorkspace(res.dir, res.project);
      selectProblem(pid);
      toast.success(t('workspace.pullComplete', { problemId: pid, dir: res.dir }));
    } catch (err) {
      if (operation.isCurrent()) toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      operationRef.current = false;
      if (mountedRef.current) setPulling(false);
    }
  };

  const handlePush = async (e: React.FormEvent) => {
    e.preventDefault();
    const pid = Number(targetProblemId.trim());
    if (!Number.isInteger(pid) || pid <= 0) {
      toast.warning(t('problems.openByIdPlaceholder'));
      return;
    }
    if (!activeProfile || !workspaceReady) return;
    const operation = beginOperation();
    if (!operation) return;
    const revision = projectRevisionRef.current;
    setPushing(true);
    setPushSteps([]);
    try {
      if (project && !publishUncertain) {
        await api.saveWorkspace({ dir: operation.dir, project });
      }
      if (!operation.isCurrent()) return;
      if (!publishUncertain) savedRevisionRef.current = revision;
      const res = await api.pushWorkspace({
        problemId: pid,
        profile: activeProfile,
        dir: operation.dir,
        sections: selectedSections,
        languages: selectedLangs.length > 0 ? selectedLangs : undefined,
        commit: commitAfterPush,
        commitMessage: commitMessage.trim() || undefined,
        minorChanges,
      });
      if (!operation.isCurrent()) return;
      const steps = Array.isArray(res.steps) ? res.steps : [];
      setPushSteps(steps);
      const succeeded = steps.filter(
        (s) => s.ok === true || s.status === 'ok' || s.status === 'skipped'
      ).length;
      if (res.ok) {
        toast.success(t('workspace.pushComplete', { succeeded, total: steps.length }));
      } else {
        toast.warning(t('workspace.pushComplete', { succeeded, total: steps.length }));
      }
      selectProblem(pid);
    } catch (err) {
      if (operation.isCurrent()) toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      operationRef.current = false;
      if (mountedRef.current) setPushing(false);
    }
  };

  const handlePublish = async (confirmed = false) => {
    if (!project || !workspaceReady || !activeProfile || publishUncertain || selectedSections.length === 0) return;
    if (!project.problemId && !confirmed) {
      const requestId = workspaceRequestRef.current;
      const generation = profileGenerationRef.current;
      const revision = projectRevisionRef.current;
      requestConfirmation(t.raw('workspace.createRemoteConfirm', { name: project.name ?? '', profile: activeProfile }), () => {
        if (requestId === workspaceRequestRef.current && generation === profileGenerationRef.current &&
            revision === projectRevisionRef.current) void handlePublish(true);
      }, t.raw('workspace.createRemote'));
      return;
    }
    const operation = beginOperation();
    if (!operation) return;
    const revision = projectRevisionRef.current;
    let publishedId: number | undefined;
    let attempted = false;
    setPushing(true);
    setPushSteps([]);
    try {
      const latest = await api.getWorkspace(operation.dir);
      if (!operation.isCurrent()) return;
      const linkedId = latest.project?.problemId ?? project.problemId;
      const next = linkedId ? { ...project, problemId: linkedId } : project;
      await api.saveWorkspace({ dir: operation.dir, project: next });
      if (!operation.isCurrent()) return;
      savedRevisionRef.current = revision;
      if (!linkedId) setPublishUncertainDir(dirInputRef.current.trim());
      attempted = true;
      const res = await api.publishWorkspace({
        dir: operation.dir,
        profile: activeProfile,
        problemId: linkedId,
        create: !linkedId,
        sections: selectedSections,
        languages: selectedLangs.length > 0 ? selectedLangs : undefined,
        commit: commitAfterPush,
        commitMessage: commitMessage.trim() || undefined,
        minorChanges,
      });
      if (!operation.isCurrent()) return;
      publishedId = res.problemId ?? linkedId;
      const steps = Array.isArray(res.steps) ? res.steps : [];
      setPushSteps(steps);
      if (res.canceled) {
        setPublishUncertainDir(null);
        return;
      }
      if (res.ok) {
        toast.success(t.raw('workspace.publishSuccess', { problemId: publishedId ?? '' }));
      } else {
        const succeeded = steps.filter((step) => step.ok || step.status === 'ok' || step.status === 'skipped').length;
        toast.warning(t('workspace.pushComplete', { succeeded, total: steps.length }));
      }
    } catch (error) {
      if (operation.isCurrent()) {
        const message = error instanceof Error ? error.message : String(error);
        setPushSteps((steps) => [...steps, { section: 'publish', ok: false, error: message }]);
        toast.error(message);
      }
    } finally {
      if (attempted) {
        try {
          const latest = await api.getWorkspace(operation.dir);
          publishedId = publishedId ?? latest.project?.problemId;
        } catch {}
      }
      if (operation.isCurrent() && publishedId) {
        const problemId = publishedId;
        setProject((current) => current ? { ...current, problemId } : current);
        targetEditedRef.current = false;
        setTargetProblemId(String(problemId));
        setPublishUncertainDir(null);
        selectProblem(problemId);
      }
      operationRef.current = false;
      if (mountedRef.current) setPushing(false);
    }
  };

  const handleUploadLocalResource = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!workspaceReady || publishUncertain) return;
    const input = e.target;
    const operation = beginOperation();
    if (!operation) return;
    setUploadingRes(true);
    try {
      if (project && projectRevisionRef.current !== savedRevisionRef.current) {
        await api.saveWorkspace({ dir: operation.dir, project });
        if (!operation.isCurrent()) return;
        savedRevisionRef.current = projectRevisionRef.current;
      }
      const res = await api.uploadWorkspaceResource({
        file,
        dir: operation.dir,
      });
      if (!operation.isCurrent()) return;
      toast.success(`${res.name} uploaded to workspace resources`);
      operationRef.current = false;
      await loadWorkspace();
    } catch (err) {
      if (operation.isCurrent()) toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      operationRef.current = false;
      if (mountedRef.current) setUploadingRes(false);
      input.value = '';
    }
  };

  const toggleInitLang = (lang: string) => {
    setInitLangs((prev) =>
      prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang]
    );
  };

  const toggleSection = (sec: string) => {
    setSelectedSections((prev) =>
      prev.includes(sec) ? prev.filter((s) => s !== sec) : [...prev, sec]
    );
  };

  const togglePushLang = (lang: string) => {
    setSelectedLangs((prev) =>
      prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang]
    );
  };

  const workspaceLangs = Object.keys(project?.statements ?? {});
  const localTags = project?.meta?.tags ?? project?.tags ?? [];

  return (
    <fieldset disabled={busy} className="page-shell">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title flex items-center gap-2">
            <FolderGit2 className="w-6 h-6 text-indigo-500" />
            {t('workspace.title')}
          </h1>
          <p className="page-subtitle">
            {t('statements.utf8Notice')}
          </p>
        </div>

        <div className="toolbar">
          {project && <>
            <button
              type="button"
              onClick={() => setActiveTab('statements')}
              className="btn btn-secondary"
            >
              <Globe className="w-4 h-4" />
              <span>{t('nav.statements')}</span>
            </button>
            <button
              type="button"
              disabled={saving || loading || !workspaceReady || publishUncertain}
              onClick={() => void handleSaveLocal()}
              className="btn btn-secondary"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? t('common.saving') : t('workspace.saveLocal')}</span>
            </button>
          </>}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!project && !loading) initNameRef.current?.focus();
              else requestNewProblem();
            }}
            className="btn btn-primary"
          >
            <FilePlus2 className="w-4 h-4" aria-hidden="true" />
            <span>{t('desktop.newLocalProblem')}</span>
          </button>
        </div>
      </div>

      {/* Workspace Directory Bar */}
      <div className="panel p-4 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
            {t('workspace.directory')}
          </label>
          <input
            type="text"
            value={dirInput}
            onChange={(e) => editDirectory(e.target.value)}
            placeholder={t('workspace.directoryPlaceholder')}
            className="input font-mono"
          />
        </div>
        {isDesktop && (
          <>
            <button
              type="button"
              onClick={() => void handleBrowseFolder()}
              className="btn btn-secondary"
            >
              <FolderSearch className="w-4 h-4 text-indigo-500" />
              <span>{t('desktop.browseFolder')}</span>
            </button>
            {dirInput && (
              <button
                type="button"
                onClick={() => void api.openPath(dirInput)}
                className="btn btn-secondary"
                title={t('desktop.openInExplorer')}
              >
                <ExternalLink className="w-4 h-4" />
                <span className="hidden sm:inline">{t('desktop.openInExplorer')}</span>
              </button>
            )}
          </>
        )}
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadWorkspace()}
          className="btn btn-primary"
        >
          <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
          <span>{t('workspace.loadWorkspace')}</span>
        </button>
      </div>

      {workspaceReady && <McpHistoryPanel workspaceDir={dirInput} />}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Init / Project Editor + Pull Card */}
        <div className="xl:col-span-7 space-y-6">
          {!exists || !project ? (
            <form
              onSubmit={handleInitWorkspace}
              className="panel p-4 space-y-5"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <FilePlus2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {t('workspace.initWorkspace')}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {t('workspace.notInitialized')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="workspace-init-name" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                    {t('problems.name')}
                  </label>
                  <input
                    id="workspace-init-name"
                    ref={initNameRef}
                    type="text"
                    value={initName}
                    onChange={(e) => setInitName(e.target.value)}
                    className="input"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                    {t('info.timeLimit')}
                  </label>
                  <input
                    type="number"
                    min={100}
                    step={100}
                    value={initTimeLimit}
                    onChange={(e) => setInitTimeLimit(Number(e.target.value))}
                    className="input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                    {t('info.memoryLimit')}
                  </label>
                  <input
                    type="number"
                    min={4}
                    step={1}
                    value={initMemoryLimit}
                    onChange={(e) => setInitMemoryLimit(Number(e.target.value))}
                    className="input font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-2">
                  {t('statements.title')} (UTF-8)
                </label>
                <div className="flex flex-wrap gap-2">
                  {QUICK_STATEMENT_LANGUAGES.map((lang) => {
                    const info = polygonLanguages.find((l) => l.polygonLang === lang);
                    const checked = initLangs.includes(lang);
                    return (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => toggleInitLang(lang)}
                        className={cn(
                          'px-3.5 py-2 text-sm rounded-xl border font-medium transition-colors',
                          checked
                            ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 font-semibold'
                            : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        )}
                      >
                        {info ? `${info.nativeName} (${lang})` : lang}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="workspace-checker" className="block text-sm font-medium">
                  {t.raw('workspace.checkerPreset')}
                </label>
                <select id="workspace-checker" className="select" value={initChecker}
                  aria-describedby="workspace-checker-hint" onChange={(event) => setInitChecker(event.target.value)}>
                  {CHECKER_PRESETS.map(([id, checker, description], index) => (
                    <option key={id} value={id}>{id} - {CHECKER_DESCRIPTIONS[locale]?.[index] ?? description} ({checker})</option>
                  ))}
                </select>
                <p id="workspace-checker-hint" className="text-xs text-muted">
                  {CHECKER_PRESETS.find(([id]) => id === initChecker)?.[1]}
                </p>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={initLibraries} aria-describedby="workspace-libraries-hint"
                    onChange={(event) => setInitLibraries(event.target.checked)} />
                  {t.raw('workspace.includeLibraries')}
                </label>
                <p id="workspace-libraries-hint" className="text-xs text-muted">
                  {t.raw('workspace.librariesHint')} <span className="font-mono">testlib.h + validator.cpp / gen.cpp / main.cpp (offline)</span>
                </p>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={initInteractive}
                  onChange={(e) => setInitInteractive(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-indigo-600"
                />
                <span>{t('info.interactive')}</span>
              </label>

              <button
                type="submit"
                disabled={initializing}
                className="btn btn-primary"
              >
                {initializing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{t('workspace.initWorkspace')}</span>
              </button>
            </form>
          ) : (
            /* Loaded Project Overview Card */
            <div className="panel p-4 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold flex items-center gap-2.5 text-slate-900 dark:text-white">
                    <span>{project.name || 'Local Problem'}</span>
                    <Badge tone="emerald">Loaded</Badge>
                    {project.problemId && <Badge tone="indigo">#{project.problemId}</Badge>}
                  </h2>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1 truncate">
                    {dirInput}
                  </p>
                </div>
                <label className="btn btn-secondary cursor-pointer">
                  <Upload className="w-4 h-4 text-indigo-500" />
                  <span>{uploadingRes ? t('common.loading') : t('statements.uploadResource')}</span>
                  <input type="file" className="hidden" disabled={!workspaceReady || publishUncertain} onChange={handleUploadLocalResource} />
                </label>
              </div>

              {/* Project Metric Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="panel p-3">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('nav.statements')}
                  </div>
                  <div className="text-2xl font-bold font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
                    {workspaceLangs.length}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {workspaceLangs.join(', ') || '—'}
                  </div>
                </div>
                <div className="panel p-3">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('nav.solutions')}
                  </div>
                  <div className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {project.solutions?.length ?? 0}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {project.solutions?.map((s) => s.name).join(', ') || '—'}
                  </div>
                </div>
                <div className="panel p-3">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('nav.tests')}
                  </div>
                  <div className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                    {project.tests?.length ?? 0}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {project.testGroups?.length ? `${project.testGroups.length} groups` : 'tests'}
                  </div>
                </div>
                <div className="panel p-3">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('files.checker')}
                  </div>
                  <div className="text-sm font-bold font-mono text-sky-600 dark:text-sky-400 mt-2 truncate">
                    {project.checker || '—'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-1">
                    val: {project.validator || '—'}
                  </div>
                </div>
              </div>

              {/* Limits Quick Edit */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    {t('info.inputFile')}
                  </label>
                  <input
                    type="text"
                    value={project.info?.inputFile ?? 'stdin'}
                    onChange={(e) =>
                      editProject({
                        ...project,
                        info: { ...project.info, inputFile: e.target.value },
                      })
                    }
                    className="input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    {t('info.outputFile')}
                  </label>
                  <input
                    type="text"
                    value={project.info?.outputFile ?? 'stdout'}
                    onChange={(e) =>
                      editProject({
                        ...project,
                        info: { ...project.info, outputFile: e.target.value },
                      })
                    }
                    className="input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    {t('info.timeLimit')}
                  </label>
                  <input
                    type="number"
                    value={project.info?.timeLimit ?? 1000}
                    onChange={(e) =>
                      editProject({
                        ...project,
                        info: { ...project.info, timeLimit: Number(e.target.value) },
                      })
                    }
                    className="input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    {t('info.memoryLimit')}
                  </label>
                  <input
                    type="number"
                    value={project.info?.memoryLimit ?? 256}
                    onChange={(e) =>
                      editProject({
                        ...project,
                        info: { ...project.info, memoryLimit: Number(e.target.value) },
                      })
                    }
                    className="input font-mono"
                  />
                </div>
              </div>

              {localTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-slate-600 dark:text-slate-300 mr-1">
                    {t('info.tags')}:
                  </span>
                  {localTags.map((tag) => (
                    <Badge key={tag} tone="indigo">
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  {t('tests.script')}
                </label>
                <textarea
                  rows={4}
                  value={project.script ?? ''}
                  onChange={(e) => editProject({ ...project, script: e.target.value })}
                  placeholder={t('tests.scriptPlaceholder')}
                  className="textarea p-3 font-mono leading-relaxed"
                />
              </div>
            </div>
          )}

          {/* Pull from Polygon Card */}
          <form
            ref={pullPanelRef}
            onSubmit={handlePull}
            className="panel p-4 space-y-4"
          >
            <h2 className="text-base font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
              <Download className="w-5 h-5 text-sky-500" />
              {t('workspace.pullFromPolygon')}
            </h2>

            <div className="flex flex-wrap items-end gap-4">
              <div className="w-48">
                <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                  {t('problems.problemId')}
                </label>
                <input
                  type="number"
                  min={1}
                  value={targetProblemId}
                  onChange={(e) => { targetEditedRef.current = true; setTargetProblemId(e.target.value); }}
                  placeholder="123456"
                  className="input font-mono"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeTests}
                  onChange={(e) => setIncludeTests(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600"
                />
                <span>{t('workspace.includeTests')}</span>
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeResources}
                  onChange={(e) => setIncludeResources(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600"
                />
                <span>{t('workspace.includeResources')}</span>
              </label>
              <button
                type="submit"
                disabled={pulling || loading || !activeProfile}
                className="btn btn-primary"
              >
                {pulling ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>{t('workspace.pullFromPolygon')}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Push to Polygon + Step-by-step Log */}
        <div ref={pushPanelRef} className="xl:col-span-5 space-y-5">
          <form
            onSubmit={handlePush}
            className="panel p-4 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold flex items-center gap-2 text-indigo-700 dark:text-indigo-300">
                <Rocket className="w-5 h-5" />
                {t('workspace.pushToPolygon')}
              </h2>
              {exists && <Badge tone="indigo">{selectedSections.length} sections</Badge>}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                {t('problems.problemId')}
              </label>
              <input
                type="number"
                min={1}
                value={targetProblemId}
                onChange={(e) => { targetEditedRef.current = true; setTargetProblemId(e.target.value); }}
                placeholder={t('problems.openByIdPlaceholder')}
                className="input font-mono"
              />
            </div>

            {/* Granular Section Checkboxes */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {t('workspace.selectSections')}
                </span>
                <div className="flex gap-3 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setSelectedSections(PUSH_SECTIONS.map((s) => s.id))}
                    className="text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    {t('common.all')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSections([])}
                    className="text-slate-500 dark:text-slate-400 hover:underline"
                  >
                    {t('common.none')}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PUSH_SECTIONS.map((sec) => {
                  const checked = selectedSections.includes(sec.id);
                  return (
                    <label
                      key={sec.id}
                      className={cn(
                        'flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-sm cursor-pointer transition-colors',
                        checked
                          ? 'border-indigo-400 dark:border-indigo-500/50 bg-indigo-50 dark:bg-indigo-500/15 text-slate-900 dark:text-white font-medium'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSection(sec.id)}
                        className="w-4 h-4 rounded text-indigo-600 shrink-0"
                      />
                      <span className="truncate">{t(sec.labelKey)}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Statement Languages Selection */}
            {workspaceLangs.length > 0 && selectedSections.includes('statements') && (
              <div>
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-200 mb-2">
                  {t('workspace.selectLanguages')}
                </div>
                <div className="flex flex-wrap gap-2">
                  {workspaceLangs.map((lang) => {
                    const checked = selectedLangs.includes(lang);
                    return (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => togglePushLang(lang)}
                        className={cn(
                          'px-3 py-1.5 text-sm rounded-xl border font-medium transition-colors',
                          checked
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-200'
                            : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                        )}
                      >
                        {lang}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Optional Commit */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={commitAfterPush}
                  onChange={(e) => setCommitAfterPush(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600"
                />
                <span>{t('workspace.commitAfterPush')}</span>
              </label>

              {commitAfterPush && (
                <div className="pl-6 space-y-2.5">
                  <input
                    type="text"
                    value={commitMessage}
                    onChange={(e) => setCommitMessage(e.target.value)}
                    placeholder={t('vcs.commitMessagePlaceholder')}
                    className="input"
                  />
                  <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={minorChanges}
                      onChange={(e) => setMinorChanges(e.target.checked)}
                      className="w-4 h-4 rounded text-indigo-600"
                    />
                    <span>{t('vcs.minorChanges')}</span>
                  </label>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={pushing || loading || !workspaceReady || !activeProfile || selectedSections.length === 0}
              className="btn btn-primary w-full"
            >
              {pushing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Rocket className="w-5 h-5" />
              )}
              <span>{pushing ? t('workspace.pushProgress') : t('workspace.pushToPolygon')}</span>
            </button>
          </form>

          {project && (
            <section className="panel" aria-labelledby="workspace-publish-title">
              <div className="panel-body space-y-3">
                <h2 id="workspace-publish-title" className="panel-title">
                  {t.raw(project.problemId ? 'workspace.publish' : 'workspace.createRemote')}
                </h2>
                {!project.problemId && <p className="text-sm text-muted">{t.raw('workspace.createRemoteHint')}</p>}
                <button type="button" className="btn btn-primary" onClick={() => void handlePublish()}
                  disabled={loading || !workspaceReady || !activeProfile || publishUncertain || selectedSections.length === 0}>
                  <Upload className="h-4 w-4" />
                  {t.raw(project.problemId ? 'workspace.publish' : 'workspace.createRemote')}
                </button>
              </div>
            </section>
          )}

          {/* Step-by-step Push Results */}
          {pushSteps.length > 0 && (
            <div className="panel overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold flex items-center justify-between">
                <span>Push Results</span>
                <Badge tone="neutral">{pushSteps.length}</Badge>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                {pushSteps.map((step, idx) => {
                  const isOk = step.ok === true || step.status === 'ok';
                  const isSkipped = step.status === 'skipped';
                  const title =
                    step.action && step.target
                      ? `${step.action} (${step.target})`
                      : step.action ||
                        step.step ||
                        step.name ||
                        step.section ||
                        step.method ||
                        `Step ${idx + 1}`;
                  const desc = step.error || step.message || step.detail;
                  return (
                    <div key={idx} className="px-4 py-3 flex items-start gap-3 text-sm">
                      {isOk ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      ) : isSkipped ? (
                        <Badge tone="neutral">SKIP</Badge>
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {title}
                        </div>
                        {desc && (
                          <div
                            className={cn(
                              'text-xs break-words mt-0.5 leading-relaxed',
                              !isOk && !isSkipped
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-600 dark:text-slate-300'
                            )}
                          >
                            {desc}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
      <Modal open={confirmation !== null} onClose={() => setConfirmation(null)}
        title={confirmation?.title ?? t('common.confirm')} size="sm"
        footer={<>
          <button type="button" className="btn btn-secondary" onClick={() => setConfirmation(null)}>{t('common.cancel')}</button>
          <button type="button" className="btn btn-primary" onClick={() => {
            const action = confirmation?.action;
            setConfirmation(null);
            action?.();
          }}>{t('common.confirm')}</button>
        </>}>
        <p>{confirmation?.message}</p>
        {confirmation?.title && <p className="mt-3 break-words font-mono text-xs">{project?.name} / {activeProfile}</p>}
      </Modal>
    </fieldset>
  );
}
