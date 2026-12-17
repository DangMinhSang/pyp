import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PolygonClient } from '@pyp/core';
import { createCoreAdapter } from '../src/core-adapter.js';
import { createIpcHandlers } from '../src/ipc.js';
import type { DesktopDialogApi, DesktopShellApi } from '../src/types.js';

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('@pyp/desktop <-> @pyp/core real adapter integration', () => {
  it('loads all 80 official Polygon API methods and persists profiles + config cleanly', async () => {
    const tmp = await makeTempDir('pyp-desktop-cfg-');
    const configPath = path.join(tmp, 'config.json');
    const workspaceDir = path.join(tmp, 'problem-a-plus-b');

    const core = createCoreAdapter(configPath);
    const dialog: DesktopDialogApi = {
      showOpenDialog: vi.fn(async () => ({ canceled: true, filePaths: [] })),
      showSaveDialog: vi.fn(async () => ({ canceled: true })),
    };
    const shell: DesktopShellApi = {
      openPath: vi.fn(async () => ''),
      openExternal: vi.fn(async () => undefined),
    };

    const handlers = createIpcHandlers({
      core,
      dialog,
      shell,
      initialWorkspaceDir: workspaceDir,
    });

    // 1. All 80 official Polygon API methods exposed
    const methods = await handlers.getMethods();
    expect(methods.length).toBeGreaterThanOrEqual(80);

    // 2. Profile creation, secret preservation on edit, activation, deletion
    const saved = await handlers.saveProfile({
      name: 'main',
      apiKey: 'MY_TEST_KEY',
      apiSecret: 'MY_SUPER_SECRET_1234',
      setActive: true,
    });
    expect(saved.ok).toBe(true);
    expect(saved.active).toBe('main');
    expect(saved.profile.secretMasked).not.toContain('SUPER_SECRET');

    // Update apiUrl without resending apiSecret -> preserves existing secret
    const edited = await handlers.saveProfile({
      name: 'main',
      apiKey: 'MY_TEST_KEY',
      apiUrl: 'https://polygon.codeforces.com/api',
    });
    expect(edited.ok).toBe(true);
    expect(edited.profile.secretMasked).toBe(saved.profile.secretMasked);

    // Update language & workspaceDir in config
    const cfg = await handlers.updateConfig({ defaultLang: 'vi', workspaceDir });
    expect(cfg).toEqual({ ok: true, defaultLang: 'vi', workspaceDir });

    const health = await handlers.getHealth();
    expect(health).toMatchObject({
      ok: true,
      isDesktop: true,
      activeProfile: 'main',
      workspaceDir,
    });

    // 3. Real local multi-language workspace init, save, resource upload, reload
    expect((await handlers.getWorkspace(workspaceDir)).exists).toBe(false);

    const inited = await handlers.initWorkspace({
      dir: workspaceDir,
      name: 'Tong Hai So',
      languages: ['vi', 'en', 'zh'],
      timeLimit: 1500,
      memoryLimit: 256,
    });
    expect(inited.ok).toBe(true);
    expect(inited.exists).toBe(true);

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const res = await handlers.saveWorkspaceResource({
      dir: workspaceDir,
      name: 'sample.png',
      fileBase64: pngHeader.toString('base64'),
    });
    expect(res.ok).toBe(true);
    expect(res.size).toBe(8);

    const reloaded = await handlers.getWorkspace(workspaceDir);
    expect(reloaded.exists).toBe(true);
    const project = reloaded.project as {
      name: string;
      info: { timeLimit: number };
      statements: Record<string, { legend: string }>;
      resources: Array<{ name: string }>;
    };
    expect(project.name).toBe('Tong Hai So');
    expect(project.info.timeLimit).toBe(1500);
    expect(project.statements.vietnamese?.legend).toContain('số nguyên');
    expect(project.statements.chinese?.legend).toContain('整数');
    expect(project.resources.some((r) => r.name === 'sample.png')).toBe(true);
  });

  it('caches PolygonClient handles per profile and invalidates on profile mutation or config mtime change', async () => {
    const tmp = await makeTempDir('pyp-desktop-client-cache-');
    const configPath = path.join(tmp, 'config.json');
    const core = createCoreAdapter(configPath);

    await core.saveProfile({
      name: 'p1',
      apiKey: 'KEY_ONE',
      apiSecret: 'SECRET_ONE',
      setActive: true,
    });
    await core.saveProfile({
      name: 'p2',
      apiKey: 'KEY_TWO',
      apiSecret: 'SECRET_TWO',
      setActive: false,
    });

    // Repeated calls for same profile return the exact same cached client handle
    const c1a = await core.createClient();
    const c1b = await core.createClient();
    expect(c1a).toBe(c1b);

    const c2a = await core.createClient({ profile: 'p2' });
    const c2b = await core.createClient({ profile: 'p2' });
    expect(c2a).toBe(c2b);
    expect(c2a).not.toBe(c1a);

    // Profile activation invalidates cached client handles
    await core.activateProfile('p2');
    const cAfterActivate = await core.createClient();
    expect(cAfterActivate).not.toBe(c1a);

    // External config file mtime update also invalidates cached handles
    const bumpedTime = new Date(Date.now() + 5000);
    await fs.utimes(configPath, bumpedTime, bumpedTime);
    const cAfterMtime = await core.createClient();
    expect(cAfterMtime).not.toBe(cAfterActivate);
  });

  it('invalidates same-size same-mtime credential edits and rejects externally deleted profiles', async () => {
    const tmp = await makeTempDir('pyp-desktop-stale-profile-');
    const configPath = path.join(tmp, 'config.json');
    const core = createCoreAdapter(configPath);
    await core.saveProfile({ name: 'p1', apiKey: 'KEY_ONE', apiSecret: 'SECRET_ONE', setActive: true });
    await core.saveProfile({ name: 'p2', apiKey: 'KEY_TWO', apiSecret: 'SECRET_TWO' });
    const cached = await core.createClient({ profile: 'p1' });
    const stat = await fs.stat(configPath);
    const original = await fs.readFile(configPath, 'utf8');
    const changed = original.replace('KEY_ONE', 'KEY_NEW');
    expect(Buffer.byteLength(changed)).toBe(Buffer.byteLength(original));
    await fs.writeFile(configPath, changed);
    await fs.utimes(configPath, stat.atime, stat.mtime);
    expect(await core.createClient({ profile: 'p1' })).not.toBe(cached);
    const config = JSON.parse(changed);
    delete config.profiles.p1;
    config.activeProfile = 'p2';
    await fs.writeFile(configPath, JSON.stringify(config));
    await expect(core.createClient({ profile: 'p1' })).rejects.toThrow(/not found/);
    await expect(core.createClient({ profile: 'p2' })).resolves.toBeDefined();
  });

  it('separates default and explicit profile cache keys and refreshes environment credentials', async () => {
    const tmp = await makeTempDir('pyp-desktop-env-profile-');
    const core = createCoreAdapter(path.join(tmp, 'config.json'));
    await core.saveProfile({ name: '__default__', apiKey: 'STORED_KEY', apiSecret: 'STORED_SECRET', setActive: true });
    vi.stubEnv('POLYGON_API_KEY', 'ENV_KEY_ONE');
    vi.stubEnv('POLYGON_API_SECRET', 'ENV_SECRET');
    const automatic = await core.createClient();
    const explicit = await core.createClient({ profile: '__default__' });
    expect(explicit).not.toBe(automatic);
    expect(await core.createClient()).toBe(automatic);
    vi.stubEnv('POLYGON_API_KEY', 'ENV_KEY_TWO');
    expect(await core.createClient()).not.toBe(automatic);
    await core.deleteProfile('__default__');
    await expect(core.createClient({ profile: '__default__' })).rejects.toThrow(/not found/);
  });

  it('publishes through real core export, preserving created and persisted IDs without network', async () => {
    const tmp = await makeTempDir('pyp-desktop-real-publish-');
    const dir = path.join(tmp, 'workspace');
    const core = createCoreAdapter(path.join(tmp, 'config.json'));
    await core.saveProfile({ name: 'p1', apiKey: 'KEY', apiSecret: 'SECRET', setActive: true });
    const project = await core.initWorkspace(dir, { name: 'Starter', checker: 'integers', includeLibraries: false }) as { checker: string };
    expect(project.checker).toBe('std::ncmp.cpp');
    await expect(fs.stat(path.join(dir, 'testlib.h'))).rejects.toThrow();
    const create = vi.spyOn(PolygonClient.prototype, 'problemCreate').mockResolvedValue({ id: 321 } as Awaited<ReturnType<PolygonClient['problemCreate']>>);
    const update = vi.spyOn(PolygonClient.prototype, 'problemUpdateInfo').mockResolvedValue(undefined);
    const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected network in desktop test'));
    const client = await core.createClient({ profile: 'p1' });
    const created = await core.publishWorkspace(client, dir, { create: true, sections: ['info'] });
    expect(created).toMatchObject({ ok: true, created: true, problemId: 321 });
    expect(created.steps).toEqual([expect.objectContaining({ section: 'info', status: 'ok' })]);
    expect(await core.loadWorkspace(dir)).toMatchObject({ problemId: 321 });
    const existing = await core.publishWorkspace(client, dir, { sections: ['info'] });
    expect(existing).toMatchObject({ ok: true, created: false, problemId: 321 });
    expect(create).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(2);
    expect(network).not.toHaveBeenCalled();
  });
});
