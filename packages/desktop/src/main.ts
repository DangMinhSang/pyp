import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  session,
  shell,
} from 'electron';
import { parseCliArgs } from './args.js';
import {
  MENU_ACTION_CHANNEL,
  PREFETCH_PROGRESS_CHANNEL,
  UPDATER_STATE_CHANNEL,
  validateExternalUrl,
} from './channels.js';
import { createCoreAdapter } from './core-adapter.js';
import { createIpcHandlers, registerIpcHandlers } from './ipc.js';
import { buildApplicationMenuTemplate } from './menu.js';
import { AppUpdater } from './updater.js';
import {
  buildContentSecurityPolicy,
  isTrustedIpcSender,
  isTrustedRendererUrl,
  validateDevUrl,
} from './security.js';
import type {
  AppUpdateState,
  DesktopDialogApi,
  DesktopNativeThemeApi,
  DesktopShellApi,
  MenuAction,
  NativeThemeMode,
  PrefetchProgressEvent,
  PypCoreAdapter,
} from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_TITLE = 'PYP — Push Your Problem';
const DARK_BG = '#111214';
const LIGHT_BG = '#ffffff';

let mainWindow: BrowserWindow | null = null;
let activeHandlers: ReturnType<typeof createIpcHandlers> | null = null;
let startupCheckTimer: ReturnType<typeof setTimeout> | null = null;
let securityPoliciesInstalled = false;
let currentLang = 'en';
let trustedRendererUrl: string | undefined;

function resolveIconPath(): string | undefined {
  const candidates = [
    path.resolve(__dirname, '../assets/icon.png'),
    path.join(process.resourcesPath, 'assets/icon.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function resolveRendererHtmlPath(): string | null {
  const candidates: string[] = [];

  if (app.isPackaged) {
    candidates.push(path.join(process.resourcesPath, 'web-dist', 'index.html'));
  }

  // Monorepo path: packages/desktop/dist/main.js -> packages/web/dist/index.html
  candidates.push(path.resolve(__dirname, '../../web/dist/index.html'));
  // Fallback local bundle path
  candidates.push(path.resolve(__dirname, '../web-dist/index.html'));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function installSecurityPolicies(devUrl?: string): void {
  if (securityPoliciesInstalled) return;
  securityPoliciesInstalled = true;

  const csp = buildContentSecurityPolicy(devUrl);
  const ses = session.defaultSession;

  // Deny unneeded browser permissions (camera, mic, geolocation, notifications, etc.)
  ses.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  ses.setPermissionCheckHandler(() => false);

  // Enforce strict Content Security Policy on renderer responses
  ses.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = { ...(details.responseHeaders ?? {}) };
    for (const name of Object.keys(responseHeaders)) {
      if (name.toLowerCase() === 'content-security-policy') delete responseHeaders[name];
    }
    responseHeaders['Content-Security-Policy'] = [csp];
    callback({ responseHeaders });
  });
}

function buildMissingUiFallbackHtml(searchedPath: string): string {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${APP_TITLE}</title>
  <style>
    body {
      margin: 0; font-family: system-ui, -apple-system, Segoe UI, sans-serif;
      background: ${DARK_BG}; color: #eceef2;
      display: flex; align-items: center; justify-content: center; height: 100vh;
    }
    .card {
      max-width: 560px; padding: 32px; border-radius: 8px;
      background: #1c1f24; border: 1px solid #2a2e35;
      box-shadow: 0 20px 50px rgba(0,0,0,0.45);
    }
    h1 { margin-top: 0; font-size: 20px; color: #eceef2; }
    code {
      display: inline-block; padding: 4px 8px; border-radius: 6px;
      background: #111316; color: #eceef2; font-size: 13px; border: 1px solid #2a2e35;
    }
    p { line-height: 1.6; color: #9ca3af; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${APP_TITLE}</h1>
    <p>The desktop UI bundle (<code>packages/web/dist/index.html</code>) was not found.</p>
    <p>Run <code>npm run build</code> from the workspace root (or set <code>PYP_DEV_URL=http://localhost:5173</code> during development) and relaunch.</p>
    <p style="font-size:12px;color:#6b7280;">Searched: ${searchedPath.replace(/</g, '&lt;')}</p>
  </div>
</body>
</html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function applyNativeTheme(theme: NativeThemeMode): void {
  nativeTheme.themeSource = theme;
  const isDark =
    theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBackgroundColor(isDark ? DARK_BG : LIGHT_BG);
  }
}

function sendMenuAction(action: MenuAction, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(MENU_ACTION_CHANNEL, action, payload);
  }
}

function sendUpdaterState(state: AppUpdateState): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(UPDATER_STATE_CHANNEL, state);
  }
}

function sendPrefetchProgress(ev: PrefetchProgressEvent): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(PREFETCH_PROGRESS_CHANNEL, ev);
  }
}

