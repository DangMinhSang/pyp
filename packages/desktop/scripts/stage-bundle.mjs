/**
 * Stages real (non-symlinked) copies of workspace packages (`@pyp/core`, `@pyp/i18n`)
 * and all of their transitive runtime dependencies into `build/stage-node-modules`
 * so `electron-builder` produces a 100% self-contained standalone `.exe`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const desktopDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(desktopDir, '../..');
const rootNodeModules = path.join(repoRoot, 'node_modules');
const stageRoot = path.join(desktopDir, 'build', 'stage-node-modules');

const workspacePackages = [
  { name: '@pyp/core', srcDir: path.join(repoRoot, 'packages', 'core') },
  { name: '@pyp/i18n', srcDir: path.join(repoRoot, 'packages', 'i18n') },
];

// Verify web UI bundle exists before packaging
const webDistIndex = path.join(repoRoot, 'packages', 'web', 'dist', 'index.html');
if (!fs.existsSync(webDistIndex)) {
  throw new Error(
    `Missing built UI bundle at ${webDistIndex}. Run "npm run build" at the repository root before packaging.`,
  );
}

fs.rmSync(stageRoot, { recursive: true, force: true });
fs.mkdirSync(stageRoot, { recursive: true });

const copiedDeps = new Set();

function resolvePackageDir(pkgName, fromDir) {
  const candidates = [
    path.join(fromDir, 'node_modules', pkgName),
    path.join(desktopDir, 'node_modules', pkgName),
    path.join(rootNodeModules, pkgName),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.realpathSync(candidate);
    }
  }
  return null;
}

function copyRuntimeDependency(pkgName, fromDir) {
  if (copiedDeps.has(pkgName)) return;
  copiedDeps.add(pkgName);

  const resolvedDir = resolvePackageDir(pkgName, fromDir);
  if (!resolvedDir) {
    throw new Error(`Could not resolve runtime dependency "${pkgName}" from ${fromDir}`);
  }

  const destDir = path.join(stageRoot, pkgName);
  fs.mkdirSync(path.dirname(destDir), { recursive: true });
  fs.cpSync(resolvedDir, destDir, {
    recursive: true,
    dereference: true,
    filter: (src) => {
      const base = path.basename(src);
      return base !== '.git' && base !== 'test' && base !== 'tests' && base !== 'node_modules';
    },
  });

  const pkgJsonPath = path.join(resolvedDir, 'package.json');
  if (fs.existsSync(pkgJsonPath)) {
    const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    for (const depName of Object.keys(pkgJson.dependencies ?? {})) {
      copyRuntimeDependency(depName, resolvedDir);
    }
  }
}

for (const ws of workspacePackages) {
  const pkgJsonPath = path.join(ws.srcDir, 'package.json');
  const distDir = path.join(ws.srcDir, 'dist');
  if (!fs.existsSync(distDir)) {
    throw new Error(
      `Missing compiled dist/ for ${ws.name} at ${distDir}. Run "npm run build" first.`,
    );
  }

  const destDir = path.join(stageRoot, ws.name);
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(pkgJsonPath, path.join(destDir, 'package.json'));
  fs.cpSync(distDir, path.join(destDir, 'dist'), { recursive: true, dereference: true });
  copiedDeps.add(ws.name);

  const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  for (const depName of Object.keys(pkgJson.dependencies ?? {})) {
    copyRuntimeDependency(depName, ws.srcDir);
  }
}

console.log(
  `[stage-bundle] Staged ${copiedDeps.size} runtime packages into ${stageRoot}:`,
  Array.from(copiedDeps).sort().join(', '),
);
