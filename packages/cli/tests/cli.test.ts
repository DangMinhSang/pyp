import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ProfileStore, verifyApiSig, type PolygonParams } from '@pyp/core';
import { createProgram, runCli } from '../src/index.js';

const TEST_KEY = 'cli_test_key_001';
const TEST_SECRET = 'cli_super_secret_polygon_abc123456';

function parseMultipart(body: Buffer, contentType: string): Record<string, string | Buffer> {
  const match = /boundary=([^\s;]+)/i.exec(contentType);
  if (!match) return {};
  const boundary = match[1].replace(/^"|"$/g, '');
  const delim = Buffer.from(`--${boundary}`);
  const result: Record<string, string | Buffer> = {};

  let offset = body.indexOf(delim);
  while (offset !== -1) {
    offset += delim.length;
    if (body.subarray(offset, offset + 2).toString() === '--') break;
    if (body.subarray(offset, offset + 2).toString() === '\r\n') offset += 2;
    const nextDelim = body.indexOf(delim, offset);
    if (nextDelim === -1) break;
    const part = body.subarray(offset, nextDelim - 2);
    const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd !== -1) {
      const headerStr = part.subarray(0, headerEnd).toString('utf8');
      const content = part.subarray(headerEnd + 4);
      const nameMatch = /name="([^"]+)"/i.exec(headerStr);
      const isFile = /filename="/i.test(headerStr);
      if (nameMatch?.[1]) {
        result[nameMatch[1]] = isFile ? Buffer.from(content) : content.toString('utf8');
      }
    }
    offset = nextDelim;
  }
  return result;
}