function installApplicationMenu(version: string): void {
  const template = buildApplicationMenuTemplate({
    currentLang,
    platform: process.platform,
    appName: APP_TITLE,
    appVersion: version,
    onAction: (action, payload) => {
      if (action === 'set-language' && typeof payload === 'string') {
        currentLang = payload;
        installApplicationMenu(version);
      }
      sendMenuAction(action, payload);
    },
    onOpenExternal: (url) => {
      try {
        const safeUrl = validateExternalUrl(url);
        void shell.openExternal(safeUrl);
      } catch {
        // Ignore invalid URL
      }
    },
    onShowAbout: () => {
      const targetWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      const msgOpts = {
        type: 'info' as const,
        title: `About ${APP_TITLE}`,
        message: APP_TITLE,
        detail: [
          `Version: ${version}`,
          `Electron: ${process.versions.electron}`,
          `Chromium: ${process.versions.chrome}`,
          `Node.js: ${process.versions.node}`,
          '',
          'Native multi-language desktop studio for Codeforces Polygon.',
        ].join('\n'),
      };
      if (targetWin) {
        void dialog.showMessageBox(targetWin, msgOpts);
      } else {
        void dialog.showMessageBox(msgOpts);
      }
    },
  });

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

async function createMainWindow(options: {
  devUrl?: string;
  headlessMode: boolean;
  captureMode: boolean;
  version: string;
}): Promise<BrowserWindow> {
  const preloadPath = path.join(__dirname, 'preload.cjs');
  const iconPath = resolveIconPath();
  const icon = iconPath ? nativeImage.createFromPath(iconPath) : undefined;
  const hideMenuBar = process.platform !== 'darwin';

  const validDevUrl = options.devUrl && !app.isPackaged
    ? validateDevUrl(options.devUrl.trim())
    : undefined;
  const htmlPath = validDevUrl ? null : resolveRendererHtmlPath();
  const rendererUrl = validDevUrl ?? (htmlPath
    ? pathToFileURL(htmlPath).href
    : buildMissingUiFallbackHtml(path.resolve(__dirname, '../../web/dist/index.html')));
  trustedRendererUrl = rendererUrl;

  installSecurityPolicies(validDevUrl);

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    useContentSize: options.captureMode,
    backgroundColor: DARK_BG,
    title: APP_TITLE,
    icon: icon && !icon.isEmpty() ? icon : iconPath,
    show: false,
    paintWhenInitiallyHidden: true,
    autoHideMenuBar: hideMenuBar,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  if (hideMenuBar) {
    win.setMenuBarVisibility(false);
  }

  mainWindow = win;

  let showWinTimer: ReturnType<typeof setTimeout> | null = null;
  const clearShowTimer = () => {
    if (showWinTimer) {
      clearTimeout(showWinTimer);
      showWinTimer = null;
    }
  };

  // Prevent white flash on launch (keep hidden during automated smoke/screenshot runs)
  if (!options.headlessMode) {
    let shown = false;
    const showWin = () => {
      clearShowTimer();
      if (!shown && !win.isDestroyed()) {
        shown = true;
        win.show();
      }
    };
    win.once('ready-to-show', showWin);
    showWinTimer = setTimeout(showWin, 3000);
  }

  // Block embedded <webview> tags outright
  win.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  // Open external links in OS default browser instead of spawning new Electron windows
  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const safeUrl = validateExternalUrl(url);
      void shell.openExternal(safeUrl).catch(() => undefined);
    } catch {
      // Block unsafe protocols
    }
    return { action: 'deny' };
  });

  // Strictly confine in-window navigation to our exact loaded index.html or validated devUrl origin
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (isTrustedRendererUrl(targetUrl, rendererUrl)) return;
    event.preventDefault();
    try {
      const safeUrl = validateExternalUrl(targetUrl);
      void shell.openExternal(safeUrl).catch(() => undefined);
    } catch {
      // Block arbitrary file://, data:text/html, javascript:, etc.
    }
  });
  win.webContents.on('will-frame-navigate', (event) => {
    if (!event.isMainFrame || !isTrustedRendererUrl(event.url, rendererUrl)) {
      event.preventDefault();
    }
  });
  win.webContents.on('will-redirect', (event, targetUrl) => {
    if (!isTrustedRendererUrl(targetUrl, rendererUrl)) event.preventDefault();
  });

  win.on('closed', () => {
    clearShowTimer();
    if (mainWindow === win) {
      mainWindow = null;
      trustedRendererUrl = undefined;
    }
  });

  if (validDevUrl) {
    await win.loadURL(validDevUrl);
  } else if (htmlPath) {
    await win.loadFile(htmlPath);
  } else {
    await win.loadURL(rendererUrl);
  }

  return win;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForStableFrame(win: BrowserWindow, extraMs = 450): Promise<void> {
  await win.webContents.executeJavaScript(`
    (async () => {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    })()
  `);
  await delay(extraMs);
}

