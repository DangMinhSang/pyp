import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CloudUpload,
  Columns2,
  Copy,
  Eye,
  FileText,
  FolderGit2,
  Globe,
  Image as ImageIcon,
  Loader2,
  PenLine,
  Plus,
  RefreshCw,
  Save,
  Send,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { renderPolygonLatex, validateStatementName } from '../lib/latexPreview';
import { cn, copyToClipboard, formatBytes, QUICK_STATEMENT_LANGUAGES } from '../lib/utils';
import { Badge } from '../components/Badge';
import { EmptyProblemState } from '../components/EmptyProblemState';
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
  { label: 'itemize', insert: '\n\\begin{itemize}\n\\item \n\\item \n\\end{itemize}\n', title: 'Bullet list' },
  { label: '\\le', insert: '\\le ', title: 'Less or equal' },
  { label: '\\ge', insert: '\\ge ', title: 'Greater or equal' },
  { label: '\\dots', insert: '\\dots ', title: 'Ellipsis' },
  { label: '\\includegraphics', insert: '\\includegraphics[width=8cm]{image.png}', title: 'Insert image resource' },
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

export function StatementEditorView() {
  const { activeProblemId, workspaceDir, toast } = useApp();
  const { t, polygonLanguages, getPolygonLangInfo, getPreviewLabels } = useI18n();

  const [sourceMode, setSourceMode] = useState<'polygon' | 'workspace'>(
    activeProblemId ? 'polygon' : 'workspace'
  );
  const [viewMode, setViewMode] = useState<'split' | 'editor' | 'preview'>('split');

  const [statements, setStatements] = useState<Record<string, PolygonStatement>>({});
  const [activeLang, setActiveLang] = useState<string>('');
  const [problemInfo, setProblemInfo] = useState<ProblemInfo>({
    inputFile: 'stdin',
    outputFile: 'stdout',
    timeLimit: 1000,
    memoryLimit: 256,
    interactive: false,
  });
  const [sampleTests, setSampleTests] = useState<Array<{ input: string; output: string }>>([]);
  const [resources, setResources] = useState<PolygonFile[]>([]);
  const [workspaceProject, setWorkspaceProject] = useState<ProblemWorkspace | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pushingAll, setPushingAll] = useState(false);
  const [uploadingResource, setUploadingResource] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Add language UI
  const [addDropdownLang, setAddDropdownLang] = useState('');
  const [customLang, setCustomLang] = useState('');
  const [useStarter, setUseStarter] = useState(true);

  // Track last focused textarea for LaTeX snippet toolbar insertion
  const [focusedField, setFocusedField] = useState<EditorFieldKey>('legend');
  const fieldRefs = useRef<Partial<Record<EditorFieldKey, HTMLTextAreaElement | null>>>({});

  const loadFromPolygon = useCallback(async () => {
    if (!activeProblemId) return;
    setLoading(true);
    try {
      const [stmts, info, resList, testsList] = await Promise.all([
        api.callPolygon<Record<string, PolygonStatement>>('problem.statements', {
          problemId: activeProblemId,
        }),
        api
          .callPolygon<ProblemInfo>('problem.info', { problemId: activeProblemId })
          .catch(() => null),
        api
          .callPolygon<PolygonFile[]>('problem.statementResources', {
            problemId: activeProblemId,
          })
          .catch(() => []),
        api
          .callPolygon<PolygonTest[]>('problem.tests', {
            problemId: activeProblemId,
            testset: 'tests',
          })
          .catch(() => []),
      ]);

      const map = stmts && typeof stmts === 'object' ? stmts : {};
      setStatements(map);
      const langs = Object.keys(map);
      setActiveLang((prev) => (prev && map[prev] ? prev : langs[0] || ''));
      if (info) setProblemInfo(info);
      setResources(Array.isArray(resList) ? resList : []);

      // Extract example tests for live Codeforces preview
      const examples = (Array.isArray(testsList) ? testsList : [])
        .filter((tst) => tst.useInStatements)
        .slice(0, 4)
        .map((tst) => ({
          input: tst.inputForStatement || tst.inputForStatements || tst.input || '',
          output: tst.outputForStatement || tst.outputForStatements || '',
        }));
      setSampleTests(examples);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [activeProblemId, toast]);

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
          .slice(0, 4)
          .map((tst) => ({
            input: tst.inputForStatements || tst.input || '',
            output: tst.outputForStatements || '',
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

  useEffect(() => {
    if (sourceMode === 'polygon') {
      if (activeProblemId) void loadFromPolygon();
    } else {
      void loadFromWorkspace();
    }
  }, [sourceMode, activeProblemId, loadFromPolygon, loadFromWorkspace]);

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

  const handleAddLanguage = (langRaw: string) => {
    const lang = langRaw.trim().toLowerCase();
    if (!lang) return;
    if (statements[lang]) {
      setActiveLang(lang);
      toast.info(t('statements.languageAlreadyExists', { lang }));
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
    setAddDropdownLang('');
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

  // Memoized rendered HTML blocks for live KaTeX + Polygon TeX preview
  const renderedPreview = useMemo(() => {
    return {
      legend: renderPolygonLatex(currentStatement.legend || ''),
      input: renderPolygonLatex(currentStatement.input || ''),
      output: renderPolygonLatex(currentStatement.output || ''),
      interaction: renderPolygonLatex(currentStatement.interaction || ''),
      scoring: renderPolygonLatex(currentStatement.scoring || ''),
      notes: renderPolygonLatex(currentStatement.notes || ''),
      tutorial: renderPolygonLatex(currentStatement.tutorial || ''),
    };
  }, [currentStatement]);

  if (sourceMode === 'polygon' && !activeProblemId) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-500" />
            {t('statements.title')}
          </h1>
          <button
            type="button"
            onClick={() => setSourceMode('workspace')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
          >
            <FolderGit2 className="w-3.5 h-3.5" />
            <span>{t('nav.workspace')}</span>
          </button>
        </div>
        <EmptyProblemState />
      </div>
    );
  }

  const openLangs = Object.keys(statements);

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-500" />
            {t('statements.title')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            {t('statements.utf8Notice')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Source Toggle: Polygon Live vs Local Workspace */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-100/80 dark:bg-zinc-900 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setSourceMode('polygon')}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors',
                sourceMode === 'polygon'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-zinc-400'
              )}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Polygon {activeProblemId ? `#${activeProblemId}` : ''}</span>
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('workspace')}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium transition-colors',
                sourceMode === 'workspace'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-zinc-400'
              )}
            >
              <FolderGit2 className="w-3.5 h-3.5" />
              <span>{t('nav.workspace')}</span>
            </button>
          </div>

          {/* View Mode Toggle: Editor / Split / Preview */}
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-100/80 dark:bg-zinc-900 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('editor')}
              className={cn(
                'inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium',
                viewMode === 'editor'
                  ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-sm'
                  : 'text-slate-500'
              )}
            >
              <PenLine className="w-3 h-3" />
              <span>{t('statements.editorOnly')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={cn(
                'inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium',
                viewMode === 'split'
                  ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-sm'
                  : 'text-slate-500'
              )}
            >
              <Columns2 className="w-3 h-3" />
              <span>{t('statements.splitView')}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={cn(
                'inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium',
                viewMode === 'preview'
                  ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-zinc-100 shadow-sm'
                  : 'text-slate-500'
              )}
            >
              <Eye className="w-3 h-3" />
              <span>{t('statements.previewOnly')}</span>
            </button>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() =>
              void (sourceMode === 'polygon' ? loadFromPolygon() : loadFromWorkspace())
            }
            className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800"
            title={t('common.refresh')}
          >
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {/* Language Tabs + Quick-Add Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Open Language Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {openLangs.length === 0 ? (
              <span className="text-xs text-slate-500 italic px-1">
                {t('statements.noLanguages')}
              </span>
            ) : (
              openLangs.map((lang) => {
                const info = getPolygonLangInfo(lang);
                const selected = activeLang === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setActiveLang(lang)}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors',
                      selected
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 hover:border-indigo-400'
                    )}
                  >
                    <span>{info?.nativeName || lang}</span>
                    <span
                      className={cn(
                        'font-mono text-[10px]',
                        selected ? 'text-indigo-200' : 'text-slate-400'
                      )}
                    >
                      {lang}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* Save Action Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={saving || !activeLang}
              onClick={() => void handleSaveToWorkspace()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5 text-emerald-500" />
              <span>{t('statements.saveToWorkspace')}</span>
            </button>
            {activeProblemId && (
              <>
                <button
                  type="button"
                  disabled={saving || !activeLang || !nameValidation.valid}
                  onClick={() => void handleSaveToPolygon()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>{t('statements.saveToPolygon')}</span>
                </button>
                {openLangs.length > 1 && (
                  <button
                    type="button"
                    disabled={pushingAll}
                    onClick={() => void handlePushAllLanguages()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
                  >
                    {pushingAll ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5" />
                    )}
                    <span>{t('statements.pushAllLanguages')}</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Add Language Controls (Quick Buttons + 20+ Dropdown + Custom Input) */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80 dark:border-zinc-800/80">
          <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
            <Plus className="w-3.5 h-3.5" />
            {t('statements.addLanguage')}:
          </span>

          {QUICK_STATEMENT_LANGUAGES.map((lang) => {
            const info = getPolygonLangInfo(lang);
            const already = Boolean(statements[lang]);
            return (
              <button
                key={lang}
                type="button"
                onClick={() => handleAddLanguage(lang)}
                className={cn(
                  'px-2 py-1 text-[11px] rounded-md border transition-colors',
                  already
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-zinc-700 hover:border-indigo-400 text-slate-600 dark:text-zinc-300'
                )}
              >
                {already ? '✓ ' : '+ '}
                {info?.nativeName || lang}
              </button>
            );
          })}

          <select
            value={addDropdownLang}
            onChange={(e) => {
              if (e.target.value) handleAddLanguage(e.target.value);
            }}
            className="px-2 py-1 text-[11px] rounded-md border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
          >
            <option value="">+ 20+ Polygon Languages...</option>
            {polygonLanguages.map((l) => (
              <option key={l.polygonLang} value={l.polygonLang}>
                {l.nativeName} — {l.englishName} ({l.polygonLang})
              </option>
            ))}
          </select>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddLanguage(customLang);
            }}
            className="inline-flex items-center gap-1"
          >
            <input
              type="text"
              value={customLang}
              onChange={(e) => setCustomLang(e.target.value)}
              placeholder="custom lang..."
              className="w-28 px-2 py-1 text-[11px] rounded-md border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
            />
            <button
              type="submit"
              disabled={!customLang.trim()}
              className="px-2 py-1 text-[11px] font-medium rounded-md bg-slate-200 dark:bg-zinc-800 hover:bg-indigo-600 hover:text-white disabled:opacity-40"
            >
              {t('common.add')}
            </button>
          </form>

          <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
            <input
              type="checkbox"
              checked={useStarter}
              onChange={(e) => setUseStarter(e.target.checked)}
              className="rounded text-indigo-600"
            />
            <span>{t('statements.useStarterTemplate')}</span>
          </label>
        </div>
      </div>

      {/* Split-Pane Editor & Live Preview */}
      {activeLang && (
        <div
          className={cn(
            'grid gap-4',
            viewMode === 'split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
          )}
        >
          {/* Left Pane: Structured Polygon TeX Editor */}
          {viewMode !== 'preview' && (
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 flex flex-col overflow-hidden">
              {/* LaTeX Helper Toolbar */}
              <div className="px-3 py-2 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/70 flex flex-wrap items-center gap-1">
                <span className="text-[11px] font-medium text-slate-500 mr-1">
                  {t('statements.insertLatex')}:
                </span>
                {LATEX_SNIPPETS.map((sn) => (
                  <button
                    key={sn.label}
                    type="button"
                    title={sn.title}
                    onClick={() => handleInsertLatex(sn.insert)}
                    className="px-2 py-0.5 text-[11px] font-mono rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                  >
                    {sn.label}
                  </button>
                ))}
              </div>

              <div className="p-4 space-y-4 overflow-y-auto max-h-[72vh]">
                {/* Problem Name (Single-line validated!) + Encoding */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-semibold mb-1">
                      {t('statements.problemName')}
                    </label>
                    <input
                      type="text"
                      value={currentStatement.name ?? ''}
                      onChange={(e) => updateCurrentField('name', e.target.value)}
                      placeholder="A + B Problem"
                      className={cn(
                        'w-full px-3 py-2 text-sm font-medium rounded-lg border bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2',
                        !nameValidation.valid && currentStatement.name
                          ? 'border-rose-500 focus:ring-rose-500/40'
                          : 'border-slate-200 dark:border-zinc-700 focus:ring-indigo-500/40'
                      )}
                    />
                    {nameValidation.reason === 'multiline' && (
                      <p className="text-[11px] text-rose-500 flex items-center gap-1 mt-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Polygon requires single-line problem names (remove line breaks).
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      {t('statements.encoding')}
                    </label>
                    <input
                      type="text"
                      value={currentStatement.encoding || 'UTF-8'}
                      onChange={(e) => updateCurrentField('encoding', e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
                    />
                  </div>
                </div>

                {(
                  [
                    { key: 'legend', label: t('statements.legend'), rows: 6 },
                    { key: 'input', label: t('statements.inputFormat'), rows: 4 },
                    { key: 'output', label: t('statements.outputFormat'), rows: 3 },
                    { key: 'interaction', label: t('statements.interaction'), rows: 3 },
                    { key: 'scoring', label: t('statements.scoring'), rows: 3 },
                    { key: 'notes', label: t('statements.notes'), rows: 3 },
                    { key: 'tutorial', label: t('statements.tutorial'), rows: 4 },
                  ] as Array<{ key: EditorFieldKey; label: string; rows: number }>
                ).map((field) => (
                  <div key={field.key}>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold">{field.label}</label>
                      {focusedField === field.key && (
                        <span className="text-[10px] font-mono text-indigo-500">active</span>
                      )}
                    </div>
                    <textarea
                      ref={(el) => {
                        fieldRefs.current[field.key] = el;
                      }}
                      rows={field.rows}
                      value={(currentStatement[field.key] as string) ?? ''}
                      onFocus={() => setFocusedField(field.key)}
                      onChange={(e) => updateCurrentField(field.key, e.target.value)}
                      dir={isRtl ? 'rtl' : 'ltr'}
                      className="w-full p-2.5 text-xs font-mono leading-relaxed rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 resize-y"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Right Pane: Live KaTeX + Polygon TeX Preview (Codeforces-style) */}
          {viewMode !== 'editor' && (
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col overflow-hidden">
              <div className="px-4 py-2 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/70 flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5 text-emerald-500" />
                  {t('statements.livePreview')}
                </span>
                <Badge tone="indigo">
                  {activeLangInfo?.nativeName || activeLang} ({activeLang})
                </Badge>
              </div>

              <div
                dir={isRtl ? 'rtl' : 'ltr'}
                className="p-6 overflow-y-auto max-h-[72vh] polygon-preview text-slate-900 dark:text-zinc-100"
              >
                {/* Codeforces-style Problem Header */}
                <div className="text-center pb-4 mb-5 border-b border-slate-200 dark:border-zinc-800">
                  <h2 className="text-xl font-bold tracking-tight">
                    {currentStatement.name || 'Untitled Problem'}
                  </h2>
                  <div className="mt-2 space-y-0.5 text-xs text-slate-600 dark:text-zinc-400">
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
                </div>

                {/* Legend */}
                {renderedPreview.legend && (
                  <div
                    className="mb-5"
                    dangerouslySetInnerHTML={{ __html: renderedPreview.legend }}
                  />
                )}

                {/* Input */}
                {renderedPreview.input && (
                  <section className="mb-5">
                    <h3 className="text-sm font-bold mb-1.5 text-slate-900 dark:text-zinc-100">
                      {previewLabels.input}
                    </h3>
                    <div dangerouslySetInnerHTML={{ __html: renderedPreview.input }} />
                  </section>
                )}

                {/* Output */}
                {renderedPreview.output && (
                  <section className="mb-5">
                    <h3 className="text-sm font-bold mb-1.5 text-slate-900 dark:text-zinc-100">
                      {previewLabels.output}
                    </h3>
                    <div dangerouslySetInnerHTML={{ __html: renderedPreview.output }} />
                  </section>
                )}

                {/* Interaction */}
                {renderedPreview.interaction && (
                  <section className="mb-5">
                    <h3 className="text-sm font-bold mb-1.5 text-slate-900 dark:text-zinc-100">
                      {previewLabels.interaction}
                    </h3>
                    <div dangerouslySetInnerHTML={{ __html: renderedPreview.interaction }} />
                  </section>
                )}

                {/* Scoring */}
                {renderedPreview.scoring && (
                  <section className="mb-5">
                    <h3 className="text-sm font-bold mb-1.5 text-slate-900 dark:text-zinc-100">
                      {previewLabels.scoring}
                    </h3>
                    <div dangerouslySetInnerHTML={{ __html: renderedPreview.scoring }} />
                  </section>
                )}

                {/* Examples */}
                {sampleTests.length > 0 && (
                  <section className="mb-5">
                    <h3 className="text-sm font-bold mb-2 text-slate-900 dark:text-zinc-100">
                      {previewLabels.examples}
                    </h3>
                    <div className="space-y-3">
                      {sampleTests.map((ex, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-slate-200 dark:border-zinc-700 overflow-hidden text-xs"
                        >
                          <div className="px-3 py-1 bg-slate-100 dark:bg-zinc-800 font-semibold border-b border-slate-200 dark:border-zinc-700">
                            {previewLabels.exampleInput}
                          </div>
                          <pre className="p-2.5 font-mono bg-slate-50/70 dark:bg-zinc-950/60 overflow-x-auto whitespace-pre-wrap">
                            {ex.input || ' '}
                          </pre>
                          <div className="px-3 py-1 bg-slate-100 dark:bg-zinc-800 font-semibold border-y border-slate-200 dark:border-zinc-700">
                            {previewLabels.exampleOutput}
                          </div>
                          <pre className="p-2.5 font-mono bg-slate-50/70 dark:bg-zinc-950/60 overflow-x-auto whitespace-pre-wrap">
                            {ex.output || ' '}
                          </pre>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Note */}
                {renderedPreview.notes && (
                  <section className="mb-5">
                    <h3 className="text-sm font-bold mb-1.5 text-slate-900 dark:text-zinc-100">
                      {previewLabels.note}
                    </h3>
                    <div dangerouslySetInnerHTML={{ __html: renderedPreview.notes }} />
                  </section>
                )}

                {/* Tutorial */}
                {renderedPreview.tutorial && (
                  <section className="pt-4 border-t border-dashed border-slate-300 dark:border-zinc-700">
                    <h3 className="text-sm font-bold mb-1.5 text-indigo-600 dark:text-indigo-400">
                      {previewLabels.tutorial}
                    </h3>
                    <div dangerouslySetInnerHTML={{ __html: renderedPreview.tutorial }} />
                  </section>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Statement Resources Panel (Drag & Drop + Copy \includegraphics) */}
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
          'rounded-xl border bg-white dark:bg-zinc-900/70 p-4 transition-colors',
          dragOver
            ? 'border-indigo-500 bg-indigo-500/5 border-dashed'
            : 'border-slate-200 dark:border-zinc-800'
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-indigo-500" />
            <h2 className="text-sm font-semibold">{t('statements.resources')}</h2>
            <Badge tone="neutral">{resources.length}</Badge>
          </div>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer">
            {uploadingResource ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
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
          <div className="py-5 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-zinc-800 rounded-lg">
            {t('statements.noResources')} (Drag &amp; drop PNG, JPG, SVG, PDF here)
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {resources.map((res) => {
              const snippet = `\\includegraphics{${res.name}}`;
              return (
                <div
                  key={res.name}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-medium truncate">{res.name}</div>
                    {res.length > 0 && (
                      <div className="text-[10px] text-slate-400">{formatBytes(res.length)}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleInsertLatex(snippet)}
                      className="px-2 py-1 text-[11px] rounded border border-indigo-500/30 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/10"
                      title="Insert into active editor field"
                    >
                      + TeX
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void copyToClipboard(snippet);
                        toast.success(`${t('common.copied')}: ${snippet}`);
                      }}
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-500"
                      title={t('statements.copyIncludeGraphics')}
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
