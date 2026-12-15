import type { PolygonResponseType, SolutionTag } from './types.js';

export type PolygonApiCategory =
  | 'problems'
  | 'contest'
  | 'access'
  | 'info'
  | 'vcs'
  | 'statements'
  | 'judge'
  | 'files'
  | 'solutions'
  | 'tests'
  | 'groups'
  | 'materials'
  | 'packages'
  | 'invocations'
  | 'issues'
  | 'stresses';

export type PolygonAccessLevel = 'AUTH' | 'READ' | 'WRITE' | 'OWNER' | 'REVIEWER';

export type PolygonParamType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'enum'
  | 'text'
  | 'file'
  | 'json'
  | 'string[]';

export interface PolygonApiParamSpec {
  name: string;
  type: PolygonParamType;
  required: boolean;
  description: string;
  enumValues?: readonly string[];
  defaultValue?: string | number | boolean;
  multiline?: boolean;
  acceptsBinary?: boolean;
}

export interface PolygonApiMethodSpec {
  name: string;
  category: PolygonApiCategory;
  accessLevel: PolygonAccessLevel;
  translatorAllowed?: boolean;
  requiresProblemId: boolean;
  requiresContestId?: boolean;
  responseType: PolygonResponseType;
  description: string;
  returns: string;
  parameters: readonly PolygonApiParamSpec[];
}

export interface StandardCheckerSpec {
  name: string;
  description: string;
}

export interface SolutionTagSpec {
  code: SolutionTag;
  label: string;
  description: string;
}

export const STANDARD_CHECKERS: readonly StandardCheckerSpec[] = [
  { name: 'std::ncmp.cpp', description: 'Compare ordered sequences of signed 64-bit integers' },
  { name: 'std::wcmp.cpp', description: 'Compare sequences of tokens (words)' },
  { name: 'std::lcmp.cpp', description: 'Compare files as sequences of lines (ignoring trailing spaces)' },
  { name: 'std::fcmp.cpp', description: 'Compare files byte-by-byte as lines' },
  { name: 'std::hcmp.cpp', description: 'Compare two single huge signed integers' },
  { name: 'std::icmp.cpp', description: 'Compare two single signed 32-bit integers' },
  { name: 'std::yesno.cpp', description: 'Compare single YES/NO token (case-insensitive)' },
  { name: 'std::nyesno.cpp', description: 'Compare sequence of YES/NO tokens (case-insensitive)' },
  { name: 'std::rcmp4.cpp', description: 'Compare sequences of doubles (max abs/rel error 1e-4)' },
  { name: 'std::rcmp6.cpp', description: 'Compare sequences of doubles (max abs/rel error 1e-6)' },
  { name: 'std::rcmp9.cpp', description: 'Compare sequences of doubles (max abs/rel error 1e-9)' },
  { name: 'std::rncmp.cpp', description: 'Compare sequences of doubles (max abs error 1.5e-5)' },
  { name: 'std::dcmp.cpp', description: 'Compare two single doubles (max abs/rel error 1e-6)' },
  { name: 'std::acmp.cpp', description: 'Compare two single doubles (max abs error 1.5e-6)' },
  { name: 'std::uncmp.cpp', description: 'Compare unordered sequences of signed 64-bit integers' },
  { name: 'std::pointscmp.cpp', description: 'Compare points returned by solution' },
  { name: 'std::caseicmp.cpp', description: 'Multi-case single integer comparison' },
  { name: 'std::casencmp.cpp', description: 'Multi-case integer sequence comparison' },
  { name: 'std::casewcmp.cpp', description: 'Multi-case token sequence comparison' },
] as const;

export const SOLUTION_TAGS: readonly SolutionTagSpec[] = [
  { code: 'MA', label: 'Main Correct', description: 'Main correct solution' },
  { code: 'OK', label: 'Accepted', description: 'Correct solution' },
  { code: 'RJ', label: 'Incorrect', description: 'Rejected / any non-OK verdict' },
  { code: 'TL', label: 'Time Limit', description: 'Time limit exceeded' },
  { code: 'TO', label: 'TL or OK', description: 'Time limit exceeded or accepted' },
  { code: 'TM', label: 'TL or ML', description: 'Time limit exceeded or memory limit exceeded' },
  { code: 'WA', label: 'Wrong Answer', description: 'Wrong answer' },
  { code: 'PE', label: 'Presentation Error', description: 'Presentation error' },
  { code: 'ML', label: 'Memory Limit', description: 'Memory limit exceeded' },
  { code: 'RE', label: 'Runtime Error', description: 'Runtime error' },
  { code: 'NR', label: 'Do Not Run', description: 'Do not run during invocations/verification' },
] as const;

