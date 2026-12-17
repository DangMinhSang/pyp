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

export function shouldPrepare(projectDir = rootDir, env = process.env) {
  const normalized = projectDir.replace(/\\/g, '/');
  return env.npm_config_global === 'true' || env.NPM_CONFIG_GLOBAL === 'true' ||
    /(?:^|\/)(?:node_modules|_cacache)(?:\/|$)/i.test(normalized) ||
    /(?:^|\/)git-clone[^/]*(?:\/|$)/i.test(normalized) ||
    Boolean(env.npm_package_resolved?.startsWith('git+'));
}

export function preparePackage(projectDir = rootDir, env = process.env) {
  const cliEntry = path.join(projectDir, 'packages', 'cli', 'src', 'bin.ts');
  const coreEntry = path.join(projectDir, 'packages', 'core', 'src', 'index.ts');
  if (!shouldPrepare(projectDir, env) || !fs.existsSync(cliEntry) || !fs.existsSync(coreEntry)) return false;
  const cleanEnv = Object.fromEntries(Object.entries(env).filter(([key]) => key.toLowerCase() !== 'npm_config_global'));
  execFileSync(process.execPath, [path.join(projectDir, 'scripts', 'bundle-cli.mjs')], {
    cwd: projectDir,
    env: cleanEnv,
    stdio: 'inherit',
  });
  return true;
}

preparePackage();
