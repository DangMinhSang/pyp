import React from 'react';
import { I18nProvider } from './lib/i18n';
import { AppProvider, useApp } from './context/AppContext';
import { Layout } from './components/Layout';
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

function ActiveViewRouter() {
  const { activeTab } = useApp();

  switch (activeTab) {
    case 'dashboard':
      return <ProblemsDashboardView />;
    case 'workspace':
      return <WorkspaceStudioView />;
    case 'statements':
      return <StatementEditorView />;
    case 'info':
      return <InfoMetaView />;
    case 'files':
      return <FilesJudgeView />;
    case 'solutions':
      return <SolutionsView />;
    case 'tests':
      return <TestsGroupsView />;
    case 'packages':
      return <PackagesVcsView />;
    case 'playground':
      return <ApiPlaygroundView />;
    case 'settings':
      return <AuthSettingsView />;
    default:
      return <ProblemsDashboardView />;
  }
}

export function App() {
  return (
    <I18nProvider>
      <AppProvider>
        <Layout>
          <ActiveViewRouter />
        </Layout>
      </AppProvider>
    </I18nProvider>
  );
}

export default App;
