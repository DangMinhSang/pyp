import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PolygonClient, ProfileStore } from '@pyp/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startServer, type StartedServer } from '../src/index.js';

describe('workspace publish and init hardening', () => {
  const publishPath = '/api/workspace/publish';
  const createPath = `${publishPath}/create`;
  const initPath = '/api/workspace/init';
  let root: string;
  let workspace: string;
  let profileStore: ProfileStore;
  let started: StartedServer;
  let waitForCreate: Promise<void> | undefined;
  const polygonFetch = vi.fn<typeof globalThis.fetch>();

  const post = (route: string, body: unknown, auth: Record<string, string> = { 'X-PYP-Token': started.authToken }) =>
    fetch(`${started.url}${route}`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  beforeEach(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'pyp-publish-hardening-'));
    workspace = path.join(root, 'workspace');
    fs.mkdirSync(workspace);
    profileStore = new ProfileStore(path.join(root, 'config.json'));
    profileStore.saveProfile({ name: 'active', apiKey: 'active-key', apiSecret: 'fixture-secret', apiUrl: 'https://active.invalid/api' });
    profileStore.saveProfile({ name: 'selected', apiKey: 'selected-key', apiSecret: 'fixture-secret', apiUrl: 'https://selected.invalid/api', pin: 'selected-pin' });
    waitForCreate = undefined;
    polygonFetch.mockReset();
    polygonFetch.mockImplementation(async (input) => {
      const method = new URL(String(input)).pathname.split('/').pop();
      if (method !== 'problem.create' && method !== 'problem.updateInfo') {
        throw new Error(`Unexpected Polygon method: ${method}`);
      }
      if (method === 'problem.create') await waitForCreate;
      return Response.json({ status: 'OK', result: method === 'problem.create' ? { id: 1234 } : null });
    });
    started = await startServer({
      port: 0,
      workspaceDir: workspace,
      disableStatic: true,
      profileStore,
      clientFactory: (options) => new PolygonClient({ ...options, fetch: polygonFetch, maxRetries: 0 }),
    });
    expect((await post(initPath, { name: 'Draft', includeLibraries: false })).status).toBe(200);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await started?.close();
    if (root) fs.rmSync(root, { recursive: true, force: true });
  });

  it('rejects invalid publish options before touching draft or Polygon', async () => {
    const manifest = path.join(workspace, 'problem.json');
    const original = fs.readFileSync(manifest, 'utf8');
    for (const [options, error] of [
      [{ create: 'false' }, /create/],
      [{ create: false }, /create/],
      [{ clearEmptyScript: 'false' }, /clearEmptyScript/],
      [{ commit: null }, /commit/],
      [{ problemId: Number.MAX_SAFE_INTEGER + 1 }, /problemId/],
      [{ problemId: true }, /problemId/],
      [{ problemId: 1234 }, /not both/],
      [{ languages: [] }, /languages/],
      [{ languages: ['  '] }, /languages/],
      [{ languages: [42] }, /languages/],
      [{ sections: [] }, /sections/],
      [{ sections: ['unknown-section'] }, /sections/],
      [{ sections: ['info', {}] }, /sections/],
    ] as const) {
      const response = await post(createPath, { profile: 'selected', ...options });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ ok: false, error: expect.stringMatching(error), steps: [] });
    }
    expect((await post(publishPath, [])).status).toBe(400);
    expect(fs.readFileSync(manifest, 'utf8')).toBe(original);
    expect(fs.existsSync(path.join(workspace, '.pyp-publish.lock'))).toBe(false);
    expect(polygonFetch).not.toHaveBeenCalled();
  });

  it('rejects absent, unknown, and mismatched explicit profiles without falling back', async () => {
    for (const profile of [undefined, ' ', [], 'deleted']) {
      for (const route of [publishPath, createPath]) {
        const response = await post(route, { profile, create: true, sections: ['info'] });
        expect(response.status).toBe(400);
        expect(await response.json()).toMatchObject({ ok: false, error: expect.stringMatching(/profile/i) });
      }
    }
    const active = profileStore.resolveProfile('active');
    vi.spyOn(profileStore, 'resolveProfile').mockReturnValueOnce(active);
    const mismatch = await post(createPath, { profile: 'selected', sections: ['info'] });
    expect(mismatch.status).toBe(400);
    expect(await mismatch.json()).toMatchObject({ ok: false, error: expect.stringMatching(/does not match/) });
    expect(polygonFetch).not.toHaveBeenCalled();
  });

  it('pins selected credentials and endpoint across async creation and push', async () => {
    let finishCreate!: () => void;
    waitForCreate = new Promise<void>((resolve) => { finishCreate = resolve; });
    const pending = post(createPath, {
      profile: ' selected ', sections: ['info'], apiUrl: 'https://ignored.invalid/api', apiKey: 'ignored-key',
    });
    try {
      await vi.waitFor(() => expect(polygonFetch).toHaveBeenCalledTimes(1));
      profileStore.setActiveProfile('selected');
      profileStore.saveProfile({ name: 'selected', apiKey: 'rotated-key', apiUrl: 'https://rotated.invalid/api', pin: 'rotated-pin' });
    } finally {
      finishCreate();
    }
    const response = await pending;
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, created: true, problemId: 1234 });
    expect(JSON.parse(fs.readFileSync(path.join(workspace, 'problem.json'), 'utf8')).problemId).toBe(1234);
    expect(polygonFetch.mock.calls.map(([url]) => String(url))).toEqual([
      'https://selected.invalid/api/problem.create', 'https://selected.invalid/api/problem.updateInfo',
    ]);
    for (const [, options] of polygonFetch.mock.calls) {
      expect(new URLSearchParams(String(options?.body)).get('apiKey')).toBe('selected-key');
    }
    const update = new URLSearchParams(String(polygonFetch.mock.calls[1]?.[1]?.body));
    expect(update.get('pin')).toBe('selected-pin');
    expect(update.get('problemId')).toBe('1234');
  });

  it('keeps auth, origin and workspace scope checks on both write paths', async () => {
    const outside = path.join(root, 'outside');
    for (const route of [publishPath, createPath, initPath]) {
      const body = { dir: outside, profile: 'selected', create: true, token: started.authToken };
      expect((await post(route, body, {})).status).toBe(401);
      expect((await post(`${route}?token=${started.authToken}`, body, {})).status).toBe(401);
      expect((await post(route, body, { 'X-PYP-Token': 'wrong-token' })).status).toBe(401);
      const bearer = { Authorization: `Bearer ${started.authToken}` };
      expect((await post(route, body, { ...bearer, Origin: 'https://foreign.invalid' })).status).toBe(403);
      const confined = await post(route, body, { ...bearer, Origin: started.url });
      expect(confined.status).toBe(403);
      expect(await confined.json()).toMatchObject({ error: expect.stringContaining('outside allowed root') });
    }
    expect(fs.existsSync(outside)).toBe(false);
    expect(polygonFetch).not.toHaveBeenCalled();
  });

  it('rejects malformed init options and honors valid checker and language options', async () => {
    const dir = path.join(workspace, 'starter');
    for (const options of [
      { checker: null }, { checker: '  ' }, { checker: 'missing' }, { includeLibraries: 'false' },
      { interactive: 'false' }, { overwrite: 1 }, { problemId: '42' }, { languages: 'english' },
      { languages: [' '] }, { languages: ['../meta'] },
    ]) {
      expect((await post(initPath, { dir, ...options })).status).toBe(400);
      expect(fs.existsSync(dir)).toBe(false);
    }
    const response = await post(initPath, { dir, checker: ' custom ', includeLibraries: false, languages: ['en', 'zh-CN'] });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, project: { checker: 'checker.cpp' } });
    expect(fs.readdirSync(path.join(dir, 'statements')).sort()).toEqual(['chinese', 'english']);
    expect(fs.existsSync(path.join(dir, 'files', 'source', 'checker.cpp'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'testlib.h'))).toBe(false);
  });
});
