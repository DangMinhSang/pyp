import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PolygonClient } from '@pyp/core';
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IPC_CHANNELS } from '../src/channels.js';
import { createCoreAdapter } from '../src/core-adapter.js';
import { createIpcHandlers, registerIpcHandlers } from '../src/ipc.js';
import { isTrustedIpcSender } from '../src/security.js';

const tempParent = path.resolve(os.tmpdir());
const tempPrefix = 'pyp-publish-ipc-';
const tempRoots: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const root of tempRoots.splice(0)) {
    if (path.dirname(root) !== tempParent || !path.basename(root).startsWith(tempPrefix)) {
      throw new Error(`Refusing to remove unexpected test directory: ${root}`);
    }
    await fs.rm(root, { recursive: true, force: true });
  }
});

async function createPublishFixture() {
  const root = await fs.mkdtemp(path.join(tempParent, tempPrefix));
  tempRoots.push(root);
  const workspace = path.join(root, 'draft');
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected network in publish IPC test'));
  const createRemote = vi.spyOn(PolygonClient.prototype, 'problemCreate').mockResolvedValue(
    { id: 321 } as Awaited<ReturnType<PolygonClient['problemCreate']>>,
  );
  const updateRemote = vi.spyOn(PolygonClient.prototype, 'problemUpdateInfo').mockResolvedValue(undefined);
  const core = createCoreAdapter(path.join(root, 'profiles.json'));
  await core.saveProfile({ name: 'author', apiKey: 'AUTHOR_KEY', apiSecret: 'AUTHOR_SECRET', setActive: true });
  const handlers = createIpcHandlers({
    core,
    initialWorkspaceDir: workspace,
    dialog: {
      showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
      showSaveDialog: async () => ({ canceled: true }),
    },
    shell: { openPath: async () => '', openExternal: async () => undefined },
  });
  const listeners = new Map<string, Parameters<IpcMain['handle']>[1]>();
  const rendererUrl = 'http://localhost:5173/';
  const mainFrame = { url: `${rendererUrl}#workspace` };
  const contents = { mainFrame, isDestroyed: () => false } as unknown as WebContents;
  const trustedEvent = { sender: contents, senderFrame: mainFrame } as unknown as IpcMainInvokeEvent;
  registerIpcHandlers({
    handle: (channel, listener) => { listeners.set(channel, listener); },
    removeHandler: (channel) => { listeners.delete(channel); },
  }, handlers, (event) => isTrustedIpcSender(event, contents, rendererUrl));
  const invoke = async (channel: string, payload: unknown, event = trustedEvent): Promise<unknown> => {
    const listener = listeners.get(channel);
    if (!listener) throw new Error(`No IPC handler for ${channel}`);
    return listener(event, payload);
  };
  const init = (options: Record<string, unknown> = {}) => invoke(IPC_CHANNELS.INIT_WORKSPACE, {
    name: 'Sum', includeLibraries: false, ...options,
  });
  const publish = (options: Record<string, unknown> = {}, event?: IpcMainInvokeEvent) => invoke(IPC_CHANNELS.PUBLISH_WORKSPACE, {
    sections: ['info'], ...options,
  }, event);
  return { root, workspace, core, invoke, init, publish, trustedEvent, createRemote, updateRemote };
}

describe('native workspace publish IPC', () => {
  it('initializes the requested checker without bundled libraries over IPC', async () => {
    const { workspace, init, core } = await createPublishFixture();
    expect(await init({ checker: 'integers' })).toMatchObject({
      ok: true, dir: workspace, project: { checker: 'std::ncmp.cpp' },
    });
    expect(await core.loadWorkspace(workspace)).toMatchObject({ checker: 'std::ncmp.cpp' });
    await expect(fs.stat(path.join(workspace, 'testlib.h'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('requires explicit create consent for an unlinked workspace', async () => {
    const { workspace, core, init, publish, createRemote, updateRemote } = await createPublishFixture();
    await init();
    await expect(publish()).rejects.toThrow(/no Polygon problem ID/);
    await expect(publish({ create: false })).rejects.toThrow(/no Polygon problem ID/);
    expect(createRemote).not.toHaveBeenCalled();
    expect(updateRemote).not.toHaveBeenCalled();
    expect(await publish({ create: true })).toMatchObject({ ok: true, created: true, problemId: 321 });
    expect(createRemote).toHaveBeenCalledExactlyOnceWith({ name: 'Sum' });
    expect(await core.loadWorkspace(workspace)).toMatchObject({ problemId: 321 });
  });

  it('distinguishes an omitted problemId from null, blank and boolean IDs', async () => {
    const { core, publish, createRemote } = await createPublishFixture();
    const createClient = vi.spyOn(core, 'createClient');
    for (const problemId of [null, ' ', true]) {
      await expect(publish({ create: true, problemId })).rejects.toThrow(/positive integer problemId/);
    }
    expect(createClient).not.toHaveBeenCalled();
    expect(createRemote).not.toHaveBeenCalled();
  });

  it('publishes with the explicit profile even when active profile changes during client selection', async () => {
    const { core, invoke, init, publish, createRemote, updateRemote } = await createPublishFixture();
    await core.saveProfile({ name: 'reviewer', apiKey: 'REVIEW_KEY', apiSecret: 'REVIEW_SECRET' });
    await init({ problemId: 456 });
    const originalCreateClient = core.createClient.bind(core);
    let resumeClient!: () => void;
    const clientGate = new Promise<void>((resolve) => { resumeClient = resolve; });
    const createClient = vi.spyOn(core, 'createClient').mockImplementationOnce(async (options) => {
      await clientGate;
      return originalCreateClient(options);
    });

    const publishing = publish({ profile: 'author' });
    try {
      expect(await invoke(IPC_CHANNELS.ACTIVATE_PROFILE, 'reviewer')).toMatchObject({ active: 'reviewer' });
    } finally {
      resumeClient();
      await publishing;
    }

    expect(await publishing).toMatchObject({ ok: true, created: false, problemId: 456 });
    expect(createClient).toHaveBeenCalledExactlyOnceWith({ profile: 'author' });
    expect(updateRemote).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ problemId: 456 }));
    expect(updateRemote.mock.contexts[0]).toMatchObject({ apiKey: 'AUTHOR_KEY' });
    expect(createRemote).not.toHaveBeenCalled();
  });

  it('blocks publishing when a managed workspace path resolves outside its root', async () => {
    const { root, workspace, init, publish, createRemote, updateRemote } = await createPublishFixture();
    await init();
    const outside = path.join(root, 'outside');
    await fs.mkdir(outside);
    const resources = path.join(workspace, 'resources');
    await fs.rmdir(resources);
    await fs.symlink(outside, resources, process.platform === 'win32' ? 'junction' : 'dir');

    await expect(publish({ create: true })).rejects.toThrow(/outside workspace root/);
    expect(createRemote).not.toHaveBeenCalled();
    expect(updateRemote).not.toHaveBeenCalled();
  });

  it('rejects publish from a same-URL child frame before client creation', async () => {
    const { core, publish, trustedEvent } = await createPublishFixture();
    const createClient = vi.spyOn(core, 'createClient');
    const childEvent = {
      ...trustedEvent,
      senderFrame: { url: trustedEvent.senderFrame?.url },
    } as IpcMainInvokeEvent;

    await expect(publish({ create: true }, childEvent)).rejects.toThrow(/untrusted sender/);
    expect(createClient).not.toHaveBeenCalled();
  });
});
