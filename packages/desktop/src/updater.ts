import { spawn, type SpawnOptions } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { sanitizeResourceFilename } from './channels.js';
import { resolveLocalPath } from './security.js';
import type {
  AppUpdateState,
  DesktopUpdaterApi,
  InstallUpdateResult,
} from './types.js';

export const DEFAULT_GITHUB_REPO = 'DangMinhSang/pyp';
const DEFAULT_CHECK_TIMEOUT_MS = 30_000;
const DEFAULT_DOWNLOAD_IDLE_TIMEOUT_MS = 30_000;
const MAX_REDIRECT_HOPS = 5;
const MAX_DOWNLOAD_BYTES = 1024 * 1024 * 1024;
const MAX_METADATA_BYTES = 2 * 1024 * 1024;

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
  digest?: string;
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
  checkTimeoutMs?: number;
  downloadIdleTimeoutMs?: number;
  downloadTimeoutMs?: number;
  /** Allow non-GitHub http://localhost URLs during unit tests */
  allowInsecureTestUrls?: boolean;
  fetchImpl?: typeof globalThis.fetch;
  spawnImpl?: (
    command: string,
    args: readonly string[],
    options: SpawnOptions,
  ) => {
    unref?: () => void;
    once?: (event: string, listener: (...args: any[]) => void) => unknown;
    removeListener?: (event: string, listener: (...args: any[]) => void) => unknown;
  };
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

  if (parsed.username || parsed.password) {
    throw new Error('Update URLs must not contain credentials');
  }
  if (allowInsecureTestUrls) {
    const isLocal =
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '[::1]';
    if (isLocal && ['http:', 'https:'].includes(parsed.protocol)) {
      return parsed.toString();
    }
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`Update downloads must use HTTPS (received "${parsed.protocol}")`);
  }

  const host = parsed.hostname.toLowerCase();
  const isTrustedGithubHost =
    host === 'github.com' ||
    host === 'api.github.com' ||
    host === 'objects.githubusercontent.com' ||
    host === 'release-assets.githubusercontent.com' ||
    host === 'github-releases.githubusercontent.com';

  if (!isTrustedGithubHost) {
    throw new Error(`Blocked untrusted update download host "${parsed.hostname}"`);
  }
  if (parsed.port && parsed.port !== '443') throw new Error('Blocked untrusted update URL port');

  return parsed.toString();
}

