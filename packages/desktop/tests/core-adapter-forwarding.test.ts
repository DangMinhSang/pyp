import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@pyp/core', async (importOriginal) => ({
  ...await importOriginal<typeof import('@pyp/core')>(),
  initProblemWorkspace: vi.fn(async () => ({ name: 'Starter' })),
  publishProblemWorkspace: vi.fn(async () => ({
    ok: false, problemId: 321, created: true, steps: [{ status: 'error' }], commitResult: { revision: 1 },
  })),
}));

import { initProblemWorkspace, publishProblemWorkspace, PolygonClient } from '@pyp/core';
import { createCoreAdapter } from '../src/core-adapter.js';

const tempDirs: string[] = [];
afterEach(async () => {
  vi.clearAllMocks();
  for (const dir of tempDirs.splice(0)) await fs.rm(dir, { recursive: true, force: true });
});

describe('core adapter forwarding contract', () => {
  it('forwards typed checker and includeLibraries options, preserving false', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pyp-desktop-forward-'));
    tempDirs.push(dir);
    const core = createCoreAdapter(path.join(dir, 'config.json'));
    await core.initWorkspace(dir, { checker: 'std::wcmp.cpp', includeLibraries: false });
    expect(initProblemWorkspace).toHaveBeenLastCalledWith(dir, expect.objectContaining({ checker: 'std::wcmp.cpp', includeLibraries: false }));
    await core.initWorkspace(dir, { checker: 42, includeLibraries: 'true' });
    expect(initProblemWorkspace).toHaveBeenLastCalledWith(dir, expect.objectContaining({ checker: undefined, includeLibraries: undefined }));
    await core.initWorkspace(dir, { checker: 'std::ncmp.cpp', includeLibraries: true });
    expect(initProblemWorkspace).toHaveBeenLastCalledWith(dir, expect.objectContaining({ checker: 'std::ncmp.cpp', includeLibraries: true }));
  });

  it('unwraps real client handles and preserves complete publish result', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pyp-desktop-publish-forward-'));
    tempDirs.push(dir);
    const core = createCoreAdapter(path.join(dir, 'config.json'));
    await core.saveProfile({ name: 'p1', apiKey: 'KEY', apiSecret: 'SECRET', setActive: true });
    const handle = await core.createClient({ profile: 'p1' });
    const options = { create: true, sections: ['info'], languages: ['vi'], commit: true, commitMessage: 'Publish', minorChanges: false };
    const result = await core.publishWorkspace(handle, dir, options);
    expect(publishProblemWorkspace).toHaveBeenCalledWith(expect.any(PolygonClient), dir, options);
    expect(result).toEqual({ ok: false, problemId: 321, created: true, steps: [{ status: 'error' }], commitResult: { revision: 1 } });
    await expect(core.publishWorkspace({} as never, dir, options)).rejects.toThrow(/Invalid PolygonClient handle/);
    expect(publishProblemWorkspace).toHaveBeenCalledTimes(1);
  });
});
