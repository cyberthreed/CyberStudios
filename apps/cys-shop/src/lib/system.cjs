'use strict';
// Changes the real desktop: wallpaper on Windows and macOS, cursor schemes on Windows.
// Every change saves a restore point first. Paths reach PowerShell/AppleScript through environment
// variables, never inside the script text, so file names can't inject commands.
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
const CURSOR_KEY = 'HKCU\\Control Panel\\Cursors';
const CURSOR_ROLES = ['Arrow', 'IBeam', 'Hand', 'Wait', 'SizeNS', 'SizeWE', 'SizeNWSE', 'SizeNESW', 'SizeAll', 'Help', 'No', 'AppStarting', 'UpArrow', 'Crosshair', 'NWPen', 'Pin', 'Person'];

function run(file, args, env = {}) {
  return new Promise((resolve, reject) => execFile(file, args, { env: { ...process.env, ...env }, windowsHide: true, timeout: 30000 },
    (error, stdout, stderr) => error ? reject(new Error((stderr || error.message).trim().split('\n').pop())) : resolve(String(stdout).trim())));
}
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
/** Windows' cached wallpaper has no extension; give our copy the right one so it can be set again. */
function imageExt(file) {
  const head = fs.readFileSync(file).subarray(0, 4);
  return head[0] === 0xff && head[1] === 0xd8 ? '.jpg' : head[0] === 0x89 && head[1] === 0x50 ? '.png' : head[0] === 0x42 && head[1] === 0x4d ? '.bmp' : '.jpg';
}
/** Seelen UI draws its own wallpaper over Windows', so a Windows wallpaper change won't be visible while it runs. */
async function seelenRunning() {
  if (!WIN) return false;
  try { return /seelen/i.test(await run('tasklist.exe', ['/FI', 'IMAGENAME eq seelen-ui.exe', '/NH'])); } catch { return false; }
}
const ps = (script, env) => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], env);
const osa = (script, env) => run('/usr/bin/osascript', ['-e', script], env);

const SPI = `Add-Type -Namespace CyShop -Name Native -MemberDefinition '[DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool SystemParametersInfo(uint a, uint b, string c, uint d);'`;

async function currentWallpaper() {
  if (WIN) return ps(`(Get-ItemProperty -Path 'HKCU:\\Control Panel\\Desktop' -Name WallPaper).WallPaper`);
  if (MAC) return osa('tell application "System Events" to get POSIX path of (picture of desktop 1 as alias)').catch(() => osa('tell application "System Events" to get picture of desktop 1'));
  throw new Error('Wallpapers can be changed on Windows and macOS.');
}
async function setWallpaper(file) {
  if (!fs.existsSync(file)) throw new Error('That wallpaper file is missing.');
  if (WIN) {
    const ok = await ps(`${SPI}; [CyShop.Native]::SystemParametersInfo(0x14, 0, $env:CYS_WALLPAPER, 3)`, { CYS_WALLPAPER: file });
    if (!/True/i.test(ok)) throw new Error('Windows did not accept the wallpaper.');
    return;
  }
  if (MAC) return osa('tell application "System Events" to tell every desktop to set picture to POSIX file (system attribute "CYS_WALLPAPER")', { CYS_WALLPAPER: file });
  throw new Error('Wallpapers can be changed on Windows and macOS.');
}

async function currentCursors() {
  const out = await run('reg.exe', ['query', CURSOR_KEY]);
  const values = {};
  for (const line of out.split(/\r?\n/)) {
    const m = /^\s{4}(\S.*?)\s{4}(REG_\w+)\s{4}(.*)$/.exec(line) || /^\s{4}(\S.*?)\s{4}(REG_\w+)\s*$/.exec(line);
    if (m) values[m[1]] = { type: m[2], value: m[3] ?? '' };
  }
  return values;
}
async function writeCursors(values) {
  for (const [name, { type, value }] of Object.entries(values)) {
    const args = name === '(Default)' ? ['add', CURSOR_KEY, '/ve', '/t', type, '/d', value, '/f'] : ['add', CURSOR_KEY, '/v', name, '/t', type, '/d', value, '/f'];
    await run('reg.exe', args);
  }
  await ps(`${SPI}; [CyShop.Native]::SystemParametersInfo(0x57, 0, $null, 3) | Out-Null`);
}

