import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Download, FilePlus2, RefreshCw, Search, Square, Star } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import { AccessBadge, Badge } from '../components/Badge';
import { DualRingSpinner, FetchingCard } from '../components/Spinner';
import type { PolygonProblem } from '../types/polygon';
import { openProblemCreation } from './WorkspaceStudioView';

export function ProblemsDashboardView() {
  const {
    activeProfile, activeProblemId, selectProblem, setActiveTab, workspaceDir, problemsList,
    problemsLoading, showDeletedProblems, setShowDeletedProblems, refreshProblems, problemCache,
    problemPrefetchState, prefetchAllState, prefetchAllProblems, cancelPrefetchAll, toast,
  } = useApp();
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<'problems' | 'contests'>('problems');
  const [query, setQuery] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [accessFilter, setAccessFilter] = useState('ALL');
  const [openById, setOpenById] = useState('');
  const [pullingId, setPullingId] = useState<number | null>(null);
  const [contestId, setContestId] = useState('');
  const [contestProblems, setContestProblems] = useState<Record<string, PolygonProblem>>({});
  const [loadingContest, setLoadingContest] = useState(false);
  const scopeRef = useRef(0);
  const contestRequestRef = useRef(0);
  const pullRequestRef = useRef(0);
  const pullBusyRef = useRef(false);
  const activeProblemRef = useRef(activeProblemId);
  const workspaceRef = useRef(workspaceDir);
  activeProblemRef.current = activeProblemId;
  workspaceRef.current = workspaceDir;

  useLayoutEffect(() => {
    scopeRef.current += 1;
    contestRequestRef.current += 1;
    pullRequestRef.current += 1;
    pullBusyRef.current = false;
    setContestProblems({});
    setContestId('');
    setLoadingContest(false);
    setPullingId(null);
    setQuery('');
    setOwnerFilter('');
    setAccessFilter('ALL');
    return () => {
      scopeRef.current += 1;
      contestRequestRef.current += 1;
      pullRequestRef.current += 1;
    };
  }, [activeProfile]);

  const filteredProblems = useMemo(() => {
    const search = query.trim().toLowerCase();
    const owner = ownerFilter.trim().toLowerCase();
    return problemsList.filter((problem) =>
      (!search || String(problem.id).includes(search) || problem.name.toLowerCase().includes(search)) &&
      (!owner || problem.owner.toLowerCase().includes(owner)) &&
      (accessFilter === 'ALL' || problem.accessType.toUpperCase() === accessFilter)
    );
  }, [problemsList, query, ownerFilter, accessFilter]);
  const cachedCount = problemsList.filter((problem) => Boolean(problemCache[problem.id])).length;

  const openProblem = (problem: PolygonProblem) => {
    selectProblem(problem);
    setActiveTab('statements');
  };

  const handlePullProblem = async (problem: PolygonProblem) => {
    if (!activeProfile || pullBusyRef.current) return;
    const scope = scopeRef.current;
    const requestId = ++pullRequestRef.current;
    const isCurrent = () => scopeRef.current === scope && pullRequestRef.current === requestId;
    pullBusyRef.current = true;
    setPullingId(problem.id);
    selectProblem(problem);
    activeProblemRef.current = problem.id;
    try {
      const result = await api.pullWorkspace({
        problemId: problem.id, profile: activeProfile, dir: workspaceDir || undefined,
        includeTests: true, includeResources: true,
      });
      if (!isCurrent()) return;
      toast.success(t('workspace.pullComplete', { problemId: problem.id, dir: result.dir }));
      if (activeProblemRef.current === problem.id && workspaceRef.current === workspaceDir) setActiveTab('workspace');
    } catch (error) {
      if (isCurrent()) toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      if (isCurrent()) {
        pullBusyRef.current = false;
        setPullingId(null);
      }
    }
  };

  const handleLoadContest = async (event: React.FormEvent) => {
    event.preventDefault();
    const id = Number(contestId.trim());
    if (!activeProfile) return;
    if (!Number.isSafeInteger(id) || id <= 0) {
      toast.warning(t('problems.contestIdPlaceholder'));
      return;
    }
    const scope = scopeRef.current;
    const requestId = ++contestRequestRef.current;
    const isCurrent = () => scopeRef.current === scope && contestRequestRef.current === requestId;
    setLoadingContest(true);
    setContestProblems({});
    try {
      const result = await api.callPolygon<Record<string, PolygonProblem>>('contest.problems', { contestId: id }, activeProfile);
      if (isCurrent()) setContestProblems(result && typeof result === 'object' ? result : {});
    } catch (error) {
      if (isCurrent()) toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      if (isCurrent()) setLoadingContest(false);
    }
  };

  const handleQuickOpen = (event: React.FormEvent) => {
    event.preventDefault();
    const id = Number(openById.trim());
    if (Number.isSafeInteger(id) && id > 0) {
      selectProblem(id);
      setActiveTab('statements');
    }
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const current = tabs.indexOf(event.target as HTMLButtonElement);
    if (current < 0) return;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
      : event.key === 'ArrowRight' ? (current + 1) % tabs.length
        : event.key === 'ArrowLeft' ? (current + tabs.length - 1) % tabs.length : -1;
    if (next < 0) return;
    event.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  };

  const prefetchPercent = prefetchAllState.total > 0
    ? Math.min(100, Math.round(prefetchAllState.done / prefetchAllState.total * 100)) : 0;

  const renderProblemRow = (problem: PolygonProblem, contestIndex?: string) => {
    const isFetching = (prefetchAllState.running && prefetchAllState.currentProblemId === problem.id) ||
      (problemPrefetchState?.loading && problemPrefetchState.problemId === problem.id);
    const isPulling = pullingId === problem.id;
    return (
      <tr key={contestIndex ?? problem.id} className={cn('problem-row', problem.deleted && 'opacity-60')}
        aria-current={activeProblemId === problem.id ? 'true' : undefined}
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest('button, a, input, select')) openProblem(problem);
        }}>
        <td className="w-28 whitespace-nowrap font-mono text-xs tabular-nums text-muted">
          <span className="inline-flex items-center gap-1.5">
            {contestIndex && <span className="text-accent mr-1 font-semibold">{contestIndex}</span>}
            {problem.favourite && <Star className="h-3 w-3 fill-amber-500 text-amber-500" aria-label={t('problems.favourite')} />}
            #{problem.id}
          </span>
        </td>
        <td className="min-w-[200px]">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => openProblem(problem)} title={problem.name}
              className="min-w-0 max-w-[340px] truncate text-left font-medium hover:underline">{problem.name}</button>
            {problem.deleted && <Badge tone="rose">{t('problems.deleted')}</Badge>}
          </div>
        </td>
        <td className="text-muted whitespace-nowrap">{problem.owner}</td>
        <td><AccessBadge accessType={problem.accessType} /></td>
        <td className="text-muted whitespace-nowrap font-mono text-xs tabular-nums">
          <span>r{problem.revision}</span>
          {problem.latestPackage ? <span title={t('problems.latestPackage')} className="ml-2">/ {problem.latestPackage}</span> : null}
        </td>
        <td className="whitespace-nowrap">
          <div className="flex items-center gap-2">
            {problem.modified && <Badge tone="amber">{t('problems.modified')}</Badge>}
            {isFetching ? <span role="status" aria-label={t('common.fetching')} title={t('common.fetching')}><DualRingSpinner size="sm" /></span>
              : problemCache[problem.id] ? <span className="text-muted text-xs">{t('problems.cachedReady')}</span>
                : !problem.modified && <span className="text-muted text-xs">{t('problems.unmodified')}</span>}
          </div>
        </td>
        <td className="w-24">
          <div className="row-actions" data-busy={isPulling}>
            <button type="button" disabled={pullingId !== null || !activeProfile} onClick={() => void handlePullProblem(problem)}
              className="btn btn-ghost btn-sm btn-icon" title={t('problems.pullToWorkspace')} aria-label={`${t('problems.pullToWorkspace')}: ${problem.name}`}>
              {isPulling ? <DualRingSpinner size="sm" /> : <Download className="h-4 w-4" />}
            </button>
            <button type="button" onClick={() => openProblem(problem)} className="btn btn-ghost btn-sm btn-icon"
              title={t('problems.openProblem')} aria-label={`${t('problems.openProblem')}: ${problem.name}`}><ArrowRight className="h-4 w-4" /></button>
          </div>
        </td>
      </tr>
    );
  };

  const renderTable = (rows: React.ReactNode, empty: boolean, emptyMessage: string) => (
    <div className="table-container">
      <table className="table">
        <thead><tr>
          <th scope="col">{t('problems.problemId')}</th><th scope="col">{t('problems.name')}</th>
          <th scope="col">{t('problems.owner')}</th><th scope="col">{t('problems.accessType')}</th>
          <th scope="col">{t('problems.revision')}</th><th scope="col">{t('common.status')}</th>
          <th scope="col" className="text-right">{t('common.actions')}</th>
        </tr></thead>
        <tbody>{empty ? <tr><td colSpan={7}><div className="text-muted py-12 text-center">{emptyMessage}</div></td></tr> : rows}</tbody>
      </table>
    </div>
  );

  return (
    <div className="page-shell">
      <div className="page-header">
        <div><h1 className="page-title">{t('problems.title')}</h1>
          <p className="page-subtitle">{activeProfile || t('auth.addFirstProfile')}</p></div>
        <div className="toolbar">
          <form onSubmit={handleQuickOpen} className="toolbar">
            <label htmlFor="dashboard-problem-id" className="text-muted text-sm">{t('problems.openById')}</label>
            <input id="dashboard-problem-id" type="number" min={1} step={1} required value={openById}
              onChange={(event) => setOpenById(event.target.value)} placeholder="123456" className="input w-28 font-mono" />
            <button type="submit" className="btn" aria-label={t('problems.openProblem')}><ArrowRight className="h-4 w-4" /></button>
          </form>
          <button type="button" className="btn btn-primary" onClick={() => openProblemCreation(setActiveTab)}>
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />{t('desktop.newLocalProblem')}
          </button>
        </div>
      </div>

      {!activeProfile && <div className="inline-notice flex-wrap items-center justify-between gap-3">
        <div><p className="font-medium">{t('auth.noProfile')}</p><p className="mt-0.5">{t('auth.howToGetKeys')}</p></div>
        <div className="toolbar"><button type="button" onClick={() => setActiveTab('settings')} className="btn btn-primary">{t('auth.addProfile')}</button>
          <button type="button" onClick={() => setActiveTab('workspace')} className="btn">{t('nav.workspace')}</button></div>
      </div>}

      <div className="page-tabs" role="tablist" aria-label={t('problems.title')} onKeyDown={handleTabKeyDown}>
        <button id="problems-tab" type="button" role="tab" aria-selected={subTab === 'problems'} aria-controls="problems-panel"
          tabIndex={subTab === 'problems' ? 0 : -1} className="page-tab" onClick={() => setSubTab('problems')}>{t('problems.list')}<span className="text-muted font-mono text-xs">{problemsList.length}</span></button>
        <button id="contests-tab" type="button" role="tab" aria-selected={subTab === 'contests'} aria-controls="contests-panel"
          tabIndex={subTab === 'contests' ? 0 : -1} className="page-tab" onClick={() => setSubTab('contests')}>{t('nav.contests')}</button>
      </div>

      {subTab === 'problems' ? <section id="problems-panel" role="tabpanel" aria-labelledby="problems-tab" className="space-y-3">
        <div className="toolbar">
          <div className="relative min-w-[200px] flex-1">
            <Search className="text-muted pointer-events-none absolute left-2.5 top-2 h-4 w-4" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t('problems.filterByName')}
              placeholder={t('problems.filterByName')} className="input pl-8" />
          </div>
          <input value={ownerFilter} onChange={(event) => setOwnerFilter(event.target.value)} aria-label={t('problems.owner')}
            placeholder={t('problems.filterByOwner')} className="input w-40" />
          <select value={accessFilter} onChange={(event) => setAccessFilter(event.target.value)} aria-label={t('problems.accessType')} className="select w-auto">
            <option value="ALL">{t('common.all')} · {t('problems.accessType')}</option>
            <option value="OWNER">{t('problems.accessOwner')}</option><option value="WRITE">{t('problems.accessWrite')}</option>
            <option value="READ">{t('problems.accessRead')}</option>
          </select>
          <button type="button" disabled={problemsLoading || !activeProfile} onClick={() => void refreshProblems()} className="btn btn-icon"
            aria-label={t('common.refresh')} title={t('common.refresh')}><RefreshCw className={cn('h-4 w-4', problemsLoading && 'animate-spin')} /></button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <label className="text-muted inline-flex cursor-pointer items-center gap-2"><input type="checkbox" checked={showDeletedProblems}
            onChange={(event) => setShowDeletedProblems(event.target.checked)} className="h-3.5 w-3.5" />{t('problems.showDeleted')}</label>
          <div className="toolbar">
            <span className="text-muted text-xs">{t('common.itemsCount', { count: filteredProblems.length })}{cachedCount > 0 ? ` · ${cachedCount} ${t('problems.cachedReady')}` : ''}</span>
            {prefetchAllState.running ? <button type="button" onClick={cancelPrefetchAll} className="btn btn-sm">
              <Square className="h-3 w-3" />{t('problems.prefetchStop')}
            </button> : <button type="button" disabled={!activeProfile || problemsList.length === 0 || problemsLoading}
              onClick={() => void prefetchAllProblems(problemsList)} className="btn btn-sm"><Download className="h-3.5 w-3.5" />{t('problems.prefetchAll')}</button>}
          </div>
        </div>
        {prefetchAllState.running && <div className="space-y-2" role="status">
          <div className="text-muted flex items-center justify-between text-xs"><span className="inline-flex items-center gap-2"><DualRingSpinner size="sm" />
            {t('problems.prefetchingAll', { done: prefetchAllState.done, total: prefetchAllState.total })}</span><span className="font-mono tabular-nums">{prefetchPercent}%</span></div>
          <div role="progressbar" aria-label={t('problems.prefetchAll')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={prefetchPercent} className="progress-track">
            <div className="progress-fill" style={{ width: `${prefetchPercent}%` }} /></div>
        </div>}
        {problemsLoading && problemsList.length === 0 ? <FetchingCard title={t('problems.fetchingList')} subtitle={t('common.fetching')} />
          : <div className="panel overflow-hidden" aria-busy={problemsLoading}>
            {renderTable(filteredProblems.map((problem) => renderProblemRow(problem)), filteredProblems.length === 0, t('problems.noProblems'))}
            {problemsLoading && <div className="panel-footer justify-start text-muted text-xs" role="status"><DualRingSpinner size="sm" />{t('problems.fetchingList')}</div>}
          </div>}
      </section> : <section id="contests-panel" role="tabpanel" aria-labelledby="contests-tab" className="space-y-3">
        <form onSubmit={handleLoadContest} className="toolbar">
          <label htmlFor="dashboard-contest-id" className="text-muted">{t('problems.contestId')}</label>
          <input id="dashboard-contest-id" type="number" min={1} step={1} required value={contestId}
            onChange={(event) => { contestRequestRef.current += 1; setLoadingContest(false); setContestProblems({}); setContestId(event.target.value); }}
            placeholder={t('problems.contestIdPlaceholder')} className="input max-w-xs font-mono" />
          <button type="submit" disabled={loadingContest || !activeProfile} className="btn btn-primary">
            {loadingContest && <DualRingSpinner size="sm" />}{t('problems.loadContest')}</button>
        </form>
        {loadingContest ? <FetchingCard title={t('common.fetching')} /> : <div className="panel overflow-hidden">
          <div className="panel-header"><h2 className="panel-title">{t('problems.contestProblems')}</h2>
            <span className="text-muted font-mono text-xs">{Object.keys(contestProblems).length}</span></div>
          {renderTable(Object.entries(contestProblems).sort(([first], [second]) => first.localeCompare(second, undefined, { numeric: true }))
            .map(([index, problem]) => renderProblemRow(problem, index)), Object.keys(contestProblems).length === 0, t('common.empty'))}
        </div>}
      </section>}
    </div>
  );
}
