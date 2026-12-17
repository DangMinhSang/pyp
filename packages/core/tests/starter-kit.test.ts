import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildStarterKit,
  CHECKER_PRESETS,
  DEFAULT_CHECKER_PRESET,
  initProblemWorkspace,
  loadProblemWorkspace,
  publishProblemWorkspace,
  resolveCheckerPreset,
  TESTLIB_PROVENANCE,
  type PolygonClient,
} from '../src/index.js';

const directories: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyp-kit-'));
  directories.push(dir);
  return dir;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const dir of directories.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('offline starter kit', () => {
  it('exports working defaults and pinned, verbatim MIT libraries without network', async () => {
    const network = vi.fn(() => { throw new Error('Network must not be used'); });
    vi.stubGlobal('fetch', network);
    const kit = buildStarterKit();
    const dir = tempDir();
    const project = await initProblemWorkspace(dir);
    expect(DEFAULT_CHECKER_PRESET).toBe('tokens');
    expect(project).toMatchObject({ checker: 'std::wcmp.cpp', validator: 'validator.cpp', script: kit.script });
    expect(project.interactor).toBeUndefined();
    expect(project.tests[0]).toMatchObject({ index: 1, input: '2 3\n', answer: '5\n', manual: true });
    expect(project.files.source.map((file) => file.name)).toEqual(['validator.cpp', 'gen.cpp']);
    for (const file of kit.files) {
      expect(fs.readFileSync(path.join(dir, 'files', file.type, file.name), 'utf8')).toBe(file.content);
    }
    for (const solution of kit.solutions) {
      expect(fs.readFileSync(path.join(dir, 'solutions', solution.name), 'utf8')).toBe(solution.content);
    }
    expect(fs.readFileSync(path.join(dir, 'script.txt'), 'utf8')).toBe('gen 1 > 2\ngen 2 > 3\ngen 3 > 4\n');
    const provenance = JSON.parse(kit.localFiles['TESTLIB-PROVENANCE.json']);
    expect(provenance).toEqual(TESTLIB_PROVENANCE);
    expect(provenance.repository).toBe('https://github.com/MikeMirzayanov/testlib');
    expect(provenance.commit).toBe('4f3df1d02ff0d5c8c29195b3c7dbec6db45118df');
    expect(provenance.files[0].sha256).toBe('70683174e7e4d99a5ee46d47aa4fa2d12fc85631443181a12a2e5023152397f0');
    expect(provenance.license).toBe('MIT');
    expect(kit.localFiles['LICENSE.testlib']).toContain('Copyright (c) 2015 Mike Mirzayanov');
    expect(kit.localFiles['LICENSE.testlib']).toContain('Permission is hereby granted, free of charge');
    for (const file of TESTLIB_PROVENANCE.files) {
      const relativePath = file.path === 'LICENSE' ? 'LICENSE.testlib' : file.path;
      const content = fs.readFileSync(path.join(dir, relativePath));
      expect(createHash('sha256').update(content).digest('hex')).toBe(file.sha256);
    }
    expect(network).not.toHaveBeenCalled();
    const loaded = await loadProblemWorkspace(dir);
    expect(loaded.files.source).toHaveLength(2);
    expect(loaded.files.resource).toEqual([]);
    expect(loaded.files.aux).toEqual([]);
    expect(loaded.solutions).toHaveLength(1);
  });

  it.each(CHECKER_PRESETS)('resolves $id and its Polygon checker name', (preset) => {
    expect(resolveCheckerPreset(preset.id)).toBe(preset);
    expect(resolveCheckerPreset(preset.checker)).toBe(preset);
    const kit = buildStarterKit({ checker: preset.id, includeLibraries: false });
    expect(kit.checker).toBe(preset.checker);
    expect(kit.files.some((file) => file.name === 'checker.cpp')).toBe(preset.id === 'custom');
    expect(Object.keys(kit.localFiles)).toEqual(['README.local.md']);
  });

  it('supports custom and interactive helpers without uploading local libraries', async () => {
    const dir = tempDir();
    await initProblemWorkspace(dir, { checker: 'custom', interactive: true });
    const project = await loadProblemWorkspace(dir);
    expect(project).toMatchObject({ checker: 'checker.cpp', validator: 'validator.cpp', interactor: 'interactor.cpp' });
    expect(project.files.source.map((file) => file.name)).toEqual(['validator.cpp', 'gen.cpp', 'checker.cpp', 'interactor.cpp']);
    expect(project.files.source.find((file) => file.name === 'checker.cpp')?.content).toContain('registerTestlibCmd');
    expect(project.files.source.find((file) => file.name === 'interactor.cpp')?.content).toContain('registerInteraction');
    const methods = {
      problemSaveFile: vi.fn().mockResolvedValue(undefined),
      problemSetChecker: vi.fn().mockResolvedValue(undefined),
      problemSetValidator: vi.fn().mockResolvedValue(undefined),
      problemSetInteractor: vi.fn().mockResolvedValue(undefined),
      problemSaveSolution: vi.fn().mockResolvedValue(undefined),
      problemSaveScript: vi.fn().mockResolvedValue(undefined),
    };
    const result = await publishProblemWorkspace(methods as unknown as PolygonClient, dir, {
      problemId: 123, sections: ['files', 'judge', 'solutions', 'script'],
    });
    expect(result.ok).toBe(true);
    expect(methods.problemSaveFile.mock.calls.map(([params]) => params.name)).toEqual(project.files.source.map((file) => file.name));
    expect(methods.problemSaveFile).toHaveBeenCalledTimes(4);
    expect(methods.problemSaveSolution).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'main.cpp', tag: 'MA' }));
    expect(methods.problemSaveScript).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ source: project.script }));
  });

  it('omits optional libraries but retains helpers and offline instructions', async () => {
    const dir = tempDir();
    const project = await initProblemWorkspace(dir, { checker: 'integers', includeLibraries: false, format: 'yaml' });
    expect(project.checker).toBe('std::ncmp.cpp');
    expect(project.files.source).toHaveLength(2);
    expect(fs.existsSync(path.join(dir, 'testlib.h'))).toBe(false);
    expect(fs.existsSync(path.join(dir, 'checkers'))).toBe(false);
    expect(fs.readFileSync(path.join(dir, 'README.local.md'), 'utf8')).toContain('Libraries were omitted');
    expect((await loadProblemWorkspace(dir)).checker).toBe(project.checker);
  });

  it('rejects unknown checkers before creating workspace files', async () => {
    const dir = tempDir();
    await expect(initProblemWorkspace(dir, { checker: '../../checker.cpp' })).rejects.toThrow('Unknown checker preset');
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it('rejects a junction escape before writing any local asset', async () => {
    const dir = tempDir();
    const outside = tempDir();
    fs.symlinkSync(outside, path.join(dir, 'checkers'), 'junction');
    await expect(initProblemWorkspace(dir)).rejects.toThrow(/symbolic link/);
    expect(fs.readdirSync(outside)).toEqual([]);
    expect(fs.existsSync(path.join(dir, 'problem.json'))).toBe(false);
    expect(fs.existsSync(path.join(dir, 'testlib.h'))).toBe(false);
  });
});
