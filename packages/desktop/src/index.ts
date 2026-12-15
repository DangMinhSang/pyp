export * from './types.js';
export {
  IPC_CHANNELS,
  MENU_ACTION_CHANNEL,
  PREFETCH_PROGRESS_CHANNEL,
  UPDATER_STATE_CHANNEL,
  sanitizeResourceFilename,
  tryDecodeUtf8Text,
  validateExternalUrl,
  validateNativeThemeMode,
  type IpcChannelName,
} from './channels.js';
export { parseCliArgs, type DesktopCliArgs } from './args.js';
export { createCoreAdapter } from './core-adapter.js';
export { prefetchProblemBundle } from './prefetch.js';
export {
  AppUpdater,
  DEFAULT_GITHUB_REPO,
  buildPortableUpdateScript,
  compareSemver,
  selectReleaseAsset,
  validateUpdateDownloadUrl,
  type AppUpdaterOptions,
  type GitHubReleaseAsset,
  type GitHubReleaseResponse,
} from './updater.js';
export {
  createIpcHandlers,
  registerIpcHandlers,
  type DesktopIpcHandlers,
  type IpcHandlerDeps,
} from './ipc.js';
export { buildApplicationMenuTemplate, type MenuBuilderOptions } from './menu.js';
export {
  launchDesktop,
  resolveDesktopPackageDir,
  resolveElectronBinary,
  type LaunchDesktopOptions,
} from './launch.js';
