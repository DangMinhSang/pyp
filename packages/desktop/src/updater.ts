import { spawn, type SpawnOptions } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { sanitizeResourceFilename } from './channels.js';
import type {
  AppUpdateState,
  DesktopUpdaterApi,
  InstallUpdateResult,
} from './types.js';

export const DEFAULT_GITHUB_REPO = 'DangMinhSang/pyp';

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

export interface GitHubReleaseResponse {
  tag_name: string;
  name?: string;
  body?: string;
  published_at?: string;
  html_url?: string;
  assets?: GitHubReleaseAsset[];
}

export interface AppUpdaterOptions {
  currentVersion: string;
  repo?: string;
  /** Override GitHub Releases API URL (useful for tests) */
  apiUrl?: string;
  isPackaged?: boolean;
  isPortable?: boolean;
  portableExecutableFile?: string;
  downloadDir?: string;
  progressThrottleMs?: number;
  /** Allow non-GitHub http://localhost URLs during unit tests */
  allowInsecureTestUrls?: boolean;
  fetchImpl?: typeof globalThis.fetch;
  spawnImpl?: (
    command: string,
    args: readonly string[],
    options: SpawnOptions,
  ) => { unref?: () => void };
  onStateChange?: (state: AppUpdateState) => void;
  onQuit?: () => void;
  revealInFolder?: (filePath: string) => void | Promise<void>;
  openExternal?: (url: string) => void | Promise<void>;
  pid?: number;
  quitDelayMs?: number;
}

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

