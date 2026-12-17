import type { McpAuditHistory } from '@pyp/core';

export type MenuAction =
  | 'open-workspace'
  | 'new-problem'
  | 'save-workspace'
  | 'push-polygon'
  | 'pull-polygon'
  | 'set-language'
  | 'toggle-theme'
  | 'open-settings'
  | 'check-updates';

export type SupportedUiLang = 'vi' | 'en' | 'zh' | 'ja' | 'ru';

export type NativeThemeMode = 'dark' | 'light' | 'system';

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
  checkedAt?: string;
}

export interface InstallUpdateResult {
  ok: boolean;
  message?: string;
  error?: string;
}

export interface DesktopHealthResponse {
  ok: true;
  version: string;
  activeProfile: string | null;
  workspaceDir: string;
  isDesktop: true;
}

export interface DesktopProfileSummary {
  name: string;
  apiKey: string;
  apiUrl: string;
  secretMasked: string;
}

export interface DesktopProfilesResponse {
  active: string | null;
  defaultLang: string;
  workspaceDir: string;
  profiles: DesktopProfileSummary[];
}

export interface SaveProfileInput {
  name: string;
  apiKey: string;
  apiSecret?: string;
  apiUrl?: string;
  setActive?: boolean;
}

export interface SaveProfileResponse {
  ok: true;
  active: string | null;
  profile: DesktopProfileSummary;
}

export interface DeleteProfileResponse {
  ok: true;
  active: string | null;
}

export interface ActivateProfileResponse {
  ok: true;
  active: string;
}

export interface TestProfileInput {
  name?: string;
  apiKey?: string;
  apiSecret?: string;
  apiUrl?: string;
}

export interface TestProfileResponse {
  ok: boolean;
  problemCount?: number;
  error?: string;
}

export interface UpdateConfigInput {
  defaultLang?: string;
  workspaceDir?: string;
}

export interface UpdateConfigResponse {
  ok: true;
  defaultLang: string;
  workspaceDir: string;
}

export interface CallPolygonOptions {
  profile?: string;
  params?: Record<string, unknown>;
}

export interface CallPolygonResponse {
  status: 'OK' | 'FAILED';
  result?: unknown;
  resultBase64?: string;
  contentType?: string;
  comment?: string;
  error?: string;
}

export interface UploadPolygonPayload {
  profile?: string;
  params?: Record<string, unknown>;
  fileField?: string;
  fileName: string;
  fileBase64: string;
  mimeType?: string;
}

export interface UploadPolygonResponse {
  status: 'OK' | 'FAILED';
  result?: unknown;
  comment?: string;
  error?: string;
}

export interface DownloadPolygonPayload {
  profile?: string;
  params?: Record<string, unknown>;
  suggestedName?: string;
}

export interface DownloadPolygonResponse {
  ok: boolean;
  savedPath?: string;
  canceled?: boolean;
  error?: string;
}

export interface PrefetchProblemPayload {
  problemId: number;
  profile?: string;
  concurrency?: number;
  testset?: string;
}

export interface PrefetchProgressEvent {
  problemId: number;
  loadedCount: number;
  totalCount: number;
}

export interface SampleTestEntry {
  index: number;
  input: string;
  output: string;
  outputUnavailable?: boolean;
}

export interface PrefetchProblemBundle {
  problemId: number;
  loadedAt: number;
  info?: unknown;
  statements?: Record<string, unknown>;
  statementResources?: unknown[];
  generalDescription?: string;
  generalTutorial?: string;
  tags?: string[];
  files?: unknown;
  checker?: string;
  validator?: string;
  validatorTests?: unknown[];
  interactor?: string;
  solutions?: unknown[];
  script?: string;
  tests?: unknown[];
  sampleTests?: SampleTestEntry[];
  testGroups?: unknown[];
  packages?: unknown[];
}

export interface GetWorkspaceResponse {
  exists: boolean;
  dir: string;
  project?: unknown;
  mcpHistory?: McpAuditHistory;
}

export interface InitWorkspaceResponse {
  ok: true;
  exists: true;
  dir: string;
  project: unknown;
}

export interface SaveWorkspacePayload {
  dir?: string;
  project: unknown;
}

export interface SaveWorkspaceResponse {
  ok: true;
  dir: string;
  project: unknown;
}

