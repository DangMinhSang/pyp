import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CloudUpload,
  Columns2,
  Copy,
  Eye,
  FileText,
  FolderGit2,
  Globe,
  Image as ImageIcon,
  Loader2,
  Moon,
  PenLine,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Sparkles,
  Sun,
  Upload,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { renderPolygonLatex, validateStatementName } from '../lib/latexPreview';
import { cn, copyToClipboard, formatBytes, QUICK_STATEMENT_LANGUAGES } from '../lib/utils';
import { Badge } from '../components/Badge';
import { EmptyProblemState } from '../components/EmptyProblemState';
import { Modal } from '../components/Modal';
import { DualRingSpinner, FetchingCard } from '../components/Spinner';
import type {
  PolygonFile,
  PolygonStatement,
  PolygonTest,
  ProblemInfo,
  ProblemWorkspace,
} from '../types/polygon';

type EditorFieldKey =
  | 'legend'
  | 'input'
  | 'output'
  | 'interaction'
  | 'scoring'
  | 'notes'
  | 'tutorial';

type SectionFocus = 'all' | 'legend' | 'io' | 'interaction' | 'notes' | 'resources';

interface LatexSnippet {
  label: string;
  insert: string;
  title: string;
}

const LATEX_SNIPPETS: LatexSnippet[] = [
  { label: '$x$', insert: '$ $', title: 'Inline math' },
  { label: '$$', insert: '\n$$\n\n$$\n', title: 'Display math' },
  { label: '\\t{}', insert: '\\t{}', title: 'Monospace / code' },
  { label: '\\bf{}', insert: '\\bf{}', title: 'Bold' },
  { label: '\\it{}', insert: '\\it{}', title: 'Italic' },
  {
    label: 'itemize',
    insert: '\n\\begin{itemize}\n\\item \n\\item \n\\end{itemize}\n',
    title: 'Bullet list',
  },
  { label: '\\le', insert: '\\le ', title: 'Less or equal' },
  { label: '\\ge', insert: '\\ge ', title: 'Greater or equal' },
  { label: '\\dots', insert: '\\dots ', title: 'Ellipsis' },
  {
    label: '\\includegraphics',
    insert: '\\includegraphics[width=8cm]{image.png}',
    title: 'Insert image resource',
  },
];

function emptyStatement(): PolygonStatement {
  return {
    encoding: 'UTF-8',
    name: '',
    legend: '',
    input: '',
    output: '',
    interaction: '',
    scoring: '',
    notes: '',
    tutorial: '',
  };
}

interface RenderedStatementHtml {
  legend: string;
  input: string;
  output: string;
  interaction: string;
  scoring: string;
  notes: string;
  tutorial: string;
}

const EMPTY_RENDERED_HTML: RenderedStatementHtml = {
  legend: '',
  input: '',
  output: '',
  interaction: '',
  scoring: '',
  notes: '',
  tutorial: '',
};

// Lightweight in-memory LRU cache (max 32 entries) so switching languages
// (e.g. vi <-> en <-> zh) renders compiled KaTeX HTML in 0ms!
const PREVIEW_LRU_MAX = 32;
const previewHtmlLruCache = new Map<string, RenderedStatementHtml>();

function buildPreviewCacheKey(st: PolygonStatement): string {
  return [
    st.legend || '',
    st.input || '',
    st.output || '',
    st.interaction || '',
    st.scoring || '',
    st.notes || '',
    st.tutorial || '',
  ].join('\u0000');
}

function getCachedPreviewHtml(key: string): RenderedStatementHtml | undefined {
  const hit = previewHtmlLruCache.get(key);
  if (!hit) return undefined;
  // Refresh LRU recency
  previewHtmlLruCache.delete(key);
  previewHtmlLruCache.set(key, hit);
  return hit;
}

function setCachedPreviewHtml(key: string, value: RenderedStatementHtml): void {
  if (previewHtmlLruCache.has(key)) {
    previewHtmlLruCache.delete(key);
  } else if (previewHtmlLruCache.size >= PREVIEW_LRU_MAX) {
    const oldestKey = previewHtmlLruCache.keys().next().value;
    if (oldestKey !== undefined) {
      previewHtmlLruCache.delete(oldestKey);
    }
  }
  previewHtmlLruCache.set(key, value);
}

function compileStatementHtml(st: PolygonStatement): RenderedStatementHtml {
  return {
    legend: renderPolygonLatex(st.legend || ''),
    input: renderPolygonLatex(st.input || ''),
    output: renderPolygonLatex(st.output || ''),
    interaction: renderPolygonLatex(st.interaction || ''),
    scoring: renderPolygonLatex(st.scoring || ''),
    notes: renderPolygonLatex(st.notes || ''),
    tutorial: renderPolygonLatex(st.tutorial || ''),
  };
}

