import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { StatementSectionLabels } from '@pyp/i18n';
import { AlertTriangle, Columns2, Copy, Eye, FileText, Image as ImageIcon, Loader2, Plus, RefreshCw, Save, Send, Upload } from 'lucide-react';
import { useApp, type ProblemBundle, type SampleTestEntry } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { normalizeStatementText, renderPolygonLatex, validateStatementName } from '../lib/latexPreview';
import { cn, copyToClipboard, formatBytes } from '../lib/utils';
import { Modal } from '../components/Modal';
import { CodeEditor } from '../components/CodeEditor';
import type { PolygonFile, PolygonStatement, PolygonTest, ProblemInfo, ProblemWorkspace, WorkspaceTestEntry } from '../types/polygon';

type EditorFieldKey = Exclude<keyof PolygonStatement, 'encoding' | 'name'>;
type StatementMap = Record<string, PolygonStatement>;
type BusyKey = 'loading' | 'saving' | 'pushingAll' | 'uploadingResource';

const STATEMENT_FIELDS: Array<keyof PolygonStatement> = [
  'encoding', 'name', 'legend', 'input', 'output', 'interaction', 'scoring', 'notes', 'tutorial',
];
const PREVIEW_FIELDS: EditorFieldKey[] = ['legend', 'input', 'output', 'interaction', 'scoring', 'notes', 'tutorial'];
const DEFAULT_INFO: ProblemInfo = { inputFile: 'stdin', outputFile: 'stdout', timeLimit: 1000, memoryLimit: 256, interactive: false };
const EMPTY_STATEMENT: PolygonStatement = { encoding: 'UTF-8', name: '', legend: '', input: '', output: '', notes: '', tutorial: '' };

interface StatementDraft {
  statements: StatementMap;
  dirtyFields: Record<string, Array<keyof PolygonStatement>>;
  activeLang: string;
  info: ProblemInfo;
  resources: PolygonFile[];
  sampleTests: SampleTestEntry[];
  workspaceProject: ProblemWorkspace | null;
  hydrated: boolean;
  loading: boolean;
  saving: boolean;
  pushingAll: boolean;
  uploadingResource: boolean;
}

export class StatementDraftStore {
  private drafts = new Map<string, StatementDraft>();
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  get = (key: string): StatementDraft => {
    let draft = this.drafts.get(key);
    if (!draft) {
      draft = { statements: {}, dirtyFields: {}, activeLang: '', info: DEFAULT_INFO, resources: [], sampleTests: [], workspaceProject: null, hydrated: false, loading: false, saving: false, pushingAll: false, uploadingResource: false };
      this.drafts.set(key, draft);
    }
    return draft;
  };

  patch(key: string, patch: Partial<StatementDraft>) {
    this.drafts.set(key, { ...this.get(key), ...patch });
    this.listeners.forEach((listener) => listener());
  }

  hydrate(key: string, incoming: Partial<Omit<StatementDraft, 'dirtyFields'>>) {
    const draft = this.get(key);
    let statements = draft.statements;
    if (incoming.statements !== undefined) {
      statements = { ...incoming.statements };
      for (const [lang, fields] of Object.entries(draft.dirtyFields)) {
        if (!fields.length) continue;
        const merged = { ...(statements[lang] ?? EMPTY_STATEMENT) };
        for (const field of fields) merged[field] = draft.statements[lang]?.[field];
        statements[lang] = merged;
      }
    }
    this.patch(key, {
      ...incoming,
      statements,
      activeLang: statements[draft.activeLang] ? draft.activeLang : Object.keys(statements)[0] ?? '',
    });
  }

  edit(key: string, lang: string, field: keyof PolygonStatement, value: string) {
    const draft = this.get(key);
    if (!lang || !draft.statements[lang]) return;
    this.patch(key, {
      statements: { ...draft.statements, [lang]: { ...draft.statements[lang], [field]: value } },
      dirtyFields: { ...draft.dirtyFields, [lang]: [...new Set([...(draft.dirtyFields[lang] ?? []), field])] },
    });
  }

  addLanguage(key: string, lang: string, statement: PolygonStatement) {
    const draft = this.get(key);
    if (draft.statements[lang]) {
      this.patch(key, { activeLang: lang });
      return;
    }
    this.patch(key, {
      statements: { ...draft.statements, [lang]: { ...EMPTY_STATEMENT, ...statement } },
      dirtyFields: { ...draft.dirtyFields, [lang]: [...STATEMENT_FIELDS] },
      activeLang: lang,
    });
  }

  acknowledge(key: string, lang: string, saved: PolygonStatement) {
    const draft = this.get(key);
    const fields = (draft.dirtyFields[lang] ?? []).filter((field) => draft.statements[lang]?.[field] !== saved[field]);
    this.patch(key, { dirtyFields: { ...draft.dirtyFields, [lang]: fields } });
  }
}

const statementDrafts = new StatementDraftStore();
const sampleRequests = new WeakMap<PolygonTest[], Map<string, Promise<SampleTestEntry[]>>>();

