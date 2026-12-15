export * from './types.js';
export {
  IPC_CHANNELS,
  MENU_ACTION_CHANNEL,
  sanitizeResourceFilename,
  tryDecodeUtf8Text,
  validateExternalUrl,
  type IpcChannelName,
} from './channels.js';
export { parseCliArgs, type DesktopCliArgs } from './args.js';
export { createCoreAdapter } from './core-adapter.js';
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