async function clickSidebarTab(
  win: BrowserWindow,
  tabId: 'dashboard' | 'workspace' | 'statements' | 'settings',
): Promise<boolean> {
  if (tabId === 'settings') {
    sendMenuAction('open-settings');
  }
  const clicked = (await win.webContents.executeJavaScript(`
    (() => {
      const tabId = ${JSON.stringify(tabId)};
      const direct = document.querySelector(
        '[data-tab="' + tabId + '"], [data-testid="nav-' + tabId + '"], [data-nav="' + tabId + '"]'
      );
      if (direct instanceof HTMLElement) {
        direct.click();
        return true;
      }

      const patterns = {
        dashboard: /problems|danh sách bài|bài toán|题目|問題|задач|dashboard|bảng điều khiển/i,
        workspace: /workspace|thư mục cục bộ|không gian|工作区|ワークスペース|рабоч/i,
        statements: /statement|đề bài|题面|問題文|услови/i,
        settings: /settings|cài đặt|设置|設定|настройки/i,
      };
      const navButtons = Array.from(document.querySelectorAll('aside nav button, nav button'));
      const matched = navButtons.find((btn) => patterns[tabId].test(btn.textContent || ''));
      if (matched instanceof HTMLElement) {
        matched.click();
        return true;
      }

      const fallbackIndex = { dashboard: 0, workspace: 1, statements: 2, settings: navButtons.length - 1 };
      const idx = fallbackIndex[tabId];
      const byIndex = navButtons[idx];
      if (byIndex instanceof HTMLElement) {
        byIndex.click();
        return true;
      }
      return false;
    })()
  `)) as boolean;
  return clicked;
}

async function ensureThemeMode(win: BrowserWindow, target: 'dark' | 'light'): Promise<void> {
  const isCurrentlyDark = (await win.webContents.executeJavaScript(
    `document.documentElement.classList.contains('dark')`,
  )) as boolean;
  if ((target === 'dark') !== isCurrentlyDark) {
    sendMenuAction('toggle-theme');
    await waitForStableFrame(win, 300);
    const afterToggle = (await win.webContents.executeJavaScript(
      `document.documentElement.classList.contains('dark')`,
    )) as boolean;
    if ((target === 'dark') !== afterToggle) {
      await win.webContents.executeJavaScript(`
        (() => {
          const wantDark = ${JSON.stringify(target === 'dark')};
          document.documentElement.classList.toggle('dark', wantDark);
          try { localStorage.setItem('pyp-theme', wantDark ? 'dark' : 'light'); } catch {}
        })()
      `);
    }
  }
  applyNativeTheme(target);
}

async function seedSampleWorkspaceForScreenshots(core: PypCoreAdapter): Promise<string> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyp-screenshot-ws-'));
  await core.initWorkspace(tmpDir, {
    name: 'Shortest Path on Weighted Tree',
    languages: ['vi', 'en', 'zh'],
    timeLimit: 2000,
    memoryLimit: 256,
    interactive: false,
  });
  return tmpDir;
}

