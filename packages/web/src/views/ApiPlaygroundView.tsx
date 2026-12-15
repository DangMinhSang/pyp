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
  const [copiedCurl, setCopiedCurl] = useState(false);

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
      // If user attached a file for a file/binary parameter, route via uploadPolygonFile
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
      } else {
        const res = await api.callPolygonRaw(
          methodName,
          typedParams,
          activeProfile ?? undefined
        );
        setDurationMs(Math.round(performance.now() - started));
        setResponse(res);
      }
    } catch (err) {
      setDurationMs(Math.round(performance.now() - started));
      setResponse({
        status: 'FAILED',
        comment: err instanceof Error ? err.message : String(err),
      });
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Terminal className="w-5 h-5 text-indigo-500" />
            {t('api.title')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            {t('api.subtitle')}
          </p>
        </div>
        <Badge tone="indigo">{t('api.methodsCount', { count: methods.length })}</Badge>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Method Catalog Explorer */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden flex flex-col max-h-[78vh]">
          <div className="p-3 border-b border-slate-200 dark:border-zinc-800 space-y-2 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('api.searchMethods')}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={cn(
                  'px-2 py-0.5 text-[10px] font-semibold uppercase rounded',
                  selectedCategory === 'ALL'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400'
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
                    'px-2 py-0.5 text-[10px] font-semibold uppercase rounded',
                    selectedCategory === cat
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400'
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-y-auto flex-1 divide-y divide-slate-200/70 dark:divide-zinc-800/70">
            {loadingMethods ? (
              <div className="p-8 text-center text-xs text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-indigo-500" />
                {t('common.loading')}
              </div>
            ) : groupedMethods.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">{t('common.empty')}</div>
            ) : (
              groupedMethods.map(([cat, list]) => (
                <div key={cat} className="py-1.5">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                    {cat} ({list.length})
                  </div>
                  {list.map((m) => {
                    const mName = getMethodName(m);
                    const active = mName === selectedMethodName;
                    return (
                      <button
                        key={mName}
                        type="button"
                        onClick={() => setSelectedMethodName(mName)}
                        className={cn(
                          'w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors',
                          active
                            ? 'bg-indigo-600/15 text-indigo-700 dark:text-indigo-300 font-semibold border-l-2 border-indigo-500'
                            : 'hover:bg-slate-50 dark:hover:bg-zinc-800/50 text-slate-700 dark:text-zinc-300'
                        )}
                      >
                        <span className="font-mono truncate">{mName}</span>
                        <span
                          className={cn(
                            'text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0',
                            m.accessLevel === 'WRITE' || m.accessLevel === 'OWNER'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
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

        {/* Right: Schema Form & Response Inspector */}
        <div className="lg:col-span-8 space-y-4">
          {selectedMethod ? (
            <>
              <form
                onSubmit={handleExecute}
                className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-4"
              >
                {/* Method Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-zinc-800">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-base font-bold font-mono text-indigo-600 dark:text-indigo-400">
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
                    <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1.5">
                      {selectedMethod.description}
                    </p>
                    {selectedMethod.returns && (
                      <p className="text-[11px] font-mono text-slate-400 mt-1">
                        Returns: {selectedMethod.returns}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyCurl()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                    >
                      {copiedCurl ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{t('api.copyCurl')}</span>
                    </button>
                    <button
                      type="submit"
                      disabled={executing}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
                    >
                      {executing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      <span>{executing ? t('api.executing') : t('api.execute')}</span>
                    </button>
                  </div>
                </div>

                {/* Typed Parameter Form */}
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {t('api.parameters')}
                  </h3>

                  {methodParams.length === 0 ? (
                    <div className="text-xs text-slate-500 italic">{t('api.noParameters')}</div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {methodParams.map((p) => {
                        const enumOpts = p.enumValues || p.enum || p.values;
                        const isWide =
                          p.multiline ||
                          p.type === 'text' ||
                          p.type === 'file' ||
                          p.type === 'json';
                        return (
                          <div key={p.name} className={isWide ? 'sm:col-span-2' : ''}>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <label className="text-xs font-mono font-semibold flex items-center gap-1">
                                <span>{p.name}</span>
                                {p.required && <span className="text-rose-500">*</span>}
                              </label>
                              <span className="text-[10px] font-mono text-slate-400">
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
                                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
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
                                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
                              >
                                <option value="">— select —</option>
                                {enumOpts.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : p.type === 'file' || p.acceptsBinary ? (
                              <div className="space-y-2">
                                <div className="flex items-center gap-2">
                                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer">
                                    <Upload className="w-3.5 h-3.5 text-indigo-500" />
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
                                      className="text-xs text-rose-500 hover:underline"
                                    >
                                      Clear
                                    </button>
                                  )}
                                </div>
                                {!fileParams[p.name] && (
                                  <textarea
                                    rows={3}
                                    value={paramValues[p.name] ?? ''}
                                    onChange={(e) =>
                                      setParamValues((prev) => ({
                                        ...prev,
                                        [p.name]: e.target.value,
                                      }))
                                    }
                                    placeholder="Or paste raw text content..."
                                    className="w-full p-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
                                  />
                                )}
                              </div>
                            ) : p.multiline || p.type === 'text' || p.type === 'json' ? (
                              <textarea
                                rows={3}
                                value={paramValues[p.name] ?? ''}
                                onChange={(e) =>
                                  setParamValues((prev) => ({
                                    ...prev,
                                    [p.name]: e.target.value,
                                  }))
                                }
                                className="w-full p-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950"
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
                                className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                              />
                            )}

                            {p.description && (
                              <p className="text-[11px] text-slate-400 mt-1">{p.description}</p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </form>

              {/* Response Panel */}
              {response && (
                <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-950/60 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold">{t('api.response')}</span>
                      <Badge tone={response.status === 'OK' ? 'emerald' : 'rose'}>
                        {response.status}
                      </Badge>
                      {durationMs !== null && (
                        <span className="text-[11px] font-mono text-slate-400">
                          {t('api.duration', { ms: durationMs })}
                        </span>
                      )}
                      {response.contentType && (
                        <Badge tone="neutral">{response.contentType}</Badge>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleDownloadResponse()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                    >
                      <Download className="w-3 h-3 text-emerald-500" />
                      <span>{t('api.downloadResult')}</span>
                    </button>
                  </div>

                  <div className="p-4 max-h-[420px] overflow-auto">
                    {response.resultBase64 ? (
                      <div className="space-y-2 text-xs">
                        <div className="text-slate-600 dark:text-zinc-300">
                          Binary payload received ({formatBytes(Math.floor((response.resultBase64.length * 3) / 4))})
                        </div>
                        <pre className="p-3 rounded-lg bg-slate-100 dark:bg-zinc-950 font-mono text-[11px] break-all max-h-40 overflow-y-auto">
                          {response.resultBase64.slice(0, 600)}
                          {response.resultBase64.length > 600 ? '...' : ''}
                        </pre>
                      </div>
                    ) : (
                      <pre className="font-mono text-xs leading-relaxed whitespace-pre-wrap break-words text-slate-800 dark:text-zinc-200">
                        {response.status === 'OK' && typeof response.result === 'string'
                          ? response.result
                          : JSON.stringify(response, null, 2)}
                      </pre>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-10 text-center text-xs text-slate-500">
              Select a Polygon API method from the catalog.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
