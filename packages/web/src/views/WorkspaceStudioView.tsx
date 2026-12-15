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

export function WorkspaceStudioView() {
  const {
    isDesktop,
    workspaceDir,
    setWorkspaceDir,
    activeProblemId,
    selectProblem,
    setActiveTab,
    menuSignal,
    toast,
  } = useApp();
  const { t, polygonLanguages } = useI18n();

  const [dirInput, setDirInput] = useState(workspaceDir);
  const [exists, setExists] = useState(false);
  const [project, setProject] = useState<ProblemWorkspace | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Init form state
  const [initName, setInitName] = useState('my-problem');
  const [initLangs, setInitLangs] = useState<string[]>(['vietnamese', 'english']);
  const [initTimeLimit, setInitTimeLimit] = useState(1000);
  const [initMemoryLimit, setInitMemoryLimit] = useState(256);
  const [initInteractive, setInitInteractive] = useState(false);
  const [initializing, setInitializing] = useState(false);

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

  // Local resource upload
  const [uploadingRes, setUploadingRes] = useState(false);

  const pushPanelRef = useRef<HTMLDivElement>(null);
  const pullPanelRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (workspaceDir && !dirInput) {
      setDirInput(workspaceDir);
    }
  }, [workspaceDir, dirInput]);

  useEffect(() => {
    if (activeProblemId && !targetProblemId) {
      setTargetProblemId(String(activeProblemId));
    }
  }, [activeProblemId, targetProblemId]);

  const loadWorkspace = useCallback(
    async (customDir?: string) => {
      const target = (customDir ?? dirInput).trim();
      setLoading(true);
      try {
        const res = await api.getWorkspace(target || undefined);
        setDirInput(res.dir);
        setWorkspaceDir(res.dir);
        setExists(res.exists);
        setProject(res.project ?? null);
        if (res.project?.statements) {
          setSelectedLangs(Object.keys(res.project.statements));
        }
        if (res.project?.problemId) {
          setTargetProblemId(String(res.project.problemId));
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [dirInput, setWorkspaceDir, toast]
  );

  useEffect(() => {
    void loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveLocal = useCallback(async () => {
    if (!project) return;
    setSaving(true);
    try {
      const res = await api.saveWorkspace({
        dir: dirInput.trim() || undefined,
        project,
      });
      setProject(res.project);
      toast.success(t('workspace.savedLocal'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }, [dirInput, project, t, toast]);

  useEffect(() => {
    if (!menuSignal) return;
    if (menuSignal.action === 'open-workspace' && typeof menuSignal.payload === 'string') {
      setDirInput(menuSignal.payload);
      void loadWorkspace(menuSignal.payload);
    } else if (menuSignal.action === 'save-workspace') {
      void handleSaveLocal();
    } else if (menuSignal.action === 'push-polygon') {
      pushPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (menuSignal.action === 'pull-polygon') {
      pullPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (menuSignal.action === 'new-problem') {
      setExists(false);
    }
  }, [menuSignal, handleSaveLocal, loadWorkspace]);

  const handleBrowseFolder = async () => {
    const picked = await api.pickFolder(dirInput || undefined);
    if (picked) {
      setDirInput(picked);
      setWorkspaceDir(picked);
      void loadWorkspace(picked);
    }
  };

  const handleInitWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setInitializing(true);
    try {
      const res = await api.initWorkspace({
        dir: dirInput.trim() || undefined,
        name: initName.trim() || 'my-problem',
        languages: initLangs.length > 0 ? initLangs : ['english'],
        timeLimit: initTimeLimit,
        memoryLimit: initMemoryLimit,
        interactive: initInteractive,
      });
      setDirInput(res.dir);
      setWorkspaceDir(res.dir);
      setExists(true);
      setProject(res.project);
      setSelectedLangs(Object.keys(res.project?.statements ?? {}));
      toast.success(t('workspace.initSuccess', { dir: res.dir }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setInitializing(false);
    }
  };

  const handlePull = async (e: React.FormEvent) => {
    e.preventDefault();
    const pid = Number(targetProblemId.trim());
    if (!Number.isInteger(pid) || pid <= 0) {
      toast.warning(t('problems.openByIdPlaceholder'));
      return;
    }
    setPulling(true);
    try {
      const res = await api.pullWorkspace({
        problemId: pid,
        dir: dirInput.trim() || undefined,
        includeTests,
        includeResources,
      });
      setDirInput(res.dir);
      setWorkspaceDir(res.dir);
      setExists(true);
      setProject(res.project);
      setSelectedLangs(Object.keys(res.project?.statements ?? {}));
      selectProblem(pid);
      toast.success(t('workspace.pullComplete', { problemId: pid, dir: res.dir }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setPulling(false);
    }
  };

  const handlePush = async (e: React.FormEvent) => {
    e.preventDefault();
    const pid = Number(targetProblemId.trim());
    if (!Number.isInteger(pid) || pid <= 0) {
      toast.warning(t('problems.openByIdPlaceholder'));
      return;
    }
    setPushing(true);
    setPushSteps([]);
    try {
      if (project) {
        await api.saveWorkspace({ dir: dirInput.trim() || undefined, project });
      }
      const res = await api.pushWorkspace({
        problemId: pid,
        dir: dirInput.trim() || undefined,
        sections: selectedSections,
        languages: selectedLangs.length > 0 ? selectedLangs : undefined,
        commit: commitAfterPush,
        commitMessage: commitMessage.trim() || undefined,
        minorChanges,
      });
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
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setPushing(false);
    }
  };

  const handleUploadLocalResource = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingRes(true);
    try {
      const res = await api.uploadWorkspaceResource({
        file,
        dir: dirInput.trim() || undefined,
      });
      toast.success(`${res.name} uploaded to workspace resources`);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setUploadingRes(false);
      e.target.value = '';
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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5 text-slate-900 dark:text-white">
            <FolderGit2 className="w-6 h-6 text-indigo-500" />
            {t('workspace.title')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            {t('statements.utf8Notice')}
          </p>
        </div>

        {project && (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('statements')}
              className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl border border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-500/25"
            >
              <Globe className="w-4 h-4" />
              <span>{t('nav.statements')}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveLocal()}
              className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 shadow-sm"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? t('common.saving') : t('workspace.saveLocal')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Visual Workflow Stepper */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/35 bg-white dark:bg-slate-900 px-4 py-3 flex items-center gap-3">
          <span className="w-7 h-7 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
            1
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {t('workspace.directory')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono">
              {dirInput || 'Select local folder'}
            </div>
          </div>
        </div>
        <div
          className={cn(
            'rounded-xl border px-4 py-3 flex items-center gap-3 bg-white dark:bg-slate-900',
            exists
              ? 'border-emerald-300 dark:border-emerald-500/40'
              : 'border-slate-200 dark:border-slate-700/80'
          )}
        >
          <span
            className={cn(
              'w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center shrink-0',
              exists
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            )}
          >
            2
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {exists ? project?.name || 'Project Loaded' : t('workspace.initWorkspace')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {exists ? `${workspaceLangs.length} lang(s) ready` : t('workspace.notInitialized')}
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 px-4 py-3 flex items-center gap-3">
          <span className="w-7 h-7 rounded-full bg-sky-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
            3
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {t('workspace.pullFromPolygon')} / {t('workspace.pushToPolygon')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {targetProblemId ? `Target: #${targetProblemId}` : 'Polygon Sync'}
            </div>
          </div>
        </div>
      </div>

      {/* Workspace Directory Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-5 shadow-sm dark:shadow-none flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[260px]">
          <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
            {t('workspace.directory')}
          </label>
          <input
            type="text"
            value={dirInput}
            onChange={(e) => setDirInput(e.target.value)}
            placeholder={t('workspace.directoryPlaceholder')}
            className="w-full h-10 px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
        </div>
        {isDesktop && (
          <>
            <button
              type="button"
              onClick={() => void handleBrowseFolder()}
              className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <FolderSearch className="w-4 h-4 text-indigo-500" />
              <span>{t('desktop.browseFolder')}</span>
            </button>
            {dirInput && (
              <button
                type="button"
                onClick={() => void api.openPath(dirInput)}
                className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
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
          className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 shadow-sm"
        >
          <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
          <span>{t('workspace.loadWorkspace')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Init / Project Editor + Pull Card */}
        <div className="xl:col-span-7 space-y-6">
          {!exists || !project ? (
            <form
              onSubmit={handleInitWorkspace}
              className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-6 shadow-sm dark:shadow-none space-y-5"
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
                  <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                    {t('problems.name')}
                  </label>
                  <input
                    type="text"
                    value={initName}
                    onChange={(e) => setInitName(e.target.value)}
                    className="w-full h-10 px-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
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
                    className="w-full h-10 px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                    {t('info.memoryLimit')}
                  </label>
                  <input
                    type="number"
                    min={4}
                    step={64}
                    value={initMemoryLimit}
                    onChange={(e) => setInitMemoryLimit(Number(e.target.value))}
                    className="w-full h-10 px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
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
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 shadow-sm"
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
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-6 shadow-sm dark:shadow-none space-y-5">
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
                <label className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                  <Upload className="w-4 h-4 text-indigo-500" />
                  <span>{uploadingRes ? t('common.loading') : t('statements.uploadResource')}</span>
                  <input type="file" className="hidden" onChange={handleUploadLocalResource} />
                </label>
              </div>

              {/* Project Metric Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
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
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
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
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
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
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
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
                      setProject({
                        ...project,
                        info: { ...project.info, inputFile: e.target.value },
                      })
                    }
                    className="w-full h-10 px-3 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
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
                      setProject({
                        ...project,
                        info: { ...project.info, outputFile: e.target.value },
                      })
                    }
                    className="w-full h-10 px-3 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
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
                      setProject({
                        ...project,
                        info: { ...project.info, timeLimit: Number(e.target.value) },
                      })
                    }
                    className="w-full h-10 px-3 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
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
                      setProject({
                        ...project,
                        info: { ...project.info, memoryLimit: Number(e.target.value) },
                      })
                    }
                    className="w-full h-10 px-3 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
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
                  onChange={(e) => setProject({ ...project, script: e.target.value })}
                  placeholder={t('tests.scriptPlaceholder')}
                  className="w-full p-3.5 text-sm font-mono leading-relaxed rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
              </div>
            </div>
          )}

          {/* Pull from Polygon Card */}
          <form
            ref={pullPanelRef}
            onSubmit={handlePull}
            className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-6 shadow-sm dark:shadow-none space-y-4"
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
                  onChange={(e) => setTargetProblemId(e.target.value)}
                  placeholder="123456"
                  className="w-full h-10 px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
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
                disabled={pulling}
                className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50 shadow-sm"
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
            className="rounded-2xl border border-indigo-300 dark:border-indigo-500/40 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-sm dark:shadow-none"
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
                onChange={(e) => setTargetProblemId(e.target.value)}
                placeholder={t('problems.openByIdPlaceholder')}
                className="w-full h-10 px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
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
                    className="w-full h-10 px-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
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
              disabled={pushing || !exists || selectedSections.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 h-11 px-5 text-sm font-bold rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 hover:from-indigo-500 hover:to-emerald-500 text-white shadow-sm disabled:opacity-50 transition-all"
            >
              {pushing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Rocket className="w-5 h-5" />
              )}
              <span>{pushing ? t('workspace.pushProgress') : t('workspace.pushToPolygon')}</span>
            </button>
          </form>

          {/* Step-by-step Push Results */}
          {pushSteps.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-sm dark:shadow-none overflow-hidden">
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
    </div>
  );
}
