import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { parseCliArgs } from '../src/args.js';
import {
  IPC_CHANNELS,
  MENU_ACTION_CHANNEL,
  PREFETCH_PROGRESS_CHANNEL,
  UPDATER_STATE_CHANNEL,
  sanitizeResourceFilename,
  tryDecodeUtf8Text,
  validateExternalUrl,
  validateNativeThemeMode,
} from '../src/channels.js';
import { createIpcHandlers, registerIpcHandlers } from '../src/ipc.js';
import { buildApplicationMenuTemplate } from '../src/menu.js';
import type {
  CoreClientHandle,
  DesktopDialogApi,
  DesktopFsApi,
  DesktopNativeThemeApi,
  DesktopShellApi,
  MenuAction,
  PypCoreAdapter,
} from '../src/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function createMockHarness(overrides?: {
  core?: Partial<PypCoreAdapter>;
  client?: Partial<CoreClientHandle>;
  dialog?: Partial<DesktopDialogApi>;
  shell?: Partial<DesktopShellApi>;
  fs?: Partial<DesktopFsApi>;
  initialWorkspaceDir?: string;
}) {
  const client: CoreClientHandle = {
    callRaw: vi.fn(async (method: string, params?: Record<string, unknown>) => ({
      kind: 'json' as const,
      data: { method, params },
      contentType: 'application/json',
    })),
    problemsList: vi.fn(async () => [{ id: 101, name: 'sum-ab' }, { id: 102, name: 'tree-dp' }]),
    ...overrides?.client,
  };

  const profiles = new Map([
    [
      'default',
      {
        name: 'default',
        apiKey: 'KEY123',
        apiUrl: 'https://polygon.codeforces.com/api',
        secretMasked: 'SEC***89',
      },
    ],
  ]);
  let activeProfile: string | null = 'default';
  let defaultLang = 'vi';
  let storedWorkspaceDir: string | undefined = undefined;

  const core: PypCoreAdapter = {
    getVersion: vi.fn(() => '1.0.0'),
    getMethods: vi.fn(() => [
      { method: 'problems.list', category: 'problems', responseType: 'json', description: 'List problems' },
      { method: 'problem.package', category: 'packages', responseType: 'binary', description: 'Download package' },
    ]),
    getProfilesState: vi.fn(async () => ({
      active: activeProfile,
      defaultLang,
      workspaceDir: storedWorkspaceDir,
      profiles: Array.from(profiles.values()),
    })),
    saveProfile: vi.fn(async (input) => {
      const summary = {
        name: input.name,
        apiKey: input.apiKey,
        apiUrl: input.apiUrl || 'https://polygon.codeforces.com/api',
        secretMasked: input.apiSecret ? `${input.apiSecret.slice(0, 2)}***` : 'SEC***89',
      };
      profiles.set(input.name, summary);
      if (input.setActive || !activeProfile) {
        activeProfile = input.name;
      }
      return { active: activeProfile, profile: summary };
    }),
    deleteProfile: vi.fn(async (name) => {
      profiles.delete(name);
      if (activeProfile === name) {
        activeProfile = profiles.keys().next().value ?? null;
      }
      return { active: activeProfile };
    }),
    activateProfile: vi.fn(async (name) => {
      if (!profiles.has(name)) {
        throw new Error(`Profile "${name}" not found`);
      }
      activeProfile = name;
      return { active: name };
    }),
    updateConfig: vi.fn(async (input) => {
      if (input.defaultLang) defaultLang = input.defaultLang;
      if (input.workspaceDir) storedWorkspaceDir = input.workspaceDir;
      return { defaultLang, workspaceDir: storedWorkspaceDir };
    }),
    createClient: vi.fn(async () => client),
    workspaceExists: vi.fn(async () => true),
    loadWorkspace: vi.fn(async (dir) => ({ name: 'a-plus-b', dir, info: { timeLimit: 1000, memoryLimit: 256 } })),
    initWorkspace: vi.fn(async (dir, opts) => ({
      name: (opts?.name as string) || 'new-problem',
      dir,
      statements: { vi: { name: 'Bài toán mới' } },
    })),
    saveWorkspace: vi.fn(async (_dir, project) => project),
    pullWorkspace: vi.fn(async (_client, problemId, dir) => ({ problemId, dir, statements: { en: { name: 'Pulled' } } })),
    pushWorkspace: vi.fn(async () => ({
      ok: true,
      steps: [{ section: 'info', ok: true }, { section: 'statements', ok: true }],
    })),
    publishWorkspace: vi.fn(async () => ({ ok: true, problemId: 123, created: true, steps: [] })),
    ...overrides?.core,
  };

  const dialog: DesktopDialogApi = {
    showOpenDialog: vi.fn(async () => ({ canceled: false, filePaths: ['/mock/picked/folder'] })),
    showSaveDialog: vi.fn(async () => ({ canceled: false, filePath: '/mock/saved/output.zip' })),
    ...overrides?.dialog,
  };

  const shell: DesktopShellApi = {
    openPath: vi.fn(async () => ''),
    openExternal: vi.fn(async () => undefined),
    ...overrides?.shell,
  };

  const nativeTheme: DesktopNativeThemeApi = {
    setTheme: vi.fn(),
  };

  const files = new Map<string, Buffer>();
  const fsApi: DesktopFsApi = {
    stat: vi.fn(async () => ({ isDirectory: () => true, isFile: () => false, size: 0 })),
    mkdir: vi.fn(async () => undefined),
    readFile: vi.fn(async (filePath: string) => {
      const existing = files.get(filePath);
      if (existing) return existing;
      return Buffer.from('hello Tiếng Việt 你好', 'utf8');
    }),
    writeFile: vi.fn(async (filePath: string, data: Buffer) => {
      files.set(filePath, Buffer.from(data));
    }),
    ...overrides?.fs,
  };

  const onLanguageChanged = vi.fn();
  const onWorkspaceDirChanged = vi.fn();
  const onPrefetchProgress = vi.fn();

  const handlers = createIpcHandlers({
    core,
    dialog,
    shell,
    nativeTheme,
    fs: fsApi,
    initialWorkspaceDir: overrides?.initialWorkspaceDir ?? path.resolve('/tmp/pyp-workspace'),
    onLanguageChanged,
    onWorkspaceDirChanged,
    onPrefetchProgress,
  });

  return {
    handlers,
    core,
    client,
    dialog,
    shell,
    nativeTheme,
    fsApi,
    files,
    onLanguageChanged,
    onWorkspaceDirChanged,
    onPrefetchProgress,
  };
}

