import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, session, shell } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { IngotAccountClient, accountUrls } from './auth';
import { APP_NAME, aboutOptions, buildMenuTemplate } from './branding';
import { chooseSigner } from './exports';
import { registerIpc } from './ipc';
import { LedgerApi } from './ledger-api';
import { createLedgerHandlers } from './ledger-main';
import { AccountSession } from './session';
import { SharedSessionStore } from './shared-session';
import { EVENTS } from '../shared/ipc';

// The name and icon every OS surface shows. Must run before `ready`: the name also decides the user data folder (the productName in package.json).
app.setName(APP_NAME);
const iconPath = join(__dirname, '..', '..', 'build', 'icon.png');
app.setAboutPanelOptions(aboutOptions(app.getVersion(), iconPath));

const rendererIndex = join(__dirname, '..', 'renderer', 'index.html');
const rendererUrl = pathToFileURL(rendererIndex).toString();

function isTrusted(url: string): boolean {
  return url.split('#')[0] === rendererUrl;
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1C1C1E' : '#FFFFFF',
    title: APP_NAME,
    icon: iconPath,
    // macOS: traffic lights sit inside the window. Windows / Linux keep the native title bar and its buttons.
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 18 },
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });
  // No navigation away from the app and no new windows; https links open in the browser.
  win.webContents.on('will-navigate', (e, url) => {
    if (!isTrusted(url)) e.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  void win.loadFile(rendererIndex);
  return win;
}

app.whenReady().then(() => {
  // Deny every permission request (camera, notifications, ...); the app needs none.
  session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  if (process.platform === 'darwin' && !app.isPackaged) {
    const dock = nativeImage.createFromPath(iconPath);
    if (!dock.isEmpty()) app.dock?.setIcon(dock);
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate(
      buildMenuTemplate({
        platform: process.platform,
        dev: !app.isPackaged,
        showAbout: () =>
          process.platform === 'win32'
            ? void dialog.showMessageBox({ type: 'info', title: `About ${APP_NAME}`, message: APP_NAME, detail: `Version ${app.getVersion()}\n${aboutOptions(app.getVersion(), iconPath).copyright}`, icon: nativeImage.createFromPath(iconPath) })
            : app.showAboutPanel(),
      }),
    ),
  );
  // Sign-in with the real Ingot account, shared with the other Ingot desktop apps of this OS user (~/.ingot/account). No OS secret store.
  const accountClient = new IngotAccountClient(accountUrls(process.env, app.isPackaged));
  const account = new AccountSession(accountClient, new SharedSessionStore(), (url) => shell.openExternal(url));
  // Records come from ingot-server with the same account. They are read only when the server has Ledger turned on for it; otherwise the sample stays.
  const ledgerApi = new LedgerApi({ baseUrl: accountClient.serverUrl, token: () => account.accessToken(), fetch });
  const ledger = createLedgerHandlers({
    api: ledgerApi,
    account: async () => (await account.status()).account,
    dialogs: {
      async pickLockfiles() {
        const r = await dialog.showOpenDialog({ title: 'Choose the lock files of the project', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Lock files', extensions: ['json', 'yaml', 'lock'] }] });
        return r.canceled ? undefined : r.filePaths;
      },
      async pickFolder() {
        const r = await dialog.showOpenDialog({ title: 'Choose where to save the files', properties: ['openDirectory', 'createDirectory'] });
        return r.canceled ? undefined : r.filePaths[0];
      },
    },
    // Reports are signed by the Ingot account service; a customer's own key file is an enterprise option, off unless LEDGER_OWN_SIGNING_KEY_FILE is set.
    signer: chooseSigner(process.env, ledgerApi),
    reveal: (path) => shell.showItemInFolder(path),
  });
  registerIpc(ipcMain, { session: account, ledger, isTrusted });
  let win = createWindow();
  // A sign-in or sign-out made in another Ingot app is followed here.
  account.watch((state) => win.webContents.send(EVENTS.authChanged, state));
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) win = createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
