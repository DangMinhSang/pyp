import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IPC_CHANNELS } from '../src/channels.js';
import { createIpcHandlers, registerIpcHandlers } from '../src/ipc.js';
import {
  AppUpdater,
  buildPortableUpdateScript,
  compareSemver,
  selectReleaseAsset,
  validateUpdateDownloadUrl,
  type GitHubReleaseAsset,
} from '../src/updater.js';
import type {
  AppUpdateState,
  DesktopDialogApi,
  DesktopShellApi,
  PypCoreAdapter,
} from '../src/types.js';

const tempDirs: string[] = [];
const servers: http.Server[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function startMockServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
): Promise<string> {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as AddressInfo;
  return `http://127.0.0.1:${addr.port}`;
}

afterEach(async () => {
  while (servers.length > 0) {
    const srv = servers.pop()!;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('@pyp/desktop AppUpdater helpers', () => {
  it('compares SemVer strings accurately (with leading v, patch/minor/major, prereleases)', () => {
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('v1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('v1.0.1', '1.0.0')).toBeGreaterThan(0);
    expect(compareSemver('1.1.0', '1.0.9')).toBeGreaterThan(0);
    expect(compareSemver('2.0.0', '1.99.99')).toBeGreaterThan(0);
    expect(compareSemver('1.0.0', '1.0.1')).toBeLessThan(0);
    expect(compareSemver('1.1.0', '1.1.0-rc.1')).toBeGreaterThan(0);
    expect(compareSemver('1.1.0-beta.2', '1.1.0-beta.1')).toBeGreaterThan(0);
    expect(compareSemver('1.1.0-beta.1', '1.1.0-alpha.9')).toBeGreaterThan(0);
  });

  it('selects Portable vs NSIS Setup .exe assets properly and ignores non-.exe artifacts', () => {
    const assets: GitHubReleaseAsset[] = [
      {
        name: 'PYP-Push-Your-Problem-1.1.0-x64-Setup.exe.blockmap',
        browser_download_url: 'https://github.com/DangMinhSang/pyp/releases/download/v1.1.0/setup.blockmap',
        size: 1024,
      },
      {
        name: 'pyp-polygon-1.1.0.tgz',
        browser_download_url: 'https://github.com/DangMinhSang/pyp/releases/download/v1.1.0/pyp.tgz',
        size: 90000,
      },
      {
        name: 'PYP-Push-Your-Problem-1.1.0-x64-Portable.exe',
        browser_download_url: 'https://github.com/DangMinhSang/pyp/releases/download/v1.1.0/portable.exe',
        size: 85_000_000,
      },
      {
        name: 'PYP-Push-Your-Problem-1.1.0-x64-Setup.exe',
        browser_download_url: 'https://github.com/DangMinhSang/pyp/releases/download/v1.1.0/setup.exe',
        size: 92_000_000,
      },
    ];

    expect(selectReleaseAsset(assets, true)?.name).toBe(
      'PYP-Push-Your-Problem-1.1.0-x64-Portable.exe',
    );
    expect(selectReleaseAsset(assets, false)?.name).toBe(
      'PYP-Push-Your-Problem-1.1.0-x64-Setup.exe',
    );
    expect(selectReleaseAsset([], false)).toBeUndefined();
  });

  it('enforces HTTPS GitHub host allowlist on download URLs in production mode', () => {
    expect(
      validateUpdateDownloadUrl(
        'https://github.com/DangMinhSang/pyp/releases/download/v1.1.0/Setup.exe',
      ),
    ).toContain('https://github.com/');
    expect(
      validateUpdateDownloadUrl(
        'https://objects.githubusercontent.com/github-production-release-asset-123/Setup.exe',
      ),
    ).toContain('githubusercontent.com');

    expect(() =>
      validateUpdateDownloadUrl('http://github.com/DangMinhSang/pyp/releases/Setup.exe'),
    ).toThrow(/HTTPS/i);
    expect(() =>
      validateUpdateDownloadUrl('https://evil.example.com/malware.exe'),
    ).toThrow(/untrusted/i);
    expect(
      validateUpdateDownloadUrl('http://127.0.0.1:4567/Setup.exe', true),
    ).toBe('http://127.0.0.1:4567/Setup.exe');
  });

  it('generates a Unicode-safe rollback-capable Windows Portable PowerShell script', () => {
    const script = buildPortableUpdateScript({
      pid: 4242,
      targetExe: 'C:\\Apps\\PYP-Portable.exe',
      downloadedExe: 'C:\\Temp\\pyp-updates\\PYP-1.1.0-Portable.exe',
    });
    expect(script).toContain('$OldPid = 4242');
    expect(script).toContain('Get-Process -Id $OldPid');
    expect(script).toContain('[System.IO.File]::Replace($Staged, $Target, $Backup)');
    expect(script).toContain('[System.IO.File]::Replace($Backup, $Target, [NullString]::Value)');
    expect(script).toContain('Start-Process -FilePath $Target');
    expect(script).toContain('Remove-Item -LiteralPath $ScriptPath');
  });
});

describe('@pyp/desktop AppUpdater end-to-end with mock HTTP server', () => {
  it('checks release, streams download with progress callbacks, verifies size, and installs in NSIS / Portable / Dev modes', async () => {
    const downloadDir = await makeTempDir('pyp-updater-dl-');
    const payloadChunkA = Buffer.alloc(64 * 1024, 0x41);
    payloadChunkA.write('MZ');
    const payloadChunkB = Buffer.alloc(64 * 1024, 0x42);
    const fullPayload = Buffer.concat([payloadChunkA, payloadChunkB]);

    let receivedUserAgent = '';
    const baseUrl = await startMockServer((req, res) => {
      receivedUserAgent = String(req.headers['user-agent'] || '');
      if (req.url === '/releases/latest') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            tag_name: 'v1.2.0',
            name: 'PYP v1.2.0 — Faster & Cleaner',
            body: '## Highlights\n- In-app auto updater\n- Global prefetch cache',
            published_at: '2026-12-16T00:00:00Z',
            html_url: 'https://github.com/DangMinhSang/pyp/releases/tag/v1.2.0',
            assets: [
              {
                name: 'PYP-Push-Your-Problem-1.2.0-x64-Setup.exe',
                browser_download_url: `${baseUrl}/assets/setup.exe`,
                size: fullPayload.length,
              },
              {
                name: 'PYP-Push-Your-Problem-1.2.0-x64-Portable.exe',
                browser_download_url: `${baseUrl}/assets/portable.exe`,
                size: fullPayload.length,
              },
            ],
          }),
        );
        return;
      }

      if (req.url === '/assets/setup.exe' || req.url === '/assets/portable.exe') {
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(fullPayload.length),
        });
        res.write(payloadChunkA);
        setTimeout(() => {
          res.end(payloadChunkB);
        }, 25);
        return;
      }

      res.writeHead(404);
      res.end('Not Found');
    });

    const states: AppUpdateState[] = [];
    const spawnCalls: Array<{ cmd: string; args: readonly string[] }> = [];
    const onQuit = vi.fn();

    // 1. Packaged NSIS Setup mode
    const nsisUpdater = new AppUpdater({
      currentVersion: '1.0.0',
      apiUrl: `${baseUrl}/releases/latest`,
      isPackaged: true,
      isPortable: false,
      downloadDir,
      progressThrottleMs: 0,
      allowInsecureTestUrls: true,
      quitDelayMs: 0,
      onStateChange: (s) => states.push(s),
      onQuit,
      spawnImpl: (cmd, args) => {
        spawnCalls.push({ cmd, args });
        return { unref: vi.fn() };
      },
    });

    const checked = await nsisUpdater.checkForUpdates();
    expect(receivedUserAgent).toBe('PYP-Desktop/1.0.0');
    expect(checked.status).toBe('available');
    expect(checked.latestVersion).toBe('1.2.0');
    expect(checked.assetName).toBe('PYP-Push-Your-Problem-1.2.0-x64-Setup.exe');
    expect(checked.isPortable).toBe(false);

    const downloaded = await nsisUpdater.downloadUpdate();
    expect(downloaded.status).toBe('downloaded');
    expect(downloaded.progress?.percent).toBe(100);
    expect(downloaded.progress?.transferred).toBe(fullPayload.length);
    expect(downloaded.downloadedPath).toBe(
      path.join(downloadDir, 'PYP-Push-Your-Problem-1.2.0-x64-Setup.exe'),
    );
    const savedBytes = await fs.readFile(downloaded.downloadedPath!);
    expect(savedBytes.equals(fullPayload)).toBe(true);
    expect(states.some((s) => s.status === 'downloading')).toBe(true);

    const installRes = await nsisUpdater.installUpdate();
    expect(installRes.ok).toBe(true);
    expect(spawnCalls).toHaveLength(1);
    expect(spawnCalls[0]!.cmd).toBe(downloaded.downloadedPath);
    expect(onQuit).toHaveBeenCalledTimes(1);

    // 2. Packaged Portable mode
    const portableSpawnCalls: Array<{ cmd: string; args: readonly string[] }> = [];
    const portableQuit = vi.fn();
    const portableUpdater = new AppUpdater({
      currentVersion: '1.0.0',
      apiUrl: `${baseUrl}/releases/latest`,
      isPackaged: true,
      isPortable: true,
      portableExecutableFile: path.join(downloadDir, 'Current-PYP-Portable.exe'),
      downloadDir,
      progressThrottleMs: 0,
      allowInsecureTestUrls: true,
      quitDelayMs: 0,
      pid: 9999,
      onQuit: portableQuit,
      spawnImpl: (cmd, args) => {
        portableSpawnCalls.push({ cmd, args });
        return { unref: vi.fn() };
      },
    });

    const pCheck = await portableUpdater.checkForUpdates();
    expect(pCheck.assetName).toBe('PYP-Push-Your-Problem-1.2.0-x64-Portable.exe');
    await portableUpdater.downloadUpdate();
    const pInstall = await portableUpdater.installUpdate();
    expect(pInstall.ok).toBe(true);
    expect(portableSpawnCalls).toHaveLength(1);
    expect(portableSpawnCalls[0]!.args).toContain('Hidden');
    const cmdScriptPath = portableSpawnCalls[0]!.args.at(-1)!;
    expect(cmdScriptPath).toMatch(/\.ps1$/);
    const cmdContent = await fs.readFile(cmdScriptPath, 'utf8');
    expect(cmdContent.charCodeAt(0)).toBe(0xfeff);
    expect(cmdContent).toContain('$OldPid = 9999');
    expect(cmdContent).toContain('Current-PYP-Portable.exe');
    expect(portableQuit).toHaveBeenCalledTimes(1);

    // 3. Unpackaged dev mode -> reveals downloaded file cleanly without quitting
    const revealInFolder = vi.fn();
    const devUpdater = new AppUpdater({
      currentVersion: '1.0.0',
      apiUrl: `${baseUrl}/releases/latest`,
      isPackaged: false,
      isPortable: false,
      downloadDir,
      allowInsecureTestUrls: true,
      revealInFolder,
    });
    await devUpdater.checkForUpdates();
    const devDl = await devUpdater.downloadUpdate();
    const devInstall = await devUpdater.installUpdate();
    expect(devInstall.ok).toBe(true);
    expect(revealInFolder).toHaveBeenCalledWith(devDl.downloadedPath);
  });

  it('reports up-to-date when currentVersion >= latestVersion and handles HTTP errors cleanly', async () => {
    const baseUrl = await startMockServer((req, res) => {
      if (req.url === '/up-to-date') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            tag_name: 'v1.0.0',
            name: 'v1.0.0',
            body: 'Initial release',
            assets: [],
          }),
        );
        return;
      }
      res.writeHead(500);
      res.end('Internal Server Error');
    });

    const upToDateUpdater = new AppUpdater({
      currentVersion: '1.0.0',
      apiUrl: `${baseUrl}/up-to-date`,
      allowInsecureTestUrls: true,
    });
    const res1 = await upToDateUpdater.checkForUpdates();
    expect(res1.status).toBe('up-to-date');
    expect(res1.latestVersion).toBe('1.0.0');

    // Silent error stays idle; interactive error sets status='error'
    const failingUpdater = new AppUpdater({
      currentVersion: '1.0.0',
      apiUrl: `${baseUrl}/broken`,
      allowInsecureTestUrls: true,
    });
    const silentRes = await failingUpdater.checkForUpdates({ silent: true });
    expect(silentRes.status).toBe('idle');

    const loudRes = await failingUpdater.checkForUpdates();
    expect(loudRes.status).toBe('error');
    expect(loudRes.error).toContain('HTTP 500');
  });

  it('wires updater IPC handlers cleanly through createIpcHandlers and registerIpcHandlers', async () => {
    const mockUpdater = {
      getState: vi.fn<() => AppUpdateState>(() => ({
        status: 'available',
        currentVersion: '1.0.0',
        latestVersion: '1.1.0',
      })),
      checkForUpdates: vi.fn(async () => ({
        status: 'available' as const,
        currentVersion: '1.0.0',
        latestVersion: '1.1.0',
      })),
      downloadUpdate: vi.fn(async () => ({
        status: 'downloaded' as const,
        currentVersion: '1.0.0',
        latestVersion: '1.1.0',
        downloadedPath: '/tmp/setup.exe',
      })),
      installUpdate: vi.fn(async () => ({ ok: true, message: 'Launching installer' })),
    };

    const dummyCore = { getVersion: () => '1.0.0' } as unknown as PypCoreAdapter;
    const dummyDialog = {} as DesktopDialogApi;
    const dummyShell = {} as DesktopShellApi;

    const handlers = createIpcHandlers({
      core: dummyCore,
      dialog: dummyDialog,
      shell: dummyShell,
      updater: mockUpdater,
    });

    expect((await handlers.getUpdateState()).latestVersion).toBe('1.1.0');
    expect((await handlers.checkForUpdates()).status).toBe('available');
    expect((await handlers.downloadUpdate()).status).toBe('downloaded');
    expect((await handlers.installUpdate()).ok).toBe(true);

    const registered = new Map<string, (...args: unknown[]) => unknown>();
    registerIpcHandlers(
      {
        handle: (ch, fn) => {
          registered.set(ch, fn);
        },
        removeHandler: (ch) => {
          registered.delete(ch);
        },
      },
      handlers,
    );
    expect(registered.has(IPC_CHANNELS.UPDATER_GET_STATE)).toBe(true);
    expect(registered.has(IPC_CHANNELS.UPDATER_CHECK)).toBe(true);
    expect(registered.has(IPC_CHANNELS.UPDATER_DOWNLOAD)).toBe(true);
    expect(registered.has(IPC_CHANNELS.UPDATER_INSTALL)).toBe(true);
  });
});
