import path from 'node:path';

export const IPC_CHANNELS = {
  // Health
  GET_HEALTH: 'pyp:get-health',

  // Profiles & Config
  GET_PROFILES: 'pyp:get-profiles',
  SAVE_PROFILE: 'pyp:save-profile',
  DELETE_PROFILE: 'pyp:delete-profile',
  ACTIVATE_PROFILE: 'pyp:activate-profile',
  TEST_PROFILE: 'pyp:test-profile',
  UPDATE_CONFIG: 'pyp:update-config',

  // Polygon API
  GET_METHODS: 'pyp:get-methods',
  CALL_POLYGON: 'pyp:call-polygon',
  UPLOAD_POLYGON: 'pyp:upload-polygon',
  DOWNLOAD_POLYGON: 'pyp:download-polygon',
  PREFETCH_PROBLEM: 'pyp:polygon:prefetch-problem',

  // Local Problem Workspace
  GET_WORKSPACE: 'pyp:get-workspace',
  INIT_WORKSPACE: 'pyp:init-workspace',
  SAVE_WORKSPACE: 'pyp:save-workspace',
  SAVE_WORKSPACE_RESOURCE: 'pyp:save-workspace-resource',
  PULL_WORKSPACE: 'pyp:pull-workspace',
  PUSH_WORKSPACE: 'pyp:push-workspace',
  PUBLISH_WORKSPACE: 'pyp:publish-workspace',

  // Native OS Desktop Features
  PICK_FOLDER: 'pyp:pick-folder',
  PICK_FILE: 'pyp:pick-file',
  SAVE_FILE: 'pyp:save-file',
  OPEN_PATH: 'pyp:open-path',
  OPEN_EXTERNAL: 'pyp:open-external',
  SET_NATIVE_THEME: 'pyp:window:set-theme',

  // In-App Updater
  UPDATER_GET_STATE: 'pyp:updater:get-state',
  UPDATER_CHECK: 'pyp:updater:check',
  UPDATER_DOWNLOAD: 'pyp:updater:download',
  UPDATER_INSTALL: 'pyp:updater:install',
} as const;

export const MENU_ACTION_CHANNEL = 'pyp:menu-action' as const;
export const UPDATER_STATE_CHANNEL = 'pyp:updater:state' as const;
export const PREFETCH_PROGRESS_CHANNEL = 'pyp:polygon:prefetch-progress' as const;

export type IpcChannelName = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

const WINDOWS_ILLEGAL_CHARS_RE = /[<>:"|?*\x00-\x1f\x7f]/;
const WINDOWS_RESERVED_DEVICE_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

/**
 * Validates that a URL is safe to open externally (only http:// or https://).
 */
export function validateExternalUrl(rawUrl: string): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('External URL must be a non-empty string');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Blocked unsafe URL protocol "${parsed.protocol}". Only http:// and https:// are allowed.`);
  }
  return parsed.toString();
}

/**
 * Prevents path traversal, Windows illegal NTFS characters/ADS, and Windows
 * reserved device names while allowing valid filenames containing interior `..`
 * (e.g., `diagram..v2.png`).
 */
export function sanitizeResourceFilename(rawName: string): string {
  if (typeof rawName !== 'string' || !rawName.trim()) {
    throw new Error('Resource filename must be a non-empty string');
  }
  const trimmed = rawName.trim();
  if (trimmed.includes('/') || trimmed.includes('\\')) {
    throw new Error(`Resource filename must not contain path separators: ${rawName}`);
  }
  if (trimmed === '.' || trimmed === '..') {
    throw new Error(`Invalid resource filename: ${rawName}`);
  }
  if (WINDOWS_ILLEGAL_CHARS_RE.test(trimmed)) {
    throw new Error(`Resource filename contains illegal characters: ${rawName}`);
  }
  if (/[. ]$/.test(trimmed)) {
    throw new Error(`Resource filename must not end with a dot or space: ${rawName}`);
  }
  if (WINDOWS_RESERVED_DEVICE_RE.test(trimmed)) {
    throw new Error(`Resource filename uses a reserved Windows device name: ${rawName}`);
  }
  const base = path.basename(trimmed);
  if (!base || base !== trimmed) {
    throw new Error(`Invalid resource filename: ${rawName}`);
  }
  return base;
}

export function validateNativeThemeMode(raw: unknown): 'dark' | 'light' | 'system' {
  if (raw === 'dark' || raw === 'light' || raw === 'system') {
    return raw;
  }
  throw new Error(`Invalid native theme mode "${String(raw)}". Expected 'dark', 'light', or 'system'.`);
}

/**
 * Detects whether a Buffer is likely plain UTF-8 text (no NUL bytes, reasonable size).
 */
export function tryDecodeUtf8Text(buf: Buffer, maxBytes = 10 * 1024 * 1024): string | undefined {
  if (buf.length > maxBytes) {
    return undefined;
  }
  const sampleLen = Math.min(buf.length, 8192);
  for (let i = 0; i < sampleLen; i++) {
    if (buf[i] === 0) {
      return undefined;
    }
  }
  return buf.toString('utf8');
}