async function startMockPolygon() {
  const recorded: Array<{ method: string; params: Record<string, string | Buffer>; sigValid: boolean }> = [];
  const statements: Record<string, Record<string, string>> = {
    english: {
      encoding: 'UTF-8',
      name: 'A + B',
      legend: 'Compute $a + b$.',
      input: 'Two integers.',
      output: 'One integer.',
      notes: '',
      tutorial: '',
    },
  };
  const resources = new Map<string, Buffer>();
  const zipData = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xaa, 0xbb]);

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks);
      const method = (req.url ?? '/').split('?')[0].replace(/^\/api\//, '').replace(/^\//, '');
      const contentType = String(req.headers['content-type'] ?? '');

      let params: Record<string, string | Buffer> = {};
      if (contentType.includes('multipart/form-data')) {
        params = parseMultipart(rawBody, contentType);
      } else {
        for (const [k, v] of new URLSearchParams(rawBody.toString('utf8')).entries()) {
          params[k] = v;
        }
      }

      const verifyParams: PolygonParams = {};
      for (const [k, v] of Object.entries(params)) {
        if (k !== 'apiSig') verifyParams[k] = v;
      }
      const sigValid =
        String(params.apiKey ?? '') === TEST_KEY &&
        Boolean(params.apiSig) &&
        verifyApiSig({
          method,
          params: verifyParams,
          apiSecret: TEST_SECRET,
          apiSig: String(params.apiSig ?? ''),
        });

      recorded.push({ method, params, sigValid });

      if (!sigValid) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'FAILED', comment: 'apiSig: Invalid signature' }));
        return;
      }

      const ok = (result?: unknown) => {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(result === undefined ? { status: 'OK' } : { status: 'OK', result }));
      };

      switch (method) {
        case 'problem.create':
          ok({ id: 1101, name: String(params.name), owner: 'author', accessType: 'OWNER' });
          return;
        case 'problems.list':
          ok([
            {
              id: 101,
              owner: 'author',
              name: 'sum-problem',
              deleted: false,
              favourite: false,
              accessType: 'OWNER',
              revision: 2,
              modified: false,
            },
          ]);
          return;
        case 'contest.problems':
          ok({
            A: {
              id: 101,
              owner: 'author',
              name: 'sum-problem',
              deleted: false,
              favourite: false,
              accessType: 'OWNER',
              revision: 2,
              modified: false,
            },
          });
          return;
        case 'problem.info':
          ok({ inputFile: 'stdin', outputFile: 'stdout', interactive: false, timeLimit: 1000, memoryLimit: 256 });
          return;
        case 'problem.viewTags':
          ok(['math', 'beginner']);
          return;
        case 'problem.viewGeneralDescription':
          ok('Sample general description');
          return;
        case 'problem.viewGeneralTutorial':
          ok('Sample general tutorial');
          return;
        case 'problem.statements':
          ok(statements);
          return;
        case 'problem.saveStatement': {
          const lang = String(params.lang ?? 'english');
          statements[lang] = {
            encoding: String(params.encoding ?? 'UTF-8'),
            name: String(params.name ?? ''),
            legend: String(params.legend ?? ''),
            input: String(params.input ?? ''),
            output: String(params.output ?? ''),
            notes: String(params.notes ?? ''),
            tutorial: String(params.tutorial ?? ''),
          };
          ok();
          return;
        }
        case 'problem.statementResources':
          ok(
            Array.from(resources.entries()).map(([name, buf]) => ({
              name,
              modificationTimeSeconds: 1700000000,
              length: buf.length,
            }))
          );
          return;
        case 'problem.saveStatementResource': {
          const name = String(params.name ?? 'file.bin');
          const fileVal = params.file;
          resources.set(name, Buffer.isBuffer(fileVal) ? fileVal : Buffer.from(String(fileVal ?? '')));
          ok();
          return;
        }
        case 'problem.viewStatementResource':
          res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
          res.end(resources.get(String(params.name ?? '')) ?? Buffer.alloc(0));
          return;
        case 'problem.checker':
          ok('std::ncmp.cpp');
          return;
        case 'problem.validator':
        case 'problem.interactor':
          ok('');
          return;
        case 'problem.validatorTests':
        case 'problem.checkerTests':
        case 'problem.viewTestGroup':
          ok([]);
          return;
        case 'problem.files':
          ok({ sourceFiles: [], resourceFiles: [], auxFiles: [] });
          return;
        case 'problem.solutions':
          ok([
            {
              name: 'main.cpp',
              modificationTimeSeconds: 1700000000,
              length: 25,
              sourceType: 'cpp.g++17',
              tag: 'MA',
            },
          ]);
          return;
        case 'problem.viewSolution':
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('int main() { return 0; }\n');
          return;
        case 'problem.script':
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('gen 1 > 2\n');
          return;
        case 'problem.tests':
          ok([{ index: 1, manual: true, input: '1 2\n', useInStatements: true }]);
          return;
        case 'problem.testInput':
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('1 2\n');
          return;
        case 'problem.testAnswer':
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('3\n');
          return;
        case 'problem.packages':
          ok([
            {
              id: 55,
              revision: 2,
              creationTimeSeconds: 1700000000,
              state: 'READY',
              comment: 'ready',
              type: 'standard',
            },
          ]);
          return;
        case 'problem.package':
          res.writeHead(200, { 'Content-Type': 'application/zip' });
          res.end(zipData);
          return;
        case 'problem.commitChanges':
          ok({ committed: true, conflictOccurred: false, message: 'Committed' });
          return;
        default:
          ok();
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}/api`,
    recorded,
    statements,
    resources,
    zipData,
    close: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}

describe('@pyp/cli commands & integration', () => {
  let tmpDir: string;
  let profileStore: ProfileStore;
  let mockPolygon: Awaited<ReturnType<typeof startMockPolygon>>;

  async function execCli(args: string[]): Promise<{ stdout: string; stderr: string }> {
    const outLines: string[] = [];
    const errLines: string[] = [];
    await runCli(['node', 'pyp', ...args], {
      profileStore,
      stdout: (s) => outLines.push(s),
      stderr: (s) => errLines.push(s),
      throwOnError: true,
      exitOverride: true,
    });
    return { stdout: outLines.join('\n'), stderr: errLines.join('\n') };
  }

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyp-cli-test-'));
    profileStore = new ProfileStore(path.join(tmpDir, 'config.json'));
    mockPolygon = await startMockPolygon();
  });

  afterAll(async () => {
    await mockPolygon.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('registers all required command groups', () => {
    const program = createProgram({ profileStore });
    const names = program.commands.map((c) => c.name());
    for (const expected of [
      'auth',
      'config',
      'init',
      'pull',
      'push',
      'publish',
      'ui',
      'problems',
      'contest',
      'access',
      'info',
      'meta',
      'vcs',
      'statement',
      'checker',
      'validator',
      'interactor',
      'file',
      'solution',
      'script',
      'test',
      'group',
      'package',
      'material',
      'invocation',
      'issue',
      'stress',
      'api',
    ]) {
      expect(names).toContain(expected);
    }
  });

  it('lists checker presets without creating a workspace or using credentials', async () => {
    for (const args of [['--list-checkers'], ['checkers']]) {
      const result = await execCli(['--json', 'init', ...args]);
      const data = JSON.parse(result.stdout);
      expect(data.defaultChecker).toBe('tokens');
      expect(data.checkers).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'custom' })]));
    }
    expect(mockPolygon.recorded).toHaveLength(0);
  });

  it('manages auth profiles & config lang', async () => {
    const add = await execCli([
      '--json',
      'auth',
      'add',
      'main',
      '--key',
      TEST_KEY,
      '--secret',
      TEST_SECRET,
      '--url',
      mockPolygon.baseUrl,
      '--active',
    ]);
    const addJson = JSON.parse(add.stdout) as { ok: boolean; active: string; profile: { secretMasked: string } };
    expect(addJson.ok).toBe(true);
    expect(addJson.active).toBe('main');
    expect(addJson.profile.secretMasked).not.toBe(TEST_SECRET);

    const testRes = await execCli(['--json', 'auth', 'test']);
    expect(JSON.parse(testRes.stdout)).toEqual({ ok: true, problemCount: 1 });

    const langRes = await execCli(['--json', 'config', 'lang', 'vi']);
    expect(JSON.parse(langRes.stdout)).toEqual({ ok: true, defaultLang: 'vi' });

    const showRes = await execCli(['--json', 'config', 'show']);
    const cfg = JSON.parse(showRes.stdout) as { defaultLang: string; activeProfile: string };
    expect(cfg.defaultLang).toBe('vi');
    expect(cfg.activeProfile).toBe('main');
  });

  it('initializes offline starter fixtures and honors checker and library flags', async () => {
    const dir = path.join(tmpDir, 'offline-starter');
    const result = await execCli(['--json', 'init', dir, '--checker', 'integers']);
    expect(JSON.parse(result.stdout).project.checker).toBe('std::ncmp.cpp');
    expect(fs.statSync(path.join(dir, 'testlib.h')).size).toBeGreaterThan(100_000);
    expect(fs.existsSync(path.join(dir, 'files/source/gen.cpp'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'files/source/validator.cpp'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'solutions/main.cpp'))).toBe(true);
    const leanDir = path.join(tmpDir, 'lean-starter');
    const lean = await execCli(['--json', 'init', leanDir, '--checker', 'custom', '--no-libraries']);
    expect(JSON.parse(lean.stdout).project.checker).toBe('checker.cpp');
    expect(fs.existsSync(path.join(leanDir, 'testlib.h'))).toBe(false);
    expect(fs.existsSync(path.join(leanDir, 'files/source/checker.cpp'))).toBe(true);
    await expect(execCli(['--json', 'init', path.join(tmpDir, 'bad-starter'), '--checker', 'not-a-preset'])).rejects.toThrow();
  });

  it('publishes real fixtures with opt-in creation, remembered IDs, and commit flags', async () => {
    const dir = path.join(tmpDir, 'publish-fixture');
    await execCli(['--json', 'init', dir, '--name', 'Publish fixture', '--no-libraries']);
    const before = mockPolygon.recorded.length;
    await expect(execCli(['--json', 'publish', dir])).rejects.toThrow(/problem ID/i);
    for (const flags of [['--problem-id', '0'], ['--problem-id', '9007199254740992'], ['--create', '--problem-id', '101']]) {
      await expect(execCli(['--json', 'publish', dir, ...flags])).rejects.toThrow();
    }
    expect(mockPolygon.recorded).toHaveLength(before);
    const created = await execCli(['--json', 'publish', dir, '--create', '--sections', 'info,statements',
      '--langs', 'en', '--commit', '--message', 'CLI publish fixture', '--minor', '--stop-on-error']);
    expect(JSON.parse(created.stdout)).toMatchObject({ ok: true, created: true, problemId: 1101 });
    const manifest = () => JSON.parse(fs.readFileSync(path.join(dir, 'problem.json'), 'utf8'));
    expect(manifest().problemId).toBe(1101);
    const commit = mockPolygon.recorded.slice(before).find((call) => call.method === 'problem.commitChanges');
    expect(commit?.params.message).toBe('CLI publish fixture');
    expect(commit?.params.minorChanges).toBe('true');
    const repeated = await execCli(['--json', 'publish', dir, '--create', '--sections', 'info']);
    expect(JSON.parse(repeated.stdout)).toMatchObject({ ok: true, created: false, problemId: 1101 });
    expect(mockPolygon.recorded.slice(before).filter((call) => call.method === 'problem.create')).toHaveLength(1);
    const existing = await execCli(['--json', 'publish', dir, '--problem-id', '101', '--sections', 'info']);
    expect(JSON.parse(existing.stdout)).toMatchObject({ ok: true, created: false, problemId: 101 });
    expect(manifest().problemId).toBe(101);
  });

  it('initializes, pushes, and pulls multi-language UTF-8 workspaces', async () => {
    const wsDir = path.join(tmpDir, 'my-problem');
    const initRes = await execCli([
      '--json',
      'init',
      wsDir,
      '--name',
      'Tổng Hai Số',
      '--langs',
      'vi,zh,en',
      '--time-limit',
      '1500',
      '--memory-limit',
      '512',
    ]);
    const initJson = JSON.parse(initRes.stdout) as { ok: boolean; languages: string[] };
    expect(initJson.ok).toBe(true);
    expect(initJson.languages.sort()).toEqual(['chinese', 'english', 'vietnamese']);
    expect(fs.existsSync(path.join(wsDir, 'statements', 'vietnamese', 'legend.tex'))).toBe(true);

    const pushRes = await execCli([
      '--json',
      'push',
      '101',
      wsDir,
      '--sections',
      'info,statements',
      '--langs',
      'vi,zh',
      '--commit',
      '-m',
      'Initial Vietnamese & Chinese statements',
    ]);
    const pushJson = JSON.parse(pushRes.stdout) as { ok: boolean; steps: Array<{ status: string }> };
    expect(pushJson.ok).toBe(true);
    expect(mockPolygon.statements.vietnamese?.name).toBe('Tổng Hai Số');
    expect(mockPolygon.statements.chinese?.name).toBe('Tổng Hai Số');

    const pullDir = path.join(tmpDir, 'pulled-problem');
    const pullRes = await execCli(['--json', 'pull', '101', pullDir]);
    const pullJson = JSON.parse(pullRes.stdout) as { ok: boolean; statements: string[] };
    expect(pullJson.ok).toBe(true);
    expect(pullJson.statements).toContain('vietnamese');
    expect(pullJson.statements).toContain('chinese');
  });

  it('handles statement save with global --lang and subcommand --lang simultaneously without collision', async () => {
    const viSave = await execCli([
      '--lang',
      'en',
      '--json',
      'statement',
      'save',
      '101',
      '--lang',
      'vi',
      '--name',
      'Bài Toán Tiếng Việt',
      '--legend',
      'Cho hai số nguyên $a$ và $b$.',
    ]);
    expect(JSON.parse(viSave.stdout)).toEqual({ ok: true, problemId: 101, lang: 'vietnamese' });
    expect(mockPolygon.statements.vietnamese?.name).toBe('Bài Toán Tiếng Việt');

    const zhSave = await execCli([
      '--lang',
      'vi',
      '--json',
      'statement',
      'save',
      '101',
      '--lang',
      'zh',
      '--name',
      '中文题目名称',
      '--legend',
      '计算 $a + b$。',
    ]);
    expect(JSON.parse(zhSave.stdout)).toEqual({ ok: true, problemId: 101, lang: 'chinese' });
    expect(mockPolygon.statements.chinese?.name).toBe('中文题目名称');

    // Trailing --json and subcommand --lang without root --lang
    const trailingJson = await execCli([
      'statement',
      'save',
      '101',
      '--lang',
      'en',
      '--name',
      'Trailing Flag Test',
      '--json',
    ]);
    expect(JSON.parse(trailingJson.stdout)).toEqual({ ok: true, problemId: 101, lang: 'english' });
    expect(mockPolygon.statements.english?.name).toBe('Trailing Flag Test');

    // Trailing --json on another subcommand
    const listTrailing = await execCli(['problems', 'list', '--json']);
    expect((JSON.parse(listTrailing.stdout) as Array<{ id: number }>)[0].id).toBe(101);
  });

  it('executes Polygon API domain commands and raw api methods/call with @file uploads', async () => {
    const list = await execCli(['--json', 'problems', 'list']);
    expect((JSON.parse(list.stdout) as Array<{ id: number }>)[0].id).toBe(101);

    const contest = await execCli(['--json', 'contest', 'problems', '77']);
    expect((JSON.parse(contest.stdout) as Record<string, { id: number }>).A.id).toBe(101);

    const info = await execCli(['--json', 'info', 'get', '101']);
    expect((JSON.parse(info.stdout) as { timeLimit: number }).timeLimit).toBe(1000);

    await execCli(['--json', 'checker', 'set', '101', 'std::wcmp.cpp']);
    await execCli(['--json', 'validator', 'save-test', '101', '--index', '1', '--verdict', 'VALID', '--input', '1 2\n']);
    await execCli(['--json', 'test', 'save', '101', '--index', '1', '--input', '2 3\n', '--use-in-statements', 'true']);
    await execCli(['--json', 'group', 'enable', '101', '--enabled', 'true']);
    await execCli(['--json', 'package', 'build', '101', '--full', 'true', '--verify', 'false']);

    const pkgOut = path.join(tmpDir, 'pkg.zip');
    await execCli(['--json', 'package', 'download', '101', '55', '-o', pkgOut]);
    expect(fs.readFileSync(pkgOut)).toEqual(mockPolygon.zipData);

    // api methods lists all 80 endpoints
    const methodsRes = await execCli(['--json', 'api', 'methods']);
    const methods = JSON.parse(methodsRes.stdout) as Array<{ name: string }>;
    expect(methods.length).toBeGreaterThanOrEqual(80);

    // api call with @file binary upload
    const binFile = path.join(tmpDir, 'img.png');
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    fs.writeFileSync(binFile, pngHeader);

    await execCli([
      '--json',
      'api',
      'call',
      'problem.saveStatementResource',
      'problemId=101',
      'name=img.png',
      `file=@${binFile}`,
    ]);
    expect(mockPolygon.resources.get('img.png')).toEqual(pngHeader);

    // Every single recorded request to mock Polygon had a valid SHA-512 apiSig!
    expect(mockPolygon.recorded.length).toBeGreaterThan(10);
    expect(mockPolygon.recorded.every((r) => r.sigValid)).toBe(true);
  });
});
