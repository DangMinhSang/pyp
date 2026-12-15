import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { isValidStatementName, PolygonApiError, PolygonClient } from '../src/client.js';
import { verifyApiSig, type NormalizedParamEntry } from '../src/signer.js';

const TEST_KEY = 'test-api-key';
const TEST_SECRET = 'test-api-secret-xyz';

interface RecordedRequest {
  method: string;
  contentType: string;
  entries: NormalizedParamEntry[];
  fields: Record<string, string[]>;
  binaries: Record<string, Buffer>;
  apiSig: string;
}

type MockHandler = (
  req: RecordedRequest,
  res: http.ServerResponse,
) => void | Promise<void>;

/**
 * Parses either `application/x-www-form-urlencoded` or `multipart/form-data`
 * using the standard Web Fetch `Request.formData()` / `URLSearchParams` so we get
 * exact raw bytes for binary parts and exact UTF-8 strings for text parts.
 */
async function parseIncomingRequest(
  req: http.IncomingMessage,
): Promise<{
  entries: NormalizedParamEntry[];
  fields: Record<string, string[]>;
  binaries: Record<string, Buffer>;
  apiSig: string;
  contentType: string;
}> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const rawBody = Buffer.concat(chunks);
  const contentType = String(req.headers['content-type'] ?? '');

  const entries: NormalizedParamEntry[] = [];
  const fields: Record<string, string[]> = {};
  const binaries: Record<string, Buffer> = {};
  let apiSig = '';

  const pushText = (key: string, val: string) => {
    if (key === 'apiSig') {
      apiSig = val;
      return;
    }
    (fields[key] ??= []).push(val);
    entries.push({
      key,
      keyBytes: Buffer.from(key, 'utf8'),
      textValue: val,
      valueBytes: Buffer.from(val, 'utf8'),
      isBinary: false,
    });
  };

  if (contentType.includes('multipart/form-data')) {
    const webReq = new Request('http://localhost/upload', {
      method: 'POST',
      headers: { 'content-type': contentType },
      body: rawBody,
    });
    const form = await webReq.formData();
    for (const [key, value] of form.entries()) {
      if (typeof value === 'string') {
        pushText(key, value);
      } else {
        const buf = Buffer.from(await value.arrayBuffer());
        binaries[key] = buf;
        entries.push({
          key,
          keyBytes: Buffer.from(key, 'utf8'),
          valueBytes: buf,
          isBinary: true,
        });
      }
    }
  } else {
    const params = new URLSearchParams(rawBody.toString('utf8'));
    for (const [key, val] of params.entries()) {
      pushText(key, val);
    }
  }

  return { entries, fields, binaries, apiSig, contentType };
}