function parseSemver(version: string): ParsedSemver {
  const cleaned = String(version ?? '')
    .trim()
    .replace(/^[vV]/, '')
    .split('+')[0]!;
  const dashIdx = cleaned.indexOf('-');
  const corePart = dashIdx >= 0 ? cleaned.slice(0, dashIdx) : cleaned;
  const prePart = dashIdx >= 0 ? cleaned.slice(dashIdx + 1) : '';

  const nums = corePart.split('.').map((part) => {
    const n = Number.parseInt(part, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });

  return {
    major: nums[0] ?? 0,
    minor: nums[1] ?? 0,
    patch: nums[2] ?? 0,
    prerelease: prePart ? prePart.split('.').filter(Boolean) : [],
  };
}

/**
 * Compares two SemVer strings (ignoring optional leading `v` and `+build` metadata).
 * Returns `> 0` if `a > b`, `< 0` if `a < b`, or `0` if equal.
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);

  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;

  // Release version has higher precedence than prerelease (1.0.0 > 1.0.0-rc.1)
  if (pa.prerelease.length === 0 && pb.prerelease.length === 0) return 0;
  if (pa.prerelease.length === 0) return 1;
  if (pb.prerelease.length === 0) return -1;

  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i++) {
    const ia = pa.prerelease[i];
    const ib = pb.prerelease[i];
    if (ia === undefined) return -1;
    if (ib === undefined) return 1;
    if (ia === ib) continue;

    const aNum = /^\d+$/.test(ia);
    const bNum = /^\d+$/.test(ib);
    if (aNum && bNum) {
      return Number(ia) - Number(ib);
    }
    if (aNum && !bNum) return -1;
    if (!aNum && bNum) return 1;
    return ia.localeCompare(ib);
  }
  return 0;
}

/**
 * Selects the best matching Windows `.exe` release asset for Portable vs Installed NSIS mode.
 */
export function selectReleaseAsset(
  assets: readonly GitHubReleaseAsset[] | undefined,
  isPortable: boolean,
): GitHubReleaseAsset | undefined {
  if (!Array.isArray(assets) || assets.length === 0) {
    return undefined;
  }

  const exeAssets = assets.filter(
    (a) =>
      typeof a?.name === 'string' &&
      typeof a?.browser_download_url === 'string' &&
      a.name.toLowerCase().endsWith('.exe'),
  );

  if (exeAssets.length === 0) {
    return undefined;
  }

  if (isPortable) {
    return (
      exeAssets.find((a) => /portable/i.test(a.name)) ??
      exeAssets.find((a) => !/(setup|installer)/i.test(a.name)) ??
      exeAssets[0]
    );
  }

  return (
    exeAssets.find((a) => /(setup|installer)/i.test(a.name)) ??
    exeAssets.find((a) => !/portable/i.test(a.name)) ??
    exeAssets[0]
  );
}

/**
 * Validates that an update download URL points to HTTPS GitHub release infrastructure
 * (or localhost when `allowInsecureTestUrls` is explicitly enabled in unit tests).
 */
export function validateUpdateDownloadUrl(
  rawUrl: string,
  allowInsecureTestUrls = false,
): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('Update download URL is empty');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Invalid update download URL: ${rawUrl}`);
  }

  if (allowInsecureTestUrls) {
    const isLocal =
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '::1';
    if ((parsed.protocol === 'http:' && isLocal) || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    throw new Error(`Blocked untrusted test update URL: ${rawUrl}`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`Update downloads must use HTTPS (received "${parsed.protocol}")`);
  }

  const host = parsed.hostname.toLowerCase();
  const isTrustedGithubHost =
    host === 'github.com' ||
    host === 'api.github.com' ||
    host.endsWith('.github.com') ||
    host.endsWith('.githubusercontent.com');

  if (!isTrustedGithubHost) {
    throw new Error(`Blocked untrusted update download host "${parsed.hostname}"`);
  }

  return parsed.toString();
}

function escapeCmdValue(value: string): string {
  // Replace `%` with `%%` so cmd.exe doesn't expand unintended env vars inside paths
  return value.replace(/%/g, '%%').replace(/"/g, '');
}

/**
 * Builds the Windows `.cmd` self-replace updater script for Portable `.exe` builds.
 */
export function buildPortableUpdateScript(params: {
  pid: number;
  targetExe: string;
  downloadedExe: string;
}): string {
  const target = escapeCmdValue(path.resolve(params.targetExe));
  const downloaded = escapeCmdValue(path.resolve(params.downloadedExe));
  const backup = escapeCmdValue(`${path.resolve(params.targetExe)}.bak`);

  return [
    '@echo off',
    'setlocal enableextensions',
    `set "OLD_PID=${params.pid}"`,
    `set "TARGET=${target}"`,
    `set "NEW_EXE=${downloaded}"`,
    `set "BACKUP=${backup}"`,
    ':wait_loop',
    'tasklist /FI "PID eq %OLD_PID%" 2>NUL | find /I "%OLD_PID%" >NUL',
    'if not errorlevel 1 (',
    '  timeout /t 1 /nobreak >NUL',
    '  goto wait_loop',
    ')',
    'timeout /t 1 /nobreak >NUL',
    'if exist "%BACKUP%" del /f /q "%BACKUP%" >NUL 2>&1',
    'if exist "%TARGET%" move /y "%TARGET%" "%BACKUP%" >NUL 2>&1',
    'move /y "%NEW_EXE%" "%TARGET%" >NUL 2>&1',
    'if errorlevel 1 (',
    '  if exist "%BACKUP%" move /y "%BACKUP%" "%TARGET%" >NUL 2>&1',
    '  goto cleanup',
    ')',
    'start "" "%TARGET%"',
    ':cleanup',
    '(goto) 2>nul & del "%~f0"',
    '',
  ].join('\r\n');
}

/**
 * Unsigned-Windows-safe GitHub Releases in-app updater supporting both
 * Installed NSIS Setup `.exe` and Portable `.exe` self-replacement.
 */
export class AppUpdater implements DesktopUpdaterApi {
  private state: AppUpdateState;
  private readonly repo: string;
  private readonly apiUrl: string;
  private readonly isPackaged: boolean;
  private readonly isPortable: boolean;
  private readonly portableExecutableFile?: string;
  private readonly downloadDir: string;
  private readonly progressThrottleMs: number;
  private readonly allowInsecureTestUrls: boolean;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly spawnImpl: NonNullable<AppUpdaterOptions['spawnImpl']>;
  private readonly onStateChange?: (state: AppUpdateState) => void;
  private readonly onQuit?: () => void;
  private readonly revealInFolder?: (filePath: string) => void | Promise<void>;
  private readonly openExternal?: (url: string) => void | Promise<void>;
  private readonly pid: number;
  private readonly quitDelayMs: number;

  private activeCheckPromise: Promise<AppUpdateState> | null = null;
  private activeDownloadPromise: Promise<AppUpdateState> | null = null;

  constructor(options: AppUpdaterOptions) {
    this.repo = options.repo || DEFAULT_GITHUB_REPO;
    this.apiUrl =
      options.apiUrl || `https://api.github.com/repos/${this.repo}/releases/latest`;
    this.isPackaged = Boolean(options.isPackaged);
    this.portableExecutableFile =
      options.portableExecutableFile ?? process.env.PORTABLE_EXECUTABLE_FILE;
    this.isPortable = options.isPortable ?? Boolean(this.portableExecutableFile);
    this.downloadDir = options.downloadDir || path.join(os.tmpdir(), 'pyp-updates');
    this.progressThrottleMs = options.progressThrottleMs ?? 150;
    this.allowInsecureTestUrls = Boolean(options.allowInsecureTestUrls);
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.spawnImpl = options.spawnImpl ?? ((cmd, args, opts) => spawn(cmd, args, opts));
    this.onStateChange = options.onStateChange;
    this.onQuit = options.onQuit;
    this.revealInFolder = options.revealInFolder;
    this.openExternal = options.openExternal;
    this.pid = options.pid ?? process.pid;
    this.quitDelayMs = options.quitDelayMs ?? 200;

    this.state = {
      status: 'idle',
      currentVersion: options.currentVersion.replace(/^[vV]/, ''),
      isPortable: this.isPortable,
      isPackaged: this.isPackaged,
    };
  }

  getState(): AppUpdateState {
    return {
      ...this.state,
      ...(this.state.progress ? { progress: { ...this.state.progress } } : {}),
    };
  }

  private setState(next: AppUpdateState): AppUpdateState {
    this.state = next;
    const snapshot = this.getState();
    this.onStateChange?.(snapshot);
    return snapshot;
  }

  async checkForUpdates(options?: { silent?: boolean }): Promise<AppUpdateState> {
    if (this.activeCheckPromise) {
      return this.activeCheckPromise;
    }
    if (this.state.status === 'downloading' || this.state.status === 'installing') {
      return this.getState();
    }

    const silent = Boolean(options?.silent);
    const run = async (): Promise<AppUpdateState> => {
      if (!silent) {
        this.setState({
          ...this.state,
          status: 'checking',
          error: undefined,
        });
      }

      try {
        const res = await this.fetchImpl(this.apiUrl, {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': `PYP-Desktop/${this.state.currentVersion}`,
          },
        });

        if (!res.ok) {
          throw new Error(`GitHub Releases API returned HTTP ${res.status}`);
        }

        const release = (await res.json()) as GitHubReleaseResponse;
        if (!release || typeof release.tag_name !== 'string' || !release.tag_name.trim()) {
          throw new Error('Invalid GitHub release metadata (missing tag_name)');
        }

        const latestVersion = release.tag_name.trim().replace(/^[vV]/, '');
        const checkedAt = new Date().toISOString();
        const isNewer = compareSemver(latestVersion, this.state.currentVersion) > 0;
        const asset = selectReleaseAsset(release.assets, this.isPortable);

        if (isNewer) {
          return this.setState({
            status: 'available',
            currentVersion: this.state.currentVersion,
            latestVersion,
            releaseName: release.name || release.tag_name,
            releaseNotes: release.body || '',
            publishedAt: release.published_at,
            releaseUrl:
              release.html_url || `https://github.com/${this.repo}/releases/tag/${release.tag_name}`,
            downloadUrl: asset?.browser_download_url,
            assetName: asset?.name,
            assetSize: asset?.size,
            isPortable: this.isPortable,
            isPackaged: this.isPackaged,
            checkedAt,
          });
        }

        return this.setState({
          status: 'up-to-date',
          currentVersion: this.state.currentVersion,
          latestVersion,
          releaseName: release.name || release.tag_name,
          releaseNotes: release.body || '',
          publishedAt: release.published_at,
          releaseUrl:
            release.html_url || `https://github.com/${this.repo}/releases/tag/${release.tag_name}`,
          isPortable: this.isPortable,
          isPackaged: this.isPackaged,
          checkedAt,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (silent) {
          return this.getState();
        }
        return this.setState({
          ...this.state,
          status: 'error',
          error: message,
          checkedAt: new Date().toISOString(),
        });
      }
    };

    this.activeCheckPromise = run().finally(() => {
      this.activeCheckPromise = null;
    });
    return this.activeCheckPromise;
  }

  async downloadUpdate(): Promise<AppUpdateState> {
    if (this.activeDownloadPromise) {
      return this.activeDownloadPromise;
    }

    const run = async (): Promise<AppUpdateState> => {
      if (!this.state.downloadUrl || !this.state.assetName) {
        return this.setState({
          ...this.state,
          status: 'error',
          error: 'No downloadable release asset is available. Check for updates first.',
        });
      }

      let safeUrl: string;
      let safeAssetName: string;
      try {
        safeUrl = validateUpdateDownloadUrl(
          this.state.downloadUrl,
          this.allowInsecureTestUrls,
        );
        safeAssetName = sanitizeResourceFilename(this.state.assetName);
      } catch (err) {
        return this.setState({
          ...this.state,
          status: 'error',
          error: err instanceof Error ? err.message : String(err),
        });
      }

      const targetPath = path.join(this.downloadDir, safeAssetName);
      const partPath = `${targetPath}.${Date.now()}.part`;

      try {
        await fsp.mkdir(this.downloadDir, { recursive: true });

        this.setState({
          ...this.state,
          status: 'downloading',
          error: undefined,
          downloadedPath: undefined,
          progress: {
            percent: 0,
            transferred: 0,
            total: this.state.assetSize || 0,
            bytesPerSecond: 0,
          },
        });

        const res = await this.fetchImpl(safeUrl, {
          headers: {
            'User-Agent': `PYP-Desktop/${this.state.currentVersion}`,
            Accept: 'application/octet-stream',
          },
          redirect: 'follow',
        });

        if (res.url) {
          validateUpdateDownloadUrl(res.url, this.allowInsecureTestUrls);
        }

        if (!res.ok) {
          throw new Error(`Failed to download update asset (HTTP ${res.status})`);
        }
        if (!res.body) {
          throw new Error('Download response contained no body stream');
        }

        const headerLength = Number(res.headers.get('content-length') || 0);
        const expectedSize = headerLength > 0 ? headerLength : this.state.assetSize || 0;

        const writeStream = fs.createWriteStream(partPath);
        const reader = res.body.getReader();

        let transferred = 0;
        const startedAt = Date.now();
        let lastEmitAt = 0;

        const emitProgress = (force = false) => {
          const now = Date.now();
          if (!force && now - lastEmitAt < this.progressThrottleMs) {
            return;
          }
          lastEmitAt = now;
          const elapsedSec = Math.max((now - startedAt) / 1000, 0.001);
          const bytesPerSecond = Math.round(transferred / elapsedSec);
          const percent =
            expectedSize > 0
              ? Math.min(100, Math.round((transferred / expectedSize) * 100))
              : 0;
          this.setState({
            ...this.state,
            status: 'downloading',
            progress: {
              percent,
              transferred,
              total: expectedSize,
              bytesPerSecond,
            },
          });
        };

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value || value.byteLength === 0) continue;

            transferred += value.byteLength;
            const okToContinue = writeStream.write(Buffer.from(value));
            if (!okToContinue) {
              await new Promise<void>((resolve, reject) => {
                writeStream.once('drain', resolve);
                writeStream.once('error', reject);
              });
            }
            emitProgress(false);
          }

          await new Promise<void>((resolve, reject) => {
            writeStream.once('finish', resolve);
            writeStream.once('error', reject);
            writeStream.end();
          });
        } catch (streamErr) {
          writeStream.destroy();
          throw streamErr;
        }

        if (expectedSize > 0 && transferred !== expectedSize) {
          throw new Error(
            `Downloaded file size mismatch: received ${transferred} bytes, expected ${expectedSize} bytes`,
          );
        }

        // Replace existing cached file atomically on Windows
        await fsp.rm(targetPath, { force: true }).catch(() => undefined);
        await fsp.rename(partPath, targetPath);

        const elapsedSec = Math.max((Date.now() - startedAt) / 1000, 0.001);
        return this.setState({
          ...this.state,
          status: 'downloaded',
          downloadedPath: targetPath,
          error: undefined,
          progress: {
            percent: 100,
            transferred,
            total: expectedSize || transferred,
            bytesPerSecond: Math.round(transferred / elapsedSec),
          },
        });
      } catch (err) {
        await fsp.rm(partPath, { force: true }).catch(() => undefined);
        const message = err instanceof Error ? err.message : String(err);
        return this.setState({
          ...this.state,
          status: 'error',
          error: message,
        });
      }
    };

    this.activeDownloadPromise = run().finally(() => {
      this.activeDownloadPromise = null;
    });
    return this.activeDownloadPromise;
  }

  async installUpdate(): Promise<InstallUpdateResult> {
    const downloadedPath = this.state.downloadedPath;

    if (!downloadedPath || !fs.existsSync(downloadedPath)) {
      if (!this.isPackaged && this.state.releaseUrl && this.openExternal) {
        await this.openExternal(this.state.releaseUrl);
        return { ok: true, message: 'Opened GitHub Release page in browser.' };
      }
      return {
        ok: false,
        error: 'Update file has not been downloaded yet.',
      };
    }

    this.setState({
      ...this.state,
      status: 'installing',
      error: undefined,
    });

    // Unpackaged dev mode: reveal downloaded installer cleanly without killing dev session
    if (!this.isPackaged) {
      if (this.revealInFolder) {
        await this.revealInFolder(downloadedPath);
      } else if (this.state.releaseUrl && this.openExternal) {
        await this.openExternal(this.state.releaseUrl);
      }
      return {
        ok: true,
        message: `Revealed downloaded update at ${downloadedPath}`,
      };
    }

    try {
      if (this.isPortable && this.portableExecutableFile) {
        await fsp.mkdir(this.downloadDir, { recursive: true });
        const scriptPath = path.join(
          this.downloadDir,
          `pyp-portable-update-${this.pid}-${Date.now()}.cmd`,
        );
        const scriptContent = buildPortableUpdateScript({
          pid: this.pid,
          targetExe: this.portableExecutableFile,
          downloadedExe: downloadedPath,
        });
        await fsp.writeFile(scriptPath, scriptContent, 'utf8');

        const cmdExe = process.env.ComSpec || 'cmd.exe';
        const child = this.spawnImpl(cmdExe, ['/d', '/c', scriptPath], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        });
        child?.unref?.();
      } else {
        // Packaged NSIS Setup installer
        const child = this.spawnImpl(downloadedPath, [], {
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
        });
        child?.unref?.();
      }

      if (this.onQuit) {
        if (this.quitDelayMs > 0) {
          setTimeout(() => this.onQuit?.(), this.quitDelayMs);
        } else {
          this.onQuit();
        }
      }

      return {
        ok: true,
        message: this.isPortable
          ? 'Scheduled portable self-replacement and restart.'
          : 'Launched installer and exiting app.',
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.setState({
        ...this.state,
        status: 'error',
        error: message,
      });
      return { ok: false, error: message };
    }
  }
}
