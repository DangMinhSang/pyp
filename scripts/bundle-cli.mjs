#!/usr/bin/env node
/**
 * Bundles @pyp/cli directly from TypeScript source (`packages/cli/src/bin.ts`),
 * inlining @pyp/core, @pyp/i18n, and @pyp/server via an esbuild workspace resolver
 * plugin into a single standalone ESM executable `bin/pyp.mjs`.
 *
 * Works cleanly under `npm install -g github:...` (where `npm_config_global=true`
 * forbids `npm -w` workspace subcommands) without requiring prebuilt `dist/` folders.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const WORKSPACE_ENTRIES = new Map([
  ['@pyp/core', path.join(rootDir, 'packages', 'core', 'src', 'index.ts')],
  ['@pyp/i18n', path.join(rootDir, 'packages', 'i18n', 'src', 'index.ts')],
  ['@pyp/server', path.join(rootDir, 'packages', 'server', 'src', 'index.ts')],
]);

const workspaceSourcePlugin = {
  name: 'pyp-workspace-source',
  setup(build) {
    build.onResolve({ filter: /^@pyp\/(core|i18n|server)$/ }, (args) => {
      const target = WORKSPACE_ENTRIES.get(args.path);
      if (target && fs.existsSync(target)) {
        return { path: target };
      }
      return undefined;
    });
  },
};

async function main() {
  const entryPoint = path.join(rootDir, 'packages', 'cli', 'src', 'bin.ts');
  if (!fs.existsSync(entryPoint)) {
    throw new Error(`CLI TypeScript entry point not found at ${entryPoint}`);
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
    plugins: [workspaceSourcePlugin],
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
  console.log(
    `Bundled standalone CLI -> ${path.relative(rootDir, outFile)} (${(stat.size / 1024).toFixed(1)} KB)`,
  );
}

main().catch((err) => {
  console.error('Failed to bundle CLI:', err);
  process.exit(1);
});
