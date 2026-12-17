import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Loader2,
  Play,
  Search,
  Terminal,
  Upload,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api, textToBase64 } from '../lib/api';
import {
  buildCurlCommand,
  cn,
  copyToClipboard,
  formatBytes,
  getMethodName,
  getMethodParams,
} from '../lib/utils';
import { Badge } from '../components/Badge';
import type {
  PolygonApiMethodSpec,
  PolygonApiParameterSpec,
  PolygonCallResponse,
} from '../types/polygon';

const CARD_CLS =
  'rounded-lg border border-neutral-200 dark:border-neutral-700/80 bg-white dark:bg-neutral-900';
const INPUT_CLS =
  'w-full h-10 px-3.5 text-sm rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-500/40 focus:border-neutral-500 transition-colors';

export class PlaygroundParameterError extends Error {
  constructor(readonly parameterName: string, readonly parameterType: string, readonly reason: 'required' | 'format') {
    super(parameterName);
  }
}

export function buildPlaygroundParams(
  spec: PolygonApiMethodSpec,
  values: Record<string, string>,
  included: Record<string, boolean>,
  files: Record<string, File | null> = {}
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const parameter of getMethodParams(spec) as PolygonApiParameterSpec[]) {
    const { name, type } = parameter;
    if (files[name]) continue;
    if (!included[name]) {
      if (parameter.required) throw new PlaygroundParameterError(name, type, 'required');
      continue;
    }
    const raw = values[name] ?? '';
    const invalid = () => { throw new PlaygroundParameterError(name, type, 'format'); };
    const enumValues = parameter.enumValues ?? parameter.enum ?? parameter.values;
    if (enumValues?.length && !enumValues.includes(raw)) invalid();
    if (type === 'number' || type === 'integer') {
      const value = Number(raw);
      if (!raw.trim() || !Number.isFinite(value) || (type === 'integer' && !Number.isSafeInteger(value))) invalid();
      result[name] = value;
    } else if (type === 'boolean') {
      if (raw !== 'true' && raw !== 'false') invalid();
      result[name] = raw === 'true';
    } else if (type === 'json') {
      try {
        result[name] = raw === '' ? raw : JSON.stringify(JSON.parse(raw));
      } catch {
        invalid();
      }
    } else if (type === 'string[]') {
      if (raw.trim().startsWith('[')) {
        let parsed: unknown;
        try { parsed = JSON.parse(raw); } catch { invalid(); }
        if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) invalid();
        result[name] = (parsed as string[]).join(';');
      } else {
        result[name] = raw;
      }
    } else {
      result[name] = raw;
    }
  }
  return result;
}

function renderHighlightedJson(jsonText: string): React.ReactNode {
  if (jsonText.length > 50_000) {
    return jsonText;
  }
  const tokenRegex =
    /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(jsonText)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(jsonText.slice(lastIndex, match.index));
    }
    const token = match[0];
    let cls = 'text-amber-700 dark:text-amber-300';
    if (token.startsWith('"')) {
      if (token.endsWith(':')) {
        cls = 'text-neutral-700 dark:text-sky-300 font-semibold';
      } else {
        cls = 'text-emerald-700 dark:text-emerald-300';
      }
    } else if (token === 'true' || token === 'false') {
      cls = 'text-purple-700 dark:text-purple-300 font-semibold';
    } else if (token === 'null') {
      cls = 'text-rose-600 dark:text-rose-400 italic';
    }

    nodes.push(
      <span key={keyIdx++} className={cls}>
        {token}
      </span>
    );
    lastIndex = match.index + token.length;
  }

  if (lastIndex < jsonText.length) {
    nodes.push(jsonText.slice(lastIndex));
  }
  return nodes;
}

export function ApiPlaygroundView() {
  const { activeProfile, activeProblemId } = useApp();
  return <ApiPlaygroundPanel key={JSON.stringify([activeProfile, activeProblemId])} />;
}

