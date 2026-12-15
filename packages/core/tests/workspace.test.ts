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
});
