import fs from 'node:fs/promises';
import path from 'node:path';
import { readMcpAuditHistory } from '@pyp/core';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import {
  IPC_CHANNELS,
  sanitizeResourceFilename,
  tryDecodeUtf8Text,
  validateExternalUrl,
  validateNativeThemeMode,
} from './channels.js';
import { prefetchProblemBundle } from './prefetch.js';
import { resolveLocalPath } from './security.js';
import type {
  ActivateProfileResponse,
  AppUpdateState,
  CallPolygonOptions,
  CallPolygonResponse,
  CoreRawCallResult,
  DeleteProfileResponse,
  DesktopDialogApi,
  DesktopFsApi,
  DesktopHealthResponse,
  DesktopNativeThemeApi,
  DesktopProfilesResponse,
  DesktopShellApi,
  DesktopUpdaterApi,
  DownloadPolygonPayload,
  DownloadPolygonResponse,
  FileFilter,
  GetWorkspaceResponse,
  InitWorkspaceResponse,
  InstallUpdateResult,
  NativeThemeMode,
  PickFileOptions,
  PickFileResult,
  PrefetchProblemBundle,
  PrefetchProblemPayload,
  PrefetchProgressEvent,
  PullWorkspacePayload,
  PullWorkspaceResponse,
  PublishWorkspacePayload,
  PublishWorkspaceResponse,
  PushWorkspacePayload,
  PushWorkspaceResponse,
  PypCoreAdapter,
  SaveFileOptions,
  SaveFileResult,
  SaveProfileInput,
  SaveProfileResponse,
  SaveWorkspacePayload,
  SaveWorkspaceResourcePayload,
  SaveWorkspaceResourceResponse,
  SaveWorkspaceResponse,
  TestProfileInput,
  TestProfileResponse,
  UpdateConfigInput,
  UpdateConfigResponse,
  UploadPolygonPayload,
  UploadPolygonResponse,
} from './types.js';

export interface IpcHandlerDeps {
  core: PypCoreAdapter;
  dialog: DesktopDialogApi;
  shell: DesktopShellApi;
  nativeTheme?: DesktopNativeThemeApi;
  updater?: DesktopUpdaterApi;
  fs?: DesktopFsApi;
  initialWorkspaceDir?: string;
  onLanguageChanged?: (lang: string) => void;
  onWorkspaceDirChanged?: (dir: string) => void;
  onPrefetchProgress?: (ev: PrefetchProgressEvent) => void;
}

export interface DesktopIpcHandlers {
  getWorkspaceDir(): string;
  setWorkspaceDir(dir: string): void;

  getHealth(): Promise<DesktopHealthResponse>;
  getProfiles(): Promise<DesktopProfilesResponse>;
  saveProfile(input: SaveProfileInput): Promise<SaveProfileResponse>;
  deleteProfile(name: string): Promise<DeleteProfileResponse>;
  activateProfile(name: string): Promise<ActivateProfileResponse>;
  testProfile(input: TestProfileInput): Promise<TestProfileResponse>;
  updateConfig(input: UpdateConfigInput): Promise<UpdateConfigResponse>;

  getMethods(): Promise<unknown[]>;
  callPolygon(method: string, options?: CallPolygonOptions): Promise<CallPolygonResponse>;
  uploadPolygon(method: string, payload: UploadPolygonPayload): Promise<UploadPolygonResponse>;
  downloadPolygon(method: string, payload?: DownloadPolygonPayload): Promise<DownloadPolygonResponse>;
  prefetchProblem(payload: PrefetchProblemPayload): Promise<PrefetchProblemBundle>;

  getWorkspace(dir?: string, view?: 'mcp-history'): Promise<GetWorkspaceResponse>;
  initWorkspace(opts?: Record<string, unknown>): Promise<InitWorkspaceResponse>;
  saveWorkspace(payload: SaveWorkspacePayload): Promise<SaveWorkspaceResponse>;
  saveWorkspaceResource(payload: SaveWorkspaceResourcePayload): Promise<SaveWorkspaceResourceResponse>;
  pullWorkspace(payload: PullWorkspacePayload): Promise<PullWorkspaceResponse>;
  pushWorkspace(payload: PushWorkspacePayload): Promise<PushWorkspaceResponse>;
  publishWorkspace(payload: PublishWorkspacePayload): Promise<PublishWorkspaceResponse>;

