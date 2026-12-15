import path from 'node:path';

export interface DesktopCliArgs {
  workspaceDir?: string;
  devUrl?: string;
  smokeTest: boolean;
  captureScreenshotsDir?: string;
}

/**
 * Parses CLI arguments passed to the Electron Desktop App (supports both
 * `electron . --dir <path>` and packaged `PYP.exe --dir <path>`).
 */
export function parseCliArgs(
  argv: readonly string[],
  env: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd(),
): DesktopCliArgs {
  let workspaceDir: string | undefined;
  let devUrl: string | undefined = env.PYP_DEV_URL?.trim() || undefined;
  let smokeTest = env.PYP_SMOKE_TEST === '1' || env.PYP_SMOKE_TEST === 'true';
  let captureScreenshotsDir: string | undefined = env.PYP_CAPTURE_SCREENSHOTS?.trim()
    ? path.resolve(cwd, env.PYP_CAPTURE_SCREENSHOTS.trim())
    : undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg) continue;

    if (arg === '--dir' || arg === '-d' || arg === '--workspace') {
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        workspaceDir = path.resolve(cwd, next);
        i++;
      }
    } else if (arg.startsWith('--dir=')) {
      const value = arg.slice('--dir='.length).trim();
      if (value) workspaceDir = path.resolve(cwd, value);
    } else if (arg.startsWith('--workspace=')) {
      const value = arg.slice('--workspace='.length).trim();
      if (value) workspaceDir = path.resolve(cwd, value);
    } else if (arg === '--dev-url') {
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        devUrl = next.trim();
        i++;
      }
    } else if (arg.startsWith('--dev-url=')) {
      const value = arg.slice('--dev-url='.length).trim();
      if (value) devUrl = value;
    } else if (arg === '--capture-screenshots') {
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        captureScreenshotsDir = path.resolve(cwd, next);
        i++;
      }
    } else if (arg.startsWith('--capture-screenshots=')) {
      const value = arg.slice('--capture-screenshots='.length).trim();
      if (value) captureScreenshotsDir = path.resolve(cwd, value);
    } else if (arg === '--smoke-test') {
      smokeTest = true;
    }
  }

  if (!workspaceDir && env.PYP_WORKSPACE_DIR?.trim()) {
    workspaceDir = path.resolve(cwd, env.PYP_WORKSPACE_DIR.trim());
  }

  return {
    workspaceDir,
    devUrl,
    smokeTest,
    captureScreenshotsDir,
  };
}