export interface SaveWorkspaceResourcePayload {
  dir?: string;
  name: string;
  fileBase64: string;
}

export interface SaveWorkspaceResourceResponse {
  ok: true;
  name: string;
  size: number;
  path: string;
}

export interface PullWorkspacePayload {
  problemId: number;
  dir?: string;
  profile?: string;
  includeTests?: boolean;
  includeResources?: boolean;
}

export interface PullWorkspaceResponse {
  ok: true;
  dir: string;
  project: unknown;
}

export interface PushWorkspacePayload {
  problemId: number;
  dir?: string;
  profile?: string;
  sections?: string[];
  languages?: string[];
  commit?: boolean;
  commitMessage?: string;
  minorChanges?: boolean;
}

export interface PushWorkspaceResponse {
  ok: boolean;
  steps: unknown[];
}

export interface PublishWorkspacePayload extends Omit<PushWorkspacePayload, 'problemId'> {
  create?: boolean;
  problemId?: number;
}

export interface PublishWorkspaceResponse extends PushWorkspaceResponse {
  problemId: number;
  created: boolean;
  commitResult?: unknown;
}

export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface PickFileOptions {
  title?: string;
  filters?: FileFilter[];
}

export interface PickFileResult {
  path: string;
  name: string;
  base64: string;
  text?: string;
}

export interface SaveFileOptions {
  defaultName: string;
  dataBase64: string;
  filters?: FileFilter[];
}

export interface SaveFileResult {
  savedPath: string | null;
  canceled: boolean;
}

/**
 * Exact `window.pypDesktop` IPC contract exposed to the renderer via preload.cjs.
 */
export interface PypDesktopApi {
  readonly isDesktop: true;
  readonly platform: string;

  getHealth(): Promise<DesktopHealthResponse>;

  // Profiles & Config
  getProfiles(): Promise<DesktopProfilesResponse>;
  saveProfile(input: SaveProfileInput): Promise<SaveProfileResponse>;
  deleteProfile(name: string): Promise<DeleteProfileResponse>;
  activateProfile(name: string): Promise<ActivateProfileResponse>;
  testProfile(input: TestProfileInput): Promise<TestProfileResponse>;
  updateConfig(input: UpdateConfigInput): Promise<UpdateConfigResponse>;

  // Polygon API (direct IPC -> @pyp/core)
  getMethods(): Promise<unknown[]>;
  callPolygon(method: string, options?: CallPolygonOptions): Promise<CallPolygonResponse>;
  uploadPolygon(method: string, payload: UploadPolygonPayload): Promise<UploadPolygonResponse>;
  downloadPolygon(method: string, payload: DownloadPolygonPayload): Promise<DownloadPolygonResponse>;
  prefetchProblem(payload: PrefetchProblemPayload): Promise<PrefetchProblemBundle>;
  onPrefetchProgress(callback: (ev: PrefetchProgressEvent) => void): () => void;

  // Local Problem Workspace
  getWorkspace(dir?: string, view?: 'mcp-history'): Promise<GetWorkspaceResponse>;
  initWorkspace(opts?: Record<string, unknown>): Promise<InitWorkspaceResponse>;
  saveWorkspace(payload: SaveWorkspacePayload): Promise<SaveWorkspaceResponse>;
  saveWorkspaceResource(payload: SaveWorkspaceResourcePayload): Promise<SaveWorkspaceResourceResponse>;
  pullWorkspace(payload: PullWorkspacePayload): Promise<PullWorkspaceResponse>;
  pushWorkspace(payload: PushWorkspacePayload): Promise<PushWorkspaceResponse>;
  publishWorkspace(payload: PublishWorkspacePayload): Promise<PublishWorkspaceResponse>;