export function StatementEditorView() {
  const {
    activeProblemId,
    activeProblemBundle,
    problemPrefetchState,
    prefetchProblem,
    updateProblemCache,
    workspaceDir,
    toast,
  } = useApp();
  const { t, polygonLanguages, getPolygonLangInfo, getPreviewLabels } = useI18n();

  const [sourceMode, setSourceMode] = useState<'polygon' | 'workspace'>(
    activeProblemId ? 'polygon' : 'workspace'
  );
  const [viewMode, setViewMode] = useState<'split' | 'editor' | 'preview'>('split');
  const [sectionFocus, setSectionFocus] = useState<SectionFocus>('all');
  const [paperPreview, setPaperPreview] = useState(true);

  const [statements, setStatements] = useState<Record<string, PolygonStatement>>({});
  const [activeLang, setActiveLang] = useState<string>('');
  const [problemInfo, setProblemInfo] = useState<ProblemInfo>({
    inputFile: 'stdin',
    outputFile: 'stdout',
    timeLimit: 1000,
    memoryLimit: 256,
    interactive: false,
  });
  const [sampleTests, setSampleTests] = useState<Array<{ index?: number; input: string; output: string }>>([]);
  const [samplesLoading, setSamplesLoading] = useState(false);
  const [resources, setResources] = useState<PolygonFile[]>([]);
  const [workspaceProject, setWorkspaceProject] = useState<ProblemWorkspace | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pushingAll, setPushingAll] = useState(false);
  const [uploadingResource, setUploadingResource] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Add language modal
  const [addLangModalOpen, setAddLangModalOpen] = useState(false);
  const [langSearch, setLangSearch] = useState('');
  const [customLang, setCustomLang] = useState('');
  const [useStarter, setUseStarter] = useState(true);

  // Track last focused textarea for LaTeX snippet toolbar insertion
  const [focusedField, setFocusedField] = useState<EditorFieldKey>('legend');
  const fieldRefs = useRef<Partial<Record<EditorFieldKey, HTMLTextAreaElement | null>>>({});

  const loadFromPolygon = useCallback(async () => {
    if (!activeProblemId) return;
    setLoading(true);
    try {
      const bundle = await prefetchProblem(activeProblemId, { force: true });
      if (bundle) {
        const map = bundle.statements && typeof bundle.statements === 'object' ? bundle.statements : {};
        setStatements(map);
        const langs = Object.keys(map);
        setActiveLang((prev) => (prev && map[prev] ? prev : langs[0] || ''));
        if (bundle.info) setProblemInfo(bundle.info);
        if (Array.isArray(bundle.statementResources)) setResources(bundle.statementResources);
        if (Array.isArray(bundle.sampleTests)) {
          setSampleTests(bundle.sampleTests);
        } else if (Array.isArray(bundle.tests)) {
          const examples = bundle.tests
            .filter((tst) => tst.useInStatements)
            .slice(0, 8)
            .map((tst) => ({
              index: tst.index,
              input: tst.inputForStatement || tst.inputForStatements || tst.input || '',
              output: tst.outputForStatement || tst.outputForStatements || '',
            }));
          setSampleTests(examples);
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [activeProblemId, prefetchProblem, toast]);

  const loadFromWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getWorkspace(workspaceDir || undefined);
      if (res.exists && res.project) {
        setWorkspaceProject(res.project);
        const map: Record<string, PolygonStatement> = {};
        for (const [lang, st] of Object.entries(res.project.statements ?? {})) {
          map[lang] = {
            encoding: st.encoding || 'UTF-8',
            name: st.name || '',
            legend: st.legend || '',
            input: st.input || '',
            output: st.output || '',
            interaction: st.interaction || '',
            scoring: st.scoring || '',
            notes: st.notes || '',
            tutorial: st.tutorial || '',
          };
        }
        setStatements(map);
        const langs = Object.keys(map);
        setActiveLang((prev) => (prev && map[prev] ? prev : langs[0] || ''));
        if (res.project.info) setProblemInfo(res.project.info);
        const wsResources = (res.project.resources ?? []).map((r) =>
          typeof r === 'string'
            ? { name: r, length: 0, modificationTimeSeconds: 0 }
            : { name: r.name, length: r.size ?? 0, modificationTimeSeconds: 0 }
        );
        setResources(wsResources);
        const examples = (res.project.tests ?? [])
          .filter((tst) => tst.useInStatements)
          .slice(0, 8)
          .map((tst) => ({
            index: tst.index,
            input: tst.inputForStatement || tst.inputForStatements || tst.input || '',
            output: tst.outputForStatement || tst.outputForStatements || tst.answer || '',
          }));
        setSampleTests(examples);
      } else {
        setWorkspaceProject(null);
        setStatements({});
        setActiveLang('');
        setResources([]);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [workspaceDir, toast]);

  // Hydrate immediately from prefetched activeProblemBundle when in Polygon mode (0ms instant!)
  useEffect(() => {
    if (sourceMode !== 'polygon') {
      void loadFromWorkspace();
      return;
    }
    if (!activeProblemId) return;

    if (activeProblemBundle) {
      if (activeProblemBundle.statements) {
        const map = activeProblemBundle.statements;
        setStatements(map);
        const langs = Object.keys(map);
        setActiveLang((prev) => (prev && map[prev] ? prev : langs[0] || ''));
      }
      if (activeProblemBundle.info) {
        setProblemInfo(activeProblemBundle.info);
      }
      if (activeProblemBundle.statementResources) {
        setResources(activeProblemBundle.statementResources);
      }
      if (activeProblemBundle.sampleTests !== undefined) {
        setSampleTests(activeProblemBundle.sampleTests);
        setSamplesLoading(false);
      } else if (activeProblemBundle.tests) {
        const candidates = activeProblemBundle.tests
          .filter((tst) => tst.useInStatements)
          .slice(0, 8);
        setSampleTests(
          candidates.map((tst) => ({
            index: tst.index,
            input: tst.inputForStatement || tst.inputForStatements || tst.input || '',
            output: tst.outputForStatement || tst.outputForStatements || '',
          }))
        );
        const isPrefetching =
          loading || Boolean(problemPrefetchState?.loading);
        setSamplesLoading(isPrefetching && candidates.length > 0);

        // If bundle was populated without sampleTests (e.g., cache invalidated after saving a test),
        // fetch missing sample inputs/answers cleanly and update cache!
        if (!isPrefetching && candidates.length > 0) {
          let cancelled = false;
          setSamplesLoading(true);
          Promise.all(
            candidates.map(async (tst) => {
              const inlineIn = tst.inputForStatement || tst.inputForStatements || tst.input || '';
              const inlineOut = tst.outputForStatement || tst.outputForStatements || '';
              const [inR, outR] = await Promise.allSettled([
                inlineIn
                  ? Promise.resolve(inlineIn)
                  : api.callPolygon<string>('problem.testInput', {
                      problemId: activeProblemId,
                      testset: 'tests',
                      testIndex: tst.index,
                    }),
                inlineOut
                  ? Promise.resolve(inlineOut)
                  : api.callPolygon<string>('problem.testAnswer', {
                      problemId: activeProblemId,
                      testset: 'tests',
                      testIndex: tst.index,
                    }),
              ]);
              return {
                index: tst.index,
                input:
                  inR.status === 'fulfilled' && typeof inR.value === 'string'
                    ? inR.value
                    : inlineIn,
                output:
                  outR.status === 'fulfilled' && typeof outR.value === 'string'
                    ? outR.value
                    : inlineOut,
              };
            })
          )
            .then((resolved) => {
              if (!cancelled) {
                setSampleTests(resolved);
                updateProblemCache(activeProblemId, { sampleTests: resolved });
              }
            })
            .finally(() => {
              if (!cancelled) setSamplesLoading(false);
            });
          return () => {
            cancelled = true;
          };
        }
      }
    } else if (!problemPrefetchState?.loading) {
      void prefetchProblem(activeProblemId);
    }
  }, [
    sourceMode,
    activeProblemId,
    activeProblemBundle,
    problemPrefetchState?.loading,
    problemPrefetchState?.problemId,
    prefetchProblem,
    updateProblemCache,
    loadFromWorkspace,
  ]);

  const currentStatement: PolygonStatement = activeLang
    ? statements[activeLang] ?? emptyStatement()
    : emptyStatement();

  const nameValidation = useMemo(
    () => validateStatementName(currentStatement.name ?? ''),
    [currentStatement.name]
  );

  const updateCurrentField = (field: keyof PolygonStatement, value: string) => {
    if (!activeLang) return;
    setStatements((prev) => ({
      ...prev,
      [activeLang]: {
        ...(prev[activeLang] ?? emptyStatement()),
        [field]: value,
      },
    }));
  };

  const handleAddLanguage = (langRaw: string, closeModal = true) => {
    const lang = langRaw.trim().toLowerCase();
    if (!lang) return;
    if (statements[lang]) {
      setActiveLang(lang);
      toast.info(t('statements.languageAlreadyExists', { lang }));
      if (closeModal) setAddLangModalOpen(false);
      return;
    }
    const langInfo = getPolygonLangInfo(lang);
    const starter = useStarter ? langInfo?.starterTemplate : undefined;
    setStatements((prev) => ({
      ...prev,
      [lang]: {
        encoding: langInfo?.encoding || 'UTF-8',
        name: starter?.name || '',
        legend: starter?.legend || '',
        input: starter?.input || '',
        output: starter?.output || '',
        interaction: starter?.interaction || '',
        scoring: starter?.scoring || '',
        notes: starter?.notes || '',
        tutorial: starter?.tutorial || '',
      },
    }));
    setActiveLang(lang);
    setCustomLang('');
    if (closeModal) setAddLangModalOpen(false);
  };

  const handleStartMultiLangSample = () => {
    const viInfo = getPolygonLangInfo('vietnamese');
    const enInfo = getPolygonLangInfo('english');
    setStatements({
      vietnamese: {
        encoding: 'UTF-8',
        name: viInfo?.starterTemplate.name || 'Tổng Hai Số',
        legend:
          viInfo?.starterTemplate.legend ||
          'Cho hai số nguyên $a$ và $b$ ($1 \\le a, b \\le 10^9$). Hãy tính tổng $a + b$.',
        input: viInfo?.starterTemplate.input || 'Một dòng chứa hai số nguyên $a$ và $b$.',
        output: viInfo?.starterTemplate.output || 'In ra một số nguyên duy nhất là giá trị của $a + b$.',
        notes: viInfo?.starterTemplate.notes || 'Trong ví dụ đầu tiên, $2 + 3 = 5$.',
        interaction: '',
        scoring: '',
        tutorial: '',
      },
      english: {
        encoding: 'UTF-8',
        name: enInfo?.starterTemplate.name || 'A + B Problem',
        legend:
          enInfo?.starterTemplate.legend ||
          'Given two integers $a$ and $b$ ($1 \\le a, b \\le 10^9$), compute $a + b$.',
        input: enInfo?.starterTemplate.input || 'A single line containing two integers $a$ and $b$.',
        output: enInfo?.starterTemplate.output || 'Print a single integer — the value of $a + b$.',
        notes: enInfo?.starterTemplate.notes || 'In the first example, $2 + 3 = 5$.',
        interaction: '',
        scoring: '',
        tutorial: '',
      },
    });
    setSampleTests([{ input: '2 3', output: '5' }]);
    setActiveLang('vietnamese');
  };

  const handleInsertLatex = (snippet: string) => {
    if (!activeLang) return;
    const el = fieldRefs.current[focusedField];
    const currentVal = (currentStatement[focusedField] as string) || '';
    if (el) {
      const start = el.selectionStart ?? currentVal.length;
      const end = el.selectionEnd ?? currentVal.length;
      const next = currentVal.slice(0, start) + snippet + currentVal.slice(end);
      updateCurrentField(focusedField, next);
      window.requestAnimationFrame(() => {
        el.focus();
        const cursor = start + snippet.length;
        el.setSelectionRange(cursor, cursor);
      });
    } else {
      updateCurrentField(focusedField, currentVal + snippet);
    }
  };

  const handleSaveToPolygon = async () => {
    if (!activeProblemId || !activeLang) return;
    if (!nameValidation.valid) {
      toast.error(
        nameValidation.reason === 'multiline'
          ? 'Problem name must be a single line (no newlines allowed by Polygon).'
          : `${t('statements.problemName')} ${t('common.required')}`
      );
      return;
    }
    setSaving(true);
    try {
      await api.callPolygon('problem.saveStatement', {
        problemId: activeProblemId,
        lang: activeLang,
        encoding: currentStatement.encoding || 'UTF-8',
        name: currentStatement.name || '',
        legend: currentStatement.legend || '',
        input: currentStatement.input || '',
        output: currentStatement.output || '',
        interaction: currentStatement.interaction || '',
        scoring: currentStatement.scoring || '',
        notes: currentStatement.notes || '',
        tutorial: currentStatement.tutorial || '',
      });
      updateProblemCache(activeProblemId, {
        statements: {
          ...(activeProblemBundle?.statements ?? {}),
          ...statements,
        },
      });
      toast.success(t('statements.statementSaved', { lang: activeLang }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePushAllLanguages = async () => {
    if (!activeProblemId) return;
    const entries = Object.entries(statements);
    if (entries.length === 0) return;

    for (const [lang, st] of entries) {
      const check = validateStatementName(st.name ?? '');
      if (!check.valid) {
        setActiveLang(lang);
        toast.error(`[${lang}] Problem name must be non-empty single-line text.`);
        return;
      }
    }

    setPushingAll(true);
    try {
      let okCount = 0;
      for (const [lang, st] of entries) {
        await api.callPolygon('problem.saveStatement', {
          problemId: activeProblemId,
          lang,
          encoding: st.encoding || 'UTF-8',
          name: st.name || '',
          legend: st.legend || '',
          input: st.input || '',
          output: st.output || '',
          interaction: st.interaction || '',
          scoring: st.scoring || '',
          notes: st.notes || '',
          tutorial: st.tutorial || '',
        });
        okCount++;
      }
      updateProblemCache(activeProblemId, {
        statements: {
          ...(activeProblemBundle?.statements ?? {}),
          ...statements,
        },
      });
      toast.success(
        `${t('statements.pushAllLanguages')}: ${okCount}/${entries.length} ${t('common.success')}`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setPushingAll(false);
    }
  };

  const handleSaveToWorkspace = async () => {
    setSaving(true);
    try {
      let baseProject = workspaceProject;
      if (!baseProject) {
        const ws = await api.getWorkspace(workspaceDir || undefined);
        if (ws.exists && ws.project) {
          baseProject = ws.project;
        } else {
          const created = await api.initWorkspace({
            dir: workspaceDir || undefined,
            name: currentStatement.name || 'my-problem',
            languages: Object.keys(statements).length > 0 ? Object.keys(statements) : ['english'],
          });
          baseProject = created.project;
        }
      }
      const normalizedStatements: ProblemWorkspace['statements'] = {};
      for (const [lang, st] of Object.entries(statements)) {
        normalizedStatements[lang] = {
          lang,
          encoding: st.encoding || 'UTF-8',
          name: st.name || '',
          legend: st.legend || '',
          input: st.input || '',
          output: st.output || '',
          interaction: st.interaction || '',
          scoring: st.scoring || '',
          notes: st.notes || '',
          tutorial: st.tutorial || '',
        };
      }
      const updated: ProblemWorkspace = {
        ...baseProject,
        problemId: activeProblemId ?? baseProject.problemId,
        statements: normalizedStatements,
      };
      const saved = await api.saveWorkspace({
        dir: workspaceDir || undefined,
        project: updated,
      });
      setWorkspaceProject(saved.project);
      toast.success(t('workspace.savedLocal'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const uploadResourceFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploadingResource(true);
    try {
      for (const file of list) {
        if (sourceMode === 'polygon' && activeProblemId) {
          await api.uploadPolygonFile('problem.saveStatementResource', {
            file,
            fileField: 'file',
            params: {
              problemId: activeProblemId,
              name: file.name,
            },
          });
        } else {
          await api.uploadWorkspaceResource({
            file,
            dir: workspaceDir || undefined,
            name: file.name,
          });
        }
      }
      toast.success(`${list.length} resource(s) uploaded.`);
      if (sourceMode === 'polygon') {
        await loadFromPolygon();
      } else {
        await loadFromWorkspace();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setUploadingResource(false);
    }
  };

  const activeLangInfo = activeLang ? getPolygonLangInfo(activeLang) : undefined;
  const previewLabels = getPreviewLabels(activeLang || 'english');
  const isRtl = Boolean(activeLangInfo?.rtl);

  const isPrefetchingActive =
    sourceMode === 'polygon' &&
    Boolean(activeProblemId) &&
    (loading ||
      (Boolean(problemPrefetchState?.loading) &&
        problemPrefetchState?.problemId === activeProblemId));

  // Fetch-first, compile-after deferred KaTeX preview with 0ms LRU cache + 150ms typing debounce
  const previewCacheKey = useMemo(
    () => buildPreviewCacheKey(currentStatement),
    [
      currentStatement.legend,
      currentStatement.input,
      currentStatement.output,
      currentStatement.interaction,
      currentStatement.scoring,
      currentStatement.notes,
      currentStatement.tutorial,
    ]
  );

  const [renderedPreview, setRenderedPreview] = useState<RenderedStatementHtml>(() => {
    return getCachedPreviewHtml(previewCacheKey) ?? EMPTY_RENDERED_HTML;
  });
  const [compilingPreview, setCompilingPreview] = useState(false);
  const lastCompiledLangRef = useRef<string>(activeLang);

  useEffect(() => {
    // Do NOT compile KaTeX synchronously while fetching — keep fetch pipeline & main thread 100% free!
    if (isPrefetchingActive) {
      return;
    }

    if (!activeLang) {
      setRenderedPreview(EMPTY_RENDERED_HTML);
      setCompilingPreview(false);
      return;
    }

    // 0ms instant LRU cache hit when switching languages (vi <-> en <-> zh) or returning
    const cached = getCachedPreviewHtml(previewCacheKey);
    if (cached) {
      lastCompiledLangRef.current = activeLang;
      setRenderedPreview(cached);
      setCompilingPreview(false);
      return;
    }

    // Immediate non-blocking rAF pass on language switch / post-fetch;
    // 150ms debounce while actively editing the same language so typing stays 60fps!
    const isTypingInSameLang = lastCompiledLangRef.current === activeLang;
    const delayMs = isTypingInSameLang ? 150 : 0;

    let cancelled = false;
    let rafId: number | null = null;
    setCompilingPreview(true);

    const timerId = window.setTimeout(() => {
      rafId = window.requestAnimationFrame(() => {
        if (cancelled) return;
        const compiled = compileStatementHtml(currentStatement);
        setCachedPreviewHtml(previewCacheKey, compiled);
        lastCompiledLangRef.current = activeLang;
        setRenderedPreview(compiled);
        setCompilingPreview(false);
      });
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [isPrefetchingActive, activeLang, previewCacheKey]);

  const filteredModalLanguages = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return polygonLanguages;
    return polygonLanguages.filter(
      (l) =>
        l.polygonLang.toLowerCase().includes(q) ||
        l.englishName.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.isoCode.toLowerCase().includes(q)
    );
  }, [langSearch, polygonLanguages]);

  if (sourceMode === 'polygon' && !activeProblemId) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <FileText className="w-6 h-6 text-indigo-500" />
            {t('statements.title')}
          </h1>
          <button
            type="button"
            onClick={() => setSourceMode('workspace')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl border border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20"
          >
            <FolderGit2 className="w-4 h-4" />
            <span>{t('nav.workspace')}</span>
          </button>
        </div>
        <EmptyProblemState />
      </div>
    );
  }

  const openLangs = Object.keys(statements);

  const editorFieldSpecs: Array<{
    key: EditorFieldKey;
    label: string;
    rows: number;
    section: Exclude<SectionFocus, 'all' | 'resources'>;
  }> = [
    { key: 'legend', label: t('statements.legend'), rows: 7, section: 'legend' },
    { key: 'input', label: t('statements.inputFormat'), rows: 5, section: 'io' },
    { key: 'output', label: t('statements.outputFormat'), rows: 4, section: 'io' },
    { key: 'interaction', label: t('statements.interaction'), rows: 4, section: 'interaction' },
    { key: 'scoring', label: t('statements.scoring'), rows: 4, section: 'interaction' },
    { key: 'notes', label: t('statements.notes'), rows: 4, section: 'notes' },
    { key: 'tutorial', label: t('statements.tutorial'), rows: 5, section: 'notes' },
  ];

  const visibleFields =
    sectionFocus === 'all'
      ? editorFieldSpecs
      : sectionFocus === 'resources'
        ? []
        : editorFieldSpecs.filter((f) => f.section === sectionFocus);

  const sectionPills: Array<{ id: SectionFocus; label: string }> = [
    { id: 'all', label: t('common.all') },
    { id: 'legend', label: t('statements.legend') },
    { id: 'io', label: 'Input / Output' },
    { id: 'interaction', label: `${t('statements.interaction')} / ${t('statements.scoring')}` },
    { id: 'notes', label: `${t('statements.notes')} & ${t('statements.tutorial')}` },
    { id: 'resources', label: `${t('statements.resources')} (${resources.length})` },
  ];

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5 text-slate-900 dark:text-white">
            <FileText className="w-6 h-6 text-indigo-500" />
            <span>{t('statements.title')}</span>
            {sourceMode === 'polygon' && activeProblemBundle?.statements && (
              <Badge tone="emerald">
                <Zap className="w-3 h-3" />
                <span>{t.raw('common.instantCache')}</span>
              </Badge>
            )}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            {t('statements.utf8Notice')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Source Toggle */}
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 text-sm shadow-sm dark:shadow-none">
            <button
              type="button"
              onClick={() => setSourceMode('polygon')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors',
                sourceMode === 'polygon'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              )}
            >
              <Globe className="w-4 h-4" />
              <span>Polygon {activeProblemId ? `#${activeProblemId}` : ''}</span>
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('workspace')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors',
                sourceMode === 'workspace'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              )}
            >
              <FolderGit2 className="w-4 h-4" />
              <span>{t('nav.workspace')}</span>
            </button>
          </div>

          {/* Layout Toggle: Editor / Split / Preview */}
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 text-sm shadow-sm dark:shadow-none">
            <button
              type="button"
              onClick={() => setViewMode('editor')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors',
                viewMode === 'editor'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300'
              )}
            >
              <PenLine className="w-4 h-4" />
              <span>{t('statements.editorOnly')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors',
                viewMode === 'split'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300'
              )}
            >
              <Columns2 className="w-4 h-4" />
              <span>{t('statements.splitView')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors',
                viewMode === 'preview'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300'
              )}
            >
              <Eye className="w-4 h-4" />
              <span>{t('statements.previewOnly')}</span>
            </button>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() =>
              void (sourceMode === 'polygon' ? loadFromPolygon() : loadFromWorkspace())
            }
            className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={t('common.refresh')}
          >
            <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Clean Single-Row Language Tabs + Add Language Modal Trigger + Save Actions */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-3.5 shadow-sm dark:shadow-none flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {openLangs.map((lang) => {
            const info = getPolygonLangInfo(lang);
            const selected = activeLang === lang;
            return (
              <button
                key={lang}
                type="button"
                onClick={() => setActiveLang(lang)}
                className={cn(
                  'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition-all',
                  selected
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                )}
              >
                <span>{info?.nativeName || lang}</span>
                <span
                  className={cn(
                    'font-mono text-xs',
                    selected ? 'text-indigo-200' : 'text-slate-500 dark:text-slate-400'
                  )}
                >
                  {info?.isoCode?.toUpperCase() || lang}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setLangSearch('');
              setAddLangModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold border border-dashed border-indigo-400 dark:border-indigo-500/60 text-indigo-700 dark:text-indigo-300 bg-indigo-50/50 dark:bg-indigo-500/10 hover:bg-indigo-50 dark:hover:bg-indigo-500/20 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{t('statements.addLanguage')}</span>
          </button>
        </div>

        {/* Save Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving || !activeLang}
            onClick={() => void handleSaveToWorkspace()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 disabled:opacity-50 transition-colors"
          >
            <Save className="w-4 h-4 text-emerald-500" />
            <span>{t('statements.saveToWorkspace')}</span>
          </button>
          {activeProblemId && (
            <>
              <button
                type="button"
                disabled={saving || !activeLang || !nameValidation.valid}
                onClick={() => void handleSaveToPolygon()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 transition-colors shadow-sm"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{t('statements.saveToPolygon')}</span>
              </button>
              {openLangs.length > 1 && (
                <button
                  type="button"
                  disabled={pushingAll}
                  onClick={() => void handlePushAllLanguages()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 transition-colors shadow-sm"
                >
                  {pushingAll ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CloudUpload className="w-4 h-4" />
                  )}
                  <span>{t('statements.pushAllLanguages')}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Empty Statement Call-to-Action or Centered Prefetch Spinner */}
      {(loading ||
        (sourceMode === 'polygon' &&
          problemPrefetchState?.loading &&
          problemPrefetchState.problemId === activeProblemId &&
          openLangs.length === 0)) ? (
        <FetchingCard
          title={
            problemPrefetchState?.loading && activeProblemId
              ? t.raw('problems.fetchingProblem', {
                  id: activeProblemId,
                  loaded: problemPrefetchState.loadedCount,
                  total: problemPrefetchState.totalCount,
                })
              : t.raw('common.fetching')
          }
          subtitle={t('statements.utf8Notice')}
          progress={
            problemPrefetchState?.loading
              ? {
                  loaded: problemPrefetchState.loadedCount,
                  total: problemPrefetchState.totalCount,
                }
              : undefined
          }
        />
      ) : !activeLang ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-12 text-center shadow-sm dark:shadow-none">
          <div className="w-14 h-14 rounded-2xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center mx-auto mb-4">
            <BookOpen className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-1.5">
            {t('statements.noLanguages')}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto mb-6 leading-relaxed">
            {t('statements.utf8Notice')}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleStartMultiLangSample}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm"
            >
              <Sparkles className="w-4 h-4" />
              <span>Tiếng Việt + English Starter</span>
            </button>
            <button
              type="button"
              onClick={() => setAddLangModalOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Plus className="w-4 h-4" />
              <span>{t('statements.addLanguage')}</span>
            </button>
          </div>
        </div>
      ) : (
        /* Split-Pane Editor & Codeforces Paper Preview */
        <div
          className={cn(
            'grid gap-5 items-start',
            viewMode === 'split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
          )}
        >
          {/* Left Pane: Structured Editor with Section Focus Pills */}
          {viewMode !== 'preview' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-sm dark:shadow-none flex flex-col overflow-hidden">
              {/* Section Focus Pills */}
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-wrap items-center gap-1.5">
                {sectionPills.map((pill) => {
                  const active = sectionFocus === pill.id;
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setSectionFocus(pill.id)}
                      className={cn(
                        'px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors',
                        active
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                      )}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              {/* LaTeX Helper Toolbar */}
              {sectionFocus !== 'resources' && (
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
                    {t('statements.insertLatex')}:
                  </span>
                  {LATEX_SNIPPETS.map((sn) => (
                    <button
                      key={sn.label}
                      type="button"
                      title={sn.title}
                      onClick={() => handleInsertLatex(sn.insert)}
                      className="px-2.5 py-1 text-xs font-mono font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
                    >
                      {sn.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="p-5 space-y-5 overflow-y-auto max-h-[74vh]">
                {sectionFocus === 'resources' ? (
                  /* Integrated Resources Panel */
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOver(false);
                      if (e.dataTransfer.files?.length) {
                        void uploadResourceFiles(e.dataTransfer.files);
                      }
                    }}
                    className={cn(
                      'rounded-xl border-2 border-dashed p-5 transition-colors space-y-4',
                      dragOver
                        ? 'border-indigo-500 bg-indigo-500/10'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50'
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <ImageIcon className="w-5 h-5 text-indigo-500" />
                        <h3 className="text-base font-semibold">{t('statements.resources')}</h3>
                        <Badge tone="neutral">{resources.length}</Badge>
                      </div>
                      <label className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer">
                        {uploadingResource ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Upload className="w-4 h-4" />
                        )}
                        <span>{t('statements.uploadResource')}</span>
                        <input
                          type="file"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files?.length) void uploadResourceFiles(e.target.files);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>

                    {resources.length === 0 ? (
                      <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                        {t('statements.noResources')} (Drag &amp; drop PNG, JPG, SVG, PDF)
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {resources.map((res) => {
                          const snippet = `\\includegraphics{${res.name}}`;
                          return (
                            <div
                              key={res.name}
                              className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                            >
                              <div className="min-w-0">
                                <div className="font-mono font-semibold truncate">{res.name}</div>
                                {res.length > 0 && (
                                  <div className="text-xs text-slate-500 dark:text-slate-400">
                                    {formatBytes(res.length)}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleInsertLatex(snippet);
                                    setSectionFocus('legend');
                                  }}
                                  className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-indigo-500/40 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/10"
                                >
                                  + TeX
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void copyToClipboard(snippet);
                                    toast.success(`${t('common.copied')}: ${snippet}`);
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                                  title={t('statements.copyIncludeGraphics')}
                                >
                                  <Copy className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Problem Title + Encoding */}
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                      <div className="sm:col-span-3">
                        <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                          {t('statements.problemName')}
                        </label>
                        <input
                          type="text"
                          value={currentStatement.name ?? ''}
                          onChange={(e) => updateCurrentField('name', e.target.value)}
                          placeholder="A + B Problem"
                          className={cn(
                            'w-full h-11 px-3.5 text-base font-semibold rounded-xl border bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2',
                            !nameValidation.valid && currentStatement.name
                              ? 'border-rose-500 focus:ring-rose-500/40'
                              : 'border-slate-300 dark:border-slate-700 focus:ring-indigo-500/40 focus:border-indigo-500'
                          )}
                        />
                        {nameValidation.reason === 'multiline' && (
                          <p className="text-xs text-rose-500 flex items-center gap-1.5 mt-1.5">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            Polygon requires single-line problem names.
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                          {t('statements.encoding')}
                        </label>
                        <input
                          type="text"
                          value={currentStatement.encoding || 'UTF-8'}
                          onChange={(e) => updateCurrentField('encoding', e.target.value)}
                          className="w-full h-11 px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    {/* Focused Statement Textareas */}
                    {visibleFields.map((field) => (
                      <div key={field.key}>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                            {field.label}
                          </label>
                          {focusedField === field.key && (
                            <Badge tone="indigo">Active</Badge>
                          )}
                        </div>
                        <textarea
                          ref={(el) => {
                            fieldRefs.current[field.key] = el;
                          }}
                          rows={sectionFocus === 'all' ? field.rows : field.rows + 4}
                          value={(currentStatement[field.key] as string) ?? ''}
                          onFocus={() => setFocusedField(field.key)}
                          onChange={(e) => updateCurrentField(field.key, e.target.value)}
                          dir={isRtl ? 'rtl' : 'ltr'}
                          className="w-full p-3.5 text-[14.5px] font-mono leading-relaxed rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 resize-y"
                        />
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Right Pane: Codeforces / LaTeX Paper Live Preview */}
          {viewMode !== 'editor' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-sm dark:shadow-none flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-emerald-500" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t('statements.livePreview')}
                  </span>
                  <Badge tone="indigo">
                    {activeLangInfo?.nativeName || activeLang}
                  </Badge>
                </div>

                {/* Paper Light vs Dark Reading Surface toggle */}
                <button
                  type="button"
                  onClick={() => setPaperPreview((p) => !p)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {paperPreview ? (
                    <>
                      <Sun className="w-3.5 h-3.5 text-amber-500" />
                      <span>Paper</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Dark Sheet</span>
                    </>
                  )}
                </button>
              </div>

              <div
                className={cn(
                  'p-5 sm:p-6 overflow-y-auto max-h-[78vh]',
                  paperPreview
                    ? 'bg-slate-200/70 dark:bg-slate-950/80'
                    : 'bg-slate-900'
                )}
              >
                {isPrefetchingActive ? (
                  <FetchingCard
                    title={
                      problemPrefetchState?.loading && activeProblemId
                        ? t.raw('problems.fetchingProblem', {
                            id: activeProblemId,
                            loaded: problemPrefetchState.loadedCount,
                            total: problemPrefetchState.totalCount,
                          })
                        : t.raw('common.fetching')
                    }
                    subtitle={t('statements.livePreview')}
                    progress={
                      problemPrefetchState?.loading
                        ? {
                            loaded: problemPrefetchState.loadedCount,
                            total: problemPrefetchState.totalCount,
                          }
                        : undefined
                    }
                  />
                ) : (
                <article
                  dir={isRtl ? 'rtl' : 'ltr'}
                  className={cn(
                    'polygon-preview rounded-xl p-6 sm:p-8 mx-auto max-w-[780px] transition-colors relative',
                    paperPreview
                      ? 'polygon-preview-paper bg-white text-slate-900 border border-slate-200 shadow-md'
                      : 'bg-slate-900 text-slate-100 border border-slate-800'
                  )}
                >
                  {compilingPreview && (
                    <div className="mb-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 text-xs font-semibold">
                      <DualRingSpinner size="sm" />
                      <span>Rendering KaTeX...</span>
                    </div>
                  )}
                  {/* Authentic Codeforces Problem Header */}
                  <header
                    className={cn(
                      'text-center pb-5 mb-6 border-b',
                      paperPreview ? 'border-slate-200' : 'border-slate-800'
                    )}
                  >
                    <h2 className="text-2xl font-bold tracking-tight">
                      {currentStatement.name || 'Untitled Problem'}
                    </h2>
                    <div
                      className={cn(
                        'mt-3 inline-grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm rounded-xl px-5 py-3 border text-left',
                        paperPreview
                          ? 'bg-slate-50 border-slate-200 text-slate-700'
                          : 'bg-slate-950/70 border-slate-800 text-slate-300'
                      )}
                    >
                      <div>
                        <span className="font-semibold">{previewLabels.timeLimit}:</span>{' '}
                        {(problemInfo.timeLimit / 1000).toFixed(
                          problemInfo.timeLimit % 1000 === 0 ? 0 : 2
                        )}{' '}
                        {previewLabels.seconds}
                      </div>
                      <div>
                        <span className="font-semibold">{previewLabels.memoryLimit}:</span>{' '}
                        {problemInfo.memoryLimit} {previewLabels.megabytes}
                      </div>
                      <div>
                        <span className="font-semibold">{previewLabels.inputFile}:</span>{' '}
                        {problemInfo.inputFile === 'stdin'
                          ? previewLabels.standardInput
                          : problemInfo.inputFile}
                      </div>
                      <div>
                        <span className="font-semibold">{previewLabels.outputFile}:</span>{' '}
                        {problemInfo.outputFile === 'stdout'
                          ? previewLabels.standardOutput
                          : problemInfo.outputFile}
                      </div>
                    </div>
                  </header>

                  {/* Legend */}
                  {renderedPreview.legend && (
                    <div
                      className="mb-6"
                      dangerouslySetInnerHTML={{ __html: renderedPreview.legend }}
                    />
                  )}

                  {/* Input */}
                  {renderedPreview.input && (
                    <section className="mb-6">
                      <h3 className="text-base font-bold mb-2">{previewLabels.input}</h3>
                      <div dangerouslySetInnerHTML={{ __html: renderedPreview.input }} />
                    </section>
                  )}

                  {/* Output */}
                  {renderedPreview.output && (
                    <section className="mb-6">
                      <h3 className="text-base font-bold mb-2">{previewLabels.output}</h3>
                      <div dangerouslySetInnerHTML={{ __html: renderedPreview.output }} />
                    </section>
                  )}

                  {/* Interaction */}
                  {renderedPreview.interaction && (
                    <section className="mb-6">
                      <h3 className="text-base font-bold mb-2">{previewLabels.interaction}</h3>
                      <div dangerouslySetInnerHTML={{ __html: renderedPreview.interaction }} />
                    </section>
                  )}

                  {/* Scoring */}
                  {renderedPreview.scoring && (
                    <section className="mb-6">
                      <h3 className="text-base font-bold mb-2">{previewLabels.scoring}</h3>
                      <div dangerouslySetInnerHTML={{ __html: renderedPreview.scoring }} />
                    </section>
                  )}

                  {/* Codeforces-Style Examples with Copy Button */}
                  {sampleTests.length > 0 && (
                    <section className="mb-6">
                      <h3 className="text-base font-bold mb-3">{previewLabels.examples}</h3>
                      <div className="space-y-4">
                        {sampleTests.map((ex, i) => (
                          <div
                            key={i}
                            className={cn(
                              'rounded-xl border overflow-hidden text-sm',
                              paperPreview
                                ? 'border-slate-300'
                                : 'border-slate-700'
                            )}
                          >
                            <div
                              className={cn(
                                'px-3.5 py-2 font-semibold flex items-center justify-between border-b text-xs uppercase tracking-wider',
                                paperPreview
                                  ? 'bg-slate-100 border-slate-300 text-slate-700'
                                  : 'bg-slate-800 border-slate-700 text-slate-200'
                              )}
                            >
                              <span>{previewLabels.exampleInput}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  void copyToClipboard(ex.input);
                                  toast.success(t('common.copied'));
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-medium normal-case"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span>{t('common.copy')}</span>
                              </button>
                            </div>
                            <pre
                              className={cn(
                                'p-3.5 font-mono text-sm leading-6 overflow-x-auto whitespace-pre-wrap',
                                paperPreview
                                  ? 'bg-slate-50 text-slate-900'
                                  : 'bg-slate-950 text-slate-100'
                              )}
                            >
                              {ex.input || ' '}
                            </pre>

                            <div
                              className={cn(
                                'px-3.5 py-2 font-semibold flex items-center justify-between border-y text-xs uppercase tracking-wider',
                                paperPreview
                                  ? 'bg-slate-100 border-slate-300 text-slate-700'
                                  : 'bg-slate-800 border-slate-700 text-slate-200'
                              )}
                            >
                              <span className="inline-flex items-center gap-2">
                                <span>{previewLabels.exampleOutput}</span>
                                {samplesLoading && !ex.output && <DualRingSpinner size="sm" />}
                              </span>
                              <button
                                type="button"
                                disabled={!ex.output}
                                onClick={() => {
                                  void copyToClipboard(ex.output);
                                  toast.success(t('common.copied'));
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-medium normal-case disabled:opacity-40"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span>{t('common.copy')}</span>
                              </button>
                            </div>
                            <pre
                              className={cn(
                                'p-3.5 font-mono text-sm leading-6 overflow-x-auto whitespace-pre-wrap',
                                paperPreview
                                  ? 'bg-slate-50 text-slate-900'
                                  : 'bg-slate-950 text-slate-100'
                              )}
                            >
                              {ex.output ? (
                                ex.output
                              ) : samplesLoading ? (
                                <span className="italic text-slate-400">
                                  {t.raw('common.fetching')}
                                </span>
                              ) : (
                                <span className="italic text-slate-400">
                                  (No output yet — set a MAIN solution or statement output override)
                                </span>
                              )}
                            </pre>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Note */}
                  {renderedPreview.notes && (
                    <section className="mb-6">
                      <h3 className="text-base font-bold mb-2">{previewLabels.note}</h3>
                      <div dangerouslySetInnerHTML={{ __html: renderedPreview.notes }} />
                    </section>
                  )}

                  {/* Tutorial */}
                  {renderedPreview.tutorial && (
                    <section
                      className={cn(
                        'pt-5 border-t border-dashed',
                        paperPreview ? 'border-slate-300' : 'border-slate-700'
                      )}
                    >
                      <h3 className="text-base font-bold mb-2 text-indigo-600 dark:text-indigo-400">
                        {previewLabels.tutorial}
                      </h3>
                      <div dangerouslySetInnerHTML={{ __html: renderedPreview.tutorial }} />
                    </section>
                  )}
                </article>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sleek Add Language Modal */}
      <Modal
        open={addLangModalOpen}
        onClose={() => setAddLangModalOpen(false)}
        title={t('statements.addLanguage')}
        subtitle={t('statements.utf8Notice')}
        size="md"
      >
        <div className="space-y-5">
          {/* Starter Template Toggle */}
          <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 cursor-pointer text-sm">
            <input
              type="checkbox"
              checked={useStarter}
              onChange={(e) => setUseStarter(e.target.checked)}
              className="w-4 h-4 rounded text-indigo-600"
            />
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {t('statements.useStarterTemplate')}
            </span>
          </label>

          {/* Popular Quick Presets */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Quick Add
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {QUICK_STATEMENT_LANGUAGES.map((lang) => {
                const info = getPolygonLangInfo(lang);
                const already = Boolean(statements[lang]);
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => handleAddLanguage(lang)}
                    className={cn(
                      'p-3 rounded-xl border text-left transition-colors',
                      already
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 hover:border-indigo-500 bg-white dark:bg-slate-950'
                    )}
                  >
                    <div className="text-sm font-semibold">
                      {already ? '✓ ' : '+ '}
                      {info?.nativeName || lang}
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      {lang}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Searchable 24-Language List */}
          <div>
            <div className="relative mb-2.5">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={langSearch}
                onChange={(e) => setLangSearch(e.target.value)}
                placeholder={t('common.searchPlaceholder')}
                className="w-full h-10 pl-10 pr-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-200 dark:divide-slate-800">
              {filteredModalLanguages.map((l) => {
                const already = Boolean(statements[l.polygonLang]);
                return (
                  <button
                    key={l.polygonLang}
                    type="button"
                    onClick={() => handleAddLanguage(l.polygonLang)}
                    className="w-full px-3.5 py-2.5 text-left flex items-center justify-between hover:bg-indigo-50/50 dark:hover:bg-slate-800/70 text-sm transition-colors"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {l.nativeName}
                      </span>
                      <span className="ml-2 text-slate-500 dark:text-slate-400">
                        {l.englishName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {l.polygonLang}
                      </span>
                      {already && <Badge tone="emerald">Added</Badge>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Language Fallback */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddLanguage(customLang);
            }}
            className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800"
          >
            <input
              type="text"
              value={customLang}
              onChange={(e) => setCustomLang(e.target.value)}
              placeholder="Custom Polygon language code..."
              className="flex-1 h-10 px-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={!customLang.trim()}
              className="h-10 px-4 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40"
            >
              {t('common.add')}
            </button>
          </form>
        </div>
      </Modal>
    </div>
  );
}
