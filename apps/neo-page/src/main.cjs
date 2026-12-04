'use strict';
// Neo-Page: build an early-web style page (blinkies, marquees, 88x31 buttons, guestbooks, Byte stickers) and export it.
const { app, BrowserWindow, ipcMain, net, protocol, session, dialog, Notification } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { startUpdates, readyVersion, availableVersion, restartToUpdate, openDownload } = require('./lib/updater.cjs');

const testing = Boolean(process.env.NEO_TEST_DATA);
app.setPath('userData', testing ? process.env.NEO_TEST_DATA : path.join(app.getPath('appData'), 'CyberStudios', 'Neo-Page'));
if (!app.requestSingleInstanceLock()) app.quit();
protocol.registerSchemesAsPrivileged([{ scheme: 'neopage', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const root = __dirname;
let win;

function createWindow() {
  const ses = session.fromPartition('neo-page');
  ses.setPermissionRequestHandler((_c, _p, cb) => cb(false));
  ses.webRequest.onBeforeRequest((details, cb) => cb({ cancel: !/^(neopage:\/\/app\/|data:|blob:|about:srcdoc|devtools:)/.test(details.url) }));
  ses.protocol.handle('neopage', request => {
    const url = new URL(request.url), name = decodeURIComponent(url.pathname).replace(/^\//, '');
    const ok = url.hostname === 'app' && request.method === 'GET' && (/^renderer\/[a-z-]+\.(html|css|js)$/.test(name) || /^content\/stickers\/[a-z-]+\.png$/.test(name));
    if (!ok) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(path.join(root, name)).href, { bypassCustomProtocolHandlers: true });
  });
  win = new BrowserWindow({
    width: 1320, height: 880, minWidth: 380, minHeight: 560, title: 'Neo-Page', backgroundColor: '#fff4fb', show: !testing,
    icon: path.join(root, 'content', 'icon.png'),
    webPreferences: { partition: 'neo-page', preload: path.join(root, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.setMenu(null);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadURL('neopage://app/renderer/index.html');
  if (process.argv.includes('--smoke')) {
    const errors = [];
    win.webContents.on('console-message', (_e, level, message) => { if (level >= 3) errors.push(message); });
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      const result = await win.webContents.executeJavaScript(`(async () => {
        window.confirm = () => true; const out = { templates: document.querySelectorAll('#template option').length, blocks: document.querySelectorAll('#blocks button').length };
        for (const name of [...document.querySelectorAll('#template option')].map(o => o.value)) {
          document.querySelector('#template').value = name; document.querySelector('#template').dispatchEvent(new Event('change'));
        }
        out.preview = document.querySelector('#preview').srcdoc.length > 500;
        const zip = await window.neoTest.exportBytes();
        out.zipSig = zip[0] === 0x50 && zip[1] === 0x4b; out.zipSize = zip.length;
        return out; })()`);
      console.log('SMOKE ' + JSON.stringify({ ...result, errors }));
      if (process.env.NEO_SHOT) fs.writeFileSync(process.env.NEO_SHOT, (await win.webContents.capturePage()).toPNG());
      app.exit(errors.length || !result.preview || !result.zipSig ? 1 : 0);
    }, 1800));
  }
}

app.whenReady().then(() => {
  ipcMain.handle('neo:save-zip', async (event, bytes, suggested) => {
    if (!win || event.sender !== win.webContents) throw new Error('Untrusted request');
    if (!(bytes instanceof Uint8Array) || bytes.length > 50 * 1024 * 1024) throw new Error('Invalid export');
    const name = String(suggested || 'my-neo-page').replace(/[^a-z0-9-]+/gi, '-').slice(0, 60) || 'my-neo-page';
    const { canceled, filePath } = await dialog.showSaveDialog(win, { title: 'Export your page', defaultPath: path.join(app.getPath('downloads'), name + '.zip'), filters: [{ name: 'ZIP', extensions: ['zip'] }] });
    if (canceled || !filePath) return { saved: false };
    fs.writeFileSync(filePath, Buffer.from(bytes));
    return { saved: true, file: path.basename(filePath) };
  });
  ipcMain.handle('neo:update', event => { if (event.sender !== win?.webContents) return; if (readyVersion()) restartToUpdate(); else openDownload(); });
  createWindow();
  startUpdates({
    onReady: version => { win?.webContents.send('neo:update-state', { ready: version }); if (Notification.isSupported()) new Notification({ title: 'Neo-Page update ready ✦', body: `v${version} installs the next time you open Neo-Page.` }).show(); },
    onAvailable: version => win?.webContents.send('neo:update-state', { available: version }),
  });
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