  // Native OS Desktop Features
  pickFolder(defaultPath?: string): Promise<string | null>;
  pickFile(options?: PickFileOptions): Promise<PickFileResult | null>;
  saveFile(options: SaveFileOptions): Promise<SaveFileResult>;
  openPath(targetPath: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  setNativeTheme(theme: NativeThemeMode): Promise<void>;
  onMenuAction(callback: (action: MenuAction, payload?: unknown) => void): () => void;

  // In-App Updater
  getUpdateState(): Promise<AppUpdateState>;
  checkForUpdates(): Promise<AppUpdateState>;
  downloadUpdate(): Promise<AppUpdateState>;
  installUpdate(): Promise<InstallUpdateResult>;
  onUpdateState(callback: (state: AppUpdateState) => void): () => void;
}

/**
 * Raw result returned by PypCoreClient.callRaw.
 */
export interface CoreRawCallResult {
  kind: 'json' | 'text' | 'binary';
  data?: unknown;
  text?: string;
  buffer?: Buffer;
  contentType?: string;
  filename?: string;
}

export interface CoreClientHandle {
  callRaw(
    method: string,
    params?: Record<string, unknown>,
    options?: {
      fileField?: string;
      fileName?: string;
      fileBuffer?: Buffer;
      mimeType?: string;
      expectBinary?: boolean;
    },
  ): Promise<CoreRawCallResult>;
  problemsList(): Promise<unknown[]>;
}

/**
 * Dependency-injectable bridge to @pyp/core used by IPC handlers.
 */
export interface PypCoreAdapter {
  getVersion(): string;
  getMethods(): unknown[];

  // Profiles & Config
  getProfilesState(): Promise<{
    active: string | null;
    defaultLang: string;
    workspaceDir?: string;
    profiles: DesktopProfileSummary[];
  }>;
  saveProfile(input: SaveProfileInput): Promise<{
    active: string | null;
    profile: DesktopProfileSummary;
  }>;
  deleteProfile(name: string): Promise<{ active: string | null }>;
  activateProfile(name: string): Promise<{ active: string }>;
  updateConfig(input: UpdateConfigInput): Promise<{ defaultLang: string; workspaceDir?: string }>;
  createClient(options?: {
    profile?: string;
    apiKey?: string;
    apiSecret?: string;
    apiUrl?: string;
  }): Promise<CoreClientHandle>;

  // Local Workspace
  workspaceExists(dir: string): Promise<boolean>;
  loadWorkspace(dir: string): Promise<unknown>;
  initWorkspace(dir: string, opts?: Record<string, unknown>): Promise<unknown>;
  saveWorkspace(dir: string, project: unknown): Promise<unknown>;
  pullWorkspace(
    client: CoreClientHandle,
    problemId: number,
    dir: string,
    opts?: { includeTests?: boolean; includeResources?: boolean },
  ): Promise<unknown>;
  pushWorkspace(
    client: CoreClientHandle,
    dir: string,
    opts: {
      problemId: number;
      sections?: string[];
      languages?: string[];
      commit?: boolean;
      commitMessage?: string;
      minorChanges?: boolean;
    },
  ): Promise<{ ok: boolean; steps: unknown[] }>;
  publishWorkspace(
    client: CoreClientHandle,
    dir: string,
    opts: Omit<PublishWorkspacePayload, 'dir' | 'profile'>,
  ): Promise<PublishWorkspaceResponse>;
}

export interface DesktopDialogApi {
  showOpenDialog(options: {
    title?: string;
    defaultPath?: string;
    filters?: FileFilter[];
    properties: Array<'openFile' | 'openDirectory' | 'createDirectory'>;
  }): Promise<{ canceled: boolean; filePaths: string[] }>;
  showSaveDialog(options: {
    title?: string;
    defaultPath?: string;
    filters?: FileFilter[];
  }): Promise<{ canceled: boolean; filePath?: string }>;
}

export interface DesktopShellApi {
  openPath(targetPath: string): Promise<string>;
  openExternal(url: string): Promise<void>;
  showItemInFolder?(targetPath: string): void;
}

export interface DesktopNativeThemeApi {
  setTheme(theme: NativeThemeMode): void | Promise<void>;
}

export interface DesktopUpdaterApi {
  getState(): AppUpdateState;
  checkForUpdates(options?: { silent?: boolean }): Promise<AppUpdateState>;
  downloadUpdate(): Promise<AppUpdateState>;
  installUpdate(): Promise<InstallUpdateResult>;
}

export interface DesktopFsStat {
  isDirectory(): boolean;
  isFile(): boolean;
  size: number;
}

export interface DesktopFsApi {
  mkdir(dirPath: string, options?: { recursive?: boolean }): Promise<string | undefined>;
  readFile(filePath: string): Promise<Buffer>;
  writeFile(filePath: string, data: Buffer): Promise<void>;
  stat?(filePath: string): Promise<DesktopFsStat>;
  realpath?(filePath: string): Promise<string>;
}
