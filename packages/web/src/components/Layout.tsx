import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowRight, ArrowUpCircle, CheckCircle2, ChevronLeft, ChevronRight, Code2, Download,
  ExternalLink, FileCode2, FileText, FolderGit2, GitCommitHorizontal, GitPullRequestArrow,
  Info, LayoutGrid, ListChecks, Menu, Moon, Package, RefreshCw, RotateCcw, Settings,
  Square, Sun, X,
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
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', labelKey: 'nav.problems', icon: LayoutGrid, group: 'main' },
  { id: 'workspace', labelKey: 'nav.workspace', icon: FolderGit2, group: 'main' },
  { id: 'statements', labelKey: 'nav.statements', icon: FileText, group: 'problem' },
  { id: 'info', labelKey: 'nav.info', icon: Info, group: 'problem' },
  { id: 'files', labelKey: 'nav.judge', icon: FileCode2, group: 'problem' },
  { id: 'solutions', labelKey: 'nav.solutions', icon: Code2, group: 'problem' },
  { id: 'tests', labelKey: 'nav.tests', icon: ListChecks, group: 'problem' },
  { id: 'packages', labelKey: 'nav.packages', icon: Package, group: 'problem' },
  { id: 'settings', labelKey: 'nav.settings', icon: Settings, group: 'tools' },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    isDesktop, appVersion, theme, toggleTheme, activeTab, setActiveTab, activeProfile,
    activeProblem, activeProblemId, activeProblemBundle, selectProblem, problemsLoading,
    problemPrefetchState, prefetchProblem, prefetchAllState, cancelPrefetchAll, isFetchingAny,
    updateState, updateModalOpen, setUpdateModalOpen, checkForUpdates, downloadUpdate, installUpdate,
    toast, vcsCommitOpen, setVcsCommitOpen, vcsDiscardOpen, setVcsDiscardOpen, quickUpdateWorkingCopy, vcsBusy,
  } = useApp();
  const { locale, setLocale, locales, t } = useI18n();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickIdEditing, setQuickIdEditing] = useState(false);
  const [quickIdValue, setQuickIdValue] = useState('');
  const [commitMessage, setCommitMessage] = useState('');
  const [minorChanges, setMinorChanges] = useState(false);
  const [modalBusy, setModalBusy] = useState(false);
  const scopeRef = useRef(0);
  const modalBusyRef = useRef(false);
  const mobileMenuRef = useRef<HTMLElement>(null);
  const compact = collapsed && !mobileMenuOpen;
  const activeNavTab = activeTab === 'playground' ? 'settings' : activeTab;
  const activeNavItem = NAV_ITEMS.find((item) => item.id === activeNavTab);
  const fetchingProblem = problemPrefetchState?.loading && problemPrefetchState.problemId === activeProblemId;
  const updateBusy = ['checking', 'downloading', 'installing'].includes(updateState.status);
  const updateVisible = ['available', 'downloading', 'downloaded', 'installing'].includes(updateState.status);
  const downloadPercent = Math.max(0, Math.min(100, Math.round(updateState.progress?.percent ?? 0)));
  const fetchLabel = prefetchAllState.running
    ? t('problems.prefetchingAll', { done: prefetchAllState.done, total: prefetchAllState.total })
    : problemPrefetchState?.loading
      ? t('problems.fetchingProblem', { id: problemPrefetchState.problemId, loaded: problemPrefetchState.loadedCount, total: problemPrefetchState.totalCount })
      : t('problems.fetchingList');

  useLayoutEffect(() => {
    scopeRef.current += 1;
    modalBusyRef.current = false;
    setModalBusy(false);
    setCommitMessage('');
    setMinorChanges(false);
    setQuickIdEditing(false);
    setVcsCommitOpen(false);
    setVcsDiscardOpen(false);
    return () => { scopeRef.current += 1; };
  }, [activeProfile, activeProblemId, setVcsCommitOpen, setVcsDiscardOpen]);

  useLayoutEffect(() => {
    if (!mobileMenuOpen) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    mobileMenuRef.current?.querySelector<HTMLButtonElement>('[data-mobile-close]')?.focus();
    const desktopQuery = window.matchMedia('(min-width: 1024px)');
    const closeOnDesktop = () => { if (desktopQuery.matches) setMobileMenuOpen(false); };
    closeOnDesktop();
    desktopQuery.addEventListener('change', closeOnDesktop);
    return () => {
      desktopQuery.removeEventListener('change', closeOnDesktop);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [mobileMenuOpen]);

  const handleMobileMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setMobileMenuOpen(false);
    }
    if (event.key !== 'Tab' || !mobileMenuRef.current) return;
    const targets = Array.from(mobileMenuRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)'))
      .filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0);
    const first = targets[0];
    const last = targets.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  const handleQuickIdSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const id = Number(quickIdValue.trim());
    if (Number.isSafeInteger(id) && id > 0) {
      selectProblem(id);
      setQuickIdEditing(false);
    }
  };

  const handleCommit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeProblemId || !activeProfile || modalBusyRef.current) return;
    const scope = scopeRef.current;
    const isCurrent = () => scopeRef.current === scope;
    modalBusyRef.current = true;
    setModalBusy(true);
    try {
      await api.callPolygon('problem.commitChanges', {
        problemId: activeProblemId, message: commitMessage.trim() || undefined, minorChanges,
      }, activeProfile);
      if (!isCurrent()) return;
      toast.success(t('vcs.committed'));
      setCommitMessage('');
      setMinorChanges(false);
      setVcsCommitOpen(false);
      void prefetchProblem(activeProblemId, { force: true, silent: true });
    } catch (error) {
      if (isCurrent()) toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      if (isCurrent()) { modalBusyRef.current = false; setModalBusy(false); }
    }
  };

  const handleDiscard = async () => {
    if (!activeProblemId || !activeProfile || modalBusyRef.current) return;
    const scope = scopeRef.current;
    const isCurrent = () => scopeRef.current === scope;
    modalBusyRef.current = true;
    setModalBusy(true);
    try {
      await api.callPolygon('problem.discardWorkingCopy', { problemId: activeProblemId }, activeProfile);
      if (!isCurrent()) return;
      toast.success(t('vcs.discarded'));
      setVcsDiscardOpen(false);
      void prefetchProblem(activeProblemId, { force: true, silent: true });
    } catch (error) {
      if (isCurrent()) toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      if (isCurrent()) { modalBusyRef.current = false; setModalBusy(false); }
    }
  };

  const renderNavGroup = (group: NavItem['group'], title?: string) => <div className="app-nav-group">
    {!compact && title && <div className="app-nav-label">{title}</div>}
    {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
      const Icon = item.icon;
      return <button key={item.id} type="button" data-nav={item.id} data-tab={item.id}
        onClick={() => { setActiveTab(item.id); setMobileMenuOpen(false); }}
        aria-label={t(item.labelKey)} aria-current={activeNavTab === item.id ? 'page' : undefined}
        title={compact ? t(item.labelKey) : undefined} className={cn('app-nav-item', compact && 'justify-center px-0')}>
        <Icon className="h-4 w-4 shrink-0" />{!compact && <span className="truncate">{t(item.labelKey)}</span>}
      </button>;
    })}
  </div>;

  const renderSidebar = (mobile = false) => <>
    <div className={cn('app-sidebar-header', compact && 'justify-center px-1')}>
      {!compact && <button type="button" onClick={() => { setActiveTab('dashboard'); setMobileMenuOpen(false); }} className="text-left text-sm font-semibold tracking-[0.06em]">{t('app.shortTitle')}</button>}
      <button type="button" onClick={() => setCollapsed((value) => !value)} className="btn btn-ghost btn-icon btn-sm hidden lg:inline-flex"
        title={t('nav.workspaceGroup')} aria-label={t('nav.workspaceGroup')} aria-expanded={!collapsed}>
        {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
      </button>
      <button type="button" data-mobile-close onClick={() => setMobileMenuOpen(false)} className="btn btn-ghost btn-icon btn-sm lg:hidden" aria-label={t('common.close')}><X className="h-4 w-4" /></button>
    </div>
    {!compact && <div className="border-b border-[var(--border)] px-3 py-3">
      {quickIdEditing ? <form onSubmit={handleQuickIdSubmit} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setQuickIdEditing(false); } }}>
        <label htmlFor={mobile ? 'mobile-problem-id' : 'sidebar-problem-id'} className="text-muted mb-2 block text-xs">{t('problems.openById')}</label>
        <div className="flex items-center gap-1"><input id={mobile ? 'mobile-problem-id' : 'sidebar-problem-id'} type="number" min={1} step={1} required autoFocus value={quickIdValue}
          onChange={(event) => setQuickIdValue(event.target.value)} placeholder="123456" className="input h-7 font-mono" />
          <button type="submit" className="btn btn-primary btn-icon btn-sm" aria-label={t('problems.openProblem')}><ArrowRight className="h-4 w-4" /></button>
          <button type="button" onClick={() => setQuickIdEditing(false)} className="btn btn-ghost btn-icon btn-sm" aria-label={t('common.cancel')}><X className="h-3.5 w-3.5" /></button></div>
      </form> : <button type="button" onClick={() => { setQuickIdValue(activeProblemId ? String(activeProblemId) : ''); setQuickIdEditing(true); }} className="block w-full min-w-0 text-left">
        <span className="text-muted flex items-center justify-between gap-2 text-xs"><span>{t('problems.currentProblem')}</span>
          {fetchingProblem ? <DualRingSpinner size="sm" /> : activeProblem?.modified ? <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title={t('problems.modified')} />
            : activeProblemBundle ? <span title={t('problems.cachedReady')} className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> : null}</span>
        <span className="mt-1.5 block truncate text-sm font-medium" title={activeProblem?.name}>
          {activeProblemId ? <><span className="font-mono">#{activeProblemId}</span>{activeProblem?.name ? ` ${activeProblem.name}` : ''}</> : t('problems.openById')}
        </span>
        {fetchingProblem && <span className="text-muted mt-1 block font-mono text-xs tabular-nums">{problemPrefetchState.loadedCount} / {problemPrefetchState.totalCount}</span>}
      </button>}
    </div>}
    <nav className="min-h-0 flex-1 overflow-y-auto py-3" aria-label={t('app.title')}>
      {renderNavGroup('main')}
      {renderNavGroup('problem', activeProblemId ? `#${activeProblemId}` : t('problems.currentProblem'))}
      {renderNavGroup('tools', t('nav.toolsGroup'))}
    </nav>
  </>;

  return (
    <div className="app-shell" data-theme={theme}>
      <div className="app-workspace">
        <aside aria-hidden={mobileMenuOpen || undefined} className={cn('app-sidebar hidden lg:flex', collapsed ? 'w-12' : 'w-[216px]')}>{renderSidebar()}</aside>
        {mobileMenuOpen && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onKeyDown={handleMobileMenuKeyDown} onMouseDown={(event) => { if (event.target === event.currentTarget) setMobileMenuOpen(false); }}>
          <aside ref={mobileMenuRef} role="dialog" aria-modal="true" aria-label={t('nav.workspaceGroup')} id="mobile-navigation" className="app-sidebar h-full w-[240px]">{renderSidebar(true)}</aside>
        </div>}
        <div aria-hidden={mobileMenuOpen || undefined} className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="app-header">
            <div className="flex min-w-0 items-center gap-2">
              <button type="button" onClick={() => setMobileMenuOpen(true)} className="btn btn-ghost btn-icon btn-sm lg:hidden" aria-label={t('nav.workspaceGroup')} aria-expanded={mobileMenuOpen} aria-controls="mobile-navigation"><Menu className="h-4 w-4" /></button>
              <span className="text-muted truncate text-sm">{activeNavItem ? t(activeNavItem.labelKey) : t('app.title')}</span>
              {activeProblemId && <div className="hidden min-w-0 items-center gap-1 sm:flex">
                <ChevronRight className="text-muted mx-1 h-3 w-3 shrink-0" />
                <span className="max-w-[180px] truncate text-sm" title={activeProblem?.name}><span className="font-mono">#{activeProblemId}</span>{activeProblem?.name ? ` ${activeProblem.name}` : ''}</span>
                <button type="button" disabled={Boolean(fetchingProblem) || !activeProfile} onClick={() => void prefetchProblem(activeProblemId, { force: true })}
                  title={t('problems.refreshProblem')} aria-label={t('problems.refreshProblem')} className="btn btn-ghost btn-icon btn-sm">
                  <RefreshCw className={cn('h-3.5 w-3.5', fetchingProblem && 'animate-spin')} /></button>
              </div>}
              {activeProblemId && <div className="ml-1 hidden items-center gap-0.5 border-l border-[var(--border)] pl-2 md:flex">
                <button type="button" disabled={vcsBusy || modalBusy || !activeProfile} onClick={() => void quickUpdateWorkingCopy()} title={t('vcs.updateWorkingCopy')} aria-label={t('vcs.updateWorkingCopy')} className="btn btn-ghost btn-sm">
                  <GitPullRequestArrow className="h-3.5 w-3.5" /><span className="hidden xl:inline">{t('vcs.shortUpdate')}</span></button>
                <button type="button" disabled={vcsBusy || modalBusy || !activeProfile} onClick={() => setVcsCommitOpen(true)} title={t('vcs.commitChanges')} aria-label={t('vcs.commitChanges')} className="btn btn-ghost btn-sm">
                  <GitCommitHorizontal className="h-3.5 w-3.5" /><span className="hidden xl:inline">{t('vcs.shortCommit')}</span></button>
                <button type="button" disabled={vcsBusy || modalBusy || !activeProfile} onClick={() => setVcsDiscardOpen(true)} title={t('vcs.discardWorkingCopy')} className="btn btn-ghost btn-icon btn-sm" aria-label={t('vcs.discardWorkingCopy')}><RotateCcw className="h-3.5 w-3.5" /></button>
              </div>}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {updateVisible && <button type="button" onClick={() => setUpdateModalOpen(true)} className="btn btn-ghost btn-sm text-accent" title={t('updater.title')} aria-label={t('updater.title')}>
                {updateState.status === 'downloading' || updateState.status === 'installing' ? <DualRingSpinner size="sm" /> : <ArrowUpCircle className="h-4 w-4" />}
                <span className="hidden lg:inline">{updateState.status === 'downloading' ? `${downloadPercent}%` : updateState.status === 'downloaded'
                  ? t('updater.installAndRestart') : updateState.status === 'installing' ? t('updater.installing') : t('updater.badgeAvailable', { version: updateState.latestVersion || '' })}</span>
              </button>}
              <button type="button" onClick={() => setActiveTab('settings')} className="btn btn-ghost btn-sm" title={t('auth.activeProfile')} aria-label={`${t('auth.activeProfile')}: ${activeProfile || t('app.disconnected')}`}>
                <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', activeProfile ? 'bg-emerald-500' : 'bg-amber-500')} />
                <span className="hidden max-w-[110px] truncate text-sm sm:inline">{activeProfile || t('app.disconnected')}</span>
              </button>
              <select value={locale} onChange={(event) => setLocale(event.target.value as typeof locale)} aria-label={t('app.languageSwitcher')} className="select language-select">
                {locales.map((item) => <option key={item.code} value={item.code}>{item.nativeName}</option>)}
              </select>
              <button type="button" data-testid="theme-toggle" onClick={toggleTheme} className="btn btn-ghost btn-icon btn-sm"
                title={`${t('app.theme')}: ${theme === 'dark' ? t('app.themeDark') : t('app.themeLight')}`} aria-label={t('desktop.toggleTheme')}>
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </header>
          <main id="main-content" className="app-main"><div className="mx-auto min-w-0 max-w-[1680px]">{children}</div></main>
        </div>
      </div>

      <footer className="app-statusbar">
        <div className="flex h-full min-w-0 items-center gap-3">
          <span className="hidden shrink-0 sm:inline">{isDesktop ? t('desktop.appMode') : t('app.localServer')}</span>
          {isFetchingAny || problemsLoading ? <div role="status" aria-live="polite" className="flex h-full min-w-0 items-center gap-2">
            <DualRingSpinner size="sm" /><span className="truncate" title={fetchLabel}>{fetchLabel}</span>
            {prefetchAllState.running && <button type="button" onClick={cancelPrefetchAll} className="status-action shrink-0" title={t('problems.prefetchStop')} aria-label={t('problems.prefetchStop')}><Square className="h-3 w-3" /></button>}
          </div> : activeProblemBundle ? <span className="truncate">{t('common.instantCache')}</span>
            : <span className="truncate">{activeProfile ? t('app.connected') : t('app.disconnected')}</span>}
        </div>
        <div className="flex h-full shrink-0 items-center gap-3">
          {activeProblemId && <span className="hidden font-mono tabular-nums sm:inline">#{activeProblemId}{activeProblem?.revision !== undefined ? ` · r${activeProblem.revision}` : ''}</span>}
          <button type="button" onClick={() => setUpdateModalOpen(true)} className="status-action font-mono tabular-nums" title={t('updater.checkForUpdates')}>
            {updateVisible && <ArrowUpCircle className="h-3 w-3 text-accent" />}v{updateState.currentVersion || appVersion}
          </button>
        </div>
      </footer>

      <Modal open={vcsCommitOpen} onClose={() => { if (!modalBusy) setVcsCommitOpen(false); }} title={t('vcs.commitChanges')}
        subtitle={activeProblemId ? `#${activeProblemId} ${activeProblem?.name || ''}` : undefined} size="sm"
        footer={<><button type="button" disabled={modalBusy} onClick={() => setVcsCommitOpen(false)} className="btn">{t('common.cancel')}</button>
          <button type="submit" form="quick-vcs-commit-form" disabled={modalBusy || !activeProfile} className="btn btn-primary">
            {modalBusy && <DualRingSpinner size="sm" />}{modalBusy ? t('common.saving') : t('vcs.commitChanges')}</button></>}>
        <form id="quick-vcs-commit-form" onSubmit={handleCommit} className="space-y-4">
          <div><label htmlFor="quick-commit-message" className="field-label">{t('vcs.commitMessage')}</label>
            <textarea id="quick-commit-message" rows={3} disabled={modalBusy} value={commitMessage} onChange={(event) => setCommitMessage(event.target.value)}
              placeholder={t('vcs.commitMessagePlaceholder')} className="textarea" /></div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" disabled={modalBusy} checked={minorChanges} onChange={(event) => setMinorChanges(event.target.checked)} className="mt-1 h-3.5 w-3.5 shrink-0" />{t('vcs.minorChanges')}</label>
        </form>
      </Modal>

      <Modal open={vcsDiscardOpen} onClose={() => { if (!modalBusy) setVcsDiscardOpen(false); }} title={t('vcs.discardWorkingCopy')} size="sm"
        footer={<><button type="button" data-autofocus disabled={modalBusy} onClick={() => setVcsDiscardOpen(false)} className="btn">{t('common.cancel')}</button>
          <button type="button" disabled={modalBusy || !activeProfile} onClick={() => void handleDiscard()} className="btn btn-danger">
            {modalBusy && <DualRingSpinner size="sm" />}{t('vcs.discardWorkingCopy')}</button></>}>
        <p>{t('vcs.discardConfirm', { problemId: activeProblemId ?? '' })}</p>
      </Modal>

      <Modal open={updateModalOpen} onClose={() => setUpdateModalOpen(false)} title={t('updater.title')}
        subtitle={updateState.isPortable === undefined ? undefined : updateState.isPortable ? t('updater.portableMode') : t('updater.installerMode')} size="md"
        footer={<div className="flex w-full flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={() => void api.openExternal(updateState.releaseUrl || 'https://github.com/DangMinhSang/pyp/releases/latest')} className="btn btn-ghost btn-sm">
            <ExternalLink className="h-3.5 w-3.5" />{t('updater.viewOnGithub')}</button>
          <div className="toolbar"><button type="button" disabled={updateBusy} onClick={() => void checkForUpdates()} className="btn">
            <RefreshCw className={cn('h-4 w-4', updateState.status === 'checking' && 'animate-spin')} />{t('updater.checkForUpdates')}</button>
            {updateState.status === 'available' && <button type="button" onClick={() => void downloadUpdate()} className="btn btn-primary"><Download className="h-4 w-4" />{t('updater.downloadNow')}</button>}
            {updateState.status === 'downloaded' && <button type="button" onClick={() => void installUpdate()} className="btn btn-primary">{t('updater.installAndRestart')}</button>}
          </div>
        </div>}>
        <div className="space-y-4">
          <dl className="flex flex-wrap items-center gap-5 border-b border-[var(--border)] pb-4">
            <div><dt className="text-muted text-xs">{t('updater.currentVersion')}</dt><dd className="mt-1 font-mono text-base">v{updateState.currentVersion || appVersion}</dd></div>
            {updateState.latestVersion && updateState.latestVersion !== (updateState.currentVersion || appVersion) && <><ArrowRight className="text-muted h-4 w-4" />
              <div><dt className="text-muted text-xs">{t('updater.latestVersion')}</dt><dd className="text-accent mt-1 font-mono text-base">v{updateState.latestVersion}</dd></div></>}
          </dl>
          {updateState.assetName && <div className="text-muted break-all font-mono text-xs">{updateState.assetName}{updateState.assetSize ? ` (${formatBytes(updateState.assetSize)})` : ''}</div>}
          {updateState.status === 'checking' && <p role="status" className="text-muted flex items-center gap-2"><DualRingSpinner size="sm" />{t('updater.checking')}</p>}
          {updateState.status === 'up-to-date' && <p role="status" className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-500" />{t('updater.upToDate', { version: updateState.currentVersion || appVersion })}</p>}
          {updateState.status === 'available' && <p className="text-accent">{t('updater.available', { version: updateState.latestVersion || '' })}</p>}
          {updateState.status === 'downloading' && <div role="status" className="space-y-3">
            <div className="flex items-center justify-between gap-2"><span className="inline-flex items-center gap-2"><DualRingSpinner size="sm" />{t('updater.downloading', { percent: downloadPercent })}</span>
              {updateState.progress?.bytesPerSecond ? <span className="text-muted whitespace-nowrap font-mono text-xs">{formatBytes(updateState.progress.bytesPerSecond)}/s</span> : null}</div>
            <div role="progressbar" aria-label={t('updater.downloadNow')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={downloadPercent} className="progress-track">
              <div className="progress-fill" style={{ width: `${downloadPercent}%` }} /></div>
            {updateState.progress && <p className="text-muted font-mono text-xs tabular-nums">{formatBytes(updateState.progress.transferred)} / {formatBytes(updateState.progress.total)}</p>}
          </div>}
          {updateState.status === 'downloaded' && <p className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-500" />{t('updater.downloaded', { version: updateState.latestVersion || '' })}</p>}
          {updateState.status === 'installing' && <p role="status" className="flex items-center gap-2"><DualRingSpinner size="sm" />{t('updater.installing')}</p>}
          {updateState.status === 'error' && updateState.error && <p role="alert" className="break-words text-rose-700 dark:text-rose-400">{t('updater.checkFailed', { error: updateState.error })}</p>}
          {updateState.releaseNotes && <div><h3 className="mb-2 text-sm font-medium">{t('updater.releaseNotes')}{updateState.releaseName ? ` · ${updateState.releaseName}` : ''}</h3>
            <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words border-t border-[var(--border)] pt-3 font-sans text-sm leading-6 text-muted">{updateState.releaseNotes}</pre></div>}
        </div>
      </Modal>
      <ToastContainer />
    </div>
  );
}
