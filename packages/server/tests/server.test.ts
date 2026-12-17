import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ProfileStore, verifyApiSig, type PolygonParams } from '@pyp/core';
import { startServer, type StartedServer } from '../src/index.js';

const TEST_API_KEY = 'test_key_12345';
const TEST_API_SECRET = 'super_secret_polygon_key_987654321';

interface RecordedPolygonCall {
  method: string;
  params: Record<string, string | Buffer>;
  sigValid: boolean;
}

/**
 * Parse multipart/form-data body into key -> string | Buffer map for mock Polygon verification.
 */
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

    const part = body.subarray(offset, nextDelim - 2); // strip trailing \r\n
    const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd === -1) {
      offset = nextDelim;
      continue;
    }

    const headerStr = part.subarray(0, headerEnd).toString('utf8');
    const content = part.subarray(headerEnd + 4);
    const nameMatch = /name="([^"]+)"/i.exec(headerStr);
    const isFile = /filename="/i.test(headerStr);
    if (nameMatch?.[1]) {
      result[nameMatch[1]] = isFile ? Buffer.from(content) : content.toString('utf8');
    }
    offset = nextDelim;
  }

  return result;
}

async function createMockPolygonServer() {
  const calls: RecordedPolygonCall[] = [];
  const savedStatements: Record<string, Record<string, string>> = {
    english: {
      encoding: 'UTF-8',
      name: 'Sum of Two Numbers',
      legend: 'Find $a + b$.',
      input: 'Two integers $a$ and $b$.',
      output: 'Print $a + b$.',
      notes: 'Sample note.',
      tutorial: 'Add them.',
    },
    vietnamese: {
      encoding: 'UTF-8',
      name: 'Tổng Hai Số',
      legend: 'Tính tổng $a + b$.',
      input: 'Hai số nguyên $a$ và $b$.',
      output: 'In ra $a + b$.',
      notes: 'Ví dụ $2 + 3 = 5$.',
      tutorial: 'Cộng trực tiếp.',
    },
  };
  const savedResources = new Map<string, Buffer>();
  const mockZipBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const rawBody = Buffer.concat(chunks);
      const urlPath = (req.url ?? '/').split('?')[0];
      const method = urlPath.replace(/^\/api\//, '').replace(/^\//, '');
      const contentType = String(req.headers['content-type'] ?? '');

      let params: Record<string, string | Buffer> = {};
      if (contentType.includes('multipart/form-data')) {
        params = parseMultipart(rawBody, contentType);
      } else {
        const usp = new URLSearchParams(rawBody.toString('utf8'));
        for (const [k, v] of usp.entries()) {
          params[k] = v;
        }
      }

      const apiKey = String(params.apiKey ?? '');
      const apiSig = String(params.apiSig ?? '');
      const verifyParams: PolygonParams = {};
      for (const [k, v] of Object.entries(params)) {
        if (k === 'apiSig') continue;
        verifyParams[k] = v;
      }

      const sigValid =
        apiKey === TEST_API_KEY &&
        Boolean(apiSig) &&
        verifyApiSig({
          method,
          params: verifyParams,
          apiSecret: TEST_API_SECRET,
          apiSig,
        });

      calls.push({ method, params, sigValid });

      if (!sigValid) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ status: 'FAILED', comment: 'apiSig: Incorrect API signature' }));
        return;
      }

      const sendJson = (result?: unknown) => {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(result === undefined ? { status: 'OK' } : { status: 'OK', result }));
      };

      const sendFail = (comment: string) => {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ status: 'FAILED', comment }));
      };

      switch (method) {
        case 'problem.create':
          sendJson({ id: 1042, name: String(params.name), owner: 'tester', accessType: 'OWNER' });
          return;
        case 'problems.list':
          sendJson([
            {
              id: 42,
              owner: 'tester',
              name: 'sum-ab',
              deleted: false,
              favourite: true,
              accessType: 'OWNER',
              revision: 3,
              modified: false,
            },
          ]);
          return;
        case 'problem.info':
          if (String(params.problemId) === '999999') {
            sendFail('problemId: Problem not found');
            return;
          }
          sendJson({
            inputFile: 'stdin',
            outputFile: 'stdout',
            interactive: false,
            timeLimit: 1000,
            memoryLimit: 256,
          });
          return;
        case 'problem.updateInfo':
        case 'problem.saveGeneralDescription':
        case 'problem.saveGeneralTutorial':
        case 'problem.saveTags':
        case 'problem.saveFile':
        case 'problem.saveSolution':
        case 'problem.setChecker':
        case 'problem.setValidator':
        case 'problem.setInteractor':
        case 'problem.saveScript':
        case 'problem.saveTest':
        case 'problem.saveTestGroup':
        case 'problem.enableGroups':
        case 'problem.enablePoints':
        case 'problem.saveValidatorTest':
        case 'problem.saveCheckerTest':
          sendJson();
          return;
        case 'problem.viewGeneralDescription':
          sendJson('Internal description');
          return;
        case 'problem.viewGeneralTutorial':
          sendJson('General tutorial');
          return;
        case 'problem.viewTags':
          sendJson(['implementation', 'math']);
          return;
        case 'problem.statements':
          sendJson(savedStatements);
          return;
        case 'problem.saveStatement': {
          const lang = String(params.lang ?? 'english');
          savedStatements[lang] = {
            encoding: String(params.encoding ?? 'UTF-8'),
            name: String(params.name ?? ''),
            legend: String(params.legend ?? ''),
            input: String(params.input ?? ''),
            output: String(params.output ?? ''),
            notes: String(params.notes ?? ''),
            tutorial: String(params.tutorial ?? ''),
          };
          sendJson();
          return;
        }
        case 'problem.statementResources':
          sendJson(
            Array.from(savedResources.entries()).map(([name, buf]) => ({
              name,
              modificationTimeSeconds: 1700000000,
              length: buf.length,
            }))
          );
          return;
        case 'problem.saveStatementResource': {
          const name = String(params.name ?? 'res.bin');
          const fileVal = params.file;
          savedResources.set(name, Buffer.isBuffer(fileVal) ? fileVal : Buffer.from(String(fileVal ?? '')));
          sendJson();
          return;
        }
        case 'problem.viewStatementResource': {
          const name = String(params.name ?? '');
          const buf = savedResources.get(name) ?? Buffer.from('mock-resource');
          res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
          res.end(buf);
          return;
        }
        case 'problem.files':
          sendJson({ resourceFiles: [], sourceFiles: [], auxFiles: [] });
          return;
        case 'problem.solutions':
          sendJson([
            {
              name: 'main.cpp',
              modificationTimeSeconds: 1700000000,
              length: 42,
              sourceType: 'cpp.gcc14-64-msys2-g++23',
              tag: 'MA',
            },
          ]);
          return;
        case 'problem.viewSolution':
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('#include <iostream>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b;}\n');
          return;
        case 'problem.checker':
          sendJson('std::ncmp.cpp');
          return;
        case 'problem.validator':
        case 'problem.interactor':
          sendJson('');
          return;
        case 'problem.validatorTests':
        case 'problem.checkerTests':
        case 'problem.viewTestGroup':
          sendJson([]);
          return;
        case 'problem.script':
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('');
          return;
        case 'problem.tests':
          sendJson([
            { index: 1, manual: true, input: '2 3\n', useInStatements: true, description: 'sample' },
          ]);
          return;
        case 'problem.testInput':
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('2 3\n');
          return;
        case 'problem.testAnswer':
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('5\n');
          return;
        case 'problem.package':
          res.writeHead(200, {
            'Content-Type': 'application/zip',
            'Content-Disposition': 'attachment; filename="problem-42-package-7.zip"',
          });
          res.end(mockZipBytes);
          return;
        case 'problem.commitChanges':
          sendJson({ committed: true, conflictOccurred: false, message: 'Committed OK' });
          return;
        default:
          sendFail(`Unknown mock method: ${method}`);
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}/api`;

  return {
    baseUrl,
    calls,
    savedStatements,
    savedResources,
    mockZipBytes,
    close: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}

describe('@pyp/server REST API integration', () => {
  let tmpRoot: string;
  let workspaceDir: string;
  let staticDir: string;
  let profileStore: ProfileStore;
  let mockPolygon: Awaited<ReturnType<typeof createMockPolygonServer>>;
  let started: StartedServer;
  const fetch = (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set('X-PYP-Token', started.authToken);
    return globalThis.fetch(url, { ...init, headers });
  };

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pyp-server-test-'));
    workspaceDir = path.join(tmpRoot, 'workspace');
    staticDir = path.join(tmpRoot, 'web-dist');
    fs.mkdirSync(workspaceDir, { recursive: true });
    fs.mkdirSync(staticDir, { recursive: true });
    fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><html><body>PYP SPA</body></html>', 'utf8');

    profileStore = new ProfileStore(path.join(tmpRoot, 'config.json'));
    mockPolygon = await createMockPolygonServer();

    started = await startServer({
      port: 0,
      host: '127.0.0.1',
      workspaceDir,
      staticDir,
      profileStore,
    });
  });

  afterAll(async () => {
    await started.close();
    await mockPolygon.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('serves GET /api/health', async () => {
    const res = await fetch(`${started.url}/api/health`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data.ok).toBe(true);
    expect(data.version).toBe('1.2.0');
    expect(data.activeProfile).toBeNull();
    expect(data.workspaceDir).toBe(workspaceDir);
  });

  it('manages profiles CRUD, masks secrets, tests credentials, and updates config', async () => {
    // Add profile
    const addRes = await fetch(`${started.url}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'default',
        apiKey: TEST_API_KEY,
        apiSecret: TEST_API_SECRET,
        apiUrl: mockPolygon.baseUrl,
        setActive: true,
      }),
    });
    expect(addRes.status).toBe(200);
    const addData = (await addRes.json()) as Record<string, unknown>;
    expect(addData.ok).toBe(true);
    expect(addData.active).toBe('default');
    expect(addData.secretMasked).not.toBe(TEST_API_SECRET);
    expect(JSON.stringify(addData)).not.toContain(TEST_API_SECRET);

    // List profiles
    const listRes = await fetch(`${started.url}/api/profiles`);
    const listData = (await listRes.json()) as {
      active: string;
      defaultLang: string;
      profiles: Array<{ name: string; secretMasked: string }>;
    };
    expect(listData.active).toBe('default');
    expect(listData.profiles).toHaveLength(1);
    expect(JSON.stringify(listData)).not.toContain(TEST_API_SECRET);

    // Test valid profile
    const testOkRes = await fetch(`${started.url}/api/profiles/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'default' }),
    });
    const testOk = (await testOkRes.json()) as { ok: boolean; problemCount?: number };
    expect(testOk.ok).toBe(true);
    expect(testOk.problemCount).toBe(1);

    // Test invalid credentials
    const testBadRes = await fetch(`${started.url}/api/profiles/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apiKey: TEST_API_KEY,
        apiSecret: 'wrong_secret',
        apiUrl: mockPolygon.baseUrl,
      }),
    });
    const testBad = (await testBadRes.json()) as { ok: boolean; error?: string };
    expect(testBad.ok).toBe(false);
    expect(testBad.error).toContain('Incorrect API signature');

    // Add second profile, activate, then delete
    await fetch(`${started.url}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'secondary',
        apiKey: 'other',
        apiSecret: 'other_secret',
        apiUrl: mockPolygon.baseUrl,
      }),
    });
    const actRes = await fetch(`${started.url}/api/profiles/secondary/activate`, { method: 'POST' });
    expect((await actRes.json() as { active: string }).active).toBe('secondary');

    const delRes = await fetch(`${started.url}/api/profiles/secondary`, { method: 'DELETE' });
    expect((await delRes.json() as { ok: boolean; active: string }).active).toBe('default');

    // Update config
    const cfgRes = await fetch(`${started.url}/api/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ defaultLang: 'vi' }),
    });
    const cfg = (await cfgRes.json()) as { ok: boolean; defaultLang: string };
    expect(cfg.ok).toBe(true);
    expect(cfg.defaultLang).toBe('vi');
  });

  it('proxies Polygon methods catalog, JSON/text/binary calls, errors, downloads, and multipart uploads', async () => {
    // Methods catalog
    const methodsRes = await fetch(`${started.url}/api/polygon/methods`);
    expect(methodsRes.status).toBe(200);
    const methods = (await methodsRes.json()) as Array<{ name: string }>;
    expect(methods.length).toBeGreaterThanOrEqual(80);
    expect(methods.some((m) => m.name === 'problems.list')).toBe(true);
    expect(methods.some((m) => m.name === 'problem.saveStatement')).toBe(true);

    // JSON call
    const listRes = await fetch(`${started.url}/api/polygon/call/problems.list`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ params: { showDeleted: false } }),
    });
    const listData = (await listRes.json()) as { status: string; result: Array<{ id: number }> };
    expect(listRes.status).toBe(200);
    expect(listData.status).toBe('OK');
    expect(listData.result[0].id).toBe(42);

    // Preserve explicit empty-string parameters (e.g., clearing tags on Polygon)
    const clearTagsRes = await fetch(`${started.url}/api/polygon/call/problem.saveTags`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ params: { problemId: 42, tags: '' } }),
    });
    expect(clearTagsRes.status).toBe(200);
    const lastTagsCall = [...mockPolygon.calls].reverse().find((c) => c.method === 'problem.saveTags');
    expect(lastTagsCall).toBeDefined();
    expect(lastTagsCall?.params.tags).toBe('');

    // Text call
    const solRes = await fetch(`${started.url}/api/polygon/call/problem.viewSolution`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ params: { problemId: 42, name: 'main.cpp' } }),
    });
    const solData = (await solRes.json()) as { status: string; result: string; contentType: string };
    expect(solData.status).toBe('OK');
    expect(solData.contentType).toBe('text/plain');
    expect(solData.result).toContain('#include <iostream>');

    // Binary call
    const pkgRes = await fetch(`${started.url}/api/polygon/call/problem.package`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ params: { problemId: 42, packageId: 7, type: 'standard' } }),
    });
    const pkgData = (await pkgRes.json()) as { status: string; resultBase64: string; contentType: string };
    expect(pkgData.status).toBe('OK');
    expect(Buffer.from(pkgData.resultBase64, 'base64')).toEqual(mockPolygon.mockZipBytes);

    // Failed Polygon call
    const failRes = await fetch(`${started.url}/api/polygon/call/problem.info`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ params: { problemId: 999999 } }),
    });
    expect(failRes.status).toBe(400);
    const failData = (await failRes.json()) as { status: string; comment: string };
    expect(failData.status).toBe('FAILED');
    expect(failData.comment).toContain('Problem not found');

    // Download streaming endpoint
    const dlRes = await fetch(
      `${started.url}/api/polygon/download/problem.package?problemId=42&packageId=7&type=standard`
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get('content-disposition')).toContain('attachment;');
    const dlBuf = Buffer.from(await dlRes.arrayBuffer());
    expect(dlBuf).toEqual(mockPolygon.mockZipBytes);

    // Multipart upload to problem.saveStatementResource
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const form = new FormData();
    form.append('problemId', '42');
    form.append('name', 'diagram.png');
    form.append('file', new Blob([pngBytes], { type: 'image/png' }), 'diagram.png');

    const upRes = await fetch(`${started.url}/api/polygon/upload/problem.saveStatementResource`, {
      method: 'POST',
      body: form,
    });
    expect(upRes.status).toBe(200);
    const upData = (await upRes.json()) as { status: string };
    expect(upData.status).toBe('OK');
    expect(mockPolygon.savedResources.get('diagram.png')).toEqual(pngBytes);

    const unicodeName = '\u0111\u1ed3-th\u1ecb-\u4e2d\u6587.png';
    const unicodeForm = new FormData();
    unicodeForm.append('problemId', '42');
    unicodeForm.append('file', new Blob([pngBytes], { type: 'image/png' }), unicodeName);
    const unicodeUpload = await fetch(`${started.url}/api/polygon/upload/problem.saveStatementResource`, {
      method: 'POST', body: unicodeForm,
    });
    expect(unicodeUpload.status).toBe(200);
    expect(mockPolygon.savedResources.get(unicodeName)).toEqual(pngBytes);
    const unicodeDownload = await globalThis.fetch(
      `${started.url}/api/polygon/download/problem.viewStatementResource?problemId=42&name=${encodeURIComponent(unicodeName)}&filename=${encodeURIComponent(unicodeName)}&token=${started.authToken}`
    );
    expect(unicodeDownload.status).toBe(200);
    expect(unicodeDownload.headers.get('content-disposition')).toContain(`filename*=UTF-8''${encodeURIComponent(unicodeName)}`);
    expect(Buffer.from(await unicodeDownload.arrayBuffer())).toEqual(pngBytes);
    expect(mockPolygon.calls.at(-1)?.params.token).toBeUndefined();
  });

  it('initializes, edits, uploads resources, pushes, and pulls local workspaces with UTF-8', async () => {
    // Initially empty
    const emptyRes = await fetch(`${started.url}/api/workspace`);
    const emptyData = (await emptyRes.json()) as { exists: boolean; dir: string };
    expect(emptyData.exists).toBe(false);

    // Init multi-language workspace (vi, zh, en)
    const initRes = await fetch(`${started.url}/api/workspace/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bài Toán Tổng',
        languages: ['vi', 'zh', 'en'],
        timeLimit: 2000,
        memoryLimit: 512,
      }),
    });
    expect(initRes.status).toBe(200);
    const initData = (await initRes.json()) as {
      ok: boolean;
      exists: boolean;
      project: { statements: Record<string, { name: string; legend: string }> };
    };
    expect(initData.ok).toBe(true);
    expect(Object.keys(initData.project.statements).sort()).toEqual(['chinese', 'english', 'vietnamese']);

    // Edit and PUT workspace
    const updatedProject = structuredClone(initData.project);
    updatedProject.statements.vietnamese.name = 'Tổng Hai Số Nguyên';
    updatedProject.statements.chinese.name = '两数之和';

    const putRes = await fetch(`${started.url}/api/workspace`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: updatedProject }),
    });
    expect(putRes.status).toBe(200);

    // Upload local workspace resource
    const resForm = new FormData();
    resForm.append('name', 'figure.png');
    resForm.append('file', new Blob([Buffer.from('PNGDATA')], { type: 'image/png' }), 'figure.png');
    const resUpload = await fetch(`${started.url}/api/workspace/resource`, {
      method: 'POST',
      body: resForm,
    });
    expect(resUpload.status).toBe(200);
    const resUploadData = (await resUpload.json()) as { ok: boolean; name: string; size: number };
    expect(resUploadData.ok).toBe(true);
    expect(resUploadData.name).toBe('figure.png');
    expect(resUploadData.size).toBe(7);

    // Push to mock Polygon
    const pushRes = await fetch(`${started.url}/api/workspace/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        problemId: 42,
        sections: ['info', 'statements', 'resources'],
        languages: ['vietnamese', 'chinese'],
        commit: true,
        commitMessage: 'Push vi & zh statements',
      }),
    });
    expect(pushRes.status).toBe(200);
    const pushData = (await pushRes.json()) as { ok: boolean; steps: Array<{ status: string }> };
    expect(pushData.ok).toBe(true);
    expect(pushData.steps.length).toBeGreaterThan(0);
    expect(mockPolygon.savedStatements.vietnamese?.name).toBe('Tổng Hai Số Nguyên');
    expect(mockPolygon.savedStatements.chinese?.name).toBe('两数之和');

    // Pull into another directory
    const pullDir = path.join(workspaceDir, 'pulled');
    const pullRes = await fetch(`${started.url}/api/workspace/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problemId: 42, dir: pullDir }),
    });
    expect(pullRes.status).toBe(200);
    const pullData = (await pullRes.json()) as {
      ok: boolean;
      project: { statements: Record<string, { name: string }> };
    };
    expect(pullData.ok).toBe(true);
    expect(pullData.project.statements.vietnamese.name).toBe('Tổng Hai Số Nguyên');
    expect(pullData.project.statements.chinese.name).toBe('两数之和');
  });

  it('forwards checker and offline-library options into real workspace fixtures', async () => {
    const dir = path.join(workspaceDir, 'starter-default');
    const response = await fetch(`${started.url}/api/workspace/init`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir, name: 'Offline starter', checker: 'integers' }),
    });
    expect(response.status).toBe(200);
    expect((await response.json()).project.checker).toBe('std::ncmp.cpp');
    expect(fs.readFileSync(path.join(dir, 'testlib.h'), 'utf8')).toContain('registerGen');
    expect(fs.statSync(path.join(dir, 'testlib.h')).size).toBeGreaterThan(100_000);
    expect(fs.existsSync(path.join(dir, 'files/source/gen.cpp'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'files/source/validator.cpp'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'solutions/main.cpp'))).toBe(true);
    const leanDir = path.join(workspaceDir, 'starter-lean');
    const lean = await fetch(`${started.url}/api/workspace/init`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir: leanDir, checker: 'custom', includeLibraries: false }),
    });
    expect(lean.status).toBe(200);
    expect((await lean.json()).project.checker).toBe('checker.cpp');
    expect(fs.existsSync(path.join(leanDir, 'testlib.h'))).toBe(false);
    expect(fs.existsSync(path.join(leanDir, 'files/source/checker.cpp'))).toBe(true);
    for (const options of [{ checker: 2 }, { checker: '' }, { checker: 'missing-preset' }, { includeLibraries: 'false' }]) {
      const invalid = await fetch(`${started.url}/api/workspace/init`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dir: path.join(workspaceDir, 'invalid-starter'), ...options }),
      });
      expect(invalid.status).toBe(400);
    }
    expect(fs.existsSync(path.join(workspaceDir, 'invalid-starter', 'problem.json'))).toBe(false);
  });

  it('publishes only with explicit creation, remembers IDs, and uses the selected stored profile', async () => {
    const dir = path.join(workspaceDir, 'publish-fixture');
    await fetch(`${started.url}/api/workspace/init`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir, name: 'Publish fixture', includeLibraries: false }),
    });
    const publish = (body: Record<string, unknown>) => fetch(`${started.url}/api/workspace/publish`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dir, sections: ['info'], ...body }),
    });
    const before = mockPolygon.calls.length;
    const refused = await publish({});
    expect(refused.status).toBe(400);
    expect(mockPolygon.calls).toHaveLength(before);
    for (const invalid of [
      { create: 'false' }, { problemId: '42' }, { problemId: true }, { problemId: 0 },
      { problemId: Number.MAX_SAFE_INTEGER + 1 }, { create: true, problemId: 42 },
      { profile: [] }, { sections: 'info' }, { languages: [1] }, { commit: 'false' }, { pin: {} },
    ]) {
      expect((await publish(invalid)).status).toBe(400);
    }
    expect(mockPolygon.calls).toHaveLength(before);
    const outside = await publish({ dir: path.join(tmpRoot, 'outside'), create: true });
    expect(outside.status).toBe(403);
    const unknownProfile = await publish({ profile: 'missing-profile', create: true });
    expect(unknownProfile.status).toBe(400);
    expect(mockPolygon.calls).toHaveLength(before);

    profileStore.saveProfile({ name: 'publisher', apiKey: TEST_API_KEY, apiSecret: TEST_API_SECRET,
      apiUrl: mockPolygon.baseUrl, pin: 'selected-profile-pin', setActive: false });
    const created = await publish({ profile: 'publisher', create: true, commit: true,
      commitMessage: 'Publish fixture commit', minorChanges: true,
      apiUrl: 'http://127.0.0.1:1', workspaceDir: tmpRoot });
    expect(created.status).toBe(200);
    expect(await created.json()).toMatchObject({ ok: true, created: true, problemId: 1042 });
    const manifest = () => JSON.parse(fs.readFileSync(path.join(dir, 'problem.json'), 'utf8'));
    expect(manifest().problemId).toBe(1042);
    const calls = mockPolygon.calls.slice(before);
    expect(calls.every((call) => call.sigValid)).toBe(true);
    expect(calls.find((call) => call.method === 'problem.updateInfo')?.params.pin).toBe('selected-profile-pin');
    expect(calls.find((call) => call.method === 'problem.commitChanges')?.params.message).toBe('Publish fixture commit');
    expect((await publish({ profile: 'publisher', create: true })).status).toBe(200);
    expect(mockPolygon.calls.slice(before).filter((call) => call.method === 'problem.create')).toHaveLength(1);
    const existing = await publish({ problemId: 42 });
    expect(await existing.json()).toMatchObject({ ok: true, created: false, problemId: 42 });
    expect(manifest().problemId).toBe(42);
  });

  it('serves static SPA assets and returns 404 JSON for unknown API routes', async () => {
    const rootRes = await fetch(`${started.url}/`);
    expect(rootRes.status).toBe(200);
    expect(await rootRes.text()).toContain('PYP SPA');

    const spaRes = await fetch(`${started.url}/problems/42/statements`);
    expect(spaRes.status).toBe(200);
    expect(await spaRes.text()).toContain('PYP SPA');

    const api404 = await fetch(`${started.url}/api/does-not-exist`);
    expect(api404.status).toBe(404);
    const body = (await api404.json()) as { status: string };
    expect(body.status).toBe('FAILED');
  });
});
