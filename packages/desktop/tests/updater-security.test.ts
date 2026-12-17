import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AppUpdater,
  buildPortableUpdateScript,
  validateUpdateDownloadUrl,
  type AppUpdaterOptions,
  type GitHubReleaseAsset,
  type GitHubReleaseResponse,
} from '../src/updater.js';

const tempDirs: string[] = [];
afterEach(async () => {
  for (const dir of tempDirs.splice(0)) await fs.rm(dir, { recursive: true, force: true });
});

async function makeUpdater(options?: {
  asset?: Partial<GitHubReleaseAsset>;
  release?: Partial<GitHubReleaseResponse>;
  download?: () => Response | Promise<Response>;
  updater?: Partial<AppUpdaterOptions>;
}) {
  const downloadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'pyp-updater-security-'));
  tempDirs.push(downloadDir);
  const payload = Buffer.from('MZverified update contents');
  const asset = {
    name: 'PYP-Setup.exe',
    browser_download_url: 'https://github.com/owner/repo/releases/download/v2.0.0/PYP-Setup.exe',
    size: payload.length,
    digest: `sha256:${createHash('sha256').update(payload).digest('hex')}`,
    ...options?.asset,
  };
  const fetchImpl = vi.fn(async (url: string | URL | Request) => {
    if (String(url).includes('api.github.com')) return Response.json({ tag_name: 'v2.0.0', assets: [asset], ...options?.release });
    return options?.download?.() ?? new Response(payload, { headers: { 'content-type': 'application/octet-stream' } });
  });
  const spawnImpl = vi.fn(() => ({ unref: vi.fn() }));
  const onQuit = vi.fn();
  const updater = new AppUpdater({
    currentVersion: '1.0.0', isPackaged: true, isPortable: false, downloadDir,
    fetchImpl: fetchImpl as typeof fetch, spawnImpl, onQuit, quitDelayMs: 0,
    ...options?.updater,
  });
  return { updater, downloadDir, payload, fetchImpl, spawnImpl, onQuit };
}

