import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type {
  AppUpdateState,
  CallPolygonOptions,
  DownloadPolygonPayload,
  MenuAction,
  NativeThemeMode,
  PickFileOptions,
  PrefetchProblemPayload,
  PrefetchProgressEvent,
  PullWorkspacePayload,
  PublishWorkspacePayload,
  PushWorkspacePayload,
  PypDesktopApi,
  SaveFileOptions,
  SaveProfileInput,
  SaveWorkspacePayload,
  SaveWorkspaceResourcePayload,
  TestProfileInput,
  UpdateConfigInput,
  UploadPolygonPayload,
} from './types.js';

// Note: Kept self-contained (zero relative runtime requires) so preload.cjs works
// seamlessly under Electron's strict sandbox: true & contextIsolation: true mode.
const CHANNELS = {
  GET_HEALTH: 'pyp:get-health',
  GET_PROFILES: 'pyp:get-profiles',
  SAVE_PROFILE: 'pyp:save-profile',
  DELETE_PROFILE: 'pyp:delete-profile',
  ACTIVATE_PROFILE: 'pyp:activate-profile',
  TEST_PROFILE: 'pyp:test-profile',
  UPDATE_CONFIG: 'pyp:update-config',
  GET_METHODS: 'pyp:get-methods',
  CALL_POLYGON: 'pyp:call-polygon',
  UPLOAD_POLYGON: 'pyp:upload-polygon',
  DOWNLOAD_POLYGON: 'pyp:download-polygon',
  PREFETCH_PROBLEM: 'pyp:polygon:prefetch-problem',
  PREFETCH_PROGRESS: 'pyp:polygon:prefetch-progress',
  GET_WORKSPACE: 'pyp:get-workspace',
  INIT_WORKSPACE: 'pyp:init-workspace',
  SAVE_WORKSPACE: 'pyp:save-workspace',
  SAVE_WORKSPACE_RESOURCE: 'pyp:save-workspace-resource',
  PULL_WORKSPACE: 'pyp:pull-workspace',
  PUSH_WORKSPACE: 'pyp:push-workspace',
  PUBLISH_WORKSPACE: 'pyp:publish-workspace',
  PICK_FOLDER: 'pyp:pick-folder',
  PICK_FILE: 'pyp:pick-file',
  SAVE_FILE: 'pyp:save-file',
  OPEN_PATH: 'pyp:open-path',
  OPEN_EXTERNAL: 'pyp:open-external',
  SET_NATIVE_THEME: 'pyp:window:set-theme',
  UPDATER_GET_STATE: 'pyp:updater:get-state',
  UPDATER_CHECK: 'pyp:updater:check',
  UPDATER_DOWNLOAD: 'pyp:updater:download',
  UPDATER_INSTALL: 'pyp:updater:install',
  UPDATER_STATE: 'pyp:updater:state',
  MENU_ACTION: 'pyp:menu-action',
} as const;