function escapePowerShellSingleQuoted(value: string): string {
  return value.replace(/['\u2018\u2019\u201a\u201b]/g, (quote) => quote.repeat(2));
}

/**
 * Builds a UTF-8 safe Windows PowerShell self-replace updater script for Portable `.exe`
 * builds. Safely handles Vietnamese/Unicode paths, `&`/`^`/`%`/spaces, waits for the
 * inner Electron PID to exit, retries `Move-Item` with backoff (30×500ms) while the outer
 * NSIS portable stub releases its lock on `PORTABLE_EXECUTABLE_FILE`, rolls back `.bak`
 * on failure, relaunches the updated `.exe`, and deletes itself.
 */
export function buildPortableUpdateScript(params: {
  pid: number;
  targetExe: string;
  downloadedExe: string;
  expectedDigest?: string;
}): string {
  if (!Number.isInteger(params.pid) || params.pid <= 0) throw new Error('Invalid updater process ID');
  const { expectedDigest } = params;
  if (expectedDigest !== undefined && !/^[a-f\d]{64}$/i.test(expectedDigest)) {
    throw new Error('Invalid portable update digest');
  }
  const oldPid = params.pid;
  const targetPath = resolveLocalPath(params.targetExe);
  const downloadedPath = resolveLocalPath(params.downloadedExe);
  if (targetPath.toLowerCase() === downloadedPath.toLowerCase()) {
    throw new Error('Portable update source must differ from target executable');
  }
  const target = escapePowerShellSingleQuoted(targetPath);
  const downloaded = escapePowerShellSingleQuoted(downloadedPath);

  return [
    "$ErrorActionPreference = 'Stop'",
    `$OldPid = ${oldPid}`,
    `$Target = '${target}'`,
    `$NewExe = '${downloaded}'`,
    "$Suffix = [Guid]::NewGuid().ToString('N')",
    "$Backup = $Target + '.pyp-backup-' + $Suffix",
    "$Staged = $Target + '.pyp-update-' + $Suffix",
    "$LockPath = $Target + '.pyp-update.lock'",
    '$LockStream = $null',
    '$Replaced = $false',
    '$Launched = $false',
    '$ScriptPath = $MyInvocation.MyCommand.Path',
    'function Invoke-WithRetry([scriptblock]$Action) {',
    '  for ($Attempt = 0; $Attempt -lt 30; $Attempt++) {',
    '    try { return (& $Action) } catch {',
    '      if ($Attempt -eq 29) { throw }',
    '      Start-Sleep -Milliseconds 500',
    '    }',
    '  }',
    '}',
    '',
    'try {',
    '  $LockStream = Invoke-WithRetry {',
    '    [System.IO.File]::Open($LockPath, [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)',
    '  }',
    '  for ($i = 0; $i -lt 120; $i++) {',
    '    if (-not (Get-Process -Id $OldPid -ErrorAction SilentlyContinue)) { break }',
    '    Start-Sleep -Milliseconds 500',
    '  }',
    "  if (Get-Process -Id $OldPid -ErrorAction SilentlyContinue) { throw 'PYP process did not exit; update cancelled' }",
    '',
    '  Invoke-WithRetry { Copy-Item -LiteralPath $NewExe -Destination $Staged -Force }',
    '  if ((Get-Item -LiteralPath $Staged).Length -ne (Get-Item -LiteralPath $NewExe).Length) {',
    "    throw 'Staged update size mismatch'",
    '  }',
    ...(expectedDigest === undefined ? [] : [
      `  if ((Get-FileHash -LiteralPath $Staged -Algorithm SHA256).Hash -ne '${expectedDigest}') {`,
      "    throw 'Staged update checksum mismatch'",
      '  }',
    ]),
    '  Invoke-WithRetry {',
    '    if (Test-Path -LiteralPath $Target) {',
    '      [System.IO.File]::Replace($Staged, $Target, $Backup)',
    '    } else {',
    '      [System.IO.File]::Move($Staged, $Target)',
    '    }',
    '  }',
    '  $Replaced = $true',
    '  Start-Process -FilePath $Target -WorkingDirectory ([System.IO.Path]::GetDirectoryName($Target)) -ErrorAction Stop',
    '  $Launched = $true',
    '} catch {',
    '  $Failure = $_',
    '  if ($Replaced -and (Test-Path -LiteralPath $Backup)) {',
    '    Invoke-WithRetry {',
    '      if (Test-Path -LiteralPath $Target) {',
    '        [System.IO.File]::Replace($Backup, $Target, [NullString]::Value)',
    '      } else {',
    '        [System.IO.File]::Move($Backup, $Target)',
    '      }',
    '    }',
    '  }',
    '  throw $Failure',
    '} finally {',
    '  Remove-Item -LiteralPath $Staged -Force -ErrorAction SilentlyContinue',
    '  if ($Launched) { Remove-Item -LiteralPath $Backup -Force -ErrorAction SilentlyContinue }',
    '  if ($LockStream) {',
    '    $LockStream.Dispose()',
    '    Remove-Item -LiteralPath $LockPath -Force -ErrorAction SilentlyContinue',
    '  }',
    '  if ($ScriptPath -and (Test-Path -LiteralPath $ScriptPath)) {',
    '    Remove-Item -LiteralPath $ScriptPath -Force -ErrorAction SilentlyContinue',
    '  }',
    '}',
    '',
  ].join('\r\n');
}

function withAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new Error('Update request aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) onAbort();
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

function isRedirectStatus(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

async function waitForStreamClose(stream: fs.WriteStream, timeoutMs = 3000): Promise<void> {
  if (stream.closed || stream.destroyed) {
    if (stream.closed) return;
  }
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      stream.removeListener('close', onClose);
      resolve();
    }, timeoutMs);
    const onClose = () => {
      clearTimeout(timer);
      resolve();
    };
    stream.once('close', onClose);
  });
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
  private readonly checkTimeoutMs: number;
  private readonly downloadIdleTimeoutMs: number;
  private readonly downloadTimeoutMs: number;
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
  private activeInstallPromise: Promise<InstallUpdateResult> | null = null;
  private assetDigest?: string;
  private downloadedFile?: { path: string; size: number; digest: string };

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
    this.checkTimeoutMs = options.checkTimeoutMs ?? DEFAULT_CHECK_TIMEOUT_MS;
    this.downloadIdleTimeoutMs = options.downloadIdleTimeoutMs ?? DEFAULT_DOWNLOAD_IDLE_TIMEOUT_MS;
    this.downloadTimeoutMs = options.downloadTimeoutMs ?? 15 * 60_000;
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

  /**
   * Follows up to `MAX_REDIRECT_HOPS` redirects manually, validating EVERY target
   * URL via `validateUpdateDownloadUrl` BEFORE sending each request.
   */
  private async fetchWithValidatedRedirects(
    initialUrl: string,
    headers: Record<string, string>,
    signal: AbortSignal,
  ): Promise<Response> {
    let currentUrl = validateUpdateDownloadUrl(initialUrl, this.allowInsecureTestUrls);

    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const res = await withAbort(this.fetchImpl(currentUrl, {
        headers,
        redirect: 'manual',
        signal,
      }), signal);

      if (isRedirectStatus(res.status)) {
        const location = res.headers.get('location');
        void res.body?.cancel?.().catch(() => undefined);
        if (!location) {
          throw new Error(`Redirect response (HTTP ${res.status}) missing Location header`);
        }
        if (hop === MAX_REDIRECT_HOPS) {
          throw new Error(`Exceeded maximum redirect hops (${MAX_REDIRECT_HOPS}) during update download`);
        }
        const resolved = new URL(location, currentUrl).toString();
        currentUrl = validateUpdateDownloadUrl(resolved, this.allowInsecureTestUrls);
        continue;
      }

      if (res.url) {
        validateUpdateDownloadUrl(res.url, this.allowInsecureTestUrls);
      }
      return res;
    }

    throw new Error('Unexpected redirect loop during update download');
  }

  async checkForUpdates(options?: { silent?: boolean }): Promise<AppUpdateState> {
    if (this.activeCheckPromise) {
      return this.activeCheckPromise;
    }
    if (this.activeDownloadPromise || this.state.status === 'downloading' || this.state.status === 'installing') {
      return this.getState();
    }

    const silent = Boolean(options?.silent);
    const prevState = this.getState();

    const run = async (): Promise<AppUpdateState> => {
      if (!silent) {
        this.setState({
          ...this.state,
          status: 'checking',
          error: undefined,
        });
      }

      try {
        const signal = AbortSignal.timeout(this.checkTimeoutMs);
        const res = await this.fetchWithValidatedRedirects(this.apiUrl, {
            Accept: 'application/vnd.github+json',
            'User-Agent': `PYP-Desktop/${this.state.currentVersion}`,
          }, signal);

        if (!res.ok) {
          throw new Error(`GitHub Releases API returned HTTP ${res.status}`);
        }

        if (!res.body) throw new Error('GitHub release metadata response is empty');
        const metadataReader = res.body.getReader();
        const chunks: Buffer[] = [];
        let metadataBytes = 0;
        try {
          while (true) {
            const { done, value } = await withAbort(metadataReader.read(), signal);
            if (done) break;
            metadataBytes += value.byteLength;
            if (metadataBytes > MAX_METADATA_BYTES) throw new Error('GitHub release metadata is too large');
            chunks.push(Buffer.from(value));
          }
        } finally {
          void metadataReader.cancel().catch(() => undefined);
        }
        const release = JSON.parse(Buffer.concat(chunks).toString('utf8')) as GitHubReleaseResponse;
        if (!release || typeof release.tag_name !== 'string' || !release.tag_name.trim()) {
          throw new Error('Invalid GitHub release metadata (missing tag_name)');
        }

        const latestVersion = release.tag_name.trim().replace(/^[vV]/, '');
        const checkedAt = new Date().toISOString();
        const isNewer = compareSemver(latestVersion, this.state.currentVersion) > 0;
        const asset = selectReleaseAsset(release.assets, this.isPortable);
        if (asset && (!Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > MAX_DOWNLOAD_BYTES)) {
          throw new Error('Invalid update asset size');
        }
        if (asset) validateUpdateDownloadUrl(asset.browser_download_url, this.allowInsecureTestUrls);
        if (asset?.digest && !/^sha256:[a-f\d]{64}$/i.test(asset.digest)) {
          throw new Error('Invalid update asset digest');
        }
        const releaseUrl = validateUpdateDownloadUrl(
          release.html_url || `https://github.com/${this.repo}/releases/tag/${encodeURIComponent(release.tag_name)}`,
          this.allowInsecureTestUrls,
        );
        const previousDigest = this.assetDigest;
        this.assetDigest = asset?.digest?.toLowerCase();

        if (isNewer) {
          const alreadyDownloadedSameAsset =
            prevState.status === 'downloaded' &&
            prevState.latestVersion === latestVersion &&
            asset?.browser_download_url === prevState.downloadUrl &&
            asset?.name === prevState.assetName &&
            asset?.size === prevState.assetSize &&
            previousDigest === this.assetDigest &&
            Boolean(prevState.downloadedPath) &&
            fs.existsSync(prevState.downloadedPath!);

          if (alreadyDownloadedSameAsset) {
            return this.setState({
              ...prevState,
              status: 'downloaded',
              releaseName: release.name || release.tag_name,
              releaseNotes: release.body || prevState.releaseNotes || '',
              publishedAt: release.published_at || prevState.publishedAt,
              releaseUrl,
              downloadUrl: asset?.browser_download_url ?? prevState.downloadUrl,
              assetName: asset?.name ?? prevState.assetName,
              assetSize: asset?.size ?? prevState.assetSize,
              checkedAt,
              error: undefined,
            });
          }

          return this.setState({
            status: 'available',
            currentVersion: this.state.currentVersion,
            latestVersion,
            releaseName: release.name || release.tag_name,
            releaseNotes: release.body || '',
            publishedAt: release.published_at,
            releaseUrl,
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
          releaseUrl,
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
    if (this.activeCheckPromise) await this.activeCheckPromise;
    if (this.activeDownloadPromise) {
      return this.activeDownloadPromise;
    }
    if (this.state.status === 'installing') {
      return this.getState();
    }
    if (this.state.status === 'downloaded' && this.downloadedFile && fs.existsSync(this.downloadedFile.path)) {
      return this.getState();
    }

    const run = async (): Promise<AppUpdateState> => {
      if (!this.state.downloadUrl || !this.state.assetName) {
        const msg = this.state.releaseUrl
          ? 'Windows installer asset is not published on this release yet (CI may still be building). View on GitHub or try again shortly.'
          : 'No downloadable release asset is available. Check for updates first.';
        return this.setState({
          ...this.state,
          status: 'error',
          error: msg,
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
      const partPath = `${targetPath}.${randomUUID()}.part`;
      let writeStream: fs.WriteStream | null = null;
      let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
      let responseBody: ReadableStream<Uint8Array> | null = null;

      const abortController = new AbortController();
      const totalTimer = setTimeout(() => {
        abortController.abort(new Error('Update download exceeded total timeout'));
      }, this.downloadTimeoutMs);
      let idleTimer: ReturnType<typeof setTimeout> | null = null;
      const resetIdleTimer = () => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          abortController.abort(
            new Error(`Update download timed out after ${this.downloadIdleTimeoutMs}ms of inactivity`),
          );
        }, this.downloadIdleTimeoutMs);
      };
      const clearIdleTimer = () => {
        if (idleTimer) {
          clearTimeout(idleTimer);
          idleTimer = null;
        }
      };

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
        this.downloadedFile = undefined;

        resetIdleTimer();
        const res = await this.fetchWithValidatedRedirects(
          safeUrl,
          {
            'User-Agent': `PYP-Desktop/${this.state.currentVersion}`,
            Accept: 'application/octet-stream',
          },
          abortController.signal,
        );
        responseBody = res.body;

        if (!res.ok) {
          throw new Error(`Failed to download update asset (HTTP ${res.status})`);
        }
        if (!res.body) {
          throw new Error('Download response contained no body stream');
        }

        if (res.status !== 200) throw new Error(`Unexpected download status HTTP ${res.status}`);
        const contentType = res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
        if (contentType && ![
          'application/octet-stream', 'application/x-msdownload', 'application/x-msdos-program',
          'application/vnd.microsoft.portable-executable', 'binary/octet-stream',
        ].includes(contentType)) throw new Error(`Invalid update content type: ${contentType}`);
        const rawLength = res.headers.get('content-length');
        const headerLength = rawLength === null ? undefined : Number(rawLength);
        const expectedSize = this.state.assetSize!;
        if (!Number.isSafeInteger(expectedSize) || expectedSize <= 0 || expectedSize > MAX_DOWNLOAD_BYTES) {
          throw new Error('Invalid update asset size');
        }
        if (headerLength !== undefined && (!/^\d+$/.test(rawLength!) || headerLength !== expectedSize)) {
          throw new Error('Download Content-Length does not match release asset size');
        }
        const encoding = res.headers.get('content-encoding');
        if (encoding && encoding.toLowerCase() !== 'identity') throw new Error('Encoded update downloads are blocked');

        writeStream = fs.createWriteStream(partPath, { flags: 'wx' });
        writeStream.on('error', (err) => {
          abortController.abort(err);
        });

        reader = res.body.getReader();

        let transferred = 0;
        const startedAt = Date.now();
        let lastEmitAt = 0;
        const hash = createHash('sha256');
        let signature = Buffer.alloc(0);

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

        const source = Readable.from((async function* () {
          while (true) {
            const { done, value } = await withAbort(reader!.read(), abortController.signal);
            if (done) break;
            if (!value?.byteLength) continue;
            resetIdleTimer();
            transferred += value.byteLength;
            if (transferred > expectedSize) throw new Error('Downloaded file exceeds release asset size');
            const chunk = Buffer.from(value);
            if (signature.length < 2) signature = Buffer.concat([signature, chunk.subarray(0, 2 - signature.length)]);
            if (signature.length === 2 && signature.toString('ascii') !== 'MZ') {
              throw new Error('Downloaded update is not a Windows executable');
            }
            hash.update(chunk);
            yield chunk;
            emitProgress(false);
          }
        })());
        await pipeline(source, writeStream, { signal: abortController.signal });
        await waitForStreamClose(writeStream);
        writeStream = null;
        reader = null;

        if (expectedSize > 0 && transferred !== expectedSize) {
          throw new Error(
            `Downloaded file size mismatch: received ${transferred} bytes, expected ${expectedSize} bytes`,
          );
        }
        if (signature.length < 2) throw new Error('Downloaded update is not a Windows executable');
        const digest = hash.digest('hex');
        if (this.assetDigest && this.assetDigest.toLowerCase() !== `sha256:${digest}`) {
          throw new Error('Downloaded update checksum mismatch');
        }

        await fsp.rename(partPath, targetPath);
        this.downloadedFile = { path: targetPath, size: transferred, digest };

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
        abortController.abort(err);
        if (reader) {
          void reader.cancel().catch(() => undefined);
          reader = null;
        } else if (responseBody) {
          void responseBody.cancel().catch(() => undefined);
        }
        if (writeStream) {
          writeStream.destroy();
          await waitForStreamClose(writeStream);
          writeStream = null;
        }
        await fsp.rm(partPath, { force: true }).catch(() => undefined);
        const failure = abortController.signal.reason ?? err;
        const message = failure instanceof Error ? failure.message : String(failure);
        return this.setState({
          ...this.state,
          status: 'error',
          error: message,
        });
      } finally {
        clearIdleTimer();
        clearTimeout(totalTimer);
      }
    };

    this.activeDownloadPromise = run().finally(() => {
      this.activeDownloadPromise = null;
    });
    return this.activeDownloadPromise;
  }

  async installUpdate(): Promise<InstallUpdateResult> {
    if (this.activeCheckPromise) await this.activeCheckPromise;
    if (this.activeInstallPromise) return this.activeInstallPromise;
    this.activeInstallPromise = this.runInstallUpdate().finally(() => {
      if (this.state.status !== 'installing') this.activeInstallPromise = null;
    });
    return this.activeInstallPromise;
  }

  private async launch(command: string, args: string[], options: SpawnOptions): Promise<void> {
    const child = this.spawnImpl(command, args, options);
    if (child.once) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Update launcher timed out')), 10_000);
        child.once!('error', (err: Error) => {
          clearTimeout(timer);
          reject(err);
        });
        child.once!('spawn', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    child.unref?.();
  }

  private async runInstallUpdate(): Promise<InstallUpdateResult> {
    const downloadedPath = this.state.downloadedPath;
    const downloadedFile = this.downloadedFile;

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
    try {
      if (!downloadedFile || downloadedFile.path !== downloadedPath) {
        throw new Error('Update file has not been verified');
      }
      resolveLocalPath(downloadedPath);
      const stat = await fsp.lstat(downloadedPath);
      if (!stat.isFile() || stat.size !== downloadedFile.size) {
        throw new Error('Downloaded update file changed before installation');
      }
      const hash = createHash('sha256');
      for await (const chunk of fs.createReadStream(downloadedPath)) hash.update(chunk);
      if (hash.digest('hex') !== downloadedFile.digest) {
        throw new Error('Downloaded update checksum changed before installation');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.setState({ ...this.state, status: 'error', error: message });
      return { ok: false, error: message };
    }

    // Unpackaged dev mode: reveal downloaded installer cleanly and restore 'downloaded' status
    // so the user is never locked out of checking/re-installing updates.
    if (!this.isPackaged) {
      try {
        if (this.revealInFolder) {
          await this.revealInFolder(downloadedPath);
        } else if (this.state.releaseUrl && this.openExternal) {
          await this.openExternal(this.state.releaseUrl);
        }
        this.setState({
          ...this.state,
          status: 'downloaded',
          error: undefined,
        });
        return {
          ok: true,
          message: `Revealed downloaded update at ${downloadedPath}`,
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

    let pendingScript: string | undefined;
    try {
      if (this.isPortable) {
        if (!this.portableExecutableFile) throw new Error('Portable executable path is missing');
        await fsp.mkdir(this.downloadDir, { recursive: true });
        const scriptPath = path.join(
          this.downloadDir,
          `pyp-portable-update-${this.pid}-${Date.now()}.ps1`,
        );
        const scriptContent = buildPortableUpdateScript({
          pid: this.pid,
          targetExe: this.portableExecutableFile,
          downloadedExe: downloadedPath,
          expectedDigest: downloadedFile.digest,
        });
        // Write UTF-8 with BOM (\uFEFF) so Windows PowerShell 5.1 reads Vietnamese/Unicode paths accurately
        await fsp.writeFile(scriptPath, `\uFEFF${scriptContent}`, 'utf8');
        pendingScript = scriptPath;

        const psExe = path.join(
          process.env.SystemRoot || 'C:\\Windows',
          'System32',
          'WindowsPowerShell',
          'v1.0',
          'powershell.exe',
        );
        const executable = fs.existsSync(psExe) ? psExe : 'powershell.exe';
        await this.launch(
          executable,
          [
            '-NoProfile',
            '-NonInteractive',
            '-WindowStyle',
            'Hidden',
            '-ExecutionPolicy',
            'Bypass',
            '-File',
            scriptPath,
          ],
          {
            detached: true,
            stdio: 'ignore',
            windowsHide: true,
          },
        );
      } else {
        // Packaged NSIS Setup installer
        await this.launch(downloadedPath, [], {
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
        });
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
      if (pendingScript) await fsp.rm(pendingScript, { force: true }).catch(() => undefined);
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
