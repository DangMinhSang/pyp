import type { MenuItemConstructorOptions } from 'electron';
import { UI_LOCALE_LIST, createTranslator, normalizeUiLocale } from '@pyp/i18n';
import type { MenuAction } from './types.js';

export interface MenuBuilderOptions {
  currentLang: string;
  platform?: NodeJS.Platform;
  appName?: string;
  appVersion?: string;
  onAction: (action: MenuAction, payload?: unknown) => void;
  onOpenExternal: (url: string) => void;
  onShowAbout?: () => void;
}

/**
 * Builds the native OS Application Menu template (File, Edit, View, Language, Help)
 * localized using `@pyp/i18n`. Pure function for easy unit testing.
 */
export function buildApplicationMenuTemplate(
  options: MenuBuilderOptions,
): MenuItemConstructorOptions[] {
  const isMac = (options.platform ?? process.platform) === 'darwin';
  const locale = normalizeUiLocale(options.currentLang, 'en');
  const t = createTranslator(locale);
  const appName = options.appName ?? t('app.title');

  const template: MenuItemConstructorOptions[] = [];

  if (isMac) {
    template.push({
      label: appName,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        {
          label: t('nav.settings'),
          accelerator: 'CmdOrCtrl+,',
          click: () => options.onAction('open-settings'),
        },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    });
  }

  // File Menu
  template.push({
    label: t('desktop.menuFile'),
    submenu: [
      {
        label: t('desktop.openWorkspaceFolder'),
        accelerator: 'CmdOrCtrl+O',
        click: () => options.onAction('open-workspace'),
      },
      {
        label: t('desktop.newLocalProblem'),
        accelerator: 'CmdOrCtrl+N',
        click: () => options.onAction('new-problem'),
      },
      {
        label: t('workspace.saveLocal'),
        accelerator: 'CmdOrCtrl+S',
        click: () => options.onAction('save-workspace'),
      },
      { type: 'separator' },
      {
        label: t('workspace.pullFromPolygon'),
        accelerator: 'CmdOrCtrl+Shift+L',
        click: () => options.onAction('pull-polygon'),
      },
      {
        label: t('workspace.pushToPolygon'),
        accelerator: 'CmdOrCtrl+Shift+P',
        click: () => options.onAction('push-polygon'),
      },
      { type: 'separator' },
      {
        label: t('nav.settings'),
        accelerator: 'CmdOrCtrl+,',
        click: () => options.onAction('open-settings'),
      },
      ...(isMac
        ? []
        : ([
            { type: 'separator' },
            {
              label: t('desktop.exit'),
              role: 'quit',
            },
          ] as MenuItemConstructorOptions[])),
    ],
  });

  // Edit Menu
  template.push({
    label: t('desktop.menuEdit'),
    submenu: [
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'delete' },
      { type: 'separator' },
      { role: 'selectAll' },
    ],
  });

  // View Menu
  template.push({
    label: t('desktop.menuView'),
    submenu: [
      { role: 'reload' },
      { role: 'forceReload' },
      {
        label: t('desktop.toggleDevTools'),
        role: 'toggleDevTools',
      },
      { type: 'separator' },
      { role: 'resetZoom' },
      { role: 'zoomIn' },
      { role: 'zoomOut' },
      { type: 'separator' },
      { role: 'togglefullscreen' },
      { type: 'separator' },
      {
        label: t('desktop.toggleTheme'),
        accelerator: 'CmdOrCtrl+Shift+T',
        click: () => options.onAction('toggle-theme'),
      },
    ],
  });

  // Language Menu
  template.push({
    label: t('desktop.menuLanguage'),
    submenu: UI_LOCALE_LIST.map((item) => ({
      label: `${item.nativeName} (${item.code})`,
      type: 'radio',
      checked: locale === item.code,
      click: () => options.onAction('set-language', item.code),
    })),
  });

  // Help Menu
  template.push({
    label: t('desktop.menuHelp'),
    submenu: [
      {
        label: t('updater.checkForUpdates'),
        click: () => options.onAction('check-updates'),
      },
      { type: 'separator' },
      {
        label: t('desktop.polygonApiDocs'),
        click: () => options.onOpenExternal('https://polygon.codeforces.com/docs/api'),
      },
      {
        label: 'Codeforces Polygon',
        click: () => options.onOpenExternal('https://polygon.codeforces.com'),
      },
      { type: 'separator' },
      {
        label: `${appName}${options.appVersion ? ` v${options.appVersion}` : ''}`,
        click: () => options.onShowAbout?.(),
      },
    ],
  });

  return template;
}
