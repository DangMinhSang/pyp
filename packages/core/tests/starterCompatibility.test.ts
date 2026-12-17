import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildStarterKit, CHECKER_PRESETS } from '../src/starter-kit.js';

const kit = buildStarterKit({ checker: 'custom', interactive: true });
const scriptCommands = kit.script.trimEnd().split('\n').map((line) => {
  const match = /^(\w+) (\d+) > (\d+)$/.exec(line);
  if (!match) throw new Error(`Invalid starter script command: ${line}`);
  const [, command, seed, index] = match;
  return { command, seed, index: Number(index) };
});

describe('starter compatibility contracts', () => {
  it('targets the emitted generator with distinct seeds and reserves sample index 1', () => {
    expect(scriptCommands.map(({ index }) => index)).toEqual([2, 3, 4]);
    expect(new Set(scriptCommands.map(({ seed }) => seed)).size).toBe(scriptCommands.length);
    for (const { command } of scriptCommands) {
      expect(kit.files).toContainEqual(expect.objectContaining({ name: `${command}.cpp`, type: 'source' }));
    }
  });

  it.each(CHECKER_PRESETS)('documents the emitted checker source for $id on both platforms', ({ id, checker }) => {
    const selected = buildStarterKit({ checker: id });
    const readme = selected.localFiles['README.local.md'];
    const checkerPaths = [...readme.matchAll(/^g\+\+ .* -I \. (\S+) -o build\/checker(?:\.exe)?$/gm)];
    const expectedPath = checker.startsWith('std::') ? `checkers/${checker.slice(5)}` : `files/source/${checker}`;
    expect(checkerPaths.map((match) => match[1])).toEqual([expectedPath, expectedPath]);
    const checkerSource = selected.localFiles[expectedPath] ?? selected.files.find(({ name }) => name === checker)?.content;
    expect(checkerSource).toContain('registerTestlibCmd(argc, argv)');
  });

  it('warns that YES/NO needs matching statement, solution and sample answers', () => {
    const readme = buildStarterKit({ checker: 'yes-no' }).localFiles['README.local.md'];
    expect(readme).toContain('The yes-no checker requires YES/NO output.');
    expect(readme).toContain('Change the statement, solution and all sample answers');
  });
});

const compiler = process.env.PYP_CPP_SMOKE === '1'
  ? spawnSync('g++', ['--version'], { encoding: 'utf8', timeout: 5000 })
  : undefined;
const compilerError = compiler?.error;
const compilerMissing = !!compilerError && 'code' in compilerError && compilerError.code === 'ENOENT';
const nativeEol = process.platform === 'win32' ? '\r\n' : '\n';