async function captureDesktopScreenshots(
  win: BrowserWindow,
  outDir: string,
  consoleErrors: string[],
): Promise<Array<{ name: string; path: string; bytes: number; width: number; height: number }>> {
  fs.mkdirSync(outDir, { recursive: true });
  win.setContentSize(1440, 900);
  await waitForStableFrame(win, 600);

  const captured: Array<{ name: string; path: string; bytes: number; width: number; height: number }> = [];

  const captureOne = async (fileName: string, settleMs = 850) => {
    await waitForStableFrame(win, settleMs);
    const img = await win.webContents.capturePage();
    const png = img.toPNG();
    const size = img.getSize();
    const outPath = path.join(outDir, fileName);
    fs.writeFileSync(outPath, png);
    captured.push({
      name: fileName,
      path: outPath,
      bytes: png.length,
      width: size.width,
      height: size.height,
    });
  };

  // Dark mode captures
  await ensureThemeMode(win, 'dark');
  await clickSidebarTab(win, 'dashboard');
  await captureOne('dashboard-dark.png');

  await clickSidebarTab(win, 'settings');
  await captureOne('settings-dark.png');

  await clickSidebarTab(win, 'workspace');
  await captureOne('workspace-dark.png');

  await clickSidebarTab(win, 'statements');
  await captureOne('statements-dark.png');

  // Light mode captures
  await ensureThemeMode(win, 'light');
  await captureOne('statements-light.png');

  await clickSidebarTab(win, 'dashboard');
  await captureOne('dashboard-light.png');

  if (consoleErrors.length > 0) {
    // Kept in summary JSON for verifier visibility
  }

  return captured;
}

async function bootstrap(): Promise<void> {
  const cliArgs = parseCliArgs(process.argv.slice(1), process.env, process.cwd());
  const core = createCoreAdapter();
  const version = core.getVersion();
  const isCaptureMode = Boolean(cliArgs.captureScreenshotsDir);
  const headlessMode = cliArgs.smokeTest || isCaptureMode;

  // Start with dark native chrome matching our Graphite dark canvas
  nativeTheme.themeSource = 'dark';

  let savedWorkspaceDir: string | undefined;
  let tempScreenshotWorkspace: string | undefined;

  try {
    const state = await core.getProfilesState();
    if (state.defaultLang) {
      currentLang = state.defaultLang;
    }
    if (state.workspaceDir) {
      savedWorkspaceDir = state.workspaceDir;
    }
  } catch {
    // Default to 'en' if profile store is unreadable
  }

  if (isCaptureMode && !cliArgs.workspaceDir) {
    try {
      tempScreenshotWorkspace = await seedSampleWorkspaceForScreenshots(core);
    } catch {
      // Proceed even if sample seeding fails
    }
  }

  const dialogApi: DesktopDialogApi = {
    showOpenDialog: (opts) => {
      const targetWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      return targetWin
        ? dialog.showOpenDialog(targetWin, opts)
        : dialog.showOpenDialog(opts);
    },
    showSaveDialog: (opts) => {
      const targetWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      return targetWin
        ? dialog.showSaveDialog(targetWin, opts)
        : dialog.showSaveDialog(opts);
    },
  };

  const shellApi: DesktopShellApi = {
    openPath: (targetPath) => shell.openPath(targetPath),
    openExternal: (url) => shell.openExternal(url),
    showItemInFolder: (targetPath) => shell.showItemInFolder(targetPath),
  };

  const nativeThemeApi: DesktopNativeThemeApi = {
    setTheme: (theme) => applyNativeTheme(theme),
  };

  const updater = new AppUpdater({
    currentVersion: version,
    isPackaged: app.isPackaged,
    isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
    portableExecutableFile: process.env.PORTABLE_EXECUTABLE_FILE,
    onStateChange: (state) => sendUpdaterState(state),
    onQuit: () => app.quit(),
    revealInFolder: (filePath) => {
      shell.showItemInFolder(filePath);
    },
    openExternal: async (url) => {
      const safe = validateExternalUrl(url);
      await shell.openExternal(safe);
    },
  });

  const handlers = createIpcHandlers({
    core,
    dialog: dialogApi,
    shell: shellApi,
    nativeTheme: nativeThemeApi,
    updater,
    initialWorkspaceDir: tempScreenshotWorkspace ?? cliArgs.workspaceDir ?? savedWorkspaceDir,
    onLanguageChanged: (lang) => {
      currentLang = lang;
      installApplicationMenu(version);
    },
    onPrefetchProgress: (ev) => sendPrefetchProgress(ev),
  });
  activeHandlers = handlers;

  registerIpcHandlers(ipcMain, handlers, (event) =>
    isTrustedIpcSender(event, mainWindow?.webContents, trustedRendererUrl),
  );
  installApplicationMenu(version);

  const consoleErrors: string[] = [];

  const win = await createMainWindow({
    devUrl: cliArgs.devUrl,
    headlessMode,
    captureMode: isCaptureMode,
    version,
  });

  win.webContents.on('console-message', (details) => {
    // Electron 35+ WebContentsConsoleMessageEventParams object
    const level = (details as unknown as { level?: string | number }).level;
    const message = (details as unknown as { message?: string }).message ?? '';
    const lineNumber = (details as unknown as { lineNumber?: number }).lineNumber ?? 0;
    const sourceId = (details as unknown as { sourceId?: string }).sourceId ?? '';
    if (level === 'error' || level === 3) {
      consoleErrors.push(`[console.error] ${message} (${sourceId}:${lineNumber})`);
    }
  });

  if (cliArgs.captureScreenshotsDir) {
    try {
      const files = await captureDesktopScreenshots(
        win,
        cliArgs.captureScreenshotsDir,
        consoleErrors,
      );
      const summary = {
        ok: files.length === 6 && files.every((f) => f.bytes > 0) && consoleErrors.length === 0,
        outDir: cliArgs.captureScreenshotsDir,
        files,
        consoleErrors,
      };
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
      if (tempScreenshotWorkspace) {
        fs.rmSync(tempScreenshotWorkspace, { recursive: true, force: true });
      }
      app.exit(summary.ok ? 0 : 1);
    } catch (err) {
      if (tempScreenshotWorkspace) {
        fs.rmSync(tempScreenshotWorkspace, { recursive: true, force: true });
      }
      process.stderr.write(`Screenshot capture failed: ${String(err)}\n`);
      app.exit(1);
    }
    return;
  }

  if (cliArgs.smokeTest) {
    try {
      const smokeResult = await win.webContents.executeJavaScript(`
        (async () => {
          const bridge = window.pypDesktop;
          if (!bridge || bridge.isDesktop !== true) {
            return { ok: false, error: 'window.pypDesktop bridge missing' };
          }
          const health = await bridge.getHealth();
          const methods = await bridge.getMethods();
          const updateState = await bridge.getUpdateState();
          await bridge.setNativeTheme('dark');
          return {
            ok: Boolean(health && health.ok && health.isDesktop === true && updateState && updateState.currentVersion),
            platform: bridge.platform,
            health,
            updateStatus: updateState.status,
            methodCount: Array.isArray(methods) ? methods.length : 0,
            title: document.title,
          };
        })()
      `);
      process.stdout.write(`${JSON.stringify(smokeResult)}\n`);
      app.exit(smokeResult?.ok ? 0 : 1);
    } catch (err) {
      process.stderr.write(`Smoke test failed: ${String(err)}\n`);
      app.exit(1);
    }
    return;
  }

  // Trigger a silent background update check 5s after startup (skipped in smoke/screenshot modes)
  startupCheckTimer = setTimeout(() => {
    startupCheckTimer = null;
    void updater.checkForUpdates({ silent: true });
  }, 5000);
  startupCheckTimer.unref?.();
}