export class StatementProfileGuard {
  generation = 0;
  constructor(private key: string) {}

  select(key: string) {
    if (key !== this.key) { this.key = key; this.generation++; }
    return this.generation;
  }

  capture() {
    const generation = this.generation;
    return () => this.generation === generation;
  }
}

export function statementSampleValues(test: PolygonTest | WorkspaceTestEntry) {
  return {
    input: test.inputForStatement ?? test.inputForStatements ?? test.input,
    output: test.outputForStatement ?? test.outputForStatements ?? ('answer' in test ? test.answer : undefined),
  };
}

export function resolveStatementSamples(
  tests: PolygonTest[],
  scope: string,
  fetchValue: (method: 'problem.testInput' | 'problem.testAnswer', index: number) => Promise<string>
): Promise<SampleTestEntry[]> {
  let requests = sampleRequests.get(tests);
  if (!requests) { requests = new Map(); sampleRequests.set(tests, requests); }
  const pending = requests.get(scope);
  if (pending) return pending;
  let failed = false;
  const request = Promise.all(tests.filter((test) => test.useInStatements).slice(0, 8).map(async (test) => {
    const inline = statementSampleValues(test);
    const [input, output] = await Promise.allSettled([
      inline.input !== undefined ? Promise.resolve(inline.input) : Promise.resolve().then(() => fetchValue('problem.testInput', test.index)),
      inline.output !== undefined ? Promise.resolve(inline.output) : Promise.resolve().then(() => fetchValue('problem.testAnswer', test.index)),
    ]);
    if (input.status === 'rejected' || output.status === 'rejected') failed = true;
    return {
      index: test.index,
      input: input.status === 'fulfilled' && typeof input.value === 'string' ? input.value : inline.input ?? '',
      output: output.status === 'fulfilled' && typeof output.value === 'string' ? output.value : inline.output ?? '',
    };
  })).then((samples) => { if (failed) requests.delete(scope); return samples; });
  requests.set(scope, request);
  return request;
}

export function statementSaveParams(problemId: number, lang: string, statement: PolygonStatement) {
  const params: Record<string, string | number> = { problemId, lang };
  for (const field of STATEMENT_FIELDS) {
    const value = statement[field];
    if ((field === 'interaction' || field === 'scoring') && value === undefined) continue;
    params[field] = field === 'encoding' ? value || 'UTF-8' : value ?? '';
  }
  return params;
}

export async function persistPolygonStatements(
  store: StatementDraftStore,
  scope: string,
  entries: ReadonlyArray<readonly [string, PolygonStatement]>,
  isCurrent: () => boolean,
  save: (lang: string, statement: PolygonStatement) => Promise<unknown>,
  onSaved: (lang: string, statement: PolygonStatement) => void
) {
  for (const [lang, statement] of entries) {
    if (!isCurrent()) throw new Error('Polygon profile changed. Remaining statements stay unsaved.');
    await save(lang, statement);
    if (!isCurrent()) throw new Error('Polygon profile changed. Statement draft kept unsaved.');
    store.acknowledge(scope, lang, statement);
    onSaved(lang, statement);
  }
}

type RenderedStatement = Record<EditorFieldKey, string>;
const EMPTY_PREVIEW = Object.fromEntries(PREVIEW_FIELDS.map((field) => [field, ''])) as RenderedStatement;
const previewCache = new Map<string, RenderedStatement>();

function cachedPreview(key: string) {
  const hit = previewCache.get(key);
  if (hit) { previewCache.delete(key); previewCache.set(key, hit); }
  return hit;
}

export function scheduleStatementPreview(statement: PolygonStatement, fetching: boolean, commit: (html: RenderedStatement) => void) {
  if (fetching) return () => {};
  const key = JSON.stringify(PREVIEW_FIELDS.map((field) => statement[field] ?? ''));
  const hit = cachedPreview(key);
  if (hit) { commit(hit); return () => {}; }
  let frame: number | undefined;
  let cancelled = false;
  const timer = window.setTimeout(() => {
    frame = window.requestAnimationFrame(() => {
      if (cancelled) return;
      const html = Object.fromEntries(PREVIEW_FIELDS.map((field) => [field, renderPolygonLatex(statement[field] ?? '')])) as RenderedStatement;
      previewCache.set(key, html);
      if (previewCache.size > 32) previewCache.delete(previewCache.keys().next().value!);
      commit(html);
    });
  }, 150);
  return () => { cancelled = true; window.clearTimeout(timer); if (frame !== undefined) window.cancelAnimationFrame(frame); };
}

function useStatementPreview(scope: string, lang: string, statement: PolygonStatement, fetching: boolean) {
  const key = JSON.stringify(PREVIEW_FIELDS.map((field) => statement[field] ?? ''));
  const identity = JSON.stringify([scope, lang]);
  const [preview, setPreview] = useState({ identity, key: '', html: EMPTY_PREVIEW });
  const [compiling, setCompiling] = useState(false);
  useEffect(() => {
    if (fetching || !lang) { setCompiling(false); return; }
    setCompiling(true);
    return scheduleStatementPreview(statement, fetching, (html) => { setPreview({ identity, key, html }); setCompiling(false); });
  }, [scope, lang, key, fetching]);
  return { html: preview.identity === identity ? preview.html : EMPTY_PREVIEW, compiling };
}

