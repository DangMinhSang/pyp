/**
 * Complete TypeScript type definitions for the official Codeforces Polygon API.
 * Matches Codeforces/polygon-misc official API specification (all 80 methods & 37 return objects).
 */

// ---------------------------------------------------------------------------
// Core Protocol & Parameter Types
// ---------------------------------------------------------------------------

export type PolygonScalarValue = string | number | boolean | Uint8Array | Buffer;

export type PolygonParamValue =
  | PolygonScalarValue
  | ReadonlyArray<string | number | boolean>
  | null
  | undefined;

export type PolygonParams = Record<string, PolygonParamValue>;

export interface PolygonOkResponse<T = unknown> {
  status: 'OK';
  result?: T;
}

export interface PolygonFailedResponse {
  status: 'FAILED';
  comment: string;
  result?: unknown;
}

export type PolygonRawJsonResponse<T = unknown> = PolygonOkResponse<T> | PolygonFailedResponse;

export type PolygonResponseType = 'json' | 'text' | 'binary';

export interface PolygonCallRawOptions {
  /** Override expected response type. Defaults to catalog responseType or 'json'. */
  responseType?: 'auto' | PolygonResponseType;
  /** Per-request timeout in milliseconds. */
  timeoutMs?: number;
  /** HTTP body encoding: 'auto' uses x-www-form-urlencoded for text and multipart/form-data when binary values exist. */
  transport?: 'auto' | 'urlencoded' | 'multipart';
  /** Optional AbortSignal to cancel the request. */
  signal?: AbortSignal;
  /** Optional filename hint when sending a binary field via multipart/form-data. */
  fileName?: string;
  /** Override whether transient 429/5xx/network errors may be retried. Defaults to true for read-only endpoints and false for mutating endpoints. */
  retryable?: boolean;
}

export interface PolygonCallRawResult {
  method: string;
  status: 'OK';
  responseType: PolygonResponseType;
  contentType: string;
  /** Parsed JSON result for 'json', decoded UTF-8 string for 'text', or Buffer for 'binary'. */
  result: unknown;
  /** UTF-8 text body when responseType is 'text'. */
  text?: string;
  /** Raw bytes when responseType is 'binary'. */
  data?: Buffer;
  /** Suggested filename from Content-Disposition if present. */
  filename?: string;
  headers: Record<string, string>;
}

export interface PolygonBinaryResult {
  data: Buffer;
  contentType: string;
  filename?: string;
}

// ---------------------------------------------------------------------------
// Polygon Enumerations
// ---------------------------------------------------------------------------

export type AccessType = 'READ' | 'WRITE' | 'OWNER';

export type DirectAccessType = 'READ' | 'WRITE' | 'NONE';

export type ProblemFileType = 'resource' | 'source' | 'aux';

export type ResourceStage = 'COMPILE' | 'RUN';

export type ResourceAsset = 'VALIDATOR' | 'INTERACTOR' | 'CHECKER' | 'SOLUTION';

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
  | 'NR'
  | 'RE';

export type SolutionExtraTag = Exclude<SolutionTag, 'MA'>;

export type PointsPolicy = 'COMPLETE_GROUP' | 'EACH_TEST';

export type FeedbackPolicy = 'NONE' | 'POINTS' | 'ICPC' | 'COMPLETE';

export type PackageState = 'PENDING' | 'RUNNING' | 'READY' | 'FAILED';

export type PackageType = 'standard' | 'linux' | 'windows';

export type RenderStatus = 'OK' | 'FAILED';

export type ValidatorTestVerdict = 'VALID' | 'INVALID';

export type ValidatorTestRunVerdict = 'VALID' | 'INVALID' | 'IN_QUEUE' | 'CANT_RUN';

export type CheckerTestVerdict = 'OK' | 'WRONG_ANSWER' | 'CRASHED' | 'PRESENTATION_ERROR';

export type TestDeletionFailureReason =
  | 'DUPLICATE'
  | 'NOT_FOUND'
  | 'FREEMARKER_SCRIPT_TEST'
  | 'DELETE_FAILED';

export type MaterialPublishStrategy = 'NONE' | 'WITH_TUTORIAL' | 'WITH_STATEMENT';

export type MaterialItemType =
  | 'TEST_INPUTS'
  | 'TEST_ANSWERS'
  | 'RESOURCE_FILES'
  | 'SOURCE_FILES'
  | 'AUX_FILES'
  | 'SOLUTIONS';

