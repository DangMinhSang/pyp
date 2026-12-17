import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PolygonClient } from '../src/client.js';
import { publishProblemWorkspace } from '../src/publishing.js';
import { initProblemWorkspace, loadProblemWorkspace } from '../src/workspace.js';

const directories: string[] = [];

async function createWorkspace(problemId?: number): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyp-publish-'));
  directories.push(dir);
  await initProblemWorkspace(dir, { name: 'sum', problemId });
  return dir;
}

function createClient() {
  const methods = {
    problemCreate: vi.fn().mockResolvedValue({ id: 123 }),
    problemUpdateInfo: vi.fn().mockResolvedValue(undefined),
  };
  return { ...methods, client: methods as unknown as PolygonClient };
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of directories.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('publishing a workspace', () => {
  it('requires explicit consent to create a remote problem', async () => {
    const dir = await createWorkspace();
    const remote = createClient();
    await expect(publishProblemWorkspace(remote.client, dir)).rejects.toThrow('no Polygon problem ID');
    expect(remote.problemCreate).not.toHaveBeenCalled();
    expect(remote.problemUpdateInfo).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(dir, '.pyp-publish.lock'))).toBe(false);
  });

  it('saves a newly created ID before the first upload and reuses it', async () => {
    const dir = await createWorkspace();
    const remote = createClient();
    remote.problemUpdateInfo.mockImplementation(async () => {
      expect((await loadProblemWorkspace(dir)).problemId).toBe(123);
    });
    const first = await publishProblemWorkspace(remote.client, dir, { create: true, sections: ['info'] });
    const second = await publishProblemWorkspace(remote.client, dir, { create: true, sections: ['info'] });
    expect(first).toMatchObject({ ok: true, created: true, problemId: 123 });
    expect(second).toMatchObject({ ok: true, created: false, problemId: 123 });
    expect(remote.problemCreate).toHaveBeenCalledExactlyOnceWith({ name: 'sum' });
  });

  it('keeps the ID after a failed upload so retries do not create duplicates', async () => {
    const dir = await createWorkspace();
    const remote = createClient();
    remote.problemUpdateInfo.mockRejectedValueOnce(new Error('offline'));
    const failed = await publishProblemWorkspace(remote.client, dir, { create: true, sections: ['info'] });
    expect(failed.ok).toBe(false);
    expect((await loadProblemWorkspace(dir)).problemId).toBe(123);
    const retry = await publishProblemWorkspace(remote.client, dir, { create: true, sections: ['info'] });
    expect(retry.ok).toBe(true);
    expect(remote.problemCreate).toHaveBeenCalledTimes(1);
  });

  it('pushes to an existing ID without creating another problem', async () => {
    const dir = await createWorkspace(456);
    const remote = createClient();
    const result = await publishProblemWorkspace(remote.client, dir, { sections: ['info'] });
    expect(result).toMatchObject({ ok: true, created: false, problemId: 456 });
    expect(remote.problemCreate).not.toHaveBeenCalled();
    expect(remote.problemUpdateInfo).toHaveBeenCalledWith(expect.objectContaining({ problemId: 456 }));
  });

  it('blocks simultaneous creation in the same workspace', async () => {
    const dir = await createWorkspace();
    const remote = createClient();
    let releaseCreate!: () => void;
    let notifyCreate!: () => void;
    const started = new Promise<void>((resolve) => { notifyCreate = resolve; });
    remote.problemCreate.mockImplementation(async () => {
      notifyCreate();
      await new Promise<void>((resolve) => { releaseCreate = resolve; });
      return { id: 123 };
    });
    const first = publishProblemWorkspace(remote.client, dir, { create: true, sections: ['info'] });
    await started;
    await expect(publishProblemWorkspace(remote.client, dir, { create: true })).rejects.toThrow('already being published');
    releaseCreate();
    await first;
    expect(remote.problemCreate).toHaveBeenCalledTimes(1);
  });

  it('rejects conflicting options before any remote writes', async () => {
    const dir = await createWorkspace();
    const remote = createClient();
    await expect(publishProblemWorkspace(remote.client, dir, { create: true, problemId: 9 })).rejects.toThrow('not both');
    await expect(publishProblemWorkspace(remote.client, dir, { problemId: -1 })).rejects.toThrow('positive integer');
    expect(remote.problemCreate).not.toHaveBeenCalled();
  });

  it('persists an explicit target before upload so a failed push retries the same problem', async () => {
    const dir = await createWorkspace(456);
    const remote = createClient();
    remote.problemUpdateInfo.mockImplementationOnce(async () => {
      expect((await loadProblemWorkspace(dir)).problemId).toBe(789);
      throw new Error('offline');
    });
    const failed = await publishProblemWorkspace(remote.client, dir, { problemId: 789, sections: ['info'] });
    expect(failed).toMatchObject({ ok: false, created: false, problemId: 789 });
    const retry = await publishProblemWorkspace(remote.client, dir, { sections: ['info'] });
    expect(retry).toMatchObject({ ok: true, problemId: 789 });
    expect(remote.problemCreate).not.toHaveBeenCalled();
  });

  it('retains a recovery lock if creation outcome is unknown instead of creating duplicates', async () => {
    const dir = await createWorkspace();
    const remote = createClient();
    remote.problemCreate.mockRejectedValue(new Error('connection reset after create'));
    await expect(publishProblemWorkspace(remote.client, dir, { create: true, sections: ['info'] })).rejects.toThrow('outcome may be unknown');
    expect(JSON.parse(fs.readFileSync(path.join(dir, '.pyp-publish.lock'), 'utf8'))).toMatchObject({ state: 'creating' });
    await expect(publishProblemWorkspace(remote.client, dir, { create: true })).rejects.toThrow('already being published');
    expect(remote.problemCreate).toHaveBeenCalledTimes(1);
  });

  it('retains a created ID in the lock if manifest persistence fails', async () => {
    const dir = await createWorkspace();
    const remote = createClient();
    remote.problemCreate.mockImplementationOnce(async () => {
      fs.mkdirSync(path.join(dir, 'script.txt.block'));
      fs.renameSync(path.join(dir, 'script.txt'), path.join(dir, 'script.txt.old'));
      fs.renameSync(path.join(dir, 'script.txt.block'), path.join(dir, 'script.txt'));
      return { id: 123 };
    });
    await expect(publishProblemWorkspace(remote.client, dir, { create: true, sections: ['info'] })).rejects.toThrow('problem #123 was created');
    expect(JSON.parse(fs.readFileSync(path.join(dir, '.pyp-publish.lock'), 'utf8'))).toMatchObject({ problemId: 123 });
    expect(remote.problemUpdateInfo).not.toHaveBeenCalled();
  });

  it('does not delete a replacement lock while releasing its original lock', async () => {
    const dir = await createWorkspace(456);
    const remote = createClient();
    const lockPath = path.join(dir, '.pyp-publish.lock');
    remote.problemUpdateInfo.mockImplementationOnce(async () => {
      fs.renameSync(lockPath, path.join(dir, '.pyp-publish.old'));
      fs.writeFileSync(lockPath, 'replacement');
    });
    await expect(publishProblemWorkspace(remote.client, dir, { sections: ['info'] })).resolves.toMatchObject({ ok: true });
    expect(fs.readFileSync(lockPath, 'utf8')).toBe('replacement');
  });

  it.each([
    { create: 'yes' },
    { sections: ['unknown'] },
    { sections: 'info' },
    { languages: [1] },
    { languages: [''] },
    { commit: 'yes' },
    { testset: 1 },
    { pin: 1 },
  ])('rejects invalid runtime options %j before remote creation', async (options) => {
    const dir = await createWorkspace();
    const remote = createClient();
    await expect(publishProblemWorkspace(remote.client, dir, { ...options, create: options.create ?? true } as never)).rejects.toThrow();
    expect(remote.problemCreate).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(dir, '.pyp-publish.lock'))).toBe(false);
  });
});