  pickFolder(defaultPath?: string): Promise<string | null>;
  pickFile(options?: PickFileOptions): Promise<PickFileResult | null>;
  saveFile(options: SaveFileOptions): Promise<SaveFileResult>;
  openPath(targetPath: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  setNativeTheme(theme: NativeThemeMode): Promise<void>;

  getUpdateState(): Promise<AppUpdateState>;
  checkForUpdates(): Promise<AppUpdateState>;
  downloadUpdate(): Promise<AppUpdateState>;
  installUpdate(): Promise<InstallUpdateResult>;
}

const MAX_PICK_FILE_BYTES = 50 * 1024 * 1024; // 50 MB IPC read safety limit

function isPositiveInteger(value: unknown): boolean {
  if (typeof value !== 'number' && typeof value !== 'string') return false;
  if (typeof value === 'string' && value.trim() === '') {
    return false;
  }
  if (value === null || value === undefined || typeof value === 'boolean') {
    return false;
  }
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0;
}

function sanitizeSuggestedFilename(raw: string): string {
  const base = path.basename(raw.trim().replace(/\\/g, '/'));
  const cleaned = base.replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, '_').replace(/[. ]+$/, '');
  return cleaned || 'download.bin';
}

function extractErrorDetails(err: unknown): { message: string; comment?: string } {
  if (err && typeof err === 'object') {
    const obj = err as { message?: unknown; comment?: unknown };
    const comment = typeof obj.comment === 'string' && obj.comment.trim() ? obj.comment : undefined;
    const message =
      typeof obj.message === 'string' && obj.message.trim()
        ? obj.message
        : comment || 'Unknown error';
    return { message, comment };
  }
  return { message: String(err ?? 'Unknown error') };
}

