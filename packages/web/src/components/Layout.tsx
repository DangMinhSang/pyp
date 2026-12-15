import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpCircle,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  FolderGit2,
  GitCommitHorizontal,
  GitPullRequestArrow,
  Globe,
  Hash,
  Info,
  KeyRound,
  LayoutGrid,
  ListChecks,
  Menu,
  Monitor,
  Moon,
  Package,
  RefreshCw,
  RotateCcw,
  Server,
  Settings,
  Square,
  Sun,
  Terminal,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cn, formatBytes } from '../lib/utils';
import type { ActiveTab } from '../types/polygon';
import { Badge } from './Badge';
import { Modal } from './Modal';
import { DualRingSpinner } from './Spinner';
import { ToastContainer } from './ToastContainer';

interface NavItem {
  id: ActiveTab;
  labelKey: Parameters<ReturnType<typeof useI18n>['t']>[0];
  icon: React.ComponentType<{ className?: string }>;
  group: 'main' | 'problem' | 'tools';
  needsProblem?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', labelKey: 'nav.problems', icon: LayoutGrid, group: 'main' },
  { id: 'workspace', labelKey: 'nav.workspace', icon: FolderGit2, group: 'main' },
  { id: 'statements', labelKey: 'nav.statements', icon: FileText, group: 'problem', needsProblem: true },
  { id: 'info', labelKey: 'nav.info', icon: Info, group: 'problem', needsProblem: true },
  { id: 'files', labelKey: 'nav.judge', icon: FileCode2, group: 'problem', needsProblem: true },
  { id: 'solutions', labelKey: 'nav.solutions', icon: Code2, group: 'problem', needsProblem: true },
  { id: 'tests', labelKey: 'nav.tests', icon: ListChecks, group: 'problem', needsProblem: true },
  { id: 'packages', labelKey: 'nav.packages', icon: Package, group: 'problem', needsProblem: true },
  { id: 'playground', labelKey: 'nav.apiPlayground', icon: Terminal, group: 'tools' },
  { id: 'settings', labelKey: 'nav.settings', icon: Settings, group: 'tools' },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    isDesktop,
    appVersion,
    theme,
    toggleTheme,
    activeTab,
    setActiveTab,
    activeProfile,
    activeProblem,
    activeProblemId,
    activeProblemBundle,
    selectProblem,
    problemsLoading,
    problemPrefetchState,
    prefetchProblem,
    prefetchAllState,
    cancelPrefetchAll,
    isFetchingAny,
    updateState,
    updateModalOpen,
    setUpdateModalOpen,
    checkForUpdates,
    downloadUpdate,
    installUpdate,
    toast,
    vcsCommitOpen,
    setVcsCommitOpen,
    vcsDiscardOpen,
    setVcsDiscardOpen,
    quickUpdateWorkingCopy,
    vcsBusy,
  } = useApp();
  const { locale, setLocale, locales, t } = useI18n();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickIdEditing, setQuickIdEditing] = useState(false);
  const [quickIdValue, setQuickIdValue] = useState('');
  const [langMenuOpen, setLangMenuOpen] = useState(false);

  // Quick VCS modals state
  const [commitMessage, setCommitMessage] = useState('');
  const [minorChanges, setMinorChanges] = useState(false);
  const [modalBusy, setModalBusy] = useState(false);

  const langDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!langMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (langDropdownRef.current && !langDropdownRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [langMenuOpen]);

  const currentLocaleMeta = locales.find((l) => l.code === locale) ?? locales[0];
  const activeNavItem = NAV_ITEMS.find((item) => item.id === activeTab);

  const handleQuickIdSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(quickIdValue.trim());
    if (Number.isInteger(n) && n > 0) {
      selectProblem(n);
    }
    setQuickIdEditing(false);
  };

  const handleCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProblemId) return;
    setModalBusy(true);
    try {
      await api.callPolygon('problem.commitChanges', {
        problemId: activeProblemId,
        message: commitMessage.trim() || undefined,
        minorChanges,
      });
      toast.success(t('vcs.committed'));
      setCommitMessage('');
      setMinorChanges(false);
      setVcsCommitOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setModalBusy(false);
    }
  };

  const handleDiscard = async () => {
    if (!activeProblemId) return;
    setModalBusy(true);
    try {
      await api.callPolygon('problem.discardWorkingCopy', {
        problemId: activeProblemId,
      });
      toast.success(t('vcs.discarded'));
      setVcsDiscardOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setModalBusy(false);
    }
  };

  const renderNavGroup = (group: NavItem['group'], title?: string) => {
    const items = NAV_ITEMS.filter((item) => item.group === group);
    return (
      <div className="mb-5">
        {!collapsed && title && (
          <div className="px-3.5 mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {title}
          </div>
        )}
        <div className="space-y-1 px-2.5">
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-nav={item.id}
                data-tab={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                title={collapsed ? t(item.labelKey) : undefined}
                className={cn(
                  'relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all',
                  collapsed && 'justify-center px-2',
                  active
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                {active && !collapsed && (
                  <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-emerald-300" />
                )}
                <Icon className={cn('w-[18px] h-[18px] shrink-0', active ? 'text-white' : 'text-slate-500 dark:text-slate-400')} />
                {!collapsed && <span className="truncate flex-1 text-left">{t(item.labelKey)}</span>}
                {!collapsed && item.needsProblem && activeProblemId && !active && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400/80 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="flex items-center gap-3 min-w-0 text-left"
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-emerald-500 flex items-center justify-center text-white font-bold shadow-sm shrink-0">
            <Box className="w-5 h-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-base font-bold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                {t('app.shortTitle')}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Push Your Problem
              </div>
            </div>
          )}
        </button>

        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          aria-label="Toggle sidebar"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Active Problem Context Card in Sidebar */}
      {!collapsed && (
        <div className="px-3 pt-3.5 pb-1 shrink-0">
          {quickIdEditing ? (
            <form
              onSubmit={handleQuickIdSubmit}
              className="p-2.5 rounded-xl border border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 space-y-2"
            >
              <label className="block text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                {t('problems.openById')}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  autoFocus
                  value={quickIdValue}
                  onChange={(e) => setQuickIdValue(e.target.value)}
                  placeholder="123456"
                  className="flex-1 min-w-0 h-9 px-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  className="h-9 px-2.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-500"
                  aria-label="Confirm Problem ID"
                >
                  <Check className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setQuickIdEditing(false)}
                  className="h-9 px-2 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
                  aria-label="Cancel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setQuickIdValue(activeProblemId ? String(activeProblemId) : '');
                setQuickIdEditing(true);
              }}
              className={cn(
                'w-full p-3 rounded-xl border text-left transition-all',
                activeProblemId
                  ? 'border-indigo-500/35 bg-indigo-50/70 dark:bg-indigo-500/10 hover:border-indigo-500/60'
                  : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 hover:border-indigo-400'
              )}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <Hash className="w-3.5 h-3.5 text-indigo-500" />
                  {t('problems.currentProblem')}
                </span>
                {problemPrefetchState?.loading &&
                problemPrefetchState.problemId === activeProblemId ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-indigo-600 dark:text-indigo-300">
                    <DualRingSpinner size="sm" />
                    <span>
                      {problemPrefetchState.loadedCount}/{problemPrefetchState.totalCount}
                    </span>
                  </span>
                ) : activeProblem?.modified ? (
                  <Badge tone="amber">{t('problems.modified')}</Badge>
                ) : activeProblemBundle ? (
                  <Badge tone="emerald">
                    <Zap className="w-3 h-3" />
                    <span>{t.raw('problems.cachedReady')}</span>
                  </Badge>
                ) : null}
              </div>
              {activeProblemId ? (
                <div className="space-y-0.5">
                  <div className="font-mono text-sm font-bold text-indigo-700 dark:text-indigo-300">
                    #{activeProblemId}
                  </div>
                  <div className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                    {activeProblem?.name || t('problems.openProblem')}
                  </div>
                </div>
              ) : (
                <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  {t('problems.openById')}...
                </div>
              )}
            </button>
          )}
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4">
        {renderNavGroup('main')}
        {renderNavGroup(
          'problem',
          activeProblemId ? `#${activeProblemId}` : t('problems.currentProblem')
        )}
        {renderNavGroup('tools', 'Tools')}
      </nav>

      {/* Footer status */}
      <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {isDesktop ? (
            <Monitor className="w-4 h-4 text-emerald-500 shrink-0" />
          ) : (
            <Server className="w-4 h-4 text-indigo-500 shrink-0" />
          )}
          {!collapsed && (
            <span className="truncate font-medium">
              {isDesktop ? t('desktop.appMode') : 'Local Server'}
            </span>
          )}
        </div>
        {!collapsed && (
          <button
            type="button"
            onClick={() => setUpdateModalOpen(true)}
            title={t.raw('updater.checkForUpdates')}
            className="font-mono text-xs text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
          >
            v{updateState.currentVersion || appVersion}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-slate-100/80 dark:bg-[#0b1120] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all duration-150 shrink-0',
          collapsed ? 'w-[72px]' : 'w-64'
        )}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-slate-950/60 backdrop-blur-xs"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-64 h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Clean Spacious Top Header Bar */}
        <header className="h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur flex items-center justify-between gap-4 shrink-0">
          {/* Left: Mobile menu + Section Breadcrumb + Readable VCS Actions */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeNavItem ? t(activeNavItem.labelKey) : t('app.title')}
              </span>
              {activeProblemId && (
                <div className="hidden sm:inline-flex items-center gap-1.5 min-w-0 shrink-0">
                  <Badge
                    tone="indigo"
                    className="font-mono max-w-[200px] xl:max-w-[240px] overflow-hidden"
                  >
                    <span className="shrink-0">#{activeProblemId}</span>
                    {activeProblem?.name && (
                      <span className="truncate">· {activeProblem.name}</span>
                    )}
                  </Badge>
                  <button
                    type="button"
                    disabled={Boolean(
                      problemPrefetchState?.loading &&
                        problemPrefetchState.problemId === activeProblemId
                    )}
                    onClick={() => void prefetchProblem(activeProblemId, { force: true })}
                    title={t.raw('problems.refreshProblem')}
                    className="p-1.5 rounded-lg shrink-0 text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw
                      className={cn(
                        'w-4 h-4',
                        problemPrefetchState?.loading &&
                          problemPrefetchState.problemId === activeProblemId &&
                          'animate-spin text-indigo-500'
                      )}
                    />
                  </button>
                </div>
              )}
            </div>

            {/* Readable Working Copy VCS quick actions */}
            {activeProblemId && (
              <div className="hidden md:flex items-center gap-1.5 pl-3 ml-1 border-l border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={vcsBusy}
                  onClick={() => void quickUpdateWorkingCopy()}
                  title={t('vcs.updateWorkingCopy')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
                >
                  <GitPullRequestArrow className="w-4 h-4 text-sky-500" />
                  <span>Update</span>
                </button>
                <button
                  type="button"
                  disabled={vcsBusy}
                  onClick={() => setVcsCommitOpen(true)}
                  title={t('vcs.commitChanges')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/30 transition-colors disabled:opacity-50"
                >
                  <GitCommitHorizontal className="w-4 h-4" />
                  <span>Commit</span>
                </button>
                <button
                  type="button"
                  disabled={vcsBusy}
                  onClick={() => setVcsDiscardOpen(true)}
                  title={t('vcs.discardWorkingCopy')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors disabled:opacity-50"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Discard</span>
                </button>
              </div>
            )}
          </div>

          {/* Right: Live Global Fetch Spinner Pill + Update Pill + Active Profile + Language + Theme */}
          <div className="flex items-center gap-2.5 shrink-0">
            {(updateState.status === 'available' ||
              updateState.status === 'downloading' ||
              updateState.status === 'downloaded') && (
              <button
                type="button"
                onClick={() => setUpdateModalOpen(true)}
                className={cn(
                  'inline-flex items-center gap-2 h-10 px-3.5 rounded-xl text-xs font-semibold border transition-all shadow-sm',
                  updateState.status === 'downloaded'
                    ? 'border-emerald-400 bg-emerald-600 hover:bg-emerald-500 text-white'
                    : updateState.status === 'downloading'
                      ? 'border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-200'
                      : 'border-emerald-300 dark:border-emerald-500/40 bg-gradient-to-r from-indigo-600 to-emerald-600 hover:from-indigo-500 hover:to-emerald-500 text-white'
                )}
              >
                {updateState.status === 'downloading' ? (
                  <>
                    <DualRingSpinner size="sm" />
                    <span>{Math.round(updateState.progress?.percent ?? 0)}%</span>
                  </>
                ) : updateState.status === 'downloaded' ? (
                  <>
                    <Download className="w-4 h-4 shrink-0" />
                    <span>{t.raw('updater.installAndRestart')}</span>
                  </>
                ) : (
                  <>
                    <ArrowUpCircle className="w-4 h-4 shrink-0" />
                    <span>
                      {t.raw('updater.badgeAvailable', {
                        version: updateState.latestVersion || '',
                      })}
                    </span>
                  </>
                )}
              </button>
            )}

            {isFetchingAny && (
              <div
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-2 h-10 px-3.5 rounded-xl border border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 text-xs font-semibold shadow-sm"
              >
                <DualRingSpinner size="sm" />
                <span className="max-w-[220px] truncate">
                  {prefetchAllState.running
                    ? t.raw('problems.prefetchingAll', {
                        done: prefetchAllState.done,
                        total: prefetchAllState.total,
                      })
                    : problemPrefetchState?.loading
                      ? t.raw('problems.fetchingProblem', {
                          id: problemPrefetchState.problemId,
                          loaded: problemPrefetchState.loadedCount,
                          total: problemPrefetchState.totalCount,
                        })
                      : t.raw('problems.fetchingList')}
                </span>
                {prefetchAllState.running && (
                  <button
                    type="button"
                    onClick={cancelPrefetchAll}
                    title={t.raw('problems.prefetchStop')}
                    className="p-1 rounded-md hover:bg-indigo-200/70 dark:hover:bg-indigo-500/30 text-indigo-700 dark:text-indigo-200"
                  >
                    <Square className="w-3 h-3 fill-current" />
                  </button>
                )}
              </div>
            )}

            {/* Active Profile indicator */}
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={cn(
                'inline-flex items-center gap-2 h-10 px-3.5 rounded-xl text-sm font-medium border transition-colors',
                activeProfile
                  ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-500/25'
                  : 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-500/25'
              )}
              title={t('auth.activeProfile')}
            >
              <span
                className={cn(
                  'w-2.5 h-2.5 rounded-full shrink-0',
                  activeProfile ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
                )}
              />
              <KeyRound className="w-4 h-4 hidden sm:block shrink-0" />
              <span className="max-w-[140px] truncate">
                {activeProfile || t('app.disconnected')}
              </span>
            </button>

            {/* Sleek Language Dropdown */}
            <div ref={langDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setLangMenuOpen((o) => !o)}
                aria-haspopup="listbox"
                aria-expanded={langMenuOpen}
                aria-label={t('app.languageSwitcher')}
                className="inline-flex items-center gap-2 h-10 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors"
              >
                <Globe className="w-4 h-4 text-indigo-500 shrink-0" />
                <span className="hidden sm:inline">{currentLocaleMeta?.nativeName}</span>
                <span className="sm:hidden font-mono">{currentLocaleMeta?.shortLabel}</span>
                <ChevronDown
                  className={cn(
                    'w-4 h-4 text-slate-400 transition-transform',
                    langMenuOpen && 'rotate-180'
                  )}
                />
              </button>

              {langMenuOpen && (
                <div
                  role="listbox"
                  className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1.5 z-50"
                >
                  <div className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 mb-1">
                    {t('app.languageSwitcher')}
                  </div>
                  {locales.map((item) => {
                    const isSelected = locale === item.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          setLocale(item.code);
                          setLangMenuOpen(false);
                        }}
                        className={cn(
                          'w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-sm transition-colors',
                          isSelected
                            ? 'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 font-semibold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 text-center text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {item.shortLabel}
                          </span>
                          <span className="truncate">{item.nativeName}</span>
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-indigo-500 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Dark / Light theme toggle */}
            <button
              type="button"
              data-testid="theme-toggle"
              onClick={toggleTheme}
              title={`${t('app.theme')}: ${theme === 'dark' ? t('app.themeDark') : t('app.themeLight')}`}
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={t('app.theme')}
            >
              {theme === 'dark' ? (
                <Sun className="w-5 h-5 text-amber-400" />
              ) : (
                <Moon className="w-5 h-5 text-indigo-600" />
              )}
            </button>
          </div>
        </header>

        {/* Spacious Scrollable Content View */}
        <main className="flex-1 overflow-y-auto p-5 sm:p-7">
          <div className="max-w-[1600px] mx-auto">{children}</div>
        </main>
      </div>

      {/* Quick Commit Modal */}
      <Modal
        open={vcsCommitOpen}
        onClose={() => setVcsCommitOpen(false)}
        title={t('vcs.commitChanges')}
        subtitle={activeProblemId ? `Problem #${activeProblemId}` : undefined}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setVcsCommitOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="quick-vcs-commit-form"
              disabled={modalBusy}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
            >
              {modalBusy ? t('common.saving') : t('vcs.commitChanges')}
            </button>
          </>
        }
      >
        <form id="quick-vcs-commit-form" onSubmit={handleCommit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5 text-slate-800 dark:text-slate-200">
              {t('vcs.commitMessage')}
            </label>
            <textarea
              rows={3}
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder={t('vcs.commitMessagePlaceholder')}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={minorChanges}
              onChange={(e) => setMinorChanges(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
            />
            <span>{t('vcs.minorChanges')}</span>
          </label>
        </form>
      </Modal>

      {/* Quick Discard Modal */}
      <Modal
        open={vcsDiscardOpen}
        onClose={() => setVcsDiscardOpen(false)}
        title={t('vcs.discardWorkingCopy')}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setVcsDiscardOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={modalBusy}
              onClick={() => void handleDiscard()}
              className="px-4 py-2 text-sm font-semibold rounded-xl bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
            >
              {t('vcs.discardWorkingCopy')}
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {t('vcs.discardConfirm', { problemId: activeProblemId ?? '' })}
        </p>
      </Modal>

      {/* In-App Software Update Modal */}
      <Modal
        open={updateModalOpen}
        onClose={() => setUpdateModalOpen(false)}
        title={t.raw('updater.title')}
        subtitle={
          updateState.isPortable !== undefined
            ? updateState.isPortable
              ? t.raw('updater.portableMode')
              : t.raw('updater.installerMode')
            : undefined
        }
        size="md"
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() =>
                void api.openExternal(
                  updateState.releaseUrl || 'https://github.com/DangMinhSang/pyp/releases/latest'
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <ExternalLink className="w-4 h-4 text-indigo-500" />
              <span>{t.raw('updater.viewOnGithub')}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={
                  updateState.status === 'checking' ||
                  updateState.status === 'downloading' ||
                  updateState.status === 'installing'
                }
                onClick={() => void checkForUpdates()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw
                  className={cn('w-4 h-4', updateState.status === 'checking' && 'animate-spin')}
                />
                <span>{t.raw('updater.checkForUpdates')}</span>
              </button>

              {updateState.status === 'available' && (
                <button
                  type="button"
                  onClick={() => void downloadUpdate()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  <span>{t.raw('updater.downloadNow')}</span>
                </button>
              )}

              {updateState.status === 'downloaded' && (
                <button
                  type="button"
                  onClick={() => void installUpdate()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm"
                >
                  <ArrowUpCircle className="w-4 h-4" />
                  <span>{t.raw('updater.installAndRestart')}</span>
                </button>
              )}
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Version Transition Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
            <div className="flex items-center gap-2.5">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.raw('updater.currentVersion')}
                </div>
                <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
                  v{updateState.currentVersion || appVersion}
                </div>
              </div>
              {updateState.latestVersion &&
                updateState.latestVersion !== (updateState.currentVersion || appVersion) && (
                  <>
                    <ArrowRight className="w-4 h-4 text-indigo-500 mx-1" />
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {t.raw('updater.latestVersion')}
                      </div>
                      <div className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400">
                        v{updateState.latestVersion}
                      </div>
                    </div>
                  </>
                )}
            </div>

            {updateState.assetName && (
              <Badge tone="indigo" className="font-mono">
                {updateState.assetName}
                {updateState.assetSize ? ` (${formatBytes(updateState.assetSize)})` : ''}
              </Badge>
            )}
          </div>

          {/* Live Status Banner */}
          {updateState.status === 'checking' && (
            <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50 dark:bg-indigo-500/10 flex items-center gap-3 text-sm text-indigo-800 dark:text-indigo-200">
              <DualRingSpinner size="sm" />
              <span className="font-medium">{t.raw('updater.checking')}</span>
            </div>
          )}

          {updateState.status === 'up-to-date' && (
            <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/10 flex items-center gap-3 text-sm text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
              <span className="font-medium">
                {t.raw('updater.upToDate', {
                  version: updateState.currentVersion || appVersion,
                })}
              </span>
            </div>
          )}

          {updateState.status === 'available' && (
            <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50 dark:bg-indigo-500/10 flex items-center gap-3 text-sm text-indigo-800 dark:text-indigo-200">
              <ArrowUpCircle className="w-5 h-5 text-indigo-500 shrink-0" />
              <span className="font-semibold">
                {t.raw('updater.available', { version: updateState.latestVersion || '' })}
              </span>
            </div>
          )}

          {updateState.status === 'downloading' && (
            <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50 dark:bg-indigo-500/10 space-y-2.5">
              <div className="flex items-center justify-between text-sm font-semibold text-indigo-800 dark:text-indigo-200">
                <span className="inline-flex items-center gap-2">
                  <DualRingSpinner size="sm" />
                  <span>
                    {t.raw('updater.downloading', {
                      percent: Math.round(updateState.progress?.percent ?? 0),
                    })}
                  </span>
                </span>
                {updateState.progress?.bytesPerSecond ? (
                  <span className="font-mono text-xs">
                    {formatBytes(updateState.progress.bytesPerSecond)}/s
                  </span>
                ) : null}
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-200"
                  style={{ width: `${Math.min(100, Math.round(updateState.progress?.percent ?? 0))}%` }}
                />
              </div>
              {updateState.progress && (
                <div className="text-xs font-mono text-slate-600 dark:text-slate-300">
                  {formatBytes(updateState.progress.transferred)} /{' '}
                  {formatBytes(updateState.progress.total)}
                </div>
              )}
            </div>
          )}

          {updateState.status === 'downloaded' && (
            <div className="p-4 rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 flex items-center gap-3 text-sm text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
              <span className="font-semibold">
                {t.raw('updater.downloaded', { version: updateState.latestVersion || '' })}
              </span>
            </div>
          )}

          {updateState.status === 'installing' && (
            <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50 dark:bg-indigo-500/10 flex items-center gap-3 text-sm text-indigo-800 dark:text-indigo-200">
              <DualRingSpinner size="sm" />
              <span className="font-medium">{t.raw('updater.installing')}</span>
            </div>
          )}

          {updateState.status === 'error' && updateState.error && (
            <div className="p-4 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/15 flex items-start gap-3 text-sm text-rose-800 dark:text-rose-200">
              <XCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <span className="break-words">
                {t.raw('updater.checkFailed', { error: updateState.error })}
              </span>
            </div>
          )}

          {/* Release Notes */}
          {updateState.releaseNotes && (
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t.raw('updater.releaseNotes')}
                {updateState.releaseName ? ` · ${updateState.releaseName}` : ''}
              </div>
              <pre className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-sans leading-relaxed whitespace-pre-wrap max-h-56 overflow-y-auto text-slate-800 dark:text-slate-200">
                {updateState.releaseNotes}
              </pre>
            </div>
          )}
        </div>
      </Modal>

      <ToastContainer />
    </div>
  );
}
