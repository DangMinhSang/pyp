import path from 'node:path';

export interface DesktopCliArgs {
  workspaceDir?: string;
  devUrl?: string;
  smokeTest: boolean;
  captureScreenshotsDir?: string;
}

const KNOWN_CLI_FLAGS = new Set([
  '--dir',
  '-d',
  '--workspace',
  '--dev-url',
  '--capture-screenshots',
  '--smoke-test',
]);

function isKnownCliFlag(token: string): boolean {
  if (KNOWN_CLI_FLAGS.has(token)) {
    return true;
  }
  return (
    token.startsWith('--dir=') ||
    token.startsWith('--workspace=') ||
    token.startsWith('--dev-url=') ||
    token.startsWith('--capture-screenshots=')
  );
}

/**
 * Parses CLI arguments passed to the Electron Desktop App (supports both
 * `electron . --dir <path>` and packaged `PYP.exe --dir <path>`, including
 * directory names starting with `-`).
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
      if (next !== undefined && next.trim() && !isKnownCliFlag(next)) {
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
      if (next !== undefined && next.trim() && !isKnownCliFlag(next)) {
        devUrl = next.trim();
        i++;
      }
    } else if (arg.startsWith('--dev-url=')) {
      const value = arg.slice('--dev-url='.length).trim();
      if (value) devUrl = value;
    } else if (arg === '--capture-screenshots') {
      const next = argv[i + 1];
      if (next !== undefined && next.trim() && !isKnownCliFlag(next)) {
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
