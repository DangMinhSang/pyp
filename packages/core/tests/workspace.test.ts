import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PolygonClient } from '../src/client.js';
import {
  hasProblemWorkspace,
  initProblemWorkspace,
  loadProblemWorkspace,
  normalizePolygonLang,
  pullProblemFromPolygon,
  pushProblemToPolygon,
  resolveContainedPath,
  saveProblemWorkspace,
  saveWorkspaceResourceFile,
} from '../src/workspace.js';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'pyp-ws-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Local Problem Workspace & Polygon Pull/Push Sync', () => {
  it('normalizes language aliases into official Polygon language names', () => {
    expect(normalizePolygonLang('vi')).toBe('vietnamese');
    expect(normalizePolygonLang('en')).toBe('english');
    expect(normalizePolygonLang('zh-CN')).toBe('chinese');
    expect(normalizePolygonLang('ja')).toBe('japanese');
    expect(normalizePolygonLang('ru')).toBe('russian');
    expect(normalizePolygonLang('polish')).toBe('polish');
  });

  it('initializes, loads, and saves multi-language UTF-8 workspace (JSON & YAML)', async () => {
    const dirJson = makeTempDir('pyp-ws-json-');
    expect(hasProblemWorkspace(dirJson)).toBe(false);

    const initialized = await initProblemWorkspace(dirJson, {
      name: 'Tổng Hai Số',
      languages: ['vi', 'en', 'zh', 'ja', 'ru'],
      timeLimit: 1500,
      memoryLimit: 512,
    });

    expect(hasProblemWorkspace(dirJson)).toBe(true);
    expect(Object.keys(initialized.statements).sort()).toEqual([
      'chinese',
      'english',
      'japanese',
      'russian',
      'vietnamese',
    ]);
    expect(fs.existsSync(path.join(dirJson, 'problem.json'))).toBe(true);
    expect(fs.existsSync(path.join(dirJson, 'statements', 'vietnamese', 'legend.tex'))).toBe(true);
    expect(fs.existsSync(path.join(dirJson, 'statements', 'chinese', 'legend.tex'))).toBe(true);
    expect(fs.existsSync(path.join(dirJson, 'solutions', 'main.cpp'))).toBe(true);
    expect(fs.existsSync(path.join(dirJson, 'tests', '01.in'))).toBe(true);
    expect(fs.existsSync(path.join(dirJson, 'tests', '01.ans'))).toBe(true);

    // Save binary statement resource and reject path traversal
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const savedRes = await saveWorkspaceResourceFile(dirJson, 'figure.png', pngBytes);
    expect(savedRes.size).toBe(pngBytes.length);
    await expect(saveWorkspaceResourceFile(dirJson, '../escape.png', pngBytes)).rejects.toThrow(
      /Invalid filename/,
    );

    const loaded = await loadProblemWorkspace(dirJson);
    expect(loaded.name).toBe('Tổng Hai Số');
    expect(loaded.info.timeLimit).toBe(1500);
    expect(loaded.statements.vietnamese.legend).toContain('Cho hai số nguyên');
    expect(loaded.statements.chinese.legend).toContain('给定两个整数');
    expect(loaded.statements.japanese.legend).toContain('2つの整数');
    expect(loaded.statements.russian.legend).toContain('Даны два целых числа');
    expect(loaded.resources.map((r) => r.name)).toEqual(['figure.png']);
    expect(loaded.tests[0].input).toBe('2 3\n');
    expect(loaded.tests[0].answer).toBe('5\n');

    // YAML manifest format round-trip
    const dirYaml = makeTempDir('pyp-ws-yaml-');
    await initProblemWorkspace(dirYaml, { name: 'YAML Problem', languages: ['en'], format: 'yaml' });
    expect(fs.existsSync(path.join(dirYaml, 'problem.yaml'))).toBe(true);
    const loadedYaml = await loadProblemWorkspace(dirYaml);
    expect(loadedYaml.name).toBe('YAML Problem');
    loadedYaml.tags = ['dp', 'trees'];
    await saveProblemWorkspace(dirYaml, loadedYaml);
    const reloadedYaml = await loadProblemWorkspace(dirYaml);
    expect(reloadedYaml.tags).toEqual(['dp', 'trees']);
  });

  it('pulls a complete problem from Polygon into local disk layout', async () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff]);
    const client = new PolygonClient({
      apiKey: 'k',
      apiSecret: 's',
      baseUrl: 'http://mock/api',
      fetch: vi.fn(),
    });

    vi.spyOn(client, 'problemInfo').mockResolvedValue({
      inputFile: 'stdin',
      outputFile: 'stdout',
      interactive: false,
      timeLimit: 2000,
      memoryLimit: 256,
    });
    vi.spyOn(client, 'problemsList').mockResolvedValue([
      {
        id: 777,
        owner: 'setter',
        name: 'shortest-path',
        deleted: false,
        favourite: false,
        accessType: 'OWNER',
        revision: 5,
        modified: false,
      },
    ]);
    vi.spyOn(client, 'problemNote').mockResolvedValue('Ready for contest');
    vi.spyOn(client, 'problemViewTags').mockResolvedValue(['graphs', 'shortest paths']);
    vi.spyOn(client, 'problemViewGeneralDescription').mockResolvedValue('Graph problem');
    vi.spyOn(client, 'problemViewGeneralTutorial').mockResolvedValue('Use Dijkstra');
    vi.spyOn(client, 'problemStatements').mockResolvedValue({
      vietnamese: {
        encoding: 'UTF-8',
        name: 'Đường đi ngắn nhất',
        legend: 'Tìm đường đi ngắn nhất từ $1$ đến $n$.',
        input: 'Dòng đầu $n, m$.',
        output: 'Độ dài ngắn nhất.',
        notes: 'Ghi chú',
        tutorial: 'Dùng Dijkstra',
      },
      english: {
        encoding: 'UTF-8',
        name: 'Shortest Path',
        legend: 'Find shortest path from $1$ to $n$.',
        input: 'First line $n, m$.',
        output: 'Minimum distance.',
        notes: '',
        tutorial: 'Use Dijkstra.',
      },
    });
    vi.spyOn(client, 'problemStatementResources').mockResolvedValue([
      { name: 'graph.png', modificationTimeSeconds: 100, length: pngBytes.length },
    ]);
    vi.spyOn(client, 'problemViewStatementResource').mockResolvedValue({
      data: pngBytes,
      contentType: 'image/png',
    });
    vi.spyOn(client, 'problemFiles').mockResolvedValue({
      sourceFiles: [
        { name: 'gen.cpp', modificationTimeSeconds: 100, length: 20, sourceType: 'cpp.g++17' },
      ],
      resourceFiles: [],
      auxFiles: [],
    });
    vi.spyOn(client, 'problemViewFileBinary').mockResolvedValue({
      data: Buffer.from('// generator\n', 'utf8'),
      contentType: 'text/plain',
    });
    vi.spyOn(client, 'problemChecker').mockResolvedValue('std::ncmp.cpp');
    vi.spyOn(client, 'problemValidator').mockResolvedValue('val.cpp');
    vi.spyOn(client, 'problemInteractor').mockResolvedValue('');
    vi.spyOn(client, 'problemValidatorTests').mockResolvedValue([
      { index: 1, input: '3 2\n', expectedVerdict: 'VALID' },
    ]);
    vi.spyOn(client, 'problemCheckerTests').mockResolvedValue([
      { index: 1, input: '1', output: '0', answer: '0', expectedVerdict: 'OK' },
    ]);
    vi.spyOn(client, 'problemSolutions').mockResolvedValue([
      { name: 'sol.cpp', modificationTimeSeconds: 100, length: 15, sourceType: 'cpp.g++17', tag: 'MA' },
    ]);
    vi.spyOn(client, 'problemViewSolution').mockResolvedValue('int main(){return 0;}\n');
    vi.spyOn(client, 'problemScript').mockResolvedValue('gen 1 > 2\n');
    vi.spyOn(client, 'problemTests').mockResolvedValue([
      { index: 1, manual: true, input: '2 1\n1 2 5\n', useInStatements: true, group: 'g1', points: 10 },
      { index: 2, manual: false, scriptLine: 'gen 1', useInStatements: true, group: 'g1', points: 10 },
      { index: 3, manual: false, scriptLine: 'gen 2', useInStatements: false, group: 'g1', points: 10 },
    ]);
    const testInputSpy = vi.spyOn(client, 'problemTestInput').mockResolvedValue('3 2\n1 2 4\n2 3 6\n');
    const testAnswerSpy = vi.spyOn(client, 'problemTestAnswer').mockImplementation(async ({ testIndex }) => {
      return testIndex === 1 ? '5\n' : '10\n';
    });
    vi.spyOn(client, 'problemViewTestGroup').mockResolvedValue([
      { name: 'g1', pointsPolicy: 'COMPLETE_GROUP', feedbackPolicy: 'POINTS', dependencies: [] },
    ]);

    const dir = makeTempDir('pyp-pull-');
    const pulled = await pullProblemFromPolygon(client, 777, dir);

    expect(pulled.problemId).toBe(777);
    expect(pulled.name).toBe('shortest-path');
    expect(pulled.statements.vietnamese.name).toBe('Đường đi ngắn nhất');
    expect(pulled.resources.map((r) => r.name)).toEqual(['graph.png']);
    expect(fs.readFileSync(path.join(dir, 'resources', 'graph.png')).equals(pngBytes)).toBe(true);
    expect(pulled.files.source[0].content).toBe('// generator\n');
    // Sample test answers & missing generated sample inputs fetched and persisted to .in / .ans
    expect(testInputSpy).toHaveBeenCalledTimes(1);
    expect(testInputSpy).toHaveBeenCalledWith(expect.objectContaining({ testIndex: 2 }));
    expect(testAnswerSpy).toHaveBeenCalledTimes(2);
    expect(fs.readFileSync(path.join(dir, 'tests', '01.ans'), 'utf8')).toBe('5\n');
    expect(fs.readFileSync(path.join(dir, 'tests', '02.in'), 'utf8')).toBe('3 2\n1 2 4\n2 3 6\n');
    expect(fs.readFileSync(path.join(dir, 'tests', '02.ans'), 'utf8')).toBe('10\n');
    const reloadedPulled = await loadProblemWorkspace(dir);
    expect(reloadedPulled.tests[0].answer).toBe('5\n');
    expect(reloadedPulled.tests[1].input).toBe('3 2\n1 2 4\n2 3 6\n');
    expect(reloadedPulled.tests[1].answer).toBe('10\n');
    expect(reloadedPulled.tests[2].answer).toBeUndefined();
    expect(pulled.solutions[0].name).toBe('sol.cpp');
    expect(pulled.groupsEnabled).toBe(true);
    expect(pulled.pointsEnabled).toBe(true);
    expect(pulled.validatorTests).toHaveLength(1);
    expect(pulled.checkerTests).toHaveLength(1);
  });

  it('pushes workspace to Polygon in dependency order, supports selective sections/languages & commit', async () => {
    const dir = makeTempDir('pyp-push-');
    const project = await initProblemWorkspace(dir, {
      name: 'Push Test',
      languages: ['vi', 'zh', 'en'],
    });
    project.tags = ['dp'];
    project.files.source.push({
      name: 'gen.cpp',
      type: 'source',
      sourceType: 'cpp.g++17',
      content: 'int main(){}',
    });
    project.validator = 'gen.cpp';
    project.script = 'gen 1 > 2\n';
    project.groupsEnabled = true;
    project.pointsEnabled = true;
    project.tests[0].group = 'g1';
    project.tests[0].points = 100;
    project.testGroups = [
      { name: 'g1', pointsPolicy: 'COMPLETE_GROUP', feedbackPolicy: 'COMPLETE', dependencies: [] },
    ];
    await saveProblemWorkspace(dir, project);
    await saveWorkspaceResourceFile(dir, 'pic.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    const callOrder: string[] = [];
    const savedLangs: string[] = [];

    const client = new PolygonClient({
      apiKey: 'k',
      apiSecret: 's',
      baseUrl: 'http://mock/api',
      fetch: vi.fn(),
    });

    vi.spyOn(client, 'problemUpdateInfo').mockImplementation(async () => {
      callOrder.push('updateInfo');
    });
    vi.spyOn(client, 'problemSaveGeneralDescription').mockImplementation(async () => {
      callOrder.push('saveGeneralDescription');
    });
    vi.spyOn(client, 'problemSaveGeneralTutorial').mockImplementation(async () => {
      callOrder.push('saveGeneralTutorial');
    });
    vi.spyOn(client, 'problemSaveTags').mockImplementation(async () => {
      callOrder.push('saveTags');
    });
    vi.spyOn(client, 'problemSaveFile').mockImplementation(async () => {
      callOrder.push('saveFile');
    });
    vi.spyOn(client, 'problemSetChecker').mockImplementation(async () => {
      callOrder.push('setChecker');
    });
    vi.spyOn(client, 'problemSetValidator').mockImplementation(async () => {
      callOrder.push('setValidator');
    });
    vi.spyOn(client, 'problemSaveSolution').mockImplementation(async () => {
      callOrder.push('saveSolution');
    });
    vi.spyOn(client, 'problemEnableGroups').mockImplementation(async () => {
      callOrder.push('enableGroups');
    });
    vi.spyOn(client, 'problemEnablePoints').mockImplementation(async () => {
      callOrder.push('enablePoints');
    });
    vi.spyOn(client, 'problemSaveScript').mockImplementation(async () => {
      callOrder.push('saveScript');
    });
    vi.spyOn(client, 'problemSaveTest').mockImplementation(async () => {
      callOrder.push('saveTest');
    });
    vi.spyOn(client, 'problemSaveTestGroup').mockImplementation(async () => {
      callOrder.push('saveTestGroup');
    });
    vi.spyOn(client, 'problemSaveStatementResource').mockImplementation(async () => {
      callOrder.push('saveStatementResource');
    });
    vi.spyOn(client, 'problemSaveStatement').mockImplementation(async (params) => {
      callOrder.push(`saveStatement:${params.lang}`);
      savedLangs.push(params.lang);
    });
    vi.spyOn(client, 'problemCommitChanges').mockImplementation(async () => {
      callOrder.push('commitChanges');
      return { committed: true, conflictOccurred: false, message: 'Committed' };
    });

    const result = await pushProblemToPolygon(client, 555, dir, {
      languages: ['vi', 'zh'],
      commit: true,
      commitMessage: 'Push from PYP',
      minorChanges: true,
    });

    expect(result.ok).toBe(true);
    expect(result.commitResult?.committed).toBe(true);
    expect(savedLangs.sort()).toEqual(['chinese', 'vietnamese']);

    // Verify strict Polygon dependency ordering!
    expect(callOrder.indexOf('saveFile')).toBeLessThan(callOrder.indexOf('setValidator'));
    expect(callOrder.indexOf('saveFile')).toBeLessThan(callOrder.indexOf('saveScript'));
    expect(callOrder.indexOf('enableGroups')).toBeLessThan(callOrder.indexOf('saveTest'));
    expect(callOrder.indexOf('enablePoints')).toBeLessThan(callOrder.indexOf('saveTest'));
    expect(callOrder.indexOf('saveTest')).toBeLessThan(callOrder.indexOf('saveTestGroup'));
    expect(callOrder.at(-1)).toBe('commitChanges');
  });

  it('blocks manifest path traversal via inputFile, answerFile, and relativePath', async () => {
    const dir = makeTempDir('pyp-traversal-');
    await initProblemWorkspace(dir, { name: 'Traversal Check', languages: ['en'] });

    expect(() => resolveContainedPath(dir, '../../.pyp/config.json')).toThrow(/Path traversal/);
    expect(() => resolveContainedPath(dir, '/etc/passwd')).toThrow(/Path traversal/);
    expect(() => resolveContainedPath(dir, 'C:\\Windows\\win.ini')).toThrow(/Path traversal/);
    expect(() => resolveContainedPath(dir, 'tests/01.in\0.txt')).toThrow(/Path traversal/);

    const manifestPath = path.join(dir, 'problem.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.tests = [{ index: 1, manual: true, inputFile: '../../.pyp/config.json' }];
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
    await expect(loadProblemWorkspace(dir)).rejects.toThrow(/Path traversal/);

    manifest.tests = [{ index: 1, manual: true, input: '1 2\n', answerFile: '../outside.ans' }];
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
    await expect(loadProblemWorkspace(dir)).rejects.toThrow(/Path traversal/);

    manifest.tests = [];
    manifest.solutions = [{ name: 'main.cpp', tag: 'MA', relativePath: '../../secret.cpp' }];
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
    await expect(loadProblemWorkspace(dir)).rejects.toThrow(/Path traversal/);
  });

  it('prunes deleted languages/files/solutions/tests on save & stale resources on pull without ghost resurrection', async () => {
    const dir = makeTempDir('pyp-prune-');
    const project = await initProblemWorkspace(dir, {
      name: 'Prune Test',
      languages: ['en', 'vi'],
    });
    project.files.source.push({ name: 'old_gen.cpp', type: 'source', content: '// old' });
    project.solutions.push({ name: 'wa.cpp', tag: 'WA', content: 'int main(){return 1;}' });
    project.tests.push({ index: 2, manual: true, input: '9 9\n', answer: '18\n' });
    await saveProblemWorkspace(dir, project);

    expect(fs.existsSync(path.join(dir, 'statements', 'vietnamese'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'files', 'source', 'old_gen.cpp'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'solutions', 'wa.cpp'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'tests', '02.in'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'tests', '02.ans'))).toBe(true);

    // Delete them from project and re-save
    delete project.statements.vietnamese;
    project.files.source = [];
    project.solutions = project.solutions.filter((s) => s.name !== 'wa.cpp');
    project.tests = project.tests.filter((t) => t.index !== 2);
    await saveProblemWorkspace(dir, project);

    expect(fs.existsSync(path.join(dir, 'statements', 'vietnamese'))).toBe(false);
    expect(fs.existsSync(path.join(dir, 'files', 'source', 'old_gen.cpp'))).toBe(false);
    expect(fs.existsSync(path.join(dir, 'solutions', 'wa.cpp'))).toBe(false);
    expect(fs.existsSync(path.join(dir, 'tests', '02.in'))).toBe(false);
    expect(fs.existsSync(path.join(dir, 'tests', '02.ans'))).toBe(false);

    // Reloading must NOT resurrect any deleted entity
    const reloaded = await loadProblemWorkspace(dir);
    expect(Object.keys(reloaded.statements)).toEqual(['english']);
    expect(reloaded.files.source).toEqual([]);
    expect(reloaded.solutions.map((s) => s.name)).toEqual(['main.cpp']);
    expect(reloaded.tests.map((t) => t.index)).toEqual([1]);

    // Stale resources pruned on pullProblemFromPolygon
    await saveWorkspaceResourceFile(dir, 'stale.png', Buffer.from([1, 2, 3]));
    expect(fs.existsSync(path.join(dir, 'resources', 'stale.png'))).toBe(true);

    const client = new PolygonClient({
      apiKey: 'k',
      apiSecret: 's',
      baseUrl: 'http://mock/api',
      fetch: vi.fn(),
    });
    vi.spyOn(client, 'problemInfo').mockResolvedValue({
      inputFile: 'stdin',
      outputFile: 'stdout',
      interactive: false,
      timeLimit: 1000,
      memoryLimit: 256,
    });
    vi.spyOn(client, 'problemsList').mockResolvedValue([]);
    vi.spyOn(client, 'problemNote').mockResolvedValue('');
    vi.spyOn(client, 'problemViewTags').mockResolvedValue([]);
    vi.spyOn(client, 'problemViewGeneralDescription').mockResolvedValue('');
    vi.spyOn(client, 'problemViewGeneralTutorial').mockResolvedValue('');
    vi.spyOn(client, 'problemStatements').mockResolvedValue({});
    vi.spyOn(client, 'problemStatementResources').mockResolvedValue([]);
    vi.spyOn(client, 'problemFiles').mockResolvedValue({
      resourceFiles: [],
      sourceFiles: [],
      auxFiles: [],
    });
    vi.spyOn(client, 'problemChecker').mockResolvedValue('');
    vi.spyOn(client, 'problemValidator').mockResolvedValue('');
    vi.spyOn(client, 'problemInteractor').mockResolvedValue('');
    vi.spyOn(client, 'problemValidatorTests').mockResolvedValue([]);
    vi.spyOn(client, 'problemCheckerTests').mockResolvedValue([]);
    vi.spyOn(client, 'problemSolutions').mockResolvedValue([]);
    vi.spyOn(client, 'problemScript').mockResolvedValue('');
    vi.spyOn(client, 'problemTests').mockResolvedValue([]);
    vi.spyOn(client, 'problemViewTestGroup').mockResolvedValue([]);

    await pullProblemFromPolygon(client, 888, dir);
    expect(fs.existsSync(path.join(dir, 'resources', 'stale.png'))).toBe(false);
  });

  it('skips saveTest for generated tests (assigns groups via setTestGroup), allows empty tags & clearScript, and validates solution content', async () => {
    const dir = makeTempDir('pyp-gen-push-');
    const project = await initProblemWorkspace(dir, { name: 'Gen Push', languages: ['en'] });
    project.tags = [];
    project.script = '';
    project.groupsEnabled = true;
    project.tests = [
      { index: 1, manual: true, input: '1 2\n', group: 'g1' },
      { index: 2, manual: false, scriptLine: 'gen 1', group: 'g1' },
      { index: 3, manual: false, scriptLine: 'gen 2', group: 'g1' },
      { index: 4, manual: false, scriptLine: 'gen 3' },
    ];
    project.solutions = [{ name: 'missing.cpp', tag: 'OK' }];

    const client = new PolygonClient({
      apiKey: 'k',
      apiSecret: 's',
      baseUrl: 'http://mock/api',
      fetch: vi.fn(),
    });

    const saveTagsSpy = vi.spyOn(client, 'problemSaveTags').mockResolvedValue();
    const clearScriptSpy = vi.spyOn(client, 'problemClearScript').mockResolvedValue();
    const saveTestSpy = vi.spyOn(client, 'problemSaveTest').mockResolvedValue();
    const setTestGroupSpy = vi.spyOn(client, 'problemSetTestGroup').mockResolvedValue();
    const saveSolutionSpy = vi.spyOn(client, 'problemSaveSolution').mockResolvedValue();
    vi.spyOn(client, 'problemSaveGeneralDescription').mockResolvedValue();
    vi.spyOn(client, 'problemSaveGeneralTutorial').mockResolvedValue();
    vi.spyOn(client, 'problemEnableGroups').mockResolvedValue();
    vi.spyOn(client, 'problemEnablePoints').mockResolvedValue();

    const result = await pushProblemToPolygon(client, 999, project, {
      sections: ['meta', 'script', 'tests', 'solutions'],
    });

    // Tags explicitly cleared even when []
    expect(saveTagsSpy).toHaveBeenCalledWith(expect.objectContaining({ tags: [] }));
    // Empty script calls problemClearScript when script section requested
    expect(clearScriptSpy).toHaveBeenCalledWith(expect.objectContaining({ testset: 'tests' }));
    // Only manual test #1 sent to saveTest (generated tests #2, #3, #4 NOT sent!)
    expect(saveTestSpy).toHaveBeenCalledTimes(1);
    expect(saveTestSpy).toHaveBeenCalledWith(expect.objectContaining({ testIndex: 1, testInput: '1 2\n' }));
    // Generated tests with group assigned via problemSetTestGroup
    expect(setTestGroupSpy).toHaveBeenCalledTimes(1);
    expect(setTestGroupSpy).toHaveBeenCalledWith(
      expect.objectContaining({ testset: 'tests', testGroup: 'g1', testIndices: [2, 3] }),
    );
    // Missing solution content fails cleanly without calling problemSaveSolution(file: undefined)
    expect(saveSolutionSpy).not.toHaveBeenCalled();
    const solStep = result.steps.find((s) => s.section === 'solutions');
    expect(solStep?.status).toBe('error');
    expect(solStep?.message).toMatch(/Solution content missing/);
    expect(result.ok).toBe(false);
  });

  it('rejects symlink and junction escapes for managed folders, manifest entries, and binary downloads', async () => {
    const outside = makeTempDir('pyp-outside-');
    fs.writeFileSync(path.join(outside, 'sentinel.txt'), 'outside untouched');
    for (const relativeDir of ['meta', 'statements', 'resources', 'solutions', 'tests', 'files/source']) {
      const dir = makeTempDir('pyp-junction-');
      const project = await initProblemWorkspace(dir);
      const linkedDir = path.join(dir, relativeDir);
      fs.rmSync(linkedDir, { recursive: true, force: true });
      fs.symlinkSync(outside, linkedDir, 'junction');
      expect(() => resolveContainedPath(dir, `${relativeDir}/sentinel.txt`)).toThrow(/Path traversal/);
      await expect(loadProblemWorkspace(dir)).rejects.toThrow(/Path traversal/);
      await expect(saveProblemWorkspace(dir, project)).rejects.toThrow(/Path traversal/);
      if (relativeDir === 'resources') {
        await expect(saveWorkspaceResourceFile(dir, 'new.bin', Buffer.from([1, 2]))).rejects.toThrow(/Path traversal/);
      }
    }
    expect(fs.readdirSync(outside)).toEqual(['sentinel.txt']);
    expect(fs.readFileSync(path.join(outside, 'sentinel.txt'), 'utf8')).toBe('outside untouched');
  });

  it('supports internal junctions and symlinked workspace roots while rejecting unsafe cross-platform paths', async () => {
    const dir = makeTempDir('pyp-internal-link-');
    await initProblemWorkspace(dir);
    fs.mkdirSync(path.join(dir, 'internal'));
    fs.symlinkSync(path.join(dir, 'internal'), path.join(dir, 'linked'), 'junction');
    expect(resolveContainedPath(dir, 'linked/new.txt')).toBe(path.join(dir, 'linked', 'new.txt'));
    const aliasDir = makeTempDir('pyp-root-link-');
    const aliasPath = path.join(aliasDir, 'workspace');
    fs.symlinkSync(dir, aliasPath, 'junction');
    await expect(loadProblemWorkspace(aliasPath)).resolves.toMatchObject({ schemaVersion: 1 });
    for (const unsafePath of ['..\\secret', 'C:secret', '\\\\host\\share', 'tests/data:secret', 'tests/.. /secret', 'resources/NUL.txt']) {
      expect(() => resolveContainedPath(dir, unsafePath)).toThrow(/Path traversal/);
    }
    for (const unsafeName of ['CON.txt', 'LPT1', 'data:secret', 'bad.', 'bad\x00file']) {
      await expect(saveWorkspaceResourceFile(dir, unsafeName, Buffer.from([]))).rejects.toThrow(/Invalid filename/);
    }
  });

  it('checks untracked file symlinks before push reads or uploads external contents', async () => {
    const outside = makeTempDir('pyp-push-external-');
    fs.writeFileSync(path.join(outside, 'secret.cpp'), 'private contents');
    const dir = makeTempDir('pyp-push-links-');
    const project = await initProblemWorkspace(dir);
    fs.rmSync(path.join(dir, 'files', 'source'), { recursive: true, force: true });
    fs.symlinkSync(outside, path.join(dir, 'files', 'source'), 'junction');
    project.files.source = [{ name: 'secret.cpp', type: 'source' }];
    const client = new PolygonClient({ apiKey: 'k', apiSecret: 's', fetch: vi.fn() });
    const upload = vi.spyOn(client, 'problemSaveFile').mockResolvedValue();
    const result = await pushProblemToPolygon(client, 1, project, { workspaceDir: dir, sections: ['files'] });
    expect(result.ok).toBe(false);
    expect(result.steps[0].message).toMatch(/Path traversal/);
    expect(upload).not.toHaveBeenCalled();
  });

  it('keeps testsets separate, persists generated inputs, and removes deleted test data without deleting notes', async () => {
    const dir = makeTempDir('pyp-testsets-');
    const project = await initProblemWorkspace(dir);
    project.tests = [
      { index: 1, manual: true, input: '', answer: '', testset: 'tests' },
      { index: 1, manual: false, input: 'generated\n', answer: 'answer\n', testset: 'pretests' },
    ];
    await saveProblemWorkspace(dir, project);
    fs.writeFileSync(path.join(dir, 'tests', 'notes.txt'), 'keep notes');
    fs.writeFileSync(path.join(dir, 'tests', 'pretests', 'notes.txt'), 'keep testset notes');
    const loaded = await loadProblemWorkspace(dir);
    expect(loaded.tests.map((test) => [test.input, test.answer])).toEqual([['', ''], ['generated\n', 'answer\n']]);
    project.tests = [];
    await saveProblemWorkspace(dir, project);
    expect(fs.readdirSync(path.join(dir, 'tests', 'pretests'))).toEqual(['notes.txt']);
    expect(fs.readdirSync(path.join(dir, 'tests')).sort()).toEqual(['notes.txt', 'pretests']);
  });

  it('uses newly selected manifest format when converting an existing workspace', async () => {
    const dir = makeTempDir('pyp-convert-');
    const project = await initProblemWorkspace(dir);
    project.name = 'Converted YAML';
    await saveProblemWorkspace(dir, project, { format: 'yaml' });
    expect(fs.existsSync(path.join(dir, 'problem.json'))).toBe(false);
    expect((await loadProblemWorkspace(dir)).name).toBe('Converted YAML');
    project.name = 'Converted JSON';
    await saveProblemWorkspace(dir, project, { format: 'json' });
    expect(fs.existsSync(path.join(dir, 'problem.yaml'))).toBe(false);
    expect((await loadProblemWorkspace(dir)).name).toBe('Converted JSON');
  });

  it('pushes generated test metadata without uploading input and uses saved sample answers', async () => {
    const project = await initProblemWorkspace(makeTempDir('pyp-generated-meta-'));
    project.pointsEnabled = true;
    project.script = 'gen > 2\n';
    project.tests.push({ index: 2, manual: false, input: 'cached generated input', answer: '3\n', useInStatements: true, points: 7 });
    const client = new PolygonClient({ apiKey: 'k', apiSecret: 's', fetch: vi.fn() });
    const save = vi.spyOn(client, 'problemSaveTest').mockResolvedValue();
    const result = await pushProblemToPolygon(client, 1, project, { sections: ['tests'] });
    expect(result.ok).toBe(true);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ testIndex: 1, testInput: '2 3\n', testOutputForStatements: '5\n' }));
    const generated = save.mock.calls.find(([test]) => test.testIndex === 2)?.[0];
    expect(generated).toMatchObject({ testUseInStatements: true, testPoints: 7, testOutputForStatements: '3\n' });
    expect(generated).not.toHaveProperty('testInput');
    project.tests[1].outputForStatement = '';
    await pushProblemToPolygon(client, 1, project, { sections: ['tests'] });
    expect(save.mock.calls.at(-1)?.[0].testOutputForStatements).toBe('');
  });

  it('preserves omitted or failed pull sections and fetches missing manual input without refetching empty input', async () => {
    const dir = makeTempDir('pyp-partial-pull-');
    const project = await initProblemWorkspace(dir);
    project.files.source = [{ name: 'gen.cpp', type: 'source', content: 'generator contents' }];
    project.tests.push({ index: 2, manual: true, input: 'old input' });
    await saveProblemWorkspace(dir, project);
    await saveWorkspaceResourceFile(dir, 'keep.bin', Buffer.from([0, 255]));
    const client = new PolygonClient({ apiKey: 'k', apiSecret: 's', fetch: vi.fn().mockRejectedValue(new Error('offline')), maxRetries: 0 });
    vi.spyOn(client, 'problemInfo').mockResolvedValue(project.info);
    const listFiles = vi.spyOn(client, 'problemFiles');
    const listSolutions = vi.spyOn(client, 'problemSolutions');
    const listTests = vi.spyOn(client, 'problemTests');
    await pullProblemFromPolygon(client, 1, dir, { includeFiles: false, includeSolutions: false, includeTests: false, includeJudgeTests: false });
    expect(listFiles).not.toHaveBeenCalled();
    expect(listSolutions).not.toHaveBeenCalled();
    expect(listTests).not.toHaveBeenCalled();
    let loaded = await loadProblemWorkspace(dir);
    expect(loaded.files.source[0].content).toBe('generator contents');
    expect(loaded.solutions[0].content).toContain('int main');
    expect(loaded.tests).toHaveLength(2);
    expect(loaded.resources.map((resource) => resource.name)).toEqual(['keep.bin']);
    await pullProblemFromPolygon(client, 1, dir);
    loaded = await loadProblemWorkspace(dir);
    expect(loaded.files.source).toHaveLength(1);
    expect(loaded.solutions).toHaveLength(1);
    expect(Object.keys(loaded.statements)).toEqual(['english']);
    expect(loaded.resources).toHaveLength(1);
    listTests.mockResolvedValue([
      { index: 1, manual: true, input: '', useInStatements: true },
      { index: 2, manual: true },
      { index: 3, manual: false, inputBase64: Buffer.from('generated').toString('base64') },
    ]);
    const input = vi.spyOn(client, 'problemTestInput').mockResolvedValue('fetched manual input');
    vi.spyOn(client, 'problemTestAnswer').mockResolvedValue('');
    const pulled = await pullProblemFromPolygon(client, 1, dir);
    expect(input).toHaveBeenCalledTimes(1);
    expect(input).toHaveBeenCalledWith(expect.objectContaining({ testIndex: 2 }));
    expect(pulled.tests.map((test) => test.input)).toEqual(['', 'fetched manual input', 'generated']);
    expect((await loadProblemWorkspace(dir)).tests[2].input).toBe('generated');
  });

  it('tracks resource deletions across saves while retaining newly uploaded resource files', async () => {
    const dir = makeTempDir('pyp-resource-delete-');
    await initProblemWorkspace(dir);
    await saveWorkspaceResourceFile(dir, 'old.bin', Buffer.from([1]));
    const project = await loadProblemWorkspace(dir);
    await saveProblemWorkspace(dir, project);
    project.resources = [];
    await saveWorkspaceResourceFile(dir, 'new.bin', Buffer.from([2]));
    const saved = await saveProblemWorkspace(dir, project);
    expect(saved.resources.map((resource) => resource.name)).toEqual(['new.bin']);
    expect((await loadProblemWorkspace(dir)).resources.map((resource) => resource.name)).toEqual(['new.bin']);
    expect(fs.existsSync(path.join(dir, 'resources', 'old.bin'))).toBe(false);
  });
});