function ApiPlaygroundPanel() {
  const { activeProblemId, activeProfile, toast } = useApp();
  const { t } = useI18n();
  const mountedRef = useRef(true);
  const executionSeqRef = useRef(0);
  const executionPendingRef = useRef(false);
  const copyCurlRef = useRef(0);
  const copyResponseRef = useRef(0);
  const selectedMethodRef = useRef('');
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const [methods, setMethods] = useState<PolygonApiMethodSpec[]>([]);
  const [loadingMethods, setLoadingMethods] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedMethodName, setSelectedMethodName] = useState<string>('');
  selectedMethodRef.current = selectedMethodName;

  // Dynamic parameter form values
  const [paramValues, setParamValues] = useState<Record<string, string>>({});
  const [includedParams, setIncludedParams] = useState<Record<string, boolean>>({});
  const updateParameter = (parameter: PolygonApiParameterSpec, value: string) => {
    setParamValues((prev) => ({ ...prev, [parameter.name]: value }));
    const optionalChoice = parameter.type === 'boolean' || Boolean(parameter.enumValues ?? parameter.enum ?? parameter.values);
    setIncludedParams((prev) => ({ ...prev, [parameter.name]: optionalChoice ? value !== '' : true }));
  };
  const [fileParams, setFileParams] = useState<Record<string, File | null>>({});

  // Execution result
  const [executing, setExecuting] = useState(false);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [response, setResponse] = useState<PolygonCallResponse<unknown> | null>(null);
  const [responseMode, setResponseMode] = useState<'json' | 'raw'>('json');
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [copiedResponse, setCopiedResponse] = useState(false);

  useEffect(() => {
    let current = true;
    setLoadingMethods(true);
    api
      .getPolygonMethods()
      .then((list) => {
        if (!current || !mountedRef.current) return;
        const arr = Array.isArray(list) ? list : [];
        setMethods(arr);
        if (arr.length > 0 && !selectedMethodName) {
          setSelectedMethodName(getMethodName(arr[0]));
        }
      })
      .catch((err) => {
        if (current && mountedRef.current) toast.error(err instanceof Error ? err.message : String(err));
      })
      .finally(() => { if (current && mountedRef.current) setLoadingMethods(false); });
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const m of methods) {
      if (m.category) set.add(m.category);
    }
    return Array.from(set);
  }, [methods]);

  const filteredMethods = useMemo(() => {
    const q = search.trim().toLowerCase();
    return methods.filter((m) => {
      const mName = getMethodName(m);
      if (selectedCategory !== 'ALL' && m.category !== selectedCategory) return false;
      if (
        q &&
        !mName.toLowerCase().includes(q) &&
        !(m.description || '').toLowerCase().includes(q) &&
        !(m.category || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [methods, search, selectedCategory]);

  const groupedMethods = useMemo(() => {
    const map = new Map<string, PolygonApiMethodSpec[]>();
    for (const m of filteredMethods) {
      const cat = m.category || 'other';
      const arr = map.get(cat) ?? [];
      arr.push(m);
      map.set(cat, arr);
    }
    return Array.from(map.entries());
  }, [filteredMethods]);

  const selectedMethod = useMemo(
    () => methods.find((m) => getMethodName(m) === selectedMethodName) ?? null,
    [methods, selectedMethodName]
  );

  // Reset form defaults when switching selected method
  useEffect(() => {
    if (!selectedMethod) return;
    const params = getMethodParams(selectedMethod) as PolygonApiParameterSpec[];
    const defaults: Record<string, string> = {};
    for (const p of params) {
      if (p.name === 'problemId' && activeProblemId) {
        defaults[p.name] = String(activeProblemId);
      } else if (p.defaultValue !== undefined) {
        defaults[p.name] = String(p.defaultValue);
      } else if (p.default !== undefined) {
        defaults[p.name] = String(p.default);
      } else {
        defaults[p.name] = '';
      }
    }
    const included: Record<string, boolean> = {};
    for (const parameter of params) {
      included[parameter.name] = parameter.name === 'problemId' && Boolean(activeProblemId) ||
        parameter.defaultValue !== undefined || parameter.default !== undefined;
    }
    executionSeqRef.current++;
    executionPendingRef.current = false;
    setExecuting(false);
    setCopiedCurl(false);
    setCopiedResponse(false);
    setIncludedParams(included);
    setParamValues(defaults);
    setFileParams({});
    setResponse(null);
    setDurationMs(null);
  }, [selectedMethod, activeProblemId]);

  const buildTypedParams = (spec: PolygonApiMethodSpec) =>
    buildPlaygroundParams(spec, paramValues, includedParams, fileParams);

  const showParameterError = (err: unknown) => {
    toast.error(err instanceof PlaygroundParameterError
      ? t.raw(err.reason === 'required' ? 'api.requiredParameter' : 'api.invalidParameter', {
          name: err.parameterName, type: err.parameterType,
        })
      : err instanceof Error ? err.message : String(err));
  };

  const handleExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMethod || executionPendingRef.current) return;
    const methodName = getMethodName(selectedMethod);
    let typedParams: Record<string, unknown>;
    try {
      typedParams = buildTypedParams(selectedMethod);
    } catch (err) {
      showParameterError(err);
      return;
    }
    const seq = ++executionSeqRef.current;
    executionPendingRef.current = true;
    const isCurrent = () => mountedRef.current && executionSeqRef.current === seq && selectedMethodRef.current === methodName;

    setExecuting(true);
    setResponse(null);
    const started = performance.now();

    try {
      const attachedFileEntry = Object.entries(fileParams).find(([, f]) => f !== null);
      if (attachedFileEntry && attachedFileEntry[1]) {
        const [fieldName, fileObj] = attachedFileEntry;
        const result = await api.uploadPolygonFile(methodName, {
          file: fileObj,
          fileField: fieldName,
          params: typedParams,
          profile: activeProfile ?? undefined,
        });
        if (!isCurrent()) return;
        setDurationMs(Math.round(performance.now() - started));
        setResponse({ status: 'OK', result });
        setResponseMode(typeof result === 'string' ? 'raw' : 'json');
      } else {
        const res = await api.callPolygonRaw(
          methodName,
          typedParams,
          activeProfile ?? undefined
        );
        if (!isCurrent()) return;
        setDurationMs(Math.round(performance.now() - started));
        setResponse(res);
        setResponseMode(res.status === 'OK' && typeof res.result === 'string' ? 'raw' : 'json');
      }
    } catch (err) {
      if (!isCurrent()) return;
      setDurationMs(Math.round(performance.now() - started));
      setResponse({
        status: 'FAILED',
        comment: err instanceof Error ? err.message : String(err),
      });
      setResponseMode('json');
    } finally {
      if (isCurrent()) { executionPendingRef.current = false; setExecuting(false); }
    }
  };

  const handleCopyCurl = async () => {
    if (!selectedMethod) return;
    const methodName = getMethodName(selectedMethod);
    const sequence = executionSeqRef.current;
    const request = ++copyCurlRef.current;
    const current = () => mountedRef.current && selectedMethodRef.current === methodName &&
      executionSeqRef.current === sequence && copyCurlRef.current === request;
    try {
      const cmd = buildCurlCommand(methodName, buildTypedParams(selectedMethod), activeProfile ?? undefined);
      await copyToClipboard(cmd);
      if (!current()) return;
      setCopiedCurl(true);
      toast.success(t('common.copied'));
      window.setTimeout(() => { if (current()) setCopiedCurl(false); }, 1500);
    } catch (err) {
      if (current()) showParameterError(err);
    }
  };

  const formattedJsonText = useMemo(() => {
    if (!response) return '';
    return JSON.stringify(response, null, 2);
  }, [response]);

  const rawResponseText = useMemo(() => {
    if (!response) return '';
    if (response.resultBase64) return response.resultBase64;
    if (response.status === 'OK' && typeof response.result === 'string') {
      return response.result;
    }
    return JSON.stringify(response, null, 2);
  }, [response]);

  const handleCopyResponse = async () => {
    if (!response) return;
    const sequence = executionSeqRef.current;
    const request = ++copyResponseRef.current;
    const methodName = selectedMethodName;
    const current = () => mountedRef.current && selectedMethodRef.current === methodName &&
      executionSeqRef.current === sequence && copyResponseRef.current === request;
    const text = responseMode === 'json' ? formattedJsonText : rawResponseText;
    try {
      await copyToClipboard(text);
      if (!current()) return;
      setCopiedResponse(true);
      toast.success(t('common.copied'));
      window.setTimeout(() => { if (current()) setCopiedResponse(false); }, 1500);
    } catch (err) {
      if (current()) toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDownloadResponse = async () => {
    if (!selectedMethod || !response) return;
    const methodName = getMethodName(selectedMethod);
    const sequence = executionSeqRef.current;
    const current = () => mountedRef.current && selectedMethodRef.current === methodName && executionSeqRef.current === sequence;
    try {
      if (response.resultBase64) {
        const ext = response.contentType?.includes('zip')
          ? 'zip'
          : response.contentType?.includes('pdf')
            ? 'pdf'
            : 'bin';
        const res = await api.saveDownloadedData({
          defaultName: `${methodName.replace(/\./g, '_')}.${ext}`,
          dataBase64: response.resultBase64,
          mimeType: response.contentType,
        });
        if (current() && res.savedPath) toast.success(`${t.raw('common.saved')} (${res.savedPath})`);
      } else {
        const text =
          typeof response.result === 'string'
            ? response.result
            : JSON.stringify(response, null, 2);
        const isText = typeof response.result === 'string';
        const res = await api.saveDownloadedData({
          defaultName: `${methodName.replace(/\./g, '_')}.${isText ? 'txt' : 'json'}`,
          dataBase64: textToBase64(text),
          mimeType: isText ? 'text/plain' : 'application/json',
        });
        if (current() && res.savedPath) toast.success(`${t.raw('common.saved')} (${res.savedPath})`);
      }
    } catch (err) {
      if (current()) toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const methodParams = selectedMethod
    ? (getMethodParams(selectedMethod) as PolygonApiParameterSpec[])
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-50 flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-md bg-neutral-500/15 text-neutral-600 dark:text-neutral-400 border border-neutral-500/25">
              <Terminal className="w-5 h-5" />
            </span>
            <span>{t('api.title')}</span>
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-300 mt-1.5 leading-relaxed">
            {t('api.subtitle')}
          </p>
        </div>
        <Badge tone="neutral">{t('api.methodsCount', { count: methods.length })}</Badge>
      </div>

      {/* 2-Column IDE Layout */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Left: Searchable Method Catalog (w-80) */}
        <div
          className={cn(
            CARD_CLS,
            'w-full lg:w-80 shrink-0 overflow-hidden flex flex-col max-h-[78vh]'
          )}
        >
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 space-y-3 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -tranneutral-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('api.searchMethods')}
                className={cn(INPUT_CLS, 'pl-10')}
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={cn(
                  'px-2.5 py-1 text-xs font-semibold uppercase rounded-lg transition-colors',
                  selectedCategory === 'ALL'
                    ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                )}
              >
                {t('common.all')} ({methods.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={cn(
                    'px-2.5 py-1 text-xs font-semibold uppercase rounded-lg transition-colors',
                    selectedCategory === cat
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-y-auto flex-1 divide-y divide-neutral-200 dark:divide-neutral-800">
            {loadingMethods ? (
              <div className="p-10 text-center text-sm text-neutral-500 dark:text-neutral-400">
                <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2.5 text-neutral-500" />
                {t('common.loading')}
              </div>
            ) : groupedMethods.length === 0 ? (
              <div className="p-10 text-center text-sm text-neutral-500 dark:text-neutral-400">
                {t('common.empty')}
              </div>
            ) : (
              groupedMethods.map(([cat, list]) => (
                <div key={cat} className="py-2">
                  <div className="px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    {cat} ({list.length})
                  </div>
                  {list.map((m) => {
                    const mName = getMethodName(m);
                    const active = mName === selectedMethodName;
                    const isWrite = m.accessLevel === 'WRITE' || m.accessLevel === 'OWNER';
                    return (
                      <button
                        key={mName}
                        type="button"
                        onClick={() => setSelectedMethodName(mName)}
                        className={cn(
                          'w-full px-4 py-2.5 text-left flex items-center justify-between gap-2 text-sm transition-colors',
                          active
                            ? 'bg-neutral-500/15 text-neutral-700 dark:text-neutral-200 font-semibold border-l-4 border-neutral-500 pl-3'
                            : 'hover:bg-neutral-50/50 dark:hover:bg-neutral-800/60 text-neutral-700 dark:text-neutral-200'
                        )}
                      >
                        <span className="font-mono truncate">{mName}</span>
                        <span
                          className={cn(
                            'text-xs font-mono font-semibold px-2 py-0.5 rounded-md border shrink-0',
                            isWrite
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                              : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                          )}
                        >
                          {m.accessLevel || 'READ'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: Parameter Form & Syntax-Clean Response Panel */}
        <div className="flex-1 min-w-0 w-full space-y-6">
          {selectedMethod ? (
            <>
              <form onSubmit={handleExecute} className={cn(CARD_CLS, 'p-6 space-y-5')}>
                {/* Method Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-neutral-200 dark:border-neutral-800">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-lg font-semibold font-mono text-neutral-600 dark:text-neutral-400 break-all">
                        {getMethodName(selectedMethod)}
                      </h2>
                      <Badge tone="neutral">{selectedMethod.category}</Badge>
                      {selectedMethod.accessLevel && (
                        <Badge
                          tone={
                            selectedMethod.accessLevel === 'WRITE' ||
                            selectedMethod.accessLevel === 'OWNER'
                              ? 'amber'
                              : 'emerald'
                          }
                        >
                          {selectedMethod.accessLevel}
                        </Badge>
                      )}
                      <Badge tone="sky">{selectedMethod.responseType}</Badge>
                    </div>
                    <p className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
                      {selectedMethod.description}
                    </p>
                    {selectedMethod.returns && (
                      <p className="text-xs font-mono text-neutral-500 dark:text-neutral-400">
                        Returns: {selectedMethod.returns}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyCurl()}
                      className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                    >
                      {copiedCurl ? (
                        <Check className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                      <span>{t('api.copyCurl')}</span>
                    </button>
                    <button
                      type="submit"
                      disabled={executing}
                      className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold rounded-md bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-neutral-100 dark:hover:bg-white dark:text-neutral-950 disabled:opacity-50 transition-colors"
                    >
                      {executing ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Play className="w-4 h-4" />
                      )}
                      <span>{executing ? t('api.executing') : t('api.execute')}</span>
                    </button>
                  </div>
                </div>

                {/* Typed Parameter Form */}
                <div className="space-y-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    {t('api.parameters')}
                  </h3>

                  {methodParams.length === 0 ? (
                    <div className="p-4 rounded-md bg-neutral-50 dark:bg-neutral-950/60 border border-neutral-200 dark:border-neutral-800 text-sm text-neutral-500 dark:text-neutral-400 italic">
                      {t('api.noParameters')}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {methodParams.map((p) => {
                        const enumOpts = p.enumValues || p.enum || p.values;
                        const isWide =
                          p.multiline ||
                          p.type === 'text' ||
                          p.type === 'file' ||
                          p.type === 'json';
                        return (
                          <div key={p.name} className={isWide ? 'md:col-span-2' : ''}>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <label htmlFor={`api-${p.name}`} className="text-sm font-mono font-semibold text-neutral-800 dark:text-neutral-100 flex items-center gap-1">
                                <span>{p.name}</span>
                                {p.required && <span className="text-rose-500">*</span>}
                              </label>
                              <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
                                {p.type}
                              </span>
                            </div>

                            {!p.required && (
                              <label className="flex items-center gap-2 mb-2 text-sm text-neutral-600 dark:text-neutral-400">
                                <input
                                  type="checkbox"
                                  checked={Boolean(includedParams[p.name])}
                                  onChange={(event) => {
                                    const included = event.target.checked;
                                    setIncludedParams((prev) => ({ ...prev, [p.name]: included }));
                                    if (!included) setFileParams((prev) => ({ ...prev, [p.name]: null }));
                                  }}
                                />
                                {t.raw('api.includeParameter')}
                              </label>
                            )}

                            {p.type === 'boolean' ? (
                              <select
                                id={`api-${p.name}`}
                                value={paramValues[p.name] ?? ''}
                                onChange={(e) => updateParameter(p, e.target.value)}
                                className={cn(INPUT_CLS, 'font-mono')}
                              >
                                <option value="">— ({t('common.optional')}) —</option>
                                <option value="true">true</option>
                                <option value="false">false</option>
                              </select>
                            ) : enumOpts && enumOpts.length > 0 ? (
                              <select
                                id={`api-${p.name}`}
                                value={paramValues[p.name] ?? ''}
                                onChange={(e) => updateParameter(p, e.target.value)}
                                className={cn(INPUT_CLS, 'font-mono')}
                              >
                                <option value="">— select —</option>
                                {enumOpts.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : p.type === 'file' || p.acceptsBinary ? (
                              <div className="space-y-2.5">
                                <div className="flex items-center gap-3">
                                  <label className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer transition-colors">
                                    <Upload className="w-4 h-4 text-neutral-500" />
                                    <span>
                                      {fileParams[p.name]?.name || t.raw('api.attachFile')}
                                    </span>
                                    <input
                                      type="file"
                                      className="hidden"
                                      onChange={(e) =>
                                        setFileParams((prev) => ({
                                          ...prev,
                                          [p.name]: e.target.files?.[0] ?? null,
                                        }))
                                      }
                                    />
                                  </label>
                                  {fileParams[p.name] && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setFileParams((prev) => ({ ...prev, [p.name]: null }))
                                      }
                                      className="text-sm font-medium text-rose-600 dark:text-rose-400 hover:underline"
                                    >
                                      Clear
                                    </button>
                                  )}
                                </div>
                                {!fileParams[p.name] && (
                                  <textarea
                                    rows={4}
                                    value={paramValues[p.name] ?? ''}
                                    onChange={(e) => updateParameter(p, e.target.value)}
                                    placeholder="Or paste raw text content..."
                                    className="w-full p-3.5 text-sm font-mono leading-relaxed rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-500/40"
                                  />
                                )}
                              </div>
                            ) : p.multiline || p.type === 'text' || p.type === 'json' ? (
                              <textarea
                                id={`api-${p.name}`}
                                rows={4}
                                value={paramValues[p.name] ?? ''}
                                onChange={(e) => updateParameter(p, e.target.value)}
                                className="w-full p-3.5 text-sm font-mono leading-relaxed rounded-md border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-500/40"
                              />
                            ) : (
                              <input
                                id={`api-${p.name}`}
                                step={p.type === 'integer' ? 1 : 'any'}
                                type={
                                  p.type === 'number' || p.type === 'integer' ? 'number' : 'text'
                                }
                                value={paramValues[p.name] ?? ''}
                                onChange={(e) => updateParameter(p, e.target.value)}
                                className={cn(INPUT_CLS, 'font-mono')}
                              />
                            )}

                            {p.description && (
                              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5 leading-relaxed">
                                {p.description}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </form>

              {/* Executing Spinner Panel */}
              {executing && (
                <div className={cn(CARD_CLS, 'p-10 flex flex-col items-center justify-center gap-3 text-center')}>
                  <div className="relative flex items-center justify-center w-12 h-12">
                    <Loader2 className="w-6 h-6 text-neutral-500 animate-spin" />
                  </div>
                  <div className="text-sm font-semibold text-neutral-800 dark:text-neutral-100">
                    {t('api.executing')}
                  </div>
                  <div className="text-xs font-mono text-neutral-500 dark:text-neutral-400">
                    {getMethodName(selectedMethod)}
                  </div>
                </div>
              )}

              {/* Response Panel */}
              {response && (
                <div className={cn(CARD_CLS, 'overflow-hidden')}>
                  <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/70 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                        {t('api.response')}
                      </span>
                      <Badge tone={response.status === 'OK' ? 'emerald' : 'rose'}>
                        {response.status}
                      </Badge>
                      {durationMs !== null && (
                        <span className="text-xs font-mono font-medium text-neutral-500 dark:text-neutral-400">
                          {t('api.duration', { ms: durationMs })}
                        </span>
                      )}
                      {response.contentType && (
                        <Badge tone="neutral">{response.contentType}</Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!response.resultBase64 && (
                        <div className="inline-flex rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-0.5">
                          <button
                            type="button"
                            onClick={() => setResponseMode('json')}
                            className={cn(
                              'px-3 py-1 text-xs font-semibold rounded-lg transition-colors',
                              responseMode === 'json'
                                ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                                : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                            )}
                          >
                            JSON
                          </button>
                          <button
                            type="button"
                            onClick={() => setResponseMode('raw')}
                            className={cn(
                              'px-3 py-1 text-xs font-semibold rounded-lg transition-colors',
                              responseMode === 'raw'
                                ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                                : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                            )}
                          >
                            {t('common.raw')}
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleCopyResponse()}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 text-sm font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                      >
                        {copiedResponse ? (
                          <Check className="w-4 h-4 text-emerald-500" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                        <span>{copiedResponse ? t('common.copied') : t('common.copy')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDownloadResponse()}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 text-sm font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors"
                      >
                        <Download className="w-4 h-4 text-emerald-500" />
                        <span>{t('api.downloadResult')}</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-5 bg-neutral-50 dark:bg-neutral-950 max-h-[480px] overflow-auto">
                    {response.resultBase64 ? (
                      <div className="space-y-3 text-sm">
                        <div className="text-neutral-700 dark:text-neutral-200 font-medium">
                          Binary payload received (
                          {formatBytes(Math.floor((response.resultBase64.length * 3) / 4))})
                        </div>
                        <pre className="p-4 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 font-mono text-xs leading-relaxed text-neutral-700 dark:text-neutral-300 break-all max-h-48 overflow-y-auto">
                          {response.resultBase64.slice(0, 600)}
                          {response.resultBase64.length > 600 ? '...' : ''}
                        </pre>
                      </div>
                    ) : responseMode === 'json' ? (
                      <pre className="font-mono text-sm leading-6 whitespace-pre-wrap break-words text-neutral-800 dark:text-neutral-200">
                        {renderHighlightedJson(formattedJsonText)}
                      </pre>
                    ) : (
                      <pre className="font-mono text-sm leading-6 whitespace-pre-wrap break-words text-neutral-800 dark:text-neutral-200">
                        {rawResponseText}
                      </pre>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className={cn(CARD_CLS, 'p-14 text-center text-sm text-neutral-500 dark:text-neutral-400')}>
              Select a Polygon API method from the catalog.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
