import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { expect, it, vi } from 'vitest';
import { IPC_CHANNELS } from '../src/channels.js';
import { createCoreAdapter } from '../src/core-adapter.js';
import { createIpcHandlers, registerIpcHandlers } from '../src/ipc.js';

it('reads history through trusted workspace IPC without loading or selecting the project', async () => {
  const tempParent = await realpath(os.tmpdir());
  const tempPrefix = 'pyp-desktop-mcp-history-';
  const root = await mkdtemp(path.join(tempParent, tempPrefix));
  try {
    const workspace = path.join(root, 'problem');
    const audit = path.join(workspace, 'meta', 'mcp-audit');
    await mkdir(audit, { recursive: true });
    await writeFile(path.join(workspace, 'problem.json'), 'not a readable project');
    const id = '00000000-0000-4000-8000-000000000001';
    const snapshot = (content: string) => ({ content, sha256: createHash('sha256').update(content).digest('hex') });
    const edit = { version: 1, id, timestamp: '2026-12-17T00:00:00Z', language: 'english', section: 'legend',
      path: 'statements/english/legend.tex', before: snapshot('old'), after: snapshot('new') };
    await writeFile(path.join(audit, `${id}.json`), JSON.stringify(edit));
    const core = createCoreAdapter(path.join(root, 'profiles.json'));
    const loadWorkspace = vi.spyOn(core, 'loadWorkspace');
    const handlers = createIpcHandlers({
      core,
      initialWorkspaceDir: root,
      dialog: {
        showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
        showSaveDialog: async () => ({ canceled: true }),
      },
      shell: { openPath: async () => '', openExternal: async () => undefined },
    });
    const listeners = new Map<string, Parameters<IpcMain['handle']>[1]>();
    const trustedEvent = {} as IpcMainInvokeEvent;
    registerIpcHandlers({
      handle: (channel, listener) => { listeners.set(channel, listener); },
      removeHandler: (channel) => { listeners.delete(channel); },
    }, handlers, (event) => event === trustedEvent);
    const getWorkspace = listeners.get(IPC_CHANNELS.GET_WORKSPACE)!;
    expect(() => getWorkspace({} as IpcMainInvokeEvent, workspace, 'mcp-history')).toThrow('untrusted sender');
    expect(await getWorkspace(trustedEvent, workspace, 'mcp-history')).toEqual({ exists: true, dir: workspace, mcpHistory: { entries: [edit], truncated: false } });
    expect(loadWorkspace).not.toHaveBeenCalled();
    expect(handlers.getWorkspaceDir()).toBe(root);
  } finally {
    if (path.dirname(root) !== tempParent || !path.basename(root).startsWith(tempPrefix)) throw new Error('Invalid test root');
    await rm(root, { recursive: true, force: true });
  }
});