interface StatementPreviewProps {
  title: string;
  lang?: string;
  rtl?: boolean;
  busy: boolean;
  info: ProblemInfo;
  labels: StatementSectionLabels;
  rendered: RenderedStatement;
  samples: SampleTestEntry[];
  copyLabel: string;
  onCopy: (value: string) => void;
}

export function StatementPreview({ title, lang, rtl, busy, info, labels, rendered, samples, copyLabel, onCopy }: StatementPreviewProps) {
  const sectionLabels: Record<EditorFieldKey, string> = { legend: '', input: labels.input, output: labels.output, interaction: labels.interaction, scoring: labels.scoring, notes: labels.note, tutorial: labels.tutorial };
  const renderSection = (field: EditorFieldKey) => rendered[field] ? (
    <section key={field} className="polygon-preview-section">
      {sectionLabels[field] && <h3 className="polygon-preview-section-title">{sectionLabels[field]}</h3>}
      <div dangerouslySetInnerHTML={{ __html: rendered[field] }} />
    </section>
  ) : null;

  return (
    <article className="polygon-preview" lang={lang} dir={rtl ? 'rtl' : 'ltr'} aria-busy={busy}>
      <header className="polygon-preview-header">
        <h2 className="polygon-preview-title">{normalizeStatementText(title)}</h2>
        <dl>
          <div><dt>{labels.timeLimit}:</dt><dd>{info.timeLimit / 1000} {labels.seconds}</dd></div>
          <div><dt>{labels.memoryLimit}:</dt><dd>{info.memoryLimit} {labels.megabytes}</dd></div>
          <div><dt>{labels.inputFile}:</dt><dd>{info.inputFile === 'stdin' ? labels.standardInput : info.inputFile}</dd></div>
          <div><dt>{labels.outputFile}:</dt><dd>{info.outputFile === 'stdout' ? labels.standardOutput : info.outputFile}</dd></div>
        </dl>
      </header>
      {renderSection('legend')}
      {renderSection('input')}
      {renderSection('output')}
      {renderSection('interaction')}
      {renderSection('scoring')}
      {samples.length > 0 && <section className="polygon-preview-samples">
        <h3 className="polygon-preview-section-title">{labels.examples}</h3>
        {samples.map((sample) => <div key={sample.index} className="polygon-preview-sample">
          {([['input', labels.exampleInput], ['output', labels.exampleOutput]] as const).map(([field, label]) => (
            <div key={field} className="polygon-preview-sample-data">
              <div className="polygon-preview-sample-heading">
                <h4>{label}</h4>
                <button type="button" className="polygon-preview-sample-copy" aria-label={`${copyLabel} ${label} ${sample.index}`} onClick={() => onCopy(sample[field])}>{copyLabel}</button>
              </div>
              <pre dir="ltr">{sample[field]}</pre>
            </div>
          ))}
        </div>)}
      </section>}
      {renderSection('notes')}
      {renderSection('tutorial')}
    </article>
  );
}

const TOOL_BUTTON = 'inline-flex h-8 items-center justify-center gap-1.5 rounded px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800';
const INPUT_BASE = 'rounded border border-slate-300 bg-white px-3 text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100';
const INPUT = `${INPUT_BASE} w-full py-2 text-sm`;
const TOOL_SELECT = `${INPUT_BASE} h-8 w-auto py-0 text-xs`;

