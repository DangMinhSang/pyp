import React, { useLayoutEffect, useRef, useState } from 'react';
import { Download, ExternalLink, Eye, EyeOff, FolderSearch, RefreshCw, Terminal, Trash2, Wifi } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../lib/i18n';
import { api } from '../lib/api';
import { cn, formatBytes } from '../lib/utils';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { DualRingSpinner } from '../components/Spinner';
import type { ProfileSummary } from '../types/polygon';

const DEFAULT_API_URL = 'https://polygon.codeforces.com/api';

export function AuthSettingsView() {
  const {
    isDesktop, appVersion, profiles, activeProfile, workspaceDir, setWorkspaceDir, refreshProfiles,
    updateState, setUpdateModalOpen, checkForUpdates, downloadUpdate, installUpdate, toast, setActiveTab,
  } = useApp();
  const { locale, setLocale, locales, t } = useI18n();
  const [editingName, setEditingName] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [apiUrl, setApiUrl] = useState(DEFAULT_API_URL);
  const [makeActive, setMakeActive] = useState(true);
  const [showSecret, setShowSecret] = useState(false);
  const [busyTarget, setBusyTarget] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [testingTarget, setTestingTarget] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ target: string; ok: boolean; message: string } | null>(null);
  const [dirInput, setDirInput] = useState(workspaceDir);
  const [savingConfig, setSavingConfig] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [refreshingProfiles, setRefreshingProfiles] = useState(false);
  const mountedRef = useRef(false);
  const scopeRef = useRef(0);
  const testRequestRef = useRef(0);
  const formRevisionRef = useRef(0);
  const dirRevisionRef = useRef(0);
  const mutationBusyRef = useRef(false);
  const configBusyRef = useRef(false);
  const browseBusyRef = useRef(false);
  const refreshBusyRef = useRef(false);
  const workspaceRef = useRef(workspaceDir);
  workspaceRef.current = workspaceDir;

  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      scopeRef.current += 1;
      testRequestRef.current += 1;
    };
  }, []);

  useLayoutEffect(() => {
    scopeRef.current += 1;
    testRequestRef.current += 1;
    setTestingTarget(null);
    setTestResult(null);
    setDeleteTarget(null);
  }, [activeProfile]);

  useLayoutEffect(() => {
    dirRevisionRef.current += 1;
    setDirInput(workspaceDir);
  }, [workspaceDir]);

  const invalidateTest = () => {
    testRequestRef.current += 1;
    setTestingTarget(null);
    setTestResult(null);
  };

  const changeForm = (change: () => void) => {
    formRevisionRef.current += 1;
    invalidateTest();
    change();
  };

  const resetForm = () => changeForm(() => {
    setEditingName(null);
    setName('');
    setApiKey('');
    setApiSecret('');
    setApiUrl(DEFAULT_API_URL);
    setMakeActive(true);
    setShowSecret(false);
  });

  const editProfile = (profile: ProfileSummary) => changeForm(() => {
    setEditingName(profile.name);
    setName(profile.name);
    setApiKey(profile.apiKey);
    setApiSecret('');
    setApiUrl(profile.apiUrl || DEFAULT_API_URL);
    setMakeActive(profile.name === activeProfile);
    setShowSecret(false);
  });

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mutationBusyRef.current) return;
    if (!name.trim() || !apiKey.trim() || (!editingName && !apiSecret.trim())) {
      toast.warning(`${t('auth.profileName')}, ${t('auth.apiKey')}, ${t('auth.apiSecret')}: ${t('common.required')}`);
      return;
    }
    const snapshot = { name: name.trim(), apiKey: apiKey.trim(), apiSecret: apiSecret.trim() || undefined,
      apiUrl: apiUrl.trim() || DEFAULT_API_URL, setActive: makeActive };
    const revision = formRevisionRef.current;
    mutationBusyRef.current = true;
    setBusyTarget('__form__');
    invalidateTest();
    try {
      await api.saveProfile(snapshot);
      await refreshProfiles();
      if (!mountedRef.current) return;
      toast.success(t('auth.profileSaved', { name: snapshot.name }));
      if (formRevisionRef.current === revision) resetForm();
    } catch (error) {
      if (mountedRef.current) toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      mutationBusyRef.current = false;
      if (mountedRef.current) setBusyTarget(null);
    }
  };

  const handleDeleteProfile = async () => {
    if (!deleteTarget || mutationBusyRef.current) return;
    const target = deleteTarget;
    const revision = formRevisionRef.current;
    mutationBusyRef.current = true;
    setBusyTarget(target);
    invalidateTest();
    try {
      await api.deleteProfile(target);
      await refreshProfiles();
      if (!mountedRef.current) return;
      toast.success(t('auth.profileDeleted', { name: target }));
      setDeleteTarget(null);
      if (editingName === target && revision === formRevisionRef.current) resetForm();
    } catch (error) {
      if (mountedRef.current) toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      mutationBusyRef.current = false;
      if (mountedRef.current) setBusyTarget(null);
    }
  };

  const handleActivateProfile = async (profileName: string) => {
    if (mutationBusyRef.current) return;
    mutationBusyRef.current = true;
    setBusyTarget(profileName);
    invalidateTest();
    try {
      await api.activateProfile(profileName);
      await refreshProfiles();
      if (mountedRef.current) toast.success(t('auth.profileActivated', { name: profileName }));
    } catch (error) {
      if (mountedRef.current) toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      mutationBusyRef.current = false;
      if (mountedRef.current) setBusyTarget(null);
    }
  };

  const handleRefreshProfiles = async () => {
    if (refreshBusyRef.current || mutationBusyRef.current) return;
    refreshBusyRef.current = true;
    setRefreshingProfiles(true);
    try {
      await refreshProfiles();
    } finally {
      refreshBusyRef.current = false;
      if (mountedRef.current) setRefreshingProfiles(false);
    }
  };

  const testCredentials = async (target: string, credentials: Parameters<typeof api.testProfile>[0]) => {
    const requestId = ++testRequestRef.current;
    const scope = scopeRef.current;
    const isCurrent = () => mountedRef.current && scopeRef.current === scope && testRequestRef.current === requestId;
    setTestingTarget(target);
    setTestResult(null);
    try {
      const result = await api.testProfile(credentials);
      if (!isCurrent()) return;
      const message = result.ok ? t('auth.connectionOk', { count: result.problemCount ?? 0 })
        : t('auth.connectionFailed', { error: result.error || t('common.error') });
      setTestResult({ target, ok: result.ok, message });
      if (result.ok) toast.success(message); else toast.error(message);
    } catch (error) {
      if (!isCurrent()) return;
      const message = t('auth.connectionFailed', { error: error instanceof Error ? error.message : String(error) });
      setTestResult({ target, ok: false, message });
      toast.error(message);
    } finally {
      if (isCurrent()) setTestingTarget(null);
    }
  };

  const handleTestForm = () => {
    if (!apiKey.trim() || (!editingName && !apiSecret.trim())) {
      toast.warning(`${t('auth.apiKey')} & ${t('auth.apiSecret')}: ${t('common.required')}`);
      return;
    }
    void testCredentials('__form__', { name: editingName || undefined, apiKey: apiKey.trim(),
      apiSecret: apiSecret.trim() || undefined, apiUrl: apiUrl.trim() || DEFAULT_API_URL });
  };

  const handleBrowseFolder = async () => {
    if (browseBusyRef.current || configBusyRef.current) return;
    const revision = dirRevisionRef.current;
    browseBusyRef.current = true;
    setBrowsing(true);
    try {
      const picked = await api.pickFolder(dirInput || undefined);
      if (picked && mountedRef.current && revision === dirRevisionRef.current) {
        dirRevisionRef.current += 1;
        setDirInput(picked);
      }
    } catch (error) {
      if (mountedRef.current && revision === dirRevisionRef.current) toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      browseBusyRef.current = false;
      if (mountedRef.current) setBrowsing(false);
    }
  };

  const handleSaveConfig = async (event: React.FormEvent) => {
    event.preventDefault();
    if (configBusyRef.current || browseBusyRef.current) return;
    const initialWorkspace = workspaceRef.current;
    configBusyRef.current = true;
    setSavingConfig(true);
    try {
      const result = await api.updateConfig({ workspaceDir: dirInput.trim() || undefined });
      if (!mountedRef.current || workspaceRef.current !== initialWorkspace) return;
      setWorkspaceDir(result.workspaceDir);
      toast.success(t('common.saved'));
    } catch (error) {
      if (mountedRef.current) toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      configBusyRef.current = false;
      if (mountedRef.current) setSavingConfig(false);
    }
  };

  const resultNotice = (target: string) => testResult?.target === target && <p role="status"
    className={cn('mt-3 text-sm', testResult.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400')}>{testResult.message}</p>;
  const updateBusy = ['checking', 'downloading', 'installing'].includes(updateState.status);
  const downloadPercent = Math.max(0, Math.min(100, Math.round(updateState.progress?.percent ?? 0)));

  return (
    <div className="page-shell">
      <div className="page-header">
        <div><h1 className="page-title">{t('nav.settings')}</h1><p className="page-subtitle">{t('auth.title')}</p></div>
        <button type="button" onClick={() => void api.openExternal('https://polygon.codeforces.com/settings')} className="btn">
          <ExternalLink className="h-4 w-4" />{t('auth.apiKey')}
        </button>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
        <div className="space-y-5">
          <section className="panel overflow-hidden">
            <div className="panel-header"><h2 className="panel-title">{t('auth.profiles')} <span className="text-muted ml-2 font-mono text-xs">{profiles.length}</span></h2>
              <button type="button" disabled={busyTarget !== null || refreshingProfiles} onClick={() => void handleRefreshProfiles()} className="btn btn-ghost btn-icon btn-sm"
                aria-label={t('common.refresh')} title={t('common.refresh')}><RefreshCw className={cn('h-4 w-4', refreshingProfiles && 'animate-spin')} /></button></div>
            {profiles.length === 0 ? <div className="p-6"><p className="font-medium">{t('auth.noProfile')}</p><p className="text-muted mt-1">{t('auth.addFirstProfile')}</p></div>
              : profiles.map((profile) => <div key={profile.name} className="border-b border-[var(--border)] px-4 py-3 last:border-b-0">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><span className="truncate font-medium">{profile.name}</span>
                      {profile.name === activeProfile && <Badge tone="sky">{t('auth.activeProfile')}</Badge>}</div>
                    <p className="text-muted mt-1 truncate font-mono text-xs" title={profile.apiUrl}>{profile.apiUrl || DEFAULT_API_URL}</p>
                  </div>
                  <div className="toolbar gap-1">
                    {busyTarget === profile.name && <DualRingSpinner size="sm" />}
                    {profile.name !== activeProfile && <button type="button" disabled={busyTarget !== null} onClick={() => void handleActivateProfile(profile.name)} className="btn btn-sm">{t('auth.setActive')}</button>}
                    <button type="button" disabled={busyTarget !== null || testingTarget === profile.name} onClick={() => void testCredentials(profile.name, { name: profile.name })}
                      className="btn btn-ghost btn-icon btn-sm" title={t('auth.testConnection')} aria-label={`${t('auth.testConnection')}: ${profile.name}`}>
                      {testingTarget === profile.name ? <DualRingSpinner size="sm" /> : <Wifi className="h-4 w-4" />}</button>
                    <button type="button" disabled={busyTarget !== null} onClick={() => editProfile(profile)} className="btn btn-ghost btn-sm">{t('common.edit')}</button>
                    <button type="button" disabled={busyTarget !== null} onClick={() => setDeleteTarget(profile.name)} className="btn btn-ghost btn-icon btn-sm"
                      title={t('auth.deleteProfile')} aria-label={`${t('auth.deleteProfile')}: ${profile.name}`}><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
                {resultNotice(profile.name)}
              </div>)}
          </section>

          <section className="panel">
            <div className="panel-header"><h2 className="panel-title">{t('nav.workspace')}</h2></div>
            <form onSubmit={handleSaveConfig} className="panel-body space-y-4">
              <div><label htmlFor="settings-directory" className="field-label">{t('workspace.directory')}</label>
                <div className="flex items-center gap-2">
                  <input id="settings-directory" value={dirInput} disabled={savingConfig} onChange={(event) => { dirRevisionRef.current += 1; setDirInput(event.target.value); }}
                    placeholder={t('workspace.directoryPlaceholder')} className="input font-mono" />
                  {isDesktop && <button type="button" disabled={browsing || savingConfig} onClick={() => void handleBrowseFolder()} className="btn btn-icon"
                    title={t('desktop.browseFolder')} aria-label={t('desktop.browseFolder')}>{browsing ? <DualRingSpinner size="sm" /> : <FolderSearch className="h-4 w-4" />}</button>}
                  {isDesktop && dirInput && <button type="button" onClick={() => void api.openPath(dirInput)} className="btn btn-icon"
                    title={t('desktop.openInExplorer')} aria-label={t('desktop.openInExplorer')}><ExternalLink className="h-4 w-4" /></button>}
                </div>
              </div>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-[180px]"><label htmlFor="settings-language" className="field-label">{t('app.language')}</label>
                  <select id="settings-language" value={locale} onChange={(event) => setLocale(event.target.value as typeof locale)} className="select">
                    {locales.map((item) => <option key={item.code} value={item.code}>{item.nativeName}</option>)}
                  </select></div>
                <button type="submit" disabled={savingConfig || browsing} className="btn btn-primary">
                  {savingConfig && <DualRingSpinner size="sm" />}{savingConfig ? t('common.saving') : t('common.save')}</button>
              </div>
            </form>
          </section>

          <section className="panel">
            <div className="panel-header"><h2 className="panel-title">{t('updater.title')}</h2><span className="text-muted font-mono text-xs">v{updateState.currentVersion || appVersion}</span></div>
            <div className="panel-body space-y-3">
              {updateState.isPortable !== undefined && <p className="text-muted text-xs">{updateState.isPortable ? t('updater.portableMode') : t('updater.installerMode')}</p>}
              <div className="toolbar">
                <button type="button" disabled={updateBusy} onClick={() => void checkForUpdates()} className="btn">
                  <RefreshCw className={cn('h-4 w-4', updateState.status === 'checking' && 'animate-spin')} />{t('updater.checkForUpdates')}</button>
                <button type="button" onClick={() => setUpdateModalOpen(true)} className="btn btn-ghost">{t('common.view')}</button>
                {updateState.status === 'available' && <button type="button" onClick={() => void downloadUpdate()} className="btn btn-primary"><Download className="h-4 w-4" />{t('updater.downloadNow')}</button>}
                {updateState.status === 'downloaded' && <button type="button" onClick={() => void installUpdate()} className="btn btn-primary">{t('updater.installAndRestart')}</button>}
              </div>
              {updateState.status === 'checking' && <p className="text-muted text-sm" role="status">{t('updater.checking')}</p>}
              {updateState.status === 'up-to-date' && <p className="text-muted text-sm" role="status">{t('updater.upToDate', { version: updateState.currentVersion || appVersion })}</p>}
              {updateState.status === 'available' && <p className="text-accent text-sm">{t('updater.available', { version: updateState.latestVersion || '' })}</p>}
              {updateState.status === 'downloading' && <div className="space-y-2" role="status">
                <div className="text-muted flex flex-wrap items-center justify-between gap-2 text-xs"><span className="inline-flex items-center gap-2"><DualRingSpinner size="sm" />{t('updater.downloading', { percent: downloadPercent })}</span>
                  {updateState.progress && <span className="font-mono tabular-nums">{formatBytes(updateState.progress.transferred)} / {formatBytes(updateState.progress.total)}
                    {updateState.progress.bytesPerSecond ? ` · ${formatBytes(updateState.progress.bytesPerSecond)}/s` : ''}</span>}</div>
                <div role="progressbar" aria-label={t('updater.downloadNow')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={downloadPercent} className="progress-track">
                  <div className="progress-fill" style={{ width: `${downloadPercent}%` }} /></div>
              </div>}
              {updateState.status === 'downloaded' && <p className="text-muted text-sm">{t('updater.downloaded', { version: updateState.latestVersion || '' })}</p>}
              {updateState.status === 'installing' && <p role="status" className="text-muted text-sm">{t('updater.installing')}</p>}
              {updateState.status === 'error' && updateState.error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{t('updater.checkFailed', { error: updateState.error })}</p>}
            </div>
          </section>
          <section className="panel" aria-labelledby="settings-advanced-title">
            <div className="panel-header"><h2 id="settings-advanced-title" className="panel-title">{t('settings.advanced')}</h2></div>
            <div className="panel-body space-y-2">
              <button type="button" onClick={() => setActiveTab('playground')} className="btn">
                <Terminal className="h-4 w-4" />{t('nav.apiPlayground')}
              </button>
              <p className="text-muted text-sm">{t('api.subtitle')}</p>
            </div>
          </section>
        </div>

        <form onSubmit={handleSaveProfile} className="panel xl:sticky xl:top-0">
          <div className="panel-header"><h2 className="panel-title">{editingName ? t('auth.editProfile') : t('auth.addProfile')}</h2>
            {editingName && <button type="button" disabled={busyTarget !== null} onClick={resetForm} className="btn btn-ghost btn-sm">{t('common.cancel')}</button>}</div>
          <fieldset disabled={busyTarget !== null} className="panel-body min-w-0 space-y-4">
            <p className="text-muted text-sm">{t('auth.howToGetKeys')}</p>
            <div><label htmlFor="profile-name" className="field-label">{t('auth.profileName')}</label>
              <input id="profile-name" required value={name} disabled={Boolean(editingName)} onChange={(event) => changeForm(() => setName(event.target.value))}
                placeholder={t('auth.profileNamePlaceholder')} className="input" autoComplete="off" /></div>
            <div><label htmlFor="profile-key" className="field-label">{t('auth.apiKey')}</label>
              <input id="profile-key" required value={apiKey} onChange={(event) => changeForm(() => setApiKey(event.target.value))}
                placeholder={t('auth.apiKeyPlaceholder')} className="input font-mono" autoComplete="off" spellCheck={false} /></div>
            <div><label htmlFor="profile-secret" className="field-label">{t('auth.apiSecret')}{editingName && <span className="text-muted ml-2 text-xs font-normal">{t('common.optional')}</span>}</label>
              <div className="relative"><input id="profile-secret" type={showSecret ? 'text' : 'password'} required={!editingName} value={apiSecret}
                onChange={(event) => changeForm(() => setApiSecret(event.target.value))} placeholder={editingName ? t('common.optional') : t('auth.apiSecretPlaceholder')}
                className="input pr-9 font-mono" autoComplete="new-password" spellCheck={false} />
                <button type="button" onClick={() => setShowSecret((previous) => !previous)} aria-label={t('auth.apiSecret')} aria-pressed={showSecret}
                  className="btn btn-ghost btn-icon absolute right-0 top-0">{showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div>
            </div>
            <div><label htmlFor="profile-url" className="field-label">{t('auth.apiUrl')}</label>
              <input id="profile-url" type="url" value={apiUrl} onChange={(event) => changeForm(() => setApiUrl(event.target.value))}
                placeholder={t('auth.apiUrlPlaceholder')} className="input font-mono" spellCheck={false} /></div>
            <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={makeActive}
              onChange={(event) => setMakeActive(event.target.checked)} className="h-3.5 w-3.5" />{t('auth.setActive')}</label>
            <p className="text-muted text-xs leading-5">{t('auth.secretHint')}</p>
            {resultNotice('__form__')}
          </fieldset>
          <div className="panel-footer justify-end">
            <button type="button" disabled={busyTarget !== null || testingTarget === '__form__'} onClick={handleTestForm} className="btn">
              {testingTarget === '__form__' ? <DualRingSpinner size="sm" /> : <Wifi className="h-4 w-4" />}{t('auth.testConnection')}</button>
            <button type="submit" disabled={busyTarget !== null} className="btn btn-primary">
              {busyTarget === '__form__' && <DualRingSpinner size="sm" />}{busyTarget === '__form__' ? t('common.saving') : t('common.save')}</button>
          </div>
        </form>
      </div>

      <Modal open={deleteTarget !== null} onClose={() => { if (!busyTarget) setDeleteTarget(null); }} title={t('auth.deleteProfile')} size="sm"
        footer={<><button type="button" disabled={busyTarget !== null} onClick={() => setDeleteTarget(null)} className="btn" data-autofocus>{t('common.cancel')}</button>
          <button type="button" disabled={busyTarget !== null} onClick={() => void handleDeleteProfile()} className="btn btn-danger">
            {busyTarget !== null && <DualRingSpinner size="sm" />}{t('common.delete')}</button></>}>
        <p>{t('auth.deleteProfileConfirm', { name: deleteTarget || '' })}</p>
      </Modal>
    </div>
  );
}
