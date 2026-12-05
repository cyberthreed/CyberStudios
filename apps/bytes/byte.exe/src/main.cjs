'use strict';
const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, protocol, session, net, screen, powerMonitor, dialog, Notification } = require('electron');
const { startUpdates, readyVersion, availableVersion, restartToUpdate, openDownload } = require('./lib/updater.cjs');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { performance } = require('node:perf_hooks');
const { settingsPatch, petSize, clampPosition, createStore } = require('./lib/state.cjs');
const { Behavior } = require('./lib/behavior.cjs');
const { validateManifest } = require('./lib/sprites.cjs');
const { careAction } = require('./lib/care.cjs');
const { PETS } = require('./lib/pets.cjs');
const { meet, favorite, pairKey } = require('./lib/friends.cjs');

protocol.registerSchemesAsPrivileged([{ scheme: 'byte', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
// Tests opt into a separate profile. Normal launches never read this override.
const testing = process.argv.includes('--byte-test');
if (testing && process.env.BYTE_TEST_DATA) app.setPath('userData', process.env.BYTE_TEST_DATA);
else app.setPath('userData', path.join(app.getPath('appData'), 'CyberStudios', 'Byte'));
const locked = app.requestSingleInstanceLock();
if (!locked) app.quit();

let pet, panel, rockWin, tray, store, brain, manifests = {}, byteSession, loopTimer, saveTimer;
let drag = null, menuOpen = false, suspended = false, ignored = false, persistenceError = '';
let lastTick = performance.now(), lastSignature = '';
let quitting = false, reaction = null;
// Reggie: walking to his rock (and what to do when he gets there), and the cursor 'bug hunt'.
let goingHome = null, hunting = false, huntReadyAt = 0, stepOff = null;
// Friends: the other pets out on the desktop at the same time. Each has its own little window and brain.
const friends = new Map(), meetCooldown = new Map();
let mainSeekAt = 0;
const root = __dirname;
const pageURL = name => `byte://app/${name}.html`;
const companion = () => PETS[store?.state.settings.pet] || PETS.byte;
const isReggie = () => store?.state.settings.pet === 'reggie';
const onRock = () => isReggie() && store.state.onRock;
const currentManifest = () => isReggie() ? (onRock() ? manifests.reggie : manifests['reggie-ground']) : manifests[store.state.settings.pet] || manifests.byte;
const roomActive = () => Boolean(panel && !panel.isDestroyed() && panel.isVisible() && !panel.isMinimized());
const snapshot = () => ({
  settings: { ...store.state.settings }, mode: brain.mode, facing: brain.facing,
  sleeping: brain.sleeping, manifest: currentManifest(),
  onRock: onRock(), goingHome: Boolean(goingHome), hunting, basking: onRock() && store.state.settings.heatLamp, bob: Boolean(reaction && isReggie()), petName: companion().name, bubbles: companion().bubbles, toy: companion().toy, speech: companion().speech, saveError: persistenceError, version: app.getVersion(),
  care: store.state.care, activityText: companion().events, reaction, roomActive: roomActive(), petVisible: Boolean(pet?.isVisible()),
  friendsOut: [...friends.values()].map(f => ({ id: f.id, name: PETS[f.id].name, manifest: friendManifest(f.id), mode: f.brain.mode, facing: f.brain.facing, sleeping: f.brain.sleeping, reaction: f.reaction })),
  choices: Object.entries(PETS).map(([id, info]) => ({ id, name: info.name, kind: info.kind }))
});
const friendManifest = id => id === 'reggie' ? manifests['reggie-ground'] : manifests[id];
const friendSnapshot = f => ({ settings: { ...store.state.settings }, mode: f.brain.mode, facing: f.brain.facing, sleeping: f.brain.sleeping,
  manifest: friendManifest(f.id), reaction: f.reaction, bubbles: PETS[f.id].bubbles, petName: PETS[f.id].name, basking: false, bob: Boolean(f.reaction && f.id === 'reggie'), friend: f.id });
const friendFor = sender => [...friends.values()].find(f => !f.win.isDestroyed() && f.win.webContents === sender);
function publish(force = false) {
  if (!brain || !store) return;
  const value = snapshot(), signature = JSON.stringify(value);
  if (!force && signature === lastSignature) return;
  lastSignature = signature;
  for (const win of [pet, panel]) if (win && !win.isDestroyed()) win.webContents.send('byte:changed', value);
  for (const f of friends.values()) {
    if (f.win.isDestroyed()) continue;
    const v = friendSnapshot(f), sig = JSON.stringify(v);
    if (force || sig !== f.sig) { f.sig = sig; f.win.webContents.send('byte:changed', v); }
  }
}
function saveFriendSpot(f) { store.update({ ...store.state, friendSpots: { ...store.state.friendSpots, [f.id]: { ...f.brain.position } } }); }
function positionFriend(f, position, area = null) {
  const size = petSize(store.state.settings.scale);
  const p = area ? clampPosition(position, size, area) : clampDesktop(position, size);
  f.brain.position = (p.x !== Math.round(position.x) || p.y !== Math.round(position.y)) ? p : { ...position };
  const b = f.win.getBounds();
  if (b.x !== p.x || b.y !== p.y) f.win.setPosition(p.x, p.y, false);
}
function createFriend(id, index) {
  const size = petSize(store.state.settings.scale);
  const spot = store.state.friendSpots[id] || { x: brain.position.x - (size.width + 16) * (index + 1), y: brain.position.y };
  const position = clampPosition(spot, size, screen.getDisplayMatching({ ...spot, ...size }).workArea);
  const win = new BrowserWindow({ ...position, ...size, title: `${PETS[id].name} · Byte.exe friend`, frame: false, transparent: true,
    backgroundColor: '#00000000', hasShadow: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    thickFrame: false, alwaysOnTop: store.state.settings.alwaysOnTop, skipTaskbar: true, show: false, webPreferences: preferences() });
  win.setMenu(null);
  const f = { id, win, brain: new Behavior(position), reaction: null, drag: null, ignored: false, sig: '', seekAt: performance.now() + 3000 + Math.random() * 5000 };
  f.brain.nextWander = performance.now() + 2500;
  friends.set(id, f);
  win.once('ready-to-show', () => { if (!win.isDestroyed()) { win.showInactive(); publish(true); } });
  win.on('blur', () => { if (f.drag) { f.drag = null; saveFriendSpot(f); } });
  win.on('closed', () => { if (friends.get(id) === f) friends.delete(id); });
  secureWindow(win, 'friend');
}
/** Opens/closes friend windows to match the settings. */
function syncFriends() {
  if (!pet || pet.isDestroyed()) return;
  const settings = store.state.settings;
  const want = settings.showPet ? settings.friends.filter(id => id !== settings.pet && PETS[id]) : [];
  for (const [id, f] of friends) if (!want.includes(id)) { saveFriendSpot(f); friends.delete(id); if (!f.win.isDestroyed()) f.win.destroy(); }
  want.forEach((id, i) => { if (!friends.has(id)) createFriend(id, i); });
  const size = petSize(settings.scale);
  for (const f of friends.values()) {
    if (f.win.isDestroyed()) continue;
    f.win.setAlwaysOnTop(settings.alwaysOnTop);
    const b = f.win.getBounds();
    if (b.width !== size.width || b.height !== size.height) f.win.setBounds({ ...b, ...size }, false);
  }
}
function friendAct(f, name) {
  const now = performance.now();
  if (name === 'nap') { f.brain.action('nap', now); f.reaction = null; }
  else if (['pet', 'feed', 'play', 'dance'].includes(name)) { f.brain.action(name, now); f.reaction = name === 'pet' ? { kind: 'pet', text: PETS[f.id].bubbles.pet, until: f.brain.until } : null; }
  publish(true);
}
/** Everyone on the desktop: the main pet first, then friends. */
function actors() {
  const list = [{ id: store.state.settings.pet, brain, main: true }];
  for (const f of friends.values()) if (!f.win.isDestroyed()) list.push({ id: f.id, brain: f.brain, friend: f });
  return list;
}
/** Walk over to a friend (Byte and Neo usually pick each other). */
function seekFriend(actor, list, size) {
  const others = list.filter(a => a !== actor);
  const pick = favorite(actor.id, others.map(a => a.id));
  const other = others.find(a => a.id === pick);
  if (!other) return;
  const side = actor.brain.position.x < other.brain.position.x ? -1 : 1;
  // Across monitors too: the spot beside the friend only has to be on some screen.
  actor.brain.target = clampDesktop({ x: other.brain.position.x + side * size.width * 0.62, y: other.brain.position.y }, size);
}
/** Two pets close together say hi to each other. */
function meetings(now, size) {
  const list = actors();
  const busy = a => a.brain.sleeping || now < a.brain.until || (a.main && (drag || onRock() || goingHome || hunting)) || a.friend?.drag;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (busy(a) || busy(b)) continue;
    if (Math.hypot(a.brain.position.x - b.brain.position.x, a.brain.position.y - b.brain.position.y) > size.width * 0.9) continue;
    const key = pairKey(a.id, b.id);
    if (now < (meetCooldown.get(key) || 0)) continue;
    if (applyMeet(a, b, now)) meetCooldown.set(key, now + 25000);
  }
}
function applyMeet(a, b, now) {
  const m = meet(a.id, b.id);
  if (!m) return false;
  for (const [actor, other] of [[a, b], [b, a]]) {
    const { mode, text } = m[actor.id];
    if (['pet', 'play', 'feed'].includes(mode)) actor.brain.action(mode, now); else { actor.brain.target = null; actor.brain.mode = 'idle'; }
    actor.brain.until = now + 2800;
    actor.brain.facing = other.brain.position.x >= actor.brain.position.x ? 1 : -1;
    const said = { kind: 'meet', text, until: now + 2800 };
    if (actor.main) reaction = said; else actor.friend.reaction = said;
  }
  publish(true);
  return true;
}
function persist() {
  if (!store || !brain) return;
  store.update({ ...store.state, position: brain.position });
}
function workArea() { return screen.getDisplayMatching(pet.getBounds()).workArea; }
/** Keeps a pet on the desktop but lets it walk across onto another monitor (its middle just has to stay on a screen). */
function clampDesktop(p, size) {
  const areas = screen.getAllDisplays().map(d => d.workArea);
  const c = { x: Math.round(p.x + size.width / 2), y: Math.round(p.y + size.height / 2) };
  const d = screen.getDisplayNearestPoint(c).workArea;
  const minX = Math.min(...areas.map(a => a.x)), maxX = Math.max(...areas.map(a => a.x + a.width));
  let x = Math.max(minX, Math.min(p.x, maxX - size.width));
  x = Math.max(d.x - size.width / 2, Math.min(x, d.x + d.width - size.width / 2));
  const y = Math.max(d.y, Math.min(p.y, d.y + Math.max(0, d.height - size.height)));
  return { x: Math.round(x), y: Math.round(y) };
}
function positionPet(position, area = null, save = true) {
  const size = petSize(store.state.settings.scale);
  const p = area ? clampPosition(position, size, area) : clampDesktop(position, size);
  // Keep fractional movement in the model; round only native window coordinates.
  if (p.x !== Math.round(position.x) || p.y !== Math.round(position.y)) brain.position = p;
  else brain.position = { ...position };
  if (pet.getBounds().x !== p.x || pet.getBounds().y !== p.y) { pet.setPosition(p.x, p.y, false); if (save) persist(); }
}
function resetPosition() {
  if (onRock()) leaveRock(false);
  goingHome = null;
  const area = screen.getPrimaryDisplay().workArea, size = petSize(store.state.settings.scale);
  positionPet({ x: area.x + area.width - size.width - 48, y: area.y + area.height - size.height - 24 }, area);
  brain.target = null; brain.nextWander = performance.now() + 6000;
  persist(); store.flush();
}
function rockPosition() {
  if (store.state.rock) return store.state.rock;
  const size = petSize(store.state.settings.scale), area = workArea();
  return clampPosition({ x: brain.position.x - size.width - 30, y: brain.position.y }, size, area);
}
/** Reggie's rock lives in its own little window, the same size as his, so it lines up with his on-the-rock frames. */
function syncRock() {
  const want = isReggie() && store.state.settings.showPet && !onRock() && pet && !pet.isDestroyed() && pet.isVisible();
  if (!want) { if (rockWin && !rockWin.isDestroyed()) rockWin.hide(); return; }
  const size = petSize(store.state.settings.scale), at = rockPosition();
  if (!rockWin || rockWin.isDestroyed()) {
    rockWin = new BrowserWindow({ ...at, ...size, title: "Reggie's rock", frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
      resizable: false, maximizable: false, minimizable: false, fullscreenable: false, thickFrame: false, focusable: true,
      alwaysOnTop: store.state.settings.alwaysOnTop, skipTaskbar: true, show: false, webPreferences: preferences() });
    rockWin.setMenu(null);
    rockWin.on('moved', () => { if (rockWin && !rockWin.isDestroyed()) { const b = rockWin.getBounds(); store.update({ ...store.state, rock: { x: b.x, y: b.y } }); store.flush(); } });
    rockWin.webContents.on('context-menu', () => showMenu());
    secureWindow(rockWin, 'rock');
    rockWin.once('ready-to-show', () => { syncRock(); pet?.moveTop(); });
    return;
  }
  const b = rockWin.getBounds();
  if (b.width !== size.width || b.height !== size.height || (!store.state.rock && (b.x !== at.x || b.y !== at.y))) rockWin.setBounds({ ...at, ...size }, false);
  if (!store.state.rock) store.update({ ...store.state, rock: at });
  if (!rockWin.isVisible()) { rockWin.showInactive(); pet.moveTop(); }
}
function goToRock(then = null) {
  if (!isReggie()) return;
  if (onRock()) { if (then === 'nap') brain.action('nap', performance.now()); return; }
  brain.sleeping = false; hunting = false;
  goingHome = { then }; brain.target = { ...rockPosition() }; brain.until = 0;
  publish(true);
}
function arriveOnRock() {
  const then = goingHome?.then; goingHome = null;
  brain.position = { ...rockPosition() }; positionPet(brain.position); brain.target = null;
  store.update({ ...store.state, onRock: true }); store.flush(); syncRock();
  // a happy little hop up onto the rock, then rest (or nap)
  brain.action('play', performance.now()); brain.until = performance.now() + 900;
  reaction = { kind: 'rock', text: then === 'nap' ? 'nap time on my rock ☾' : 'home sweet rock ☀', until: brain.until + 1200 };
  if (then === 'nap') setTimeout(() => { if (onRock() && !brain.sleeping) { brain.action('nap', performance.now()); publish(true); } }, 950);
  publish(true);
}
function leaveRock(step = true) {
  if (!onRock()) return;
  store.update({ ...store.state, onRock: false, rock: { ...brain.position } }); store.flush();
  brain.sleeping = false; brain.mode = 'idle';
  syncRock();
  if (step) {
    const size = petSize(store.state.settings.scale);
    stepOff = clampPosition({ x: brain.position.x + size.width * 0.8, y: brain.position.y }, size, workArea());
    brain.nextWander = performance.now() + 6000;
  }
  publish(true);
}
function secureWindow(win, name) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('will-attach-webview', event => event.preventDefault());
  win.webContents.on('render-process-gone', () => { if (win === pet) app.quit(); });
  win.loadURL(pageURL(name));
}
function preferences() {
  return { preload: path.join(root, 'preload.cjs'), session: byteSession,
    contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true,
    webviewTag: false, devTools: !app.isPackaged };
}
function showSettings() {
  if (panel && !panel.isDestroyed()) { if (panel.isMinimized()) panel.restore(); panel.show(); panel.focus(); publish(true); return; }
  const area = screen.getDisplayMatching(pet.getBounds()).workArea;
  panel = new BrowserWindow({
    title: 'BYTE.EXE · CyberStudios Pet Lab', width: Math.min(1040, area.width - 16), height: Math.min(800, area.height - 40),
    minWidth: Math.min(390, area.width), minHeight: Math.min(600, area.height),
    frame: true, useContentSize: true, resizable: true, maximizable: true, fullscreenable: false,
    backgroundColor: '#f6f0ff', show: false, autoHideMenuBar: true,
    icon: path.join(root, 'assets', 'icon.png'), webPreferences: preferences()
  });
  panel.setMenu(null);
  panel.once('ready-to-show', () => panel?.show());
  panel.on('closed', () => { panel = null; if (!quitting) app.quit(); });
  for (const event of ['minimize', 'restore', 'show']) panel.on(event, () => { publish(true); });
  secureWindow(panel, 'settings');
}
function desktopMode() {
  if (!store.state.settings.showPet) updateSettings({ showPet: true });
  panel?.minimize();
}
function perform(name) {
  const fm = /^friend:([a-z]+):([a-z-]+)$/.exec(name);
  if (fm) { const f = friends.get(fm[1]); if (f) friendAct(f, fm[2]); return; }
  if (name === 'hangout') {
    // From the room: the main pet and a friend say hi, wherever they are.
    const list = actors(), main = list[0], others = list.slice(1);
    const pick = favorite(main.id, others.map(a => a.id)), other = others.find(a => a.id === pick);
    if (other) { brain.sleeping = false; other.brain.sleeping = false; applyMeet(main, other, performance.now()); }
    return;
  }
  if (name === 'nap' && isReggie() && !onRock() && !brain.sleeping) { goToRock('nap'); return; }
  if (['pet', 'feed', 'nap', 'play', 'talk', 'dance', 'catch-star'].includes(name)) {
    const activity = name === 'nap' && brain.sleeping ? 'wake' : name;
    brain.action(name, performance.now());
    const sayings = companion().sayings, words = name === 'talk' ? sayings[store.state.care.talks % sayings.length]
      : name === 'dance' ? 'a tiny dance, just for you ✦' : name === 'catch-star' ? companion().toy.caught : null;
    reaction = words ? { kind: name, text: words, until: brain.until } : null;
    store.update({ ...store.state, care: careAction(store.state.care, activity) });
    store.flush(); publish();
  } else if (name === 'go-rock') goToRock();
  else if (name === 'leave-rock') leaveRock();
  else if (name === 'bug-hunt') { if (isReggie()) { if (onRock()) leaveRock(); hunting = !hunting; goingHome = null; brain.target = null; publish(true); } }
  else if (name === 'settings') showSettings();
  else if (name === 'reset-position') resetPosition();
  else if (name === 'minimize-room' || name === 'desktop-mode') desktopMode();
  else if (name === 'toggle-pet') updateSettings({ showPet: !store.state.settings.showPet });
  else if (name === 'maximize-room' && panel) { if (panel.isMaximized()) panel.unmaximize(); else panel.maximize(); }
  else if (name === 'quit') app.quit();
  else throw new Error('Unknown action');
}
function updateSettings(value) {
  const before = store.state.settings, patch = settingsPatch(value);
  if (Object.keys(patch).length === 0) return snapshot();
  const settings = { ...before, ...patch };
  let swapTo = null;
  if (patch.pet && patch.pet !== before.pet && before.friends.includes(patch.pet)) {
    // The friend steps in as the main pet, and the old main pet stays out as a friend, right where they were.
    const f = friends.get(patch.pet);
    if (f) swapTo = { ...f.brain.position };
    settings.friends = [...before.friends.filter(id => id !== patch.pet), before.pet];
    store.update({ ...store.state, friendSpots: { ...store.state.friendSpots, [before.pet]: { ...brain.position } } });
    if (f) { friends.delete(patch.pet); if (!f.win.isDestroyed()) f.win.destroy(); }
  }
  store.update({ ...store.state, settings });
  if (swapTo) { positionPet(swapTo); brain.sleeping = false; }
  pet.setAlwaysOnTop(settings.alwaysOnTop);
  if (settings.showPet !== before.showPet) {
    if (settings.showPet) pet.showInactive(); else { drag = null; pet.hide(); }
  }
  if (settings.scale !== before.scale) {
    const size = petSize(settings.scale);
    pet.setBounds({ ...pet.getBounds(), ...size }, false);
    positionPet(brain.position);
  }
  brain.target = null;
  if (settings.pet !== before.pet) { goingHome = null; hunting = false; reaction = null; }
  rockWin?.setAlwaysOnTop(settings.alwaysOnTop);
  persist(); syncFriends(); store.flush(); syncRock(); publish(true);
  return snapshot();
}
function menuTemplate() {
  return [
    { label: `${companion().name} · Desktop Resident`, enabled: false },
    { label: 'Companion', submenu: Object.entries(PETS).map(([id, info]) => ({ label: info.name, type: 'radio', checked: store.state.settings.pet === id, click: () => updateSettings({ pet: id }) })) },
    { label: 'Friends out too ♡', submenu: Object.entries(PETS).filter(([id]) => id !== store.state.settings.pet).map(([id, info]) => ({ label: info.name, type: 'checkbox',
      checked: store.state.settings.friends.includes(id), click: item => updateSettings({ friends: item.checked ? [...store.state.settings.friends, id] : store.state.settings.friends.filter(x => x !== id) }) })) },
    { type: 'separator' },
    { label: 'Feed a little snack', click: () => perform('feed') },
    { label: 'Chase a little sparkle', click: () => perform('play') },
    { label: `Talk to ${companion().name}`, click: () => perform('talk') },
    { label: 'A tiny happy dance', click: () => perform('dance') },
    { label: brain.sleeping ? 'Wake up' : 'Time for a nap', click: () => perform('nap') },
    ...(isReggie() ? [
      onRock() ? { label: 'Hop off the rock', click: () => perform('leave-rock') } : { label: goingHome ? 'Heading to his rock…' : 'Go to your rock 🪨', enabled: !goingHome, click: () => perform('go-rock') },
      { label: 'Heat lamp ☀', type: 'checkbox', checked: store.state.settings.heatLamp, click: item => updateSettings({ heatLamp: item.checked }) },
      { label: 'Bug hunt 🐛 (chase my cursor)', type: 'checkbox', checked: hunting, click: () => perform('bug-hunt') },
      { type: 'separator' },
    ] : []),
    { label: 'Follow my cursor', type: 'checkbox', checked: store.state.settings.followCursor,
      click: item => updateSettings({ followCursor: item.checked }) },
    { type: 'separator' },
    { label: `Open ${companion().name}’s room`, click: showSettings },
    { label: 'Desktop mode', click: desktopMode },
    { label: `Show desktop ${companion().name}`, type: 'checkbox', checked: store.state.settings.showPet,
      click: item => updateSettings({ showPet: item.checked }) },
    { label: `Bring ${companion().name} home`, click: resetPosition },
    { type: 'separator' },
    ...(readyVersion() ? [{ label: `Restart to update Byte (v${readyVersion()}) ✦`, click: restartToUpdate }, { type: 'separator' }] : []),
    ...(availableVersion() ? [{ label: `Download Byte v${availableVersion()} ✦`, click: openDownload }, { type: 'separator' }] : []),
    { label: 'Quit Byte.exe', click: () => app.quit() }
  ];
}
function showMenu(f = null) {
  drag = null; menuOpen = true; pet.setIgnoreMouseEvents(false); ignored = false;
  if (f) {
    // Right-clicking a friend: a little menu just for them.
    const name = PETS[f.id].name;
    const template = [
      { label: `${name} · out with ${companion().name}`, enabled: false }, { type: 'separator' },
      { label: `Pet ${name}`, click: () => friendAct(f, 'pet') },
      { label: 'Feed a little snack', click: () => friendAct(f, 'feed') },
      { label: 'Play', click: () => friendAct(f, 'play') },
      { label: f.brain.sleeping ? 'Wake up' : 'Time for a nap', click: () => friendAct(f, 'nap') },
      { type: 'separator' },
      { label: `Make ${name} the main pet`, click: () => updateSettings({ pet: f.id }) },
      { label: `Send ${name} home`, click: () => updateSettings({ friends: store.state.settings.friends.filter(x => x !== f.id) }) },
      { type: 'separator' },
      { label: `Open ${companion().name}’s room`, click: showSettings },
    ];
    Menu.buildFromTemplate(template).popup({ window: f.win, callback: () => { menuOpen = false; } });
    return;
  }
  Menu.buildFromTemplate(menuTemplate()).popup({ window: pet, callback: () => { menuOpen = false; } });
}
function trusted(event, kind) {
  const window = BrowserWindow.fromWebContents(event.sender);
  const role = window === pet ? 'index' : window === panel ? 'settings' : friendFor(event.sender) ? 'friend' : null;
  const kinds = kind ? [].concat(kind) : null;
  if (!role || (kinds && !kinds.includes(role)) || event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame.url !== pageURL(role)) throw new Error('Untrusted IPC sender');
}
function setupIPC() {
  const handle = (channel, role, fn) => ipcMain.handle(`byte:${channel}`, (event, value) => { trusted(event, role); return fn(value, friendFor(event.sender)); });
  handle('snapshot', null, (_v, f) => f ? friendSnapshot(f) : snapshot());
  handle('action', null, (name, f) => {
    if (typeof name !== 'string') throw new Error('Invalid action');
    if (f && ['pet', 'feed', 'play', 'nap', 'dance'].includes(name)) friendAct(f, name); else perform(name);
  });
  handle('settings', 'settings', updateSettings);
  handle('close-settings', 'settings', desktopMode);
  handle('menu', ['index', 'friend'], (_v, f) => showMenu(f || null));
  handle('drag-start', ['index', 'friend'], (_v, f) => {
    if (f) { f.drag = { cursor: screen.getCursorScreenPoint(), position: { ...f.brain.position }, moved: false, started: performance.now() }; f.brain.target = null; f.win.setIgnoreMouseEvents(false); f.ignored = false; return; }
    stepOff = null; drag = { cursor: screen.getCursorScreenPoint(), position: { ...brain.position }, moved: false, started: performance.now() };
    brain.target = null; pet.setIgnoreMouseEvents(false); ignored = false;
  });
  // Sent by the pet window every animation frame during a drag (60-144 fps). The 50 ms loop alone made dragging choppy.
  ipcMain.on('byte:drag-move', event => {
    try { trusted(event, ['index', 'friend']); } catch { return; }
    const f = friendFor(event.sender);
    if (f) { if (f.drag) moveFriendDrag(f, screen.getCursorScreenPoint()); return; }
    if (drag) moveDrag(screen.getCursorScreenPoint());
  });
  handle('drag-end', ['index', 'friend'], (_v, f) => {
    if (f) {
      if (!f.drag) return true;
      moveFriendDrag(f, screen.getCursorScreenPoint());
      const moved = f.drag.moved; f.drag = null;
      f.brain.until = performance.now() + 1200; f.brain.nextWander = performance.now() + 6000; f.seekAt = performance.now() + 8000;
      saveFriendSpot(f); store.flush(); return moved;
    }
    if (!drag) return true;
    moveDrag(screen.getCursorScreenPoint());
    const moved = drag.moved; drag = null;
    if (moved && onRock()) store.update({ ...store.state, rock: { ...brain.position } });
    brain.until = performance.now() + 1200; brain.nextWander = performance.now() + 6000;
    persist(); store.flush(); return moved;
  });
}
function moveFriendDrag(f, cursor) {
  const dx = cursor.x - f.drag.cursor.x, dy = cursor.y - f.drag.cursor.y;
  if (Math.hypot(dx, dy) > 5) f.drag.moved = true;
  if (!f.drag.moved) return;
  positionFriend(f, { x: f.drag.position.x + dx, y: f.drag.position.y + dy }, screen.getDisplayNearestPoint(cursor).workArea);
}
function moveDrag(cursor) {
  const dx = cursor.x - drag.cursor.x, dy = cursor.y - drag.cursor.y;
  if (Math.hypot(dx, dy) > 5 && !drag.moved) {
    drag.moved = true;
    // Dragging Reggie while he's on his rock carries the rock along with him (it's drawn in his on-rock frames).
    goingHome = null; brain.forcedTarget = null;
  }
  if (!drag.moved) return;
  const target = { x: drag.position.x + dx, y: drag.position.y + dy };
  const size = petSize(store.state.settings.scale);
  // The screen under the mouse, so he can be carried over to another monitor.
  const area = screen.getDisplayNearestPoint(cursor).workArea;
  // Saved once when the drag ends, not on every frame.
  positionPet(target, area, false);
}
function loop() {
  if (!pet || pet.isDestroyed()) return;
  const now = performance.now(), dt = (now - lastTick) / 1000; lastTick = now;
  if (reaction && now >= reaction.until) reaction = null;
  const cursor = screen.getCursorScreenPoint(), settings = store.state.settings, size = petSize(settings.scale);
  if (drag) {
    moveDrag(cursor);
    if (now - drag.started > 30000) drag = null;
  } else if (!suspended) {
    let effective = settings;
    if (isReggie()) {
      if (onRock()) effective = { ...settings, wander: false, followCursor: false };
      else if (goingHome) effective = { ...settings, wander: false, followCursor: false };
      else if (hunting) effective = { ...settings, wander: false, followCursor: true, speed: Math.max(30, Math.round(settings.speed * 0.75)) };
    }
    if (goingHome || !isReggie() || onRock()) stepOff = null;
    brain.forcedTarget = isReggie() && goingHome ? { ...rockPosition() } : stepOff;
    // Seek out a friend now and then.
    if (friends.size && effective.wander && !effective.followCursor && !brain.sleeping && !brain.target && !drag && now >= brain.until && now >= mainSeekAt && !roomActive()) {
      mainSeekAt = now + 18000 + Math.random() * 20000;
      if (Math.random() < 0.5) { const list = actors(); seekFriend(list[0], list, size); }
    }
    brain.tick(now, dt, effective, effective.followCursor ? screen.getDisplayNearestPoint(cursor).workArea : workArea(), size, cursor, (menuOpen || roomActive() || !pet.isVisible()) && !goingHome && !stepOff);
    if (stepOff && Math.hypot(brain.position.x - stepOff.x, brain.position.y - stepOff.y) < 3) stepOff = null;
    positionPet(brain.position);
    if (goingHome) {
      const rp = rockPosition();
      if (Math.hypot(brain.position.x - rp.x, brain.position.y - rp.y) < 3) arriveOnRock();
    } else if (hunting && !brain.sleeping && now >= huntReadyAt && now >= brain.until) {
      // Bug hunt: sneak up on the cursor, then a tongue flick.
      const cx = brain.position.x + size.width / 2, cy = brain.position.y + size.height / 2;
      if (Math.hypot(cursor.x - cx, cursor.y - cy) < 125) {
        brain.action('feed', now); brain.until = now + 1600; huntReadyAt = now + 5000;
        reaction = { kind: 'hunt', text: 'got the bug! 🐛', until: brain.until };
      }
    }
  }
  let friendWalking = false;
  for (const f of friends.values()) {
    if (f.win.isDestroyed()) continue;
    if (f.reaction && now >= f.reaction.until) f.reaction = null;
    if (f.drag) { moveFriendDrag(f, cursor); if (now - f.drag.started > 30000) f.drag = null; }
    else if (!suspended) {
      const area = screen.getDisplayMatching(f.win.getBounds()).workArea;
      if (!f.brain.sleeping && !f.brain.target && now >= f.brain.until && now >= f.seekAt && !roomActive()) {
        f.seekAt = now + 12000 + Math.random() * 16000;
        if (Math.random() < 0.65) { const list = actors(); seekFriend(list.find(a => a.friend === f), list, size); }
      }
      f.brain.tick(now, dt, { ...settings, followCursor: false, wander: true }, area, size, cursor, menuOpen || roomActive() || !f.win.isVisible());
      positionFriend(f, f.brain.position);
    }
    friendWalking ||= f.brain.mode === 'walk' || Boolean(f.drag);
    const fb = f.win.getBounds();
    const fover = cursor.x >= fb.x + 12 && cursor.x <= fb.x + fb.width - 12 && cursor.y >= fb.y + 28 && cursor.y <= fb.y + fb.height - 12;
    const fignore = !fover && !f.drag && !menuOpen;
    if (f.ignored !== fignore) { f.ignored = fignore; f.win.setIgnoreMouseEvents(fignore, { forward: true }); }
  }
  if (friends.size && !suspended) meetings(now, size);
  // Transparent margins pass through to the desktop. Keep the sprite rectangle interactive.
  const bounds = pet.getBounds();
  const over = cursor.x >= bounds.x + 12 && cursor.x <= bounds.x + bounds.width - 12 &&
    cursor.y >= bounds.y + 28 && cursor.y <= bounds.y + bounds.height - 12;
  const overControls = cursor.x >= bounds.x + 12 && cursor.x <= bounds.x + bounds.width - 12 &&
    cursor.y >= bounds.y + bounds.height - 24 && cursor.y <= bounds.y + bounds.height;
  const shouldIgnore = !over && !overControls && !drag && !menuOpen;
  if (ignored !== shouldIgnore) {
    ignored = shouldIgnore; pet.setIgnoreMouseEvents(ignored, { forward: true });
  }
  publish();
  loopTimer = setTimeout(loop, drag || friendWalking || brain.mode === 'walk' || (settings.followCursor && !roomActive() && pet.isVisible() && !brain.sleeping && !settings.reducedMotion) ? 50 : 150);
}
async function start() {
  byteSession = session.fromPartition('byte-local');
  byteSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  byteSession.setPermissionCheckHandler(() => false);
  byteSession.on('will-download', event => event.preventDefault());
  byteSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !details.url.startsWith('byte://app/') });
  });
  const allowed = new Set(['index.html', 'friend.html', 'settings.html', 'rock.html', 'rock.css', 'styles.css', 'room-layout.css', 'pet.mjs', 'settings.mjs', 'sprite.mjs']);
  const assetNames = fs.readdirSync(path.join(root, 'assets')).filter(name => /^[a-zA-Z0-9_-]+\.(png|webp|svg)$/.test(name));
  for (const name of assetNames) allowed.add(`assets/${name}`);
  byteSession.protocol.handle('byte', request => {
    const url = new URL(request.url);
    const name = url.pathname.slice(1);
    if (url.hostname !== 'app' || url.username || url.password || url.port || request.method !== 'GET' || !allowed.has(name)) {
      return new Response('Not found', { status: 404 });
    }
    const filename = name.startsWith('assets/') ? path.join(root, name) : path.join(root, 'renderer', name);
    return net.fetch(pathToFileURL(filename).href, { bypassCustomProtocolHandlers: true });
  });
  for (const [id, info] of Object.entries(PETS)) manifests[id] = validateManifest(JSON.parse(fs.readFileSync(path.join(root, 'assets', info.manifest), 'utf8')));
  manifests['reggie-ground'] = validateManifest(JSON.parse(fs.readFileSync(path.join(root, 'assets', 'reggie-ground.json'), 'utf8')));
  store = createStore(app.getPath('userData'), message => { persistenceError = message; publish(true); });
  const area = screen.getPrimaryDisplay().workArea, size = petSize(store.state.settings.scale);
  const initial = store.state.position || { x: area.x + area.width - size.width - 48, y: area.y + area.height - size.height - 24 };
  const restoredArea = screen.getDisplayMatching({ ...initial, ...size }).workArea;
  const position = clampPosition(initial, size, restoredArea);
  brain = new Behavior(position); brain.nextWander = performance.now() + 6000;
  pet = new BrowserWindow({
    ...position, ...size, title: 'Byte Resident', frame: false, transparent: true,
    backgroundColor: '#00000000', hasShadow: false, resizable: false,
    maximizable: false, minimizable: false, fullscreenable: false, thickFrame: false,
    alwaysOnTop: store.state.settings.alwaysOnTop, skipTaskbar: true, show: false,
    icon: path.join(root, 'assets', 'icon.png'), webPreferences: preferences()
  });
  pet.setMenu(null);
  pet.once('ready-to-show', () => {
    if (store.state.settings.showPet) pet.showInactive();
    if (process.argv.includes('--pet-only')) { if (!store.state.settings.showPet) updateSettings({ showPet: true }); }
    else showSettings();
    syncRock(); syncFriends();
  });
  pet.on('blur', () => { if (drag) { drag = null; persist(); } });
  pet.on('closed', () => { pet = null; if (!quitting) app.quit(); });
  setupIPC(); secureWindow(pet, 'index');
  tray = new Tray(nativeImage.createFromPath(path.join(root, 'assets', 'icon.png')));
  tray.setToolTip('Byte · right-click for snacks & settings');
  tray.on('click', showSettings); tray.on('right-click', showMenu);
  for (const event of ['display-removed', 'display-metrics-changed']) screen.on(event, () => {
    if (!pet) return;
    positionPet(brain.position); brain.target = null; persist();
  });
  powerMonitor.on('suspend', () => { suspended = true; drag = null; });
  powerMonitor.on('resume', () => { suspended = false; lastTick = performance.now(); });
  saveTimer = setInterval(() => store.flush(), 5000); saveTimer.unref();
  persist(); loop(); syncRock();
  startUpdates({ onReady: version => {
    tray?.setToolTip(`Byte · update v${version} ready, right-click to restart`);
    if (Notification.isSupported()) new Notification({ title: 'Byte update ready ✦', body: `v${version} installs the next time Byte restarts. Right-click Byte → Restart to update.`, icon: path.join(root, 'assets', 'icon.png') }).show();
  }, onAvailable: version => {
    tray?.setToolTip(`Byte · v${version} is out, right-click to download`);
    if (Notification.isSupported()) { const n = new Notification({ title: 'A new Byte is here ✦', body: `v${version} is out. Click to download it.`, icon: path.join(root, 'assets', 'icon.png') }); n.on('click', openDownload); n.show(); }
  } });
}
if (locked) {
  app.whenReady().then(start).catch(error => { dialog.showErrorBox('Byte could not start', error.message); app.quit(); });
  app.on('second-instance', () => { if (pet) showSettings(); });
  app.on('activate', () => { if (pet) showSettings(); });
  app.on('before-quit', () => { quitting = true; clearTimeout(loopTimer); clearInterval(saveTimer); drag = null; persist(); for (const f of friends.values()) saveFriendSpot(f); store?.flush(); tray?.destroy(); });
  app.on('window-all-closed', () => app.quit());
}