describe('PolygonClient over real HTTP with SHA-512 apiSig verification', () => {
  let server: http.Server;
  let baseUrl: string;
  let recorded: RecordedRequest[] = [];
  let customHandler: MockHandler | null = null;

  beforeAll(async () => {
    server = http.createServer(async (req, res) => {
      const urlPath = (req.url ?? '/').split('?')[0];
      const method = urlPath.replace(/^\/api\//, '');
      const parsed = await parseIncomingRequest(req);

      const rec: RecordedRequest = {
        method,
        contentType: parsed.contentType,
        entries: parsed.entries,
        fields: parsed.fields,
        binaries: parsed.binaries,
        apiSig: parsed.apiSig,
      };
      recorded.push(rec);

      // Verify apiSig on EVERY incoming call just like real Polygon!
      const sigOk = verifyApiSig({
        method,
        params: parsed.entries,
        apiSecret: TEST_SECRET,
        apiSig: parsed.apiSig,
      });
      if (!sigOk) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ status: 'FAILED', comment: 'apiSig: Incorrect API signature' }));
        return;
      }

      if (customHandler) {
        await customHandler(rec, res);
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ status: 'OK', result: null }));
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}/api`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    recorded = [];
    customHandler = null;
  });

  function createClient(extra?: Partial<ConstructorParameters<typeof PolygonClient>[0]>) {
    return new PolygonClient({
      apiKey: TEST_KEY,
      apiSecret: TEST_SECRET,
      baseUrl,
      retryDelayMs: 10,
      ...extra,
    });
  }

  it('calls problems, contest, access, info, meta, and VCS methods with valid apiSig', async () => {
    customHandler = (req, res) => {
      const ok = (result: unknown) => {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ status: 'OK', result }));
      };
      switch (req.method) {
        case 'problems.list':
          return ok([
            {
              id: 101,
              owner: 'alice',
              name: 'sum-ab',
              deleted: false,
              favourite: true,
              accessType: 'OWNER',
              revision: 3,
              modified: false,
            },
          ]);
        case 'problem.create':
          return ok({
            id: 202,
            owner: 'alice',
            name: req.fields.name[0],
            deleted: false,
            favourite: false,
            accessType: 'OWNER',
            revision: 1,
            modified: false,
          });
        case 'contest.problems':
          return ok({
            A: {
              id: 101,
              owner: 'alice',
              name: 'sum-ab',
              deleted: false,
              favourite: false,
              accessType: 'OWNER',
              revision: 3,
              modified: false,
            },
          });
        case 'problem.accesses':
          return ok([{ login: 'alice', accessType: 'OWNER' }]);
        case 'problem.info':
          return ok({
            inputFile: 'stdin',
            outputFile: 'stdout',
            interactive: false,
            runTwice: true,
            timeLimit: 1000,
            memoryLimit: 256,
          });
        case 'problem.note':
          return ok('draft');
        case 'problem.viewTags':
          return ok(['dp', 'math']);
        case 'problem.viewGeneralDescription':
          return ok('General desc');
        case 'problem.viewGeneralTutorial':
          return ok('General tutorial');
        case 'problem.commitChanges':
          return ok({ committed: true, conflictOccurred: false, message: 'Committed rev 4' });
        default:
          return ok(undefined);
      }
    };

    const client = createClient({ defaultPin: '9876' });

    const list = await client.problemsList({ showDeleted: false });
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(101);

    const created = await client.problemCreate({ name: 'new-prob' });
    expect(created.id).toBe(202);

    const contest = await client.contestProblems({ contestId: 77 });
    expect(contest.A.name).toBe('sum-ab');
    expect(recorded.at(-1)?.fields.pin).toEqual(['9876']);

    expect(await client.problemAccesses({ problemId: 101 })).toHaveLength(1);
    await client.problemSetAccess({ problemId: 101, login: 'bob', accessType: 'WRITE' });

    const info = await client.problemInfo({ problemId: 101 });
    expect(info.runTwice).toBe(true);
    await client.problemUpdateInfo({
      problemId: 101,
      timeLimit: 2000,
      memoryLimit: 512,
      runTwice: true,
      skipDuplicatedTestsValidation: true,
    });

    expect(await client.problemNote({ problemId: 101 })).toBe('draft');
    await client.problemSaveNote({ problemId: 101, note: '' });
    expect(recorded.at(-1)?.fields.note).toEqual(['']);

    expect(await client.problemViewTags({ problemId: 101 })).toEqual(['dp', 'math']);
    await client.problemSaveTags({ problemId: 101, tags: ['dp', 'greedy'] });
    expect(recorded.at(-1)?.fields.tags).toEqual(['dp,greedy']);

    expect(await client.problemViewGeneralDescription({ problemId: 101 })).toBe('General desc');
    await client.problemSaveGeneralDescription({ problemId: 101, description: 'Updated' });
    expect(await client.problemViewGeneralTutorial({ problemId: 101 })).toBe('General tutorial');
    await client.problemSaveGeneralTutorial({ problemId: 101, tutorial: 'Updated tut' });

    await client.problemUpdateWorkingCopy({ problemId: 101 });
    await client.problemDiscardWorkingCopy({ problemId: 101 });
    const commit = await client.problemCommitChanges({
      problemId: 101,
      minorChanges: true,
      message: 'Initial commit',
    });
    expect(commit.committed).toBe(true);
  });

  it('handles UTF-8 Vietnamese/Chinese statements and binary PNG multipart uploads & downloads', async () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0xff]);
    const zipBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);

    customHandler = (req, res) => {
      if (req.method === 'problem.viewStatementResource') {
        res.writeHead(200, { 'Content-Type': 'image/png' });
        res.end(pngBytes);
        return;
      }
      if (req.method === 'problem.package') {
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="problem-101-standard.zip"',
        });
        res.end(zipBytes);
        return;
      }
      if (req.method === 'problem.viewSolution' || req.method === 'problem.script') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(req.method === 'problem.script' ? 'gen 1 > 2\n' : 'int main() {}\n');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ status: 'OK', result: [] }));
    };

    const client = createClient();

    await client.problemSaveStatement({
      problemId: 101,
      lang: 'vietnamese',
      encoding: 'UTF-8',
      name: 'Tổng hai số',
      legend: 'Cho $a$ và $b$. Tính $a + b$.',
      notes: 'Ví dụ Tiếng Việt & 中文',
    });
    expect(recorded.at(-1)?.fields.name).toEqual(['Tổng hai số']);
    expect(recorded.at(-1)?.fields.notes).toEqual(['Ví dụ Tiếng Việt & 中文']);
    expect(isValidStatementName('Single line')).toBe(true);
    expect(isValidStatementName('Line1\nLine2')).toBe(false);

    // Binary PNG upload via multipart/form-data
    await client.problemSaveStatementResource({
      problemId: 101,
      name: 'diagram.png',
      file: pngBytes,
      checkExisting: false,
    });
    const uploadReq = recorded.at(-1)!;
    expect(uploadReq.contentType).toContain('multipart/form-data');
    expect(uploadReq.binaries.file.equals(pngBytes)).toBe(true);

    // Binary PNG download
    const downloadedPng = await client.problemViewStatementResource({
      problemId: 101,
      name: 'diagram.png',
    });
    expect(downloadedPng.contentType).toBe('image/png');
    expect(downloadedPng.data.equals(pngBytes)).toBe(true);

    // Binary ZIP package download
    const pkg = await client.problemPackage({ problemId: 101, packageId: 55, type: 'standard' });
    expect(pkg.contentType).toBe('application/zip');
    expect(pkg.filename).toBe('problem-101-standard.zip');
    expect(pkg.data.equals(zipBytes)).toBe(true);

    // Plain-text endpoints
    expect(await client.problemScript({ problemId: 101, testset: 'tests' })).toBe('gen 1 > 2\n');
    expect(await client.problemViewSolution({ problemId: 101, name: 'main.cpp' })).toBe(
      'int main() {}\n',
    );
  });

  it('covers judge, files, solutions, tests, groups, materials, invocations, cautions, issues, stresses, and callRaw', async () => {
    customHandler = (req, res) => {
      const ok = (result: unknown) => {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ status: 'OK', result }));
      };
      if (req.method === 'problem.viewFile' || req.method === 'problem.testInput' || req.method === 'problem.testAnswer') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('plain-body');
        return;
      }
      if (req.method === 'problem.checkerTests') {
        return ok([{ index: 1, input: '1', output: '2', answer: '2', expectedVerdict: 'OK' }]);
      }
      if (req.method === 'problem.invocations') {
        return ok([{ id: 7, description: 'verify', testset: 'tests', status: 'FINISHED', creationTimeSeconds: 10, violateTag: false, solutions: ['main.cpp'], tests: [1] }]);
      }
      if (req.method === 'problem.invocation') {
        return ok({ invocation: { id: 7, description: 'verify', testset: 'tests', status: 'FINISHED', creationTimeSeconds: 10, violateTag: false, solutions: ['main.cpp'], tests: [1] }, solutionTags: [], runs: [] });
      }
      if (req.method === 'problem.addIssue') {
        return ok({ id: 9, type: 'BUG', status: 'OPENED', author: 'alice', html: '<p>bug</p>', creationTimeSeconds: 1, modificationTimeSeconds: 1, comments: [] });
      }
      if (req.method === 'problem.saveStress') {
        return ok({ index: 1, scriptPattern: 'gen [1..10]', solutionNames: ['main.cpp', 'wa.cpp'], timeLimit: 1000, memoryLimit: 256, totalTimeLimit: 60000, ignoreValidators: false, description: '' });
      }
      return ok([]);
    };

    const client = createClient();

    await client.problemSetChecker({ problemId: 1, checker: 'std::ncmp.cpp' });
    await client.problemSetValidator({ problemId: 1, validator: 'val.cpp' });
    await client.problemSetInteractor({ problemId: 1, interactor: 'inter.cpp' });
    await client.problemSaveValidatorTest({ problemId: 1, testIndex: 1, testInput: '1 2', testVerdict: 'VALID' });
    await client.problemDeleteValidatorTest({ problemId: 1, testIndex: 1 });
    expect(await client.problemCheckerTests({ problemId: 1 })).toHaveLength(1);
    await client.problemSaveCheckerTest({ problemId: 1, testIndex: 1, testInput: '1', testOutput: '2', testAnswer: '2', testVerdict: 'OK' });
    await client.problemDeleteCheckerTest({ problemId: 1, testIndex: 1 });

    await client.problemSaveFile({
      problemId: 1,
      type: 'resource',
      name: 'grader.h',
      file: '// header',
      forTypes: ['cpp.*'],
      stages: ['COMPILE'],
      assets: ['SOLUTION'],
    });
    expect(recorded.at(-1)?.fields.forTypes).toEqual(['cpp.*']);
    expect(recorded.at(-1)?.fields.stages).toEqual(['COMPILE']);
    expect(recorded.at(-1)?.fields.assets).toEqual(['SOLUTION']);
    expect(await client.problemViewFile({ problemId: 1, type: 'resource', name: 'grader.h' })).toBe('plain-body');
    await client.problemDeleteFile({ problemId: 1, type: 'resource', name: 'grader.h' });

    await client.problemSaveSolution({ problemId: 1, name: 'main.cpp', file: 'int main(){}', tag: 'MA' });
    await client.problemEditSolutionExtraTags({ problemId: 1, remove: false, name: 'main.cpp', testGroup: 'g1', tag: 'OK' });
    await client.problemDeleteSolution({ problemId: 1, name: 'main.cpp' });

    await client.problemSaveScript({ problemId: 1, testset: 'tests', source: 'gen 1 > 2' });
    await client.problemClearScript({ problemId: 1, testset: 'tests' });
    expect(await client.problemTestInput({ problemId: 1, testset: 'tests', testIndex: 1 })).toBe('plain-body');
    expect(await client.problemTestAnswer({ problemId: 1, testset: 'tests', testIndex: 1 })).toBe('plain-body');
    await client.problemSetTestGroup({ problemId: 1, testset: 'tests', testGroup: 'g1', testIndex: [2, 1, 10] });
    expect(recorded.at(-1)?.fields.testIndex).toEqual(['2', '1', '10']);
    await client.problemEnableGroups({ problemId: 1, testset: 'tests', enable: true });
    await client.problemEnablePoints({ problemId: 1, enable: true });
    await client.problemEnableTreatPointsFromCheckerAsPercent({ problemId: 1, enable: true });
    await client.problemSaveTestGroup({ problemId: 1, testset: 'tests', group: 'g2', pointsPolicy: 'COMPLETE_GROUP', feedbackPolicy: 'POINTS', dependencies: ['g1'] });
    expect(recorded.at(-1)?.fields.dependencies).toEqual(['g1']);

    await client.problemSetMaterial({
      problemId: 1,
      name: 'samples',
      publishStrategy: 'WITH_STATEMENT',
      items: [{ type: 'TEST_INPUTS', tests: [{ testset: 'tests', index: 1 }] }],
    });
    expect(recorded.at(-1)?.fields.items?.[0]).toContain('TEST_INPUTS');

    expect(await client.problemInvocations({ problemId: 1 })).toHaveLength(1);
    expect((await client.problemInvocation({ problemId: 1, invocationId: 7 })).invocation.id).toBe(7);

    const issue = await client.problemAddIssue({ problemId: 1, type: 'BUG', content: 'Fix test 1' });
    expect(issue.id).toBe(9);
    await client.problemUpdateIssue({ problemId: 1, issueId: 9, status: 'CLOSED', comment: 'Fixed' });

    const stress = await client.problemSaveStress({
      problemId: 1,
      scriptPattern: 'gen [1..10]',
      solutionNames: ['main.cpp', 'wa.cpp'],
    });
    expect(stress.index).toBe(1);
    await client.problemRunStresses({ problemId: 1, stressIndices: [1] });
    await client.problemCancelStresses({ problemId: 1, stressIndices: [1] });
    await client.problemDeleteStress({ problemId: 1, stressIndex: 1 });

    const raw = await client.callRaw('problem.cautions', { problemId: 1 });
    expect(raw.status).toBe('OK');
    expect(raw.responseType).toBe('json');
  });

  it('detects JSON FAILED errors on binary/text endpoints, preserves structured DeleteTestsResult, and retries transient 503', async () => {
    let attempts503 = 0;

    customHandler = (req, res) => {
      if (req.method === 'problem.package') {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ status: 'FAILED', comment: 'packageId: Package not found' }));
        return;
      }
      if (req.method === 'problem.script') {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ status: 'FAILED', comment: 'testset: Unknown testset' }));
        return;
      }
      if (req.method === 'problem.deleteTest') {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            status: 'FAILED',
            comment: 'Some tests can not be deleted.',
            result: {
              failures: [{ index: 99, reason: 'NOT_FOUND', message: 'Test 99 not found' }],
            },
          }),
        );
        return;
      }
      if (req.method === 'problems.list') {
        attempts503++;
        if (attempts503 === 1) {
          res.writeHead(503, { 'Content-Type': 'text/plain' });
          res.end('Service temporarily unavailable');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'OK', result: [] }));
      }
    };

    const client = createClient({ maxRetries: 2, retryDelayMs: 5 });

    await expect(client.problemPackage({ problemId: 1, packageId: 999 })).rejects.toThrow(
      /Package not found/,
    );
    await expect(client.problemScript({ problemId: 1, testset: 'nope' })).rejects.toThrow(
      /Unknown testset/,
    );

    try {
      await client.problemDeleteTest({ problemId: 1, testset: 'tests', testIndices: [99] });
      expect.unreachable('Expected PolygonApiError');
    } catch (err) {
      expect(err).toBeInstanceOf(PolygonApiError);
      const apiErr = err as PolygonApiError;
      expect(apiErr.httpStatus).toBe(400);
      expect(apiErr.result).toEqual({
        failures: [{ index: 99, reason: 'NOT_FOUND', message: 'Test 99 not found' }],
      });
    }

    // Transient 503 retries and succeeds on 2nd attempt
    const problems = await client.problemsList();
    expect(problems).toEqual([]);
    expect(attempts503).toBe(2);
  });
});
