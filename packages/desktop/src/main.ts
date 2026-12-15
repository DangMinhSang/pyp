import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, shell } from 'electron';
import { parseCliArgs } from './args.js';
import { MENU_ACTION_CHANNEL, validateExternalUrl } from './channels.js';
import { createCoreAdapter } from './core-adapter.js';
import { createIpcHandlers, registerIpcHandlers } from './ipc.js';
import { buildApplicationMenuTemplate } from './menu.js';
import type { DesktopDialogApi, DesktopShellApi, MenuAction } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_TITLE = 'PYP — Push Your Problem';

let mainWindow: BrowserWindow | null = null;
let activeHandlers: ReturnType<typeof createIpcHandlers> | null = null;
let currentLang = 'en';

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

function buildMissingUiFallbackHtml(searchedPath: string): string {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${APP_TITLE}</title>
  <style>
    body {
      margin: 0; font-family: system-ui, -apple-system, Segoe UI, sans-serif;
      background: #0b1120; color: #e2e8f0;
      display: flex; align-items: center; justify-content: center; height: 100vh;
    }
    .card {
      max-width: 560px; padding: 32px; border-radius: 16px;
      background: #111827; border: 1px solid #334155;
      box-shadow: 0 20px 50px rgba(0,0,0,0.45);
    }
    h1 { margin-top: 0; font-size: 20px; color: #38bdf8; }
    code {
      display: inline-block; padding: 4px 8px; border-radius: 6px;
      background: #1e293b; color: #f8fafc; font-size: 13px;
    }
    p { line-height: 1.6; color: #cbd5e1; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${APP_TITLE}</h1>
    <p>The desktop UI bundle (<code>packages/web/dist/index.html</code>) was not found.</p>
    <p>Run <code>npm run build</code> from the workspace root (or set <code>PYP_DEV_URL=http://localhost:5173</code> during development) and relaunch.</p>
    <p style="font-size:12px;color:#94a3b8;">Searched: ${searchedPath.replace(/</g, '&lt;')}</p>
  </div>
</body>
</html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function sendMenuAction(action: MenuAction, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(MENU_ACTION_CHANNEL, action, payload);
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
  smokeTest: boolean;
  version: string;
}): Promise<BrowserWindow> {
  const preloadPath = path.join(__dirname, 'preload.cjs');
  const iconPath = resolveIconPath();
  const icon = iconPath ? nativeImage.createFromPath(iconPath) : undefined;

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0b1120',
    title: APP_TITLE,
    icon: icon && !icon.isEmpty() ? icon : iconPath,
    show: false,
    autoHideMenuBar: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow = win;

  // Prevent white flash on launch (unless running hidden smoke test)
  if (!options.smokeTest) {
    let shown = false;
    const showWin = () => {
      if (!shown && !win.isDestroyed()) {
        shown = true;
        win.show();
      }
    };
    win.once('ready-to-show', showWin);
    setTimeout(showWin, 3000);
  }

  // Open external links in OS default browser instead of spawning new Electron windows
  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const safeUrl = validateExternalUrl(url);
      void shell.openExternal(safeUrl);
    } catch {
      // Block unsafe protocols
    }
    return { action: 'deny' };
  });

  // Restrict in-window navigation to our own file:// UI or configured devUrl origin
  const allowedOrigin = options.devUrl ? new URL(options.devUrl).origin : null;
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (targetUrl.startsWith('file://') || targetUrl.startsWith('data:text/html')) {
      return;
    }
    if (allowedOrigin) {
      try {
        if (new URL(targetUrl).origin === allowedOrigin) {
          return;
        }
      } catch {
        // Fall through to preventDefault
      }
    }
    event.preventDefault();
    try {
      const safeUrl = validateExternalUrl(targetUrl);
      void shell.openExternal(safeUrl);
    } catch {
      // Blocked
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  if (options.devUrl) {
    await win.loadURL(options.devUrl);
  } else {
    const htmlPath = resolveRendererHtmlPath();
    if (htmlPath) {
      await win.loadFile(htmlPath);
    } else {
      await win.loadURL(
        buildMissingUiFallbackHtml(path.resolve(__dirname, '../../web/dist/index.html')),
      );
    }
  }

  return win;
}

async function bootstrap(): Promise<void> {
  const cliArgs = parseCliArgs(process.argv.slice(1), process.env, process.cwd());
  const core = createCoreAdapter();
  const version = core.getVersion();

  let savedWorkspaceDir: string | undefined;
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
  };

  const handlers = createIpcHandlers({
    core,
    dialog: dialogApi,
    shell: shellApi,
    initialWorkspaceDir: cliArgs.workspaceDir ?? savedWorkspaceDir,
    onLanguageChanged: (lang) => {
      currentLang = lang;
      installApplicationMenu(version);
    },
  });
  activeHandlers = handlers;

  registerIpcHandlers(ipcMain, handlers);
  installApplicationMenu(version);

  const win = await createMainWindow({
    devUrl: cliArgs.devUrl,
    smokeTest: cliArgs.smokeTest,
    version,
  });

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
          return {
            ok: Boolean(health && health.ok && health.isDesktop === true),
            platform: bridge.platform,
            health,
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
  }
}

app.setName(APP_TITLE);

// Single-instance lock (skipped during isolated smoke tests)
const cliPreview = parseCliArgs(process.argv.slice(1), process.env, process.cwd());
const hasLock = cliPreview.smokeTest ? true : app.requestSingleInstanceLock();

if (!hasLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv, workingDirectory) => {
    const secondArgs = parseCliArgs(argv.slice(1), process.env, workingDirectory);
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
        smokeTest: false,
        version: core.getVersion(),
      });
    }
  });
}
