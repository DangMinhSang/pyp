import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import {
  buildSetAccessParams, isAccessContextCurrent, isProtectedAccess, parseProblemAccesses, ProblemAccessError,
  type AccessContext, type MutableAccessType, type ProblemAccess,
} from '../lib/problemAccess';
import { Modal } from './Modal';

const INPUT = 'h-9 rounded-md border border-neutral-300 bg-white px-3 text-sm text-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100 disabled:opacity-50';
const BUTTON = 'inline-flex h-9 items-center justify-center gap-2 rounded-md border border-neutral-300 px-3 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 disabled:opacity-50';

interface PendingAccess {
  context: AccessContext;
  login: string;
  accessType: MutableAccessType;
}

export function ProblemAccessPanel() {
  const { activeProfile, activeProblemId, toast } = useApp();
  const { t } = useI18n();
  const contextRef = useRef<AccessContext>({ profile: activeProfile, problemId: activeProblemId });
  contextRef.current = { profile: activeProfile, problemId: activeProblemId };
  const mountedRef = useRef(false);
  const generationRef = useRef(0);
  const requestRef = useRef(0);
  const savingRef = useRef(false);
  const loadingRef = useRef(false);
  const [entries, setEntries] = useState<ProblemAccess[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [login, setLogin] = useState('');
  const [permission, setPermission] = useState<'READ' | 'WRITE'>('READ');
  const [pending, setPending] = useState<PendingAccess | null>(null);

  const refresh = useCallback(async (context: AccessContext, generation: number): Promise<boolean> => {
    if (!mountedRef.current || generationRef.current !== generation || !isAccessContextCurrent(context, contextRef.current)) return false;
    const request = ++requestRef.current;
    const current = () => mountedRef.current && generationRef.current === generation &&
      requestRef.current === request && isAccessContextCurrent(context, contextRef.current);
    loadingRef.current = true;
    setLoading(true);
    setError('');
    try {
      const result = await api.callPolygon<unknown>('problem.accesses', { problemId: context.problemId }, context.profile!);
      if (!current()) return false;
      setEntries(parseProblemAccesses(result));
      setLoaded(true);
      return true;
    } catch (err) {
      if (current()) {
        setLoaded(false);
        setError(err instanceof Error ? err.message : String(err));
      }
      return false;
    } finally {
      if (current()) {
        loadingRef.current = false;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const generation = ++generationRef.current;
    const context = { profile: activeProfile, problemId: activeProblemId };
    savingRef.current = false;
    loadingRef.current = false;
    setEntries([]);
    setLoaded(false);
    setLoading(false);
    setSaving(false);
    setPending(null);
    setLogin('');
    setPermission('READ');
    setError('');
    if (isAccessContextCurrent(context, context)) void refresh(context, generation);
    return () => { mountedRef.current = false; generationRef.current++; requestRef.current++; };
  }, [activeProfile, activeProblemId, refresh]);

  const errorMessage = (err: unknown) => err instanceof ProblemAccessError
    ? t.raw(`sharing.${err.reason}`)
    : err instanceof Error ? err.message : String(err);

  const apply = async (change: PendingAccess) => {
    if (savingRef.current || loadingRef.current || !loaded) return;
    const generation = generationRef.current;
    const current = () => mountedRef.current && generationRef.current === generation &&
      isAccessContextCurrent(change.context, contextRef.current);
    if (!current()) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      const params = buildSetAccessParams(change.context, change.login, change.accessType, entries);
      await api.callPolygon('problem.setAccess', params, change.context.profile!);
      if (!current()) return;
      setPending(null);
      setLogin((value) => value.trim().toLowerCase() === change.login.toLowerCase() ? '' : value);
      const refreshed = await refresh(change.context, generation);
      if (!current()) return;
      if (refreshed) {
        toast.success(t.raw('sharing.saved'));
      } else {
        toast.error(t.raw('sharing.appliedRefreshFailed'));
      }
    } catch (err) {
      if (current()) setError(errorMessage(err));
    } finally {
      if (current()) {
        savingRef.current = false;
        setSaving(false);
      }
    }
  };

  const requestChange = (targetLogin: string, accessType: MutableAccessType) => {
    if (!loaded || loadingRef.current || savingRef.current) return;
    const context = { ...contextRef.current };
    try {
      const params = buildSetAccessParams(context, targetLogin, accessType, entries);
      const change = { context, login: params.login, accessType };
      setError('');
      if (entries.some((entry) => entry.login.toLowerCase() === params.login.toLowerCase())) setPending(change);
      else void apply(change);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const disabled = !loaded || loading || saving || !activeProfile || !activeProblemId;
  const accessLabel = (value: ProblemAccess['accessType'] | 'NONE') => t.raw(`sharing.permission.${value}`);

  return (
    <section className="rounded-lg border border-neutral-200 bg-white text-neutral-900 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100" aria-label={t.raw('sharing.title')} aria-busy={loading || saving}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 px-5 py-4 dark:border-neutral-800">
        <h2 className="text-sm font-semibold">{t.raw('sharing.title')}</h2>
        <button type="button" className={BUTTON} disabled={loading || saving || !activeProfile || !activeProblemId}
          onClick={() => void refresh({ ...contextRef.current }, generationRef.current)}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
          {t.raw('sharing.refresh')}
        </button>
      </div>
      <div className="space-y-4 p-5">
        <p className="text-sm text-neutral-600 dark:text-neutral-400">{t.raw('sharing.immediateHint')}</p>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">{t.raw('sharing.directAccessHint')}</p>
        {error && <div role="alert" className="whitespace-pre-wrap break-words text-sm text-red-700 dark:text-red-400">{t.raw('sharing.error', { error })}</div>}
        {loading && <p role="status" className="text-sm text-neutral-500">{t.raw('sharing.loading')}</p>}
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); requestChange(login, permission); }}>
          <label className="min-w-0 flex-1 space-y-1 text-sm">
            <span className="block">{t.raw('sharing.username')}</span>
            <input className={`${INPUT} w-full`} value={login} onChange={(event) => setLogin(event.target.value)} disabled={disabled}
              autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={t.raw('sharing.usernamePlaceholder')} required />
          </label>
          <label className="space-y-1 text-sm">
            <span className="block">{t.raw('sharing.permission')}</span>
            <select className={`${INPUT} block`} value={permission} disabled={disabled} onChange={(event) => setPermission(event.target.value as 'READ' | 'WRITE')}>
              <option value="READ">{accessLabel('READ')}</option>
              <option value="WRITE">{accessLabel('WRITE')}</option>
            </select>
          </label>
          <button type="submit" disabled={disabled || !login.trim()} className={BUTTON}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{t.raw('sharing.grant')}
          </button>
        </form>
        {loaded && entries.length === 0 && <p className="text-sm text-neutral-500">{t.raw('sharing.empty')}</p>}
        {entries.length > 0 && <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {entries.map((entry) => <li key={entry.login} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="break-all font-mono text-sm">{entry.login}</p>
              {isProtectedAccess(entry) && <p className="text-xs text-neutral-500">{t.raw(entry.login.startsWith('@') ? 'sharing.groupReadOnly' : 'sharing.ownerReadOnly')}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isProtectedAccess(entry) ? <span className="text-sm">{accessLabel(entry.accessType)}</span> : <>
                <select className={INPUT} value={entry.accessType} disabled={disabled} aria-label={t.raw('sharing.permissionFor', { login: entry.login })}
                  onChange={(event) => requestChange(entry.login, event.target.value as 'READ' | 'WRITE')}>
                  <option value="READ">{accessLabel('READ')}</option>
                  <option value="WRITE">{accessLabel('WRITE')}</option>
                </select>
                <button type="button" className={BUTTON} disabled={disabled} onClick={() => requestChange(entry.login, 'NONE')}>{t.raw('sharing.revoke')}</button>
              </>}
            </div>
          </li>)}
        </ul>}
      </div>
      <Modal open={pending !== null} title={t.raw(pending?.accessType === 'NONE' ? 'sharing.confirmRevokeTitle' : 'sharing.confirmChangeTitle')}
        onClose={() => { if (!savingRef.current) setPending(null); }} footer={<>
          <button type="button" className={BUTTON} disabled={saving} onClick={() => setPending(null)}>{t.raw('common.cancel')}</button>
          <button type="button" className={BUTTON} disabled={disabled} onClick={() => { if (pending) void apply(pending); }}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{t.raw('common.confirm')}
          </button>
        </>}>
        <p className="break-words text-sm">{pending && t.raw(pending.accessType === 'NONE' ? 'sharing.confirmRevoke' : 'sharing.confirmChange', {
          login: pending.login, permission: accessLabel(pending.accessType),
        })}</p>
        {error && <p role="alert" className="mt-3 whitespace-pre-wrap break-words text-sm text-red-700 dark:text-red-400">{t.raw('sharing.error', { error })}</p>}
      </Modal>
    </section>
  );
}
