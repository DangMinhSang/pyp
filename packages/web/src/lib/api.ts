import type {
  AppUpdateState,
  HealthResponse,
  PolygonApiMethodSpec,
  PolygonCallResponse,
  ProblemWorkspace,
  ProfilesResponse,
  ProfileSummary,
  PushStepResult,
  WorkspaceResponse,
} from '../types/polygon';

export interface PypDesktopApi {
  readonly isDesktop: true;
  readonly platform: string;
  getHealth(): Promise<HealthResponse & { isDesktop: true }>;
  getProfiles(): Promise<ProfilesResponse>;
  saveProfile(input: {
    name: string;
    apiKey: string;
    apiSecret?: string;
    apiUrl?: string;
    setActive?: boolean;
  }): Promise<{ ok: boolean; active: string | null; profile: ProfileSummary }>;
  deleteProfile(name: string): Promise<{ ok: boolean; active: string | null }>;
  activateProfile(name: string): Promise<{ ok: boolean; active: string }>;
  testProfile(input: {
    name?: string;
    apiKey?: string;
    apiSecret?: string;
    apiUrl?: string;
  }): Promise<{ ok: boolean; problemCount?: number; error?: string }>;
  updateConfig(input: {
    defaultLang?: string;
    workspaceDir?: string;
  }): Promise<{ ok: boolean; defaultLang: string; workspaceDir: string }>;
  getMethods(): Promise<PolygonApiMethodSpec[]>;
  callPolygon(
    method: string,
    options?: { profile?: string; params?: Record<string, unknown> }
  ): Promise<PolygonCallResponse<unknown>>;
  uploadPolygon(
    method: string,
    payload: {
      profile?: string;
      params?: Record<string, unknown>;
      fileField?: string;
      fileName: string;
      fileBase64: string;
      mimeType?: string;
    }
  ): Promise<PolygonCallResponse<unknown>>;
  downloadPolygon(
    method: string,
    payload: {
      profile?: string;
      params?: Record<string, unknown>;
      suggestedName?: string;
    }
  ): Promise<{ ok: boolean; savedPath?: string; canceled?: boolean; error?: string }>;
  getWorkspace(dir?: string): Promise<WorkspaceResponse>;
  initWorkspace(opts: {
    dir?: string;
    name?: string;
    languages?: string[];
    timeLimit?: number;
    memoryLimit?: number;
    interactive?: boolean;
  }): Promise<{ ok: boolean; exists: boolean; dir: string; project: ProblemWorkspace }>;
  saveWorkspace(payload: {
    dir?: string;
    project: ProblemWorkspace;
  }): Promise<{ ok: boolean; dir: string; project: ProblemWorkspace }>;
  saveWorkspaceResource(payload: {
    dir?: string;
    name: string;
    fileBase64: string;
  }): Promise<{ ok: boolean; name: string; size: number; path: string }>;
  pullWorkspace(payload: {
    problemId: number;
    dir?: string;
    profile?: string;
    includeTests?: boolean;
    includeResources?: boolean;
  }): Promise<{ ok: boolean; dir: string; project: ProblemWorkspace }>;
  pushWorkspace(payload: {
    problemId: number;
    dir?: string;
    profile?: string;
    sections?: string[];
    languages?: string[];
    commit?: boolean;
    commitMessage?: string;
    minorChanges?: boolean;
  }): Promise<{ ok: boolean; steps: PushStepResult[] }>;
  pickFolder(defaultPath?: string): Promise<string | null>;
  pickFile(options?: {
    title?: string;
    filters?: Array<{ name: string; extensions: string[] }>;
  }): Promise<{ path: string; name: string; base64: string; text?: string } | null>;
  saveFile(options: {
    defaultName: string;
    dataBase64: string;
    filters?: Array<{ name: string; extensions: string[] }>;
  }): Promise<{ savedPath: string | null; canceled: boolean }>;
  openPath(targetPath: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  setNativeTheme?(theme: 'dark' | 'light' | 'system'): Promise<void>;
  getUpdateState?(): Promise<AppUpdateState>;
  checkForUpdates?(): Promise<AppUpdateState>;
  downloadUpdate?(): Promise<AppUpdateState>;
  installUpdate?(): Promise<{ ok: boolean; error?: string }>;
  onUpdateState?(callback: (state: AppUpdateState) => void): () => void;
  prefetchProblem?(payload: {
    problemId: number;
    profile?: string;
    concurrency?: number;
  }): Promise<Record<string, unknown>>;
  onPrefetchProgress?(
    callback: (ev: { problemId: number; loadedCount: number; totalCount: number }) => void
  ): () => void;
  onMenuAction(callback: (action: string, payload?: unknown) => void): () => void;
}

declare global {
  interface Window {
    pypDesktop?: PypDesktopApi;
  }
}

export function getDesktopBridge(): PypDesktopApi | null {
  if (typeof window !== 'undefined' && window.pypDesktop?.isDesktop) {
    return window.pypDesktop;
  }
  return null;
}

export function isDesktopMode(): boolean {
  return getDesktopBridge() !== null;
}

export class ApiError extends Error {
  statusCode: number;
  comment?: string;