const PROBLEM_ID_PARAM: PolygonApiParamSpec = {
  name: 'problemId',
  type: 'number',
  required: true,
  description: 'Polygon problem ID',
};

const PIN_PARAM: PolygonApiParamSpec = {
  name: 'pin',
  type: 'string',
  required: false,
  description: 'Optional problem/contest PIN code if protected',
};

const SOLUTION_TAG_VALUES = ['MA', 'OK', 'RJ', 'TL', 'TO', 'TM', 'WA', 'PE', 'ML', 'NR', 'RE'] as const;
const SOLUTION_EXTRA_TAG_VALUES = ['OK', 'RJ', 'TL', 'TO', 'TM', 'WA', 'PE', 'ML', 'NR', 'RE'] as const;

export const POLYGON_API_CATEGORIES: readonly PolygonApiCategory[] = [
  'problems',
  'contest',
  'access',
  'info',
  'vcs',
  'statements',
  'judge',
  'files',
  'solutions',
  'tests',
  'groups',
  'materials',
  'packages',
  'invocations',
  'issues',
  'stresses',
] as const;

/**
 * Complete catalog of all 80 official Codeforces Polygon API methods.
 */
export const POLYGON_API_CATALOG: readonly PolygonApiMethodSpec[] = [
  // -------------------------------------------------------------------------
  // 1. Problems & Contests (3 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problems.list',
    category: 'problems',
    accessLevel: 'AUTH',
    requiresProblemId: false,
    responseType: 'json',
    description: 'Returns a list of problems available to the user matching optional search filters.',
    returns: 'Problem[]',
    parameters: [
      { name: 'showDeleted', type: 'boolean', required: false, defaultValue: false, description: 'Include deleted problems' },
      { name: 'id', type: 'number', required: false, description: 'Filter by problem ID' },
      { name: 'name', type: 'string', required: false, description: 'Filter by problem name' },
      { name: 'owner', type: 'string', required: false, description: 'Filter by problem owner handle' },
    ],
  },
  {
    name: 'problem.create',
    category: 'problems',
    accessLevel: 'AUTH',
    requiresProblemId: false,
    responseType: 'json',
    description: 'Creates a new empty problem in Polygon.',
    returns: 'Problem',
    parameters: [
      { name: 'name', type: 'string', required: true, description: 'Unique problem slug/name to create' },
    ],
  },
  {
    name: 'contest.problems',
    category: 'contest',
    accessLevel: 'READ',
    requiresProblemId: false,
    requiresContestId: true,
    responseType: 'json',
    description: 'Returns a map of contest problem indices (A, B, ...) to Problem objects.',
    returns: 'Record<string, Problem>',
    parameters: [
      { name: 'contestId', type: 'number', required: true, description: 'Polygon contest ID' },
      PIN_PARAM,
    ],
  },

  // -------------------------------------------------------------------------
  // 2. Access Control (2 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.accesses',
    category: 'access',
    accessLevel: 'WRITE',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns direct access-control entries (users and @groups) for the problem.',
    returns: 'ProblemAccess[]',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.setAccess',
    category: 'access',
    accessLevel: 'WRITE',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Idempotently grants, changes, or removes a user direct access entry immediately.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'login', type: 'string', required: true, description: 'Exact user login (user groups @name are not supported)' },
      { name: 'accessType', type: 'enum', required: true, enumValues: ['READ', 'WRITE', 'NONE'], description: 'Direct access level to assign (NONE removes direct access)' },
      PIN_PARAM,
    ],
  },

  // -------------------------------------------------------------------------
  // 3. Info & Metadata (10 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.info',
    category: 'info',
    accessLevel: 'READ',
    translatorAllowed: true,
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns general problem configuration (limits, I/O files, interactive, runTwice, etc.).',
    returns: 'ProblemInfo',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.updateInfo',
    category: 'info',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Updates general problem configuration in the working copy.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'inputFile', type: 'string', required: false, description: 'Input file name (e.g. stdin, 1..64 chars)' },
      { name: 'outputFile', type: 'string', required: false, description: 'Output file name (e.g. stdout, 1..64 chars)' },
      { name: 'interactive', type: 'boolean', required: false, description: 'Whether the problem is interactive' },
      { name: 'useInteractionLogInExampleTests', type: 'boolean', required: false, description: 'Use interaction log in example tests (interactive only)' },
      { name: 'wellFormed', type: 'boolean', required: false, description: 'Require tests to be well-formed' },
      { name: 'skipDuplicatedTestsValidation', type: 'boolean', required: false, description: 'Skip checking that tests are unique' },
      { name: 'runTwice', type: 'boolean', required: false, description: 'Run solutions twice on each test (two-stage / communication)' },
      { name: 'interactiveSecondRun', type: 'boolean', required: false, description: 'Second run is also interactive (requires interactive & runTwice)' },
      { name: 'timeLimit', type: 'number', required: false, description: 'Time limit in ms (250..15000, divisible by 50)' },
      { name: 'memoryLimit', type: 'number', required: false, description: 'Memory limit in MB (4..1024)' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.note',
    category: 'info',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns the problem-level user note.',
    returns: 'string',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.saveNote',
    category: 'info',
    accessLevel: 'WRITE',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Saves or clears the problem-level user note immediately (max 50 chars).',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'note', type: 'string', required: true, description: 'Problem note (0..50 chars; empty string clears note)' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.viewTags',
    category: 'info',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns the list of tags assigned to the problem.',
    returns: 'string[]',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.saveTags',
    category: 'info',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Replaces problem tags with a comma-separated list of tags.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'tags', type: 'string', required: true, description: 'Comma-separated problem tags (e.g. dp,graphs,greedy)' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.viewGeneralDescription',
    category: 'info',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns the problem general description.',
    returns: 'string',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.saveGeneralDescription',
    category: 'info',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Saves the problem general description (may be empty).',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'description', type: 'text', required: true, multiline: true, description: 'General description text' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.viewGeneralTutorial',
    category: 'info',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns the problem general tutorial.',
    returns: 'string',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.saveGeneralTutorial',
    category: 'info',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Saves the problem general tutorial (may be empty).',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'tutorial', type: 'text', required: true, multiline: true, description: 'General tutorial text' },
      PIN_PARAM,
    ],
  },

  // -------------------------------------------------------------------------
  // 4. VCS / Working Copy (3 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.updateWorkingCopy',
    category: 'vcs',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Updates the calling user working copy from the latest repository revision.',
    returns: 'void',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.discardWorkingCopy',
    category: 'vcs',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Discards the calling user working copy and deletes uncommitted local changes on Polygon.',
    returns: 'void',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.commitChanges',
    category: 'vcs',
    accessLevel: 'WRITE',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Commits working copy changes to the Polygon repository.',
    returns: 'CommitResult',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'minorChanges', type: 'boolean', required: false, defaultValue: false, description: 'If true, suppresses email notifications' },
      { name: 'message', type: 'string', required: false, description: 'Commit message' },
      PIN_PARAM,
    ],
  },

  // -------------------------------------------------------------------------
  // 5. Statements & Statement Resources (8 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.statements',
    category: 'statements',
    accessLevel: 'READ',
    translatorAllowed: true,
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns a map from language name to Statement object.',
    returns: 'Record<string, Statement>',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.renderStatements',
    category: 'statements',
    accessLevel: 'READ',
    translatorAllowed: true,
    requiresProblemId: true,
    responseType: 'json',
    description: 'Renders statement and tutorial HTML/PDF files from the current working copy.',
    returns: 'RenderStatements',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'includeContent', type: 'boolean', required: false, defaultValue: false, description: 'Include Base64-encoded rendered HTML/PDF bytes' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.saveStatement',
    category: 'statements',
    accessLevel: 'READ',
    translatorAllowed: true,
    requiresProblemId: true,
    responseType: 'json',
    description: 'Creates or updates a problem statement in the specified language.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'lang', type: 'string', required: true, description: 'Polygon language name (e.g. english, vietnamese, chinese, russian, japanese)' },
      { name: 'encoding', type: 'string', required: false, defaultValue: 'UTF-8', description: 'Statement encoding (recommended: UTF-8)' },
      { name: 'name', type: 'string', required: false, description: 'Problem title in this language (must be single-line)' },
      { name: 'legend', type: 'text', required: false, multiline: true, description: 'Statement legend / main body (Polygon TeX)' },
      { name: 'input', type: 'text', required: false, multiline: true, description: 'Input format specification' },
      { name: 'output', type: 'text', required: false, multiline: true, description: 'Output format specification' },
      { name: 'scoring', type: 'text', required: false, multiline: true, description: 'Scoring section (passing it adds the scoring section)' },
      { name: 'interaction', type: 'text', required: false, multiline: true, description: 'Interaction protocol (interactive problems only)' },
      { name: 'notes', type: 'text', required: false, multiline: true, description: 'Notes section' },
      { name: 'tutorial', type: 'text', required: false, multiline: true, description: 'Problem tutorial in this language' },
      { name: 'showInReview', type: 'boolean', required: false, description: 'Show statement in problem review' },
      { name: 'showCautionsAndGrammaticalFixes', type: 'boolean', required: false, description: 'Show cautions and grammatical fixes for this statement' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.deleteStatement',
    category: 'statements',
    accessLevel: 'READ',
    translatorAllowed: true,
    requiresProblemId: true,
    responseType: 'json',
    description: 'Deletes the problem statement for the specified language (resources are kept).',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'lang', type: 'string', required: true, description: 'Exact language name as returned by problem.statements' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.statementResources',
    category: 'statements',
    accessLevel: 'READ',
    translatorAllowed: true,
    requiresProblemId: true,
    responseType: 'json',
    description: 'Lists statement resource files (images, attachments, etc.).',
    returns: 'PolygonFile[]',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.viewStatementResource',
    category: 'statements',
    accessLevel: 'READ',
    translatorAllowed: true,
    requiresProblemId: true,
    responseType: 'binary',
    description: 'Downloads a statement resource file with its MIME type.',
    returns: 'Buffer',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'name', type: 'string', required: true, description: 'Statement resource file name' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.saveStatementResource',
    category: 'statements',
    accessLevel: 'READ',
    translatorAllowed: true,
    requiresProblemId: true,
    responseType: 'json',
    description: 'Adds or updates a statement resource file (supports binary files such as PNG/PDF).',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'name', type: 'string', required: true, description: 'Statement resource file name' },
      { name: 'file', type: 'file', required: true, acceptsBinary: true, description: 'Binary or text content of the resource file' },
      { name: 'checkExisting', type: 'boolean', required: false, description: 'If true, only adding a new resource is allowed' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.deleteStatementResource',
    category: 'statements',
    accessLevel: 'READ',
    translatorAllowed: true,
    requiresProblemId: true,
    responseType: 'json',
    description: 'Deletes a statement resource file.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'name', type: 'string', required: true, description: 'Exact case-sensitive statement resource filename' },
      PIN_PARAM,
    ],
  },

  // -------------------------------------------------------------------------
  // 6. Judge: Checker, Validator, Interactor & Tests (13 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.checker',
    category: 'judge',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns the name of the currently configured checker.',
    returns: 'string',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.setChecker',
    category: 'judge',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Sets the problem checker (standard checker like std::wcmp.cpp or source file name).',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'checker', type: 'string', required: true, description: 'Checker source filename or standard checker (e.g. std::ncmp.cpp)' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.validator',
    category: 'judge',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns the name of the currently configured validator.',
    returns: 'string',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.setValidator',
    category: 'judge',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Sets the problem input validator.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'validator', type: 'string', required: true, description: 'Validator source filename' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.extraValidators',
    category: 'judge',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns an array of currently configured extra validator names.',
    returns: 'string[]',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.interactor',
    category: 'judge',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns the name of the currently configured interactor.',
    returns: 'string',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.setInteractor',
    category: 'judge',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Sets the problem interactor.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'interactor', type: 'string', required: true, description: 'Interactor source filename' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.validatorTests',
    category: 'judge',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns all validator tests configured for the problem.',
    returns: 'ValidatorTest[]',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.saveValidatorTest',
    category: 'judge',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Adds or edits a validator test.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testIndex', type: 'number', required: true, description: 'Validator test index' },
      { name: 'testInput', type: 'text', required: false, multiline: true, description: 'Validator test input (required when adding)' },
      { name: 'testVerdict', type: 'enum', required: false, enumValues: ['VALID', 'INVALID'], description: 'Expected verdict (required when adding)' },
      { name: 'checkExisting', type: 'boolean', required: false, description: 'If true, only adding a new test is allowed' },
      { name: 'testset', type: 'string', required: false, description: 'Optional testset name' },
      { name: 'testGroup', type: 'string', required: false, description: 'Optional test group (when groups are enabled)' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.deleteValidatorTest',
    category: 'judge',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Deletes a validator test by index.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testIndex', type: 'number', required: true, description: 'Index of the validator test to delete' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.checkerTests',
    category: 'judge',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns all checker tests configured for the problem.',
    returns: 'CheckerTest[]',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.saveCheckerTest',
    category: 'judge',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Adds or edits a checker test.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testIndex', type: 'number', required: true, description: 'Checker test index' },
      { name: 'testInput', type: 'text', required: false, multiline: true, description: 'Input data (required when adding)' },
      { name: 'testOutput', type: 'text', required: false, multiline: true, description: 'Participant output data (required when adding)' },
      { name: 'testAnswer', type: 'text', required: false, multiline: true, description: 'Jury answer data (required when adding)' },
      { name: 'testVerdict', type: 'enum', required: false, enumValues: ['OK', 'WRONG_ANSWER', 'PRESENTATION_ERROR', 'CRASHED'], description: 'Expected checker verdict (required when adding)' },
      { name: 'checkExisting', type: 'boolean', required: false, description: 'If true, only adding a new checker test is allowed' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.deleteCheckerTest',
    category: 'judge',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Deletes a checker test by index.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testIndex', type: 'number', required: true, description: 'Index of the checker test to delete' },
      PIN_PARAM,
    ],
  },

  // -------------------------------------------------------------------------
  // 7. Files (4 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.files',
    category: 'files',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns resourceFiles, sourceFiles, and auxFiles lists.',
    returns: 'ProblemFilesResult',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.viewFile',
    category: 'files',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'text',
    description: 'Returns raw content of a resource, source, or aux file.',
    returns: 'string | Buffer',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'type', type: 'enum', required: true, enumValues: ['resource', 'source', 'aux'], description: 'File category' },
      { name: 'name', type: 'string', required: true, description: 'File name' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.saveFile',
    category: 'files',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Adds or edits a resource, source, or aux file.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'type', type: 'enum', required: true, enumValues: ['resource', 'source', 'aux'], description: 'File category' },
      { name: 'name', type: 'string', required: true, description: 'File name' },
      { name: 'file', type: 'file', required: false, acceptsBinary: true, description: 'File content (required when adding)' },
      { name: 'checkExisting', type: 'boolean', required: false, description: 'If true, only adding a new file is allowed' },
      { name: 'sourceType', type: 'string', required: false, description: 'Compiler / source type (for source files, e.g. cpp.gcc14-64-msys2-g++23)' },
      { name: 'forTypes', type: 'string', required: false, description: 'Semicolon-separated file type wildcards (resource only, e.g. cpp.*; pass empty string to clear)' },
      { name: 'stages', type: 'string', required: false, description: 'Semicolon-separated stages: COMPILE or RUN (resource only)' },
      { name: 'assets', type: 'string', required: false, description: 'Semicolon-separated assets: VALIDATOR, INTERACTOR, CHECKER, SOLUTION (resource only)' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.deleteFile',
    category: 'files',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Deletes a resource, source, or aux file.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'type', type: 'enum', required: true, enumValues: ['resource', 'source', 'aux'], description: 'File category' },
      { name: 'name', type: 'string', required: true, description: 'Exact case-sensitive filename' },
      PIN_PARAM,
    ],
  },

  // -------------------------------------------------------------------------
  // 8. Solutions (5 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.solutions',
    category: 'solutions',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns the list of all solutions for the problem.',
    returns: 'Solution[]',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.viewSolution',
    category: 'solutions',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'text',
    description: 'Returns plain source text of a solution.',
    returns: 'string',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'name', type: 'string', required: true, description: 'Solution file name' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.saveSolution',
    category: 'solutions',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Adds or edits a solution file and its expected verdict tag.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'name', type: 'string', required: true, description: 'Solution file name' },
      { name: 'file', type: 'file', required: false, acceptsBinary: true, description: 'Solution source code (optional when editing metadata)' },
      { name: 'sourceType', type: 'string', required: false, description: 'Source language / compiler ID' },
      { name: 'tag', type: 'enum', required: false, enumValues: SOLUTION_TAG_VALUES, description: 'Solution expected verdict tag' },
      { name: 'checkExisting', type: 'boolean', required: false, description: 'If true, only adding a new solution is allowed' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.editSolutionExtraTags',
    category: 'solutions',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Adds or removes a testset or test group extra tag for a solution.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'remove', type: 'boolean', required: true, description: 'true to remove the extra tag, false to add it' },
      { name: 'name', type: 'string', required: true, description: 'Solution name' },
      { name: 'testset', type: 'string', required: false, description: 'Testset name (specify exactly one of testset or testGroup)' },
      { name: 'testGroup', type: 'string', required: false, description: 'Test group name (specify exactly one of testset or testGroup)' },
      { name: 'tag', type: 'enum', required: false, enumValues: SOLUTION_EXTRA_TAG_VALUES, description: 'Extra tag to add (required when remove=false)' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.deleteSolution',
    category: 'solutions',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Deletes a solution and removes it from stresses.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'name', type: 'string', required: true, description: 'Exact case-sensitive solution name' },
      PIN_PARAM,
    ],
  },

  // -------------------------------------------------------------------------
  // 9. Tests & Generator Script (9 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.script',
    category: 'tests',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'text',
    description: 'Returns the generator script for a testset as plain text.',
    returns: 'string',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Testset name' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.saveScript',
    category: 'tests',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Saves the generator script for a testset.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Testset name' },
      { name: 'source', type: 'text', required: true, multiline: true, description: 'Generator script source' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.clearScript',
    category: 'tests',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Clears the generator script for a testset.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Testset name' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.tests',
    category: 'tests',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns all tests in a testset.',
    returns: 'Test[]',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Testset name' },
      { name: 'noInputs', type: 'boolean', required: false, defaultValue: false, description: 'Omit manual test input payloads' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.previewTests',
    category: 'tests',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns cached or newly triggered test previews (inputs & answers) for a testset.',
    returns: 'TestPreview[]',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Testset name' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.testInput',
    category: 'tests',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'text',
    description: 'Returns the generated/manual input of a single test as plain text.',
    returns: 'string',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Testset name' },
      { name: 'testIndex', type: 'number', required: true, description: '1-based test index' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.testAnswer',
    category: 'tests',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'text',
    description: 'Returns the generated answer of a single test as plain text.',
    returns: 'string',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Testset name' },
      { name: 'testIndex', type: 'number', required: true, description: '1-based test index' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.saveTest',
    category: 'tests',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Adds or edits a manual/generated test case, metadata, points, group, and statement overrides.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Testset name' },
      { name: 'testIndex', type: 'number', required: true, description: '1-based test index' },
      { name: 'testInput', type: 'file', required: false, multiline: true, acceptsBinary: true, description: 'Manual test input (required when adding a new manual test)' },
      { name: 'checkExisting', type: 'boolean', required: false, description: 'If true, only adding a new test is allowed' },
      { name: 'testGroup', type: 'string', required: false, description: 'Test group name (when groups are enabled)' },
      { name: 'testPoints', type: 'number', required: false, description: 'Test points (when points are enabled; 0..1e9, <=2 decimals)' },
      { name: 'testDescription', type: 'string', required: false, description: 'Test description' },
      { name: 'testUseInStatements', type: 'boolean', required: false, description: 'Include test as example in statements' },
      { name: 'testInputForStatements', type: 'text', required: false, multiline: true, description: 'Custom input shown in statements (supports \\multitest and \\testcase markup)' },
      { name: 'testOutputForStatements', type: 'text', required: false, multiline: true, description: 'Custom output shown in statements (supports \\multitest and \\testcase markup)' },
      { name: 'testInteractionLogForStatements', type: 'text', required: false, multiline: true, description: 'Custom interaction log shown in statements' },
      { name: 'verifyInputOutputForStatements', type: 'boolean', required: false, description: 'Verify custom statement input/output' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.deleteTest',
    category: 'tests',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Deletes one or more tests from a testset with all-or-nothing pre-checks.',
    returns: 'void (or DeleteTestsResult on FAILED)',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Testset name' },
      { name: 'testIndex', type: 'number', required: false, description: 'Single test index (or use testIndices)' },
      { name: 'testIndices', type: 'string', required: false, description: 'Comma-separated test indices (alternative to testIndex)' },
      PIN_PARAM,
    ],
  },

  // -------------------------------------------------------------------------
  // 10. Test Groups & Scoring (6 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.setTestGroup',
    category: 'groups',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Assigns one or more tests to a test group.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Testset name' },
      { name: 'testGroup', type: 'string', required: true, description: 'Target test group name' },
      { name: 'testIndex', type: 'number', required: false, description: 'Single test index (or use testIndices)' },
      { name: 'testIndices', type: 'string', required: false, description: 'Comma-separated test indices (alternative to testIndex)' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.enableGroups',
    category: 'groups',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Enables or disables test groups for a testset.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Testset name' },
      { name: 'enable', type: 'boolean', required: true, description: 'true to enable groups, false to disable' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.enablePoints',
    category: 'groups',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Enables or disables test points for the problem.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'enable', type: 'boolean', required: true, description: 'true to enable points, false to disable' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.enableTreatPointsFromCheckerAsPercent',
    category: 'groups',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Enables or disables treating points returned by checker as percentages (requires points enabled).',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'enable', type: 'boolean', required: true, description: 'true to treat checker points as percents' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.viewTestGroup',
    category: 'groups',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns test group configurations for a testset.',
    returns: 'TestGroup[]',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Testset name' },
      { name: 'group', type: 'string', required: false, description: 'Optional specific group name' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.saveTestGroup',
    category: 'groups',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Saves policies and dependencies for an existing test group.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Testset name' },
      { name: 'group', type: 'string', required: true, description: 'Test group name' },
      { name: 'pointsPolicy', type: 'enum', required: false, enumValues: ['COMPLETE_GROUP', 'EACH_TEST'], description: 'Points policy for the group' },
      { name: 'feedbackPolicy', type: 'enum', required: false, enumValues: ['NONE', 'POINTS', 'ICPC', 'COMPLETE'], description: 'Feedback policy for the group' },
      { name: 'dependencies', type: 'string', required: false, description: 'Comma-separated dependency group names' },
      PIN_PARAM,
    ],
  },

  // -------------------------------------------------------------------------
  // 11. Materials (2 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.materials',
    category: 'materials',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns publishable material configurations in the current working copy.',
    returns: 'Material[]',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.setMaterial',
    category: 'materials',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Creates, replaces, renames, or removes a publishable material configuration.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'name', type: 'string', required: true, description: 'Case-sensitive material name (1..40 chars)' },
      { name: 'originalName', type: 'string', required: false, description: 'Previous name for atomic rename' },
      { name: 'publishStrategy', type: 'enum', required: false, enumValues: ['NONE', 'WITH_TUTORIAL', 'WITH_STATEMENT'], description: 'Publication strategy (required when saving)' },
      { name: 'items', type: 'json', required: false, multiline: true, description: 'JSON array of MaterialItem objects (required when saving)' },
      { name: 'remove', type: 'boolean', required: false, defaultValue: false, description: 'If true, removes the material' },
      PIN_PARAM,
    ],
  },

  // -------------------------------------------------------------------------
  // 12. Packages (3 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.packages',
    category: 'packages',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Lists all available packages built for the problem.',
    returns: 'PolygonPackage[]',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.package',
    category: 'packages',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'binary',
    description: 'Downloads a built package as a ZIP archive.',
    returns: 'Buffer (application/zip)',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'packageId', type: 'number', required: true, description: 'Package ID from problem.packages' },
      { name: 'type', type: 'enum', required: false, defaultValue: 'standard', enumValues: ['standard', 'linux', 'windows'], description: 'Package flavor' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.buildPackage',
    category: 'packages',
    accessLevel: 'WRITE',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Starts building a new standard or full problem package.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'full', type: 'boolean', required: true, defaultValue: false, description: 'true to build full package (standard + linux + windows), false for standard only' },
      { name: 'verify', type: 'boolean', required: true, defaultValue: true, description: 'Invoke all solutions on all tests to verify solution tags' },
      PIN_PARAM,
    ],
  },

  // -------------------------------------------------------------------------
  // 13. Invocations & Diagnostics (3 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.invocations',
    category: 'invocations',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns invocations of the current working copy (newest first).',
    returns: 'Invocation[]',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'packageId', type: 'number', required: false, description: 'Filter to verification invocations of a specific package ID' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.invocation',
    category: 'invocations',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns stored run results (verdict, time, memory) for an invocation.',
    returns: 'InvocationDetails',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'invocationId', type: 'number', required: true, description: 'Invocation ID from problem.invocations' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.cautions',
    category: 'invocations',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns structured cautions, package-readiness issues, latest package warnings, and cached AI tips.',
    returns: 'ProblemCautions',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },

  // -------------------------------------------------------------------------
  // 14. Issues (3 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.issues',
    category: 'issues',
    accessLevel: 'READ',
    translatorAllowed: true,
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns all problem issues and their comments (newest modified first).',
    returns: 'Issue[]',
    parameters: [PROBLEM_ID_PARAM, PIN_PARAM],
  },
  {
    name: 'problem.addIssue',
    category: 'issues',
    accessLevel: 'REVIEWER',
    translatorAllowed: true,
    requiresProblemId: true,
    responseType: 'json',
    description: 'Creates a new problem issue immediately (Markdown content).',
    returns: 'Issue',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'type', type: 'enum', required: true, enumValues: ['DISCUSSION', 'ENHANCEMENT', 'BUG'], description: 'Issue type' },
      { name: 'content', type: 'text', required: true, multiline: true, description: 'Issue Markdown content (1..16384 chars)' },
      { name: 'assignee', type: 'string', required: false, description: 'Optional assignee handle (must have WRITE/OWNER access)' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.updateIssue',
    category: 'issues',
    accessLevel: 'REVIEWER',
    translatorAllowed: true,
    requiresProblemId: true,
    responseType: 'json',
    description: 'Adds a comment and/or changes status, type, or assignee of an existing issue.',
    returns: 'Issue',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'issueId', type: 'number', required: true, description: 'Issue ID' },
      { name: 'comment', type: 'text', required: false, multiline: true, description: 'Markdown comment text (up to 16384 chars)' },
      { name: 'status', type: 'enum', required: false, enumValues: ['CLOSED', 'REOPENED'], description: 'New issue status' },
      { name: 'type', type: 'enum', required: false, enumValues: ['DISCUSSION', 'ENHANCEMENT', 'BUG'], description: 'New issue type' },
      { name: 'assignee', type: 'string', required: false, description: 'New assignee handle (empty string clears assignee)' },
      PIN_PARAM,
    ],
  },

  // -------------------------------------------------------------------------
  // 15. Stresses (6 methods)
  // -------------------------------------------------------------------------
  {
    name: 'problem.stresses',
    category: 'stresses',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Returns stress tests configured for the problem along with their latest run.',
    returns: 'Stress[]',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'stressIndex', type: 'number', required: false, description: 'Optional stress index (1..1000) to poll a single stress' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.saveStress',
    category: 'stresses',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Creates a new stress test or updates an existing stress test.',
    returns: 'Stress',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'stressIndex', type: 'number', required: false, description: 'Existing stress index to update (omit to create a new stress)' },
      { name: 'scriptPattern', type: 'string', required: false, description: 'Generator pattern (required on creation, e.g. gen 10 [5..100])' },
      { name: 'solutionNames', type: 'string', required: false, description: 'Comma-separated solution names to compare (required on creation)' },
      { name: 'timeLimit', type: 'number', required: false, description: 'Solution run time limit in ms (250..15000)' },
      { name: 'memoryLimit', type: 'number', required: false, description: 'Solution run memory limit in MB (4..1024)' },
      { name: 'totalTimeLimit', type: 'enum', required: false, enumValues: ['5000', '15000', '30000', '60000', '90000', '120000'], description: 'Stress run duration in ms' },
      { name: 'testset', type: 'string', required: false, description: 'Validator testset context (empty clears)' },
      { name: 'group', type: 'string', required: false, description: 'Validator/countertest group context (empty clears)' },
      { name: 'ignoreValidators', type: 'boolean', required: false, defaultValue: false, description: 'Disable validators during stress run' },
      { name: 'description', type: 'string', required: false, description: 'Stress description (up to 1000 chars; empty clears)' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.deleteStress',
    category: 'stresses',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Deletes a stress test and its run result.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'stressIndex', type: 'number', required: true, description: 'Index of the stress to delete' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.runStresses',
    category: 'stresses',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Starts stress tests asynchronously in the current working copy.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'stressIndices', type: 'string', required: false, description: 'Comma-separated stress indices (omit to run all stresses)' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.cancelStresses',
    category: 'stresses',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Cancels pending or running stress tests.',
    returns: 'void',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'stressIndices', type: 'string', required: false, description: 'Comma-separated stress indices (omit to cancel all)' },
      PIN_PARAM,
    ],
  },
  {
    name: 'problem.addStressCountertest',
    category: 'stresses',
    accessLevel: 'READ',
    requiresProblemId: true,
    responseType: 'json',
    description: 'Adds the countertest found by a finished stress run to a testset.',
    returns: 'Test',
    parameters: [
      PROBLEM_ID_PARAM,
      { name: 'stressIndex', type: 'number', required: true, description: 'Stress index whose latest run has a countertest' },
      { name: 'testset', type: 'string', required: true, defaultValue: 'tests', description: 'Target existing testset name' },
      PIN_PARAM,
    ],
  },
] as const;

export const POLYGON_API_METHOD_MAP: ReadonlyMap<string, PolygonApiMethodSpec> = new Map(
  POLYGON_API_CATALOG.map((spec) => [spec.name, spec]),
);

export function getPolygonApiMethod(name: string): PolygonApiMethodSpec | undefined {
  return POLYGON_API_METHOD_MAP.get(name);
}

export function getPolygonApiMethodsByCategory(
  category: PolygonApiCategory,
): PolygonApiMethodSpec[] {
  return POLYGON_API_CATALOG.filter((spec) => spec.category === category);
}
