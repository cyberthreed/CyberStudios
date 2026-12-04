'use strict';
// Cy's Shop: browse CyberStudios wallpapers, cursors and themes, preview them, apply them for real, and revert.
const { app, BrowserWindow, ipcMain, net, protocol, session, shell, Notification, Menu, nativeImage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { Desktop, seelenRunning } = require('./lib/system.cjs');
const { startUpdates, readyVersion, availableVersion, restartToUpdate, openDownload } = require('./lib/updater.cjs');

const testing = Boolean(process.env.CYS_TEST_DATA);
app.setPath('userData', testing ? process.env.CYS_TEST_DATA : path.join(app.getPath('appData'), 'CyberStudios', "Cy's Shop"));
if (!app.requestSingleInstanceLock()) app.quit();
protocol.registerSchemesAsPrivileged([{ scheme: 'shop', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

const root = __dirname;
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'content', 'catalog.json'), 'utf8'));
let win, desktop, busy = false;

function serve(ses) {
  ses.protocol.handle('shop', request => {
    const url = new URL(request.url);
    const name = decodeURIComponent(url.pathname).replace(/^\//, '');
    const ok = url.hostname === 'app' && request.method === 'GET' &&
      (/^renderer\/[a-z-]+\.(html|css|js)$/.test(name) || /^content\/(catalog\.json|thumbs\/[a-z0-9-]+\.(jpg|png))$/.test(name));
    if (!ok) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(path.join(root, name)).href, { bypassCustomProtocolHandlers: true });
  });
}

function createWindow() {
  const ses = session.fromPartition('cys-shop');
  ses.setPermissionRequestHandler((_c, _p, cb) => cb(false));
  ses.webRequest.onBeforeRequest((details, cb) => cb({ cancel: !details.url.startsWith('shop://app/') && !details.url.startsWith('devtools://') }));
  serve(ses);
  win = new BrowserWindow({
    width: 1240, height: 860, minWidth: 380, minHeight: 560, title: "Cy's Shop", backgroundColor: '#0f0a18', show: !testing,
    icon: path.join(root, 'content', 'icon.png'),
    webPreferences: { partition: 'cys-shop', preload: path.join(root, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.setMenu(null);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadURL('shop://app/renderer/index.html');
  if (process.argv.includes('--smoke')) {
    const errors = [];
    win.webContents.on('console-message', (_e, level, message) => { if (level >= 3) errors.push(message); });
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      const result = await win.webContents.executeJavaScript("({ cards: document.querySelectorAll('.card').length, title: document.querySelector('h1').textContent, apply: [...document.querySelectorAll('button')].some(b => /Apply/.test(b.textContent)), thumbs: [...document.querySelectorAll('img.thumb')].every(i => i.complete && i.naturalWidth > 0) })");
      console.log('SMOKE ' + JSON.stringify({ ...result, errors }));
      if (process.env.CYS_SHOT) fs.writeFileSync(process.env.CYS_SHOT, (await win.webContents.capturePage()).toPNG());
      app.exit(errors.length || !result.cards || !result.thumbs ? 1 : 0);
    }, 1500));
  }
}

function trusted(event) {
  if (!win || event.sender !== win.webContents || event.senderFrame?.url !== 'shop://app/renderer/index.html') throw new Error('Untrusted request');
}
async function exclusive(fn) {
  if (busy) throw new Error('One change at a time.');
  busy = true;
  try { return await fn(); } finally { busy = false; }
}

app.whenReady().then(() => {
  desktop = new Desktop(app.getPath('userData'), path.join(root, 'content'), catalog);
  ipcMain.handle('shop:info', async event => {
    trusted(event);
    return { seelen: await seelenRunning(), platform: process.platform === 'darwin' ? 'macOS' : process.platform === 'win32' ? 'Windows' : 'other', version: app.getVersion(),
      supported: Object.fromEntries(catalog.items.map(i => [i.id, !i.previewOnly && desktop.supports(i)])), points: desktop.points(),
      update: readyVersion() ? { ready: readyVersion() } : availableVersion() ? { available: availableVersion() } : null };
  });
  ipcMain.handle('shop:apply', (event, id) => { trusted(event); if (typeof id !== 'string') throw new Error('Invalid item'); return exclusive(() => desktop.apply(id)); });
  ipcMain.handle('shop:restore', (event, id) => { trusted(event); if (typeof id !== 'string') throw new Error('Invalid restore point'); return exclusive(() => desktop.restore(id)); });
  ipcMain.handle('shop:update', event => { trusted(event); if (readyVersion()) restartToUpdate(); else openDownload(); });
  createWindow();
  startUpdates({
    onReady: version => { win?.webContents.send('shop:update-state', { ready: version }); if (Notification.isSupported()) new Notification({ title: "Cy's Shop update ready ✦", body: `v${version} installs the next time you open the shop.` }).show(); },
    onAvailable: version => win?.webContents.send('shop:update-state', { available: version }),
  });
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