function cleanParams(params?: Record<string, unknown>): Record<string, unknown> {
  if (!params || typeof params !== 'object') {
    return {};
  }
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

function rawResultToBuffer(raw: CoreRawCallResult): Buffer {
  if (raw.kind === 'binary' && raw.buffer) {
    return Buffer.isBuffer(raw.buffer) ? raw.buffer : Buffer.from(raw.buffer);
  }
  if (raw.kind === 'text') {
    return Buffer.from(raw.text ?? '', 'utf8');
  }
  if (typeof raw.data === 'string') {
    return Buffer.from(raw.data, 'utf8');
  }
  if (Buffer.isBuffer(raw.data)) {
    return raw.data;
  }
  if (raw.data instanceof Uint8Array) {
    return Buffer.from(raw.data);
  }
  return Buffer.from(JSON.stringify(raw.data ?? {}, null, 2), 'utf8');
}

function inferDownloadFilename(method: string, payload?: DownloadPolygonPayload): {
  fileName: string;
  filters?: FileFilter[];
} {
  const params = payload?.params ?? {};
  if (payload?.suggestedName && payload.suggestedName.trim()) {
    const clean = sanitizeSuggestedFilename(payload.suggestedName);
    const ext = path.extname(clean).replace(/^\./, '');
    return {
      fileName: clean,
      filters: ext
        ? [
            { name: `${ext.toUpperCase()} Files`, extensions: [ext] },
            { name: 'All Files', extensions: ['*'] },
          ]
        : undefined,
    };
  }

  if (method === 'problem.package') {
    const pid = params.problemId ?? 'problem';
    const pkgId = params.packageId ?? 'latest';
    return {
      fileName: `problem-${pid}-package-${pkgId}.zip`,
      filters: [
        { name: 'ZIP Archive', extensions: ['zip'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    };
  }

  if (typeof params.name === 'string' && params.name.trim()) {
    return { fileName: sanitizeSuggestedFilename(params.name) };
  }

  if (method === 'problem.testInput') {
    return {
      fileName: `test-${params.testIndex ?? '1'}.in`,
      filters: [
        { name: 'Test Input', extensions: ['in', 'txt'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    };
  }

  if (method === 'problem.testAnswer') {
    return {
      fileName: `test-${params.testIndex ?? '1'}.out`,
      filters: [
        { name: 'Test Answer', extensions: ['out', 'ans', 'txt'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    };
  }

  const safeMethod = method.replace(/[^a-zA-Z0-9._-]/g, '_');
  return { fileName: `${safeMethod}.txt` };
}

const defaultFs: DesktopFsApi = {
  mkdir: (dirPath, options) => fs.mkdir(dirPath, options),
  readFile: (filePath) => fs.readFile(filePath),
  writeFile: (filePath, data) => fs.writeFile(filePath, data),
  stat: (filePath) => fs.stat(filePath),
  realpath: (filePath) => fs.realpath(filePath),
};

/**
 * Creates all Electron IPC handlers backed by injectable dependencies so they
 * can be both registered on `ipcMain` and unit-tested directly in Vitest.
 */
export function createIpcHandlers(deps: IpcHandlerDeps): DesktopIpcHandlers {
  const { core, dialog, shell } = deps;
  const fsApi = deps.fs ?? defaultFs;
  let currentWorkspaceDir = resolveLocalPath(deps.initialWorkspaceDir || process.cwd());
  let workspaceRevision = 0;

  const resolveDir = (dir?: string): string => {
    if (dir !== undefined) return resolveLocalPath(dir, currentWorkspaceDir);
    return currentWorkspaceDir;
  };

  const setWorkspaceDir = (dir: string): void => {
    const resolved = resolveLocalPath(dir, currentWorkspaceDir);
    workspaceRevision++;
    currentWorkspaceDir = resolved;
    deps.onWorkspaceDirChanged?.(resolved);
  };

  return {
    getWorkspaceDir(): string {
      return currentWorkspaceDir;
    },

    setWorkspaceDir,

    async getHealth(): Promise<DesktopHealthResponse> {
      const revision = workspaceRevision;
      const state = await core.getProfilesState();
      if (!deps.initialWorkspaceDir && state.workspaceDir && revision === workspaceRevision && workspaceRevision === 0) {
        setWorkspaceDir(state.workspaceDir);
      }
      return {
        ok: true,
        version: core.getVersion(),
        activeProfile: state.active,
        workspaceDir: currentWorkspaceDir,
        isDesktop: true,
      };
    },

    async getProfiles(): Promise<DesktopProfilesResponse> {
      const state = await core.getProfilesState();
      return {
        active: state.active,
        defaultLang: state.defaultLang || 'en',
        workspaceDir: currentWorkspaceDir,
        profiles: state.profiles,
      };
    },

    async saveProfile(input: SaveProfileInput): Promise<SaveProfileResponse> {
      if (!input || typeof input.name !== 'string' || !input.name.trim()) {
        throw new Error('Profile name is required');
      }
      if (typeof input.apiKey !== 'string' || !input.apiKey.trim()) {
        throw new Error('Polygon API key is required');
      }
      const saved = await core.saveProfile({
        name: input.name.trim(),
        apiKey: input.apiKey.trim(),
        apiSecret: input.apiSecret?.trim() || undefined,
        apiUrl: input.apiUrl?.trim() || undefined,
        setActive: input.setActive,
      });
      return {
        ok: true,
        active: saved.active,
        profile: saved.profile,
      };
    },

    async deleteProfile(name: string): Promise<DeleteProfileResponse> {
      if (typeof name !== 'string' || !name.trim()) {
        throw new Error('Profile name is required');
      }
      const result = await core.deleteProfile(name.trim());
      return {
        ok: true,
        active: result.active,
      };
    },

    async activateProfile(name: string): Promise<ActivateProfileResponse> {
      if (typeof name !== 'string' || !name.trim()) {
        throw new Error('Profile name is required');
      }
      const result = await core.activateProfile(name.trim());
      return {
        ok: true,
        active: result.active,
      };
    },

    async testProfile(input: TestProfileInput): Promise<TestProfileResponse> {
      try {
        const client = await core.createClient({
          profile: input?.name?.trim() || undefined,
          apiKey: input?.apiKey?.trim() || undefined,
          apiSecret: input?.apiSecret?.trim() || undefined,
          apiUrl: input?.apiUrl?.trim() || undefined,
        });
        const problems = await client.problemsList();
        return {
          ok: true,
          problemCount: Array.isArray(problems) ? problems.length : 0,
        };
      } catch (err) {
        const { message, comment } = extractErrorDetails(err);
        return {
          ok: false,
          error: comment || message,
        };
      }
    },

    async updateConfig(input: UpdateConfigInput): Promise<UpdateConfigResponse> {
      const nextWorkspaceDir = input?.workspaceDir?.trim()
        ? resolveDir(input.workspaceDir)
        : undefined;
      const revision = ++workspaceRevision;

      const updated = await core.updateConfig({
        defaultLang: input?.defaultLang?.trim() || undefined,
        workspaceDir: nextWorkspaceDir,
      });
      if (nextWorkspaceDir && revision === workspaceRevision) setWorkspaceDir(nextWorkspaceDir);

      if (input?.defaultLang?.trim()) {
        deps.onLanguageChanged?.(updated.defaultLang);
      }

      return {
        ok: true,
        defaultLang: updated.defaultLang || 'en',
        workspaceDir: currentWorkspaceDir,
      };
    },

    async getMethods(): Promise<unknown[]> {
      return core.getMethods();
    },

    async callPolygon(method: string, options?: CallPolygonOptions): Promise<CallPolygonResponse> {
      if (typeof method !== 'string' || !method.trim()) {
        return { status: 'FAILED', error: 'Polygon method name is required', comment: 'Polygon method name is required' };
      }
      try {
        const client = await core.createClient({ profile: options?.profile });
        const raw = await client.callRaw(method.trim(), cleanParams(options?.params));

        if (raw.kind === 'binary') {
          const buf = raw.buffer ? Buffer.from(raw.buffer) : Buffer.alloc(0);
          return {
            status: 'OK',
            resultBase64: buf.toString('base64'),
            contentType: raw.contentType || 'application/octet-stream',
          };
        }

        if (raw.kind === 'text') {
          return {
            status: 'OK',
            result: raw.text ?? '',
            contentType: raw.contentType || 'text/plain; charset=utf-8',
          };
        }

        return {
          status: 'OK',
          result: raw.data,
          contentType: raw.contentType || 'application/json',
        };
      } catch (err) {
        const { message, comment } = extractErrorDetails(err);
        return {
          status: 'FAILED',
          comment: comment || message,
          error: message,
        };
      }
    },

    async uploadPolygon(method: string, payload: UploadPolygonPayload): Promise<UploadPolygonResponse> {
      if (typeof method !== 'string' || !method.trim()) {
        return { status: 'FAILED', error: 'Polygon method name is required', comment: 'Polygon method name is required' };
      }
      if (!payload || typeof payload.fileBase64 !== 'string') {
        return { status: 'FAILED', error: 'fileBase64 payload is required', comment: 'fileBase64 payload is required' };
      }

      try {
        const client = await core.createClient({ profile: payload.profile });
        const fileBuffer = Buffer.from(payload.fileBase64, 'base64');
        const trimmedMethod = method.trim();
        const fileField =
          payload.fileField?.trim() || (trimmedMethod === 'problem.saveTest' ? 'testInput' : 'file');

        const raw = await client.callRaw(trimmedMethod, cleanParams(payload.params), {
          fileField,
          fileName: payload.fileName || 'upload.bin',
          fileBuffer,
          mimeType: payload.mimeType || 'application/octet-stream',
        });

        return {
          status: 'OK',
          result: raw.kind === 'text' ? raw.text : raw.data,
        };
      } catch (err) {
        const { message, comment } = extractErrorDetails(err);
        return {
          status: 'FAILED',
          comment: comment || message,
          error: message,
        };
      }
    },

    async downloadPolygon(
      method: string,
      payload?: DownloadPolygonPayload,
    ): Promise<DownloadPolygonResponse> {
      if (typeof method !== 'string' || !method.trim()) {
        return { ok: false, error: 'Polygon method name is required' };
      }

      try {
        const client = await core.createClient({ profile: payload?.profile });
        const raw = await client.callRaw(method.trim(), cleanParams(payload?.params), {
          expectBinary: true,
        });
        const buf = rawResultToBuffer(raw);

        const { fileName, filters } = inferDownloadFilename(method.trim(), {
          ...payload,
          suggestedName: payload?.suggestedName || raw.filename,
        });
        const defaultPath = path.join(currentWorkspaceDir, fileName);

        const saveResult = await dialog.showSaveDialog({
          title: `Save ${fileName}`,
          defaultPath,
          filters,
        });

        if (saveResult.canceled || !saveResult.filePath) {
          return { ok: false, canceled: true };
        }

        await fsApi.mkdir(path.dirname(saveResult.filePath), { recursive: true });
        await fsApi.writeFile(saveResult.filePath, buf);

        return {
          ok: true,
          savedPath: saveResult.filePath,
        };
      } catch (err) {
        const { message, comment } = extractErrorDetails(err);
        return {
          ok: false,
          error: comment || message,
        };
      }
    },

    async prefetchProblem(payload: PrefetchProblemPayload): Promise<PrefetchProblemBundle> {
      if (!payload || !isPositiveInteger(payload.problemId)) {
        throw new Error('Valid positive integer problemId is required for prefetchProblem');
      }
      const client = await core.createClient({ profile: payload.profile });
      return prefetchProblemBundle(client, payload, deps.onPrefetchProgress);
    },

    async getWorkspace(dir?: string, view?: 'mcp-history'): Promise<GetWorkspaceResponse> {
      const targetDir = resolveDir(dir);
      if (view === 'mcp-history') {
        if (!(await core.workspaceExists(targetDir))) return { exists: false, dir: targetDir };
        const realDir = await fs.realpath(targetDir);
        return { exists: true, dir: targetDir, mcpHistory: await readMcpAuditHistory(realDir) };
      }
      const revision = dir !== undefined ? ++workspaceRevision : workspaceRevision;
      const exists = await core.workspaceExists(targetDir);
      if (!exists) {
        return { exists: false, dir: targetDir };
      }
      const project = await core.loadWorkspace(targetDir);
      if (dir !== undefined && revision === workspaceRevision) {
        setWorkspaceDir(targetDir);
      }
      return {
        exists: true,
        dir: targetDir,
        project,
      };
    },

    async initWorkspace(opts?: Record<string, unknown>): Promise<InitWorkspaceResponse> {
      const rawDir = typeof opts?.dir === 'string' ? opts.dir : undefined;
      const targetDir = resolveDir(rawDir);
      const revision = ++workspaceRevision;
      const project = await core.initWorkspace(targetDir, opts);
      if (revision === workspaceRevision) setWorkspaceDir(targetDir);
      return {
        ok: true,
        exists: true,
        dir: targetDir,
        project,
      };
    },

    async saveWorkspace(payload: SaveWorkspacePayload): Promise<SaveWorkspaceResponse> {
      if (!payload || payload.project === undefined) {
        throw new Error('Workspace project payload is required');
      }
      const targetDir = resolveDir(payload.dir);
      const saved = await core.saveWorkspace(targetDir, payload.project);
      return {
        ok: true,
        dir: targetDir,
        project: saved ?? payload.project,
      };
    },

    async saveWorkspaceResource(
      payload: SaveWorkspaceResourcePayload,
    ): Promise<SaveWorkspaceResourceResponse> {
      if (!payload || typeof payload.name !== 'string') {
        throw new Error('Resource name is required');
      }
      if (typeof payload.fileBase64 !== 'string') {
        throw new Error('Resource fileBase64 is required');
      }
      const targetDir = resolveDir(payload.dir);
      const safeName = sanitizeResourceFilename(payload.name);
      const resourcesDir = path.join(targetDir, 'resources');
      let destPath = path.join(resourcesDir, safeName);

      const buf = Buffer.from(payload.fileBase64, 'base64');
      await fsApi.mkdir(resourcesDir, { recursive: true });
      if (fsApi.realpath) {
        const workspaceRoot = resolveLocalPath(await fsApi.realpath(targetDir));
        const resourceRoot = resolveLocalPath(await fsApi.realpath(resourcesDir));
        const relative = path.relative(workspaceRoot, resourceRoot);
        if (relative.startsWith('..') || path.isAbsolute(relative)) {
          throw new Error('Workspace resources directory escapes workspace');
        }
        destPath = path.join(resourceRoot, safeName);
        try {
          const actualPath = resolveLocalPath(await fsApi.realpath(destPath));
          const destinationRelative = path.relative(resourceRoot, actualPath);
          if (destinationRelative.startsWith('..') || path.isAbsolute(destinationRelative)) {
            throw new Error('Resource path escapes workspace resources directory');
          }
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
        }
      }
      await fsApi.writeFile(destPath, buf);

      return {
        ok: true,
        name: safeName,
        size: buf.length,
        path: destPath,
      };
    },

    async pullWorkspace(payload: PullWorkspacePayload): Promise<PullWorkspaceResponse> {
      if (!payload || !isPositiveInteger(payload.problemId)) {
        throw new Error('Valid positive integer problemId is required');
      }
      const targetDir = resolveDir(payload.dir);
      const revision = ++workspaceRevision;
      const client = await core.createClient({ profile: payload.profile });
      const project = await core.pullWorkspace(client, Number(payload.problemId), targetDir, {
        includeTests: payload.includeTests,
        includeResources: payload.includeResources,
      });
      if (revision === workspaceRevision) setWorkspaceDir(targetDir);
      return {
        ok: true,
        dir: targetDir,
        project,
      };
    },

    async pushWorkspace(payload: PushWorkspacePayload): Promise<PushWorkspaceResponse> {
      if (!payload || !isPositiveInteger(payload.problemId)) {
        throw new Error('Valid positive integer problemId is required');
      }
      const targetDir = resolveDir(payload.dir);
      const client = await core.createClient({ profile: payload.profile });
      return core.pushWorkspace(client, targetDir, {
        problemId: Number(payload.problemId),
        sections: payload.sections,
        languages: payload.languages,
        commit: payload.commit,
        commitMessage: payload.commitMessage,
        minorChanges: payload.minorChanges,
      });
    },

    async publishWorkspace(payload: PublishWorkspacePayload): Promise<PublishWorkspaceResponse> {
      if (!payload || typeof payload !== 'object') {
        throw new Error('Workspace publish payload is required');
      }
      if (payload.problemId !== undefined && !isPositiveInteger(payload.problemId)) {
        throw new Error('Valid positive integer problemId is required');
      }
      if (payload.create !== undefined && typeof payload.create !== 'boolean') {
        throw new Error('create must be a boolean');
      }
      if (payload.create && payload.problemId !== undefined) {
        throw new Error('Choose either a problemId or create, not both');
      }
      const targetDir = resolveDir(payload.dir);
      const client = await core.createClient({ profile: payload.profile });
      return core.publishWorkspace(client, targetDir, {
        problemId: payload.problemId === undefined ? undefined : Number(payload.problemId),
        create: payload.create,
        sections: payload.sections,
        languages: payload.languages,
        commit: payload.commit,
        commitMessage: payload.commitMessage,
        minorChanges: payload.minorChanges,
      });
    },

    async pickFolder(defaultPath?: string): Promise<string | null> {
      const result = await dialog.showOpenDialog({
        title: 'Select Problem Workspace Folder',
        defaultPath: defaultPath === undefined ? currentWorkspaceDir : resolveDir(defaultPath),
        properties: ['openDirectory', 'createDirectory'],
      });
      if (result.canceled || !result.filePaths.length) {
        return null;
      }
      return result.filePaths[0] ? resolveLocalPath(result.filePaths[0]) : null;
    },

    async pickFile(options?: PickFileOptions): Promise<PickFileResult | null> {
      const result = await dialog.showOpenDialog({
        title: options?.title || 'Select File',
        defaultPath: currentWorkspaceDir,
        filters: options?.filters,
        properties: ['openFile'],
      });
      if (result.canceled || !result.filePaths.length) {
        return null;
      }
      const selectedPath = result.filePaths[0];
      if (!selectedPath) return null;
      const filePath = resolveLocalPath(selectedPath);

      if (fsApi.stat) {
        const stat = await fsApi.stat(filePath);
        if (stat.size > MAX_PICK_FILE_BYTES) {
          const limitMb = Math.round(MAX_PICK_FILE_BYTES / (1024 * 1024));
          throw new Error(
            `Selected file "${path.basename(filePath)}" exceeds the ${limitMb} MB IPC size limit (${Math.round(stat.size / (1024 * 1024))} MB).`,
          );
        }
      }

      const buf = await fsApi.readFile(filePath);
      if (buf.length > MAX_PICK_FILE_BYTES) throw new Error('Selected file exceeds IPC size limit');
      const text = tryDecodeUtf8Text(buf);
      return {
        path: filePath,
        name: path.basename(filePath),
        base64: buf.toString('base64'),
        ...(text !== undefined ? { text } : {}),
      };
    },

    async saveFile(options: SaveFileOptions): Promise<SaveFileResult> {
      if (!options || typeof options.dataBase64 !== 'string') {
        throw new Error('dataBase64 is required for saveFile');
      }
      const defaultName = options.defaultName?.trim() || 'output.bin';
      const defaultPath = path.isAbsolute(defaultName)
        ? resolveLocalPath(defaultName)
        : path.join(currentWorkspaceDir, sanitizeSuggestedFilename(defaultName));

      const result = await dialog.showSaveDialog({
        title: `Save ${path.basename(defaultName)}`,
        defaultPath,
        filters: options.filters,
      });

      if (result.canceled || !result.filePath) {
        return { savedPath: null, canceled: true };
      }

      const buf = Buffer.from(options.dataBase64, 'base64');
      await fsApi.mkdir(path.dirname(result.filePath), { recursive: true });
      await fsApi.writeFile(result.filePath, buf);

      return {
        savedPath: result.filePath,
        canceled: false,
      };
    },

    async openPath(targetPath: string): Promise<void> {
      if (typeof targetPath !== 'string' || !targetPath.trim()) {
        throw new Error('Target path must be a non-empty string');
      }
      let resolved = resolveLocalPath(targetPath, currentWorkspaceDir);
      if (fsApi.realpath) resolved = resolveLocalPath(await fsApi.realpath(resolved));

      if (fsApi.stat) {
        const stat = await fsApi.stat(resolved);
        if (stat.isDirectory()) {
          const errMsg = await shell.openPath(resolved);
          if (errMsg) {
            throw new Error(`Failed to open directory "${resolved}": ${errMsg}`);
          }
          return;
        }
        if (stat.isFile()) {
          if (shell.showItemInFolder) {
            shell.showItemInFolder(resolved);
            return;
          }
          throw new Error('Refusing to execute file via openPath; showItemInFolder is unavailable.');
        }
        throw new Error(`Unsupported target path type: "${resolved}"`);
      }

      throw new Error('Refusing to open path without checking its file type');
    },

    async openExternal(url: string): Promise<void> {
      const safeUrl = validateExternalUrl(url);
      await shell.openExternal(safeUrl);
    },

    async setNativeTheme(theme: NativeThemeMode): Promise<void> {
      const validTheme = validateNativeThemeMode(theme);
      await deps.nativeTheme?.setTheme(validTheme);
    },

    async getUpdateState(): Promise<AppUpdateState> {
      if (!deps.updater) {
        return {
          status: 'idle',
          currentVersion: core.getVersion(),
          isPackaged: false,
          isPortable: false,
        };
      }
      return deps.updater.getState();
    },

    async checkForUpdates(): Promise<AppUpdateState> {
      if (!deps.updater) {
        return {
          status: 'error',
          currentVersion: core.getVersion(),
          error: 'Updater is not initialized',
        };
      }
      return deps.updater.checkForUpdates();
    },

    async downloadUpdate(): Promise<AppUpdateState> {
      if (!deps.updater) {
        return {
          status: 'error',
          currentVersion: core.getVersion(),
          error: 'Updater is not initialized',
        };
      }
      return deps.updater.downloadUpdate();
    },

    async installUpdate(): Promise<InstallUpdateResult> {
      if (!deps.updater) {
        return { ok: false, error: 'Updater is not initialized' };
      }
      return deps.updater.installUpdate();
    },
  };
}

/**
 * Registers all IPC handlers on Electron's `ipcMain`.
 */
export function registerIpcHandlers(
  ipcMain: Pick<IpcMain, 'handle' | 'removeHandler'>,
  handlers: DesktopIpcHandlers,
  validateSender: (event: IpcMainInvokeEvent) => boolean = () => false,
): void {
  const registry = ipcMain;
  ipcMain = {
    removeHandler: (channel) => registry.removeHandler(channel),
    handle: (channel, listener) => registry.handle(channel, (event, ...args) => {
      if (!validateSender(event)) throw new Error('Blocked IPC request from untrusted sender');
      return listener(event, ...args);
    }),
  };
  for (const channel of Object.values(IPC_CHANNELS)) {
    ipcMain.removeHandler(channel);
  }

  ipcMain.handle(IPC_CHANNELS.GET_HEALTH, () => handlers.getHealth());

  ipcMain.handle(IPC_CHANNELS.GET_PROFILES, () => handlers.getProfiles());
  ipcMain.handle(IPC_CHANNELS.SAVE_PROFILE, (_e, input: SaveProfileInput) => handlers.saveProfile(input));
  ipcMain.handle(IPC_CHANNELS.DELETE_PROFILE, (_e, name: string) => handlers.deleteProfile(name));
  ipcMain.handle(IPC_CHANNELS.ACTIVATE_PROFILE, (_e, name: string) => handlers.activateProfile(name));
  ipcMain.handle(IPC_CHANNELS.TEST_PROFILE, (_e, input: TestProfileInput) => handlers.testProfile(input));
  ipcMain.handle(IPC_CHANNELS.UPDATE_CONFIG, (_e, input: UpdateConfigInput) => handlers.updateConfig(input));

  ipcMain.handle(IPC_CHANNELS.GET_METHODS, () => handlers.getMethods());
  ipcMain.handle(IPC_CHANNELS.CALL_POLYGON, (_e, method: string, options?: CallPolygonOptions) =>
    handlers.callPolygon(method, options),
  );
  ipcMain.handle(IPC_CHANNELS.UPLOAD_POLYGON, (_e, method: string, payload: UploadPolygonPayload) =>
    handlers.uploadPolygon(method, payload),
  );
  ipcMain.handle(IPC_CHANNELS.DOWNLOAD_POLYGON, (_e, method: string, payload?: DownloadPolygonPayload) =>
    handlers.downloadPolygon(method, payload),
  );
  ipcMain.handle(IPC_CHANNELS.PREFETCH_PROBLEM, (_e, payload: PrefetchProblemPayload) =>
    handlers.prefetchProblem(payload),
  );

  ipcMain.handle(IPC_CHANNELS.GET_WORKSPACE, (_e, dir?: string, view?: 'mcp-history') =>
    view === 'mcp-history' ? handlers.getWorkspace(dir, view) : handlers.getWorkspace(dir),
  );
  ipcMain.handle(IPC_CHANNELS.INIT_WORKSPACE, (_e, opts?: Record<string, unknown>) =>
    handlers.initWorkspace(opts),
  );
  ipcMain.handle(IPC_CHANNELS.SAVE_WORKSPACE, (_e, payload: SaveWorkspacePayload) =>
    handlers.saveWorkspace(payload),
  );
  ipcMain.handle(IPC_CHANNELS.SAVE_WORKSPACE_RESOURCE, (_e, payload: SaveWorkspaceResourcePayload) =>
    handlers.saveWorkspaceResource(payload),
  );
  ipcMain.handle(IPC_CHANNELS.PULL_WORKSPACE, (_e, payload: PullWorkspacePayload) =>
    handlers.pullWorkspace(payload),
  );
  ipcMain.handle(IPC_CHANNELS.PUSH_WORKSPACE, (_e, payload: PushWorkspacePayload) =>
    handlers.pushWorkspace(payload),
  );
  ipcMain.handle(IPC_CHANNELS.PUBLISH_WORKSPACE, (_e, payload: PublishWorkspacePayload) =>
    handlers.publishWorkspace(payload),
  );

  ipcMain.handle(IPC_CHANNELS.PICK_FOLDER, (_e, defaultPath?: string) => handlers.pickFolder(defaultPath));
  ipcMain.handle(IPC_CHANNELS.PICK_FILE, (_e, options?: PickFileOptions) => handlers.pickFile(options));
  ipcMain.handle(IPC_CHANNELS.SAVE_FILE, (_e, options: SaveFileOptions) => handlers.saveFile(options));
  ipcMain.handle(IPC_CHANNELS.OPEN_PATH, (_e, targetPath: string) => handlers.openPath(targetPath));
  ipcMain.handle(IPC_CHANNELS.OPEN_EXTERNAL, (_e, url: string) => handlers.openExternal(url));
  ipcMain.handle(IPC_CHANNELS.SET_NATIVE_THEME, (_e, theme: NativeThemeMode) =>
    handlers.setNativeTheme(theme),
  );

  ipcMain.handle(IPC_CHANNELS.UPDATER_GET_STATE, () => handlers.getUpdateState());
  ipcMain.handle(IPC_CHANNELS.UPDATER_CHECK, () => handlers.checkForUpdates());
  ipcMain.handle(IPC_CHANNELS.UPDATER_DOWNLOAD, () => handlers.downloadUpdate());
  ipcMain.handle(IPC_CHANNELS.UPDATER_INSTALL, () => handlers.installUpdate());
}