const api: PypDesktopApi = {
  isDesktop: true,
  platform: typeof process !== 'undefined' && process.platform ? process.platform : 'unknown',

  getHealth: () => ipcRenderer.invoke(CHANNELS.GET_HEALTH),

  // Profiles & Config
  getProfiles: () => ipcRenderer.invoke(CHANNELS.GET_PROFILES),
  saveProfile: (input: SaveProfileInput) => ipcRenderer.invoke(CHANNELS.SAVE_PROFILE, input),
  deleteProfile: (name: string) => ipcRenderer.invoke(CHANNELS.DELETE_PROFILE, name),
  activateProfile: (name: string) => ipcRenderer.invoke(CHANNELS.ACTIVATE_PROFILE, name),
  testProfile: (input: TestProfileInput) => ipcRenderer.invoke(CHANNELS.TEST_PROFILE, input),
  updateConfig: (input: UpdateConfigInput) => ipcRenderer.invoke(CHANNELS.UPDATE_CONFIG, input),

  // Polygon API
  getMethods: () => ipcRenderer.invoke(CHANNELS.GET_METHODS),
  callPolygon: (method: string, options?: CallPolygonOptions) =>
    ipcRenderer.invoke(CHANNELS.CALL_POLYGON, method, options),
  uploadPolygon: (method: string, payload: UploadPolygonPayload) =>
    ipcRenderer.invoke(CHANNELS.UPLOAD_POLYGON, method, payload),
  downloadPolygon: (method: string, payload: DownloadPolygonPayload) =>
    ipcRenderer.invoke(CHANNELS.DOWNLOAD_POLYGON, method, payload),
  prefetchProblem: (payload: PrefetchProblemPayload) =>
    ipcRenderer.invoke(CHANNELS.PREFETCH_PROBLEM, payload),
  onPrefetchProgress: (callback: (ev: PrefetchProgressEvent) => void) => {
    const listener = (_event: IpcRendererEvent, ev: PrefetchProgressEvent) => {
      callback(ev);
    };
    ipcRenderer.on(CHANNELS.PREFETCH_PROGRESS, listener);
    return () => {
      ipcRenderer.removeListener(CHANNELS.PREFETCH_PROGRESS, listener);
    };
  },

  // Local Problem Workspace
  getWorkspace: (dir?: string, view?: 'mcp-history') => view === 'mcp-history'
    ? ipcRenderer.invoke(CHANNELS.GET_WORKSPACE, dir, view)
    : ipcRenderer.invoke(CHANNELS.GET_WORKSPACE, dir),
  initWorkspace: (opts?: Record<string, unknown>) => ipcRenderer.invoke(CHANNELS.INIT_WORKSPACE, opts),
  saveWorkspace: (payload: SaveWorkspacePayload) => ipcRenderer.invoke(CHANNELS.SAVE_WORKSPACE, payload),
  saveWorkspaceResource: (payload: SaveWorkspaceResourcePayload) =>
    ipcRenderer.invoke(CHANNELS.SAVE_WORKSPACE_RESOURCE, payload),
  pullWorkspace: (payload: PullWorkspacePayload) => ipcRenderer.invoke(CHANNELS.PULL_WORKSPACE, payload),
  pushWorkspace: (payload: PushWorkspacePayload) => ipcRenderer.invoke(CHANNELS.PUSH_WORKSPACE, payload),
  publishWorkspace: (payload: PublishWorkspacePayload) => ipcRenderer.invoke(CHANNELS.PUBLISH_WORKSPACE, payload),

  // Native OS Desktop Features
  pickFolder: (defaultPath?: string) => ipcRenderer.invoke(CHANNELS.PICK_FOLDER, defaultPath),
  pickFile: (options?: PickFileOptions) => ipcRenderer.invoke(CHANNELS.PICK_FILE, options),
  saveFile: (options: SaveFileOptions) => ipcRenderer.invoke(CHANNELS.SAVE_FILE, options),
  openPath: (targetPath: string) => ipcRenderer.invoke(CHANNELS.OPEN_PATH, targetPath),
  openExternal: (url: string) => ipcRenderer.invoke(CHANNELS.OPEN_EXTERNAL, url),
  setNativeTheme: (theme: NativeThemeMode) => ipcRenderer.invoke(CHANNELS.SET_NATIVE_THEME, theme),

  onMenuAction: (callback: (action: MenuAction, payload?: unknown) => void) => {
    const listener = (_event: IpcRendererEvent, action: MenuAction, payload?: unknown) => {
      callback(action, payload);
    };
    ipcRenderer.on(CHANNELS.MENU_ACTION, listener);
    return () => {
      ipcRenderer.removeListener(CHANNELS.MENU_ACTION, listener);
    };
  },

  // In-App Updater
  getUpdateState: () => ipcRenderer.invoke(CHANNELS.UPDATER_GET_STATE),
  checkForUpdates: () => ipcRenderer.invoke(CHANNELS.UPDATER_CHECK),
  downloadUpdate: () => ipcRenderer.invoke(CHANNELS.UPDATER_DOWNLOAD),
  installUpdate: () => ipcRenderer.invoke(CHANNELS.UPDATER_INSTALL),
  onUpdateState: (callback: (state: AppUpdateState) => void) => {
    const listener = (_event: IpcRendererEvent, state: AppUpdateState) => {
      callback(state);
    };
    ipcRenderer.on(CHANNELS.UPDATER_STATE, listener);
    return () => {
      ipcRenderer.removeListener(CHANNELS.UPDATER_STATE, listener);
    };
  },
};

contextBridge.exposeInMainWorld('pypDesktop', api);
