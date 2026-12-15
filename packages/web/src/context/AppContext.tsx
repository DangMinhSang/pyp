import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api, getDesktopBridge } from '../lib/api';
import { useI18n, type UiLocale } from '../lib/i18n';
import type {
  ActiveTab,
  AppUpdateState,
  PolygonFile,
  PolygonFilesResponse,
  PolygonPackage,
  PolygonProblem,
  PolygonSolution,
  PolygonStatement,
  PolygonTest,
  PolygonTestGroup,
  PolygonValidatorTest,
  ProblemInfo,
  ProfileSummary,
} from '../types/polygon';

export type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  title?: string;
  message: string;
}

export interface MenuSignal {
  action: 'new-problem' | 'save-workspace' | 'push-polygon' | 'pull-polygon' | 'open-workspace';
  nonce: number;
  payload?: unknown;
}

export interface SampleTestEntry {
  index: number;
  input: string;
  output: string;
}

export interface ProblemBundle {
  problemId: number;
  loadedAt: number;
  info?: ProblemInfo;
  statements?: Record<string, PolygonStatement>;
  statementResources?: PolygonFile[];
  generalDescription?: string;
  generalTutorial?: string;
  tags?: string[];
  files?: PolygonFilesResponse;
  checker?: string;
  validator?: string;
  validatorTests?: PolygonValidatorTest[];
  interactor?: string;
  solutions?: PolygonSolution[];
  script?: string;
  tests?: PolygonTest[];
  sampleTests?: SampleTestEntry[];
  testGroups?: PolygonTestGroup[];
  packages?: PolygonPackage[];
}

export interface ProblemPrefetchState {
  problemId: number;
  loading: boolean;
  loadedCount: number;
  totalCount: number;
}

export interface PrefetchAllState {
  running: boolean;
  done: number;
  total: number;
  currentProblemId?: number;
}

