import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { PolygonClient } from './client.js';
import type {
  CheckerTestVerdict,
  CommitResult,
  FeedbackPolicy,
  PointsPolicy,
  ProblemFileType,
  ProblemInfo,
  ResourceAdvancedProperties,
  SolutionExtraTag,
  SolutionTag,
  ValidatorTestVerdict,
} from './types.js';

export type WorkspaceManifestFormat = 'json' | 'yaml';

export type PushSection =
  | 'info'
  | 'meta'
  | 'statements'
  | 'resources'
  | 'files'
  | 'judge'
  | 'solutions'
  | 'script'
  | 'tests'
  | 'groups'
  | 'commit';

export const ALL_PUSH_SECTIONS: readonly PushSection[] = [
  'info',
  'meta',
  'files',
  'judge',
  'solutions',
  'groups',
  'script',
  'tests',
  'resources',
  'statements',
  'commit',
] as const;

export interface WorkspaceStatement {
  lang: string;
  encoding: string;
  name: string;
  legend: string;
  input: string;
  output: string;
  interaction?: string;
  scoring?: string;
  notes: string;
  tutorial: string;
  showInReview?: boolean;
  showCautionsAndGrammaticalFixes?: boolean;
}

export interface WorkspaceResource {
  name: string;
  size: number;
  relativePath: string;
}

export interface WorkspaceFileEntry {
  name: string;
  type: ProblemFileType;
  sourceType?: string;
  content?: string;
  isBinary?: boolean;
  relativePath?: string;
  resourceAdvancedProperties?: ResourceAdvancedProperties;
}

export interface WorkspaceSolutionExtraTag {
  testset?: string;
  testGroup?: string;
  tag: SolutionExtraTag;
}

export interface WorkspaceSolutionEntry {
  name: string;
  tag: SolutionTag;
  sourceType?: string;
  content?: string;
  relativePath?: string;
  extraTags?: WorkspaceSolutionExtraTag[];
}

export interface WorkspaceTestEntry {
  index: number;
  testset?: string;
  manual: boolean;
  input?: string;
  answer?: string;
  scriptLine?: string;
  description?: string;
  useInStatements?: boolean;
  inputForStatement?: string;
  outputForStatement?: string;
  interactionLogForStatement?: string;
  verifyInputOutputForStatements?: boolean;
  group?: string;
  points?: number;
}

export interface WorkspaceTestGroupEntry {
  testset?: string;
  name: string;
  pointsPolicy?: PointsPolicy;
  feedbackPolicy?: FeedbackPolicy;
  dependencies?: string[];
}

export interface WorkspaceValidatorTestEntry {
  index: number;
  input: string;
  expectedVerdict: ValidatorTestVerdict;
  testset?: string;
  group?: string;
}

export interface WorkspaceCheckerTestEntry {
  index: number;
  input: string;
  output: string;
  answer: string;
  expectedVerdict: CheckerTestVerdict;
}

export interface ProblemWorkspace {
  schemaVersion: 1;
  problemId?: number;
  name: string;
  testset: string;
  info: ProblemInfo;
  note?: string;
  tags: string[];
  generalDescription: string;
  generalTutorial: string;
  checker?: string;
  validator?: string;
  interactor?: string;
  groupsEnabled?: boolean;
  pointsEnabled?: boolean;
  treatPointsFromCheckerAsPercent?: boolean;
  statements: Record<string, WorkspaceStatement>;
  resources: WorkspaceResource[];
  files: {
    source: WorkspaceFileEntry[];
    resource: WorkspaceFileEntry[];
    aux: WorkspaceFileEntry[];
  };
  solutions: WorkspaceSolutionEntry[];
  script: string;
  tests: WorkspaceTestEntry[];
  testGroups: WorkspaceTestGroupEntry[];
  validatorTests: WorkspaceValidatorTestEntry[];
  checkerTests: WorkspaceCheckerTestEntry[];
}

export interface InitWorkspaceOptions {
  name?: string;
  problemId?: number;
  languages?: string[];
  timeLimit?: number;
  memoryLimit?: number;
  interactive?: boolean;
  inputFile?: string;
  outputFile?: string;
  testset?: string;
  format?: WorkspaceManifestFormat;
  overwrite?: boolean;
}

export interface SaveWorkspaceOptions {
  format?: WorkspaceManifestFormat;
}

export interface PullWorkspaceOptions {
  testset?: string;
  includeTests?: boolean;
  includeResources?: boolean;
  includeFiles?: boolean;
  includeSolutions?: boolean;
  includeJudgeTests?: boolean;
  format?: WorkspaceManifestFormat;
  pin?: string;
}

export interface PushWorkspaceOptions {
  sections?: ReadonlyArray<PushSection | string>;
  languages?: ReadonlyArray<string>;
  testset?: string;
  commit?: boolean;
  commitMessage?: string;
  minorChanges?: boolean;
  stopOnError?: boolean;
  /** Used when passing an in-memory ProblemWorkspace to resolve resources/files from disk. */
  workspaceDir?: string;
  pin?: string;
}

export interface PushStepResult {
  section: PushSection;
  action: string;
  target?: string;
  status: 'ok' | 'skipped' | 'error';
  message?: string;
}

export interface PushWorkspaceResult {
  ok: boolean;
  problemId: number;
  steps: PushStepResult[];
  commitResult?: CommitResult;
}

const LANG_ALIAS_MAP: Record<string, string> = {
  en: 'english',
  'en-us': 'english',
  'en-gb': 'english',
  vi: 'vietnamese',
  'vi-vn': 'vietnamese',
  zh: 'chinese',
  'zh-cn': 'chinese',
  'zh-tw': 'chinese',
  ja: 'japanese',
  jp: 'japanese',
  ru: 'russian',
  ko: 'korean',
  fr: 'french',
  de: 'german',
  es: 'spanish',
  it: 'italian',
  pt: 'portuguese',
  pl: 'polish',
  uk: 'ukrainian',
  be: 'belarusian',
  kk: 'kazakh',
  tr: 'turkish',
  ar: 'arabic',
  th: 'thai',
  id: 'indonesian',
  hu: 'hungarian',
  ro: 'romanian',
  cs: 'czech',
  fa: 'persian',
};

/**
 * Normalizes ISO codes (e.g. `vi`, `zh`, `en`) into official Polygon language names
 * (e.g. `vietnamese`, `chinese`, `english`).
 */
export function normalizePolygonLang(lang: string): string {
  const cleaned = lang.trim().toLowerCase();
  return LANG_ALIAS_MAP[cleaned] ?? cleaned;
}

function assertSafeFilename(name: string): string {
  const trimmed = name.trim();
  if (
    !trimmed ||
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0')
  ) {
    throw new Error(`Invalid filename: "${name}"`);
  }
  return trimmed;
}

