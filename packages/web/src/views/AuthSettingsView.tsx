import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  FolderSearch,
  KeyRound,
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
import { cn } from '../lib/utils';
import { Badge } from '../components/Badge';
import type { ProfileSummary } from '../types/polygon';

const DEFAULT_API_URL = 'https://polygon.codeforces.com/api';

export function AuthSettingsView() {
  const {
    isDesktop,
    profiles,
    activeProfile,
    workspaceDir,
    setWorkspaceDir,
    refreshProfiles,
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-indigo-500" />
            {t('auth.title')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">{t('auth.secretHint')}</p>
        </div>

        <button
          type="button"
          onClick={() => void api.openExternal('https://polygon.codeforces.com/settings')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-800"
        >
          <ExternalLink className="w-3.5 h-3.5 text-indigo-500" />
          <span>{t('auth.howToGetKeys')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Saved Profiles List */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <h2 className="text-sm font-semibold">{t('auth.profiles')}</h2>
                <Badge tone="neutral">{profiles.length}</Badge>
              </div>
              <button
                type="button"
                onClick={() => void refreshProfiles()}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800"
                title={t('common.refresh')}
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {profiles.length === 0 ? (
              <div className="p-8 text-center">
                <KeyRound className="w-8 h-8 text-slate-300 dark:text-zinc-700 mx-auto mb-2" />
                <div className="text-sm font-medium text-slate-700 dark:text-zinc-300">
                  {t('auth.noProfile')}
                </div>
                <div className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                  {t('auth.addFirstProfile')}
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-zinc-800">
                {profiles.map((p) => {
                  const isActive = p.name === activeProfile;
                  const isTesting = testingTarget === p.name;
                  return (
                    <div
                      key={p.name}
                      className={cn(
                        'p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors',
                        isActive ? 'bg-indigo-500/[0.04]' : ''
                      )}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm">{p.name}</span>
                          {isActive && <Badge tone="emerald">{t('auth.activeProfile')}</Badge>}
                        </div>
                        <div className="text-xs font-mono text-slate-500 dark:text-zinc-400 truncate">
                          Key: {p.apiKey} &middot; Secret: {p.secretMasked}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 dark:text-zinc-500 truncate">
                          {p.apiUrl}
                        </div>
                        {testResult && testResult.target === p.name && (
                          <div
                            className={cn(
                              'inline-flex items-center gap-1.5 text-xs mt-1',
                              testResult.ok
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            )}
                          >
                            {testResult.ok ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{testResult.message}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => void handleActivateProfile(p.name)}
                            className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
                          >
                            {t('auth.setActive')}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isTesting}
                          onClick={() => void handleTestSavedProfile(p.name)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-50"
                        >
                          <Wifi className="w-3.5 h-3.5 text-emerald-500" />
                          <span>{isTesting ? t('auth.testingConnection') : t('auth.testConnection')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditProfile(p)}
                          className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                        >
                          {t('common.edit')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteProfile(p.name)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                          title={t('auth.deleteProfile')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Workspace Directory & Default UI Language Settings */}
          <form
            onSubmit={handleSaveConfig}
            className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 space-y-4"
          >
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-indigo-500" />
              {t('workspace.directory')} &amp; {t('app.language')}
            </h2>

            <div>
              <label className="block text-xs font-medium mb-1.5">{t('workspace.directory')}</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={dirInput}
                  onChange={(e) => setDirInput(e.target.value)}
                  placeholder={t('workspace.directoryPlaceholder')}
                  className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                {isDesktop && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleBrowseFolder()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                    >
                      <FolderSearch className="w-3.5 h-3.5 text-indigo-500" />
                      <span>{t('desktop.browseFolder')}</span>
                    </button>
                    {dirInput && (
                      <button
                        type="button"
                        onClick={() => void api.openPath(dirInput)}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800"
                        title={t('desktop.openInExplorer')}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">{t('app.languageSwitcher')}</label>
              <div className="flex flex-wrap gap-2">
                {locales.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setLocale(item.code as UiLocale, true)}
                    className={cn(
                      'px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors',
                      locale === item.code
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800'
                    )}
                  >
                    <span className="font-mono font-bold mr-1.5">{item.shortLabel}</span>
                    {item.nativeName}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingConfig}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
              >
                {savingConfig ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </form>
        </div>

        {/* Add / Edit Profile Form */}
        <div className="lg:col-span-5">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-5 space-y-4 sticky top-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <Plus className="w-4 h-4 text-indigo-500" />
                {editingName ? `${t('auth.editProfile')}: ${editingName}` : t('auth.addProfile')}
              </h2>
              {editingName && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs text-slate-500 hover:underline"
                >
                  {t('common.cancel')}
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">{t('auth.profileName')}</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={Boolean(editingName)}
                placeholder={t('auth.profileNamePlaceholder')}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">{t('auth.apiKey')}</label>
              <input
                type="text"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={t('auth.apiKeyPlaceholder')}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                {t('auth.apiSecret')}
                {editingName && (
                  <span className="ml-1.5 text-[11px] font-normal text-slate-400">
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
                  className="w-full pl-3 pr-9 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200"
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">{t('auth.apiUrl')}</label>
              <input
                type="url"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder={t('auth.apiUrlPlaceholder')}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={setActive}
                onChange={(e) => setSetActive(e.target.checked)}
                className="rounded border-slate-300 dark:border-zinc-700 text-indigo-600 focus:ring-indigo-500"
              />
              <span>{t('auth.setActive')}</span>
            </label>

            {testResult && testResult.target === '__form__' && (
              <div
                className={cn(
                  'p-2.5 rounded-lg border text-xs flex items-center gap-2',
                  testResult.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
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

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={testingTarget === '__form__'}
                onClick={() => void handleTestFormCredentials()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-800 disabled:opacity-50"
              >
                <Wifi className="w-3.5 h-3.5 text-emerald-500" />
                <span>
                  {testingTarget === '__form__'
                    ? t('auth.testingConnection')
                    : t('auth.testConnection')}
                </span>
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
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
