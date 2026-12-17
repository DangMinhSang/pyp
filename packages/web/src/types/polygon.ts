export interface ProfileSummary {
  name: string;
  apiKey: string;
  apiUrl: string;
  secretMasked: string;
}

export interface ProfilesResponse {
  active: string | null;
  defaultLang: string;
  workspaceDir: string;
  profiles: ProfileSummary[];
}

export interface HealthResponse {
  ok: boolean;
  version: string;
  authRequired?: boolean;
  activeProfile: string | null;
  workspaceDir: string;
}

export interface PolygonProblem {
  id: number;
  owner: string;
  name: string;
  deleted: boolean;
  favourite: boolean;
  accessType: 'READ' | 'WRITE' | 'OWNER' | string;
  revision: number;
  latestPackage?: number;
  modified: boolean;
}

export interface ProblemInfo {
  inputFile: string;
  outputFile: string;
  timeLimit: number;
  memoryLimit: number;
  interactive: boolean;
}

export interface PolygonStatement {
  encoding?: string;
  name?: string;
  legend?: string;
  input?: string;
  output?: string;
  interaction?: string;
  scoring?: string;
  notes?: string;
  tutorial?: string;
}

export interface PolygonFile {
  name: string;
  modificationTimeSeconds: number;
  length: number;
  sourceType?: string;
  resourceAdvancedProperties?: {
    forTypes?: string;
    main?: boolean;
    stages?: string[];
    assets?: string[];
  };
}

export interface PolygonFilesResponse {
  resourceFiles: PolygonFile[];
  sourceFiles: PolygonFile[];
  auxFiles: PolygonFile[];
}

export type SolutionTag =
  | 'MA'
  | 'OK'
  | 'RJ'
  | 'TL'
  | 'TO'
  | 'TM'
  | 'WA'
  | 'PE'
  | 'ML'
  | 'RE'
  | 'NR'
  | string;

export interface PolygonSolution {
  name: string;
  modificationTimeSeconds: number;
  length: number;
  sourceType?: string;
  tag: SolutionTag;
}

export interface PolygonTest {
  index: number;
  manual: boolean;
  input?: string;
  description?: string;
  useInStatements?: boolean;
  scriptLine?: string;
  group?: string;
  points?: number;
  inputForStatement?: string;
  outputForStatement?: string;
  inputForStatements?: string;
  outputForStatements?: string;
  verifyInputOutputForStatements?: boolean;
}

export interface PolygonTestGroup {
  name: string;
  pointsPolicy?: 'COMPLETE_GROUP' | 'EACH_TEST' | string;
  feedbackPolicy?: 'NONE' | 'POINTS' | 'ICPC' | 'COMPLETE' | string;
  dependencies?: string[];
}

export interface PolygonValidatorTest {
  index: number;
  input: string;
  expectedVerdict?: 'VALID' | 'INVALID' | string;
  verdict?: 'VALID' | 'INVALID' | string;
  group?: string;
  testset?: string;
}

export interface PolygonCheckerTest {
  index: number;
  input: string;
  output: string;
  answer: string;
  expectedVerdict?: 'OK' | 'WA' | 'PE' | 'CRASHED' | string;
  verdict?: 'OK' | 'WA' | 'PE' | 'CRASHED' | string;
}

export interface PolygonPackage {
  id: number;
  revision: number;
  creationTimeSeconds: number;
  state: 'PENDING' | 'RUNNING' | 'READY' | 'FAILED' | string;
  comment?: string;
  type: 'standard' | 'linux' | 'windows' | string;
}

export interface PolygonApiParameterSpec {
  name: string;
  type:
    | 'string'
    | 'number'
    | 'integer'
    | 'boolean'
    | 'file'
    | 'enum'
    | 'text'
    | 'json'
    | 'string[]'
    | string;
  required?: boolean;
  enumValues?: readonly string[];
  enum?: readonly string[];
  values?: readonly string[];
  description?: string;
  defaultValue?: string | number | boolean;
  default?: string | number | boolean;
  multiline?: boolean;
  acceptsBinary?: boolean;
}

export interface PolygonApiMethodSpec {
  method?: string;
  name?: string;
  category: string;
  accessLevel?: string;
  requiresProblemId?: boolean;
  requiresContestId?: boolean;
  responseType: 'json' | 'text' | 'binary' | string;
  description: string;
  returns?: string;
  parameters?: readonly PolygonApiParameterSpec[];
  params?: readonly PolygonApiParameterSpec[];
}

