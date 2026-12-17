import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api, APP_FALLBACK_VERSION, getDesktopBridge } from '../lib/api';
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
  fetchStatus?: 'complete' | 'partial';
  failedCount?: number;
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
  failed?: number;
  partial?: number;
  canceled?: boolean;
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
    options?: { force?: boolean; silent?: boolean; signal?: AbortSignal }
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
  consumeMenuSignal: (nonce: number) => boolean;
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
const PREFETCH_FIELDS = [
  'info', 'statements', 'statementResources', 'tests', 'script', 'generalDescription',
  'generalTutorial', 'tags', 'files', 'solutions', 'checker', 'validator',
  'validatorTests', 'interactor', 'testGroups', 'packages',
] as const;

export function isCompleteProblemBundle(bundle?: ProblemBundle): boolean {
  return Boolean(bundle && bundle.fetchStatus === 'complete');
}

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

  const [appVersion, setAppVersion] = useState(APP_FALLBACK_VERSION);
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
    currentVersion: APP_FALLBACK_VERSION,
  });
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

  const toastSeq = useRef(0);
  const problemCacheRef = useRef<Record<number, ProblemBundle>>({});
  const inFlightPrefetchRef = useRef(new Map<number, {
    promise: Promise<ProblemBundle | null>;
    controller: AbortController;
    patch: Partial<ProblemBundle>;
  }>());
  const prefetchAllRef = useRef<{ controller: AbortController; promise: Promise<void> } | null>(null);
  const profileGenerationRef = useRef(0);
  const profilesRequestRef = useRef(0);
  const problemsRequestRef = useRef<AbortController | null>(null);
  const activeProblemIdRef = useRef(activeProblemId);
  const activeProfileRef = useRef<string | null>(null);
  const menuNonceRef = useRef(0);
  const consumedMenuNonceRef = useRef(0);
  const workspaceRevisionRef = useRef(0);
  const mountedRef = useRef(true);

  activeProblemIdRef.current = activeProblemId;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      profilesRequestRef.current++;
      profileGenerationRef.current++;
      problemsRequestRef.current?.abort();
      prefetchAllRef.current?.controller.abort();
      for (const request of inFlightPrefetchRef.current.values()) request.controller.abort();
      inFlightPrefetchRef.current.clear();
    };
  }, []);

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
    workspaceRevisionRef.current++;
    setWorkspaceDirState(dir);
  }, []);

  const consumeMenuSignal = useCallback((nonce: number) => {
    if (nonce <= consumedMenuNonceRef.current || nonce !== menuNonceRef.current) return false;
    consumedMenuNonceRef.current = nonce;
    setMenuSignal((current) => current?.nonce === nonce ? null : current);
    return true;
  }, []);

  const publishMenuSignal = useCallback((action: MenuSignal['action'], payload?: unknown) => {
    setMenuSignal({ action, payload, nonce: ++menuNonceRef.current });
  }, []);

  const refreshProfiles = useCallback(async () => {
    const requestId = ++profilesRequestRef.current;
    const workspaceRevision = workspaceRevisionRef.current;
    try {
      const [health, prof] = await Promise.all([
        api.getHealth().catch(() => null),
        api.getProfiles(),
      ]);
      if (!mountedRef.current || requestId !== profilesRequestRef.current) return;
      if (health?.version) {
        setAppVersion(health.version);
      }
      setProfiles(prof.profiles ?? []);
      const nextProfile = prof.active ?? null;
      if (activeProfileRef.current !== nextProfile) {
        profileGenerationRef.current++;
        activeProfileRef.current = nextProfile;
        problemsRequestRef.current?.abort();
        prefetchAllRef.current?.controller.abort();
        prefetchAllRef.current = null;
        for (const request of inFlightPrefetchRef.current.values()) request.controller.abort();
        inFlightPrefetchRef.current.clear();
        problemCacheRef.current = {};
        setProblemCache({});
        setProblemsList([]);
        setProblemsLoading(false);
        setProblemsError(null);
        setActiveProblemState(null);
        setProblemPrefetchState(null);
        setPrefetchAllState({ running: false, done: 0, total: 0 });
      }
      setActiveProfile(nextProfile);
      if (workspaceRevision !== workspaceRevisionRef.current) return;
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
      const profile = activeProfileRef.current;
      if (!profile) return;
      const generation = profileGenerationRef.current;
      problemsRequestRef.current?.abort();
      const controller = new AbortController();
      problemsRequestRef.current = controller;
      const isCurrent = () => mountedRef.current && !controller.signal.aborted &&
        profileGenerationRef.current === generation && problemsRequestRef.current === controller;
      const includeDeleted =
        showDeletedOverride !== undefined ? showDeletedOverride : showDeletedProblems;
      setProblemsLoading(true);
      setProblemsError(null);
      try {
        const res = await api.callPolygon<PolygonProblem[]>('problems.list', {
          showDeleted: includeDeleted,
        }, profile, { signal: controller.signal });
        if (!isCurrent()) return;
        setProblemsList(Array.isArray(res) ? res : []);
      } catch (err) {
        if (!isCurrent()) return;
        const msg = err instanceof Error ? err.message : String(err);
        setProblemsError(msg);
        toast.error(msg);
      } finally {
        if (isCurrent()) setProblemsLoading(false);
      }
    },
    [showDeletedProblems, toast]
  );

  // Auto-fetch problems.list whenever activeProfile connects/switches or showDeleted changes
  useEffect(() => {
    if (activeProfile) {
      void refreshProblems(showDeletedProblems);
    }
  }, [activeProfile, showDeletedProblems, refreshProblems]);

  const profileGeneration = profileGenerationRef.current;
  const updateProblemCache = useCallback(
    (problemId: number, patch: Partial<ProblemBundle>) => {
      if (!activeProfile || activeProfileRef.current !== activeProfile || !mountedRef.current ||
          profileGenerationRef.current !== profileGeneration) return;
      const request = inFlightPrefetchRef.current.get(problemId);
      if (request) request.patch = { ...request.patch, ...patch };
      const existing = problemCacheRef.current[problemId] ?? { problemId, loadedAt: Date.now() };
      const merged: ProblemBundle = { ...existing, ...patch, problemId, loadedAt: Date.now() };
      const next = { ...problemCacheRef.current, [problemId]: merged };
      problemCacheRef.current = next;
      setProblemCache(next);
    },
    [activeProfile, profileGeneration]
  );

  // Prefetch all 16 endpoints + sample I/O for a single problem:
  // - In Desktop App: single IPC call into Node main process Keep-Alive sliding-window pool (concurrency=8)
  // - In Web/HTTP fallback: sliding-window concurrency=8 worker pool with dynamic sample I/O enqueue
  // Commits updateProblemCache ONCE at completion and throttles progress UI ticks (~120ms).
  const prefetchProblem = useCallback(
    async (
      problemId: number,
      options?: { force?: boolean; silent?: boolean; signal?: AbortSignal }
    ): Promise<ProblemBundle | null> => {
      const profile = activeProfileRef.current;
      const generation = profileGenerationRef.current;
      if (!profile || !Number.isInteger(problemId) || problemId <= 0 || options?.signal?.aborted) {
        return null;
      }

      if (!options?.force && isCompleteProblemBundle(problemCacheRef.current[problemId])) {
        return problemCacheRef.current[problemId];
      }

      const existing = inFlightPrefetchRef.current.get(problemId);
      if (existing && !existing.controller.signal.aborted && !options?.force) {
        return existing.promise;
      }
      existing?.controller.abort();
      const controller = new AbortController();
      const abort = () => controller.abort();
      options?.signal?.addEventListener('abort', abort, { once: true });
      const isCurrent = () => mountedRef.current && !controller.signal.aborted &&
        generation === profileGenerationRef.current && activeProfileRef.current === profile;
      const callPolygon = <T,>(method: string, params: Record<string, unknown>) =>
        api.callPolygon<T>(method, params, profile, { signal: controller.signal });
      const commitBundle = (bundle: ProblemBundle) => {
        if (!isCurrent()) return null;
        const patch = inFlightPrefetchRef.current.get(problemId)?.patch;
        const merged = { ...bundle, ...patch, problemId, loadedAt: Date.now() };
        const next = { ...problemCacheRef.current, [problemId]: merged };
        problemCacheRef.current = next;
        setProblemCache(next);
        return merged;
      };

      const task = (async (): Promise<ProblemBundle | null> => {
        let lastProgressEmit = 0;
        const emitProgress = (loadedCount: number, totalCount: number, forceEmit = false) => {
          if (options?.silent || !isCurrent() || activeProblemIdRef.current !== problemId) return;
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
                profile,
                concurrency: PREFETCH_CONCURRENCY,
              }, { signal: controller.signal });
              if (!isCurrent()) return null;
              if (raw && typeof raw === 'object') {
                if (!raw.info && !raw.statements) throw new Error(`Failed to prefetch problem #${problemId}`);
                const failedCount = typeof raw.failedCount === 'number' ? raw.failedCount :
                  PREFETCH_FIELDS.filter((field) => raw[field] === undefined).length;
                const bundle: ProblemBundle = {
                  ...(raw as Partial<ProblemBundle>),
                  problemId,
                  loadedAt: Date.now(),
                  fetchStatus: failedCount > 0 || raw.fetchStatus === 'partial' ? 'partial' : 'complete',
                  failedCount,
                };
                return commitBundle(bundle);
              }
            } finally {
              unsubProgress();
            }
          }

          // Fallback path (Web/HTTP): Zero-waterfall sliding-window worker pool (concurrency=8)
          const bundle: ProblemBundle = {
            problemId,
            loadedAt: Date.now(),
          };

          let loadedCount = 0;
          let totalCount = PREFETCH_BASE_ENDPOINTS;
          let failedCount = 0;
          let firstError: unknown;

          const queue: Array<() => Promise<void>> = [];
          const sampleMap = new Map<number, SampleTestEntry>();
          let sampleOrder: number[] = [];

          const enqueue = (job: () => Promise<void>) => {
            queue.push(job);
          };

          // Enqueue all 16 base Polygon endpoints
          enqueue(async () => {
            const val = await callPolygon<ProblemInfo>('problem.info', { problemId });
            if (val) bundle.info = val;
          });
          enqueue(async () => {
            const val = await callPolygon<Record<string, PolygonStatement>>(
              'problem.statements',
              { problemId }
            );
            if (val && typeof val === 'object') bundle.statements = val;
          });
          enqueue(async () => {
            const val = await callPolygon<PolygonFile[]>('problem.statementResources', {
              problemId,
            });
            if (Array.isArray(val)) bundle.statementResources = val;
          });
          enqueue(async () => {
            const val = await callPolygon<PolygonTest[]>('problem.tests', {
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
                    const inp = await callPolygon<string>('problem.testInput', {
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
                    const ans = await callPolygon<string>('problem.testAnswer', {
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
            const val = await callPolygon<string>('problem.script', {
              problemId,
              testset: 'tests',
            });
            if (typeof val === 'string') bundle.script = val;
          });
          enqueue(async () => {
            const val = await callPolygon<string>('problem.viewGeneralDescription', {
              problemId,
            });
            if (typeof val === 'string') bundle.generalDescription = val;
          });
          enqueue(async () => {
            const val = await callPolygon<string>('problem.viewGeneralTutorial', {
              problemId,
            });
            if (typeof val === 'string') bundle.generalTutorial = val;
          });
          enqueue(async () => {
            const val = await callPolygon<string[]>('problem.viewTags', { problemId });
            if (Array.isArray(val)) bundle.tags = val;
          });
          enqueue(async () => {
            const val = await callPolygon<PolygonFilesResponse>('problem.files', {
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
            const val = await callPolygon<PolygonSolution[]>('problem.solutions', {
              problemId,
            });
            if (Array.isArray(val)) bundle.solutions = val;
          });
          enqueue(async () => {
            const val = await callPolygon<string>('problem.checker', { problemId });
            if (typeof val === 'string') bundle.checker = val;
          });
          enqueue(async () => {
            const val = await callPolygon<string>('problem.validator', { problemId });
            if (typeof val === 'string') bundle.validator = val;
          });
          enqueue(async () => {
            const val = await callPolygon<PolygonValidatorTest[]>('problem.validatorTests', {
              problemId,
            });
            if (Array.isArray(val)) bundle.validatorTests = val;
          });
          enqueue(async () => {
            const val = await callPolygon<string>('problem.interactor', { problemId });
            if (typeof val === 'string') bundle.interactor = val;
          });
          enqueue(async () => {
            const val = await callPolygon<PolygonTestGroup[]>('problem.viewTestGroup', {
              problemId,
              testset: 'tests',
            });
            if (Array.isArray(val)) bundle.testGroups = val;
          });
          enqueue(async () => {
            const val = await callPolygon<PolygonPackage[]>('problem.packages', {
              problemId,
            });
            if (Array.isArray(val)) bundle.packages = val;
          });

          // Run sliding-window concurrency=8 pool until queue is completely drained
          // (including dynamically enqueued sample testInput/testAnswer jobs!)
          let cursor = 0;
          const runWorker = async () => {
            while (isCurrent() && cursor < queue.length) {
              const job = queue[cursor++];
              try {
                await job();
              } catch (error) {
                failedCount++;
                firstError ??= error;
              } finally {
                loadedCount++;
                emitProgress(loadedCount, totalCount);
              }
            }
          };

          const workerCount = Math.min(PREFETCH_CONCURRENCY, queue.length);
          await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
          if (!isCurrent()) return null;
          if (!bundle.info && !bundle.statements) {
            throw firstError ?? new Error(`Failed to prefetch problem #${problemId}`);
          }
          bundle.fetchStatus = failedCount > 0 ? 'partial' : 'complete';
          bundle.failedCount = failedCount;

          if (Array.isArray(bundle.tests)) {
            bundle.sampleTests = sampleOrder
              .map((idx) => sampleMap.get(idx))
              .filter((item): item is SampleTestEntry => Boolean(item));
          }

          bundle.loadedAt = Date.now();
          emitProgress(totalCount, totalCount, true);
          // Single atomic cache commit at completion — zero mid-fetch React re-render storms!
          return commitBundle(bundle);
        } catch (error) {
          if (isCurrent() && !options?.silent) {
            toast.error(error instanceof Error ? error.message : String(error));
          }
          return null;
        } finally {
          options?.signal?.removeEventListener('abort', abort);
          const ownsRequest = inFlightPrefetchRef.current.get(problemId)?.controller === controller;
          if (ownsRequest) inFlightPrefetchRef.current.delete(problemId);
          if (ownsRequest && !options?.silent && mountedRef.current && generation === profileGenerationRef.current) {
            setProblemPrefetchState((prev) =>
              prev && prev.problemId === problemId ? null : prev
            );
          }
        }
      })();

      inFlightPrefetchRef.current.set(problemId, { promise: task, controller, patch: {} });
      return task;
    },
    [toast]
  );

  // Concurrent Prefetch All (3 problems at a time, skipping already-cached problems instantaneously)
  const cancelPrefetchAll = useCallback(() => {
    const run = prefetchAllRef.current;
    if (!run) return;
    run.controller.abort();
    prefetchAllRef.current = null;
    setPrefetchAllState((prev) => ({ ...prev, running: false, canceled: true, currentProblemId: undefined }));
  }, []);

  const prefetchAllProblems = useCallback(
    (problemsOverride?: PolygonProblem[]): Promise<void> => {
      if (!activeProfileRef.current) return Promise.resolve();
      if (prefetchAllRef.current) return prefetchAllRef.current.promise;
      const list = [...new Map((problemsOverride ?? problemsList)
        .filter((problem) => !problem.deleted && Number.isInteger(problem.id) && problem.id > 0)
        .map((problem) => [problem.id, problem])).values()];
      if (list.length === 0) return Promise.resolve();
      const controller = new AbortController();
      const generation = profileGenerationRef.current;
      const run = { controller, promise: Promise.resolve() };
      prefetchAllRef.current = run;
      const isCurrent = () => mountedRef.current && !controller.signal.aborted &&
        profileGenerationRef.current === generation && prefetchAllRef.current === run;
      run.promise = (async () => {
        const uncached = list.filter((problem) => !isCompleteProblemBundle(problemCacheRef.current[problem.id]));
        let done = list.length - uncached.length;
        let failed = 0;
        let partial = 0;
        let cursor = 0;
        let lastEmit = 0;
        const emit = (currentProblemId?: number, force = false) => {
          if (!isCurrent()) return;
          const now = Date.now();
          if (force || now - lastEmit >= PROGRESS_THROTTLE_MS) {
            lastEmit = now;
            setPrefetchAllState({ running: true, done, total: list.length, failed, partial, currentProblemId });
          }
        };
        emit(uncached[0]?.id, true);
        const worker = async () => {
          while (isCurrent() && cursor < uncached.length) {
            const problem = uncached[cursor++];
            emit(problem.id);
            const bundle = await prefetchProblem(problem.id, { silent: true, signal: controller.signal });
            if (!isCurrent()) return;
            if (!bundle) failed++;
            else if (bundle.fetchStatus === 'partial') partial++;
            else done++;
            emit(problem.id);
          }
        };
        await Promise.all(Array.from({ length: Math.min(PREFETCH_ALL_CONCURRENCY, uncached.length) }, worker));
        if (!isCurrent()) return;
        setPrefetchAllState({ running: false, done, total: list.length, failed, partial });
        prefetchAllRef.current = null;
        const message = t.raw('problems.prefetchDone', { count: done });
        if (failed > 0 || partial > 0) toast.warning(`${message} (${done}/${list.length})`);
        else toast.success(message);
      })();
      return run.promise;
    },
    [problemsList, prefetchProblem, t, toast]
  );

  const selectProblem = useCallback(
    (problem: PolygonProblem | number | null) => {
      activeProblemIdRef.current = typeof problem === 'number' ? problem : problem?.id ?? null;
      setProblemPrefetchState(null);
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
      if (activeProfileRef.current && !isCompleteProblemBundle(problemCacheRef.current[id])) {
        void prefetchProblem(id);
      }
    },
    [prefetchProblem]
  );

  // Auto-prefetch restored activeProblemId once activeProfile connects
  useEffect(() => {
    if (activeProfile && activeProblemId && !isCompleteProblemBundle(problemCacheRef.current[activeProblemId])) {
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
            setWorkspaceDir(payload.trim());
            setActiveTab('workspace');
            publishMenuSignal('open-workspace', payload.trim());
          } else {
            const revision = workspaceRevisionRef.current;
            desktop.pickFolder(workspaceDir || undefined).then((picked) => {
              if (picked && mountedRef.current && revision === workspaceRevisionRef.current) {
                setWorkspaceDir(picked);
                api.updateConfig({ workspaceDir: picked }).catch(() => {});
                setActiveTab('workspace');
                publishMenuSignal('open-workspace', picked);
              }
            }).catch((error) => toast.error(error instanceof Error ? error.message : String(error)));
          }
          break;
        }
        case 'new-problem': {
          setActiveTab('workspace');
          publishMenuSignal('new-problem', payload);
          break;
        }
        case 'save-workspace': {
          setActiveTab('workspace');
          publishMenuSignal('save-workspace', payload);
          break;
        }
        case 'push-polygon': {
          setActiveTab('workspace');
          publishMenuSignal('push-polygon', payload);
          break;
        }
        case 'pull-polygon': {
          setActiveTab('workspace');
          publishMenuSignal('pull-polygon', payload);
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
  }, [checkForUpdates, publishMenuSignal, setLocale, setWorkspaceDir, toggleTheme, toast, workspaceDir]);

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
      consumeMenuSignal,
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
      consumeMenuSignal,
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