export type InvocationStatus = 'PENDING' | 'RUNNING' | 'FINISHED' | 'ABORTED';

export type InvocationRunVerdict =
  | 'OK'
  | 'WA'
  | 'PE'
  | 'TL'
  | 'ML'
  | 'IL'
  | 'RE'
  | 'CE'
  | 'FL'
  | 'RJ'
  | 'NO'
  | 'TS';

export type CautionSeverity = 'SOFT' | 'HARD';

export type CautionCategory = 'COMMON' | 'STATEMENT' | 'STRUCTURE' | 'ISSUES';

export type IssueType = 'DISCUSSION' | 'ENHANCEMENT' | 'BUG';

export type IssueStatus = 'OPENED' | 'REOPENED' | 'CLOSED';

export type IssueUpdateStatus = 'CLOSED' | 'REOPENED';

export type StressRunStatus = 'PENDING' | 'RUNNING' | 'FINISHED';

export type StressRunVerdict = 'OK' | 'FAILED' | 'CRASHED';

export type StressSolutionVerdict =
  | 'WRONG_ANSWER'
  | 'PRESENTATION_ERROR'
  | 'TIME_LIMIT_EXCEEDED'
  | 'MEMORY_LIMIT_EXCEEDED'
  | 'IDLENESS_LIMIT_EXCEEDED'
  | 'RUNTIME_ERROR'
  | 'FAILED'
  | 'CRASHED'
  | 'TIME_LIMIT_EXCEEDED_OR_ACCEPTED'
  | 'TIME_LIMIT_EXCEEDED_OR_MEMORY_LIMIT_EXCEEDED';

// ---------------------------------------------------------------------------
// Polygon Return Objects (All 37 official objects)
// ---------------------------------------------------------------------------

export interface Problem {
  id: number;
  owner: string;
  name: string;
  note?: string;
  deleted: boolean;
  favourite: boolean;
  accessType: AccessType;
  revision: number;
  workingCopyRevision?: number;
  latestPackage?: number;
  modified: boolean;
}

export interface ProblemAccess {
  login: string;
  accessType: AccessType;
}

export interface ProblemInfo {
  inputFile: string;
  outputFile: string;
  interactive: boolean;
  useInteractionLogInExampleTests?: boolean;
  wellFormed?: boolean;
  skipDuplicatedTestsValidation?: boolean;
  runTwice?: boolean;
  interactiveSecondRun?: boolean;
  timeLimit: number;
  memoryLimit: number;
}

export interface CommitResult {
  committed: boolean;
  conflictOccurred: boolean;
  message: string;
}

export interface Statement {
  encoding: string;
  name: string;
  legend: string;
  input: string;
  output: string;
  scoring?: string;
  interaction?: string;
  notes: string;
  tutorial: string;
  showInReview?: boolean;
  showCautionsAndGrammaticalFixes?: boolean;
}

export interface RenderResult {
  status: RenderStatus;
  sha256?: string;
  sizeBytes?: number;
  contentBase64?: string;
  message?: string;
}

export interface RenderedStatement {
  language: string;
  html: RenderResult;
  pdf: RenderResult;
}

export interface RenderStatements {
  revision: number;
  renderingTimeSeconds: number;
  statements: RenderedStatement[];
  tutorials: RenderedStatement[];
}

export interface ResourceAdvancedProperties {
  forTypes: string;
  main: boolean;
  stages: ResourceStage[];
  assets: ResourceAsset[];
}

export interface PolygonFile {
  name: string;
  modificationTimeSeconds: number;
  length: number;
  sourceType?: string;
  resourceAdvancedProperties?: ResourceAdvancedProperties;
}

/** Alias for PolygonFile */
export type FileObject = PolygonFile;

export interface ProblemFilesResult {
  resourceFiles: PolygonFile[];
  sourceFiles: PolygonFile[];
  auxFiles: PolygonFile[];
}

export interface Solution {
  name: string;
  modificationTimeSeconds: number;
  length: number;
  sourceType: string;
  tag: SolutionTag;
}

export interface Test {
  index: number;
  manual: boolean;
  input?: string;
  inputBase64?: string;
  description?: string;
  useInStatements: boolean;
  scriptLine?: string;
  group?: string;
  points?: number;
  inputForStatement?: string;
  outputForStatement?: string;
  interactionLogForStatement?: string;
  verifyInputOutputForStatements?: boolean;
}