describe('@pyp/desktop IPC handlers', () => {
  it('returns desktop health with activeProfile, version, workspaceDir, and isDesktop: true', async () => {
    const { handlers } = createMockHarness();
    const health = await handlers.getHealth();
    expect(health).toEqual({
      ok: true,
      version: '1.0.0',
      activeProfile: 'default',
      workspaceDir: path.resolve('/tmp/pyp-workspace'),
      isDesktop: true,
    });
  });

  it('handles full profile lifecycle: getProfiles, saveProfile, activateProfile, deleteProfile', async () => {
    const { handlers } = createMockHarness();

    const initial = await handlers.getProfiles();
    expect(initial.active).toBe('default');
    expect(initial.defaultLang).toBe('vi');
    expect(initial.profiles).toHaveLength(1);

    const saved = await handlers.saveProfile({
      name: 'contest',
      apiKey: 'CONTEST_KEY',
      apiSecret: 'CONTEST_SECRET',
      setActive: true,
    });
    expect(saved.ok).toBe(true);
    expect(saved.active).toBe('contest');
    expect(saved.profile.name).toBe('contest');

    const activated = await handlers.activateProfile('default');
    expect(activated).toEqual({ ok: true, active: 'default' });

    const deleted = await handlers.deleteProfile('contest');
    expect(deleted).toEqual({ ok: true, active: 'default' });
  });

  it('validates saveProfile required fields', async () => {
    const { handlers } = createMockHarness();
    await expect(handlers.saveProfile({ name: '   ', apiKey: 'K' })).rejects.toThrow(/Profile name/i);
    await expect(handlers.saveProfile({ name: 'p1', apiKey: '' })).rejects.toThrow(/API key/i);
  });

  it('tests profile credentials cleanly and returns structured error on failure', async () => {
    const { handlers, core } = createMockHarness();
    const ok = await handlers.testProfile({ name: 'default' });
    expect(ok).toEqual({ ok: true, problemCount: 2 });

    vi.mocked(core.createClient).mockRejectedValueOnce(new Error('Invalid apiSig'));
    const failed = await handlers.testProfile({ apiKey: 'bad', apiSecret: 'bad' });
    expect(failed).toEqual({ ok: false, error: 'Invalid apiSig' });
  });

  it('updates config defaultLang and workspaceDir and notifies callbacks', async () => {
    const { handlers, onLanguageChanged, onWorkspaceDirChanged } = createMockHarness();
    const res = await handlers.updateConfig({
      defaultLang: 'ja',
      workspaceDir: '/tmp/another-problem',
    });

    expect(res).toEqual({
      ok: true,
      defaultLang: 'ja',
      workspaceDir: path.resolve('/tmp/another-problem'),
    });
    expect(onLanguageChanged).toHaveBeenCalledWith('ja');
    expect(onWorkspaceDirChanged).toHaveBeenCalledWith(path.resolve('/tmp/another-problem'));
    expect(handlers.getWorkspaceDir()).toBe(path.resolve('/tmp/another-problem'));
  });

  it('returns Polygon catalog methods and handles JSON, text, binary, and FAILED callPolygon responses', async () => {
    const { handlers, client } = createMockHarness();

    const methods = await handlers.getMethods();
    expect(methods).toHaveLength(2);

    // JSON response + strips null/undefined params
    const jsonRes = await handlers.callPolygon('problems.list', {
      profile: 'default',
      params: { showDeleted: false, owner: undefined, name: null },
    });
    expect(jsonRes.status).toBe('OK');
    expect(jsonRes.result).toEqual({
      method: 'problems.list',
      params: { showDeleted: false },
    });

    // Plain text response (e.g. problem.viewFile)
    vi.mocked(client.callRaw).mockResolvedValueOnce({
      kind: 'text',
      text: '#include <bits/stdc++.h>\n',
      contentType: 'text/plain',
    });
    const textRes = await handlers.callPolygon('problem.viewFile', { params: { problemId: 1, type: 'source', name: 'gen.cpp' } });
    expect(textRes).toEqual({
      status: 'OK',
      result: '#include <bits/stdc++.h>\n',
      contentType: 'text/plain',
    });

    // Binary response (e.g. problem.package)
    const zipBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
    vi.mocked(client.callRaw).mockResolvedValueOnce({
      kind: 'binary',
      buffer: zipBytes,
      contentType: 'application/zip',
    });
    const binRes = await handlers.callPolygon('problem.package', { params: { problemId: 1, packageId: 5 } });
    expect(binRes).toEqual({
      status: 'OK',
      resultBase64: zipBytes.toString('base64'),
      contentType: 'application/zip',
    });

    // Polygon API error
    const apiErr = Object.assign(new Error('Permission denied'), { comment: 'problemId: Access denied' });
    vi.mocked(client.callRaw).mockRejectedValueOnce(apiErr);
    const errRes = await handlers.callPolygon('problem.info', { params: { problemId: 999 } });
    expect(errRes).toEqual({
      status: 'FAILED',
      comment: 'problemId: Access denied',
      error: 'Permission denied',
    });
  });

  it('uploads files via uploadPolygon with decoded base64 buffer and smart default fileField', async () => {
    const { handlers, client } = createMockHarness();
    const content = Buffer.from('print("xin chào")', 'utf8');

    const res = await handlers.uploadPolygon('problem.saveSolution', {
      profile: 'default',
      params: { problemId: 42, name: 'sol.py', tag: 'MA' },
      fileName: 'sol.py',
      fileBase64: content.toString('base64'),
      mimeType: 'text/x-python',
    });

    expect(res.status).toBe('OK');
    expect(client.callRaw).toHaveBeenCalledWith(
      'problem.saveSolution',
      { problemId: 42, name: 'sol.py', tag: 'MA' },
      {
        fileField: 'file',
        fileName: 'sol.py',
        fileBuffer: content,
        mimeType: 'text/x-python',
      },
    );

    // problem.saveTest defaults fileField to 'testInput'
    await handlers.uploadPolygon('problem.saveTest', {
      params: { problemId: 42, testset: 'tests', testIndex: 1 },
      fileName: '01.in',
      fileBase64: Buffer.from('1 2\n').toString('base64'),
    });
    expect(client.callRaw).toHaveBeenLastCalledWith(
      'problem.saveTest',
      { problemId: 42, testset: 'tests', testIndex: 1 },
      expect.objectContaining({ fileField: 'testInput' }),
    );
  });

  it('downloads Polygon binary/text assets directly via native OS Save As dialog', async () => {
    const payloadBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    const { handlers, client, dialog, files } = createMockHarness();
    vi.mocked(client.callRaw).mockResolvedValueOnce({
      kind: 'binary',
      buffer: payloadBytes,
      contentType: 'application/zip',
    });

    const saved = await handlers.downloadPolygon('problem.package', {
      params: { problemId: 77, packageId: 3 },
      suggestedName: 'pkg-77.zip',
    });
    expect(saved).toEqual({ ok: true, savedPath: '/mock/saved/output.zip' });
    expect(files.get('/mock/saved/output.zip')).toEqual(payloadBytes);

    // Canceled dialog
    vi.mocked(client.callRaw).mockResolvedValueOnce({ kind: 'text', text: '1 2\n' });
    vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({ canceled: true });
    const canceled = await handlers.downloadPolygon('problem.testInput', {
      params: { problemId: 77, testset: 'tests', testIndex: 1 },
    });
    expect(canceled).toEqual({ ok: false, canceled: true });
  });

  it('handles local workspace operations: get, init, save, saveResource, pull, push', async () => {
    const { handlers, core, files } = createMockHarness();

    const ws = await handlers.getWorkspace();
    expect(ws.exists).toBe(true);
    expect(ws.project).toMatchObject({ name: 'a-plus-b' });

    vi.mocked(core.workspaceExists).mockResolvedValueOnce(false);
    const missing = await handlers.getWorkspace('/tmp/empty-dir');
    expect(missing).toEqual({ exists: false, dir: path.resolve('/tmp/empty-dir') });

    const inited = await handlers.initWorkspace({ dir: '/tmp/new-prob', name: 'hello-world', languages: ['vi', 'en'] });
    expect(inited.ok).toBe(true);
    expect(inited.exists).toBe(true);
    expect(inited.dir).toBe(path.resolve('/tmp/new-prob'));

    const saved = await handlers.saveWorkspace({ project: { name: 'hello-world', info: { timeLimit: 2000 } } });
    expect(saved.ok).toBe(true);
    expect(saved.project).toEqual({ name: 'hello-world', info: { timeLimit: 2000 } });

    const imgBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    const resSaved = await handlers.saveWorkspaceResource({
      name: 'diagram.png',
      fileBase64: imgBytes.toString('base64'),
    });
    expect(resSaved.ok).toBe(true);
    expect(resSaved.name).toBe('diagram.png');
    expect(resSaved.size).toBe(4);
    expect(files.get(resSaved.path)).toEqual(imgBytes);

    // Blocks path traversal in saveWorkspaceResource
    await expect(
      handlers.saveWorkspaceResource({
        name: '../../evil.txt',
        fileBase64: Buffer.from('nope').toString('base64'),
      }),
    ).rejects.toThrow(/traversal|Invalid resource filename|path separators/i);

    const pulled = await handlers.pullWorkspace({ problemId: 12345, includeTests: true });
    expect(pulled.ok).toBe(true);
    expect(pulled.project).toMatchObject({ problemId: 12345 });

    const pushed = await handlers.pushWorkspace({
      problemId: 12345,
      sections: ['info', 'statements'],
      languages: ['vi', 'en'],
      commit: true,
      commitMessage: 'Update statement',
    });
    expect(pushed.ok).toBe(true);
    expect(pushed.steps).toHaveLength(2);
  });

  it('handles native OS features: pickFolder, pickFile, saveFile, openPath, openExternal', async () => {
    const { handlers, dialog, shell, fsApi, files } = createMockHarness();

    const folder = await handlers.pickFolder();
    expect(folder).toBe(path.resolve('/mock/picked/folder'));

    vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: true, filePaths: [] });
    expect(await handlers.pickFolder()).toBeNull();

    // pickFile text file -> includes text + base64
    vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({
      canceled: false,
      filePaths: ['/tmp/statement.tex'],
    });
    const pickedText = await handlers.pickFile({ title: 'Pick LaTeX' });
    expect(pickedText).toMatchObject({
      path: path.resolve('/tmp/statement.tex'),
      name: 'statement.tex',
      text: 'hello Tiếng Việt 你好',
    });
    expect(Buffer.from(pickedText!.base64, 'base64').toString('utf8')).toBe('hello Tiếng Việt 你好');

    // pickFile binary file (with NUL byte) -> omits text field
    vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({
      canceled: false,
      filePaths: ['/tmp/img.png'],
    });
    vi.mocked(fsApi.readFile).mockResolvedValueOnce(Buffer.from([0x89, 0x50, 0x00, 0x47]));
    const pickedBin = await handlers.pickFile();
    expect(pickedBin?.text).toBeUndefined();
    expect(pickedBin?.name).toBe('img.png');

    // saveFile
    const saved = await handlers.saveFile({
      defaultName: 'export.json',
      dataBase64: Buffer.from('{"ok":true}').toString('base64'),
    });
    expect(saved).toEqual({ savedPath: '/mock/saved/output.zip', canceled: false });
    expect(files.get('/mock/saved/output.zip')?.toString('utf8')).toBe('{"ok":true}');

    // openPath
    await handlers.openPath('/tmp/my-workspace');
    expect(shell.openPath).toHaveBeenCalledWith(path.resolve('/tmp/my-workspace'));

    vi.mocked(shell.openPath).mockResolvedValueOnce('No such directory');
    await expect(handlers.openPath('/does/not/exist')).rejects.toThrow(/No such directory/);

    // openExternal security: allows http/https, blocks unsafe schemes
    await handlers.openExternal('https://polygon.codeforces.com/docs/api');
    expect(shell.openExternal).toHaveBeenCalledWith('https://polygon.codeforces.com/docs/api');

    await expect(handlers.openExternal('file:///C:/Windows/System32/calc.exe')).rejects.toThrow(/Blocked unsafe URL protocol/i);
    await expect(handlers.openExternal('javascript:alert(1)')).rejects.toThrow(/Blocked unsafe URL protocol/i);
  });

  it('publishes with push-compatible options, optional create/ID, and full core result', async () => {
    const { handlers, core, client } = createMockHarness();
    const options = {
      sections: ['info', 'statements'], languages: ['vi'], commit: true,
      commitMessage: 'Publish statement', minorChanges: false,
    };
    const result = { ok: false, problemId: 123, created: true, steps: [{ status: 'error' }] };
    vi.mocked(core.publishWorkspace).mockResolvedValueOnce(result);
    expect(await handlers.publishWorkspace({ dir: 'draft', profile: 'default', create: true, ...options })).toEqual(result);
    expect(core.createClient).toHaveBeenLastCalledWith({ profile: 'default' });
    expect(core.publishWorkspace).toHaveBeenLastCalledWith(client, path.resolve('/tmp/pyp-workspace/draft'), {
      ...options, create: true, problemId: undefined,
    });
    await handlers.publishWorkspace({ problemId: 789, create: false });
    expect(core.publishWorkspace).toHaveBeenLastCalledWith(client, handlers.getWorkspaceDir(), expect.objectContaining({
      problemId: 789, create: false,
    }));
    await handlers.publishWorkspace({});
    expect(core.publishWorkspace).toHaveBeenLastCalledWith(client, handlers.getWorkspaceDir(), expect.objectContaining({
      problemId: undefined, create: undefined,
    }));
    expect(core.pushWorkspace).not.toHaveBeenCalled();
  });

  it.each([
    null, { problemId: 0 }, { problemId: -1 }, { problemId: 1.5 },
    { problemId: Number.MAX_SAFE_INTEGER + 1 }, { problemId: [1] },
    { create: 'true' }, { create: true, problemId: 123 }, { dir: 'https://attacker.example' },
  ])('rejects invalid publish payload before Polygon calls: %j', async (payload) => {
    const { handlers, core } = createMockHarness();
    await expect(handlers.publishWorkspace(payload as never)).rejects.toThrow();
    expect(core.createClient).not.toHaveBeenCalled();
    expect(core.publishWorkspace).not.toHaveBeenCalled();
  });

  it('rejects stale explicit profiles for push and publish without falling back', async () => {
    const { handlers, core } = createMockHarness({ core: {
      createClient: vi.fn(async () => { throw new Error('Polygon profile "deleted" not found'); }),
    } });
    await expect(handlers.pushWorkspace({ profile: 'deleted', problemId: 123 })).rejects.toThrow(/not found/);
    await expect(handlers.publishWorkspace({ profile: 'deleted', create: true })).rejects.toThrow(/not found/);
    expect(core.createClient).toHaveBeenNthCalledWith(1, { profile: 'deleted' });
    expect(core.createClient).toHaveBeenNthCalledWith(2, { profile: 'deleted' });
    expect(core.pushWorkspace).not.toHaveBeenCalled();
    expect(core.publishWorkspace).not.toHaveBeenCalled();
  });

  it('guards every registered channel, including publish, before invoking handlers', async () => {
    const { handlers, core } = createMockHarness();
    const registered = new Map<string, (...args: unknown[]) => unknown>();
    const ipcMain = {
      handle: (channel: string, listener: (...args: unknown[]) => unknown) => { registered.set(channel, listener); },
      removeHandler: (channel: string) => { registered.delete(channel); },
    };
    registerIpcHandlers(ipcMain, handlers);
    for (const listener of registered.values()) {
      expect(() => listener({})).toThrow(/untrusted sender/);
    }
    const trusted = {};
    registerIpcHandlers(ipcMain, handlers, (event) => event === trusted);
    expect(() => registered.get(IPC_CHANNELS.PUBLISH_WORKSPACE)!({}, { create: true })).toThrow(/untrusted sender/);
    await registered.get(IPC_CHANNELS.PUBLISH_WORKSPACE)!(trusted, { create: true });
    expect(core.publishWorkspace).toHaveBeenCalledTimes(1);
  });

  it('blocks workspace resource directory and destination symlink escapes', async () => {
    const root = path.resolve('/tmp/pyp-workspace');
    const realpath = vi.fn(async (value: string) => value === path.join(root, 'resources') ? path.resolve('/outside') : value);
    const { handlers, fsApi } = createMockHarness({ fs: { realpath } });
    const payload = { name: 'sample.png', fileBase64: 'eA==' };
    await expect(handlers.saveWorkspaceResource(payload)).rejects.toThrow(/escapes workspace/);
    expect(fsApi.writeFile).not.toHaveBeenCalled();
    realpath.mockImplementation(async (value: string) => value.endsWith('sample.png') ? path.resolve('/outside/sample.png') : value);
    await expect(handlers.saveWorkspaceResource(payload)).rejects.toThrow(/escapes workspace/);
    expect(fsApi.writeFile).not.toHaveBeenCalled();
  });

  it('syncs native OS theme via setNativeTheme and rejects invalid modes', async () => {
    const { handlers, nativeTheme } = createMockHarness();
    await handlers.setNativeTheme('dark');
    await handlers.setNativeTheme('light');
    await handlers.setNativeTheme('system');
    expect(nativeTheme.setTheme).toHaveBeenNthCalledWith(1, 'dark');
    expect(nativeTheme.setTheme).toHaveBeenNthCalledWith(2, 'light');
    expect(nativeTheme.setTheme).toHaveBeenNthCalledWith(3, 'system');

    await expect(handlers.setNativeTheme('neon' as 'dark')).rejects.toThrow(/Invalid native theme mode/i);
  });

  it('registers every IPC_CHANNELS entry cleanly on ipcMain', () => {
    const { handlers } = createMockHarness();
    const registered = new Map<string, (...args: unknown[]) => unknown>();
    const fakeIpcMain = {
      handle: vi.fn((channel: string, listener: (...args: unknown[]) => unknown) => {
        registered.set(channel, listener);
      }),
      removeHandler: vi.fn((channel: string) => {
        registered.delete(channel);
      }),
    };

    registerIpcHandlers(fakeIpcMain, handlers);
    const expectedChannels = Object.values(IPC_CHANNELS);
    expect(registered.size).toBe(expectedChannels.length);
    for (const ch of expectedChannels) {
      expect(registered.has(ch)).toBe(true);
    }
  });

  it('keeps preload.cts IPC channel literals 100% in sync with channels.ts', async () => {
    const preloadSrc = await fs.readFile(path.resolve(__dirname, '../src/preload.cts'), 'utf8');
    for (const channel of Object.values(IPC_CHANNELS)) {
      expect(preloadSrc).toContain(`'${channel}'`);
    }
    expect(preloadSrc).toContain(`'${MENU_ACTION_CHANNEL}'`);
    expect(preloadSrc).toContain(`'${UPDATER_STATE_CHANNEL}'`);
    expect(preloadSrc).toContain(`'${PREFETCH_PROGRESS_CHANNEL}'`);
  });

  it('prefetches all 16 endpoints + missing sample testInput/testAnswer via sliding-window concurrency pool', async () => {
    let activeCalls = 0;
    let peakConcurrency = 0;
    const calledMethods: string[] = [];

    const { handlers, onPrefetchProgress } = createMockHarness({
      client: {
        callRaw: vi.fn(async (method: string, params?: Record<string, unknown>) => {
          calledMethods.push(method);
          activeCalls++;
          peakConcurrency = Math.max(peakConcurrency, activeCalls);
          await new Promise((r) => setTimeout(r, 8));
          activeCalls--;

          switch (method) {
            case 'problem.info':
              return { kind: 'json' as const, data: { timeLimit: 2000, memoryLimit: 256, interactive: false } };
            case 'problem.statements':
              return { kind: 'json' as const, data: { vietnamese: { name: 'Bài A', legend: 'Cho $n$' } } };
            case 'problem.statementResources':
              return { kind: 'json' as const, data: [{ name: 'fig.png', length: 120 }] };
            case 'problem.tests':
              return {
                kind: 'json' as const,
                data: [
                  // Sample 1: manual with inline input, missing output -> should only fetch testAnswer
                  { index: 1, manual: true, input: '2 3\n', useInStatements: true },
                  // Sample 2: generated, missing both input & output -> should fetch testInput & testAnswer
                  { index: 2, manual: false, useInStatements: true },
                  // Sample 3: both inline -> zero extra fetches
                  {
                    index: 3,
                    manual: true,
                    useInStatements: true,
                    inputForStatement: '10 20\n',
                    outputForStatement: '30\n',
                  },
                  // Non-sample -> ignored for sampleTests
                  { index: 4, manual: false, useInStatements: false },
                ],
              };
            case 'problem.testInput':
              return { kind: 'text' as const, text: `input-${params?.testIndex}\n` };
            case 'problem.testAnswer':
              return { kind: 'text' as const, text: `answer-${params?.testIndex}\n` };
            case 'problem.script':
              return { kind: 'text' as const, text: 'gen 1 > 2\n' };
            case 'problem.viewGeneralDescription':
              return { kind: 'text' as const, text: 'General desc' };
            case 'problem.viewGeneralTutorial':
              return { kind: 'text' as const, text: 'General tut' };
            case 'problem.viewTags':
              return { kind: 'json' as const, data: ['dp', 'graphs'] };
            case 'problem.files':
              return { kind: 'json' as const, data: { sourceFiles: [], resourceFiles: [], auxFiles: [] } };
            case 'problem.solutions':
              return { kind: 'json' as const, data: [{ name: 'main.cpp', tag: 'MA' }] };
            case 'problem.checker':
              return { kind: 'text' as const, text: 'std::ncmp.cpp' };
            case 'problem.validator':
              return { kind: 'text' as const, text: 'val.cpp' };
            case 'problem.validatorTests':
              return { kind: 'json' as const, data: [] };
            case 'problem.interactor':
              return { kind: 'text' as const, text: '' };
            case 'problem.viewTestGroup':
              throw new Error('Groups are not enabled');
            case 'problem.packages':
              return { kind: 'json' as const, data: [{ id: 1, state: 'READY' }] };
            default:
              return { kind: 'json' as const, data: {} };
          }
        }),
      },
    });

    const bundle = await handlers.prefetchProblem({ problemId: 500, concurrency: 6 });

    expect(bundle.problemId).toBe(500);
    expect(typeof bundle.loadedAt).toBe('number');
    expect(bundle.info).toEqual({ timeLimit: 2000, memoryLimit: 256, interactive: false });
    expect(bundle.statements).toEqual({ vietnamese: { name: 'Bài A', legend: 'Cho $n$' } });
    expect(bundle.tags).toEqual(['dp', 'graphs']);
    expect(bundle.checker).toBe('std::ncmp.cpp');
    expect(bundle.packages).toEqual([{ id: 1, state: 'READY' }]);
    // Optional endpoint failure tolerated cleanly without breaking bundle
    expect(bundle.testGroups).toBeUndefined();

    // Exact sampleTests resolution (inline + fetched testInput/testAnswer)
    expect(bundle.sampleTests).toEqual([
      { index: 1, input: '2 3\n', output: 'answer-1\n' },
      { index: 2, input: 'input-2\n', output: 'answer-2\n' },
      { index: 3, input: '10 20\n', output: '30\n' },
    ]);

    // 16 core endpoints + 3 missing sample fetches (test1 answer, test2 input, test2 answer) = 19 total calls
    expect(calledMethods).toHaveLength(19);
    expect(peakConcurrency).toBeGreaterThan(1);
    expect(peakConcurrency).toBeLessThanOrEqual(6);

    // Progress emitted at start & final completion (19/19)
    expect(onPrefetchProgress).toHaveBeenCalled();
    const lastProgress = onPrefetchProgress.mock.calls.at(-1)?.[0];
    expect(lastProgress).toEqual({ problemId: 500, loadedCount: 19, totalCount: 19 });
  });
});

