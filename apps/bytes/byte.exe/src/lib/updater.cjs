'use strict';
// Auto-updates for installed Byte. Checks the CyberStudios update feed (a small latest.yml on GitHub Pages),
// downloads new versions quietly, and installs them the next time Byte quits or when the user picks
// "Restart to update". Nothing else is sent anywhere. Portable/dev copies and tests never check.
const { app } = require('electron');

let ready = null;
function startUpdates({ onReady } = {}) {
  if (!app.isPackaged || process.env.BYTE_TEST_DATA || process.argv.includes('--no-updates')) return;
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
function restartToUpdate() {
  if (!ready) return;
  require('electron-updater').autoUpdater.quitAndInstall(true, true);
}
module.exports = { startUpdates, readyVersion, restartToUpdate };
