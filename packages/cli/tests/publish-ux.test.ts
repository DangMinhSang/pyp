import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PolygonClient, ProfileStore } from '@pyp/core';
import { createTranslator } from '@pyp/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runCli } from '../src/index.js';

describe('init and publish CLI UX', () => {
  const t = createTranslator('en');
  const name = 'B\u00e0i to\u00e1n \u7af6\u6280';
  const fetchPolygon = vi.fn<typeof fetch>();
  const clientFactory = vi.fn((options: ConstructorParameters<typeof PolygonClient>[0]) =>
    new PolygonClient({ ...options, fetch: fetchPolygon, maxRetries: 0 })
  );
  let tmpDir: string;
  let dir: string;
  let profileStore: ProfileStore;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyp-publish-ux-'));
    dir = path.join(tmpDir, name);
    profileStore = new ProfileStore(path.join(tmpDir, 'config.json'));
    vi.stubEnv('POLYGON_API_KEY', '');
    vi.stubEnv('POLYGON_API_SECRET', '');
    fetchPolygon.mockReset();
    clientFactory.mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function execCli(args: string[]) {
    const outLines: string[] = [];
    const errLines: string[] = [];
    const previousExitCode = process.exitCode;
    process.exitCode = 0;
    try {
      await runCli(['node', 'pyp', ...args], {
        profileStore,
        clientFactory,
        initialLang: 'en',
        stdout: (text) => outLines.push(text),
        stderr: (text) => errLines.push(text),
        exitOverride: true,
      });
      return { stdout: outLines.join('\n'), stderr: errLines.join('\n'), exitCode: process.exitCode };
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 'commander.helpDisplayed') {
        throw error;
      }
      return { stdout: outLines.join('\n'), stderr: errLines.join('\n'), exitCode: 0 };
    } finally {
      process.exitCode = previousExitCode;
    }
  }

  function configureProfile() {
    profileStore.saveProfile({ name: 'test', apiKey: 'test-key', apiSecret: 'test-secret' });
  }

  async function initWorkspace() {
    const result = await execCli(['--json', 'init', dir, '--name', name, '--langs', 'vi', '--no-libraries']);
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, dir, project: { name } });
  }

  it.each([
    ['init', ['--checker <preset>', '--no-libraries', '--list-checkers']],
    ['publish', ['--create', '--problem-id <id>']],
  ])('shows %s help on a fresh install', async (command, flags) => {
    const result = await execCli([command, '--help']);
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
    expect(result.stdout).toContain(`Usage: pyp ${command} [options] [dir]`);
    for (const flag of flags) expect(result.stdout).toContain(flag);
    expect(clientFactory).not.toHaveBeenCalled();
  });

  it('lists checker presets as one JSON document without creating a workspace', async () => {
    const result = await execCli(['--json', 'init', dir, '--list-checkers']);
    expect(result).toMatchObject({ exitCode: 0, stderr: '' });
    const data = JSON.parse(result.stdout);
    expect(data.defaultChecker).toBe('tokens');
    expect(data.checkers).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: data.defaultChecker }),
      expect.objectContaining({ id: 'custom' }),
    ]));
    expect(fs.existsSync(dir)).toBe(false);
    expect(clientFactory).not.toHaveBeenCalled();
  });

  it('reports first-run missing credentials as JSON and leaves the workspace untouched', async () => {
    await initWorkspace();
    const manifestPath = path.join(dir, 'problem.json');
    const before = fs.readFileSync(manifestPath, 'utf8');
    const result = await execCli(['--json', 'publish', dir, '--create']);
    expect(result).toMatchObject({ exitCode: 1, stdout: '' });
    expect(JSON.parse(result.stderr)).toEqual({ ok: false, error: t('cli.errNoProfile') });
    const human = await execCli(['publish', dir, '--create']);
    expect(human).toMatchObject({ exitCode: 1, stdout: '' });
    expect(human.stderr).toContain('pyp auth add');
    expect(fs.readFileSync(manifestPath, 'utf8')).toBe(before);
    expect(clientFactory).not.toHaveBeenCalled();
  });

  it.each([
    [['--create', '--problem-id', '17'], /--problem-id.*--create/],
    [['--problem-id', '17', '--problem-id', '18'], /--problem-id only once/],
    [['--problem-id', '9007199254740992'], /Invalid problem ID/],
  ])('rejects ambiguous or unsafe publish flags %j before any remote work', async (flags, message) => {
    const result = await execCli(['--json', 'publish', dir, ...flags]);
    expect(result).toMatchObject({ exitCode: 1, stdout: '' });
    expect(JSON.parse(result.stderr)).toEqual({ ok: false, error: expect.stringMatching(message) });
    expect(fs.existsSync(dir)).toBe(false);

    await initWorkspace();
    configureProfile();
    expect(await execCli(['--json', 'publish', dir, ...flags])).toEqual(result);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'problem.json'), 'utf8')).problemId).toBeUndefined();
    expect(clientFactory).not.toHaveBeenCalled();
  });

  it('does not save an invalid remembered problem ID during init', async () => {
    const result = await execCli(['--json', 'init', dir, '--problem-id', '0']);
    expect(result).toMatchObject({ exitCode: 1, stdout: '' });
    expect(JSON.parse(result.stderr)).toEqual({ ok: false, error: t('cli.errInvalidProblemId', { id: '0' }) });
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('returns partial failure as JSON, preserves UTF-8, and reuses the created ID on retry', async () => {
    await initWorkspace();
    configureProfile();
    let failStatement = true;
    const requests: Array<{ method: string; params: URLSearchParams }> = [];
    fetchPolygon.mockImplementation(async (url, init) => {
      const method = path.posix.basename(new URL(String(url)).pathname);
      const params = new URLSearchParams(String(init?.body));
      requests.push({ method, params });
      if (method === 'problem.create') return Response.json({ status: 'OK', result: { id: 17 } });
      if (method === 'problem.saveStatement' && failStatement) {
        return Response.json({ status: 'FAILED', comment: 'Statement rejected' });
      }
      return Response.json({ status: 'OK' });
    });

    const args = ['--json', 'publish', dir, '--create', '--sections', 'info,statements'];
    const failed = await execCli(args);
    expect(failed).toMatchObject({ exitCode: 1, stderr: '' });
    expect(JSON.parse(failed.stdout)).toMatchObject({
      ok: false,
      created: true,
      problemId: 17,
      steps: [
        { section: 'info', status: 'ok' },
        { section: 'statements', status: 'error', message: expect.stringContaining('Statement rejected') },
      ],
    });
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'problem.json'), 'utf8'))).toMatchObject({ problemId: 17, name });

    failStatement = false;
    const retried = await execCli(args);
    expect(retried).toMatchObject({ exitCode: 0, stderr: '' });
    expect(JSON.parse(retried.stdout)).toMatchObject({ ok: true, created: false, problemId: 17 });
    const createCalls = requests.filter(({ method }) => method === 'problem.create');
    expect(createCalls.map(({ params }) => params.get('name'))).toEqual([name]);
    const statementCalls = requests.filter(({ method }) => method === 'problem.saveStatement');
    expect(statementCalls.map(({ params }) => [params.get('problemId'), params.get('name')])).toEqual([
      ['17', name], ['17', name],
    ]);
  });

  it('returns a nonzero exit code for a partial push to an explicit ID', async () => {
    await initWorkspace();
    configureProfile();
    fetchPolygon
      .mockResolvedValueOnce(Response.json({ status: 'OK' }))
      .mockResolvedValueOnce(Response.json({ status: 'FAILED', comment: 'Statement rejected' }));

    const result = await execCli(['--json', 'push', '17', dir, '--sections', 'info,statements']);
    expect(result).toMatchObject({ exitCode: 1, stderr: '' });
    expect(JSON.parse(result.stdout)).toMatchObject({
      ok: false,
      problemId: 17,
      steps: [{ section: 'info', status: 'ok' }, { section: 'statements', status: 'error' }],
    });
  });
});
