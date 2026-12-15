#!/usr/bin/env node
/**
 * Safe npm `prepare` hook:
 * - During `npm install -g github:DangMinhSang/pyp#v1.0.0`, builds & bundles `bin/pyp.mjs`
 *   so the `pyp` command works immediately out of the box.
 * - During normal monorepo development (`npm install`), skips silently if packages are
 *   still being authored or esbuild is not yet installed.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const cliSrc = path.join(rootDir, 'packages', 'cli', 'src');
const coreSrc = path.join(rootDir, 'packages', 'core', 'src');
const outFile = path.join(rootDir, 'bin', 'pyp.mjs');
const isGlobalOrGitInstall =
  process.env.npm_config_global === 'true' ||
  rootDir.includes('_cacache') ||
  rootDir.includes('node_modules');

if (isGlobalOrGitInstall && fs.existsSync(cliSrc) && fs.existsSync(coreSrc) && !fs.existsSync(outFile)) {
  execSync('node scripts/bundle-cli.mjs', { cwd: rootDir, stdio: 'inherit' });
}
