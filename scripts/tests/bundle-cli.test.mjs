import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { bundleCli } from '../bundle-cli.mjs';
import { preparePackage, shouldPrepare } from '../prepare.mjs';

const rootDir = fileURLToPath(new URL('../../', import.meta.url));

test('standalone bundle ships usable web assets without workspace sources', async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'pyp bundle fixture '));
  try {
    const cliDir = path.join(fixture, 'packages/cli/src');
    const serverDir = path.join(fixture, 'packages/server/src');
    const webDir = path.join(fixture, 'packages/web');
    for (const dir of [cliDir, serverDir, webDir]) fs.mkdirSync(dir, { recursive: true });
    const utilsPath = path.join(rootDir, 'packages/server/src/utils.ts').replace(/\\/g, '/');
    fs.writeFileSync(path.join(serverDir, 'index.ts'), `export { resolveDefaultStaticDir } from ${JSON.stringify(utilsPath)};`);
    fs.writeFileSync(path.join(cliDir, 'bin.ts'), `#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveDefaultStaticDir } from '@pyp/server';
const uiDir = resolveDefaultStaticDir(path.dirname(fileURLToPath(import.meta.url)));
console.log(JSON.stringify({ uiDir, html: fs.readFileSync(path.join(uiDir, 'index.html'), 'utf8') }));
`);
    fs.writeFileSync(path.join(webDir, 'index.html'), '<!doctype html><html><body><div id="app">Bundled fixture</div><script type="module" src="/main.js"></script></body></html>');
    fs.writeFileSync(path.join(webDir, 'main.js'), 'document.querySelector("#app").dataset.ready = "true";');
    await bundleCli(fixture);
    const bundle = path.join(fixture, 'bin/pyp.mjs');
    assert.equal((fs.readFileSync(bundle, 'utf8').match(/^#!\/usr\/bin\/env node$/gm) ?? []).length, 1);
    assert.ok(fs.existsSync(path.join(fixture, 'bin/web/index.html')));
    assert.ok(fs.readdirSync(path.join(fixture, 'bin/web/assets')).some((file) => file.endsWith('.js')));
    const installed = path.join(fixture, 'installed');
    fs.mkdirSync(installed);
    fs.cpSync(path.join(fixture, 'bin'), path.join(installed, 'bin'), { recursive: true });
    const output = JSON.parse(execFileSync(process.execPath, [path.join(installed, 'bin/pyp.mjs')], {
      cwd: installed, encoding: 'utf8',
    }));
    assert.equal(output.uiDir, path.join(installed, 'bin/web'));
    assert.match(output.html, /Bundled fixture/);
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    assert.ok(pkg.files.some((entry) => ['bin', 'bin/', 'bin/**'].includes(entry)));
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});

test('prepare detects install contexts and strips npm global flags in child environment', () => {
  assert.equal(shouldPrepare('D:/dev/pyp', {}), false);
  assert.equal(shouldPrepare('D:/dev/pyp', { NPM_CONFIG_GLOBAL: 'true' }), true);
  assert.equal(shouldPrepare('D:/cache/git-clone-123', {}), true);
  assert.equal(shouldPrepare('D:\\node_modules\\pyp-polygon', {}), true);
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'pyp prepare fixture '));
  try {
    for (const dir of ['packages/cli/src', 'packages/core/src', 'scripts']) {
      fs.mkdirSync(path.join(fixture, dir), { recursive: true });
    }
    fs.writeFileSync(path.join(fixture, 'packages/cli/src/bin.ts'), '');
    fs.writeFileSync(path.join(fixture, 'packages/core/src/index.ts'), '');
    fs.writeFileSync(path.join(fixture, 'scripts/bundle-cli.mjs'), `import fs from 'node:fs'; fs.writeFileSync('child-env.json', JSON.stringify(process.env));`);
    assert.equal(preparePackage(fixture, { ...process.env, NPM_CONFIG_GLOBAL: 'true', npm_config_global: 'true' }), true);
    const env = JSON.parse(fs.readFileSync(path.join(fixture, 'child-env.json'), 'utf8'));
    assert.ok(Object.keys(env).every((key) => key.toLowerCase() !== 'npm_config_global'));
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});
