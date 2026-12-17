import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { AppUpdater, buildPortableUpdateScript, type AppUpdaterOptions } from '../src/updater.js';

const tempDirs: string[] = [];
const payload = Buffer.from('MZverified payload');
const replacement = Buffer.from('MZmodified payload');
const assetUrl = 'https://github.com/owner/repo/releases/download/v2.0.0/PYP.exe';

async function makeTempDir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pyp-final-security-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) await fs.rm(dir, { recursive: true, force: true });
});

async function makeUpdater(options: Partial<AppUpdaterOptions> = {}) {
  const downloadDir = await makeTempDir();
  let currentPayload = payload;
  const serveDownload = vi.fn((): Response => new Response(currentPayload));
  const spawnImpl = vi.fn((_command: string, _args: readonly string[]) => ({}));
  const updater = new AppUpdater({
    currentVersion: '1.0.0', downloadDir, isPackaged: true, isPortable: false, spawnImpl,
    fetchImpl: async (url) => String(url) === assetUrl ? serveDownload() : Response.json({
      tag_name: 'v2.0.0',
      assets: [{
        name: 'PYP.exe', browser_download_url: assetUrl, size: currentPayload.length,
        digest: `sha256:${createHash('sha256').update(currentPayload).digest('hex')}`,
      }],
    }),
    ...options,
  });
  return { updater, downloadDir, serveDownload, spawnImpl, changeAsset: () => { currentPayload = replacement; } };
}

function runPortableScript(scriptPath: string) {
  const powershell = path.join(process.env.SystemRoot || 'C:\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  execFileSync(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], {
    windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'],
  });
}

it('invalidates a downloaded asset when the digest changes under the same release tag', async () => {
  const { updater, spawnImpl, changeAsset } = await makeUpdater();
  expect((await updater.checkForUpdates()).status).toBe('available');
  expect((await updater.downloadUpdate()).status).toBe('downloaded');
  expect((await updater.checkForUpdates()).status).toBe('downloaded');
  changeAsset();
  const recheck = updater.checkForUpdates();
  const install = updater.installUpdate();
  expect((await recheck).status).toBe('available');
  expect((await install).ok).toBe(false);
  expect(spawnImpl).not.toHaveBeenCalled();
  const downloaded = await updater.downloadUpdate();
  expect(downloaded.status).toBe('downloaded');
  expect(await fs.readFile(downloaded.downloadedPath!)).toEqual(replacement);
});

it('cleans up an interrupted body without Content-Length and accepts a clean retry', async () => {
  let streamController: ReadableStreamDefaultController<Uint8Array>;
  const disconnected = vi.fn(() => streamController.error(new Error('Update stream disconnected')));
  const { updater, downloadDir, serveDownload } = await makeUpdater({
    onStateChange: (state) => {
      if (state.status === 'downloading' && state.progress?.transferred === 4) disconnected();
    },
  });
  serveDownload.mockReturnValueOnce(new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      streamController = controller;
      controller.enqueue(payload.subarray(0, 4));
    },
  })));
  await updater.checkForUpdates();
  expect(await updater.downloadUpdate()).toMatchObject({ status: 'error', error: 'Update stream disconnected' });
  expect(disconnected).toHaveBeenCalledTimes(1);
  expect(await fs.readdir(downloadDir)).toEqual([]);
  expect(await updater.downloadUpdate()).toMatchObject({ status: 'downloaded', progress: { percent: 100, total: payload.length } });
});

it.skipIf(process.platform !== 'win32')('rejects a same-size substitution after the portable launcher handoff', async () => {
  const targetDir = await makeTempDir();
  const targetExe = path.join(targetDir, 'PYP.exe');
  await fs.writeFile(targetExe, 'old version');
  const { updater, spawnImpl } = await makeUpdater({ isPortable: true, portableExecutableFile: targetExe, pid: 2147483647 });
  await updater.checkForUpdates();
  const state = await updater.downloadUpdate();
  expect((await updater.installUpdate()).ok).toBe(true);
  const scriptPath = spawnImpl.mock.calls[0]![1].at(-1)!;
  await fs.writeFile(state.downloadedPath!, replacement);
  expect(() => runPortableScript(scriptPath)).toThrow(/Staged update checksum mismatch/);
  expect(await fs.readFile(targetExe, 'utf8')).toBe('old version');
  expect(await fs.readdir(targetDir)).toEqual(['PYP.exe']);
});

it.skipIf(process.platform !== 'win32')('retries a locked portable target with smart quotes and rolls back on restart failure', async () => {
  const root = await makeTempDir();
  const dir = path.join(root, "\u0110\u1ec1 O'Brien \u2018draft\u2019\u201a\u201b & 100% [portable]");
  await fs.mkdir(dir);
  const targetExe = path.join(dir, 'PYP.exe');
  const downloadedExe = path.join(dir, 'Update.exe');
  const scriptPath = path.join(dir, 'replace.ps1');
  await fs.writeFile(targetExe, 'old version');
  await fs.writeFile(downloadedExe, payload);
  const original = buildPortableUpdateScript({ pid: 2147483647, targetExe, downloadedExe });
  const script = original.replace('  Invoke-WithRetry {\r\n    if (Test-Path -LiteralPath $Target)', [
    '  $script:TargetLock = [System.IO.File]::Open($Target, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read)',
    '  Invoke-WithRetry {',
    '    if (Test-Path -LiteralPath $Target)',
  ].join('\r\n'));
  expect(script).not.toBe(original);
  const hooks = [
    'function Start-Sleep { $script:TargetLock.Dispose(); $script:Retried = $true }',
    'function Start-Process {',
    "  if (-not $script:Retried) { throw 'Expected target lock retry' }",
    "  if (([System.IO.File]::ReadAllText($Target)) -ne 'MZverified payload') { throw 'Wrong replacement' }",
    "  throw 'Test restart failed after retry'",
    '}',
  ];
  await fs.writeFile(scriptPath, `\uFEFF${[...hooks, script].join('\r\n')}`, 'utf8');
  expect(() => runPortableScript(scriptPath)).toThrow(/Test restart failed after retry/);
  expect(await fs.readFile(targetExe, 'utf8')).toBe('old version');
  expect((await fs.readdir(dir)).sort()).toEqual(['PYP.exe', 'Update.exe']);
});
