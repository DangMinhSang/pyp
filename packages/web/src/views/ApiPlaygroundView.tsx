import React, { useEffect, useMemo, useState } from 'react';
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
  'rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-sm dark:shadow-none';
const INPUT_CLS =
  'w-full h-10 px-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition-colors';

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
        cls = 'text-indigo-700 dark:text-sky-300 font-semibold';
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
  const { activeProblemId, activeProfile, toast } = useApp();
  const { t } = useI18n();

  const [methods, setMethods] = useState<PolygonApiMethodSpec[]>([]);
  const [loadingMethods, setLoadingMethods] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedMethodName, setSelectedMethodName] = useState<string>('');

  // Dynamic parameter form values
  const [paramValues, setParamValues] = useState<Record<string, string>>({});
  const [fileParams, setFileParams] = useState<Record<string, File | null>>({});

  // Execution result
  const [executing, setExecuting] = useState(false);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [response, setResponse] = useState<PolygonCallResponse<unknown> | null>(null);
  const [responseMode, setResponseMode] = useState<'json' | 'raw'>('json');
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [copiedResponse, setCopiedResponse] = useState(false);

  useEffect(() => {
    setLoadingMethods(true);
    api
      .getPolygonMethods()
      .then((list) => {
        const arr = Array.isArray(list) ? list : [];
        setMethods(arr);
        if (arr.length > 0 && !selectedMethodName) {
          setSelectedMethodName(getMethodName(arr[0]));
        }
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : String(err));
      })
      .finally(() => setLoadingMethods(false));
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
    setParamValues(defaults);
    setFileParams({});
    setResponse(null);
    setDurationMs(null);
  }, [selectedMethod, activeProblemId]);

  const buildTypedParams = (spec: PolygonApiMethodSpec): Record<string, unknown> => {
    const params = getMethodParams(spec) as PolygonApiParameterSpec[];
    const out: Record<string, unknown> = {};
    for (const p of params) {
      const raw = paramValues[p.name];
      if (raw === undefined || raw === '') continue;
      if (p.type === 'number' || p.type === 'integer') {
        const num = Number(raw);
        out[p.name] = Number.isNaN(num) ? raw : num;
      } else if (p.type === 'boolean') {
        if (raw === 'true') out[p.name] = true;
        else if (raw === 'false') out[p.name] = false;
      } else if (p.type === 'json') {
        try {
          out[p.name] = JSON.parse(raw);
        } catch {
          out[p.name] = raw;
        }
      } else {
        out[p.name] = raw;
      }
    }
    return out;
  };

  const handleExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMethod) return;
    const methodName = getMethodName(selectedMethod);
    const typedParams = buildTypedParams(selectedMethod);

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
        setDurationMs(Math.round(performance.now() - started));
        setResponse({ status: 'OK', result });
        setResponseMode(typeof result === 'string' ? 'raw' : 'json');
      } else {
        const res = await api.callPolygonRaw(
          methodName,
          typedParams,
          activeProfile ?? undefined
        );
        setDurationMs(Math.round(performance.now() - started));
        setResponse(res);
        setResponseMode(res.status === 'OK' && typeof res.result === 'string' ? 'raw' : 'json');
      }
    } catch (err) {
      setDurationMs(Math.round(performance.now() - started));
      setResponse({
        status: 'FAILED',
        comment: err instanceof Error ? err.message : String(err),
      });
      setResponseMode('json');
    } finally {
      setExecuting(false);
    }
  };

  const handleCopyCurl = async () => {
    if (!selectedMethod) return;
    const methodName = getMethodName(selectedMethod);
    const cmd = buildCurlCommand(
      methodName,
      buildTypedParams(selectedMethod),
      activeProfile ?? undefined
    );
    await copyToClipboard(cmd);
    setCopiedCurl(true);
    toast.success(t('common.copied'));
    window.setTimeout(() => setCopiedCurl(false), 1500);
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
    const text = responseMode === 'json' ? formattedJsonText : rawResponseText;
    await copyToClipboard(text);
    setCopiedResponse(true);
    toast.success(t('common.copied'));
    window.setTimeout(() => setCopiedResponse(false), 1500);
  };

  const handleDownloadResponse = async () => {
    if (!selectedMethod || !response) return;
    const methodName = getMethodName(selectedMethod);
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
        if (res.savedPath) toast.success(`Saved to ${res.savedPath}`);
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
        if (res.savedPath) toast.success(`Saved to ${res.savedPath}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25">
              <Terminal className="w-5 h-5" />
            </span>
            <span>{t('api.title')}</span>
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
            {t('api.subtitle')}
          </p>
        </div>
        <Badge tone="indigo">{t('api.methodsCount', { count: methods.length })}</Badge>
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
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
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
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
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
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-y-auto flex-1 divide-y divide-slate-200 dark:divide-slate-800">
            {loadingMethods ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2.5 text-indigo-500" />
                {t('common.loading')}
              </div>
            ) : groupedMethods.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                {t('common.empty')}
              </div>
            ) : (
              groupedMethods.map(([cat, list]) => (
                <div key={cat} className="py-2">
                  <div className="px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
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
                            ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 font-semibold border-l-4 border-indigo-500 pl-3'
                            : 'hover:bg-indigo-50/50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-200'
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
                <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-lg font-bold font-mono text-indigo-600 dark:text-indigo-400 break-all">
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
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {selectedMethod.description}
                    </p>
                    {selectedMethod.returns && (
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        Returns: {selectedMethod.returns}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyCurl()}
                      className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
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
                      className="inline-flex items-center gap-2 h-10 px-5 text-sm font-bold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm disabled:opacity-50 transition-colors"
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
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t('api.parameters')}
                  </h3>

                  {methodParams.length === 0 ? (
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400 italic">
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
                              <label className="text-sm font-mono font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1">
                                <span>{p.name}</span>
                                {p.required && <span className="text-rose-500">*</span>}
                              </label>
                              <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                {p.type}
                              </span>
                            </div>

                            {p.type === 'boolean' ? (
                              <select
                                value={paramValues[p.name] ?? ''}
                                onChange={(e) =>
                                  setParamValues((prev) => ({
                                    ...prev,
                                    [p.name]: e.target.value,
                                  }))
                                }
                                className={cn(INPUT_CLS, 'font-mono')}
                              >
                                <option value="">— ({t('common.optional')}) —</option>
                                <option value="true">true</option>
                                <option value="false">false</option>
                              </select>
                            ) : enumOpts && enumOpts.length > 0 ? (
                              <select
                                value={paramValues[p.name] ?? ''}
                                onChange={(e) =>
                                  setParamValues((prev) => ({
                                    ...prev,
                                    [p.name]: e.target.value,
                                  }))
                                }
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
                                  <label className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors">
                                    <Upload className="w-4 h-4 text-indigo-500" />
                                    <span>
                                      {fileParams[p.name]?.name || 'Attach binary/text file...'}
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
                                    onChange={(e) =>
                                      setParamValues((prev) => ({
                                        ...prev,
                                        [p.name]: e.target.value,
                                      }))
                                    }
                                    placeholder="Or paste raw text content..."
                                    className="w-full p-3.5 text-sm font-mono leading-relaxed rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                                  />
                                )}
                              </div>
                            ) : p.multiline || p.type === 'text' || p.type === 'json' ? (
                              <textarea
                                rows={4}
                                value={paramValues[p.name] ?? ''}
                                onChange={(e) =>
                                  setParamValues((prev) => ({
                                    ...prev,
                                    [p.name]: e.target.value,
                                  }))
                                }
                                className="w-full p-3.5 text-sm font-mono leading-relaxed rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                              />
                            ) : (
                              <input
                                type={
                                  p.type === 'number' || p.type === 'integer' ? 'number' : 'text'
                                }
                                value={paramValues[p.name] ?? ''}
                                onChange={(e) =>
                                  setParamValues((prev) => ({
                                    ...prev,
                                    [p.name]: e.target.value,
                                  }))
                                }
                                className={cn(INPUT_CLS, 'font-mono')}
                              />
                            )}

                            {p.description && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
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
                    <span className="absolute inset-0 rounded-full border-2 border-indigo-500/20 border-t-indigo-500 animate-spin" />
                    <Loader2 className="w-6 h-6 text-indigo-500 animate-spin" />
                  </div>
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {t('api.executing')}
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {getMethodName(selectedMethod)}
                  </div>
                </div>
              )}

              {/* Response Panel */}
              {response && (
                <div className={cn(CARD_CLS, 'overflow-hidden')}>
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {t('api.response')}
                      </span>
                      <Badge tone={response.status === 'OK' ? 'emerald' : 'rose'}>
                        {response.status}
                      </Badge>
                      {durationMs !== null && (
                        <span className="text-xs font-mono font-medium text-slate-500 dark:text-slate-400">
                          {t('api.duration', { ms: durationMs })}
                        </span>
                      )}
                      {response.contentType && (
                        <Badge tone="neutral">{response.contentType}</Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!response.resultBase64 && (
                        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
                          <button
                            type="button"
                            onClick={() => setResponseMode('json')}
                            className={cn(
                              'px-3 py-1 text-xs font-semibold rounded-lg transition-colors',
                              responseMode === 'json'
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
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
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            )}
                          >
                            {t('common.raw')}
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleCopyResponse()}
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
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
                        className="inline-flex items-center gap-1.5 h-9 px-3.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                      >
                        <Download className="w-4 h-4 text-emerald-500" />
                        <span>{t('api.downloadResult')}</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-5 bg-slate-50 dark:bg-slate-950 max-h-[480px] overflow-auto">
                    {response.resultBase64 ? (
                      <div className="space-y-3 text-sm">
                        <div className="text-slate-700 dark:text-slate-200 font-medium">
                          Binary payload received (
                          {formatBytes(Math.floor((response.resultBase64.length * 3) / 4))})
                        </div>
                        <pre className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-mono text-xs leading-relaxed text-slate-700 dark:text-slate-300 break-all max-h-48 overflow-y-auto">
                          {response.resultBase64.slice(0, 600)}
                          {response.resultBase64.length > 600 ? '...' : ''}
                        </pre>
                      </div>
                    ) : responseMode === 'json' ? (
                      <pre className="font-mono text-sm leading-6 whitespace-pre-wrap break-words text-slate-800 dark:text-slate-200">
                        {renderHighlightedJson(formattedJsonText)}
                      </pre>
                    ) : (
                      <pre className="font-mono text-sm leading-6 whitespace-pre-wrap break-words text-slate-800 dark:text-slate-200">
                        {rawResponseText}
                      </pre>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className={cn(CARD_CLS, 'p-14 text-center text-sm text-slate-500 dark:text-slate-400')}>
              Select a Polygon API method from the catalog.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
