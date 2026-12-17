import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PolygonClient } from '../src/client.js';
import { publishProblemWorkspace } from '../src/publishing.js';
import { initProblemWorkspace, loadProblemWorkspace } from '../src/workspace.js';

const directories: string[] = [];

async function createWorkspace(problemId?: number) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'pyp-publish-recovery-'));
  directories.push(root);
  const dir = path.join(root, 'workspace');
  await initProblemWorkspace(dir, { name: 'sum', problemId });
  return { root, dir, lockPath: path.join(dir, '.pyp-publish.lock') };
}

function createClient() {
  const methods = {
    problemCreate: vi.fn().mockResolvedValue({ id: 123 }),
    problemUpdateInfo: vi.fn().mockResolvedValue(undefined),
    problemCommitChanges: vi.fn().mockResolvedValue({}),
  };
  return { ...methods, client: methods as unknown as PolygonClient };
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of directories.splice(0)) {
    if (fs.realpathSync(dir) !== dir) throw new Error(`Unexpected temporary path: ${dir}`);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('workspace publish recovery', () => {
  it('blocks automatic retries after an ID save failure and resumes by explicit ID', async () => {
    const { dir, lockPath } = await createWorkspace();
    const remote = createClient();
    const manifestPath = path.join(dir, 'problem.json');
    const writeFileSync = fs.writeFileSync;
    const manifestWrite = vi.spyOn(fs, 'writeFileSync').mockImplementation((file, data, options) => {
      if (typeof file === 'string' && path.relative(manifestPath, file) === '') {
        throw new Error('manifest write failed');
      }
      writeFileSync(file, data, options);
    });

    await expect(publishProblemWorkspace(remote.client, dir, { create: true, sections: ['info'] }))
      .rejects.toThrow('problem #123 was created, but its ID could not be saved locally');
    manifestWrite.mockRestore();
    const { problemId } = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    expect(problemId).toBe(123);
    expect((await loadProblemWorkspace(dir)).problemId).toBeUndefined();

    await expect(publishProblemWorkspace(remote.client, dir, { create: true, sections: ['info'] }))
      .rejects.toThrow('already being published');
    expect(remote.problemUpdateInfo).not.toHaveBeenCalled();

    fs.unlinkSync(lockPath);
    await expect(publishProblemWorkspace(remote.client, dir, { problemId, sections: ['info'] }))
      .resolves.toMatchObject({ ok: true, created: false, problemId: 123 });
    expect((await loadProblemWorkspace(dir)).problemId).toBe(123);
    expect(remote.problemCreate).toHaveBeenCalledTimes(1);
    expect(remote.problemUpdateInfo).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ problemId: 123 }));
    expect(fs.existsSync(lockPath)).toBe(false);
  });

  it('blocks a simultaneous publish through the real path while a junction publish uploads', async () => {
    const { root, dir, lockPath } = await createWorkspace();
    const junction = path.join(root, 'alias');
    fs.symlinkSync(dir, junction, 'junction');
    expect(fs.realpathSync(junction)).toBe(fs.realpathSync(dir));

    const remote = createClient();
    let signalUpload!: () => void;
    let releaseUpload!: () => void;
    const uploadStarted = new Promise<void>((resolve) => { signalUpload = resolve; });
    const uploadGate = new Promise<void>((resolve) => { releaseUpload = resolve; });
    remote.problemUpdateInfo.mockImplementationOnce(() => {
      signalUpload();
      return uploadGate;
    });

    const first = publishProblemWorkspace(remote.client, junction, { create: true, sections: ['info'] });
    try {
      await Promise.race([uploadStarted, first]);
      expect((await loadProblemWorkspace(dir)).problemId).toBe(123);
      await expect(publishProblemWorkspace(remote.client, dir, { sections: ['info'] }))
        .rejects.toThrow('already being published');
    } finally {
      releaseUpload();
      await first;
    }
    await expect(first).resolves.toMatchObject({ ok: true, created: true, problemId: 123 });
    expect(remote.problemCreate).toHaveBeenCalledTimes(1);
    expect(remote.problemUpdateInfo).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(lockPath)).toBe(false);
  });

  it('rejects invalid options before saving a new target or writing to an existing problem', async () => {
    const { dir, lockPath } = await createWorkspace(456);
    const remote = createClient();

    await expect(publishProblemWorkspace(remote.client, dir, {
      problemId: 789,
      sections: ['info'],
      commit: true,
      commitMessage: 42 as unknown as string,
    })).rejects.toThrow('commitMessage must be a string');

    expect(remote.problemCreate).not.toHaveBeenCalled();
    expect(remote.problemUpdateInfo).not.toHaveBeenCalled();
    expect(remote.problemCommitChanges).not.toHaveBeenCalled();
    expect((await loadProblemWorkspace(dir)).problemId).toBe(456);
    expect(fs.existsSync(lockPath)).toBe(false);
  });
});
