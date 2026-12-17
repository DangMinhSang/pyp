import React, { useLayoutEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { I18nProvider, useI18n } from './lib/i18n';
import { AppProvider, useApp } from './context/AppContext';
import { Layout } from './components/Layout';
import type { ActiveTab } from './types/polygon';
import { AuthSettingsView } from './views/AuthSettingsView';
import { ProblemsDashboardView } from './views/ProblemsDashboardView';
import { WorkspaceStudioView } from './views/WorkspaceStudioView';
import { StatementEditorView } from './views/StatementEditorView';
import { InfoMetaView } from './views/InfoMetaView';
import { FilesJudgeView } from './views/FilesJudgeView';
import { SolutionsView } from './views/SolutionsView';
import { TestsGroupsView } from './views/TestsGroupsView';
import { PackagesVcsView } from './views/PackagesVcsView';
import { ApiPlaygroundView } from './views/ApiPlaygroundView';

function PlaygroundSettingsView() {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <button type="button" onClick={() => window.history.back()} className="btn btn-ghost btn-sm">
        <ArrowLeft className="h-4 w-4" />{t('common.back')}
      </button>
      <ApiPlaygroundView />
    </div>
  );
}

const TAB_VIEWS: Record<ActiveTab, React.ComponentType> = {
  dashboard: ProblemsDashboardView,
  workspace: WorkspaceStudioView,
  statements: StatementEditorView,
  info: InfoMetaView,
  files: FilesJudgeView,
  solutions: SolutionsView,
  tests: TestsGroupsView,
  packages: PackagesVcsView,
  playground: PlaygroundSettingsView,
  settings: AuthSettingsView,
};

function getHistoryTab(state: { pypTab?: unknown } | null): ActiveTab | null {
  const tab = state?.pypTab;
  return typeof tab === 'string' && Object.hasOwn(TAB_VIEWS, tab) ? tab as ActiveTab : null;
}

function AppNavigation() {
  const { activeTab, setActiveTab } = useApp();
  const previousTabRef = useRef<ActiveTab | null>(null);

  useLayoutEffect(() => {
    const restoreTab = (event: PopStateEvent) => {
      const tab = getHistoryTab(event.state);
      if (tab) setActiveTab(tab);
    };
    window.addEventListener('popstate', restoreTab);
    return () => window.removeEventListener('popstate', restoreTab);
  }, [setActiveTab]);

  useLayoutEffect(() => {
    const previousTab = previousTabRef.current;
    if (previousTab === activeTab) return;
    previousTabRef.current = activeTab;

    const { history } = window;
    const historyTab = getHistoryTab(history.state);
    if (historyTab === activeTab) return;
    if (previousTab !== null) {
      history.pushState({ ...history.state, pypTab: activeTab }, '');
    } else if (historyTab) {
      setActiveTab(historyTab);
    } else {
      history.replaceState({ ...history.state, pypTab: activeTab }, '');
    }
  }, [activeTab, setActiveTab]);

  return <Layout><ProfileScopedViews /></Layout>;
}

export function App() {
  return (
    <I18nProvider>
      <AppProvider>
        <AppNavigation />
      </AppProvider>
    </I18nProvider>
  );
}

function ProfileScopedViews() {
  const { activeProfile } = useApp();
  return <ActiveViewRouter key={activeProfile ?? '__disconnected__'} />;
}

function ActiveViewRouter() {
  const { activeTab } = useApp();
  const View = TAB_VIEWS[activeTab];
  return <View />;
}

export default App;