export interface TestDeletionFailure {
  index: number;
  reason: TestDeletionFailureReason;
  message: string;
}

export interface DeleteTestsResult {
  failures: TestDeletionFailure[];
}

export interface TestPreview {
  id?: number;
  session: string;
  creationTime?: string;
  updateTime?: string;
  problemId: number;
  testset: string;
  testIndex: number;
  description?: string;
  useInStatements: boolean;
  input?: string;
  inputSha1?: string;
  answer?: string;
  changeAfterLastGenerate: boolean;
  testOverviewLog?: string;
}

export interface TestGroup {
  name: string;
  pointsPolicy: PointsPolicy;
  feedbackPolicy: FeedbackPolicy;
  dependencies: string[];
}

export interface MaterialTest {
  testset: string;
  index?: number | null;
  all?: boolean;
  asInput?: boolean;
}

export interface MaterialItem {
  type: MaterialItemType;
  tests?: MaterialTest[];
  names?: string[];
}

export interface Material {
  name: string;
  publishStrategy: MaterialPublishStrategy;
  items: MaterialItem[];
}

export interface PolygonPackage {
  id: number;
  revision: number;
  creationTimeSeconds: number;
  state: PackageState;
  comment: string;
  type: PackageType;
}

/** Alias for PolygonPackage */
export type Package = PolygonPackage;

export interface Invocation {
  id: number;
  description: string;
  testset: string;
  status: InvocationStatus;
  creationTimeSeconds: number;
  packageId?: number;
  violateTag: boolean;
  solutions: string[];
  tests: number[];
}

export interface SolutionTags {
  name: string;
  tag?: SolutionTag;
  testsetTags?: Record<string, SolutionExtraTag>;
  groupTags?: Record<string, SolutionExtraTag>;
}

export interface InvocationRun {
  id: number;
  solution?: string;
  test: number;
  verdict: InvocationRunVerdict;
  timeMillis?: number;
  memoryBytes?: number;
  points?: number;
  comment?: string;
  violateTag: boolean;
}

export interface InvocationDetails {
  invocation: Invocation;
  solutionTags: SolutionTags[];
  runs: InvocationRun[];
}

export interface ValidatorTest {
  index: number;
  input: string;
  expectedVerdict: ValidatorTestVerdict;
  testset?: string;
  group?: string;
  runVerdict?: ValidatorTestRunVerdict;
  runComment?: string;
}

export interface CheckerTest {
  index: number;
  input: string;
  output: string;
  answer: string;
  expectedVerdict: CheckerTestVerdict;
  runVerdict?: string;
  runComment?: string;
}

export interface Caution {
  type: string;
  severity: CautionSeverity;
  category: CautionCategory;
  message: string;
  parameters: string[];
}

export interface PackageReadinessIssue {
  type: string;
  reason?: string;
  message: string;
}

export interface StatementAiTip {
  language: string;
  source: string;
  suggestion?: string;
  processing: boolean;
}

export interface SourceAiTip {
  name: string;
  comment: string;
}

export interface AiTips {
  disabled: boolean;
  statements: StatementAiTip[];
  validator?: SourceAiTip;
  checker?: SourceAiTip;
}

export interface ProblemCautions {
  common: Caution[];
  statement: Caution[];
  structure: Caution[];
  issues: Caution[];
  packageReadinessIssues: PackageReadinessIssue[];
  latestPackageWarnings: string[];
  ai: AiTips;
}

export interface IssueComment {
  author: string;
  html: string;
  creationTimeSeconds: number;
  status?: IssueStatus;
  type?: IssueType;
  assignee?: string;
}

export interface Issue {
  id: number;
  type: IssueType;
  status: IssueStatus;
  author: string;
  assignee?: string;
  html: string;
  creationTimeSeconds: number;
  modificationTimeSeconds: number;
  comments: IssueComment[];
}

export interface StressSolutionReport {
  solutionName: string;
  verdict: StressSolutionVerdict;
  consumedTime: number;
  consumedMemory: number;
  output?: string;
  outputTruncated: boolean;
  answer?: string;
  answerTruncated: boolean;
  comment?: string;
}

export interface StressCountertest {
  scriptLine: string;
  input?: string;
  inputTruncated: boolean;
  reports: StressSolutionReport[];
}

export interface StressRun {
  status: StressRunStatus;
  verdict?: StressRunVerdict;
  comment?: string;
  judgedTestCount?: number;
  maxConsumedTime?: number;
  maxConsumedMemory?: number;
  countertest?: StressCountertest;
}