describe.skipIf(!compiler || compilerMissing)('starter C++ smoke (PYP_CPP_SMOKE=1)', () => {
  const executables = new Map<string, string>();
  let tempRoot: string;
  let directory: string | undefined;

  beforeAll(() => {
    expect(compiler?.error).toBeUndefined();
    expect(compiler?.status, compiler?.stderr).toBe(0);
    tempRoot = fs.realpathSync(os.tmpdir());
    directory = fs.mkdtempSync(path.join(tempRoot, 'pyp-cpp-smoke-'));
    writeFixture('testlib.h', kit.localFiles['testlib.h']);
  });

  afterAll(() => {
    if (!directory) return;
    const target = fs.realpathSync(directory);
    expect(path.dirname(target)).toBe(tempRoot);
    expect(path.basename(target)).toMatch(/^pyp-cpp-smoke-/);
    fs.rmSync(target, { recursive: true });
  });

  function writeFixture(name: string, content: string): string {
    const filename = path.join(directory!, name);
    fs.writeFileSync(filename, content, 'utf8');
    return filename;
  }

  function executable(name: string): string {
    const cached = executables.get(name);
    if (cached) return cached;
    const sourceName = `${name}.cpp`;
    const source = kit.files.find((file) => file.name === sourceName)?.content
      ?? kit.solutions.find((solution) => solution.name === sourceName)?.content
      ?? kit.localFiles[`checkers/${sourceName}`];
    const filename = writeFixture(sourceName, source);
    const binary = path.join(directory!, name + (process.platform === 'win32' ? '.exe' : ''));
    const result = spawnSync('g++', ['-std=c++17', '-O0', '-I', '.', filename, '-o', binary], {
      cwd: directory, encoding: 'utf8', timeout: 20_000,
    });
    if (result.error) throw result.error;
    expect(result.status, `${sourceName}: ${result.stderr}`).toBe(0);
    executables.set(name, binary);
    return binary;
  }

  function run(name: string, args: string[] = [], input?: string) {
    const result = spawnSync(executable(name), args, { cwd: directory, input, encoding: 'utf8', timeout: 5000 });
    if (result.error) throw result.error;
    expect(result.signal, result.stderr).toBeNull();
    return result;
  }

  function check(name: string, actual: string, expected: string, status: number) {
    const args = [writeFixture('input.txt', `2 3${nativeEol}`), writeFixture('actual.txt', actual), writeFixture('answer.txt', expected)];
    const result = run(name, args);
    expect(result.status, result.stderr).toBe(status);
  }

  it('replays generator seeds byte-for-byte and checks MAIN against independent answers', { timeout: 60_000 }, () => {
    const generated = new Set<string>();
    for (const { command, seed } of scriptCommands) {
      const firstRun = run(command, [seed]);
      const secondRun = run(command, [seed]);
      expect(firstRun.status, firstRun.stderr).toBe(0);
      expect(secondRun.status, secondRun.stderr).toBe(0);
      expect(secondRun.stdout).toBe(firstRun.stdout);
      generated.add(firstRun.stdout);
      const values = /^(-?\d+) (-?\d+)\r?\n$/.exec(firstRun.stdout);
      expect(values, firstRun.stdout).not.toBeNull();
      const validation = run('validator', [], firstRun.stdout);
      expect(validation.status, validation.stderr).toBe(0);
      const solution = run('main', [], firstRun.stdout);
      expect(solution.status, solution.stderr).toBe(0);
      expect(solution.stdout).toBe(`${BigInt(values![1]) + BigInt(values![2])}${nativeEol}`);
    }
    expect(generated.size).toBe(scriptCommands.length);
  });

  it('accepts native, LF and CRLF fixtures without relaxing strict validation', { timeout: 25_000 }, () => {
    for (const eol of new Set([nativeEol, '\n', '\r\n'])) {
      const result = run('validator', [], `-1000000000 1000000000${eol}`);
      expect(result.status, result.stderr).toBe(0);
    }
    for (const invalid of ['2 3', '2 3\r', `2\t3${nativeEol}`, `2  3${nativeEol}`, `2 3 ${nativeEol}`,
      `2 3${nativeEol}0${nativeEol}`, `1000000001 0${nativeEol}`, `0 -1000000001${nativeEol}`]) {
      expect(run('validator', [], invalid).status, JSON.stringify(invalid)).toBe(3);
    }
  });

  it.each([
    ['icmp', '2147483647', '2147483646'],
    ['ncmp', '-9223372036854775808 5', '-9223372036854775808 6'],
    ['checker', '9223372036854775807', '9223372036854775806'],
  ])('checks exact integer values and rejects wrong or extra output with %s', { timeout: 25_000 }, (name, answer, wrong) => {
    check(name, answer, answer, 0);
    check(name, wrong, answer, 1);
    check(name, `${answer} 1`, answer, name === 'icmp' ? 2 : 1);
  });

  it.each([4, 6, 9])('checks absolute and relative tolerances for float-%i', { timeout: 25_000 }, (digits) => {
    const name = `rcmp${digits}`;
    const epsilon = 10 ** -digits;
    check(name, `${epsilon / 2} ${10000 * (1 + epsilon / 2)}`, '0 10000', 0);
    check(name, `${epsilon * 2} 10000`, '0 10000', 1);
    check(name, `0 ${10000 * (1 + epsilon * 2)}`, '0 10000', 1);
    check(name, '0 10000 1', '0 10000', 2);
  });

  it('accepts case-insensitive YES/NO but fails on the unchanged A+B jury answer', { timeout: 25_000 }, () => {
    check('yesno', 'yEs', 'YES', 0);
    check('yesno', 'NO', 'YES', 1);
    check('yesno', '5', '5', 3);
  });

  it('runs interactor and MAIN over live pipes and checks the recorded response', { timeout: 60_000 }, async () => {
    const input = writeFixture('input.txt', `2 3${nativeEol}`);
    const output = path.join(directory!, 'interaction.txt');
    const answer = writeFixture('answer.txt', `5${nativeEol}`);
    const interactorBinary = executable('interactor');
    const mainBinary = executable('main');
    const interactor = spawn(interactorBinary, [input, output], { cwd: directory, timeout: 5000 });
    const main = spawn(mainBinary, [], { cwd: directory, timeout: 5000 });
    let request = '';
    let verdict = '';
    const pipeErrors: Error[] = [];
    interactor.stdout.on('data', (chunk) => { request += chunk.toString(); });
    interactor.stderr.on('data', (chunk) => { verdict += chunk.toString(); });
    interactor.stdin.on('error', (error) => pipeErrors.push(error));
    main.stdin.on('error', (error) => pipeErrors.push(error));
    const exits = Promise.all([once(interactor, 'close'), once(main, 'close')]);
    interactor.stdout.pipe(main.stdin, { end: false });
    main.stdout.pipe(interactor.stdin, { end: false });
    expect(await exits, verdict).toEqual([[0, null], [0, null]]);
    expect(pipeErrors).toEqual([]);
    expect(request).toBe(`2 3${nativeEol}`);
    expect(fs.readFileSync(output, 'utf8')).toBe(`5${nativeEol}`);
    const checked = run('checker', [input, output, answer]);
    expect(checked.status, checked.stderr).toBe(0);
    const wrong = run('interactor', [input, output], `4${nativeEol}`);
    expect(wrong.status, wrong.stderr).toBe(1);
  });
});
