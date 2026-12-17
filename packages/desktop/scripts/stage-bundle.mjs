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

// Verify all required compiled entrypoints exist before packaging
const requiredEntrypoints = [
  path.join(repoRoot, 'packages', 'web', 'dist', 'index.html'),
  path.join(desktopDir, 'dist', 'main.js'),
  path.join(desktopDir, 'dist', 'preload.cjs'),
  path.join(repoRoot, 'packages', 'core', 'dist', 'index.js'),
  path.join(repoRoot, 'packages', 'i18n', 'dist', 'index.js'),
];
for (const entryPath of requiredEntrypoints) {
  if (!fs.existsSync(entryPath)) {
    throw new Error(
      `Missing compiled entrypoint at ${entryPath}. Run "npm run build" at the repository root before packaging.`,
    );
  }
}

fs.rmSync(stageRoot, { recursive: true, force: true });
fs.mkdirSync(stageRoot, { recursive: true });

// Track top-level staged package versions (name -> version) so nested version conflicts
// are preserved inside `<parent>/node_modules/<dep>` instead of silently dropped.
const stagedTopLevelVersions = new Map();
const stagedList = [];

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

function readPackageJson(dir) {
  const pkgJsonPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) return {};
  return JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
}

function copyPackageFiles(srcDir, destDir) {
  fs.mkdirSync(path.dirname(destDir), { recursive: true });
  const skipTopLevel = new Set(['.git', 'test', 'tests', 'node_modules']);
  fs.cpSync(srcDir, destDir, {
    recursive: true,
    dereference: true,
    filter: (src) => {
      if (src === srcDir) return true;
      const rel = path.relative(srcDir, src);
      const firstSegment = rel.split(path.sep)[0];
      // Only skip top-level .git / test / tests / node_modules, never nested runtime files
      return !skipTopLevel.has(firstSegment);
    },
  });
}

function copyRuntimeDependency(pkgName, fromDir, targetNodeModulesRoot = stageRoot, activeChain = new Set()) {
  const resolvedDir = resolvePackageDir(pkgName, fromDir);
  if (!resolvedDir) {
    throw new Error(`Could not resolve runtime dependency "${pkgName}" from ${fromDir}`);
  }

  const pkgJson = readPackageJson(resolvedDir);
  const version = String(pkgJson.version ?? '0.0.0');
  const visitKey = `${pkgName}@${version}`;
  if (activeChain.has(visitKey)) {
    return;
  }

  let destDir;
  if (targetNodeModulesRoot === stageRoot) {
    const existingVersion = stagedTopLevelVersions.get(pkgName);
    if (existingVersion === version) {
      return;
    }
    if (existingVersion !== undefined) {
      // Version conflict with an already-staged top-level package; stage nested under parent
      destDir = path.join(stageRoot, path.relative(stageRoot, fromDir), 'node_modules', pkgName);
    } else {
      stagedTopLevelVersions.set(pkgName, version);
      destDir = path.join(stageRoot, pkgName);
    }
  } else {
    destDir = path.join(targetNodeModulesRoot, pkgName);
  }

  copyPackageFiles(resolvedDir, destDir);
  stagedList.push(`${pkgName}@${version}`);

  const nextChain = new Set(activeChain);
  nextChain.add(visitKey);

  for (const depName of Object.keys(pkgJson.dependencies ?? {})) {
    const nestedDir = path.join(resolvedDir, 'node_modules', depName);
    if (fs.existsSync(nestedDir)) {
      const nestedPkg = readPackageJson(fs.realpathSync(nestedDir));
      const nestedVersion = String(nestedPkg.version ?? '0.0.0');
      const topVersion = stagedTopLevelVersions.get(depName);
      if (topVersion !== undefined && topVersion !== nestedVersion) {
        copyRuntimeDependency(depName, resolvedDir, path.join(destDir, 'node_modules'), nextChain);
        continue;
      }
    }
    copyRuntimeDependency(depName, resolvedDir, stageRoot, nextChain);
  }
}

for (const ws of workspacePackages) {
  const pkgJsonPath = path.join(ws.srcDir, 'package.json');
  const distDir = path.join(ws.srcDir, 'dist');
  const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));

  const destDir = path.join(stageRoot, ws.name);
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(pkgJsonPath, path.join(destDir, 'package.json'));
  fs.cpSync(distDir, path.join(destDir, 'dist'), { recursive: true, dereference: true });
  stagedTopLevelVersions.set(ws.name, String(pkgJson.version ?? '0.0.0'));
  stagedList.push(`${ws.name}@${pkgJson.version ?? '0.0.0'}`);

  for (const depName of Object.keys(pkgJson.dependencies ?? {})) {
    copyRuntimeDependency(depName, ws.srcDir, stageRoot);
  }
}

console.log(
  `[stage-bundle] Staged ${stagedList.length} runtime packages into ${stageRoot}:`,
  stagedList.sort().join(', '),
);