export interface Stress {
  index: number;
  scriptPattern: string;
  solutionNames: string[];
  timeLimit: number;
  memoryLimit: number;
  totalTimeLimit: number;
  testset?: string;
  group?: string;
  ignoreValidators: boolean;
  description: string;
  run?: StressRun;
}

// ---------------------------------------------------------------------------
// Method Request Parameter Types (All 80 official endpoints)
// ---------------------------------------------------------------------------

export interface ProblemIdParams {
  problemId: number;
  pin?: string;
}

export interface ProblemsListParams {
  showDeleted?: boolean;
  id?: number;
  name?: string;
  owner?: string;
}

export interface ProblemCreateParams {
  name: string;
}

export interface ContestProblemsParams {
  contestId: number;
  pin?: string;
}

export interface ProblemSetAccessParams extends ProblemIdParams {
  login: string;
  accessType: DirectAccessType;
}

export interface ProblemUpdateInfoParams extends ProblemIdParams {
  inputFile?: string;
  outputFile?: string;
  interactive?: boolean;
  useInteractionLogInExampleTests?: boolean;
  wellFormed?: boolean;
  skipDuplicatedTestsValidation?: boolean;
  runTwice?: boolean;
  interactiveSecondRun?: boolean;
  timeLimit?: number;
  memoryLimit?: number;
}

export interface ProblemSaveNoteParams extends ProblemIdParams {
  note: string;
}

export interface ProblemCommitChangesParams extends ProblemIdParams {
  minorChanges?: boolean;
  message?: string;
}

export interface ProblemRenderStatementsParams extends ProblemIdParams {
  includeContent?: boolean;
}

export interface ProblemSaveStatementParams extends ProblemIdParams {
  lang: string;
  encoding?: string;
  name?: string;
  legend?: string;
  input?: string;
  output?: string;
  scoring?: string;
  interaction?: string;
  notes?: string;
  tutorial?: string;
  showInReview?: boolean;
  showCautionsAndGrammaticalFixes?: boolean;
}

export interface ProblemDeleteStatementParams extends ProblemIdParams {
  lang: string;
}

export interface ProblemViewStatementResourceParams extends ProblemIdParams {
  name: string;
}

export interface ProblemSaveStatementResourceParams extends ProblemIdParams {
  name: string;
  file: string | Uint8Array | Buffer;
  checkExisting?: boolean;
}

export interface ProblemDeleteStatementResourceParams extends ProblemIdParams {
  name: string;
}

export interface ProblemSetCheckerParams extends ProblemIdParams {
  checker: string;
}

export interface ProblemSetValidatorParams extends ProblemIdParams {
  validator: string;
}

export interface ProblemSetInteractorParams extends ProblemIdParams {
  interactor: string;
}

export interface ProblemSaveValidatorTestParams extends ProblemIdParams {
  testIndex: number;
  testInput?: string;
  testVerdict?: ValidatorTestVerdict;
  checkExisting?: boolean;
  testGroup?: string;
  testset?: string;
}

export interface ProblemDeleteValidatorTestParams extends ProblemIdParams {
  testIndex: number;
}

export interface ProblemSaveCheckerTestParams extends ProblemIdParams {
  testIndex: number;
  testInput?: string;
  testOutput?: string;
  testAnswer?: string;
  testVerdict?: CheckerTestVerdict;
  checkExisting?: boolean;
}

export interface ProblemDeleteCheckerTestParams extends ProblemIdParams {
  testIndex: number;
}

export interface ProblemViewFileParams extends ProblemIdParams {
  type: ProblemFileType;
  name: string;
}

export interface ProblemSaveFileParams extends ProblemIdParams {
  type: ProblemFileType;
  name: string;
  file?: string | Uint8Array | Buffer;
  checkExisting?: boolean;
  sourceType?: string;
  forTypes?: string | string[];
  stages?: string | ResourceStage[];
  assets?: string | ResourceAsset[];
}

export interface ProblemDeleteFileParams extends ProblemIdParams {
  type: ProblemFileType;
  name: string;
}

export interface ProblemViewSolutionParams extends ProblemIdParams {
  name: string;
}

export interface ProblemSaveSolutionParams extends ProblemIdParams {
  name: string;
  file?: string | Uint8Array | Buffer;
  sourceType?: string;
  tag?: SolutionTag;
  checkExisting?: boolean;
}