export function StatementEditorView() {
  const { activeProblemId, activeProblemBundle, activeProfile, profiles, problemCache, problemPrefetchState, prefetchProblem, updateProblemCache, workspaceDir, toast } = useApp();
  const { t, polygonLanguages, getPolygonLangInfo, getPreviewLabels } = useI18n();
  const [sourceMode, setSourceMode] = useState<'polygon' | 'workspace'>(activeProblemId ? 'polygon' : 'workspace');
  const [viewMode, setViewMode] = useState<'split' | 'editor' | 'preview'>('split');
  const [section, setSection] = useState<EditorFieldKey | 'all' | 'resources'>('all');
  const [addLanguageOpen, setAddLanguageOpen] = useState(false);
  const [languageSearch, setLanguageSearch] = useState('');
  const [customLanguage, setCustomLanguage] = useState('');
  const [starter, setStarter] = useState(true);
  const [focusedField, setFocusedField] = useState<EditorFieldKey>('legend');
  const fieldRefs = useRef<Partial<Record<EditorFieldKey, HTMLTextAreaElement | null>>>({});
  const selectedProfile = profiles.find((profile) => profile.name === activeProfile);
  const profileKey = JSON.stringify([activeProfile, selectedProfile?.apiUrl, selectedProfile?.apiKey]);
  const polygonKey = JSON.stringify(['polygon', profileKey, activeProblemId]);
  const workspaceKey = JSON.stringify(['workspace', workspaceDir]);
  const scope = sourceMode === 'polygon' ? polygonKey : workspaceKey;
  const profileRef = useRef(new StatementProfileGuard(profileKey));
  const profileGeneration = profileRef.current.select(profileKey);
  const profileIsCurrent = profileRef.current.capture();
  const cacheRef = useRef(problemCache);
  cacheRef.current = problemCache;
  const requestIds = useRef(new Map<string, number>());
  const getDraft = useCallback(() => statementDrafts.get(scope), [scope]);
  const draft = useSyncExternalStore(statementDrafts.subscribe, getDraft, getDraft);
  const { statements, activeLang, info, resources, sampleTests, loading, saving, pushingAll, uploadingResource } = draft;
  const currentStatement = statements[activeLang] ?? EMPTY_STATEMENT;
  const nameValidation = validateStatementName(currentStatement.name ?? '');
  const canWrite = sourceMode === 'workspace' || Boolean(activeProfile && activeProblemId);
  const fetchingProblem = sourceMode === 'polygon' && problemPrefetchState?.problemId === activeProblemId && problemPrefetchState.loading;
  const [sampleLoadingScope, setSampleLoadingScope] = useState('');
  const samplesLoading = sampleLoadingScope === scope;
  const fetching = loading || Boolean(fetchingProblem) || samplesLoading || !draft.hydrated;
  const { html: renderedPreview, compiling } = useStatementPreview(scope, activeLang, currentStatement, fetching);
  const labels = getPreviewLabels(activeLang || 'english');
  const previewLanguage = getPolygonLangInfo(activeLang);
  const openLanguages = Object.keys(statements);
  const dirty = Object.values(draft.dirtyFields).some((fields) => fields.length > 0);

  const reportError = (error: unknown) => toast.error(error instanceof Error ? error.message : String(error));
  const busy = (key: string, field: BusyKey, value: boolean) => statementDrafts.patch(key, { [field]: value });
  const hydrateBundle = useCallback((key: string, bundle: ProblemBundle) => {
    const patch: Partial<StatementDraft> = { hydrated: true };
    if (bundle.statements !== undefined) patch.statements = bundle.statements;
    if (bundle.info) patch.info = bundle.info;
    if (bundle.statementResources) patch.resources = bundle.statementResources;
    if (bundle.tests) {
      const resolved = new Map(bundle.sampleTests?.map((sample) => [sample.index, sample]));
      patch.sampleTests = bundle.tests.filter((test) => test.useInStatements).slice(0, 8).map((test) => {
        const values = statementSampleValues(test);
        const sample = resolved.get(test.index);
        return { index: test.index, input: values.input ?? sample?.input ?? '', output: values.output ?? sample?.output ?? '' };
      });
    } else if (bundle.sampleTests) patch.sampleTests = bundle.sampleTests;
    statementDrafts.hydrate(key, patch);
  }, []);

  const loadFromPolygon = useCallback(async (force = true) => {
    if (!activeProblemId || !activeProfile) return;
    const requestId = (requestIds.current.get(polygonKey) ?? 0) + 1;
    requestIds.current.set(polygonKey, requestId);
    statementDrafts.patch(polygonKey, { loading: true });
    try {
      const bundle = await prefetchProblem(activeProblemId, { force });
      if (bundle && bundle.problemId === activeProblemId && profileRef.current.generation === profileGeneration && requestIds.current.get(polygonKey) === requestId) hydrateBundle(polygonKey, bundle);
    } catch (error) {
      if (profileRef.current.generation === profileGeneration) toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      if (requestIds.current.get(polygonKey) === requestId) statementDrafts.patch(polygonKey, { loading: false, hydrated: true });
    }
  }, [activeProblemId, activeProfile, polygonKey, profileGeneration, prefetchProblem, hydrateBundle, toast]);

  const loadFromWorkspace = useCallback(async () => {
    const requestId = (requestIds.current.get(workspaceKey) ?? 0) + 1;
    requestIds.current.set(workspaceKey, requestId);
    statementDrafts.patch(workspaceKey, { loading: true });
    try {
      const response = await api.getWorkspace(workspaceDir || undefined);
      if (requestIds.current.get(workspaceKey) !== requestId) return;
      const project = response.exists ? response.project : undefined;
      statementDrafts.hydrate(workspaceKey, {
        statements: project?.statements ?? {}, hydrated: true, workspaceProject: project ?? null,
        info: project?.info ?? DEFAULT_INFO,
        resources: (project?.resources ?? []).map((resource) => typeof resource === 'string' ? { name: resource, length: 0, modificationTimeSeconds: 0 } : { name: resource.name, length: resource.size ?? 0, modificationTimeSeconds: 0 }),
        sampleTests: (project?.tests ?? []).filter((test) => test.useInStatements).slice(0, 8).map((test) => { const values = statementSampleValues(test); return { index: test.index, input: values.input ?? '', output: values.output ?? '' }; }),
      });
    } catch (error) { toast.error(error instanceof Error ? error.message : String(error)); }
    finally { if (requestIds.current.get(workspaceKey) === requestId) statementDrafts.patch(workspaceKey, { loading: false, hydrated: true }); }
  }, [workspaceKey, workspaceDir, toast]);

  useEffect(() => {
    if (sourceMode !== 'polygon') return;
    if (activeProblemBundle?.problemId === activeProblemId) hydrateBundle(polygonKey, activeProblemBundle);
    else if (activeProblemId && activeProfile) void loadFromPolygon(false);
  }, [sourceMode, polygonKey, activeProblemId, activeProfile, activeProblemBundle, hydrateBundle, loadFromPolygon]);

  useEffect(() => {
    if (sourceMode === 'workspace') void loadFromWorkspace();
  }, [sourceMode, loadFromWorkspace]);

  useEffect(() => {
    const bundle = activeProblemBundle;
    if (sourceMode !== 'polygon' || !activeProblemId || !activeProfile || bundle?.problemId !== activeProblemId || !bundle.tests || bundle.sampleTests !== undefined || loading || fetchingProblem) return;
    if (!bundle.tests.some((test) => test.useInStatements)) return;
    let cancelled = false;
    setSampleLoadingScope(scope);
    void resolveStatementSamples(bundle.tests, polygonKey, (method, index) => {
      if (!profileIsCurrent()) return Promise.reject(new Error('Polygon profile changed.'));
      return api.callPolygon<string>(method, { problemId: activeProblemId, testset: 'tests', testIndex: index }, activeProfile);
    }).then((samples) => {
      if (cancelled || !profileIsCurrent()) return;
      statementDrafts.patch(polygonKey, { sampleTests: samples });
      if (cacheRef.current[activeProblemId]?.tests === bundle.tests) updateProblemCache(activeProblemId, { sampleTests: samples });
    }).finally(() => { if (!cancelled) setSampleLoadingScope((current) => current === scope ? '' : current); });
    return () => { cancelled = true; setSampleLoadingScope((current) => current === scope ? '' : current); };
  }, [sourceMode, polygonKey, scope, activeProblemId, activeProfile, profileGeneration, activeProblemBundle?.tests, activeProblemBundle?.sampleTests, loading, fetchingProblem, updateProblemCache]);

  const addLanguage = (raw: string) => {
    const lang = raw.trim().toLowerCase();
    if (!lang || !canWrite) return;
    const language = getPolygonLangInfo(lang);
    statementDrafts.addLanguage(scope, lang, { ...(starter ? language?.starterTemplate : {}), encoding: language?.encoding ?? 'UTF-8' });
    setCustomLanguage(''); setAddLanguageOpen(false);
  };

  const insertLatex = (snippet: string) => {
    if (!activeLang || !canWrite) return;
    const textarea = fieldRefs.current[focusedField];
    const value = currentStatement[focusedField] ?? '';
    const start = textarea?.selectionStart ?? value.length;
    const end = textarea?.selectionEnd ?? value.length;
    statementDrafts.edit(scope, activeLang, focusedField, value.slice(0, start) + snippet + value.slice(end));
    if (textarea) window.requestAnimationFrame(() => { if (!textarea.isConnected) return; textarea.focus(); textarea.setSelectionRange(start + snippet.length, start + snippet.length); });
  };

  const savePolygon = async (all = false) => {
    const origin = statementDrafts.get(scope);
    if (sourceMode !== 'polygon' || !activeProblemId || !activeProfile || origin.saving || origin.pushingAll) return;
    const entries = all ? Object.entries(origin.statements) : origin.activeLang ? [[origin.activeLang, origin.statements[origin.activeLang]] as const] : [];
    if (!entries.length) return;
    for (const [lang, statement] of entries) {
      if (!validateStatementName(statement.name ?? '').valid) { statementDrafts.patch(scope, { activeLang: lang }); toast.error(`[${lang}] Problem name must be non-empty single-line text.`); return; }
    }
    const field = all ? 'pushingAll' : 'saving';
    busy(scope, field, true);
    try {
      await persistPolygonStatements(statementDrafts, scope, entries, profileIsCurrent,
        (lang, statement) => api.callPolygon('problem.saveStatement', statementSaveParams(activeProblemId, lang, statement), activeProfile),
        (lang, statement) => updateProblemCache(activeProblemId, { statements: { ...(cacheRef.current[activeProblemId]?.statements ?? {}), [lang]: statement } }));
      if (profileIsCurrent()) toast.success(all ? t('statements.pushAllLanguages') : t('statements.statementSaved', { lang: origin.activeLang }));
    } catch (error) { reportError(error); }
    finally { busy(scope, field, false); }
  };

  const saveWorkspace = async () => {
    const origin = statementDrafts.get(scope);
    if (!origin.activeLang || origin.saving || origin.pushingAll) return;
    const snapshot = origin.statements;
    busy(scope, 'saving', true);
    try {
      const workspace = await api.getWorkspace(workspaceDir || undefined);
      const base = workspace.exists && workspace.project ? workspace.project : (await api.initWorkspace({ dir: workspaceDir || undefined, name: snapshot[origin.activeLang]?.name || 'my-problem', languages: Object.keys(snapshot) })).project;
      const normalized = Object.fromEntries(Object.entries(snapshot).map(([lang, statement]) => [lang, { ...statement, lang, encoding: statement.encoding || 'UTF-8', name: statement.name ?? '', legend: statement.legend ?? '', input: statement.input ?? '', output: statement.output ?? '' }]));
      const saved = await api.saveWorkspace({ dir: workspaceDir || undefined, project: { ...base, ...(sourceMode === 'polygon' && activeProblemId ? { problemId: activeProblemId } : {}), statements: normalized } });
      if (sourceMode === 'workspace') {
        for (const [lang, statement] of Object.entries(snapshot)) statementDrafts.acknowledge(scope, lang, statement);
      }
      statementDrafts.hydrate(workspaceKey, { statements: saved.project.statements, workspaceProject: saved.project, hydrated: true });
      toast.success(t('workspace.savedLocal'));
    } catch (error) { reportError(error); }
    finally { busy(scope, 'saving', false); }
  };

  const uploadResources = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length || !canWrite || statementDrafts.get(scope).uploadingResource) return;
    busy(scope, 'uploadingResource', true);
    try {
      for (const file of list) {
        if (sourceMode === 'polygon' && activeProblemId) {
          if (!profileIsCurrent()) throw new Error('Polygon profile changed. Remaining resources were not uploaded.');
          await api.uploadPolygonFile('problem.saveStatementResource', { file, fileField: 'file', params: { problemId: activeProblemId, name: file.name }, profile: activeProfile! });
        } else await api.uploadWorkspaceResource({ file, dir: workspaceDir || undefined, name: file.name });
      }
      if (sourceMode === 'polygon' && activeProblemId && profileIsCurrent()) {
        const uploaded = await api.callPolygon<PolygonFile[]>('problem.statementResources', { problemId: activeProblemId }, activeProfile!);
        if (!profileIsCurrent()) return;
        statementDrafts.patch(scope, { resources: uploaded });
        if (profileIsCurrent()) updateProblemCache(activeProblemId, { statementResources: uploaded });
      } else if (sourceMode === 'workspace') await loadFromWorkspace();
      toast.success(`${list.length} resource(s) uploaded.`);
    } catch (error) { reportError(error); }
    finally { busy(scope, 'uploadingResource', false); }
  };

  const fields: Array<{ key: EditorFieldKey; label: string }> = [
    { key: 'legend', label: t('statements.legend') }, { key: 'input', label: t('statements.inputFormat') },
    { key: 'output', label: t('statements.outputFormat') }, { key: 'interaction', label: t('statements.interaction') },
    { key: 'scoring', label: t('statements.scoring') }, { key: 'notes', label: t('statements.notes') }, { key: 'tutorial', label: t('statements.tutorial') },
  ];
  const filteredLanguages = useMemo(() => {
    const query = languageSearch.trim().toLowerCase();
    return polygonLanguages.filter((language) => [language.polygonLang, language.nativeName, language.englishName, language.isoCode].some((value) => value.toLowerCase().includes(query)));
  }, [languageSearch, polygonLanguages]);
  return (
    <div className="space-y-3 text-slate-900 dark:text-slate-100">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><FileText className="h-5 w-5 text-slate-500" />{t('statements.title')}</h1>
        <span className="text-xs text-slate-500" role="status">{dirty ? t.raw('common.unsavedChanges') : draft.hydrated ? t.raw('statements.savedDraft') : t.raw('common.fetching')}</span>
      </div>
      <div role="toolbar" aria-label={t.raw('statements.tools')} className="flex flex-wrap items-center gap-1 border-y border-slate-200 py-2 dark:border-slate-800">
        <select aria-label={t.raw('statements.source')} value={sourceMode} onChange={(event) => setSourceMode(event.target.value as 'polygon' | 'workspace')} className={TOOL_SELECT}>
          <option value="polygon">Polygon{activeProblemId ? ` #${activeProblemId}` : ''}</option><option value="workspace">{t('nav.workspace')}</option>
        </select>
        <select aria-label={t.raw('statements.language')} value={activeLang} disabled={!openLanguages.length} onChange={(event) => statementDrafts.patch(scope, { activeLang: event.target.value })} className={cn(TOOL_SELECT, 'max-w-44')}>
          {!openLanguages.length && <option value="">{t('statements.addLanguage')}</option>}
          {openLanguages.map((lang) => <option key={lang} value={lang}>{getPolygonLangInfo(lang)?.nativeName || lang}{draft.dirtyFields[lang]?.length ? ' *' : ''}</option>)}
        </select>
        <button type="button" disabled={!canWrite} onClick={() => setAddLanguageOpen(true)} className={TOOL_BUTTON} title={t('statements.addLanguage')} aria-label={t('statements.addLanguage')}><Plus className="h-4 w-4" /></button>
        <button type="button" disabled={loading || !canWrite} onClick={() => void (sourceMode === 'polygon' ? loadFromPolygon() : loadFromWorkspace())} className={TOOL_BUTTON} title={t('common.refresh')} aria-label={t('common.refresh')}><RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} /></button>
        <span className="mx-1 h-5 border-l border-slate-200 dark:border-slate-700" />
        {([['editor', FileText, t('statements.editorOnly')], ['split', Columns2, t('statements.splitView')], ['preview', Eye, t('statements.previewOnly')]] as const).map(([mode, Icon, label]) => <button type="button" key={mode} onClick={() => setViewMode(mode)} title={label} aria-label={label} aria-pressed={viewMode === mode} className={cn(TOOL_BUTTON, viewMode === mode && 'bg-slate-100 dark:bg-slate-800')}><Icon className="h-3.5 w-3.5" /></button>)}
        <span className="flex-1" />
        <button type="button" disabled={saving || pushingAll || !activeLang} onClick={() => void saveWorkspace()} className={TOOL_BUTTON}><Save className="h-3.5 w-3.5" />{t('statements.saveToWorkspace')}</button>
        {sourceMode === 'polygon' && <button type="button" disabled={!canWrite || saving || pushingAll || !activeLang || !nameValidation.valid} onClick={() => void savePolygon()} className={cn(TOOL_BUTTON, 'bg-slate-900 text-white hover:bg-slate-700 dark:bg-slate-200 dark:text-slate-950 dark:hover:bg-white')}>{saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}{t('statements.saveToPolygon')}</button>}
        {sourceMode === 'polygon' && openLanguages.length > 1 && <button type="button" disabled={!canWrite || saving || pushingAll} onClick={() => void savePolygon(true)} className={TOOL_BUTTON}>{pushingAll && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{t('statements.pushAllLanguages')}</button>}
      </div>
      {!activeLang ? (
        <div className="flex min-h-80 flex-col items-center justify-center gap-3 border-b border-slate-200 text-center dark:border-slate-800">
          {fetching && canWrite ? <Loader2 className="h-5 w-5 animate-spin text-slate-500" /> : <FileText className="h-7 w-7 text-slate-400" />}
          <p className="text-sm text-slate-500">{sourceMode === 'polygon' && !activeProblemId ? 'Select a problem to edit its statement.' : fetching && canWrite ? t.raw('common.fetching') : t('statements.noStatements')}</p>
          {canWrite && !loading && <button type="button" onClick={() => setAddLanguageOpen(true)} className={cn(TOOL_BUTTON, 'border border-slate-300 dark:border-slate-700')}><Plus className="h-4 w-4" />{t('statements.addLanguage')}</button>}
        </div>
      ) : (
        <div className={cn('grid min-h-[65vh] gap-0 overflow-hidden border border-slate-200 dark:border-slate-800', viewMode === 'split' ? 'grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : 'grid-cols-1')}>
          {viewMode !== 'preview' && <div className={cn('min-w-0', viewMode === 'split' && 'border-b border-slate-200 lg:border-b-0 lg:border-r dark:border-slate-800')}>
            <div className="flex flex-wrap gap-1 border-b border-slate-200 p-2 dark:border-slate-800" aria-label="Statement sections">
              {[{ key: 'all' as const, label: 'All' }, ...fields, { key: 'resources' as const, label: t('statements.resources') }].map((item) => <button key={item.key} type="button" aria-pressed={section === item.key} onClick={() => setSection(item.key)} className={cn(TOOL_BUTTON, 'h-7 px-2', section === item.key && 'bg-slate-100 dark:bg-slate-800')}>{item.label}</button>)}
            </div>
            <div className="space-y-3 p-3">
              {section !== 'resources' && <>
                <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
                  <label className="space-y-1 text-xs font-medium">{t('statements.problemName')}<input className={INPUT} value={currentStatement.name ?? ''} disabled={!canWrite} aria-invalid={!nameValidation.valid} onChange={(event) => statementDrafts.edit(scope, activeLang, 'name', event.target.value)} /></label>
                  <label className="space-y-1 text-xs font-medium">{t('statements.encoding')}<input className={INPUT} value={currentStatement.encoding ?? 'UTF-8'} disabled={!canWrite} onChange={(event) => statementDrafts.edit(scope, activeLang, 'encoding', event.target.value)} /></label>
                </div>
                {!nameValidation.valid && <p role="alert" className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{nameValidation.reason === 'multiline' ? t('statements.multilineError') : 'Problem title cannot be empty.'}</p>}
                <div className="flex flex-wrap items-center gap-1" aria-label={t('statements.insertLatex')}>
                  {([['Math', '$x$'], ['Bold', '\\bf{text}'], ['Code', '\\t{code}'], ['List', '\\begin{itemize}\n\\item Item\n\\end{itemize}'], ['Link', '\\url{https://example.com}']] as const).map(([label, snippet]) => <button type="button" key={label} disabled={!canWrite} onMouseDown={(event) => event.preventDefault()} onClick={() => insertLatex(snippet)} className={cn(TOOL_BUTTON, 'h-7 border border-slate-200 font-mono dark:border-slate-800')}>{label}</button>)}
                  <span className="ml-auto text-[11px] text-slate-500">LaTeX / UTF-8</span>
                </div>
                {fields.filter((field) => section === 'all' || section === field.key).map((field) => <CodeEditor key={`${scope}:${activeLang}:${field.key}`} label={field.label} value={currentStatement[field.key] ?? ''} readOnly={!canWrite} minHeight={field.key === 'legend' ? '260px' : '140px'} textareaRef={(element) => { fieldRefs.current[field.key] = element; }} onFocus={() => setFocusedField(field.key)} onChange={(value) => statementDrafts.edit(scope, activeLang, field.key, value)} />)}
              </>}
              {section === 'resources' && <>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">{t('statements.resources')}</h2>
                  <label className={cn(TOOL_BUTTON, 'relative cursor-pointer', (!canWrite || uploadingResource) && 'pointer-events-none opacity-40')}>
                    {uploadingResource ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}{t('statements.uploadResource')}
                    <input type="file" multiple disabled={!canWrite || uploadingResource} aria-label={t('statements.uploadResource')} className="absolute inset-0 w-full cursor-pointer opacity-0" onChange={(event) => { if (event.target.files) void uploadResources(Array.from(event.target.files)); event.target.value = ''; }} />
                  </label>
                </div>
                {!resources.length && <p className="py-6 text-sm text-slate-500">{t('statements.noResources')}</p>}
                <ul className="divide-y divide-slate-200 dark:divide-slate-800">{resources.map((resource) => <li key={resource.name} className="flex items-center gap-2 py-2 text-xs">
                  <ImageIcon className="h-4 w-4 shrink-0 text-slate-400" /><span className="min-w-0 flex-1 break-all font-mono">{resource.name}</span><span className="shrink-0 text-slate-500">{formatBytes(resource.length)}</span>
                  <button type="button" aria-label={`${t('statements.copyIncludeGraphics')}: ${resource.name}`} className={TOOL_BUTTON} onClick={() => void copyToClipboard(`\\includegraphics{${resource.name}}`).catch(reportError)}><Copy className="h-3.5 w-3.5" /></button>
                  <button type="button" className={TOOL_BUTTON} disabled={!canWrite} onClick={() => { insertLatex(`\\includegraphics{${resource.name}}`); setSection(focusedField); }}>{t('statements.insertLatex')}</button>
                </li>)}</ul>
              </>}
            </div>
          </div>}
          {viewMode !== 'editor' && <div className="min-w-0 bg-slate-50/50 dark:bg-slate-950/40">
            <div className="flex h-10 items-center justify-between border-b border-slate-200 px-3 text-xs dark:border-slate-800">
              <span className="font-medium">{t('statements.livePreview')}</span>
              <span role="status" className="flex items-center gap-1.5 text-slate-500">{(fetching || compiling) && <Loader2 className="h-3 w-3 animate-spin" />}{fetching ? t.raw('common.fetching') : compiling ? t.raw('statements.compiling') : 'LaTeX'}</span>
            </div>
            <StatementPreview title={currentStatement.name ?? ''} lang={previewLanguage?.isoCode} rtl={previewLanguage?.rtl} busy={fetching || compiling} info={info} labels={labels} rendered={renderedPreview} samples={sampleTests} copyLabel={t.raw('common.copy')} onCopy={(value) => void copyToClipboard(value).catch(reportError)} />
          </div>}
        </div>
      )}
      <Modal open={addLanguageOpen} onClose={() => setAddLanguageOpen(false)} title={t('statements.addLanguage')} size="md">
        <div className="space-y-3">
          <input aria-label={t('common.search')} placeholder={t('common.searchPlaceholder')} className={INPUT} value={languageSearch} onChange={(event) => setLanguageSearch(event.target.value)} />
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={starter} onChange={(event) => setStarter(event.target.checked)} />{t('statements.useStarterTemplate')}</label>
          <div className="max-h-72 divide-y divide-slate-200 overflow-y-auto dark:divide-slate-800">{filteredLanguages.map((language) => <button type="button" key={language.polygonLang} onClick={() => addLanguage(language.polygonLang)} className="flex w-full items-center justify-between gap-3 px-2 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800">
            <span>{language.nativeName}<span className="ml-2 text-xs text-slate-500">{language.englishName}</span></span><span className="font-mono text-xs text-slate-500">{openLanguages.includes(language.polygonLang) ? t('statements.added') : language.polygonLang}</span>
          </button>)}</div>
          <form className="flex gap-2 border-t border-slate-200 pt-3 dark:border-slate-800" onSubmit={(event) => { event.preventDefault(); addLanguage(customLanguage); }}><input aria-label={t('statements.customLangPlaceholder')} placeholder={t('statements.customLangPlaceholder')} className={INPUT} value={customLanguage} onChange={(event) => setCustomLanguage(event.target.value)} /><button type="submit" disabled={!customLanguage.trim()} className={TOOL_BUTTON}><Plus className="h-4 w-4" />{t('statements.addLanguage')}</button></form>
        </div>
      </Modal>
    </div>
  );
}
