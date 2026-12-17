#!/usr/bin/env node
/**
 * Bundles @pyp/cli directly from TypeScript source (`packages/cli/src/bin.ts`),
 * inlining @pyp/core, @pyp/i18n, and @pyp/server via an esbuild workspace resolver
 * plugin into a standalone ESM executable `bin/pyp.mjs` with Vite assets in `bin/web`.
 *
 * Works cleanly under `npm install -g github:...` (where `npm_config_global=true`
 * forbids `npm -w` workspace subcommands) without requiring prebuilt `dist/` folders.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

export async function bundleCli(projectDir = rootDir) {
  const entryPoint = path.join(projectDir, 'packages', 'cli', 'src', 'bin.ts');
  if (!fs.existsSync(entryPoint)) {
    throw new Error(`CLI TypeScript entry point not found at ${entryPoint}`);
  }

  const outDir = path.join(projectDir, 'bin');
  const outFile = path.join(outDir, 'pyp.mjs');
  fs.mkdirSync(outDir, { recursive: true });

  const esbuild = await import('esbuild');
  const workspaceSourcePlugin = {
    name: 'pyp-workspace-source',
    setup(build) {
      build.onResolve({ filter: /^@pyp\/(core|i18n|server)$/ }, (args) => ({
        path: path.join(projectDir, 'packages', args.path.slice('@pyp/'.length), 'src', 'index.ts'),
      }));
    },
  };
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

  const webDir = path.join(projectDir, 'packages', 'web');
  if (!fs.existsSync(path.join(webDir, 'index.html'))) {
    throw new Error(`Web UI source not found at ${webDir}`);
  }
  const webRequire = createRequire(path.join(rootDir, 'packages', 'web', 'package.json'));
  const viteManifest = webRequire.resolve('vite/package.json');
  const { main: viteEntry } = webRequire(viteManifest);
  const { build } = await import(pathToFileURL(path.resolve(path.dirname(viteManifest), viteEntry)).href);
  const previousDir = process.cwd();
  try {
    process.chdir(webDir);
    await build({
      root: webDir,
      resolve: {
        alias: { '@pyp/i18n': path.join(projectDir, 'packages', 'i18n', 'src', 'index.ts') },
      },
      build: { outDir: path.join(outDir, 'web'), emptyOutDir: true },
    });
  } finally {
    process.chdir(previousDir);
  }

  const stat = fs.statSync(outFile);
  console.log(
    `Bundled standalone CLI -> ${path.relative(rootDir, outFile)} (${(stat.size / 1024).toFixed(1)} KB)`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  bundleCli().catch((err) => {
    console.error('Failed to bundle CLI:', err);
    process.exitCode = 1;
  });
}