describe('@pyp/desktop utilities & menu', () => {
  it('parses CLI arguments (--dir, -d, --dir=, --dev-url, --smoke-test, --capture-screenshots, env overrides)', () => {
    const args1 = parseCliArgs(
      ['.', '--dir', './my-prob', '--dev-url', 'http://localhost:5173', '--smoke-test', '--capture-screenshots', './shots'],
      {},
      '/work',
    );
    expect(args1).toEqual({
      workspaceDir: path.resolve('/work', './my-prob'),
      devUrl: 'http://localhost:5173',
      smokeTest: true,
      captureScreenshotsDir: path.resolve('/work', './shots'),
    });

    const args2 = parseCliArgs(
      ['--dir=/abs/path', '--capture-screenshots=/abs/shots'],
      { PYP_DEV_URL: 'http://127.0.0.1:5173' },
      '/work',
    );
    expect(args2).toEqual({
      workspaceDir: path.resolve('/work', '/abs/path'),
      devUrl: 'http://127.0.0.1:5173',
      smokeTest: false,
      captureScreenshotsDir: path.resolve('/work', '/abs/shots'),
    });

    const args3 = parseCliArgs([], { PYP_WORKSPACE_DIR: './from-env', PYP_SMOKE_TEST: '1' }, '/work');
    expect(args3).toEqual({
      workspaceDir: path.resolve('/work', './from-env'),
      devUrl: undefined,
      smokeTest: true,
      captureScreenshotsDir: undefined,
    });
  });

  it('validates external URLs, resource filenames, native theme modes, and UTF-8 detection helpers', () => {
    expect(validateExternalUrl('https://codeforces.com')).toBe('https://codeforces.com/');
    expect(() => validateExternalUrl('cmd://evil')).toThrow(/Blocked unsafe URL/);
    expect(sanitizeResourceFilename('figure_1.png')).toBe('figure_1.png');
    expect(() => sanitizeResourceFilename('../secret.key')).toThrow();
    expect(validateNativeThemeMode('dark')).toBe('dark');
    expect(validateNativeThemeMode('light')).toBe('light');
    expect(validateNativeThemeMode('system')).toBe('system');
    expect(() => validateNativeThemeMode('blue')).toThrow(/Invalid native theme mode/);
    expect(tryDecodeUtf8Text(Buffer.from('Hello UTF-8', 'utf8'))).toBe('Hello UTF-8');
    expect(tryDecodeUtf8Text(Buffer.from([0x01, 0x00, 0x02]))).toBeUndefined();
  });

  it('builds localized native OS menus and triggers every MenuAction callback', () => {
    const actions: Array<[MenuAction, unknown]> = [];
    const externals: string[] = [];

    const template = buildApplicationMenuTemplate({
      currentLang: 'vi',
      platform: 'win32',
      appVersion: '1.0.0',
      onAction: (action, payload) => actions.push([action, payload]),
      onOpenExternal: (url) => externals.push(url),
    });

    // File, Edit, View, Language, Help on Windows
    expect(template).toHaveLength(5);

    // Trigger all click handlers in File, View, Language, Help
    for (const top of template) {
      const submenu = Array.isArray(top.submenu) ? top.submenu : [];
      for (const item of submenu) {
        if (typeof item.click === 'function') {
          (item.click as () => void)();
        }
      }
    }

    const actionNames = actions.map(([a]) => a);
    expect(actionNames).toContain('open-workspace');
    expect(actionNames).toContain('new-problem');
    expect(actionNames).toContain('save-workspace');
    expect(actionNames).toContain('pull-polygon');
    expect(actionNames).toContain('push-polygon');
    expect(actionNames).toContain('open-settings');
    expect(actionNames).toContain('toggle-theme');
    expect(actionNames).toContain('check-updates');
    expect(actions).toContainEqual(['set-language', 'vi']);
    expect(actions).toContainEqual(['set-language', 'en']);
    expect(actions).toContainEqual(['set-language', 'zh']);
    expect(actions).toContainEqual(['set-language', 'ja']);
    expect(actions).toContainEqual(['set-language', 'ru']);
    expect(externals).toContain('https://polygon.codeforces.com/docs/api');
  });
});
