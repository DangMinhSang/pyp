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
import type { ActiveTab, PolygonProblem, ProfileSummary } from '../types/polygon';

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

  const [appVersion, setAppVersion] = useState('1.0.0');
  const [theme, setTheme] = useState<'dark' | 'light'>(getInitialTheme);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [profiles, setProfiles] = useState<ProfileSummary[]>([]);
  const [activeProfile, setActiveProfile] = useState<string | null>(null);
  const [workspaceDir, setWorkspaceDirState] = useState<string>('');
  const [activeProblem, setActiveProblem] = useState<PolygonProblem | null>(null);
  const [activeProblemId, setActiveProblemId] = useState<number | null>(getInitialProblemId);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [menuSignal, setMenuSignal] = useState<MenuSignal | null>(null);
  const [vcsCommitOpen, setVcsCommitOpen] = useState(false);
  const [vcsDiscardOpen, setVcsDiscardOpen] = useState(false);
  const [vcsBusy, setVcsBusy] = useState(false);

  const toastSeq = useRef(0);

  // Sync Tailwind dark mode class on <html>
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

  const selectProblem = useCallback((problem: PolygonProblem | number | null) => {
    if (problem === null) {
      setActiveProblem(null);
      setActiveProblemId(null);
      try {
        localStorage.removeItem(PROBLEM_ID_KEY);
      } catch {
        // ignore
      }
      return;
    }
    if (typeof problem === 'number') {
      setActiveProblemId(problem);
      setActiveProblem((prev) => (prev?.id === problem ? prev : null));
      try {
        localStorage.setItem(PROBLEM_ID_KEY, String(problem));
      } catch {
        // ignore
      }
      return;
    }
    setActiveProblem(problem);
    setActiveProblemId(problem.id);
    try {
      localStorage.setItem(PROBLEM_ID_KEY, String(problem.id));
    } catch {
      // ignore
    }
  }, []);

  const quickUpdateWorkingCopy = useCallback(async () => {
    if (!activeProblemId) {
      toast.warning(t('common.selectProblemFirst'));
      return;
    }
    setVcsBusy(true);
    try {
      await api.callPolygon('problem.updateWorkingCopy', { problemId: activeProblemId });
      toast.success(t('vcs.updated'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setVcsBusy(false);
    }
  }, [activeProblemId, t, toast]);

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
        default:
          break;
      }
    });

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [setLocale, toggleTheme, workspaceDir]);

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
