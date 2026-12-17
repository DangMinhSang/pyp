import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  Columns2,
  Download,
  Edit3,
  Eye,
  FileTerminal,
  Info,
  Layers,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Star,
  X,
  Zap,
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
type IoViewMode = 'input' | 'answer' | 'split';

export function buildTestInputParams(manual: boolean, input: string): { testInput?: string } {
  return manual ? { testInput: input } : {};
}

const CARD_CLS =
  'rounded-lg border border-neutral-200 dark:border-neutral-700/80 bg-white dark:bg-neutral-900';
const INPUT_CLS =
  'w-full h-10 px-3.5 text-sm rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-500/40 focus:border-neutral-500 transition-colors';

export function TestsGroupsView() {
  const { activeProfile, activeProblemId } = useApp();
  const [testset, setTestset] = useState('tests');
  return (
    <TestsGroupsPanel
      key={JSON.stringify([activeProfile, activeProblemId, testset])}
      testset={testset}
      setTestset={setTestset}
    />
  );
}

function TestsGroupsPanel({ testset, setTestset }: {
  testset: string;
  setTestset: (value: string) => void;
}) {
  const {
    activeProblemId,
    activeProfile,
    activeProblemBundle,
    problemPrefetchState,
    updateProblemCache: updateCache,
    toast: appToast,
  } = useApp();
  const { t } = useI18n();
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const toast = useMemo(() => ({
    success: (...args: Parameters<typeof appToast.success>) => {
      if (mountedRef.current) appToast.success(...args);
    },
    error: (...args: Parameters<typeof appToast.error>) => {
      if (mountedRef.current) appToast.error(...args);
    },
    warning: (...args: Parameters<typeof appToast.warning>) => {
      if (mountedRef.current) appToast.warning(...args);
    },
  }), [appToast]);
  const updateProblemCache = useCallback<typeof updateCache>((id, patch) => {
    if (mountedRef.current) updateCache(id, patch);
  }, [updateCache]);
  const callPolygon = useCallback(<T,>(method: string, params: Record<string, unknown>) =>
    api.callPolygon<T>(method, params, activeProfile ?? undefined), [activeProfile]);

  const [subTab, setSubTab] = useState<TestsSubTab>('tests');
  const [loading, setLoading] = useState(false);

  const [tests, setTests] = useState<PolygonTest[]>(
    () => testset === 'tests' ? activeProblemBundle?.tests ?? [] : []
  );
  const [script, setScript] = useState(() => testset === 'tests' ? activeProblemBundle?.script ?? '' : '');
  const [groups, setGroups] = useState<PolygonTestGroup[]>(
    () => testset === 'tests' ? activeProblemBundle?.testGroups ?? [] : []
  );
  const [groupsEnabled, setGroupsEnabled] = useState(() =>
    Boolean(
      (activeProblemBundle?.testGroups?.length ?? 0) > 0 ||
        activeProblemBundle?.tests?.some((x) => Boolean(x.group))
    )
  );
  const [pointsEnabled, setPointsEnabled] = useState(() =>
    Boolean(
      activeProblemBundle?.tests?.some((x) => x.points !== undefined && x.points !== null)
    )
  );

  const [savingScript, setSavingScript] = useState(false);

  // Bulk assign group
  const [selectedTestIndices, setSelectedTestIndices] = useState<number[]>([]);
  const [assignGroupName, setAssignGroupName] = useState('');
  const [assigningGroup, setAssigningGroup] = useState(false);

  // View Input / Output (Answer) modal
  const [ioModal, setIoModal] = useState<{
    open: boolean;
    index: number;
    activeView: IoViewMode;
    inputContent: string;
    inputError: string | null;
    inputLoading: boolean;
    answerContent: string;
    answerError: string | null;
    answerLoading: boolean;
  }>({
    open: false,
    index: 1,
    activeView: 'input',
    inputContent: '',
    inputError: null,
    inputLoading: false,
    answerContent: '',
    answerError: null,
    answerLoading: false,
  });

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

  const loadSeqRef = useRef(0);
  const testEditSeqRef = useRef(0);
  const groupEditSeqRef = useRef(0);
  const scriptDirtyRef = useRef(false);
  const scriptValueRef = useRef(script);
  scriptValueRef.current = script;
  const savingRef = useRef(new Set<string>());
  const [testManual, setTestManual] = useState(true);
  const [loadingTestInput, setLoadingTestInput] = useState(false);
  const [testInputError, setTestInputError] = useState(false);
  const fallbackFetchedKeyRef = useRef<string | null>(null);
  const ioReqSeqRef = useRef(0);

  const isDefaultTestset = testset.trim() === 'tests';
  const isPrefetchingThis = Boolean(
    problemPrefetchState?.loading && problemPrefetchState.problemId === activeProblemId
  );

  const refreshSampleTestsCache = useCallback(
    async (testList: PolygonTest[], loadSequence: number) => {
      if (!activeProblemId || !isDefaultTestset) return;
      const samples = testList.filter((item) => item.useInStatements).slice(0, 8);
      if (samples.length === 0) {
        updateProblemCache(activeProblemId, { sampleTests: [] });
        return;
      }
      const resolved = await Promise.all(
        samples.map(async (tst) => {
          const input = tst.inputForStatement ?? tst.inputForStatements ?? tst.input;
          const output = tst.outputForStatement ?? tst.outputForStatements;
          const [inRes, outRes] = await Promise.allSettled([
            input ?? callPolygon<string>('problem.testInput', {
              problemId: activeProblemId,
              testset: 'tests',
              testIndex: tst.index,
            }),
            output ?? callPolygon<string>('problem.testAnswer', {
              problemId: activeProblemId,
              testset: 'tests',
              testIndex: tst.index,
            }),
          ]);
          return {
            index: tst.index,
            input: inRes.status === 'fulfilled' && typeof inRes.value === 'string' ? inRes.value : '',
            output: outRes.status === 'fulfilled' && typeof outRes.value === 'string' ? outRes.value : '',
          };
        })
      );
      if (!mountedRef.current || loadSeqRef.current !== loadSequence) return;
      updateProblemCache(activeProblemId, { sampleTests: resolved });
    },
    [activeProblemId, callPolygon, isDefaultTestset, updateProblemCache]
  );

  const loadAll = useCallback(
    async (options?: { refreshSamples?: boolean }) => {
      if (!activeProblemId || !mountedRef.current) return;
      const seq = ++loadSeqRef.current;
      setLoading(true);
      try {
        const [testsRes, scriptRes, groupsRes] = await Promise.all([
          callPolygon<PolygonTest[]>('problem.tests', {
              problemId: activeProblemId,
              testset,
            })
            .catch(() => []),
          callPolygon<string>('problem.script', {
              problemId: activeProblemId,
              testset,
            })
            .catch(() => ''),
          callPolygon<PolygonTestGroup[]>('problem.viewTestGroup', {
              problemId: activeProblemId,
              testset,
            })
            .catch(() => []),
        ]);

        if (!mountedRef.current || loadSeqRef.current !== seq) return;
        const testList = Array.isArray(testsRes) ? testsRes : [];
        const nextScript = typeof scriptRes === 'string' ? scriptRes : '';
        const grpList = Array.isArray(groupsRes) ? groupsRes : [];

        setTests(testList);
        if (!scriptDirtyRef.current) setScript(nextScript);
        setGroups(grpList);
        setGroupsEnabled(grpList.length > 0 || testList.some((x) => Boolean(x.group)));
        setPointsEnabled(testList.some((x) => x.points !== undefined && x.points !== null));

        if (isDefaultTestset) {
          updateProblemCache(activeProblemId, {
            tests: testList,
            script: nextScript,
            testGroups: grpList,
            ...(options?.refreshSamples ? { sampleTests: undefined } : {}),
          });
          if (options?.refreshSamples) {
            void refreshSampleTestsCache(testList, seq);
          }
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
      } finally {
        if (mountedRef.current && loadSeqRef.current === seq) setLoading(false);
      }
    },
    [activeProblemId, callPolygon, isDefaultTestset, refreshSampleTestsCache, testset, toast, updateProblemCache]
  );

  // Reset selections when switching problem
  useEffect(() => {
    fallbackFetchedKeyRef.current = null;
    setSelectedTestIndices([]);
    if (!activeProblemBundle) {
      setTests([]);
      setScript('');
      setGroups([]);
      setGroupsEnabled(false);
      setPointsEnabled(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProblemId]);

  // Hydrate immediately from activeProblemBundle for default 'tests' testset
  useEffect(() => {
    if (!isDefaultTestset) return;
    if (activeProblemBundle?.tests !== undefined) {
      const testList = activeProblemBundle.tests;
      setTests(testList);
      setPointsEnabled(testList.some((x) => x.points !== undefined && x.points !== null));
      setGroupsEnabled(
        (activeProblemBundle.testGroups?.length ?? 0) > 0 ||
          testList.some((x) => Boolean(x.group))
      );
    }
  }, [activeProblemId, activeProblemBundle?.tests, activeProblemBundle?.testGroups, isDefaultTestset]);

  useEffect(() => {
    if (!isDefaultTestset) return;
    if (activeProblemBundle?.script !== undefined && !scriptDirtyRef.current) {
      setScript(activeProblemBundle.script);
    }
  }, [activeProblemId, activeProblemBundle?.script, isDefaultTestset]);

  useEffect(() => {
    if (!isDefaultTestset) return;
    if (activeProblemBundle?.testGroups !== undefined) {
      const grpList = activeProblemBundle.testGroups;
      setGroups(grpList);
      setGroupsEnabled(
        grpList.length > 0 || (activeProblemBundle.tests ?? []).some((x) => Boolean(x.group))
      );
    }
  }, [activeProblemId, activeProblemBundle?.testGroups, activeProblemBundle?.tests, isDefaultTestset]);

  // Fallback fetch ONLY when data isn't cached (or custom testset) AND not already prefetching
  useEffect(() => {
    if (!activeProblemId || !mountedRef.current) return;
    const key = `${activeProblemId}:${testset}`;
    if (!isDefaultTestset) {
      if (fallbackFetchedKeyRef.current !== key) {
        fallbackFetchedKeyRef.current = key;
        void loadAll();
      }
      return;
    }
    if (isPrefetchingThis) return;
    const hasAllCached =
      activeProblemBundle?.tests !== undefined &&
      activeProblemBundle?.script !== undefined &&
      activeProblemBundle?.testGroups !== undefined;
    if (!hasAllCached && fallbackFetchedKeyRef.current !== key) {
      fallbackFetchedKeyRef.current = key;
      void loadAll();
    }
  }, [
    activeProblemId,
    activeProblemBundle?.tests,
    activeProblemBundle?.script,
    activeProblemBundle?.testGroups,
    isDefaultTestset,
    isPrefetchingThis,
    loadAll,
    testset,
  ]);

  if (!activeProblemId) {
    return <EmptyProblemState />;
  }

  const handleToggleGroups = async (enabled: boolean) => {
    try {
      await callPolygon('problem.enableGroups', {
        problemId: activeProblemId,
        testset,
        enable: enabled,
      });
      if (!mountedRef.current) return;
      setGroupsEnabled(enabled);
      toast.success(
        `${t('tests.groupsEnabled')}: ${enabled ? t('common.enabled') : t('common.disabled')}`
      );
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleTogglePoints = async (enabled: boolean) => {
    try {
      await callPolygon('problem.enablePoints', {
        problemId: activeProblemId,
        enable: enabled,
      });
      if (!mountedRef.current) return;
      setPointsEnabled(enabled);
      toast.success(
        `${t('tests.pointsEnabled')}: ${enabled ? t('common.enabled') : t('common.disabled')}`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveScript = async () => {
    if (savingRef.current.has('script')) return;
    savingRef.current.add('script');
    const source = script;
    setSavingScript(true);
    try {
      await callPolygon('problem.saveScript', {
        problemId: activeProblemId,
        testset,
        source,
      });
      if (!mountedRef.current) return;
      if (scriptValueRef.current === source) scriptDirtyRef.current = false;
      if (isDefaultTestset) {
        updateProblemCache(activeProblemId, { script: source, sampleTests: undefined });
      }
      toast.success(t('tests.scriptSaved'));
      await loadAll({ refreshSamples: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('script');
      setSavingScript(false);
    }
  };

  const fetchIoPair = (index: number, reqSeq: number) => {
    callPolygon<string>('problem.testInput', {
        problemId: activeProblemId,
        testset,
        testIndex: index,
      })
      .then((data) => {
        if (!mountedRef.current || ioReqSeqRef.current !== reqSeq) return;
        setIoModal((prev) => ({
          ...prev,
          inputContent: typeof data === 'string' ? data : String(data ?? ''),
          inputError: null,
          inputLoading: false,
        }));
      })
      .catch((err) => {
        if (!mountedRef.current || ioReqSeqRef.current !== reqSeq) return;
        setIoModal((prev) => ({
          ...prev,
          inputContent: '',
          inputError: err instanceof Error ? err.message : String(err),
          inputLoading: false,
        }));
      });

    callPolygon<string>('problem.testAnswer', {
        problemId: activeProblemId,
        testset,
        testIndex: index,
      })
      .then((data) => {
        if (!mountedRef.current || ioReqSeqRef.current !== reqSeq) return;
        setIoModal((prev) => ({
          ...prev,
          answerContent: typeof data === 'string' ? data : String(data ?? ''),
          answerError: null,
          answerLoading: false,
        }));
      })
      .catch((err) => {
        if (!mountedRef.current || ioReqSeqRef.current !== reqSeq) return;
        setIoModal((prev) => ({
          ...prev,
          answerContent: '',
          answerError: err instanceof Error ? err.message : String(err),
          answerLoading: false,
        }));
      });
  };

  const openIoModal = (index: number, initialView: IoViewMode) => {
    const reqSeq = ++ioReqSeqRef.current;
    setIoModal({
      open: true,
      index,
      activeView: initialView,
      inputContent: '',
      inputError: null,
      inputLoading: true,
      answerContent: '',
      answerError: null,
      answerLoading: true,
    });
    fetchIoPair(index, reqSeq);
  };

  const retryIoFetch = () => {
    const reqSeq = ++ioReqSeqRef.current;
    setIoModal((prev) => ({
      ...prev,
      inputError: null,
      inputLoading: true,
      answerError: null,
      answerLoading: true,
    }));
    fetchIoPair(ioModal.index, reqSeq);
  };

  const openAddTest = () => {
    testEditSeqRef.current++;
    setTestManual(true);
    setLoadingTestInput(false);
    setTestInputError(false);
    setSavingTest(false);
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
    const seq = ++testEditSeqRef.current;
    setTestManual(tst.manual !== false);
    setLoadingTestInput(false);
    setTestInputError(false);
    setSavingTest(false);
    setTestIndex(tst.index);
    setTestInput(tst.input || '');
    setTestGroup(tst.group || '');
    setTestPoints(tst.points !== undefined ? String(tst.points) : '');
    setTestDescription(tst.description || '');
    setUseInStatements(Boolean(tst.useInStatements));
    setInputForStatements(tst.inputForStatement ?? tst.inputForStatements ?? '');
    setOutputForStatements(tst.outputForStatement ?? tst.outputForStatements ?? '');
    setVerifyStatements(Boolean(tst.verifyInputOutputForStatements));
    setTestModalOpen(true);

    if (tst.input === undefined && tst.manual !== false) {
      setLoadingTestInput(true);
      try {
        const fetched = await callPolygon<string>('problem.testInput', {
          problemId: activeProblemId,
          testset,
          testIndex: tst.index,
        });
        if (!mountedRef.current || testEditSeqRef.current !== seq) return;
        setTestInput(typeof fetched === 'string' ? fetched : String(fetched ?? ''));
      } catch (err) {
        if (!mountedRef.current || testEditSeqRef.current !== seq) return;
        setTestInputError(true);
        toast.error(err instanceof Error ? err.message : String(err));
      } finally {
        if (mountedRef.current && testEditSeqRef.current === seq) setLoadingTestInput(false);
      }
    }
  };

  const handleSaveTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loadingTestInput || testInputError || savingRef.current.has('test')) return;
    savingRef.current.add('test');
    const seq = testEditSeqRef.current;
    setSavingTest(true);
    try {
      await callPolygon('problem.saveTest', {
        problemId: activeProblemId,
        testset,
        testIndex,
        ...buildTestInputParams(testManual, testInput),
        testGroup: testGroup.trim() || undefined,
        testPoints: testPoints.trim() ? Number(testPoints) : undefined,
        testDescription: testDescription.trim() || undefined,
        testUseInStatements: useInStatements,
        testInputForStatements: inputForStatements,
        testOutputForStatements: outputForStatements,
        verifyInputOutputForStatements: verifyStatements,
      });
      if (!mountedRef.current) return;
      if (isDefaultTestset) {
        updateProblemCache(activeProblemId, { sampleTests: undefined });
      }
      toast.success(t('tests.testSaved', { index: testIndex }));
      if (testEditSeqRef.current === seq) setTestModalOpen(false);
      await loadAll({ refreshSamples: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('test');
      if (mountedRef.current && testEditSeqRef.current === seq) setSavingTest(false);
    }
  };

  const handleAssignGroup = async () => {
    if (!assignGroupName.trim() || selectedTestIndices.length === 0 || savingRef.current.has('assign')) return;
    savingRef.current.add('assign');
    setAssigningGroup(true);
    try {
      await callPolygon('problem.setTestGroup', {
        problemId: activeProblemId,
        testset,
        testGroup: assignGroupName.trim(),
        testIndices: selectedTestIndices.join(','),
      });
      if (!mountedRef.current) return;
      toast.success(t('common.saved'));
      setSelectedTestIndices([]);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('assign');
      if (mountedRef.current) setAssigningGroup(false);
    }
  };

  const openEditGroup = (grp?: PolygonTestGroup) => {
    groupEditSeqRef.current++;
    setSavingGroup(false);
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
    if (savingRef.current.has('group')) return;
    savingRef.current.add('group');
    const seq = groupEditSeqRef.current;
    setSavingGroup(true);
    try {
      await callPolygon('problem.saveTestGroup', {
        problemId: activeProblemId,
        testset,
        group: grpName.trim(),
        pointsPolicy: grpPointsPolicy,
        feedbackPolicy: grpFeedbackPolicy,
        dependencies: grpDependencies.trim() || undefined,
      });
      toast.success(t('common.saved'));
      if (mountedRef.current && groupEditSeqRef.current === seq) setGroupModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      savingRef.current.delete('group');
      if (mountedRef.current && groupEditSeqRef.current === seq) setSavingGroup(false);
    }
  };

  const toggleSelectTest = (idx: number) => {
    setSelectedTestIndices((prev) =>
      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
    );
  };

  const allSelected = tests.length > 0 && selectedTestIndices.length === tests.length;
  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedTestIndices([]);
    } else {
      setSelectedTestIndices(tests.map((tst) => tst.index));
    }
  };

  const hasDataForTab = !isDefaultTestset
    ? !loading
    : subTab === 'tests'
      ? activeProblemBundle?.tests !== undefined
      : subTab === 'script'
        ? activeProblemBundle?.script !== undefined
        : activeProblemBundle?.testGroups !== undefined;

  const showTabSpinner = !hasDataForTab && (loading || isPrefetchingThis);

  const renderIoPane = (kind: 'input' | 'answer') => {
    const isInput = kind === 'input';
    const isLoadingPane = isInput ? ioModal.inputLoading : ioModal.answerLoading;
    const errMsg = isInput ? ioModal.inputError : ioModal.answerError;
    const content = isInput ? ioModal.inputContent : ioModal.answerContent;
    const label = isInput ? t('tests.input') : t('tests.answer');

    if (isLoadingPane) {
      return (
        <div className="py-16 px-4 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 flex flex-col items-center justify-center gap-3 text-center">
          <div className="relative flex items-center justify-center w-11 h-11">
            <Loader2 className="w-5 h-5 text-neutral-500 animate-spin" />
          </div>
          <div className="text-sm font-medium text-neutral-700 dark:text-neutral-200">
            {t('common.fetching')} ({label})
          </div>
        </div>
      );
    }

    if (errMsg) {
      return (
        <div className="p-5 rounded-md border border-rose-500/35 bg-rose-500/10 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <div className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                {label}
              </div>
              <p className="text-sm font-mono text-rose-700/90 dark:text-rose-200 break-words leading-relaxed">
                {errMsg}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={retryIoFetch}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-sm font-medium rounded-lg border border-rose-500/40 bg-white dark:bg-neutral-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t('common.reload')}</span>
          </button>
        </div>
      );
    }

    if (content === '') {
      return (
        <div className="p-6 rounded-md border border-amber-500/35 bg-amber-500/10 flex items-start gap-3">
          <Info className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="text-sm font-semibold text-amber-800 dark:text-amber-200">
              {label}: {t('common.empty')}
            </div>
            <p className="text-xs text-amber-800/80 dark:text-amber-300/90 leading-relaxed">
              {isInput
                ? 'Polygon returned an empty test input for this test.'
                : 'Polygon returned an empty output/answer. Make sure a Main correct solution (MA) is configured and tests are generated on Polygon.'}
            </p>
          </div>
        </div>
      );
    }

    return (
      <CodeEditor
        value={content}
        readOnly
        label={label}
        minHeight={ioModal.activeView === 'split' ? '340px' : '380px'}
        className="[&_textarea]:text-sm [&_textarea]:leading-6"
      />
    );
  };

  return (
    <div className="space-y-6">
      {/* Header with Testset Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-50 flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-md bg-neutral-500/15 text-neutral-600 dark:text-neutral-400 border border-neutral-500/25">
              <ListChecks className="w-5 h-5" />
            </span>
            <span>{t('tests.title')}</span>
          </h1>
          <div className="flex flex-wrap items-center gap-2.5 mt-1.5 text-sm text-neutral-600 dark:text-neutral-300">
            <span className="font-mono font-semibold text-neutral-600 dark:text-neutral-400">
              Problem #{activeProblemId}
            </span>
            <span className="text-neutral-300 dark:text-neutral-600">•</span>
            <span>{t('common.itemsCount', { count: tests.length })}</span>
            {groupsEnabled && <Badge tone="sky">{t('tests.groupsEnabled')}</Badge>}
            {pointsEnabled && <Badge tone="emerald">{t('tests.pointsEnabled')}</Badge>}
            {isPrefetchingThis && problemPrefetchState ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-neutral-500/15 border border-neutral-500/30 text-xs font-medium text-neutral-700 dark:text-neutral-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>
                  {t('problems.fetchingProblem', {
                    id: activeProblemId,
                    loaded: problemPrefetchState.loadedCount,
                    total: problemPrefetchState.totalCount,
                  })}
                </span>
              </span>
            ) : isDefaultTestset && activeProblemBundle?.tests !== undefined && !loading ? (
              <Badge tone="emerald">
                <Zap className="w-3 h-3" />
                {t('problems.cachedReady')}
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 px-3 h-10 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900">
            <label
              htmlFor="testset-selector"
              className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400"
            >
              {t('tests.testset')}
            </label>
            <input
              id="testset-selector"
              type="text"
              value={testset}
              onChange={(e) => setTestset(e.target.value)}
              className="w-28 bg-transparent text-sm font-mono font-semibold text-neutral-900 dark:text-neutral-100 focus:outline-none"
            />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAll({ refreshSamples: true })}
            className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={cn('w-4 h-4', (loading || isPrefetchingThis) && 'animate-spin')} />
            <span>{t('common.refresh')}</span>
          </button>
        </div>
      </div>

      {/* Top Segmented Tabs + Contextual Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-700/80 bg-neutral-100 dark:bg-neutral-900/90 p-1.5">
          <button
            type="button"
            onClick={() => setSubTab('tests')}
            className={cn(
              'inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors',
              subTab === 'tests'
                ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-white/70 dark:hover:bg-neutral-800'
            )}
          >
            <ListChecks className="w-4 h-4" />
            <span>{t('tests.testsList')}</span>
            <span
              className={cn(
                'px-2 py-0.5 text-xs font-mono font-semibold rounded-md',
                subTab === 'tests'
                  ? 'bg-white/20 text-white'
                  : 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
              )}
            >
              {tests.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('script')}
            className={cn(
              'inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors',
              subTab === 'script'
                ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-white/70 dark:hover:bg-neutral-800'
            )}
          >
            <FileTerminal className="w-4 h-4" />
            <span>{t('tests.script')}</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('groups')}
            className={cn(
              'inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors',
              subTab === 'groups'
                ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white hover:bg-white/70 dark:hover:bg-neutral-800'
            )}
          >
            <Layers className="w-4 h-4" />
            <span>
              {t('tests.testGroups')} &amp; {t('tests.points')}
            </span>
            <span
              className={cn(
                'px-2 py-0.5 text-xs font-mono font-semibold rounded-md',
                subTab === 'groups'
                  ? 'bg-white/20 text-white'
                  : 'bg-neutral-200/80 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300'
              )}
            >
              {groups.length}
            </span>
          </button>
        </div>

        {subTab === 'tests' && (
          <button
            type="button"
            onClick={openAddTest}
            className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-md bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-neutral-100 dark:hover:bg-white dark:text-neutral-950 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{t('tests.addTest')}</span>
          </button>
        )}

        {subTab === 'groups' && (
          <button
            type="button"
            onClick={() => openEditGroup()}
            className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-md bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-neutral-100 dark:hover:bg-white dark:text-neutral-950 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{t('tests.addGroup')}</span>
          </button>
        )}
      </div>

      {showTabSpinner ? (
        <div
          className={cn(
            CARD_CLS,
            'py-20 px-6 flex flex-col items-center justify-center gap-4 text-center'
          )}
        >
          <div className="relative flex items-center justify-center w-14 h-14">
            <Loader2 className="w-6 h-6 text-neutral-500 animate-spin" />
          </div>
          <div className="space-y-1">
            <div className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              {isPrefetchingThis && problemPrefetchState
                ? t('problems.fetchingProblem', {
                    id: activeProblemId,
                    loaded: problemPrefetchState.loadedCount,
                    total: problemPrefetchState.totalCount,
                  })
                : t('common.fetching')}
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 font-mono">
              Problem #{activeProblemId} • {testset}
            </p>
          </div>
          {isPrefetchingThis && problemPrefetchState && problemPrefetchState.totalCount > 0 && (
            <div className="w-full max-w-xs h-2 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
              <div
                className="h-full bg-neutral-500 transition-all duration-300 rounded-full"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      (problemPrefetchState.loadedCount / problemPrefetchState.totalCount) * 100
                    )
                  )}%`,
                }}
              />
            </div>
          )}
        </div>
      ) : (
        <>
          {/* TESTS LIST TAB */}
          {subTab === 'tests' && (
            <div className="space-y-4">
              {/* Bulk Assign Bar */}
              {selectedTestIndices.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg border border-neutral-500/40 bg-neutral-500/10 dark:bg-neutral-500/15">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                    <CheckSquare className="w-4 h-4 text-neutral-600 dark:text-neutral-400" />
                    <span>{selectedTestIndices.length} selected</span>
                    <button
                      type="button"
                      onClick={() => setSelectedTestIndices([])}
                      className="p-1 rounded-lg hover:bg-neutral-500/20 text-neutral-700 dark:text-neutral-300 transition-colors"
                      title={t('common.cancel')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={assignGroupName}
                      onChange={(e) => setAssignGroupName(e.target.value)}
                      placeholder={t('tests.groupName')}
                      className="w-40 h-9 px-3 text-sm font-mono rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-500/40"
                    />
                    <button
                      type="button"
                      disabled={assigningGroup || !assignGroupName.trim()}
                      onClick={() => void handleAssignGroup()}
                      className="inline-flex items-center gap-1.5 h-9 px-4 text-sm font-semibold rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-neutral-100 dark:hover:bg-white dark:text-neutral-950 disabled:opacity-50 transition-colors"
                    >
                      {assigningGroup && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>{t('tests.assignGroup')}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className={cn(CARD_CLS, 'overflow-hidden')}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-neutral-200 dark:border-neutral-700/80 bg-neutral-50 dark:bg-neutral-800/70 text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
                        <th className="py-3.5 px-4 w-10">
                          <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={toggleSelectAll}
                            aria-label="Select all tests"
                            className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 text-neutral-600"
                          />
                        </th>
                        <th className="py-3.5 px-4">{t('tests.testIndex')}</th>
                        <th className="py-3.5 px-4">Type</th>
                        <th className="py-3.5 px-4">
                          {t('tests.group')} / {t('tests.points')}
                        </th>
                        <th className="py-3.5 px-4">{t('tests.description')} / Script</th>
                        <th className="py-3.5 px-4 text-right">{t('common.actions')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                      {tests.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-14 text-center text-sm text-neutral-500 dark:text-neutral-400"
                          >
                            {t('tests.noTests', { testset })}
                          </td>
                        </tr>
                      ) : (
                        tests.map((tst) => (
                          <tr
                            key={tst.index}
                            className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/60 transition-colors"
                          >
                            <td className="py-3.5 px-4">
                              <input
                                type="checkbox"
                                checked={selectedTestIndices.includes(tst.index)}
                                onChange={() => toggleSelectTest(tst.index)}
                                className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 text-neutral-600"
                              />
                            </td>
                            <td className="py-3.5 px-4 font-mono font-semibold text-neutral-900 dark:text-neutral-100">
                              <div className="flex items-center gap-2">
                                <span>#{tst.index}</span>
                                {tst.useInStatements && (
                                  <span title={t('tests.useInStatements')}>
                                    <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <Badge tone={tst.manual ? 'indigo' : 'neutral'}>
                                {tst.manual ? t('tests.manual') : t('tests.generated')}
                              </Badge>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2 flex-wrap">
                                {tst.group && <Badge tone="sky">{tst.group}</Badge>}
                                {tst.points !== undefined && (
                                  <Badge tone="emerald">{tst.points} pts</Badge>
                                )}
                                {!tst.group && tst.points === undefined && (
                                  <span className="text-neutral-400 dark:text-neutral-500">—</span>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-sm text-neutral-600 dark:text-neutral-300 max-w-md truncate">
                              {tst.description || tst.scriptLine || '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openIoModal(tst.index, 'input')}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                                  title={t('tests.viewInput')}
                                >
                                  <Eye className="w-3.5 h-3.5 text-sky-500" />
                                  <span>In</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openIoModal(tst.index, 'answer')}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                                  title={t('tests.viewAnswer')}
                                >
                                  <Eye className="w-3.5 h-3.5 text-emerald-500" />
                                  <span>Out</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openIoModal(tst.index, 'split')}
                                  className="p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                                  title={`${t('tests.input')} / ${t('tests.answer')}`}
                                >
                                  <Columns2 className="w-3.5 h-3.5 text-neutral-500" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void openEditTest(tst)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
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
            </div>
          )}

          {/* GENERATOR SCRIPT TAB */}
          {subTab === 'script' && (
            <div className={cn(CARD_CLS, 'p-6 space-y-4')}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                    <FileTerminal className="w-5 h-5 text-neutral-500" />
                    <span>
                      {t('tests.script')} ({testset})
                    </span>
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={savingScript}
                  onClick={() => void handleSaveScript()}
                  className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-md bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-neutral-100 dark:hover:bg-white dark:text-neutral-950 disabled:opacity-50 transition-colors"
                >
                  {savingScript ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>{t('tests.saveScript')}</span>
                </button>
              </div>
              <CodeEditor
                value={script}
                onChange={(value) => { scriptDirtyRef.current = true; setScript(value); }}
                placeholder={t('tests.scriptPlaceholder')}
                label={`script (${testset})`}
                minHeight="460px"
                className="[&_textarea]:text-sm [&_textarea]:leading-6"
              />
            </div>
          )}

          {/* GROUPS & POINTS TAB */}
          {subTab === 'groups' && (
            <div className="space-y-6">
              {/* Groups & Points Toggles */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label
                  className={cn(
                    CARD_CLS,
                    'p-5 flex items-center justify-between gap-4 cursor-pointer hover:border-neutral-400/70 transition-colors'
                  )}
                >
                  <div className="space-y-1">
                    <div className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                      {t('tests.groupsEnabled')}
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                      {t('tests.testset')}: {testset}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <Badge tone={groupsEnabled ? 'emerald' : 'neutral'}>
                      {groupsEnabled ? t('common.enabled') : t('common.disabled')}
                    </Badge>
                    <input
                      type="checkbox"
                      checked={groupsEnabled}
                      onChange={(e) => void handleToggleGroups(e.target.checked)}
                      className="h-5 w-5 rounded border-neutral-300 dark:border-neutral-600 text-neutral-600"
                    />
                  </div>
                </label>

                <label
                  className={cn(
                    CARD_CLS,
                    'p-5 flex items-center justify-between gap-4 cursor-pointer hover:border-neutral-400/70 transition-colors'
                  )}
                >
                  <div className="space-y-1">
                    <div className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                      {t('tests.pointsEnabled')}
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                      Problem #{activeProblemId}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <Badge tone={pointsEnabled ? 'emerald' : 'neutral'}>
                      {pointsEnabled ? t('common.enabled') : t('common.disabled')}
                    </Badge>
                    <input
                      type="checkbox"
                      checked={pointsEnabled}
                      onChange={(e) => void handleTogglePoints(e.target.checked)}
                      className="h-5 w-5 rounded border-neutral-300 dark:border-neutral-600 text-neutral-600"
                    />
                  </div>
                </label>
              </div>

              {/* Groups Table */}
              <div className={cn(CARD_CLS, 'overflow-hidden')}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-neutral-200 dark:border-neutral-700/80 bg-neutral-50 dark:bg-neutral-800/70 text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
                        <th className="py-3.5 px-4">{t('tests.groupName')}</th>
                        <th className="py-3.5 px-4">{t('tests.pointsPolicy')}</th>
                        <th className="py-3.5 px-4">{t('tests.feedbackPolicy')}</th>
                        <th className="py-3.5 px-4">{t('tests.dependencies')}</th>
                        <th className="py-3.5 px-4 text-right">{t('common.actions')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                      {groups.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="py-14 text-center text-sm text-neutral-500 dark:text-neutral-400"
                          >
                            {t('common.empty')}
                          </td>
                        </tr>
                      ) : (
                        groups.map((grp) => (
                          <tr
                            key={grp.name}
                            className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/60 transition-colors"
                          >
                            <td className="py-3.5 px-4 font-mono font-semibold text-neutral-600 dark:text-neutral-400">
                              {grp.name}
                            </td>
                            <td className="py-3.5 px-4">
                              <Badge tone="neutral">{grp.pointsPolicy || '—'}</Badge>
                            </td>
                            <td className="py-3.5 px-4">
                              <Badge tone="sky">{grp.feedbackPolicy || '—'}</Badge>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-neutral-600 dark:text-neutral-300">
                              {(grp.dependencies ?? []).join(', ') || '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => openEditGroup(grp)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>{t('common.edit')}</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* View Test Input / Output (Answer) Modal */}
      <Modal
        open={ioModal.open}
        onClose={() => { ioReqSeqRef.current++; setIoModal((prev) => ({ ...prev, open: false })); }}
        title={`Test #${ioModal.index} — ${t('tests.input')} & ${t('tests.answer')}`}
        subtitle={`${t('tests.testset')}: ${testset}`}
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() =>
                void api.downloadPolygon(
                  'problem.testInput',
                  { problemId: activeProblemId, testset, testIndex: ioModal.index },
                  `test_${ioModal.index}.in`
                )
              }
              className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            >
              <Download className="w-4 h-4 text-sky-500" />
              <span>.in</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void api.downloadPolygon(
                  'problem.testAnswer',
                  { problemId: activeProblemId, testset, testIndex: ioModal.index },
                  `test_${ioModal.index}.ans`
                )
              }
              className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            >
              <Download className="w-4 h-4 text-emerald-500" />
              <span>.ans</span>
            </button>
            <button
              type="button"
              onClick={() => setIoModal((prev) => ({ ...prev, open: false }))}
              className="h-10 px-5 text-sm font-semibold rounded-md bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-neutral-100 dark:hover:bg-white dark:text-neutral-950 transition-colors"
            >
              {t('common.close')}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {/* Input | Output (Answer) | Split Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 rounded-md border border-neutral-200 dark:border-neutral-700/80 bg-neutral-100 dark:bg-neutral-950 p-1">
              <button
                type="button"
                onClick={() => setIoModal((prev) => ({ ...prev, activeView: 'input' }))}
                className={cn(
                  'inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors',
                  ioModal.activeView === 'input'
                    ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                    : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                )}
              >
                <span>{t('tests.input')}</span>
                {ioModal.inputLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              </button>
              <button
                type="button"
                onClick={() => setIoModal((prev) => ({ ...prev, activeView: 'answer' }))}
                className={cn(
                  'inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors',
                  ioModal.activeView === 'answer'
                    ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                    : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                )}
              >
                <span>{t('tests.answer')}</span>
                {ioModal.answerLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {!ioModal.answerLoading && ioModal.answerError && (
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setIoModal((prev) => ({ ...prev, activeView: 'split' }))}
                className={cn(
                  'inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors',
                  ioModal.activeView === 'split'
                    ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                    : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                )}
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>{t('statements.splitView')}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={retryIoFetch}
              disabled={ioModal.inputLoading || ioModal.answerLoading}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-sm font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50 transition-colors"
            >
              <RefreshCw
                className={cn(
                  'w-3.5 h-3.5',
                  (ioModal.inputLoading || ioModal.answerLoading) && 'animate-spin'
                )}
              />
              <span>{t('common.reload')}</span>
            </button>
          </div>

          {ioModal.activeView === 'split' ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>{renderIoPane('input')}</div>
              <div>{renderIoPane('answer')}</div>
            </div>
          ) : ioModal.activeView === 'input' ? (
            renderIoPane('input')
          ) : (
            renderIoPane('answer')
          )}
        </div>
      </Modal>

      {/* Add / Edit Manual Test Modal */}
      <Modal
        open={testModalOpen}
        onClose={() => { if (!savingTest) { testEditSeqRef.current++; setTestModalOpen(false); } }}
        title={`${t('tests.editTest')} #${testIndex}`}
        size="xl"
        footer={
          <>
            <button
              type="button"
              disabled={savingTest}
              onClick={() => { testEditSeqRef.current++; setTestModalOpen(false); }}
              className="h-10 px-4 text-sm font-medium rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="save-test-form"
              disabled={savingTest || loadingTestInput || testInputError}
              className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-md bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-neutral-100 dark:hover:bg-white dark:text-neutral-950 disabled:opacity-50 transition-colors"
            >
              {savingTest ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{savingTest ? t('common.saving') : t('common.save')}</span>
            </button>
          </>
        }
      >
        <form id="save-test-form" onSubmit={handleSaveTest} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-200 mb-1.5">
                {t('tests.testIndex')}
              </label>
              <input
                type="number"
                min={1}
                value={testIndex}
                onChange={(e) => setTestIndex(Number(e.target.value))}
                className={cn(INPUT_CLS, 'font-mono')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-200 mb-1.5">
                {t('tests.group')}
              </label>
              <input
                type="text"
                value={testGroup}
                onChange={(e) => setTestGroup(e.target.value)}
                placeholder="sample"
                className={cn(INPUT_CLS, 'font-mono')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-200 mb-1.5">
                {t('tests.points')}
              </label>
              <input
                type="number"
                step="any"
                value={testPoints}
                onChange={(e) => setTestPoints(e.target.value)}
                placeholder="10"
                className={cn(INPUT_CLS, 'font-mono')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-200 mb-1.5">
                {t('tests.description')}
              </label>
              <input
                type="text"
                value={testDescription}
                onChange={(e) => setTestDescription(e.target.value)}
                placeholder="Sample #1"
                className={INPUT_CLS}
              />
            </div>
          </div>

          {!testManual && <p className="text-sm text-neutral-600 dark:text-neutral-400">{t.raw('tests.generatedInputHint')}</p>}
          <CodeEditor
            value={testInput}
            onChange={setTestInput}
            readOnly={!testManual || loadingTestInput || testInputError}
            label={t('tests.input')}
            minHeight="220px"
            className="[&_textarea]:text-sm [&_textarea]:leading-6"
          />

          <div className="space-y-4 p-4 rounded-md border border-neutral-200 dark:border-neutral-700/80 bg-neutral-50 dark:bg-neutral-950/70">
            <div className="flex flex-wrap gap-6">
              <label className="inline-flex items-center gap-2.5 text-sm font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useInStatements}
                  onChange={(e) => setUseInStatements(e.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 text-neutral-600"
                />
                <span>{t('tests.useInStatements')}</span>
              </label>
              <label className="inline-flex items-center gap-2.5 text-sm font-medium text-neutral-700 dark:text-neutral-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifyStatements}
                  onChange={(e) => setVerifyStatements(e.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-600 text-neutral-600"
                />
                <span>{t('tests.verifyStatements')}</span>
              </label>
            </div>

            {useInStatements && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-300 mb-1.5">
                    {t('tests.inputForStatements')} ({t('common.optional')})
                  </label>
                  <textarea
                    rows={4}
                    value={inputForStatements}
                    onChange={(e) => setInputForStatements(e.target.value)}
                    className="w-full p-3 text-sm font-mono leading-relaxed rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-500/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-300 mb-1.5">
                    {t('tests.outputForStatements')} ({t('common.optional')})
                  </label>
                  <textarea
                    rows={4}
                    value={outputForStatements}
                    onChange={(e) => setOutputForStatements(e.target.value)}
                    className="w-full p-3 text-sm font-mono leading-relaxed rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-500/40"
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
        onClose={() => { if (!savingGroup) { groupEditSeqRef.current++; setGroupModalOpen(false); } }}
        title={t('tests.addGroup')}
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={savingGroup}
              onClick={() => { groupEditSeqRef.current++; setGroupModalOpen(false); }}
              className="h-10 px-4 text-sm font-medium rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="save-group-form"
              disabled={savingGroup}
              className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-md bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-neutral-100 dark:hover:bg-white dark:text-neutral-950 disabled:opacity-50 transition-colors"
            >
              {savingGroup ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{savingGroup ? t('common.saving') : t('common.save')}</span>
            </button>
          </>
        }
      >
        <form id="save-group-form" onSubmit={handleSaveGroup} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-200 mb-1.5">
              {t('tests.groupName')}
            </label>
            <input
              type="text"
              value={grpName}
              onChange={(e) => setGrpName(e.target.value)}
              placeholder="1"
              className={cn(INPUT_CLS, 'font-mono')}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-200 mb-1.5">
              {t('tests.pointsPolicy')}
            </label>
            <select
              value={grpPointsPolicy}
              onChange={(e) =>
                setGrpPointsPolicy(e.target.value as 'COMPLETE_GROUP' | 'EACH_TEST')
              }
              className={INPUT_CLS}
            >
              <option value="COMPLETE_GROUP">{t('tests.pointsPolicyCompleteGroup')}</option>
              <option value="EACH_TEST">{t('tests.pointsPolicyEachTest')}</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-200 mb-1.5">
              {t('tests.feedbackPolicy')}
            </label>
            <select
              value={grpFeedbackPolicy}
              onChange={(e) =>
                setGrpFeedbackPolicy(
                  e.target.value as 'NONE' | 'POINTS' | 'ICPC' | 'COMPLETE'
                )
              }
              className={INPUT_CLS}
            >
              <option value="NONE">{t('tests.feedbackNone')}</option>
              <option value="POINTS">{t('tests.feedbackPoints')}</option>
              <option value="ICPC">{t('tests.feedbackIcpc')}</option>
              <option value="COMPLETE">{t('tests.feedbackComplete')}</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-200 mb-1.5">
              {t('tests.dependencies')}
            </label>
            <input
              type="text"
              value={grpDependencies}
              onChange={(e) => setGrpDependencies(e.target.value)}
              placeholder={t('tests.dependenciesPlaceholder')}
              className={cn(INPUT_CLS, 'font-mono')}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
