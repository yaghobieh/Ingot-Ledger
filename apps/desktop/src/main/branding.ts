import type { AboutPanelOptionsOptions, MenuItemConstructorOptions } from 'electron';

/** The name the Dock, the menu bar, the About panel and the Windows taskbar show. Also what Electron derives the user data folder from. */
export const APP_NAME = 'Ingot Ledger';
export const APP_COPYRIGHT = 'Copyright © 2026 Ingot';
export const APP_WEBSITE = 'https://ingotide.com';

export interface MenuHandlers {
  platform: NodeJS.Platform;
  /** The app is run from source (dev tools and reload are offered only then). */
  dev: boolean;
  /** Shows the About panel (a dialog where the OS has no native panel). */
  showAbout: () => void;
}

export function aboutOptions(version: string, iconPath: string): AboutPanelOptionsOptions {
  return {
    applicationName: APP_NAME,
    applicationVersion: version,
    // macOS shows "Version <applicationVersion> (<version>)": the build number is the same, so only one shows.
    version,
    copyright: APP_COPYRIGHT,
    website: APP_WEBSITE,
    iconPath,
  };
}

/**
 * The application menu. On macOS its first item is the app menu named "Ingot Ledger" (About, Services, Hide, Quit); the Edit menu
 * must exist there or Cmd+C / Cmd+V / Cmd+A do nothing in the window. On Windows and Linux the same actions live in File and Help.
 */
export function buildMenuTemplate(h: MenuHandlers): MenuItemConstructorOptions[] {
  const mac = h.platform === 'darwin';
  const edit: MenuItemConstructorOptions = {
    label: 'Edit',
    submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }],
  };
  const view: MenuItemConstructorOptions = {
    label: 'View',
    submenu: [
      ...(h.dev ? ([{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }] as MenuItemConstructorOptions[]) : []),
      { role: 'resetZoom' },
      { role: 'zoomIn' },
      { role: 'zoomOut' },
      { type: 'separator' },
      { role: 'togglefullscreen' },
    ],
  };
  if (mac) {
    return [
      {
        label: APP_NAME,
        submenu: [
          { label: `About ${APP_NAME}`, click: h.showAbout },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide', label: `Hide ${APP_NAME}` },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit', label: `Quit ${APP_NAME}` },
        ],
      },
      edit,
      view,
      { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }, { role: 'close' }] },
    ];
  }
  return [
    { label: 'File', submenu: [{ role: 'quit', label: 'Exit' }] },
    edit,
    view,
    { label: 'Help', submenu: [{ label: `About ${APP_NAME}`, click: h.showAbout }] },
  ];
}