  constructor(message: string, statusCode = 500, comment?: string) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.comment = comment;
  }
}

export function fileToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function textToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function cleanParamsMap(params: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) {
      clean[k] = v;
    }
  }
  return clean;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
  });

  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    if (!res.ok) {
      throw new ApiError(text || `HTTP ${res.status}`, res.status);
    }
    return text as unknown as T;
  }

  if (!res.ok) {
    const errObj = data as { comment?: string; error?: string; message?: string };
    throw new ApiError(
      errObj.comment || errObj.error || errObj.message || `HTTP ${res.status}`,
      res.status,
      errObj.comment
    );
  }

  return data as T;
}

export const api = {
  isDesktop(): boolean {
    return isDesktopMode();
  },

  // Health
  async getHealth(): Promise<HealthResponse & { isDesktop?: boolean }> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.getHealth();
    }
    return requestJson<HealthResponse>('/api/health');
  },

  // Profiles & Config
  async getProfiles(): Promise<ProfilesResponse> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.getProfiles();
    }
    return requestJson<ProfilesResponse>('/api/profiles');
  },

  async saveProfile(payload: {
    name: string;
    apiKey: string;
    apiSecret?: string;
    apiUrl?: string;
    setActive?: boolean;
  }): Promise<{ ok: boolean; active: string | null; profile: ProfileSummary }> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.saveProfile(payload);
    }
    return requestJson('/api/profiles', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async deleteProfile(name: string): Promise<{ ok: boolean; active: string | null }> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.deleteProfile(name);
    }
    return requestJson(`/api/profiles/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    });
  },

  async activateProfile(name: string): Promise<{ ok: boolean; active: string }> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.activateProfile(name);
    }
    return requestJson(`/api/profiles/${encodeURIComponent(name)}/activate`, {
      method: 'POST',
    });
  },

  async testProfile(
    payload: { name?: string } | { apiKey: string; apiSecret: string; apiUrl?: string }
  ): Promise<{ ok: boolean; problemCount?: number; error?: string }> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.testProfile(payload);
    }
    return requestJson('/api/profiles/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateConfig(payload: {
    defaultLang?: string;
    workspaceDir?: string;
  }): Promise<{ ok: boolean; defaultLang: string; workspaceDir: string }> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.updateConfig(payload);
    }
    return requestJson('/api/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  // Polygon API Proxy / Direct IPC
  async getPolygonMethods(): Promise<PolygonApiMethodSpec[]> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.getMethods();
    }
    return requestJson<PolygonApiMethodSpec[]>('/api/polygon/methods');
  },

  async callPolygon<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    profile?: string
  ): Promise<T> {
    const resp = await this.callPolygonRaw(method, params, profile);
    if (resp.status === 'FAILED') {
      throw new ApiError(resp.comment || resp.error || `Polygon ${method} failed`, 400, resp.comment);
    }
    return resp.result as T;
  },

  async callPolygonRaw(
    method: string,
    params: Record<string, unknown> = {},
    profile?: string
  ): Promise<PolygonCallResponse<unknown>> {
    const cleanParams = cleanParamsMap(params);
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.callPolygon(method, { profile, params: cleanParams });
    }
    return requestJson<PolygonCallResponse<unknown>>(
      `/api/polygon/call/${encodeURIComponent(method)}`,
      {
        method: 'POST',
        body: JSON.stringify({ profile, params: cleanParams }),
      }
    );
  },

  async uploadPolygonFile<T = unknown>(
    method: string,
    options: {
      file: File;
      fileField?: string;
      params?: Record<string, unknown>;
      profile?: string;
    }
  ): Promise<T> {
    const fileField = options.fileField || 'file';
    const cleanParams = cleanParamsMap(options.params ?? {});
    const desktop = getDesktopBridge();

    if (desktop) {
      const fileBase64 = await fileToBase64(options.file);
      const resp = await desktop.uploadPolygon(method, {
        profile: options.profile,
        params: cleanParams,
        fileField,
        fileName: options.file.name,
        fileBase64,
        mimeType: options.file.type || 'application/octet-stream',
      });
      if (resp.status === 'FAILED') {
        throw new ApiError(resp.comment || resp.error || `Upload to ${method} failed`, 400, resp.comment);
      }
      return resp.result as T;
    }

    const fd = new FormData();
    fd.append(fileField, options.file, options.file.name);
    if (options.profile) {
      fd.append('profile', options.profile);
    }
    for (const [k, v] of Object.entries(cleanParams)) {
      fd.append(k, String(v));
    }
    const resp = await requestJson<PolygonCallResponse<T>>(
      `/api/polygon/upload/${encodeURIComponent(method)}`,
      {
        method: 'POST',
        body: fd,
      }
    );
    if (resp.status === 'FAILED') {
      throw new ApiError(resp.comment || resp.error || `Upload to ${method} failed`, 400, resp.comment);
    }
    return resp.result as T;
  },

  async downloadPolygon(
    method: string,
    params: Record<string, string | number | boolean | undefined>,
    suggestedName?: string,
    profile?: string
  ): Promise<{ ok: boolean; savedPath?: string; canceled?: boolean }> {
    const clean = cleanParamsMap(params);
    const desktop = getDesktopBridge();

    if (desktop) {
      const res = await desktop.downloadPolygon(method, {
        profile,
        params: clean,
        suggestedName,
      });
      if (!res.ok && !res.canceled) {
        throw new ApiError(res.error || `Download ${method} failed`, 400);
      }
      return res;
    }

    // Browser HTTP fallback
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(clean)) {
      qs.set(k, String(v));
    }
    if (profile) qs.set('profile', profile);
    if (suggestedName) qs.set('filename', suggestedName);

    const url = `/api/polygon/download/${encodeURIComponent(method)}?${qs.toString()}`;
    const a = document.createElement('a');
    a.href = url;
    if (suggestedName) a.download = suggestedName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return { ok: true };
  },

  // Local Problem Workspace
  async getWorkspace(dir?: string): Promise<WorkspaceResponse> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.getWorkspace(dir);
    }
    const qs = dir ? `?dir=${encodeURIComponent(dir)}` : '';
    return requestJson<WorkspaceResponse>(`/api/workspace${qs}`);
  },

  async initWorkspace(payload: {
    dir?: string;
    name?: string;
    languages?: string[];
    timeLimit?: number;
    memoryLimit?: number;
    interactive?: boolean;
  }): Promise<{ ok: boolean; exists: boolean; dir: string; project: ProblemWorkspace }> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.initWorkspace(payload);
    }
    return requestJson('/api/workspace/init', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async saveWorkspace(payload: {
    dir?: string;
    project: ProblemWorkspace;
  }): Promise<{ ok: boolean; dir: string; project: ProblemWorkspace }> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.saveWorkspace(payload);
    }
    return requestJson('/api/workspace', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async uploadWorkspaceResource(options: {
    file: File;
    dir?: string;
    name?: string;
  }): Promise<{ ok: boolean; name: string; size: number; path: string }> {
    const desktop = getDesktopBridge();
    const targetName = options.name || options.file.name;
    if (desktop) {
      const fileBase64 = await fileToBase64(options.file);
      return desktop.saveWorkspaceResource({
        dir: options.dir,
        name: targetName,
        fileBase64,
      });
    }
    const fd = new FormData();
    fd.append('file', options.file, targetName);
    if (options.dir) fd.append('dir', options.dir);
    if (options.name) fd.append('name', options.name);
    return requestJson('/api/workspace/resource', {
      method: 'POST',
      body: fd,
    });
  },

  async pullWorkspace(payload: {
    problemId: number;
    dir?: string;
    profile?: string;
    includeTests?: boolean;
    includeResources?: boolean;
  }): Promise<{ ok: boolean; dir: string; project: ProblemWorkspace }> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.pullWorkspace(payload);
    }
    return requestJson('/api/workspace/pull', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async pushWorkspace(payload: {
    problemId: number;
    dir?: string;
    profile?: string;
    sections?: string[];
    languages?: string[];
    commit?: boolean;
    commitMessage?: string;
    minorChanges?: boolean;
  }): Promise<{ ok: boolean; steps: PushStepResult[] }> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.pushWorkspace(payload);
    }
    return requestJson('/api/workspace/push', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Native Desktop OS Helpers (graceful no-op / browser fallbacks in web mode)
  async pickFolder(defaultPath?: string): Promise<string | null> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.pickFolder(defaultPath);
    }
    return null;
  },

  async openPath(targetPath: string): Promise<void> {
    const desktop = getDesktopBridge();
    if (desktop) {
      await desktop.openPath(targetPath);
    }
  },

  async openExternal(url: string): Promise<void> {
    const desktop = getDesktopBridge();
    if (desktop) {
      await desktop.openExternal(url);
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  },

  async setNativeTheme(theme: 'dark' | 'light' | 'system'): Promise<void> {
    const desktop = getDesktopBridge();
    if (desktop?.setNativeTheme) {
      await desktop.setNativeTheme(theme);
    }
  },

  // In-App Auto-Updater (Desktop IPC with graceful web fallback)
  async getUpdateState(): Promise<AppUpdateState> {
    const desktop = getDesktopBridge();
    if (desktop?.getUpdateState) {
      return desktop.getUpdateState();
    }
    return { status: 'idle', currentVersion: '1.1.0' };
  },

  async checkForUpdates(): Promise<AppUpdateState> {
    const desktop = getDesktopBridge();
    if (desktop?.checkForUpdates) {
      return desktop.checkForUpdates();
    }
    return {
      status: 'up-to-date',
      currentVersion: '1.1.0',
      latestVersion: '1.1.0',
      releaseUrl: 'https://github.com/DangMinhSang/pyp/releases/latest',
      checkedAt: Date.now(),
    };
  },

  async downloadUpdate(): Promise<AppUpdateState> {
    const desktop = getDesktopBridge();
    if (desktop?.downloadUpdate) {
      return desktop.downloadUpdate();
    }
    return {
      status: 'error',
      currentVersion: '1.1.0',
      error: 'In-app update download requires the Desktop App.',
    };
  },

  async installUpdate(): Promise<{ ok: boolean; error?: string }> {
    const desktop = getDesktopBridge();
    if (desktop?.installUpdate) {
      return desktop.installUpdate();
    }
    return { ok: false, error: 'In-app install requires the Desktop App.' };
  },

  onUpdateState(callback: (state: AppUpdateState) => void): () => void {
    const desktop = getDesktopBridge();
    if (desktop?.onUpdateState) {
      return desktop.onUpdateState(callback);
    }
    return () => {};
  },

  // Native Single-IPC Batch Problem Prefetcher (Desktop IPC primary)
  hasNativePrefetch(): boolean {
    return Boolean(getDesktopBridge()?.prefetchProblem);
  },

  async prefetchProblemBundle(payload: {
    problemId: number;
    profile?: string;
    concurrency?: number;
  }): Promise<Record<string, unknown> | null> {
    const desktop = getDesktopBridge();
    if (desktop?.prefetchProblem) {
      return desktop.prefetchProblem(payload);
    }
    return null;
  },

  onPrefetchProgress(
    callback: (ev: { problemId: number; loadedCount: number; totalCount: number }) => void
  ): () => void {
    const desktop = getDesktopBridge();
    if (desktop?.onPrefetchProgress) {
      return desktop.onPrefetchProgress(callback);
    }
    return () => {};
  },

  async saveDownloadedData(options: {
    defaultName: string;
    dataBase64: string;
    mimeType?: string;
    filters?: Array<{ name: string; extensions: string[] }>;
  }): Promise<{ savedPath: string | null; canceled: boolean }> {
    const desktop = getDesktopBridge();
    if (desktop) {
      return desktop.saveFile({
        defaultName: options.defaultName,
        dataBase64: options.dataBase64,
        filters: options.filters,
      });
    }
    // Browser blob download fallback
    const binary = atob(options.dataBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const blob = new Blob([bytes], { type: options.mimeType || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = options.defaultName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return { savedPath: options.defaultName, canceled: false };
  },
};