export interface ProblemEditSolutionExtraTagsParams extends ProblemIdParams {
  remove: boolean;
  name: string;
  testset?: string;
  testGroup?: string;
  tag?: SolutionExtraTag;
}

export interface ProblemDeleteSolutionParams extends ProblemIdParams {
  name: string;
}

export interface ProblemScriptParams extends ProblemIdParams {
  testset: string;
}

export interface ProblemSaveScriptParams extends ProblemIdParams {
  testset: string;
  source: string;
}

export interface ProblemClearScriptParams extends ProblemIdParams {
  testset: string;
}

export interface ProblemTestsParams extends ProblemIdParams {
  testset: string;
  noInputs?: boolean;
}

export interface ProblemPreviewTestsParams extends ProblemIdParams {
  testset: string;
}

export interface ProblemTestDataParams extends ProblemIdParams {
  testset: string;
  testIndex: number;
}

export interface ProblemSaveTestParams extends ProblemIdParams {
  testset: string;
  testIndex: number;
  testInput?: string | Uint8Array | Buffer;
  checkExisting?: boolean;
  testGroup?: string;
  testPoints?: number;
  testDescription?: string;
  testUseInStatements?: boolean;
  testInputForStatements?: string;
  testOutputForStatements?: string;
  testInteractionLogForStatements?: string;
  verifyInputOutputForStatements?: boolean;
}

export interface ProblemDeleteTestParams extends ProblemIdParams {
  testset: string;
  testIndex?: number | number[];
  testIndices?: string | number[];
}

export interface ProblemSetTestGroupParams extends ProblemIdParams {
  testset: string;
  testGroup: string;
  testIndex?: number | number[];
  testIndices?: string | number[];
}

export interface ProblemEnableGroupsParams extends ProblemIdParams {
  testset: string;
  enable: boolean;
}

export interface ProblemEnablePointsParams extends ProblemIdParams {
  enable: boolean;
}

export interface ProblemViewTestGroupParams extends ProblemIdParams {
  testset: string;
  group?: string;
}

export interface ProblemSaveTestGroupParams extends ProblemIdParams {
  testset: string;
  group: string;
  pointsPolicy?: PointsPolicy;
  feedbackPolicy?: FeedbackPolicy;
  dependencies?: string | string[];
}

export interface ProblemSaveTagsParams extends ProblemIdParams {
  tags: string | string[];
}

export interface ProblemSaveGeneralDescriptionParams extends ProblemIdParams {
  description: string;
}

export interface ProblemSaveGeneralTutorialParams extends ProblemIdParams {
  tutorial: string;
}

export interface ProblemSetMaterialParams extends ProblemIdParams {
  name: string;
  originalName?: string;
  publishStrategy?: MaterialPublishStrategy;
  items?: string | MaterialItem[];
  remove?: boolean;
}

export interface ProblemPackageParams extends ProblemIdParams {
  packageId: number;
  type?: PackageType;
}

export interface ProblemBuildPackageParams extends ProblemIdParams {
  full: boolean;
  verify: boolean;
}

export interface ProblemInvocationsParams extends ProblemIdParams {
  packageId?: number;
}

export interface ProblemInvocationParams extends ProblemIdParams {
  invocationId: number;
}

export interface ProblemAddIssueParams extends ProblemIdParams {
  type: IssueType;
  content: string;
  assignee?: string;
}

export interface ProblemUpdateIssueParams extends ProblemIdParams {
  issueId: number;
  comment?: string;
  status?: IssueUpdateStatus;
  type?: IssueType;
  assignee?: string;
}

export interface ProblemStressesParams extends ProblemIdParams {
  stressIndex?: number;
}

export interface ProblemSaveStressParams extends ProblemIdParams {
  stressIndex?: number;
  scriptPattern?: string;
  solutionNames?: string | string[];
  timeLimit?: number;
  memoryLimit?: number;
  totalTimeLimit?: number;
  testset?: string;
  group?: string;
  ignoreValidators?: boolean;
  description?: string;
}

export interface ProblemDeleteStressParams extends ProblemIdParams {
  stressIndex: number;
}

export interface ProblemRunStressesParams extends ProblemIdParams {
  stressIndices?: string | number[];
}

export interface ProblemCancelStressesParams extends ProblemIdParams {
  stressIndices?: string | number[];
}

export interface ProblemAddStressCountertestParams extends ProblemIdParams {
  stressIndex: number;
  testset: string;
}
