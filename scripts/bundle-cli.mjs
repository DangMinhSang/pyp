#!/usr/bin/env node
/**
 * Bundles @pyp/cli (inlining @pyp/core, @pyp/i18n, and @pyp/server) into a single
 * standalone ESM executable `bin/pyp.mjs` suitable for publishing as `pyp-polygon` on npm.
 *
 * Public runtime dependencies (chalk, commander, cors, express, js-yaml, multer) remain
 * external and are declared in root package.json `dependencies`.
 * Desktop/Electron imports remain external so global CLI installs stay lightweight.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function run(cmd) {
  execSync(cmd, { cwd: rootDir, stdio: 'inherit' });
}

async function main() {
  // Ensure workspace packages needed by the CLI are freshly compiled.
  for (const pkg of ['@pyp/core', '@pyp/i18n', '@pyp/server', '@pyp/cli']) {
    run(`npm run build -w ${pkg}`);
  }

  const entryPoint = path.join(rootDir, 'packages', 'cli', 'dist', 'bin.js');
  if (!fs.existsSync(entryPoint)) {
    throw new Error(`CLI entry point not found at ${entryPoint}`);
  }

  const outDir = path.join(rootDir, 'bin');
  const outFile = path.join(outDir, 'pyp.mjs');
  fs.mkdirSync(outDir, { recursive: true });

  const esbuild = await import('esbuild');
  await esbuild.build({
    entryPoints: [entryPoint],
    outfile: outFile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node18',
    sourcemap: false,
    minify: false,
    external: [
      'chalk',
      'commander',
      'cors',
      'express',
      'js-yaml',
      'multer',
      '@pyp/desktop',
      '@pyp/desktop/*',
      'electron',
    ],
  });

  // Ensure exact single shebang line at top of bin/pyp.mjs
  let code = fs.readFileSync(outFile, 'utf8');
  code = code.replace(/^(#!\/usr\/bin\/env node\r?\n)+/, '');
  fs.writeFileSync(outFile, `#!/usr/bin/env node\n${code}`, 'utf8');

  try {
    fs.chmodSync(outFile, 0o755);
  } catch {
    // Best-effort on Windows
  }

  const stat = fs.statSync(outFile);
  console.log(`Bundled standalone CLI -> ${path.relative(rootDir, outFile)} (${(stat.size / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error('Failed to bundle CLI:', err);
  process.exit(1);
});
