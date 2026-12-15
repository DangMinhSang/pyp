import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  Edit3,
  Eye,
  FileTerminal,
  Layers,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Star,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cn } from '../lib/utils';
import { Badge } from '../components/Badge';
import { CodeEditor } from '../components/CodeEditor';
import { EmptyProblemState } from '../components/EmptyProblemState';
import { Modal } from '../components/Modal';
import type { PolygonTest, PolygonTestGroup } from '../types/polygon';

type TestsSubTab = 'tests' | 'script' | 'groups';

export function TestsGroupsView() {
  const { activeProblemId, toast } = useApp();
  const { t } = useI18n();

  const [subTab, setSubTab] = useState<TestsSubTab>('tests');
  const [testset, setTestset] = useState('tests');
  const [loading, setLoading] = useState(false);

  const [tests, setTests] = useState<PolygonTest[]>([]);
  const [script, setScript] = useState('');
  const [groups, setGroups] = useState<PolygonTestGroup[]>([]);
  const [groupsEnabled, setGroupsEnabled] = useState(false);
  const [pointsEnabled, setPointsEnabled] = useState(false);

  const [savingScript, setSavingScript] = useState(false);

  // Bulk assign group
  const [selectedTestIndices, setSelectedTestIndices] = useState<number[]>([]);
  const [assignGroupName, setAssignGroupName] = useState('');
  const [assigningGroup, setAssigningGroup] = useState(false);

  // View Input / Answer modal
  const [ioModal, setIoModal] = useState<{
    open: boolean;
    index: number;
    kind: 'input' | 'answer';
    content: string;
    loading: boolean;
  }>({ open: false, index: 1, kind: 'input', content: '', loading: false });

  // Add / Edit Manual Test modal
  const [testModalOpen, setTestModalOpen] = useState(false);
  const [testIndex, setTestIndex] = useState(1);
  const [testInput, setTestInput] = useState('');
  const [testGroup, setTestGroup] = useState('');
  const [testPoints, setTestPoints] = useState('');
  const [testDescription, setTestDescription] = useState('');
  const [useInStatements, setUseInStatements] = useState(false);
  const [inputForStatements, setInputForStatements] = useState('');
  const [outputForStatements, setOutputForStatements] = useState('');
  const [verifyStatements, setVerifyStatements] = useState(false);
  const [savingTest, setSavingTest] = useState(false);

  // Add / Edit Test Group modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [grpName, setGrpName] = useState('');
  const [grpPointsPolicy, setGrpPointsPolicy] = useState<'COMPLETE_GROUP' | 'EACH_TEST'>(
    'COMPLETE_GROUP'
  );
  const [grpFeedbackPolicy, setGrpFeedbackPolicy] = useState<
    'NONE' | 'POINTS' | 'ICPC' | 'COMPLETE'
  >('COMPLETE');
  const [grpDependencies, setGrpDependencies] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);

  const loadAll = useCallback(async () => {
    if (!activeProblemId) return;
    setLoading(true);
    try {
      const [testsRes, scriptRes, groupsRes] = await Promise.all([
        api
          .callPolygon<PolygonTest[]>('problem.tests', {
            problemId: activeProblemId,
            testset,
          })
          .catch(() => []),
        api
          .callPolygon<string>('problem.script', {
            problemId: activeProblemId,
            testset,
          })
          .catch(() => ''),
        api
          .callPolygon<PolygonTestGroup[]>('problem.viewTestGroup', {
            problemId: activeProblemId,
            testset,
          })
          .catch(() => []),
      ]);

      const testList = Array.isArray(testsRes) ? testsRes : [];
      setTests(testList);
      setScript(typeof scriptRes === 'string' ? scriptRes : '');
      const grpList = Array.isArray(groupsRes) ? groupsRes : [];
      setGroups(grpList);
      setGroupsEnabled(grpList.length > 0 || testList.some((x) => Boolean(x.group)));
      setPointsEnabled(testList.some((x) => x.points !== undefined && x.points !== null));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [activeProblemId, testset, toast]);

  useEffect(() => {
    if (activeProblemId) void loadAll();
  }, [activeProblemId, loadAll]);

  if (!activeProblemId) {
    return <EmptyProblemState />;
  }

  const handleToggleGroups = async (enabled: boolean) => {
    try {
      await api.callPolygon('problem.enableGroups', {
        problemId: activeProblemId,
        testset,
        enable: enabled,
      });
      setGroupsEnabled(enabled);
      toast.success(`${t('tests.groupsEnabled')}: ${enabled ? t('common.enabled') : t('common.disabled')}`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleTogglePoints = async (enabled: boolean) => {
    try {
      await api.callPolygon('problem.enablePoints', {
        problemId: activeProblemId,
        enable: enabled,
      });
      setPointsEnabled(enabled);
      toast.success(`${t('tests.pointsEnabled')}: ${enabled ? t('common.enabled') : t('common.disabled')}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveScript = async () => {
    setSavingScript(true);
    try {
      await api.callPolygon('problem.saveScript', {
        problemId: activeProblemId,
        testset,
        source: script,
      });
      toast.success(t('tests.scriptSaved'));
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingScript(false);
    }
  };

  const openIoModal = async (index: number, kind: 'input' | 'answer') => {
    setIoModal({ open: true, index, kind, content: '', loading: true });
    try {
      const method = kind === 'input' ? 'problem.testInput' : 'problem.testAnswer';
      const data = await api.callPolygon<string>(method, {
        problemId: activeProblemId,
        testset,
        testIndex: index,
      });
      setIoModal({
        open: true,
        index,
        kind,
        content: typeof data === 'string' ? data : String(data ?? ''),
        loading: false,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setIoModal((prev) => ({ ...prev, loading: false }));
    }
  };

  const openAddTest = () => {
    const nextIdx = tests.reduce((m, item) => Math.max(m, item.index), 0) + 1;
    setTestIndex(nextIdx);
    setTestInput('');
    setTestGroup('');
    setTestPoints('');
    setTestDescription('');
    setUseInStatements(false);
    setInputForStatements('');
    setOutputForStatements('');
    setVerifyStatements(false);
    setTestModalOpen(true);
  };

  const openEditTest = async (tst: PolygonTest) => {
    setTestIndex(tst.index);
    setTestInput(tst.input || '');
    setTestGroup(tst.group || '');
    setTestPoints(tst.points !== undefined ? String(tst.points) : '');
    setTestDescription(tst.description || '');
    setUseInStatements(Boolean(tst.useInStatements));
    setInputForStatements(tst.inputForStatement || tst.inputForStatements || '');
    setOutputForStatements(tst.outputForStatement || tst.outputForStatements || '');
    setVerifyStatements(Boolean(tst.verifyInputOutputForStatements));
    setTestModalOpen(true);

    if (!tst.input && tst.manual) {
      try {
        const fetched = await api.callPolygon<string>('problem.testInput', {
          problemId: activeProblemId,
          testset,
          testIndex: tst.index,
        });
        if (typeof fetched === 'string') setTestInput(fetched);
      } catch {
        // ignore
      }
    }
  };

  const handleSaveTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTest(true);
    try {
      await api.callPolygon('problem.saveTest', {
        problemId: activeProblemId,
        testset,
        testIndex,
        testInput,
        testGroup: testGroup.trim() || undefined,
        testPoints: testPoints.trim() ? Number(testPoints) : undefined,
        testDescription: testDescription.trim() || undefined,
        testUseInStatements: useInStatements,
        testInputForStatements: inputForStatements || undefined,
        testOutputForStatements: outputForStatements || undefined,
        verifyInputOutputForStatements: verifyStatements,
      });
      toast.success(t('tests.testSaved', { index: testIndex }));
      setTestModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingTest(false);
    }
  };

  const handleAssignGroup = async () => {
    if (!assignGroupName.trim() || selectedTestIndices.length === 0) return;
    setAssigningGroup(true);
    try {
      await api.callPolygon('problem.setTestGroup', {
        problemId: activeProblemId,
        testset,
        testGroup: assignGroupName.trim(),
        testIndices: selectedTestIndices.join(','),
      });
      toast.success(t('common.saved'));
      setSelectedTestIndices([]);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setAssigningGroup(false);
    }
  };

  const openEditGroup = (grp?: PolygonTestGroup) => {
    setGrpName(grp?.name ?? '');
    setGrpPointsPolicy((grp?.pointsPolicy as 'COMPLETE_GROUP' | 'EACH_TEST') || 'COMPLETE_GROUP');
    setGrpFeedbackPolicy(
      (grp?.feedbackPolicy as 'NONE' | 'POINTS' | 'ICPC' | 'COMPLETE') || 'COMPLETE'
    );
    setGrpDependencies((grp?.dependencies ?? []).join(','));
    setGroupModalOpen(true);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grpName.trim()) return;
    setSavingGroup(true);
    try {
      await api.callPolygon('problem.saveTestGroup', {
        problemId: activeProblemId,
        testset,
        group: grpName.trim(),
        pointsPolicy: grpPointsPolicy,
        feedbackPolicy: grpFeedbackPolicy,
        dependencies: grpDependencies.trim() || undefined,
      });
      toast.success(t('common.saved'));
      setGroupModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingGroup(false);
    }
  };

  const toggleSelectTest = (idx: number) => {
    setSelectedTestIndices((prev) =>
      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <ListChecks className="w-5 h-5 text-indigo-500" />
            {t('tests.title')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 font-mono">
            Problem #{activeProblemId}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Testset selector */}
          <div className="flex items-center gap-1.5">
            <label className="text-xs font-medium text-slate-500">{t('tests.testset')}:</label>
            <input
              type="text"
              value={testset}
              onChange={(e) => setTestset(e.target.value)}
              className="w-28 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
            />
          </div>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={groupsEnabled}
              onChange={(e) => void handleToggleGroups(e.target.checked)}
              className="rounded text-indigo-600"
            />
            <span>{t('tests.groupsEnabled')}</span>
          </label>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={pointsEnabled}
              onChange={(e) => void handleTogglePoints(e.target.checked)}
              className="rounded text-indigo-600"
            />
            <span>{t('tests.pointsEnabled')}</span>
          </label>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAll()}
            className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-100/80 dark:bg-zinc-900 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setSubTab('tests')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium',
              subTab === 'tests' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-zinc-400'
            )}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>
              {t('tests.testsList')} ({tests.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('script')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium',
              subTab === 'script' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-zinc-400'
            )}
          >
            <FileTerminal className="w-3.5 h-3.5" />
            <span>{t('tests.script')}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('groups')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium',
              subTab === 'groups' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-zinc-400'
            )}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>
              {t('tests.testGroups')} ({groups.length})
            </span>
          </button>
        </div>

        {subTab === 'tests' && (
          <div className="flex flex-wrap items-center gap-2">
            {selectedTestIndices.length > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-indigo-500/30 bg-indigo-500/10">
                <span className="text-[11px] font-medium">
                  {selectedTestIndices.length} selected:
                </span>
                <input
                  type="text"
                  value={assignGroupName}
                  onChange={(e) => setAssignGroupName(e.target.value)}
                  placeholder={t('tests.groupName')}
                  className="w-24 px-2 py-0.5 text-xs font-mono rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-950"
                />
                <button
                  type="button"
                  disabled={assigningGroup || !assignGroupName.trim()}
                  onClick={() => void handleAssignGroup()}
                  className="px-2 py-0.5 text-[11px] font-semibold rounded bg-indigo-600 text-white disabled:opacity-50"
                >
                  {t('tests.assignGroup')}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={openAddTest}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('tests.addTest')}</span>
            </button>
          </div>
        )}

        {subTab === 'groups' && (
          <button
            type="button"
            onClick={() => openEditGroup()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('tests.addGroup')}</span>
          </button>
        )}
      </div>

      {/* TESTS LIST TAB */}
      {subTab === 'tests' && (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/60 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 px-3 w-8"></th>
                  <th className="py-2.5 px-3">{t('tests.testIndex')}</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">{t('tests.group')} / {t('tests.points')}</th>
                  <th className="py-2.5 px-3">{t('tests.description')} / Script</th>
                  <th className="py-2.5 px-3 text-right">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-zinc-800/80">
                {tests.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      {t('tests.noTests', { testset })}
                    </td>
                  </tr>
                ) : (
                  tests.map((tst) => (
                    <tr
                      key={tst.index}
                      className="hover:bg-slate-50 dark:hover:bg-zinc-800/40"
                    >
                      <td className="py-2 px-3">
                        <input
                          type="checkbox"
                          checked={selectedTestIndices.includes(tst.index)}
                          onChange={() => toggleSelectTest(tst.index)}
                          className="rounded text-indigo-600"
                        />
                      </td>
                      <td className="py-2 px-3 font-mono font-bold">
                        <div className="flex items-center gap-1.5">
                          <span>#{tst.index}</span>
                          {tst.useInStatements && (
                            <span title={t('tests.useInStatements')}>
                              <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        <Badge tone={tst.manual ? 'indigo' : 'neutral'}>
                          {tst.manual ? t('tests.manual') : t('tests.generated')}
                        </Badge>
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-1.5">
                          {tst.group && <Badge tone="sky">{tst.group}</Badge>}
                          {tst.points !== undefined && (
                            <Badge tone="emerald">{tst.points} pts</Badge>
                          )}
                          {!tst.group && tst.points === undefined && (
                            <span className="text-slate-400">—</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-600 dark:text-zinc-400 max-w-md truncate">
                        {tst.description || tst.scriptLine || '—'}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void openIoModal(tst.index, 'input')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                          >
                            <Eye className="w-3 h-3 text-sky-500" />
                            <span>In</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void openIoModal(tst.index, 'answer')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                          >
                            <Eye className="w-3 h-3 text-emerald-500" />
                            <span>Ans</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void openEditTest(tst)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>{t('common.edit')}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* GENERATOR SCRIPT TAB */}
      {subTab === 'script' && (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">
              {t('tests.script')} ({testset})
            </h2>
            <button
              type="button"
              disabled={savingScript}
              onClick={() => void handleSaveScript()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              {savingScript ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{t('tests.saveScript')}</span>
            </button>
          </div>
          <CodeEditor
            value={script}
            onChange={setScript}
            placeholder={t('tests.scriptPlaceholder')}
            label={`script (${testset})`}
            minHeight="380px"
          />
        </div>
      )}

      {/* TEST GROUPS TAB */}
      {subTab === 'groups' && (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/60 text-[11px] uppercase text-slate-500">
                  <th className="py-2.5 px-3">{t('tests.groupName')}</th>
                  <th className="py-2.5 px-3">{t('tests.pointsPolicy')}</th>
                  <th className="py-2.5 px-3">{t('tests.feedbackPolicy')}</th>
                  <th className="py-2.5 px-3">{t('tests.dependencies')}</th>
                  <th className="py-2.5 px-3 text-right">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-zinc-800/80">
                {groups.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      {t('common.empty')}
                    </td>
                  </tr>
                ) : (
                  groups.map((grp) => (
                    <tr key={grp.name} className="hover:bg-slate-50 dark:hover:bg-zinc-800/40">
                      <td className="py-2.5 px-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        {grp.name}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge tone="indigo">{grp.pointsPolicy || '—'}</Badge>
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge tone="sky">{grp.feedbackPolicy || '—'}</Badge>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-500">
                        {(grp.dependencies ?? []).join(', ') || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEditGroup(grp)}
                          className="px-2.5 py-1 text-[11px] rounded-md border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                        >
                          {t('common.edit')}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* View Test Input / Answer Modal */}
      <Modal
        open={ioModal.open}
        onClose={() => setIoModal((prev) => ({ ...prev, open: false }))}
        title={`Test #${ioModal.index} — ${
          ioModal.kind === 'input' ? t('tests.input') : t('tests.answer')
        }`}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() =>
                void api.downloadPolygon(
                  ioModal.kind === 'input' ? 'problem.testInput' : 'problem.testAnswer',
                  { problemId: activeProblemId, testset, testIndex: ioModal.index },
                  `test_${ioModal.index}.${ioModal.kind === 'input' ? 'in' : 'ans'}`
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('common.download')}</span>
            </button>
            <button
              type="button"
              onClick={() => setIoModal((prev) => ({ ...prev, open: false }))}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white"
            >
              {t('common.close')}
            </button>
          </>
        }
      >
        {ioModal.loading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
            {t('common.loading')}
          </div>
        ) : (
          <CodeEditor value={ioModal.content} readOnly minHeight="320px" />
        )}
      </Modal>

      {/* Add / Edit Manual Test Modal */}
      <Modal
        open={testModalOpen}
        onClose={() => setTestModalOpen(false)}
        title={`${t('tests.editTest')} #${testIndex}`}
        size="lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setTestModalOpen(false)}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="save-test-form"
              disabled={savingTest}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingTest ? t('common.saving') : t('common.save')}</span>
            </button>
          </>
        }
      >
        <form id="save-test-form" onSubmit={handleSaveTest} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">{t('tests.testIndex')}</label>
              <input
                type="number"
                min={1}
                value={testIndex}
                onChange={(e) => setTestIndex(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t('tests.group')}</label>
              <input
                type="text"
                value={testGroup}
                onChange={(e) => setTestGroup(e.target.value)}
                placeholder="sample"
                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t('tests.points')}</label>
              <input
                type="number"
                step="any"
                value={testPoints}
                onChange={(e) => setTestPoints(e.target.value)}
                placeholder="10"
                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">{t('tests.description')}</label>
              <input
                type="text"
                value={testDescription}
                onChange={(e) => setTestDescription(e.target.value)}
                placeholder="Sample #1"
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
              />
            </div>
          </div>

          <CodeEditor
            value={testInput}
            onChange={setTestInput}
            label={t('tests.input')}
            minHeight="180px"
          />

          <div className="space-y-3 p-3 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60">
            <div className="flex flex-wrap gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={useInStatements}
                  onChange={(e) => setUseInStatements(e.target.checked)}
                  className="rounded text-indigo-600"
                />
                <span>{t('tests.useInStatements')}</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifyStatements}
                  onChange={(e) => setVerifyStatements(e.target.checked)}
                  className="rounded text-indigo-600"
                />
                <span>{t('tests.verifyStatements')}</span>
              </label>
            </div>

            {useInStatements && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium mb-1">
                    {t('tests.inputForStatements')} ({t('common.optional')})
                  </label>
                  <textarea
                    rows={3}
                    value={inputForStatements}
                    onChange={(e) => setInputForStatements(e.target.value)}
                    className="w-full p-2 text-xs font-mono rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">
                    {t('tests.outputForStatements')} ({t('common.optional')})
                  </label>
                  <textarea
                    rows={3}
                    value={outputForStatements}
                    onChange={(e) => setOutputForStatements(e.target.value)}
                    className="w-full p-2 text-xs font-mono rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                  />
                </div>
              </div>
            )}
          </div>
        </form>
      </Modal>

      {/* Test Group Modal */}
      <Modal
        open={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        title={t('tests.addGroup')}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setGroupModalOpen(false)}
              className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="save-group-form"
              disabled={savingGroup}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              {savingGroup ? t('common.saving') : t('common.save')}
            </button>
          </>
        }
      >
        <form id="save-group-form" onSubmit={handleSaveGroup} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium mb-1">{t('tests.groupName')}</label>
            <input
              type="text"
              value={grpName}
              onChange={(e) => setGrpName(e.target.value)}
              placeholder="1"
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t('tests.pointsPolicy')}</label>
            <select
              value={grpPointsPolicy}
              onChange={(e) =>
                setGrpPointsPolicy(e.target.value as 'COMPLETE_GROUP' | 'EACH_TEST')
              }
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
            >
              <option value="COMPLETE_GROUP">{t('tests.pointsPolicyCompleteGroup')}</option>
              <option value="EACH_TEST">{t('tests.pointsPolicyEachTest')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t('tests.feedbackPolicy')}</label>
            <select
              value={grpFeedbackPolicy}
              onChange={(e) =>
                setGrpFeedbackPolicy(
                  e.target.value as 'NONE' | 'POINTS' | 'ICPC' | 'COMPLETE'
                )
              }
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
            >
              <option value="NONE">{t('tests.feedbackNone')}</option>
              <option value="POINTS">{t('tests.feedbackPoints')}</option>
              <option value="ICPC">{t('tests.feedbackIcpc')}</option>
              <option value="COMPLETE">{t('tests.feedbackComplete')}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{t('tests.dependencies')}</label>
            <input
              type="text"
              value={grpDependencies}
              onChange={(e) => setGrpDependencies(e.target.value)}
              placeholder={t('tests.dependenciesPlaceholder')}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
