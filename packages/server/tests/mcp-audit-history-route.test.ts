import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { ProfileStore } from '@pyp/core';
import { startServer, type StartedServer } from '../src/index.js';

const tempParent = await realpath(os.tmpdir());
const tempPrefix = 'pyp-server-mcp-history-';
let root: string;
let started: StartedServer | undefined;

afterEach(async () => {
  await started?.close();
  if (path.dirname(root) !== tempParent || !path.basename(root).startsWith(tempPrefix)) throw new Error('Invalid test root');
  await rm(root, { recursive: true, force: true });
});

it('authenticates workspace history, rejects paths outside roots, and never loads project contents', async () => {
  root = await mkdtemp(path.join(tempParent, tempPrefix));
  const allowed = path.join(root, 'allowed');
  const workspace = path.join(allowed, 'problem');
  const outside = path.join(root, 'outside');
  const audit = path.join(workspace, 'meta', 'mcp-audit');
  await mkdir(audit, { recursive: true });
  await mkdir(outside);
  await symlink(outside, path.join(allowed, 'escape'), 'junction');
  await writeFile(path.join(workspace, 'problem.json'), 'not a readable project');
  const id = '00000000-0000-4000-8000-000000000001';
  const snapshot = (content: string) => ({ content, sha256: createHash('sha256').update(content).digest('hex') });
  const edit = { version: 1, id, timestamp: '2026-12-17T00:00:00Z', language: 'english', section: 'legend',
    path: 'statements/english/legend.tex', before: snapshot('old'), after: snapshot('new') };
  await writeFile(path.join(audit, `${id}.json`), JSON.stringify(edit));
  started = await startServer({ port: 0, workspaceDir: allowed, profileStore: new ProfileStore(path.join(root, 'config.json')) });
  const { url, authToken } = started;
  const endpoint = (dir: string) => `${url}/api/workspace?${new URLSearchParams({ dir, view: 'mcp-history' })}`;
  const headers = { 'X-PYP-Token': authToken };
  expect((await fetch(endpoint(workspace))).status).toBe(401);
  expect((await fetch(endpoint(outside), { headers })).status).toBe(403);
  expect((await fetch(endpoint('escape'), { headers })).status).toBe(403);
  const response = await fetch(endpoint('problem'), { headers });
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await response.json()).toEqual({ exists: true, dir: workspace, mcpHistory: { entries: [edit], truncated: false } });
});