interface AppContextValue {
  isDesktop: boolean;
  appVersion: string;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  profiles: ProfileSummary[];
  activeProfile: string | null;
  workspaceDir: string;
  setWorkspaceDir: (dir: string) => void;
  refreshProfiles: () => Promise<void>;
  activeProblem: PolygonProblem | null;
  activeProblemId: number | null;
  selectProblem: (problem: PolygonProblem | number | null) => void;
  // Global Problems & Prefetch Cache Layer
  problemsList: PolygonProblem[];
  problemsLoading: boolean;
  problemsError: string | null;
  showDeletedProblems: boolean;
  setShowDeletedProblems: (v: boolean) => void;
  refreshProblems: (showDeleted?: boolean) => Promise<void>;
  problemCache: Record<number, ProblemBundle>;
  activeProblemBundle: ProblemBundle | null;
  problemPrefetchState: ProblemPrefetchState | null;
  prefetchProblem: (
    problemId: number,
    options?: { force?: boolean; silent?: boolean }
  ) => Promise<ProblemBundle | null>;
  updateProblemCache: (problemId: number, patch: Partial<ProblemBundle>) => void;
  prefetchAllState: PrefetchAllState;
  prefetchAllProblems: (problems?: PolygonProblem[]) => Promise<void>;
  cancelPrefetchAll: () => void;
  isFetchingAny: boolean;
  // In-App Auto-Updater
  updateState: AppUpdateState;
  updateModalOpen: boolean;
  setUpdateModalOpen: (open: boolean) => void;
  checkForUpdates: () => Promise<AppUpdateState>;
  downloadUpdate: () => Promise<AppUpdateState>;
  installUpdate: () => Promise<void>;
  // Toasts & Native Menu / VCS
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
  toast: {
    success: (message: string, title?: string) => void;
    error: (message: string, title?: string) => void;
    info: (message: string, title?: string) => void;
    warning: (message: string, title?: string) => void;
  };
  menuSignal: MenuSignal | null;
  vcsCommitOpen: boolean;
  setVcsCommitOpen: (open: boolean) => void;
  vcsDiscardOpen: boolean;
  setVcsDiscardOpen: (open: boolean) => void;
  quickUpdateWorkingCopy: () => Promise<void>;
  vcsBusy: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

const THEME_KEY = 'pyp.ui.theme';
const PROBLEM_ID_KEY = 'pyp.ui.problemId';
const PREFETCH_BASE_ENDPOINTS = 16;
const PREFETCH_CONCURRENCY = 8;
const PREFETCH_ALL_CONCURRENCY = 3;
const PROGRESS_THROTTLE_MS = 120;

function getInitialTheme(): 'dark' | 'light' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

function getInitialProblemId(): number | null {
  try {
    const raw = localStorage.getItem(PROBLEM_ID_KEY);
    if (raw) {
      const n = Number(raw);
      if (Number.isInteger(n) && n > 0) return n;
    }
  } catch {
    // ignore
  }
  return null;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { setLocale, t } = useI18n();
  const isDesktop = api.isDesktop();

  const [appVersion, setAppVersion] = useState('1.1.0');
  const [theme, setTheme] = useState<'dark' | 'light'>(getInitialTheme);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [profiles, setProfiles] = useState<ProfileSummary[]>([]);
  const [activeProfile, setActiveProfile] = useState<string | null>(null);
  const [workspaceDir, setWorkspaceDirState] = useState<string>('');
  const [activeProblemState, setActiveProblemState] = useState<PolygonProblem | null>(null);
  const [activeProblemId, setActiveProblemId] = useState<number | null>(getInitialProblemId);

  // Global problems list & prefetch cache state
  const [problemsList, setProblemsList] = useState<PolygonProblem[]>([]);
  const [problemsLoading, setProblemsLoading] = useState(false);
  const [problemsError, setProblemsError] = useState<string | null>(null);
  const [showDeletedProblems, setShowDeletedProblems] = useState(false);
  const [problemCache, setProblemCache] = useState<Record<number, ProblemBundle>>({});
  const [problemPrefetchState, setProblemPrefetchState] =
    useState<ProblemPrefetchState | null>(null);
  const [prefetchAllState, setPrefetchAllState] = useState<PrefetchAllState>({
    running: false,
    done: 0,
    total: 0,
  });

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [menuSignal, setMenuSignal] = useState<MenuSignal | null>(null);
  const [vcsCommitOpen, setVcsCommitOpen] = useState(false);
  const [vcsDiscardOpen, setVcsDiscardOpen] = useState(false);
  const [vcsBusy, setVcsBusy] = useState(false);
  const [updateState, setUpdateState] = useState<AppUpdateState>({
    status: 'idle',
    currentVersion: '1.1.0',
  });
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

  const toastSeq = useRef(0);
  const problemCacheRef = useRef<Record<number, ProblemBundle>>({});
  const inFlightPrefetchRef = useRef<Map<number, Promise<ProblemBundle | null>>>(new Map());
  const prefetchAllCancelRef = useRef(false);
  const prevProfileRef = useRef<string | null>(null);
  const activeProfileRef = useRef<string | null>(null);

  useEffect(() => {
    problemCacheRef.current = problemCache;
  }, [problemCache]);

  useEffect(() => {
    activeProfileRef.current = activeProfile;
  }, [activeProfile]);

  // Sync Tailwind dark mode class on <html> and Electron nativeTheme
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
    api.setNativeTheme(theme).catch(() => {
      // ignore if older bridge or web mode
    });
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (variant: ToastVariant, message: string, title?: string) => {
      const id = `toast-${++toastSeq.current}`;
      setToasts((prev) => [...prev.slice(-4), { id, variant, title, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, variant === 'error' ? 6000 : 3800);
    },
    []
  );

  const toast = useMemo(
    () => ({
      success: (message: string, title?: string) => pushToast('success', message, title),
      error: (message: string, title?: string) => pushToast('error', message, title),
      info: (message: string, title?: string) => pushToast('info', message, title),
      warning: (message: string, title?: string) => pushToast('warning', message, title),
    }),
    [pushToast]
  );

  const setWorkspaceDir = useCallback((dir: string) => {
    setWorkspaceDirState(dir);
  }, []);

  const refreshProfiles = useCallback(async () => {
    try {
      const [health, prof] = await Promise.all([
        api.getHealth().catch(() => null),
        api.getProfiles(),
      ]);
      if (health?.version) {
        setAppVersion(health.version);
      }
      setProfiles(prof.profiles ?? []);
      setActiveProfile(prof.active ?? null);
      if (prof.workspaceDir) {
        setWorkspaceDirState((prev) => prev || prof.workspaceDir);
      } else if (health?.workspaceDir) {
        setWorkspaceDirState((prev) => prev || health.workspaceDir);
      }
    } catch {
      // Backend may be starting up
    }
  }, []);

  useEffect(() => {
    void refreshProfiles();
  }, [refreshProfiles]);

  // Global problems.list fetcher
  const refreshProblems = useCallback(
    async (showDeletedOverride?: boolean) => {
      if (!activeProfileRef.current) return;
      const includeDeleted =
        showDeletedOverride !== undefined ? showDeletedOverride : showDeletedProblems;
      setProblemsLoading(true);
      setProblemsError(null);
      try {
        const res = await api.callPolygon<PolygonProblem[]>('problems.list', {
          showDeleted: includeDeleted,
        });
        setProblemsList(Array.isArray(res) ? res : []);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setProblemsError(msg);
        toast.error(msg);
      } finally {
        setProblemsLoading(false);
      }
    },
    [showDeletedProblems, toast]
  );

  // Auto-fetch problems.list whenever activeProfile connects/switches or showDeleted changes
  useEffect(() => {
    if (prevProfileRef.current !== activeProfile) {
      prevProfileRef.current = activeProfile;
      // Clear cached bundles when switching Polygon profiles
      prefetchAllCancelRef.current = true;
      inFlightPrefetchRef.current.clear();
      setProblemCache({});
      problemCacheRef.current = {};
      setProblemPrefetchState(null);
      setPrefetchAllState({ running: false, done: 0, total: 0 });
      if (!activeProfile) {
        setProblemsList([]);
        setProblemsError(null);
        return;
      }
    }
    if (activeProfile) {
      void refreshProblems(showDeletedProblems);
    }
  }, [activeProfile, showDeletedProblems, refreshProblems]);

  const updateProblemCache = useCallback(
    (problemId: number, patch: Partial<ProblemBundle>) => {
      setProblemCache((prev) => {
        const existing = prev[problemId] ?? { problemId, loadedAt: Date.now() };
        const merged: ProblemBundle = {
          ...existing,
          ...patch,
          problemId,
          loadedAt: Date.now(),
        };
        const next = { ...prev, [problemId]: merged };
        problemCacheRef.current = next;
        return next;
      });
    },
    []
  );

  // Prefetch all 16 endpoints + sample I/O for a single problem:
  // - In Desktop App: single IPC call into Node main process Keep-Alive sliding-window pool (concurrency=8)
  // - In Web/HTTP fallback: sliding-window concurrency=8 worker pool with dynamic sample I/O enqueue
  // Commits updateProblemCache ONCE at completion and throttles progress UI ticks (~120ms).
  const prefetchProblem = useCallback(
    async (
      problemId: number,
      options?: { force?: boolean; silent?: boolean }
    ): Promise<ProblemBundle | null> => {
      if (!activeProfileRef.current || !problemId || problemId <= 0) {
        return null;
      }

      if (!options?.force && problemCacheRef.current[problemId]) {
        return problemCacheRef.current[problemId];
      }

      const existingPromise = inFlightPrefetchRef.current.get(problemId);
      if (existingPromise && !options?.force) {
        return existingPromise;
      }

      const task = (async (): Promise<ProblemBundle | null> => {
        let lastProgressEmit = 0;
        const emitProgress = (loadedCount: number, totalCount: number, forceEmit = false) => {
          if (options?.silent) return;
          const now = Date.now();
          if (forceEmit || loadedCount >= totalCount || now - lastProgressEmit >= PROGRESS_THROTTLE_MS) {
            lastProgressEmit = now;
            setProblemPrefetchState({
              problemId,
              loading: true,
              loadedCount,
              totalCount,
            });
          }
        };

        emitProgress(0, PREFETCH_BASE_ENDPOINTS, true);

        try {
          // Fast path: Native single-IPC Electron main-process prefetcher (hot Keep-Alive pool)
          if (api.hasNativePrefetch()) {
            const unsubProgress = options?.silent
              ? () => {}
              : api.onPrefetchProgress((ev) => {
                  if (ev.problemId === problemId) {
                    emitProgress(ev.loadedCount, ev.totalCount);
                  }
                });
            try {
              const raw = await api.prefetchProblemBundle({
                problemId,
                concurrency: PREFETCH_CONCURRENCY,
              });
              if (raw && typeof raw === 'object') {
                const bundle: ProblemBundle = {
                  ...(problemCacheRef.current[problemId] ?? {}),
                  ...(raw as Partial<ProblemBundle>),
                  problemId,
                  loadedAt: Date.now(),
                };
                updateProblemCache(problemId, bundle);
                return bundle;
              }
            } finally {
              unsubProgress();
            }
          }

          // Fallback path (Web/HTTP): Zero-waterfall sliding-window worker pool (concurrency=8)
          const bundle: ProblemBundle = {
            ...(problemCacheRef.current[problemId] ?? {}),
            problemId,
            loadedAt: Date.now(),
          };

          let loadedCount = 0;
          let totalCount = PREFETCH_BASE_ENDPOINTS;

          const queue: Array<() => Promise<void>> = [];
          const sampleMap = new Map<number, SampleTestEntry>();
          let sampleOrder: number[] = [];

          const enqueue = (job: () => Promise<void>) => {
            queue.push(job);
          };

          // Enqueue all 16 base Polygon endpoints
          enqueue(async () => {
            const val = await api.callPolygon<ProblemInfo>('problem.info', { problemId });
            if (val) bundle.info = val;
          });
          enqueue(async () => {
            const val = await api.callPolygon<Record<string, PolygonStatement>>(
              'problem.statements',
              { problemId }
            );
            if (val && typeof val === 'object') bundle.statements = val;
          });
          enqueue(async () => {
            const val = await api.callPolygon<PolygonFile[]>('problem.statementResources', {
              problemId,
            });
            if (Array.isArray(val)) bundle.statementResources = val;
          });
          enqueue(async () => {
            const val = await api.callPolygon<PolygonTest[]>('problem.tests', {
              problemId,
              testset: 'tests',
            });
            if (Array.isArray(val)) {
              bundle.tests = val;
              const candidates = val.filter((tst) => tst.useInStatements).slice(0, 8);
              sampleOrder = candidates.map((c) => c.index);
              for (const tst of candidates) {
                const inlineIn = tst.inputForStatement || tst.inputForStatements || tst.input || '';
                const inlineOut = tst.outputForStatement || tst.outputForStatements || '';
                sampleMap.set(tst.index, {
                  index: tst.index,
                  input: inlineIn,
                  output: inlineOut,
                });
                if (!inlineIn) {
                  totalCount++;
                  enqueue(async () => {
                    const inp = await api.callPolygon<string>('problem.testInput', {
                      problemId,
                      testset: 'tests',
                      testIndex: tst.index,
                    });
                    const entry = sampleMap.get(tst.index);
                    if (entry && typeof inp === 'string') entry.input = inp;
                  });
                }
                if (!inlineOut) {
                  totalCount++;
                  enqueue(async () => {
                    const ans = await api.callPolygon<string>('problem.testAnswer', {
                      problemId,
                      testset: 'tests',
                      testIndex: tst.index,
                    });
                    const entry = sampleMap.get(tst.index);
                    if (entry && typeof ans === 'string') entry.output = ans;
                  });
                }
              }
            }
          });
          enqueue(async () => {
            const val = await api.callPolygon<string>('problem.script', {
              problemId,
              testset: 'tests',
            });
            if (typeof val === 'string') bundle.script = val;
          });
          enqueue(async () => {
            const val = await api.callPolygon<string>('problem.viewGeneralDescription', {
              problemId,
            });
            if (typeof val === 'string') bundle.generalDescription = val;
          });
          enqueue(async () => {
            const val = await api.callPolygon<string>('problem.viewGeneralTutorial', {
              problemId,
            });
            if (typeof val === 'string') bundle.generalTutorial = val;
          });
          enqueue(async () => {
            const val = await api.callPolygon<string[]>('problem.viewTags', { problemId });
            if (Array.isArray(val)) bundle.tags = val;
          });
          enqueue(async () => {
            const val = await api.callPolygon<PolygonFilesResponse>('problem.files', {
              problemId,
            });
            if (val) {
              bundle.files = {
                sourceFiles: val.sourceFiles ?? [],
                resourceFiles: val.resourceFiles ?? [],
                auxFiles: val.auxFiles ?? [],
              };
            }
          });
          enqueue(async () => {
            const val = await api.callPolygon<PolygonSolution[]>('problem.solutions', {
              problemId,
            });
            if (Array.isArray(val)) bundle.solutions = val;
          });
          enqueue(async () => {
            const val = await api.callPolygon<string>('problem.checker', { problemId });
            if (typeof val === 'string') bundle.checker = val;
          });
          enqueue(async () => {
            const val = await api.callPolygon<string>('problem.validator', { problemId });
            if (typeof val === 'string') bundle.validator = val;
          });
          enqueue(async () => {
            const val = await api.callPolygon<PolygonValidatorTest[]>('problem.validatorTests', {
              problemId,
            });
            if (Array.isArray(val)) bundle.validatorTests = val;
          });
          enqueue(async () => {
            const val = await api.callPolygon<string>('problem.interactor', { problemId });
            if (typeof val === 'string') bundle.interactor = val;
          });
          enqueue(async () => {
            const val = await api.callPolygon<PolygonTestGroup[]>('problem.viewTestGroup', {
              problemId,
              testset: 'tests',
            });
            if (Array.isArray(val)) bundle.testGroups = val;
          });
          enqueue(async () => {
            const val = await api.callPolygon<PolygonPackage[]>('problem.packages', {
              problemId,
            });
            if (Array.isArray(val)) bundle.packages = val;
          });

          // Run sliding-window concurrency=8 pool until queue is completely drained
          // (including dynamically enqueued sample testInput/testAnswer jobs!)
          let cursor = 0;
          const runWorker = async () => {
            while (cursor < queue.length) {
              const job = queue[cursor++];
              try {
                await job();
              } catch {
                // individual optional endpoint failures are tolerated
              } finally {
                loadedCount++;
                emitProgress(loadedCount, totalCount);
              }
            }
          };

          const workerCount = Math.min(PREFETCH_CONCURRENCY, queue.length);
          await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

          if (Array.isArray(bundle.tests)) {
            bundle.sampleTests = sampleOrder
              .map((idx) => sampleMap.get(idx))
              .filter((item): item is SampleTestEntry => Boolean(item));
          }

          bundle.loadedAt = Date.now();
          emitProgress(totalCount, totalCount, true);
          // Single atomic cache commit at completion — zero mid-fetch React re-render storms!
          updateProblemCache(problemId, bundle);
          return bundle;
        } finally {
          inFlightPrefetchRef.current.delete(problemId);
          if (!options?.silent) {
            setProblemPrefetchState((prev) =>
              prev && prev.problemId === problemId ? null : prev
            );
          }
        }
      })();

      inFlightPrefetchRef.current.set(problemId, task);
      return task;
    },
    [updateProblemCache]
  );

  // Concurrent Prefetch All (3 problems at a time, skipping already-cached problems instantaneously)
  const cancelPrefetchAll = useCallback(() => {
    prefetchAllCancelRef.current = true;
    setPrefetchAllState((prev) => ({ ...prev, running: false, currentProblemId: undefined }));
  }, []);

  const prefetchAllProblems = useCallback(
    async (problemsOverride?: PolygonProblem[]) => {
      if (!activeProfileRef.current) return;
      const list = (problemsOverride ?? problemsList).filter((p) => !p.deleted);
      if (list.length === 0) return;

      prefetchAllCancelRef.current = false;

      const uncached: PolygonProblem[] = [];
      let completed = 0;
      for (const prob of list) {
        if (problemCacheRef.current[prob.id]) {
          completed++;
        } else {
          uncached.push(prob);
        }
      }

      if (uncached.length === 0) {
        toast.success(t.raw('problems.prefetchDone', { count: completed }));
        return;
      }

      setPrefetchAllState({
        running: true,
        done: completed,
        total: list.length,
        currentProblemId: uncached[0]?.id,
      });

      let idx = 0;
      let lastEmit = 0;
      const updateAllProgress = (currentId?: number, force = false) => {
        if (prefetchAllCancelRef.current) return;
        const now = Date.now();
        if (force || completed >= list.length || now - lastEmit >= PROGRESS_THROTTLE_MS) {
          lastEmit = now;
          setPrefetchAllState({
            running: true,
            done: completed,
            total: list.length,
            currentProblemId: currentId,
          });
        }
      };

      const worker = async () => {
        while (!prefetchAllCancelRef.current && idx < uncached.length) {
          const prob = uncached[idx++];
          updateAllProgress(prob.id);
          await prefetchProblem(prob.id, { silent: true });
          completed++;
          updateAllProgress(prob.id);
        }
      };

      const concurrency = Math.min(PREFETCH_ALL_CONCURRENCY, uncached.length);
      await Promise.all(Array.from({ length: concurrency }, () => worker()));

      const wasCanceled = prefetchAllCancelRef.current;
      setPrefetchAllState({
        running: false,
        done: completed,
        total: list.length,
        currentProblemId: undefined,
      });

      if (!wasCanceled && completed > 0) {
        toast.success(t.raw('problems.prefetchDone', { count: completed }));
      }
    },
    [problemsList, prefetchProblem, t, toast]
  );

  const selectProblem = useCallback(
    (problem: PolygonProblem | number | null) => {
      if (problem === null) {
        setActiveProblemState(null);
        setActiveProblemId(null);
        try {
          localStorage.removeItem(PROBLEM_ID_KEY);
        } catch {
          // ignore
        }
        return;
      }

      const id = typeof problem === 'number' ? problem : problem.id;
      if (typeof problem === 'number') {
        setActiveProblemId(id);
        setActiveProblemState((prev) => (prev?.id === id ? prev : null));
      } else {
        setActiveProblemState(problem);
        setActiveProblemId(id);
      }

      try {
        localStorage.setItem(PROBLEM_ID_KEY, String(id));
      } catch {
        // ignore
      }

      // Immediately start prefetching all 16 endpoints if not already cached
      if (activeProfileRef.current && !problemCacheRef.current[id]) {
        void prefetchProblem(id);
      }
    },
    [prefetchProblem]
  );

  // Auto-prefetch restored activeProblemId once activeProfile connects
  useEffect(() => {
    if (activeProfile && activeProblemId && !problemCacheRef.current[activeProblemId]) {
      void prefetchProblem(activeProblemId);
    }
  }, [activeProfile, activeProblemId, prefetchProblem]);

  // Resolve full PolygonProblem metadata from problemsList if opened by numeric ID
  const activeProblem = useMemo(() => {
    if (!activeProblemId) return null;
    if (activeProblemState && activeProblemState.id === activeProblemId) {
      return activeProblemState;
    }
    return problemsList.find((p) => p.id === activeProblemId) ?? null;
  }, [activeProblemId, activeProblemState, problemsList]);

  const activeProblemBundle = useMemo(() => {
    if (!activeProblemId) return null;
    return problemCache[activeProblemId] ?? null;
  }, [activeProblemId, problemCache]);

  const isFetchingAny =
    problemsLoading || Boolean(problemPrefetchState?.loading) || prefetchAllState.running;

  const quickUpdateWorkingCopy = useCallback(async () => {
    if (!activeProblemId) {
      toast.warning(t('common.selectProblemFirst'));
      return;
    }
    setVcsBusy(true);
    try {
      await api.callPolygon('problem.updateWorkingCopy', { problemId: activeProblemId });
      toast.success(t('vcs.updated'));
      // Refresh cached bundle after updating working copy
      void prefetchProblem(activeProblemId, { force: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setVcsBusy(false);
    }
  }, [activeProblemId, prefetchProblem, t, toast]);

  // Subscribe to In-App Updater state pushes & load initial state
  useEffect(() => {
    const unsubscribe = api.onUpdateState((next) => {
      setUpdateState(next);
    });
    api
      .getUpdateState()
      .then((initial) => {
        if (initial) setUpdateState(initial);
      })
      .catch(() => {
        // ignore
      });
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  const checkForUpdates = useCallback(async (): Promise<AppUpdateState> => {
    setUpdateState((prev) => ({ ...prev, status: 'checking', error: undefined }));
    try {
      const res = await api.checkForUpdates();
      setUpdateState(res);
      if (res.status === 'error' && res.error) {
        toast.error(t.raw('updater.checkFailed', { error: res.error }));
      }
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const errState: AppUpdateState = {
        status: 'error',
        currentVersion: appVersion,
        error: msg,
      };
      setUpdateState(errState);
      toast.error(t.raw('updater.checkFailed', { error: msg }));
      return errState;
    }
  }, [appVersion, t, toast]);

  const downloadUpdate = useCallback(async (): Promise<AppUpdateState> => {
    try {
      const res = await api.downloadUpdate();
      setUpdateState(res);
      if (res.status === 'error' && res.error) {
        toast.error(res.error);
      }
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const errState: AppUpdateState = {
        ...updateState,
        status: 'error',
        error: msg,
      };
      setUpdateState(errState);
      toast.error(msg);
      return errState;
    }
  }, [toast, updateState]);

  const installUpdate = useCallback(async () => {
    try {
      const res = await api.installUpdate();
      if (!res.ok && res.error) {
        toast.error(res.error);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }, [toast]);

  // Wire native Electron application menu actions when running in Desktop App
  useEffect(() => {
    const desktop = getDesktopBridge();
    if (!desktop?.onMenuAction) return;

    const unsubscribe = desktop.onMenuAction((action, payload) => {
      switch (action) {
        case 'set-language': {
          if (typeof payload === 'string') {
            setLocale(payload as UiLocale, true);
          }
          break;
        }
        case 'toggle-theme': {
          toggleTheme();
          break;
        }
        case 'open-settings': {
          setActiveTab('settings');
          break;
        }
        case 'open-workspace': {
          if (typeof payload === 'string' && payload.trim()) {
            setWorkspaceDirState(payload.trim());
            setActiveTab('workspace');
            setMenuSignal({ action: 'open-workspace', nonce: Date.now(), payload: payload.trim() });
          } else {
            desktop.pickFolder(workspaceDir || undefined).then((picked) => {
              if (picked) {
                setWorkspaceDirState(picked);
                api.updateConfig({ workspaceDir: picked }).catch(() => {});
                setActiveTab('workspace');
                setMenuSignal({ action: 'open-workspace', nonce: Date.now(), payload: picked });
              }
            });
          }
          break;
        }
        case 'new-problem': {
          setActiveTab('workspace');
          setMenuSignal({ action: 'new-problem', nonce: Date.now(), payload });
          break;
        }
        case 'save-workspace': {
          setMenuSignal({ action: 'save-workspace', nonce: Date.now(), payload });
          break;
        }
        case 'push-polygon': {
          setActiveTab('workspace');
          setMenuSignal({ action: 'push-polygon', nonce: Date.now(), payload });
          break;
        }
        case 'pull-polygon': {
          setActiveTab('workspace');
          setMenuSignal({ action: 'pull-polygon', nonce: Date.now(), payload });
          break;
        }
        case 'check-updates': {
          setUpdateModalOpen(true);
          void checkForUpdates();
          break;
        }
        default:
          break;
      }
    });

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [checkForUpdates, setLocale, toggleTheme, workspaceDir]);

  const value = useMemo<AppContextValue>(
    () => ({
      isDesktop,
      appVersion,
      theme,
      toggleTheme,
      activeTab,
      setActiveTab,
      profiles,
      activeProfile,
      workspaceDir,
      setWorkspaceDir,
      refreshProfiles,
      activeProblem,
      activeProblemId,
      selectProblem,
      problemsList,
      problemsLoading,
      problemsError,
      showDeletedProblems,
      setShowDeletedProblems,
      refreshProblems,
      problemCache,
      activeProblemBundle,
      problemPrefetchState,
      prefetchProblem,
      updateProblemCache,
      prefetchAllState,
      prefetchAllProblems,
      cancelPrefetchAll,
      isFetchingAny,
      updateState,
      updateModalOpen,
      setUpdateModalOpen,
      checkForUpdates,
      downloadUpdate,
      installUpdate,
      toasts,
      dismissToast,
      toast,
      menuSignal,
      vcsCommitOpen,
      setVcsCommitOpen,
      vcsDiscardOpen,
      setVcsDiscardOpen,
      quickUpdateWorkingCopy,
      vcsBusy,
    }),
    [
      isDesktop,
      appVersion,
      theme,
      toggleTheme,
      activeTab,
      profiles,
      activeProfile,
      workspaceDir,
      setWorkspaceDir,
      refreshProfiles,
      activeProblem,
      activeProblemId,
      selectProblem,
      problemsList,
      problemsLoading,
      problemsError,
      showDeletedProblems,
      refreshProblems,
      problemCache,
      activeProblemBundle,
      problemPrefetchState,
      prefetchProblem,
      updateProblemCache,
      prefetchAllState,
      prefetchAllProblems,
      cancelPrefetchAll,
      isFetchingAny,
      updateState,
      updateModalOpen,
      setUpdateModalOpen,
      checkForUpdates,
      downloadUpdate,
      installUpdate,
      toasts,
      dismissToast,
      toast,
      menuSignal,
      vcsCommitOpen,
      vcsDiscardOpen,
      quickUpdateWorkingCopy,
      vcsBusy,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used within AppProvider');
  }
  return ctx;
}
