#!/usr/bin/env node
/**
 * Safe npm `prepare` hook:
 * - During `npm install -g github:DangMinhSang/pyp#v...` (or git dependency installs),
 *   bundles `bin/pyp.mjs` directly from TypeScript source via `esbuild` with
 *   `npm_config_global` stripped from the child environment.
 * - During normal local monorepo development (`npm install`), skips silently.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const cliEntry = path.join(rootDir, 'packages', 'cli', 'src', 'bin.ts');
const coreEntry = path.join(rootDir, 'packages', 'core', 'src', 'index.ts');
const outFile = path.join(rootDir, 'bin', 'pyp.mjs');

const isGlobalOrGitInstall =
  process.env.npm_config_global === 'true' ||
  process.env.NPM_CONFIG_GLOBAL === 'true' ||
  rootDir.includes('_cacache') ||
  rootDir.includes('git-clone') ||
  rootDir.includes('node_modules');

if (
  isGlobalOrGitInstall &&
  fs.existsSync(cliEntry) &&
  fs.existsSync(coreEntry) &&
  !fs.existsSync(outFile)
) {
  const cleanEnv = { ...process.env };
  delete cleanEnv.npm_config_global;
  delete cleanEnv.NPM_CONFIG_GLOBAL;

  execFileSync(process.execPath, [path.join(__dirname, 'bundle-cli.mjs')], {
    cwd: rootDir,
    env: cleanEnv,
    stdio: 'inherit',
  });
}
