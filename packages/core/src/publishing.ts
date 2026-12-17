import fs from 'node:fs';
import path from 'node:path';
import type { PolygonClient } from './client.js';
import {
  ALL_PUSH_SECTIONS,
  loadProblemWorkspace,
  pushProblemToPolygon,
  saveProblemWorkspace,
  resolveContainedPath,
  type PushWorkspaceOptions,
  type PushWorkspaceResult,
} from './workspace.js';

export interface PublishWorkspaceOptions extends PushWorkspaceOptions {
  problemId?: number;
  create?: boolean;
}

export interface PublishWorkspaceResult extends PushWorkspaceResult {
  created: boolean;
}

export async function publishProblemWorkspace(
  client: PolygonClient,
  dir: string,
  options: PublishWorkspaceOptions = {},
): Promise<PublishWorkspaceResult> {
  if (options.create !== undefined && typeof options.create !== 'boolean') {
    throw new Error('create must be a boolean');
  }
  if (options.sections !== undefined && (!Array.isArray(options.sections) || options.sections.some((section) => !ALL_PUSH_SECTIONS.includes(section as typeof ALL_PUSH_SECTIONS[number])))) {
    throw new Error('sections must contain only supported push sections');
  }
  if (options.languages !== undefined && (!Array.isArray(options.languages) || options.languages.some((language) => typeof language !== 'string' || !language.trim()))) {
    throw new Error('languages must contain non-empty language names');
  }
  for (const key of ['commit', 'minorChanges', 'stopOnError', 'clearEmptyScript'] as const) {
    if (options[key] !== undefined && typeof options[key] !== 'boolean') {
      throw new Error(`${key} must be a boolean`);
    }
  }
  for (const key of ['testset', 'commitMessage', 'pin'] as const) {
    if (options[key] !== undefined && typeof options[key] !== 'string') {
      throw new Error(`${key} must be a string`);
    }
  }
  if (options.problemId !== undefined && (!Number.isSafeInteger(options.problemId) || options.problemId <= 0)) {
    throw new Error('problemId must be a positive integer');
  }
  if (options.create && options.problemId !== undefined) {
    throw new Error('Choose either a problemId or create, not both');
  }

  const rootDir = await fs.promises.realpath(path.resolve(dir));
  const lockPath = resolveContainedPath(rootDir, '.pyp-publish.lock');
  let lock: fs.promises.FileHandle;
  try {
    lock = await fs.promises.open(lockPath, 'wx', 0o600);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error('This workspace is already being published. If the previous process stopped unexpectedly, check Polygon and .pyp-publish.lock for a created problem before removing the lock and retrying.');
    }
    throw error;
  }

  const lockIdentity = await lock.stat();
  let retainLock = false;
  try {
    const project = await loadProblemWorkspace(rootDir);
    let problemId = options.problemId ?? project.problemId;
    let created = false;
    if (problemId === undefined) {
      if (!options.create) {
        throw new Error('Workspace has no Polygon problem ID. Choose an existing ID or create a new problem.');
      }
      if (!project.name.trim()) {
        throw new Error('A problem name is required before creating a Polygon problem');
      }
      await lock.writeFile(JSON.stringify({ pid: process.pid, state: 'creating' }) + '\n');
      retainLock = true;
      let problem;
      try {
        problem = await client.problemCreate({ name: project.name.trim() });
      } catch (error) {
        throw new Error('Polygon problem creation did not complete locally; its remote outcome may be unknown. Check the Polygon problem list before removing .pyp-publish.lock and retrying.', { cause: error });
      }
      if (!Number.isSafeInteger(problem.id) || problem.id <= 0) {
        throw new Error('Polygon returned an invalid problem ID after creating the problem. Check the Polygon problem list before retrying.');
      }
      problemId = problem.id;
      created = true;
      project.problemId = problemId;
      try {
        await lock.truncate(0);
        await lock.write(JSON.stringify({ pid: process.pid, problemId }) + '\n', 0, 'utf8');
        await saveProblemWorkspace(rootDir, project);
        retainLock = false;
      } catch (error) {
        throw new Error(`Polygon problem #${problemId} was created, but its ID could not be saved locally. Keep this ID and push to it explicitly to avoid creating a duplicate.`, { cause: error });
      }
    }
    if (!Number.isSafeInteger(problemId) || problemId <= 0) {
      throw new Error('Workspace contains an invalid Polygon problem ID');
    }
    if (project.problemId !== problemId) {
      project.problemId = problemId;
      await saveProblemWorkspace(rootDir, project);
    }
    const result = await pushProblemToPolygon(client, problemId, rootDir, options);
    return { ...result, created };
  } finally {
    await lock.close();
    if (!retainLock) {
      try {
        const currentLock = await fs.promises.lstat(lockPath);
        if (currentLock.dev === lockIdentity.dev && currentLock.ino === lockIdentity.ino) {
          await fs.promises.unlink(lockPath);
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
  }
}
