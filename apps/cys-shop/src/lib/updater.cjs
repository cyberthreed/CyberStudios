'use strict';
// Auto-updates for installed Cy's Shop. Checks the CyberStudios update feed (a small latest.yml on GitHub Pages).
//  Windows (Setup install): downloads new versions quietly and installs them when Cy's Shop quits or on "Restart to update".
//  macOS: unsigned Mac apps can't replace themselves, so Cy's Shop shows "update available" and opens the download page.
// Nothing else is sent anywhere. Portable/dev copies and tests never check.
const { app, net, shell } = require('electron');
const { newer } = require('./version.cjs');
const FEED = 'https://cyberthreed.github.io/CyberStudios/updates/cys-shop/latest.yml';
const RELEASE = version => `https://github.com/cyberthreed/CyberStudios/releases/tag/cys-shop-v${version}`;

let ready = null, available = null;
function startUpdates({ onReady, onAvailable } = {}) {
  if (!app.isPackaged || process.env.CYS_TEST_DATA || process.argv.includes('--no-updates')) return;
  if (process.platform === 'darwin') {
    const check = async () => {
      try {
        const text = await (await net.fetch(FEED, { cache: 'no-store' })).text();
        const version = /^version:\s*([0-9.]+)/m.exec(text)?.[1];
        if (version && newer(version, app.getVersion()) && version !== available) { available = version; onAvailable?.(version); }
      } catch { /* offline: try again later */ }
    };
    setTimeout(check, 15000).unref(); setInterval(check, 6 * 60 * 60 * 1000).unref();
    return;
  }
  if (process.platform !== 'win32' || process.env.PORTABLE_EXECUTABLE_DIR) return;
  let updater;
  try { ({ autoUpdater: updater } = require('electron-updater')); } catch { return; }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.logger = null;
  updater.on('update-downloaded', info => { ready = info.version; onReady?.(info.version); });
  updater.on('error', () => {}); // offline or feed unreachable: try again later
  const check = () => updater.checkForUpdates().catch(() => {});
  setTimeout(check, 15000).unref();
  setInterval(check, 6 * 60 * 60 * 1000).unref();
}
const readyVersion = () => ready;
const availableVersion = () => available;
function restartToUpdate() {
  if (ready) require('electron-updater').autoUpdater.quitAndInstall(true, true);
}
function openDownload() { if (available) void shell.openExternal(RELEASE(available)); }
module.exports = { startUpdates, readyVersion, availableVersion, restartToUpdate, openDownload };
