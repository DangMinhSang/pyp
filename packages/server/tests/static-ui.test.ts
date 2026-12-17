import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ProfileStore } from '@pyp/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveDefaultStaticDir, startServer } from '../src/index.js';

describe('Web UI assets', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'pyp-static-'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('finds installed and workspace builds without looking in the working directory', () => {
    const installedBin = path.join(root, 'installed', 'bin');
    const bundledUi = path.join(installedBin, 'web');
    const sourceServer = path.join(root, 'repo', 'packages', 'server', 'src');
    const sourceUi = path.join(root, 'repo', 'packages', 'web', 'dist');
    for (const dir of [bundledUi, sourceServer, sourceUi]) fs.mkdirSync(dir, { recursive: true });
    for (const dir of [bundledUi, sourceUi]) fs.writeFileSync(path.join(dir, 'index.html'), 'Built UI');
    vi.spyOn(process, 'cwd').mockReturnValue(path.join(root, 'repo'));

    expect(resolveDefaultStaticDir(installedBin)).toBe(bundledUi);
    expect(resolveDefaultStaticDir(sourceServer)).toBe(sourceUi);
    expect(resolveDefaultStaticDir(path.join(root, 'empty', 'bin'))).toBeUndefined();
  });

  it('fails Web UI startup for missing assets without breaking API-only startup', async () => {
    const options = {
      port: 0,
      workspaceDir: root,
      staticDir: path.join(root, 'missing'),
      profileStore: new ProfileStore(path.join(root, 'config.json')),
    };
    await expect(startServer({ ...options, requireStaticUi: true })).rejects.toThrow('Built Web UI not found');
    const started = await startServer(options);
    try {
      expect(started.hasStaticUi).toBe(false);
      expect((await fetch(`${started.url}/api/health`)).status).toBe(200);
    } finally {
      await started.close();
    }
  });
});