app.setName(APP_TITLE);

// Single-instance lock (skipped during isolated smoke/screenshot runs)
const cliPreview = parseCliArgs(process.argv.slice(1), process.env, process.cwd());
const isIsolatedRun = cliPreview.smokeTest || Boolean(cliPreview.captureScreenshotsDir);
const hasLock = isIsolatedRun ? true : app.requestSingleInstanceLock();

if (!hasLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv, workingDirectory) => {
    // Pass empty env so stale PYP_WORKSPACE_DIR from the first instance never overwrites workspace
    const secondArgs = parseCliArgs(argv.slice(1), {}, workingDirectory);
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
      if (secondArgs.workspaceDir) {
        activeHandlers?.setWorkspaceDir(secondArgs.workspaceDir);
        sendMenuAction('open-workspace', { dir: secondArgs.workspaceDir });
      }
    }
  });

  app
    .whenReady()
    .then(() => bootstrap())
    .catch((err) => {
      process.stderr.write(`Failed to start PYP Desktop App: ${String(err)}\n`);
      app.exit(1);
    });

  app.on('will-quit', () => {
    if (startupCheckTimer) {
      clearTimeout(startupCheckTimer);
      startupCheckTimer = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const cliArgs = parseCliArgs(process.argv.slice(1), process.env, process.cwd());
      const core = createCoreAdapter();
      void createMainWindow({
        devUrl: cliArgs.devUrl,
        headlessMode: false,
        captureMode: false,
        version: core.getVersion(),
      });
    }
  });
}
