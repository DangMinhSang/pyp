import React, { useState } from 'react';
import {
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  FileCode2,
  FileText,
  FolderGit2,
  GitCommitHorizontal,
  GitPullRequestArrow,
  Info,
  KeyRound,
  LayoutGrid,
  ListChecks,
  Menu,
  Monitor,
  Moon,
  Package,
  RotateCcw,
  Server,
  Settings,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import type { ActiveTab } from '../types/polygon';
import { Modal } from './Modal';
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
    selectProblem,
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

  // Quick VCS modals state
  const [commitMessage, setCommitMessage] = useState('');
  const [minorChanges, setMinorChanges] = useState(false);
  const [modalBusy, setModalBusy] = useState(false);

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
      <div className="mb-3">
        {!collapsed && title && (
          <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
            {title}
          </div>
        )}
        <div className="space-y-0.5 px-2">
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                title={collapsed ? t(item.labelKey) : undefined}
                className={cn(
                  'w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors',
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-200/70 dark:hover:bg-zinc-800/80 hover:text-slate-900 dark:hover:text-zinc-100'
                )}
              >
                <Icon className={cn('w-4 h-4 shrink-0', active ? 'text-white' : '')} />
                {!collapsed && <span className="truncate flex-1 text-left">{t(item.labelKey)}</span>}
                {!collapsed && item.needsProblem && activeProblemId && !active && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500/70 shrink-0" />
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
      {/* Brand */}
      <div className="h-14 px-3 flex items-center justify-between border-b border-slate-200 dark:border-zinc-800 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="flex items-center gap-2.5 min-w-0 text-left"
        >
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-emerald-500 flex items-center justify-center text-white font-bold text-xs shadow-sm shrink-0">
            <Box className="w-4 h-4" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-zinc-100 leading-tight truncate">
                {t('app.shortTitle')}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate">
                Push Your Problem
              </div>
            </div>
          )}
        </button>

        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:inline-flex p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-200/70 dark:hover:bg-zinc-800"
          aria-label="Toggle sidebar"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-3">
        {renderNavGroup('main')}
        {renderNavGroup(
          'problem',
          activeProblemId ? `#${activeProblemId}` : t('problems.currentProblem')
        )}
        {renderNavGroup('tools', 'Tools')}
      </nav>

      {/* Footer status */}
      <div className="px-3 py-2.5 border-t border-slate-200 dark:border-zinc-800 text-[11px] text-slate-500 dark:text-zinc-400 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {isDesktop ? (
            <Monitor className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          ) : (
            <Server className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          )}
          {!collapsed && (
            <span className="truncate font-medium">
              {isDesktop ? t('desktop.appMode') : 'Local Server'}
            </span>
          )}
        </div>
        {!collapsed && <span className="font-mono text-[10px] opacity-70">v{appVersion}</span>}
      </div>
    </div>
  );

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col border-r border-slate-200 dark:border-zinc-800 bg-slate-100/70 dark:bg-zinc-900/70 transition-all duration-150 shrink-0',
          collapsed ? 'w-16' : 'w-56'
        )}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-black/50"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-60 h-full bg-white dark:bg-zinc-900 border-r border-slate-200 dark:border-zinc-800 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header Bar */}
        <header className="h-14 px-3 sm:px-4 border-b border-slate-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900/90 backdrop-blur flex items-center justify-between gap-2 shrink-0">
          {/* Left: Mobile menu + Active Problem + VCS quick actions */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
              aria-label="Menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Active Problem selector / badge */}
            {quickIdEditing ? (
              <form onSubmit={handleQuickIdSubmit} className="flex items-center gap-1">
                <input
                  type="number"
                  autoFocus
                  value={quickIdValue}
                  onChange={(e) => setQuickIdValue(e.target.value)}
                  placeholder="Problem ID"
                  className="w-28 px-2 py-1 text-xs font-mono rounded-md border border-indigo-500 bg-white dark:bg-zinc-950 focus:outline-none"
                />
                <button
                  type="submit"
                  className="p-1 rounded-md bg-indigo-600 text-white hover:bg-indigo-500"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setQuickIdEditing(false)}
                  className="p-1 rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setQuickIdValue(activeProblemId ? String(activeProblemId) : '');
                  setQuickIdEditing(true);
                }}
                title={t('problems.openById')}
                className={cn(
                  'inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs transition-colors max-w-[240px] sm:max-w-[320px]',
                  activeProblemId
                    ? 'border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/15'
                    : 'border-dashed border-slate-300 dark:border-zinc-700 text-slate-500 dark:text-zinc-400 hover:border-indigo-400'
                )}
              >
                <span className="font-mono font-bold shrink-0">
                  {activeProblemId ? `#${activeProblemId}` : '#—'}
                </span>
                <span className="truncate font-medium">
                  {activeProblem?.name ||
                    (activeProblemId ? t('problems.currentProblem') : t('problems.openById'))}
                </span>
                {activeProblem?.modified && (
                  <span
                    className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
                    title={t('problems.modified')}
                  />
                )}
              </button>
            )}

            {/* Quick Working Copy VCS actions */}
            {activeProblemId && (
              <div className="hidden md:flex items-center gap-1 pl-1 border-l border-slate-200 dark:border-zinc-800">
                <button
                  type="button"
                  disabled={vcsBusy}
                  onClick={() => void quickUpdateWorkingCopy()}
                  title={t('vcs.updateWorkingCopy')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-50"
                >
                  <GitPullRequestArrow className="w-3.5 h-3.5 text-sky-500" />
                  <span className="hidden xl:inline">Update</span>
                </button>
                <button
                  type="button"
                  disabled={vcsBusy}
                  onClick={() => setVcsCommitOpen(true)}
                  title={t('vcs.commitChanges')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-50"
                >
                  <GitCommitHorizontal className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Commit</span>
                </button>
                <button
                  type="button"
                  disabled={vcsBusy}
                  onClick={() => setVcsDiscardOpen(true)}
                  title={t('vcs.discardWorkingCopy')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Discard</span>
                </button>
              </div>
            )}
          </div>

          {/* Right: Active Profile Pill + Language Switcher + Dark/Light Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Active Profile indicator */}
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors',
                activeProfile
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15'
              )}
              title={t('auth.activeProfile')}
            >
              <span
                className={cn(
                  'w-2 h-2 rounded-full',
                  activeProfile ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
                )}
              />
              <KeyRound className="w-3 h-3 hidden sm:block" />
              <span className="max-w-[110px] truncate">
                {activeProfile || t('app.disconnected')}
              </span>
            </button>

            {/* Instant UI Language Switcher (VI | EN | ZH | JA | RU) */}
            <div
              className="flex items-center rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-100/80 dark:bg-zinc-950 p-0.5"
              role="group"
              aria-label={t('app.languageSwitcher')}
            >
              {locales.map((item) => {
                const isSelected = locale === item.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setLocale(item.code)}
                    title={`${item.nativeName} (${item.englishName})`}
                    className={cn(
                      'px-1.5 sm:px-2 py-1 text-[11px] font-semibold rounded-md transition-colors',
                      isSelected
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100'
                    )}
                  >
                    {item.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Dark / Light theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title={`${t('app.theme')}: ${theme === 'dark' ? t('app.themeDark') : t('app.themeLight')}`}
              className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
              aria-label={t('app.theme')}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-600" />
              )}
            </button>
          </div>
        </header>

        {/* Scrollable Content View */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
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
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="quick-vcs-commit-form"
              disabled={modalBusy}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
            >
              {modalBusy ? t('common.saving') : t('vcs.commitChanges')}
            </button>
          </>
        }
      >
        <form id="quick-vcs-commit-form" onSubmit={handleCommit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">{t('vcs.commitMessage')}</label>
            <textarea
              rows={3}
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder={t('vcs.commitMessagePlaceholder')}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={minorChanges}
              onChange={(e) => setMinorChanges(e.target.checked)}
              className="rounded border-slate-300 dark:border-zinc-700 text-indigo-600 focus:ring-indigo-500"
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
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={modalBusy}
              onClick={() => void handleDiscard()}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
            >
              {t('vcs.discardWorkingCopy')}
            </button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
          {t('vcs.discardConfirm', { problemId: activeProblemId ?? '' })}
        </p>
      </Modal>

      <ToastContainer />
    </div>
  );
}