function isLikelyBinaryBuffer(buf: Buffer): boolean {
  const checkLen = Math.min(buf.length, 8192);
  for (let i = 0; i < checkLen; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

function buildStarterStatement(lang: string, problemName: string): WorkspaceStatement {
  const normalized = normalizePolygonLang(lang);
  switch (normalized) {
    case 'vietnamese':
      return {
        lang: 'vietnamese',
        encoding: 'UTF-8',
        name: problemName,
        legend: 'Cho hai số nguyên $a$ và $b$. Hãy tính tổng $a + b$.',
        input: 'Một dòng duy nhất chứa hai số nguyên $a$ và $b$ ($-10^9 \\le a, b \\le 10^9$).',
        output: 'In ra một số nguyên duy nhất là giá trị $a + b$.',
        notes: 'Trong ví dụ đầu tiên, $2 + 3 = 5$.',
        tutorial: 'Đọc hai số nguyên $a, b$ bằng kiểu 64-bit và in ra $a + b$.',
      };
    case 'chinese':
      return {
        lang: 'chinese',
        encoding: 'UTF-8',
        name: problemName,
        legend: '给定两个整数 $a$ 和 $b$，请计算并输出它们的和 $a + b$。',
        input: '一行包含两个整数 $a$ 和 $b$（$-10^9 \\le a, b \\le 10^9$）。',
        output: '输出一个整数，表示 $a + b$ 的值。',
        notes: '在第一个样例中，$2 + 3 = 5$。',
        tutorial: '使用 64 位整数读入 $a$ 和 $b$，直接输出 $a + b$ 即可。',
      };
    case 'japanese':
      return {
        lang: 'japanese',
        encoding: 'UTF-8',
        name: problemName,
        legend: '2つの整数 $a$ と $b$ が与えられます。$a + b$ を求めてください。',
        input: '1行に2つの整数 $a, b$ ($-10^9 \\le a, b \\le 10^9$) が空白区切りで与えられます。',
        output: '$a + b$ の値を1行で出力してください。',
        notes: '入力例1では $2 + 3 = 5$ です。',
        tutorial: '64ビット整数型で $a, b$ を読み込み、$a + b$ を出力します。',
      };
    case 'russian':
      return {
        lang: 'russian',
        encoding: 'UTF-8',
        name: problemName,
        legend: 'Даны два целых числа $a$ и $b$. Найдите их сумму $a + b$.',
        input: 'В единственной строке заданы два целых числа $a$ и $b$ ($-10^9 \\le a, b \\le 10^9$).',
        output: 'Выведите единственное целое число — значение $a + b$.',
        notes: 'В первом примере $2 + 3 = 5$.',
        tutorial: 'Считайте два 64-битных целых числа $a$ и $b$ и выведите $a + b$.',
      };
    default:
      return {
        lang: normalized,
        encoding: 'UTF-8',
        name: problemName,
        legend: 'Given two integers $a$ and $b$, compute their sum $a + b$.',
        input: 'A single line contains two integers $a$ and $b$ ($-10^9 \\le a, b \\le 10^9$).',
        output: 'Print a single integer — the value of $a + b$.',
        notes: 'In the first sample, $2 + 3 = 5$.',
        tutorial: 'Read $a$ and $b$ as 64-bit integers and output $a + b$.',
      };
  }
}

const STARTER_SOLUTION_CPP = `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    long long a, b;
    if (cin >> a >> b) {
        cout << (a + b) << '\\n';
    }
    return 0;
}
`;

function findManifestPath(dir: string): { filePath: string; format: WorkspaceManifestFormat } | null {
  const candidates: Array<{ file: string; format: WorkspaceManifestFormat }> = [
    { file: 'problem.json', format: 'json' },
    { file: 'problem.yaml', format: 'yaml' },
    { file: 'problem.yml', format: 'yaml' },
  ];
  for (const candidate of candidates) {
    const full = path.join(dir, candidate.file);
    if (fs.existsSync(full)) {
      return { filePath: full, format: candidate.format };
    }
  }
  return null;
}

export function hasProblemWorkspace(dir: string): boolean {
  return findManifestPath(path.resolve(dir)) !== null;
}

function readTextIfExists(filePath: string): string | undefined {
  if (!fs.existsSync(filePath)) return undefined;
  return fs.readFileSync(filePath, 'utf8');
}

function writeTextFile(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function padTestIndex(index: number): string {
  return String(index).padStart(2, '0');
}

/**
 * Initializes a new local multi-language Polygon problem workspace on disk.
 */
export async function initProblemWorkspace(
  dir: string,
  options: InitWorkspaceOptions = {},
): Promise<ProblemWorkspace> {
  const rootDir = path.resolve(dir);
  if (!options.overwrite && hasProblemWorkspace(rootDir)) {
    throw new Error(`Problem workspace already exists in "${rootDir}"`);
  }

  const name = options.name?.trim() || path.basename(rootDir) || 'New Problem';
  const rawLangs = options.languages && options.languages.length > 0 ? options.languages : ['english'];
  const langs = [...new Set(rawLangs.map(normalizePolygonLang).filter(Boolean))];

  const statements: Record<string, WorkspaceStatement> = {};
  for (const lang of langs) {
    statements[lang] = buildStarterStatement(lang, name);
  }

  const project: ProblemWorkspace = {
    schemaVersion: 1,
    problemId: options.problemId,
    name,
    testset: options.testset?.trim() || 'tests',
    info: {
      inputFile: options.inputFile ?? 'stdin',
      outputFile: options.outputFile ?? 'stdout',
      interactive: options.interactive ?? false,
      timeLimit: options.timeLimit ?? 1000,
      memoryLimit: options.memoryLimit ?? 256,
    },
    tags: [],
    generalDescription: '',
    generalTutorial: '',
    checker: 'std::ncmp.cpp',
    groupsEnabled: false,
    pointsEnabled: false,
    statements,
    resources: [],
    files: {
      source: [],
      resource: [],
      aux: [],
    },
    solutions: [
      {
        name: 'main.cpp',
        tag: 'MA',
        sourceType: 'cpp.gcc14-64-msys2-g++23',
        content: STARTER_SOLUTION_CPP,
        relativePath: 'solutions/main.cpp',
      },
    ],
    script: '',
    tests: [
      {
        index: 1,
        testset: options.testset?.trim() || 'tests',
        manual: true,
        input: '2 3\n',
        answer: '5\n',
        useInStatements: true,
        description: 'Sample test 1',
      },
    ],
    testGroups: [],
    validatorTests: [],
    checkerTests: [],
  };

  return saveProblemWorkspace(rootDir, project, { format: options.format });
}

interface ManifestData {
  schemaVersion?: 1;
  problemId?: number;
  name?: string;
  testset?: string;
  info?: ProblemInfo;
  note?: string;
  tags?: string[];
  checker?: string;
  validator?: string;
  interactor?: string;
  groupsEnabled?: boolean;
  pointsEnabled?: boolean;
  treatPointsFromCheckerAsPercent?: boolean;
  files?: {
    source?: Array<Omit<WorkspaceFileEntry, 'content'>>;
    resource?: Array<Omit<WorkspaceFileEntry, 'content'>>;
    aux?: Array<Omit<WorkspaceFileEntry, 'content'>>;
  };
  solutions?: Array<Omit<WorkspaceSolutionEntry, 'content'>>;
  tests?: Array<
    Omit<WorkspaceTestEntry, 'input' | 'answer'> & {
      inputFile?: string;
      input?: string;
      answerFile?: string;
      answer?: string;
    }
  >;
  testGroups?: WorkspaceTestGroupEntry[];
  validatorTests?: WorkspaceValidatorTestEntry[];
  checkerTests?: WorkspaceCheckerTestEntry[];
}

/**
 * Persists a ProblemWorkspace to disk using the standard PYP folder layout:
 * - `problem.json` (or `problem.yaml`)
 * - `meta/description.txt`, `meta/tutorial.txt`
 * - `statements/<lang>/statement.json` + `.tex` section files
 * - `resources/`
 * - `files/{source,resource,aux}/`
 * - `solutions/`
 * - `tests/`
 * - `script.txt`
 */
export async function saveProblemWorkspace(
  dir: string,
  project: ProblemWorkspace,
  options: SaveWorkspaceOptions = {},
): Promise<ProblemWorkspace> {
  const rootDir = path.resolve(dir);
  fs.mkdirSync(rootDir, { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'meta'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'statements'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'resources'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'files', 'source'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'files', 'resource'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'files', 'aux'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'solutions'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'tests'), { recursive: true });

  // 1. Meta files
  writeTextFile(path.join(rootDir, 'meta', 'description.txt'), project.generalDescription ?? '');
  writeTextFile(path.join(rootDir, 'meta', 'tutorial.txt'), project.generalTutorial ?? '');

  // 2. Statements per language
  const normalizedStatements: Record<string, WorkspaceStatement> = {};
  for (const [rawLang, stmt] of Object.entries(project.statements ?? {})) {
    const lang = assertSafeFilename(normalizePolygonLang(stmt.lang || rawLang));
    const stmtDir = path.join(rootDir, 'statements', lang);
    fs.mkdirSync(stmtDir, { recursive: true });

    const cleanStmt: WorkspaceStatement = {
      lang,
      encoding: stmt.encoding || 'UTF-8',
      name: stmt.name ?? '',
      legend: stmt.legend ?? '',
      input: stmt.input ?? '',
      output: stmt.output ?? '',
      interaction: stmt.interaction,
      scoring: stmt.scoring,
      notes: stmt.notes ?? '',
      tutorial: stmt.tutorial ?? '',
      showInReview: stmt.showInReview,
      showCautionsAndGrammaticalFixes: stmt.showCautionsAndGrammaticalFixes,
    };
    normalizedStatements[lang] = cleanStmt;

    const metaJson: Record<string, unknown> = {
      lang,
      encoding: cleanStmt.encoding,
      name: cleanStmt.name,
    };
    if (cleanStmt.showInReview !== undefined) metaJson.showInReview = cleanStmt.showInReview;
    if (cleanStmt.showCautionsAndGrammaticalFixes !== undefined) {
      metaJson.showCautionsAndGrammaticalFixes = cleanStmt.showCautionsAndGrammaticalFixes;
    }
    writeTextFile(path.join(stmtDir, 'statement.json'), JSON.stringify(metaJson, null, 2) + '\n');
    writeTextFile(path.join(stmtDir, 'legend.tex'), cleanStmt.legend);
    writeTextFile(path.join(stmtDir, 'input.tex'), cleanStmt.input);
    writeTextFile(path.join(stmtDir, 'output.tex'), cleanStmt.output);
    writeTextFile(path.join(stmtDir, 'notes.tex'), cleanStmt.notes);
    writeTextFile(path.join(stmtDir, 'tutorial.tex'), cleanStmt.tutorial);

    const interactionPath = path.join(stmtDir, 'interaction.tex');
    if (cleanStmt.interaction !== undefined) {
      writeTextFile(interactionPath, cleanStmt.interaction);
    } else if (fs.existsSync(interactionPath)) {
      fs.rmSync(interactionPath, { force: true });
    }

    const scoringPath = path.join(stmtDir, 'scoring.tex');
    if (cleanStmt.scoring !== undefined) {
      writeTextFile(scoringPath, cleanStmt.scoring);
    } else if (fs.existsSync(scoringPath)) {
      fs.rmSync(scoringPath, { force: true });
    }
  }

  // 3. Problem files (source / resource / aux)
  const manifestFiles: NonNullable<ManifestData['files']> = {
    source: [],
    resource: [],
    aux: [],
  };
  const fileCategories: ProblemFileType[] = ['source', 'resource', 'aux'];
  for (const cat of fileCategories) {
    const list = project.files?.[cat] ?? [];
    for (const entry of list) {
      const safeName = assertSafeFilename(entry.name);
      const relPath = `files/${cat}/${safeName}`;
      const absPath = path.join(rootDir, 'files', cat, safeName);
      if (entry.content !== undefined && !entry.isBinary) {
        writeTextFile(absPath, entry.content);
      }
      manifestFiles[cat]!.push({
        name: safeName,
        type: cat,
        sourceType: entry.sourceType,
        isBinary: entry.isBinary,
        relativePath: relPath,
        resourceAdvancedProperties: entry.resourceAdvancedProperties,
      });
    }
  }

  // 4. Solutions
  const manifestSolutions: NonNullable<ManifestData['solutions']> = [];
  for (const sol of project.solutions ?? []) {
    const safeName = assertSafeFilename(sol.name);
    const relPath = `solutions/${safeName}`;
    const absPath = path.join(rootDir, 'solutions', safeName);
    if (sol.content !== undefined) {
      writeTextFile(absPath, sol.content);
    }
    manifestSolutions.push({
      name: safeName,
      tag: sol.tag,
      sourceType: sol.sourceType,
      relativePath: relPath,
      extraTags: sol.extraTags,
    });
  }

  // 5. Generator script
  writeTextFile(path.join(rootDir, 'script.txt'), project.script ?? '');

  // 6. Tests
  const manifestTests: NonNullable<ManifestData['tests']> = [];
  for (const test of project.tests ?? []) {
    const testEntry: Omit<WorkspaceTestEntry, 'input' | 'answer'> & {
      inputFile?: string;
      answerFile?: string;
    } = {
      index: test.index,
      testset: test.testset,
      manual: test.manual,
      scriptLine: test.scriptLine,
      description: test.description,
      useInStatements: test.useInStatements,
      inputForStatement: test.inputForStatement,
      outputForStatement: test.outputForStatement,
      interactionLogForStatement: test.interactionLogForStatement,
      verifyInputOutputForStatements: test.verifyInputOutputForStatements,
      group: test.group,
      points: test.points,
    };
    if (test.input !== undefined && (test.manual || test.useInStatements)) {
      const fileName = `${padTestIndex(test.index)}.in`;
      writeTextFile(path.join(rootDir, 'tests', fileName), test.input);
      testEntry.inputFile = `tests/${fileName}`;
    }
    if (test.answer !== undefined) {
      const ansFileName = `${padTestIndex(test.index)}.ans`;
      writeTextFile(path.join(rootDir, 'tests', ansFileName), test.answer);
      testEntry.answerFile = `tests/${ansFileName}`;
    }
    manifestTests.push(testEntry);
  }

  // 7. Scan resources directory
  const resources = listResourcesInDir(rootDir);

  // 8. Write manifest (preserve existing yaml/json format unless overridden)
  const existing = findManifestPath(rootDir);
  const format: WorkspaceManifestFormat = options.format ?? existing?.format ?? 'json';
  const manifestFile = format === 'yaml' ? 'problem.yaml' : 'problem.json';
  const manifestData: ManifestData = {
    schemaVersion: 1,
    problemId: project.problemId,
    name: project.name,
    testset: project.testset || 'tests',
    info: project.info,
    note: project.note,
    tags: project.tags ?? [],
    checker: project.checker,
    validator: project.validator,
    interactor: project.interactor,
    groupsEnabled: project.groupsEnabled,
    pointsEnabled: project.pointsEnabled,
    treatPointsFromCheckerAsPercent: project.treatPointsFromCheckerAsPercent,
    files: manifestFiles,
    solutions: manifestSolutions,
    tests: manifestTests,
    testGroups: project.testGroups ?? [],
    validatorTests: project.validatorTests ?? [],
    checkerTests: project.checkerTests ?? [],
  };

  const serialized =
    format === 'yaml'
      ? yaml.dump(manifestData, { noRefs: true, lineWidth: 120 })
      : JSON.stringify(manifestData, null, 2) + '\n';
  writeTextFile(path.join(rootDir, manifestFile), serialized);

  return {
    ...project,
    schemaVersion: 1,
    testset: project.testset || 'tests',
    statements: normalizedStatements,
    resources,
  };
}

function listResourcesInDir(rootDir: string): WorkspaceResource[] {
  const resDir = path.join(rootDir, 'resources');
  if (!fs.existsSync(resDir)) return [];
  const names = fs.readdirSync(resDir).sort();
  const out: WorkspaceResource[] = [];
  for (const name of names) {
    const full = path.join(resDir, name);
    const stat = fs.statSync(full);
    if (stat.isFile()) {
      out.push({
        name,
        size: stat.size,
        relativePath: `resources/${name}`,
      });
    }
  }
  return out;
}

/**
 * Safely saves a binary or text statement resource into `<dir>/resources/<name>`.
 */
export async function saveWorkspaceResourceFile(
  dir: string,
  name: string,
  data: Uint8Array | Buffer,
): Promise<WorkspaceResource & { path: string }> {
  const rootDir = path.resolve(dir);
  const safeName = assertSafeFilename(name);
  const resDir = path.join(rootDir, 'resources');
  fs.mkdirSync(resDir, { recursive: true });
  const targetPath = path.join(resDir, safeName);
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  fs.writeFileSync(targetPath, buf);
  return {
    name: safeName,
    size: buf.length,
    relativePath: `resources/${safeName}`,
    path: targetPath,
  };
}

/**
 * Loads a local problem workspace (`problem.json` or `problem.yaml`/`problem.yml`) and all
 * its statements, files, solutions, script, tests, metadata, and resources from disk.
 */
export async function loadProblemWorkspace(dir: string): Promise<ProblemWorkspace> {
  const rootDir = path.resolve(dir);
  const found = findManifestPath(rootDir);
  if (!found) {
    throw new Error(`No problem.json or problem.yaml found in "${rootDir}"`);
  }

  const rawManifest = fs.readFileSync(found.filePath, 'utf8');
  const parsed = (
    found.format === 'yaml' ? yaml.load(rawManifest) : JSON.parse(rawManifest)
  ) as ManifestData;

  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`Invalid problem manifest in "${found.filePath}"`);
  }

  const generalDescription = readTextIfExists(path.join(rootDir, 'meta', 'description.txt')) ?? '';
  const generalTutorial = readTextIfExists(path.join(rootDir, 'meta', 'tutorial.txt')) ?? '';
  const script = readTextIfExists(path.join(rootDir, 'script.txt')) ?? '';

  // Load statements
  const statements: Record<string, WorkspaceStatement> = {};
  const stmtRoot = path.join(rootDir, 'statements');
  if (fs.existsSync(stmtRoot)) {
    for (const langDirName of fs.readdirSync(stmtRoot).sort()) {
      const langDir = path.join(stmtRoot, langDirName);
      if (!fs.statSync(langDir).isDirectory()) continue;

      let meta: Partial<WorkspaceStatement> = {};
      const metaRaw = readTextIfExists(path.join(langDir, 'statement.json'));
      if (metaRaw) {
        try {
          meta = JSON.parse(metaRaw) as Partial<WorkspaceStatement>;
        } catch {
          meta = {};
        }
      }

      const lang = normalizePolygonLang(meta.lang || langDirName);
      statements[lang] = {
        lang,
        encoding: meta.encoding || 'UTF-8',
        name: meta.name ?? '',
        legend: readTextIfExists(path.join(langDir, 'legend.tex')) ?? '',
        input: readTextIfExists(path.join(langDir, 'input.tex')) ?? '',
        output: readTextIfExists(path.join(langDir, 'output.tex')) ?? '',
        interaction: readTextIfExists(path.join(langDir, 'interaction.tex')),
        scoring: readTextIfExists(path.join(langDir, 'scoring.tex')),
        notes: readTextIfExists(path.join(langDir, 'notes.tex')) ?? '',
        tutorial: readTextIfExists(path.join(langDir, 'tutorial.tex')) ?? '',
        showInReview: meta.showInReview,
        showCautionsAndGrammaticalFixes: meta.showCautionsAndGrammaticalFixes,
      };
    }
  }

  // Load files
  const files: ProblemWorkspace['files'] = {
    source: [],
    resource: [],
    aux: [],
  };
  for (const cat of ['source', 'resource', 'aux'] as const) {
    const manifestList = parsed.files?.[cat] ?? [];
    const seen = new Set<string>();
    for (const entry of manifestList) {
      const safeName = assertSafeFilename(entry.name);
      seen.add(safeName);
      const absPath = path.join(rootDir, 'files', cat, safeName);
      let content: string | undefined;
      let isBinary = entry.isBinary;
      if (fs.existsSync(absPath)) {
        const buf = fs.readFileSync(absPath);
        if (isBinary || isLikelyBinaryBuffer(buf)) {
          isBinary = true;
        } else {
          content = buf.toString('utf8');
        }
      }
      files[cat].push({
        ...entry,
        name: safeName,
        type: cat,
        content,
        isBinary,
        relativePath: `files/${cat}/${safeName}`,
      });
    }

    // Also include untracked files physically present in files/<cat>/
    const catDir = path.join(rootDir, 'files', cat);
    if (fs.existsSync(catDir)) {
      for (const diskName of fs.readdirSync(catDir).sort()) {
        if (seen.has(diskName)) continue;
        const absPath = path.join(catDir, diskName);
        if (!fs.statSync(absPath).isFile()) continue;
        const buf = fs.readFileSync(absPath);
        const binary = isLikelyBinaryBuffer(buf);
        files[cat].push({
          name: diskName,
          type: cat,
          isBinary: binary,
          content: binary ? undefined : buf.toString('utf8'),
          relativePath: `files/${cat}/${diskName}`,
        });
      }
    }
  }

  // Load solutions
  const solutions: WorkspaceSolutionEntry[] = [];
  const seenSolutions = new Set<string>();
  for (const sol of parsed.solutions ?? []) {
    const safeName = assertSafeFilename(sol.name);
    seenSolutions.add(safeName);
    const absPath = path.join(rootDir, 'solutions', safeName);
    const content = readTextIfExists(absPath);
    solutions.push({
      ...sol,
      name: safeName,
      content,
      relativePath: `solutions/${safeName}`,
    });
  }
  const solDir = path.join(rootDir, 'solutions');
  if (fs.existsSync(solDir)) {
    for (const diskName of fs.readdirSync(solDir).sort()) {
      if (seenSolutions.has(diskName)) continue;
      const absPath = path.join(solDir, diskName);
      if (!fs.statSync(absPath).isFile()) continue;
      solutions.push({
        name: diskName,
        tag: 'OK',
        content: fs.readFileSync(absPath, 'utf8'),
        relativePath: `solutions/${diskName}`,
      });
    }
  }

  // Load tests
  const tests: WorkspaceTestEntry[] = [];
  for (const rawTest of parsed.tests ?? []) {
    let input = rawTest.input;
    if (input === undefined && (rawTest.manual || rawTest.inputFile || rawTest.useInStatements)) {
      const candidatePath = rawTest.inputFile
        ? path.join(rootDir, rawTest.inputFile)
        : path.join(rootDir, 'tests', `${padTestIndex(rawTest.index)}.in`);
      input = readTextIfExists(candidatePath);
    }
    let answer = rawTest.answer;
    if (answer === undefined) {
      const answerPath = rawTest.answerFile
        ? path.join(rootDir, rawTest.answerFile)
        : path.join(rootDir, 'tests', `${padTestIndex(rawTest.index)}.ans`);
      answer = readTextIfExists(answerPath);
    }
    const { inputFile: _ignoredInput, answerFile: _ignoredAnswer, ...rest } = rawTest;
    tests.push({
      ...rest,
      input,
      answer,
    });
  }

  return {
    schemaVersion: 1,
    problemId: parsed.problemId,
    name: parsed.name ?? path.basename(rootDir),
    testset: parsed.testset || 'tests',
    info: parsed.info ?? {
      inputFile: 'stdin',
      outputFile: 'stdout',
      interactive: false,
      timeLimit: 1000,
      memoryLimit: 256,
    },
    note: parsed.note,
    tags: parsed.tags ?? [],
    generalDescription,
    generalTutorial,
    checker: parsed.checker,
    validator: parsed.validator,
    interactor: parsed.interactor,
    groupsEnabled: parsed.groupsEnabled,
    pointsEnabled: parsed.pointsEnabled,
    treatPointsFromCheckerAsPercent: parsed.treatPointsFromCheckerAsPercent,
    statements,
    resources: listResourcesInDir(rootDir),
    files,
    solutions,
    script,
    tests,
    testGroups: parsed.testGroups ?? [],
    validatorTests: parsed.validatorTests ?? [],
    checkerTests: parsed.checkerTests ?? [],
  };
}

async function optionalCall<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

/**
 * Pulls a complete problem from Codeforces Polygon into a local workspace directory.
 */
export async function pullProblemFromPolygon(
  client: PolygonClient,
  problemId: number,
  dir: string,
  options: PullWorkspaceOptions = {},
): Promise<ProblemWorkspace> {
  const rootDir = path.resolve(dir);
  const testset = options.testset?.trim() || 'tests';
  const pin = options.pin;
  const includeTests = options.includeTests ?? true;
  const includeResources = options.includeResources ?? true;
  const includeFiles = options.includeFiles ?? true;
  const includeSolutions = options.includeSolutions ?? true;
  const includeJudgeTests = options.includeJudgeTests ?? true;

  fs.mkdirSync(rootDir, { recursive: true });

  const info = await client.problemInfo({ problemId, pin });
  const [
    problemList,
    note,
    tags,
    generalDescription,
    generalTutorial,
    statementsMap,
    checker,
    validator,
    interactor,
  ] = await Promise.all([
    optionalCall(() => client.problemsList({ id: problemId }), []),
    optionalCall(() => client.problemNote({ problemId, pin }), undefined),
    optionalCall(() => client.problemViewTags({ problemId, pin }), []),
    optionalCall(() => client.problemViewGeneralDescription({ problemId, pin }), ''),
    optionalCall(() => client.problemViewGeneralTutorial({ problemId, pin }), ''),
    optionalCall(() => client.problemStatements({ problemId, pin }), {}),
    optionalCall(() => client.problemChecker({ problemId, pin }), ''),
    optionalCall(() => client.problemValidator({ problemId, pin }), ''),
    optionalCall(() => client.problemInteractor({ problemId, pin }), ''),
  ]);

  const problemMeta = problemList.find((p) => p.id === problemId);

  // Convert statements
  const statements: Record<string, WorkspaceStatement> = {};
  for (const [lang, stmt] of Object.entries(statementsMap)) {
    const normLang = normalizePolygonLang(lang);
    statements[normLang] = {
      lang: normLang,
      encoding: stmt.encoding || 'UTF-8',
      name: stmt.name ?? '',
      legend: stmt.legend ?? '',
      input: stmt.input ?? '',
      output: stmt.output ?? '',
      interaction: stmt.interaction,
      scoring: stmt.scoring,
      notes: stmt.notes ?? '',
      tutorial: stmt.tutorial ?? '',
      showInReview: stmt.showInReview,
      showCautionsAndGrammaticalFixes: stmt.showCautionsAndGrammaticalFixes,
    };
  }

  // Pull statement resources
  if (includeResources) {
    const remoteResources = await optionalCall(
      () => client.problemStatementResources({ problemId, pin }),
      [],
    );
    for (const res of remoteResources) {
      try {
        const safeName = assertSafeFilename(res.name);
        const downloaded = await client.problemViewStatementResource({
          problemId,
          name: safeName,
          pin,
        });
        await saveWorkspaceResourceFile(rootDir, safeName, downloaded.data);
      } catch {
        // Ignore individual resource download failures so rest of pull succeeds
      }
    }
  }

  // Pull problem files
  const files: ProblemWorkspace['files'] = { source: [], resource: [], aux: [] };
  if (includeFiles) {
    const remoteFiles = await optionalCall(
      () => client.problemFiles({ problemId, pin }),
      { resourceFiles: [], sourceFiles: [], auxFiles: [] },
    );
    const pairs: Array<[ProblemFileType, typeof remoteFiles.sourceFiles]> = [
      ['source', remoteFiles.sourceFiles ?? []],
      ['resource', remoteFiles.resourceFiles ?? []],
      ['aux', remoteFiles.auxFiles ?? []],
    ];
    for (const [type, list] of pairs) {
      for (const fileMeta of list) {
        const safeName = assertSafeFilename(fileMeta.name);
        const downloaded = await optionalCall(
          () => client.problemViewFileBinary({ problemId, type, name: safeName, pin }),
          null,
        );
        let content: string | undefined;
        let isBinary = false;
        if (downloaded) {
          const absPath = path.join(rootDir, 'files', type, safeName);
          fs.mkdirSync(path.dirname(absPath), { recursive: true });
          fs.writeFileSync(absPath, downloaded.data);
          isBinary = isLikelyBinaryBuffer(downloaded.data);
          if (!isBinary) {
            content = downloaded.data.toString('utf8');
          }
        }
        files[type].push({
          name: safeName,
          type,
          sourceType: fileMeta.sourceType,
          content,
          isBinary,
          relativePath: `files/${type}/${safeName}`,
          resourceAdvancedProperties: fileMeta.resourceAdvancedProperties,
        });
      }
    }
  }

  // Pull solutions
  const solutions: WorkspaceSolutionEntry[] = [];
  if (includeSolutions) {
    const remoteSolutions = await optionalCall(() => client.problemSolutions({ problemId, pin }), []);
    for (const sol of remoteSolutions) {
      const safeName = assertSafeFilename(sol.name);
      const content = await optionalCall(
        () => client.problemViewSolution({ problemId, name: safeName, pin }),
        undefined,
      );
      solutions.push({
        name: safeName,
        tag: sol.tag,
        sourceType: sol.sourceType,
        content,
        relativePath: `solutions/${safeName}`,
      });
    }
  }

  // Pull script, tests, test groups
  const script = await optionalCall(() => client.problemScript({ problemId, testset, pin }), '');

  const tests: WorkspaceTestEntry[] = [];
  let pointsEnabled = false;
  if (includeTests) {
    const remoteTests = await optionalCall(
      () => client.problemTests({ problemId, testset, pin }),
      [],
    );
    for (const t of remoteTests) {
      if (t.points !== undefined) pointsEnabled = true;
      let input = t.input;
      if (t.manual && input === undefined && t.inputBase64) {
        input = Buffer.from(t.inputBase64, 'base64').toString('utf8');
      }
      let answer: string | undefined;
      if (t.useInStatements) {
        const [fetchedInput, fetchedAnswer] = await Promise.all([
          !input
            ? optionalCall(
                () => client.problemTestInput({ problemId, testset, testIndex: t.index, pin }),
                undefined,
              )
            : Promise.resolve(undefined),
          optionalCall(
            () => client.problemTestAnswer({ problemId, testset, testIndex: t.index, pin }),
            undefined,
          ),
        ]);
        if (!input && fetchedInput !== undefined) {
          input = fetchedInput;
        }
        answer = fetchedAnswer;
      }
      tests.push({
        index: t.index,
        testset,
        manual: t.manual,
        input,
        answer,
        scriptLine: t.scriptLine,
        description: t.description,
        useInStatements: t.useInStatements,
        inputForStatement: t.inputForStatement,
        outputForStatement: t.outputForStatement,
        interactionLogForStatement: t.interactionLogForStatement,
        verifyInputOutputForStatements: t.verifyInputOutputForStatements,
        group: t.group,
        points: t.points,
      });
    }
  }

  let groupsEnabled = false;
  const testGroups: WorkspaceTestGroupEntry[] = [];
  try {
    const remoteGroups = await client.problemViewTestGroup({ problemId, testset, pin });
    if (Array.isArray(remoteGroups)) {
      groupsEnabled = remoteGroups.length > 0;
      for (const g of remoteGroups) {
        testGroups.push({
          testset,
          name: g.name,
          pointsPolicy: g.pointsPolicy,
          feedbackPolicy: g.feedbackPolicy,
          dependencies: g.dependencies,
        });
      }
    }
  } catch {
    groupsEnabled = false;
  }

  // Pull validator & checker tests
  let validatorTests: WorkspaceValidatorTestEntry[] = [];
  let checkerTests: WorkspaceCheckerTestEntry[] = [];
  if (includeJudgeTests) {
    const remoteValTests = await optionalCall(
      () => client.problemValidatorTests({ problemId, pin }),
      [],
    );
    validatorTests = remoteValTests.map((vt) => ({
      index: vt.index,
      input: vt.input,
      expectedVerdict: vt.expectedVerdict,
      testset: vt.testset,
      group: vt.group,
    }));

    const remoteChkTests = await optionalCall(
      () => client.problemCheckerTests({ problemId, pin }),
      [],
    );
    checkerTests = remoteChkTests.map((ct) => ({
      index: ct.index,
      input: ct.input,
      output: ct.output,
      answer: ct.answer,
      expectedVerdict: ct.expectedVerdict,
    }));
  }

  const firstStatementName = Object.values(statements).find((s) => s.name)?.name;
  const project: ProblemWorkspace = {
    schemaVersion: 1,
    problemId,
    name: problemMeta?.name || firstStatementName || `problem-${problemId}`,
    testset,
    info,
    note,
    tags,
    generalDescription,
    generalTutorial,
    checker: checker || undefined,
    validator: validator || undefined,
    interactor: interactor || undefined,
    groupsEnabled,
    pointsEnabled,
    statements,
    resources: listResourcesInDir(rootDir),
    files,
    solutions,
    script,
    tests,
    testGroups,
    validatorTests,
    checkerTests,
  };

  return saveProblemWorkspace(rootDir, project, { format: options.format });
}

/**
 * Pushes a local problem workspace (selected sections & statement languages) to Polygon
 * in dependency-safe order and returns a structured PushStepResult[] log.
 */
export async function pushProblemToPolygon(
  client: PolygonClient,
  problemId: number,
  dirOrProject: string | ProblemWorkspace,
  options: PushWorkspaceOptions = {},
): Promise<PushWorkspaceResult> {
  const workspaceDir =
    typeof dirOrProject === 'string'
      ? path.resolve(dirOrProject)
      : options.workspaceDir
        ? path.resolve(options.workspaceDir)
        : undefined;

  const project =
    typeof dirOrProject === 'string' ? await loadProblemWorkspace(dirOrProject) : dirOrProject;

  const testset = options.testset?.trim() || project.testset || 'tests';
  const pin = options.pin;

  const defaultSections: PushSection[] = [
    'info',
    'meta',
    'files',
    'judge',
    'solutions',
    'groups',
    'script',
    'tests',
    'resources',
    'statements',
  ];
  const requestedSections = new Set<string>(
    options.sections && options.sections.length > 0 ? options.sections : defaultSections,
  );
  if (options.commit) {
    requestedSections.add('commit');
  }

  const languageFilter =
    options.languages && options.languages.length > 0
      ? new Set(options.languages.map(normalizePolygonLang))
      : null;

  const steps: PushStepResult[] = [];
  let aborted = false;
  let commitResult: CommitResult | undefined;

  const runStep = async (
    section: PushSection,
    action: string,
    target: string | undefined,
    fn: () => Promise<string | void>,
  ): Promise<void> => {
    if (aborted) return;
    try {
      const msg = await fn();
      steps.push({
        section,
        action,
        target,
        status: 'ok',
        message: msg || undefined,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      steps.push({
        section,
        action,
        target,
        status: 'error',
        message,
      });
      if (options.stopOnError) {
        aborted = true;
      }
    }
  };

  // 1. General Info
  if (requestedSections.has('info')) {
    await runStep('info', 'problem.updateInfo', undefined, async () => {
      await client.problemUpdateInfo({
        problemId,
        inputFile: project.info.inputFile,
        outputFile: project.info.outputFile,
        interactive: project.info.interactive,
        useInteractionLogInExampleTests: project.info.interactive
          ? project.info.useInteractionLogInExampleTests
          : undefined,
        wellFormed: project.info.wellFormed,
        skipDuplicatedTestsValidation: project.info.skipDuplicatedTestsValidation,
        runTwice: project.info.runTwice,
        interactiveSecondRun: project.info.interactive
          ? project.info.interactiveSecondRun
          : undefined,
        timeLimit: project.info.timeLimit,
        memoryLimit: project.info.memoryLimit,
        pin,
      });
    });
  }

  // 2. Metadata (Description, Tutorial, Tags, Note)
  if (requestedSections.has('meta')) {
    await runStep('meta', 'problem.saveGeneralDescription', undefined, async () => {
      await client.problemSaveGeneralDescription({
        problemId,
        description: project.generalDescription ?? '',
        pin,
      });
    });
    await runStep('meta', 'problem.saveGeneralTutorial', undefined, async () => {
      await client.problemSaveGeneralTutorial({
        problemId,
        tutorial: project.generalTutorial ?? '',
        pin,
      });
    });
    if (project.tags && project.tags.length > 0) {
      await runStep('meta', 'problem.saveTags', project.tags.join(','), async () => {
        await client.problemSaveTags({
          problemId,
          tags: project.tags,
          pin,
        });
      });
    }
    if (project.note !== undefined) {
      await runStep('meta', 'problem.saveNote', undefined, async () => {
        await client.problemSaveNote({
          problemId,
          note: project.note ?? '',
          pin,
        });
      });
    }
  }

  // 3. Files (must precede judge & script so checkers/validators/generators exist on Polygon)
  if (requestedSections.has('files')) {
    for (const cat of ['source', 'resource', 'aux'] as const) {
      for (const entry of project.files?.[cat] ?? []) {
        await runStep('files', 'problem.saveFile', `${cat}/${entry.name}`, async () => {
          let payload: string | Buffer | undefined = entry.content;
          if (payload === undefined && workspaceDir) {
            const absPath = path.join(workspaceDir, 'files', cat, assertSafeFilename(entry.name));
            if (fs.existsSync(absPath)) {
              const buf = fs.readFileSync(absPath);
              payload = entry.isBinary || isLikelyBinaryBuffer(buf) ? buf : buf.toString('utf8');
            }
          }
          if (payload === undefined) {
            throw new Error(`File content missing for ${cat}/${entry.name}`);
          }
          await client.problemSaveFile({
            problemId,
            type: cat,
            name: entry.name,
            file: payload,
            sourceType: entry.sourceType,
            forTypes: entry.resourceAdvancedProperties?.forTypes,
            stages: entry.resourceAdvancedProperties?.stages,
            assets: entry.resourceAdvancedProperties?.assets,
            pin,
          });
        });
      }
    }
  }

  // 4. Judge (Checker, Validator, Interactor, ValidatorTests, CheckerTests)
  if (requestedSections.has('judge')) {
    if (project.checker) {
      await runStep('judge', 'problem.setChecker', project.checker, async () => {
        await client.problemSetChecker({ problemId, checker: project.checker!, pin });
      });
    }
    if (project.validator) {
      await runStep('judge', 'problem.setValidator', project.validator, async () => {
        await client.problemSetValidator({ problemId, validator: project.validator!, pin });
      });
    }
    if (project.interactor) {
      await runStep('judge', 'problem.setInteractor', project.interactor, async () => {
        await client.problemSetInteractor({ problemId, interactor: project.interactor!, pin });
      });
    }
    for (const vt of project.validatorTests ?? []) {
      await runStep('judge', 'problem.saveValidatorTest', `#${vt.index}`, async () => {
        await client.problemSaveValidatorTest({
          problemId,
          testIndex: vt.index,
          testInput: vt.input,
          testVerdict: vt.expectedVerdict,
          testset: vt.testset,
          testGroup: vt.group,
          pin,
        });
      });
    }
    for (const ct of project.checkerTests ?? []) {
      await runStep('judge', 'problem.saveCheckerTest', `#${ct.index}`, async () => {
        await client.problemSaveCheckerTest({
          problemId,
          testIndex: ct.index,
          testInput: ct.input,
          testOutput: ct.output,
          testAnswer: ct.answer,
          testVerdict: ct.expectedVerdict,
          pin,
        });
      });
    }
  }

  // 5. Solutions
  if (requestedSections.has('solutions')) {
    for (const sol of project.solutions ?? []) {
      await runStep('solutions', 'problem.saveSolution', sol.name, async () => {
        let content = sol.content;
        if (content === undefined && workspaceDir) {
          content = readTextIfExists(
            path.join(workspaceDir, 'solutions', assertSafeFilename(sol.name)),
          );
        }
        await client.problemSaveSolution({
          problemId,
          name: sol.name,
          file: content,
          sourceType: sol.sourceType,
          tag: sol.tag,
          pin,
        });
      });
      for (const extra of sol.extraTags ?? []) {
        await runStep(
          'solutions',
          'problem.editSolutionExtraTags',
          `${sol.name}:${extra.testset ?? extra.testGroup}`,
          async () => {
            await client.problemEditSolutionExtraTags({
              problemId,
              remove: false,
              name: sol.name,
              testset: extra.testset,
              testGroup: extra.testGroup,
              tag: extra.tag,
              pin,
            });
          },
        );
      }
    }
  }

  // 6. Enable groups & points BEFORE saving tests that reference groups/points
  if (requestedSections.has('groups')) {
    if (project.groupsEnabled !== undefined) {
      await runStep('groups', 'problem.enableGroups', testset, async () => {
        await client.problemEnableGroups({
          problemId,
          testset,
          enable: Boolean(project.groupsEnabled),
          pin,
        });
      });
    }
    if (project.pointsEnabled !== undefined) {
      await runStep('groups', 'problem.enablePoints', undefined, async () => {
        await client.problemEnablePoints({
          problemId,
          enable: Boolean(project.pointsEnabled),
          pin,
        });
      });
    }
    if (project.treatPointsFromCheckerAsPercent !== undefined && project.pointsEnabled) {
      await runStep(
        'groups',
        'problem.enableTreatPointsFromCheckerAsPercent',
        undefined,
        async () => {
          await client.problemEnableTreatPointsFromCheckerAsPercent({
            problemId,
            enable: Boolean(project.treatPointsFromCheckerAsPercent),
            pin,
          });
        },
      );
    }
  }

  // 7. Generator Script
  if (requestedSections.has('script') && project.script && project.script.trim().length > 0) {
    await runStep('script', 'problem.saveScript', testset, async () => {
      await client.problemSaveScript({
        problemId,
        testset,
        source: project.script,
        pin,
      });
    });
  }

  // 8. Tests
  if (requestedSections.has('tests')) {
    for (const test of project.tests ?? []) {
      const testTestset = test.testset || testset;
      if (test.manual && test.input === undefined) {
        steps.push({
          section: 'tests',
          action: 'problem.saveTest',
          target: `${testTestset}#${test.index}`,
          status: 'skipped',
          message: 'Manual test has no input data',
        });
        continue;
      }
      await runStep('tests', 'problem.saveTest', `${testTestset}#${test.index}`, async () => {
        await client.problemSaveTest({
          problemId,
          testset: testTestset,
          testIndex: test.index,
          testInput: test.manual ? test.input : undefined,
          testGroup: project.groupsEnabled ? test.group : undefined,
          testPoints: project.pointsEnabled ? test.points : undefined,
          testDescription: test.description,
          testUseInStatements: test.useInStatements,
          testInputForStatements: test.inputForStatement,
          testOutputForStatements: test.outputForStatement,
          testInteractionLogForStatements: test.interactionLogForStatement,
          verifyInputOutputForStatements: test.verifyInputOutputForStatements,
          pin,
        });
      });
    }
  }

  // 9. Save Test Group policies (after tests referencing those groups exist)
  if (requestedSections.has('groups') && project.groupsEnabled) {
    for (const group of project.testGroups ?? []) {
      const groupTestset = group.testset || testset;
      await runStep('groups', 'problem.saveTestGroup', `${groupTestset}/${group.name}`, async () => {
        await client.problemSaveTestGroup({
          problemId,
          testset: groupTestset,
          group: group.name,
          pointsPolicy: group.pointsPolicy,
          feedbackPolicy: group.feedbackPolicy,
          dependencies: group.dependencies,
          pin,
        });
      });
    }
  }

  // 10. Statement Resources (binary upload from <dir>/resources/)
  if (requestedSections.has('resources') && workspaceDir) {
    const diskResources = listResourcesInDir(workspaceDir);
    for (const res of diskResources) {
      await runStep('resources', 'problem.saveStatementResource', res.name, async () => {
        const absPath = path.join(workspaceDir, 'resources', assertSafeFilename(res.name));
        const bytes = fs.readFileSync(absPath);
        await client.problemSaveStatementResource({
          problemId,
          name: res.name,
          file: bytes,
          pin,
        });
      });
    }
  }

  // 11. Statements (multi-language UTF-8)
  if (requestedSections.has('statements')) {
    for (const [rawLang, stmt] of Object.entries(project.statements ?? {})) {
      const lang = normalizePolygonLang(stmt.lang || rawLang);
      if (languageFilter && !languageFilter.has(lang)) {
        continue;
      }
      await runStep('statements', 'problem.saveStatement', lang, async () => {
        await client.problemSaveStatement({
          problemId,
          lang,
          encoding: stmt.encoding || 'UTF-8',
          name: stmt.name,
          legend: stmt.legend,
          input: stmt.input,
          output: stmt.output,
          scoring: stmt.scoring,
          interaction: project.info.interactive ? stmt.interaction : undefined,
          notes: stmt.notes,
          tutorial: stmt.tutorial,
          showInReview: stmt.showInReview,
          showCautionsAndGrammaticalFixes: stmt.showCautionsAndGrammaticalFixes,
          pin,
        });
      });
    }
  }

  // 12. Commit Changes (optional)
  if (requestedSections.has('commit')) {
    await runStep('commit', 'problem.commitChanges', undefined, async () => {
      commitResult = await client.problemCommitChanges({
        problemId,
        minorChanges: options.minorChanges,
        message: options.commitMessage,
        pin,
      });
      return commitResult.message;
    });
  }

  const ok = !steps.some((s) => s.status === 'error');
  return {
    ok,
    problemId,
    steps,
    commitResult,
  };
}