export interface WorkspaceStatement {
  lang?: string;
  encoding?: string;
  name: string;
  legend: string;
  input: string;
  output: string;
  interaction?: string;
  scoring?: string;
  notes?: string;
  tutorial?: string;
}

export interface WorkspaceSolutionEntry {
  name: string;
  tag: SolutionTag;
  sourceType?: string;
  content?: string;
  extraTags?: Array<{ testset?: string; testGroup?: string; tag: string }>;
}

export interface WorkspaceFileEntry {
  name: string;
  type?: 'source' | 'resource' | 'aux';
  sourceType?: string;
  forTypes?: string;
  stages?: string[];
  assets?: string[];
  content?: string;
}

export interface WorkspaceTestEntry {
  index: number;
  testset?: string;
  manual?: boolean;
  input?: string;
  answer?: string;
  description?: string;
  useInStatements?: boolean;
  inputForStatement?: string;
  outputForStatement?: string;
  inputForStatements?: string;
  outputForStatements?: string;
  verifyInputOutputForStatements?: boolean;
  group?: string;
  points?: number;
}

export interface ProblemWorkspace {
  problemId?: number;
  name?: string;
  info: ProblemInfo;
  meta?: {
    generalDescription?: string;
    generalTutorial?: string;
    tags?: string[];
  };
  generalDescription?: string;
  generalTutorial?: string;
  tags?: string[];
  statements: Record<string, WorkspaceStatement>;
  resources?: Array<{ name: string; size?: number; path?: string } | string>;
  checker?: string;
  validator?: string;
  interactor?: string;
  validatorTests?: PolygonValidatorTest[];
  files?: {
    source?: WorkspaceFileEntry[];
    resource?: WorkspaceFileEntry[];
    aux?: WorkspaceFileEntry[];
  };
  solutions?: WorkspaceSolutionEntry[];
  script?: string;
  testset?: string;
  tests?: WorkspaceTestEntry[];
  groupsEnabled?: boolean;
  pointsEnabled?: boolean;
  testGroups?: PolygonTestGroup[];
  [key: string]: unknown;
}

export interface WorkspaceResponse {
  exists: boolean;
  dir: string;
  project?: ProblemWorkspace;
  mcpHistory?: import('../lib/mcpHistory').McpAuditHistory;
}

export interface WorkspaceInitOptions {
  dir?: string;
  name?: string;
  languages?: string[];
  timeLimit?: number;
  memoryLimit?: number;
  interactive?: boolean;
  checker?: string;
  includeLibraries?: boolean;
}

export interface WorkspacePushPayload {
  problemId: number;
  dir?: string;
  profile?: string;
  sections?: string[];
  languages?: string[];
  commit?: boolean;
  commitMessage?: string;
  minorChanges?: boolean;
}

export interface WorkspacePublishPayload extends Omit<WorkspacePushPayload, 'problemId'> {
  problemId?: number;
  create: boolean;
  profile: string;
}

export type WorkspacePublishResult =
  | { ok: boolean; steps: PushStepResult[]; problemId: number; created: boolean; canceled?: false }
  | { ok: false; steps: PushStepResult[]; problemId?: number; created?: boolean; canceled: true };

export interface PushStepResult {
  section?: string;
  action?: string;
  target?: string;
  step?: string;
  name?: string;
  method?: string;
  ok?: boolean;
  status?: 'ok' | 'skipped' | 'error' | string;
  message?: string;
  error?: string;
  detail?: string;
}

export interface PolygonCallResponse<T = unknown> {
  status: 'OK' | 'FAILED';
  result?: T;
  resultBase64?: string;
  contentType?: string;
  comment?: string;
  error?: string;
}

export type AppUpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up-to-date'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'error';

export interface AppUpdateProgress {
  percent: number;
  transferred: number;
  total: number;
  bytesPerSecond: number;
}

export interface AppUpdateState {
  status: AppUpdateStatus;
  currentVersion: string;
  latestVersion?: string;
  releaseName?: string;
  releaseNotes?: string;
  publishedAt?: string;
  releaseUrl?: string;
  downloadUrl?: string;
  assetName?: string;
  assetSize?: number;
  isPortable?: boolean;
  isPackaged?: boolean;
  downloadedPath?: string;
  progress?: AppUpdateProgress;
  error?: string;
  checkedAt?: string | number;
}

export type ActiveTab =
  | 'dashboard'
  | 'workspace'
  | 'statements'
  | 'info'
  | 'files'
  | 'solutions'
  | 'tests'
  | 'packages'
  | 'playground'
  | 'settings';