/** Restore points live in <data>/history.json; each keeps what it needs to undo one apply. */
class Desktop {
  constructor(dataDir, contentDir, catalog) {
    Object.assign(this, { dataDir, contentDir, catalog });
    fs.mkdirSync(path.join(dataDir, 'restore'), { recursive: true });
    this.historyFile = path.join(dataDir, 'history.json');
  }
  history() { try { const h = JSON.parse(fs.readFileSync(this.historyFile, 'utf8')); return Array.isArray(h) ? h : []; } catch { return []; } }
  saveHistory(points) {
    const tmp = this.historyFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(points.slice(0, 30), null, 1)); fs.renameSync(tmp, this.historyFile);
  }
  item(id) { const item = this.catalog.items.find(i => i.id === id); if (!item) throw new Error('Unknown item.'); return item; }
  parts(item) {
    if (item.category === 'Themes') return item.includes.map(s => { const [kind, id] = s.split(':'); return this.item(id); });
    return [item];
  }
  supports(item) {
    return this.parts(item).every(p => p.category === 'Wallpapers' ? (WIN || MAC) : p.category === 'Cursors' ? WIN : false);
  }
  async apply(id) {
    const item = this.item(id);
    if (item.previewOnly) throw new Error('This one is preview-only for now.');
    const parts = this.parts(item).filter(p => p.category === 'Wallpapers' || (p.category === 'Cursors' && WIN));
    if (!parts.length) throw new Error(MAC ? 'macOS doesn’t allow custom system cursors.' : 'This item can’t be applied on this computer.');
    const point = { id: crypto.randomUUID(), label: 'Before ' + item.name, at: new Date().toISOString() };
    if (parts.some(p => p.category === 'Wallpapers')) {
      const current = await currentWallpaper();
      if (current && fs.existsSync(current)) {
        const copy = path.join(this.dataDir, 'restore', point.id + (path.extname(current) || imageExt(current)));
        fs.copyFileSync(current, copy); point.wallpaper = copy; point.wallpaperOriginal = current;
      } else point.wallpaper = null;
    }
    if (parts.some(p => p.category === 'Cursors')) point.cursors = await currentCursors();
    for (const p of parts) {
      if (p.category === 'Wallpapers') {
        // Copy into app data so the wallpaper survives app updates and moves.
        const target = path.join(this.dataDir, 'wallpapers', p.file);
        fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(path.join(this.contentDir, 'wallpapers', p.file), target);
        await setWallpaper(target);
      } else {
        const folder = path.join(this.dataDir, 'cursors', p.folder);
        fs.mkdirSync(folder, { recursive: true });
        const values = { '(Default)': { type: 'REG_SZ', value: p.name } };
        for (const [role, file] of Object.entries(this.catalog.cursorRoles)) {
          if (!CURSOR_ROLES.includes(role)) continue;
          const dest = path.join(folder, file); fs.copyFileSync(path.join(this.contentDir, 'cursors', p.folder, file), dest);
          values[role] = { type: 'REG_EXPAND_SZ', value: dest };
        }
        await writeCursors(values);
      }
    }
    this.saveHistory([point, ...this.history()]);
    return { applied: item.id, points: this.points() };
  }
  async restore(pointId) {
    const point = this.history().find(p => p.id === pointId);
    if (!point) throw new Error('That restore point is missing.');
    // Prefer the user's original file (so Windows/macOS keep pointing at it), but only if it still holds the same picture.
    // Windows' own cache (TranscodedWallpaper) gets overwritten by every change, so it never counts as "the same".
    if (point.wallpaper) {
      const same = point.wallpaperOriginal && fs.existsSync(point.wallpaperOriginal) && fs.existsSync(point.wallpaper) &&
        hash(point.wallpaperOriginal) === hash(point.wallpaper);
      await setWallpaper(same ? point.wallpaperOriginal : point.wallpaper);
    }
    if (point.cursors && WIN) await writeCursors(point.cursors);
    return { points: this.points() };
  }
  points() { return this.history().map(({ id, label, at }) => ({ id, label, at })); }
}
module.exports = { Desktop, CURSOR_ROLES, seelenRunning, imageExt };