describe('updater security regressions', () => {
  it.each([
    'https://github.com.attacker.example/update.exe', 'https://github.com:444/update.exe',
    'https://user:secret@github.com/update.exe', 'http://github.com/update.exe',
    'file:///C:/update.exe', 'https://evil.githubusercontent.com/update.exe',
  ])('blocks untrusted update URL %s', (url) => {
    expect(() => validateUpdateDownloadUrl(url)).toThrow();
  });

  it('blocks redirect targets before requesting untrusted hosts', async () => {
    const { updater, fetchImpl } = await makeUpdater({ download: () => new Response(null, {
      status: 302, headers: { location: 'https://attacker.example/update.exe' },
    }) });
    await updater.checkForUpdates();
    expect((await updater.downloadUpdate()).error).toMatch(/untrusted.*host/i);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('bounds redirect loops and validates metadata redirects too', async () => {
    const { updater, fetchImpl } = await makeUpdater({ download: () => new Response(null, {
      status: 302, headers: { location: '/loop' },
    }) });
    await updater.checkForUpdates();
    expect((await updater.downloadUpdate()).error).toMatch(/maximum redirect hops/);
    expect(fetchImpl).toHaveBeenCalledTimes(7);
    const metadataFetch = vi.fn(async () => new Response(null, {
      status: 302, headers: { location: 'https://attacker.example/metadata' },
    }));
    const metadataUpdater = new AppUpdater({ currentVersion: '1.0.0', fetchImpl: metadataFetch });
    expect((await metadataUpdater.checkForUpdates()).error).toMatch(/untrusted.*host/i);
    expect(metadataFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    { asset: { size: 0 }, error: /asset size/ },
    { asset: { size: 1024 * 1024 * 1024 + 1 }, error: /asset size/ },
    { asset: { digest: 'sha256:invalid' }, error: /asset digest/ },
    { asset: { browser_download_url: 'https://attacker.example/update.exe' }, error: /untrusted.*host/i },
  ])('rejects invalid release asset metadata: %j', async ({ asset, error }) => {
    const { updater } = await makeUpdater({ asset });
    expect((await updater.checkForUpdates()).error).toMatch(error);
  });

  it('caps metadata and aborts stalled metadata bodies', async () => {
    const bigMetadata = new AppUpdater({ currentVersion: '1.0.0', fetchImpl: vi.fn(async () => new Response('x'.repeat(2 * 1024 * 1024 + 1))) });
    expect((await bigMetadata.checkForUpdates()).error).toMatch(/metadata is too large/);
    const stalledMetadata = new AppUpdater({ currentVersion: '1.0.0', checkTimeoutMs: 40, fetchImpl: vi.fn(async () => new Response(new ReadableStream({ start() {} }))) });
    expect((await stalledMetadata.checkForUpdates()).status).toBe('error');
  });

  it.each([
    { headers: { 'content-type': 'text/html' }, body: 'MZbad', error: /content type/ },
    { headers: { 'content-length': '1' }, body: 'MZbad', error: /Content-Length/ },
    { headers: { 'content-encoding': 'gzip' }, body: 'MZbad', error: /Encoded update/ },
    { headers: {}, body: '<!doctype html>', error: /Windows executable/ },
    { headers: {}, body: 'MZ', error: /size mismatch/ },
    { headers: {}, body: 'MZ'.padEnd(100, 'x'), error: /exceeds release asset size/ },
  ])('rejects invalid downloads and removes partial files: %j', async ({ headers, body, error }) => {
    const { updater, downloadDir, spawnImpl, onQuit } = await makeUpdater({ download: () => new Response(Buffer.from(body), { headers }) });
    await updater.checkForUpdates();
    expect((await updater.downloadUpdate()).error).toMatch(error);
    expect(await fs.readdir(downloadDir)).toEqual([]);
    expect((await updater.installUpdate()).ok).toBe(false);
    expect(spawnImpl).not.toHaveBeenCalled();
    expect(onQuit).not.toHaveBeenCalled();
  });

  it('verifies published checksum and detects same-size tampering before installation', async () => {
    const mismatch = await makeUpdater({ asset: { digest: `sha256:${'0'.repeat(64)}` } });
    await mismatch.updater.checkForUpdates();
    expect((await mismatch.updater.downloadUpdate()).error).toMatch(/checksum mismatch/);
    expect(await fs.readdir(mismatch.downloadDir)).toEqual([]);
    const valid = await makeUpdater();
    await valid.updater.checkForUpdates();
    const state = await valid.updater.downloadUpdate();
    expect(state.status).toBe('downloaded');
    const changed = Buffer.from(valid.payload);
    changed[changed.length - 1] ^= 1;
    await fs.writeFile(state.downloadedPath!, changed);
    expect(await valid.updater.installUpdate()).toEqual({ ok: false, error: expect.stringMatching(/checksum changed/) });
    expect(valid.spawnImpl).not.toHaveBeenCalled();
    expect(valid.onQuit).not.toHaveBeenCalled();
  });

  it.each(['headers', 'body'])('times out stalled download %s without leaving partial files', async (stage) => {
    const { updater, downloadDir } = await makeUpdater({
      download: () => stage === 'headers' ? new Promise<Response>(() => {}) : new Response(new ReadableStream({ start() {} })),
      updater: { downloadIdleTimeoutMs: 40, downloadTimeoutMs: 1000 },
    });
    await updater.checkForUpdates();
    expect((await updater.downloadUpdate()).error).toMatch(/inactivity/);
    expect(await fs.readdir(downloadDir)).toEqual([]);
  });

  it('handles asynchronous launcher errors without quitting and permits retry', async () => {
    let fail = true;
    const launcher = vi.fn(() => {
      const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
      queueMicrotask(() => fail ? child.emit('error', new Error('Launcher denied')) : child.emit('spawn'));
      return child;
    });
    const { updater, onQuit } = await makeUpdater({ updater: { spawnImpl: launcher } });
    await updater.checkForUpdates();
    await updater.downloadUpdate();
    expect(await updater.installUpdate()).toEqual({ ok: false, error: 'Launcher denied' });
    expect(onQuit).not.toHaveBeenCalled();
    fail = false;
    expect((await updater.installUpdate()).ok).toBe(true);
    expect(onQuit).toHaveBeenCalledTimes(1);
  });

  it('preserves Unicode and literal shell characters in BOM-encoded portable scripts', async () => {
    const targetExe = path.resolve("\u0110\u1ec1 O'Brien & 100% ^ [draft]", 'PYP.exe');
    const { updater, spawnImpl, onQuit } = await makeUpdater({ updater: { isPortable: true, portableExecutableFile: targetExe } });
    await updater.checkForUpdates();
    await updater.downloadUpdate();
    expect((await updater.installUpdate()).ok).toBe(true);
    const args = spawnImpl.mock.calls[0]![1] as string[];
    expect(args).toEqual(expect.arrayContaining(['-NonInteractive', '-WindowStyle', 'Hidden', '-File']));
    const scriptPath = args.at(-1)!;
    const bytes = await fs.readFile(scriptPath);
    expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    const script = bytes.toString('utf8');
    expect(script).toContain(`$Target = '${targetExe.replace(/'/g, "''")}'`);
    expect(script).toContain('Copy-Item -LiteralPath $NewExe');
    expect(script).not.toMatch(/cmd\.exe|Invoke-Expression|Move-Item/);
    expect(onQuit).toHaveBeenCalledTimes(1);
    if (process.platform === 'win32') {
      const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const parseCommand = '$tokens = $null; $errors = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($args[0], [ref]$tokens, [ref]$errors); if ($errors.Count) { $errors | Out-String | Write-Error; exit 1 }';
      execFileSync(powershell, ['-NoProfile', '-NonInteractive', '-Command', `& { ${parseCommand} } '${scriptPath.replace(/'/g, "''")}'`], { windowsHide: true });
    }
  });

  it('rejects script process injection, remote paths, alternate streams and self-overwrite', () => {
    const valid = { pid: 123, targetExe: path.resolve('PYP.exe'), downloadedExe: path.resolve('Update.exe') };
    for (const pid of [0, -1, 1.5, Number.NaN]) expect(() => buildPortableUpdateScript({ ...valid, pid })).toThrow();
    for (const targetExe of ['\\\\server\\share\\PYP.exe', 'PYP.exe:stream', 'bad\npath']) expect(() => buildPortableUpdateScript({ ...valid, targetExe })).toThrow();
    expect(() => buildPortableUpdateScript({ ...valid, downloadedExe: valid.targetExe })).toThrow(/must differ/);
  });

  it.skipIf(process.platform !== 'win32').each([false, true])('executes Unicode portable replacement and cleanup, launcher failure: %s', async (failLaunch) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pyp-portable-script-'));
    tempDirs.push(root);
    const dir = path.join(root, "\u0110\u1ec1 O'Brien & 100% ^ [draft]");
    await fs.mkdir(dir);
    const targetExe = path.join(dir, 'PYP.exe');
    const downloadedExe = path.join(dir, 'Update.exe');
    const scriptPath = path.join(dir, 'replace.ps1');
    await fs.writeFile(targetExe, 'old version');
    await fs.writeFile(downloadedExe, 'new version');
    const original = buildPortableUpdateScript({ pid: 2147483647, targetExe, downloadedExe });
    const script = original.replace(/^  Start-Process .+$/m, failLaunch ? "  throw 'Test launcher failed'" : '  $null = $Target');
    expect(script).not.toBe(original);
    await fs.writeFile(scriptPath, `\uFEFF${script}`, 'utf8');
    const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const execute = () => execFileSync(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], {
      windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (failLaunch) expect(execute).toThrow();
    else execute();
    expect(await fs.readFile(targetExe, 'utf8')).toBe(failLaunch ? 'old version' : 'new version');
    expect(await fs.readFile(downloadedExe, 'utf8')).toBe('new version');
    expect((await fs.readdir(dir)).sort()).toEqual(['PYP.exe', 'Update.exe']);
  });
});
