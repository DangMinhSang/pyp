import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

export interface LaunchDesktopOptions {
  /** Workspace directory passed to the Electron app via `--dir` */
  dir?: string;
  /** Optional Vite dev server URL (sets PYP_DEV_URL) */
  devUrl?: string;
  /** Keep stdio attached instead of detaching (default: false) */
  attached?: boolean;
  /** Optional extra args passed directly to Electron */
  extraArgs?: string[];
  /** Optional environment overrides */
  env?: Record<string, string | undefined>;
}

/**
 * Resolves the absolute path to the installed `electron` binary.
 */
export function resolveElectronBinary(): string {
  let electronBinary: unknown;
  try {
    electronBinary = require('electron') as unknown;
  } catch (err) {
    throw new Error(
      `Unable to resolve the Electron binary. Ensure dependencies are installed ("npm install"). (${err instanceof Error ? err.message : String(err)})`,
    );
  }
  if (typeof electronBinary !== 'string' || !electronBinary) {
    throw new Error(
      'Unable to resolve the Electron binary. Ensure dependencies are installed ("npm install").',
    );
  }
  return electronBinary;
}

/**
 * Resolves the root directory of `@pyp/desktop` (containing `package.json` with `"main": "dist/main.js"`).
 */
export function resolveDesktopPackageDir(): string {
  return path.resolve(__dirname, '..');
}

/**
 * Launches the native PYP Electron Desktop App.
 * Designed to be called by `@pyp/cli` (`pyp ui` / `pyp app`).
 */
export function launchDesktop(options: LaunchDesktopOptions = {}): ChildProcess {
  const electronBinary = resolveElectronBinary();
  const desktopDir = resolveDesktopPackageDir();
  const args: string[] = [desktopDir];

  if (options.dir?.trim()) {
    args.push('--dir', path.resolve(options.dir.trim()));
  }
  if (options.extraArgs?.length) {
    args.push(...options.extraArgs);
  }

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...(options.env ?? {}),
  };
  // Ensure ELECTRON_RUN_AS_NODE is never inherited by the GUI Electron process
  delete env.ELECTRON_RUN_AS_NODE;

  if (options.devUrl?.trim()) {
    env.PYP_DEV_URL = options.devUrl.trim();
  }
  if (options.dir?.trim()) {
    env.PYP_WORKSPACE_DIR = path.resolve(options.dir.trim());
  }

  const detached = !options.attached;
  const child = spawn(electronBinary, args, {
    cwd: desktopDir,
    env,
    detached,
    stdio: options.attached ? 'inherit' : 'ignore',
    windowsHide: false,
  });

  if (detached) {
    child.unref();
  }

  return child;
}
