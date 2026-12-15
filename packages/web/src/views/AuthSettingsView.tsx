import React, { useEffect, useState } from 'react';
import {
  ArrowUpCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  FolderSearch,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wifi,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n, type UiLocale } from '../lib/i18n';
import { api } from '../lib/api';
import { cn, formatBytes } from '../lib/utils';
import { Badge } from '../components/Badge';
import { DualRingSpinner } from '../components/Spinner';
import type { ProfileSummary } from '../types/polygon';

const DEFAULT_API_URL = 'https://polygon.codeforces.com/api';

export function AuthSettingsView() {
  const {
    isDesktop,
    appVersion,
    profiles,
    activeProfile,
    workspaceDir,
    setWorkspaceDir,
    refreshProfiles,
    updateState,
    setUpdateModalOpen,
    checkForUpdates,
    downloadUpdate,
    installUpdate,
    toast,
  } = useApp();
  const { locale, setLocale, locales, t } = useI18n();

  const [editingName, setEditingName] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [apiUrl, setApiUrl] = useState(DEFAULT_API_URL);
  const [setActive, setSetActive] = useState(true);
  const [showSecret, setShowSecret] = useState(false);

  const [saving, setSaving] = useState(false);
  const [testingTarget, setTestingTarget] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    target: string;
    ok: boolean;
    message: string;
  } | null>(null);

  const [dirInput, setDirInput] = useState(workspaceDir);
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    setDirInput(workspaceDir);
  }, [workspaceDir]);

  const resetForm = () => {
    setEditingName(null);
    setName('');
    setApiKey('');
    setApiSecret('');
    setApiUrl(DEFAULT_API_URL);
    setSetActive(true);
    setShowSecret(false);
  };

  const handleEditProfile = (profile: ProfileSummary) => {
    setEditingName(profile.name);
    setName(profile.name);
    setApiKey(profile.apiKey);
    setApiSecret('');
    setApiUrl(profile.apiUrl || DEFAULT_API_URL);
    setSetActive(profile.name === activeProfile);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !apiKey.trim()) {
      toast.error(`${t('auth.profileName')} & ${t('auth.apiKey')} ${t('common.required')}`);
      return;
    }
    if (!editingName && !apiSecret.trim()) {
      toast.error(`${t('auth.apiSecret')} ${t('common.required')}`);
      return;
    }
    setSaving(true);
    try {
      await api.saveProfile({
        name: name.trim(),
        apiKey: apiKey.trim(),
        apiSecret: apiSecret.trim() || undefined,
        apiUrl: apiUrl.trim() || DEFAULT_API_URL,
        setActive,
      });
      await refreshProfiles();
      toast.success(t('auth.profileSaved', { name: name.trim() }));
      resetForm();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProfile = async (profileName: string) => {
    if (!window.confirm(t('auth.deleteProfileConfirm', { name: profileName }))) return;
    try {
      await api.deleteProfile(profileName);
      await refreshProfiles();
      toast.success(t('auth.profileDeleted', { name: profileName }));
      if (editingName === profileName) resetForm();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleActivateProfile = async (profileName: string) => {
    try {
      await api.activateProfile(profileName);
      await refreshProfiles();
      toast.success(t('auth.profileActivated', { name: profileName }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleTestSavedProfile = async (profileName: string) => {
    setTestingTarget(profileName);
    setTestResult(null);
    try {
      const res = await api.testProfile({ name: profileName });
      if (res.ok) {
        const msg = t('auth.connectionOk', { count: res.problemCount ?? 0 });
        setTestResult({ target: profileName, ok: true, message: msg });
        toast.success(msg);
      } else {
        const msg = t('auth.connectionFailed', { error: res.error || 'Unknown error' });
        setTestResult({ target: profileName, ok: false, message: msg });
        toast.error(msg);
      }
    } catch (err) {
      const msg = t('auth.connectionFailed', {
        error: err instanceof Error ? err.message : String(err),
      });
      setTestResult({ target: profileName, ok: false, message: msg });
      toast.error(msg);
    } finally {
      setTestingTarget(null);
    }
  };

  const handleTestFormCredentials = async () => {
    if (!apiKey.trim() || !apiSecret.trim()) {
      if (editingName) {
        await handleTestSavedProfile(editingName);
        return;
      }
      toast.warning(`${t('auth.apiKey')} & ${t('auth.apiSecret')} ${t('common.required')}`);
      return;
    }
    setTestingTarget('__form__');
    setTestResult(null);
    try {
      const res = await api.testProfile({
        apiKey: apiKey.trim(),
        apiSecret: apiSecret.trim(),
        apiUrl: apiUrl.trim() || DEFAULT_API_URL,
      });
      if (res.ok) {
        const msg = t('auth.connectionOk', { count: res.problemCount ?? 0 });
        setTestResult({ target: '__form__', ok: true, message: msg });
        toast.success(msg);
      } else {
        const msg = t('auth.connectionFailed', { error: res.error || 'Unknown error' });
        setTestResult({ target: '__form__', ok: false, message: msg });
        toast.error(msg);
      }
    } catch (err) {
      const msg = t('auth.connectionFailed', {
        error: err instanceof Error ? err.message : String(err),
      });
      setTestResult({ target: '__form__', ok: false, message: msg });
      toast.error(msg);
    } finally {
      setTestingTarget(null);
    }
  };

  const handleBrowseFolder = async () => {
    const picked = await api.pickFolder(dirInput || undefined);
    if (picked) {
      setDirInput(picked);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const res = await api.updateConfig({
        workspaceDir: dirInput.trim() || undefined,
        defaultLang: locale,
      });
      setWorkspaceDir(res.workspaceDir);
      toast.success(t('common.saved'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5 text-slate-900 dark:text-white">
            <KeyRound className="w-6 h-6 text-indigo-500" />
            {t('auth.title')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            {t('auth.howToGetKeys')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void api.openExternal('https://polygon.codeforces.com/settings')}
          className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 shadow-sm dark:shadow-none transition-colors"
        >
          <ExternalLink className="w-4 h-4 text-indigo-500" />
          <span>Polygon API Keys</span>
        </button>
      </div>

      {/* Security Info Pill Banner */}
      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 px-5 py-3.5 flex items-center gap-3 text-sm text-emerald-900 dark:text-emerald-200">
        <Lock className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span className="leading-relaxed">{t('auth.secretHint')}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Saved Profiles + App Preferences */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-sm dark:shadow-none overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-500" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  {t('auth.profiles')}
                </h2>
                <Badge tone="neutral">{profiles.length}</Badge>
              </div>
              <button
                type="button"
                onClick={() => void refreshProfiles()}
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                title={t('common.refresh')}
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            {profiles.length === 0 ? (
              <div className="p-10 text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto mb-3">
                  <KeyRound className="w-6 h-6 text-slate-400" />
                </div>
                <div className="text-base font-semibold text-slate-800 dark:text-slate-200">
                  {t('auth.noProfile')}
                </div>
                <div className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  {t('auth.addFirstProfile')}
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {profiles.map((p) => {
                  const isActive = p.name === activeProfile;
                  const isTesting = testingTarget === p.name;
                  return (
                    <div
                      key={p.name}
                      className={cn(
                        'p-5 space-y-3 transition-colors',
                        isActive && 'bg-indigo-50/50 dark:bg-indigo-500/10'
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="font-bold text-base text-slate-900 dark:text-white">
                              {p.name}
                            </span>
                            {isActive && <Badge tone="emerald">{t('auth.activeProfile')}</Badge>}
                          </div>
                          <div className="text-sm font-mono text-slate-600 dark:text-slate-300 break-all">
                            Key: {p.apiKey} &middot; Secret: {p.secretMasked}
                          </div>
                          <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                            {p.apiUrl}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => void handleActivateProfile(p.name)}
                              className="px-3.5 py-2 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white"
                            >
                              {t('auth.setActive')}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isTesting}
                            onClick={() => void handleTestSavedProfile(p.name)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            <Wifi className="w-4 h-4 text-emerald-500" />
                            <span>
                              {isTesting ? t('auth.testingConnection') : t('auth.testConnection')}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditProfile(p)}
                            className="px-3.5 py-2 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            {t('common.edit')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteProfile(p.name)}
                            className="p-2 rounded-xl text-rose-500 hover:bg-rose-500/10"
                            title={t('auth.deleteProfile')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {testResult && testResult.target === p.name && (
                        <div
                          className={cn(
                            'p-3 rounded-xl border text-sm flex items-center gap-2',
                            testResult.ok
                              ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                              : 'border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200'
                          )}
                        >
                          {testResult.ok ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                          ) : (
                            <XCircle className="w-4 h-4 shrink-0" />
                          )}
                          <span>{testResult.message}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Workspace Directory & UI Language Card */}
          <form
            onSubmit={handleSaveConfig}
            className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-6 shadow-sm dark:shadow-none space-y-5"
          >
            <h2 className="text-base font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
              <FolderOpen className="w-5 h-5 text-indigo-500" />
              {t('workspace.directory')} &amp; {t('app.language')}
            </h2>

            <div>
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                {t('workspace.directory')}
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={dirInput}
                  onChange={(e) => setDirInput(e.target.value)}
                  placeholder={t('workspace.directoryPlaceholder')}
                  className="flex-1 min-w-[220px] h-10 px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                {isDesktop && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleBrowseFolder()}
                      className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <FolderSearch className="w-4 h-4 text-indigo-500" />
                      <span>{t('desktop.browseFolder')}</span>
                    </button>
                    {dirInput && (
                      <button
                        type="button"
                        onClick={() => void api.openPath(dirInput)}
                        className="inline-flex items-center justify-center h-10 w-10 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={t('desktop.openInExplorer')}
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-2">
                {t('app.languageSwitcher')}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {locales.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setLocale(item.code as UiLocale, true)}
                    className={cn(
                      'px-3.5 py-2.5 text-sm font-medium rounded-xl border text-left transition-colors flex items-center gap-2',
                      locale === item.code
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 font-semibold'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                    )}
                  >
                    <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                      {item.shortLabel}
                    </span>
                    <span className="truncate">{item.nativeName}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingConfig}
                className="px-5 py-2.5 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 transition-colors"
              >
                {savingConfig ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </form>

          {/* Software Update Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-6 shadow-sm dark:shadow-none space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ArrowUpCircle className="w-5 h-5 text-indigo-500" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {t.raw('updater.title')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.raw('updater.currentVersion')}:{' '}
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      v{updateState.currentVersion || appVersion}
                    </span>
                    {updateState.isPortable !== undefined && (
                      <span className="ml-2">
                        &middot;{' '}
                        {updateState.isPortable
                          ? t.raw('updater.portableMode')
                          : t.raw('updater.installerMode')}
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    updateState.status === 'checking' ||
                    updateState.status === 'downloading' ||
                    updateState.status === 'installing'
                  }
                  onClick={() => void checkForUpdates()}
                  className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <RefreshCw
                    className={cn(
                      'w-4 h-4 text-indigo-500',
                      updateState.status === 'checking' && 'animate-spin'
                    )}
                  />
                  <span>
                    {updateState.status === 'checking'
                      ? t.raw('updater.checking')
                      : t.raw('updater.checkForUpdates')}
                  </span>
                </button>

                {updateState.status === 'available' && (
                  <button
                    type="button"
                    onClick={() => void downloadUpdate()}
                    className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm"
                  >
                    <Download className="w-4 h-4" />
                    <span>{t.raw('updater.downloadNow')}</span>
                  </button>
                )}

                {updateState.status === 'downloaded' && (
                  <button
                    type="button"
                    onClick={() => void installUpdate()}
                    className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm"
                  >
                    <ArrowUpCircle className="w-4 h-4" />
                    <span>{t.raw('updater.installAndRestart')}</span>
                  </button>
                )}
              </div>
            </div>

            {updateState.status === 'up-to-date' && (
              <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/10 flex items-center gap-2.5 text-sm text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>
                  {t.raw('updater.upToDate', {
                    version: updateState.currentVersion || appVersion,
                  })}
                </span>
              </div>
            )}

            {updateState.status === 'available' && (
              <div className="p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50 dark:bg-indigo-500/10 flex flex-wrap items-center justify-between gap-2 text-sm text-indigo-800 dark:text-indigo-200">
                <span className="font-semibold">
                  {t.raw('updater.available', { version: updateState.latestVersion || '' })}
                </span>
                <button
                  type="button"
                  onClick={() => setUpdateModalOpen(true)}
                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-300 hover:underline"
                >
                  {t.raw('updater.releaseNotes')}
                </button>
              </div>
            )}

            {updateState.status === 'downloading' && (
              <div className="p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50 dark:bg-indigo-500/10 space-y-2">
                <div className="flex items-center justify-between text-sm font-semibold text-indigo-800 dark:text-indigo-200">
                  <span className="inline-flex items-center gap-2">
                    <DualRingSpinner size="sm" />
                    <span>
                      {t.raw('updater.downloading', {
                        percent: Math.round(updateState.progress?.percent ?? 0),
                      })}
                    </span>
                  </span>
                  {updateState.progress && (
                    <span className="font-mono text-xs">
                      {formatBytes(updateState.progress.transferred)} /{' '}
                      {formatBytes(updateState.progress.total)}
                    </span>
                  )}
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-200"
                    style={{
                      width: `${Math.min(100, Math.round(updateState.progress?.percent ?? 0))}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {updateState.status === 'downloaded' && (
              <div className="p-3.5 rounded-xl border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 flex items-center gap-2.5 text-sm text-emerald-800 dark:text-emerald-200 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>
                  {t.raw('updater.downloaded', { version: updateState.latestVersion || '' })}
                </span>
              </div>
            )}

            {updateState.status === 'error' && updateState.error && (
              <div className="p-3.5 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/15 flex items-center gap-2.5 text-sm text-rose-800 dark:text-rose-200">
                <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                <span className="break-words">
                  {t.raw('updater.checkFailed', { error: updateState.error })}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Sticky Add / Edit Profile Form */}
        <div className="lg:col-span-5">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-6 shadow-sm dark:shadow-none space-y-4 sticky top-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold flex items-center gap-2 text-slate-900 dark:text-white">
                <Plus className="w-5 h-5 text-indigo-500" />
                {editingName ? `${t('auth.editProfile')}: ${editingName}` : t('auth.addProfile')}
              </h2>
              {editingName && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                >
                  {t('common.cancel')}
                </button>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                {t('auth.profileName')}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={Boolean(editingName)}
                placeholder={t('auth.profileNamePlaceholder')}
                className="w-full h-10 px-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                {t('auth.apiKey')}
              </label>
              <input
                type="text"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={t('auth.apiKeyPlaceholder')}
                className="w-full h-10 px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                {t('auth.apiSecret')}
                {editingName && (
                  <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                    ({t('common.optional')})
                  </span>
                )}
              </label>
              <div className="relative">
                <input
                  type={showSecret ? 'text' : 'password'}
                  value={apiSecret}
                  onChange={(e) => setApiSecret(e.target.value)}
                  placeholder={
                    editingName
                      ? 'Leave blank to keep existing secret'
                      : t('auth.apiSecretPlaceholder')
                  }
                  className="w-full h-10 pl-3.5 pr-11 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                {t('auth.apiUrl')}
              </label>
              <input
                type="url"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder={t('auth.apiUrlPlaceholder')}
                className="w-full h-10 px-3.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-200 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={setActive}
                onChange={(e) => setSetActive(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
              />
              <span>{t('auth.setActive')}</span>
            </label>

            {testResult && testResult.target === '__form__' && (
              <div
                className={cn(
                  'p-3.5 rounded-xl border text-sm flex items-center gap-2.5',
                  testResult.ok
                    ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                    : 'border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-200'
                )}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                ) : (
                  <XCircle className="w-5 h-5 shrink-0" />
                )}
                <span>{testResult.message}</span>
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                disabled={testingTarget === '__form__'}
                onClick={() => void handleTestFormCredentials()}
                className="inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <Wifi className="w-4 h-4 text-emerald-500" />
                <span>
                  {testingTarget === '__form__'
                    ? t('auth.testingConnection')
                    : t('auth.testConnection')}
                </span>
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 h-10 px-4 text-sm font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50 shadow-sm"
              >
                {saving ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
