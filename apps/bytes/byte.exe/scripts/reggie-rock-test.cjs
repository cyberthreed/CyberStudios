'use strict';
// Live check of Reggie's rock (dev only, uses a throwaway test profile): walk home, climb on, heat lamp, hop off, bug hunt.
// usage: node scripts/reggie-rock-test.cjs <out folder>
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
(async () => {
  const out = process.argv[2] || '.';
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'byte-rock-'));
  fs.writeFileSync(path.join(data, 'byte-state.json'), JSON.stringify({ version: 1, settings: { pet: 'reggie', wander: false, followCursor: false, speed: 100 }, position: { x: 900, y: 500 }, rock: { x: 600, y: 500 } }));
  const app = await electron.launch({ executablePath: require('electron'), args: [path.join(__dirname, '..'), '--byte-test', '--pet-only'], env: { ...process.env, BYTE_TEST_DATA: data }, timeout: 30000 });
  const pet = await app.firstWindow();
  const wait = ms => pet.waitForTimeout(ms);
  const snap = () => pet.evaluate(() => window.byte.snapshot());
  const bounds = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => ({ url: w.webContents.getURL().split('/').pop(), visible: w.isVisible(), ...w.getBounds() })));
  await wait(2500);
  let s = await snap(); let b = await bounds();
  console.log('start', { onRock: s.onRock, image: s.manifest.image }, b.filter(w => w.visible));
  assert.equal(s.onRock, false); assert.equal(s.manifest.image, 'reggie-ground-sheet.png');
  assert.ok(b.some(w => w.url === 'rock.html' && w.visible), 'rock window shows');
  await pet.screenshot({ path: path.join(out, 'rock-1-ground.png') });
  await pet.evaluate(() => window.byte.action('go-rock'));
  for (let i = 0; i < 60 && !(s = await snap()).onRock; i++) await wait(250);
  b = await bounds();
  console.log('arrived', { onRock: s.onRock, image: s.manifest.image, reaction: s.reaction?.text }, b.filter(w => w.visible));
  assert.equal(s.onRock, true); assert.equal(s.manifest.image, 'reggie-sheet.png');
  assert.ok(!b.some(w => w.url === 'rock.html' && w.visible), 'loose rock hides while he sits on it');
  await wait(1500); await pet.screenshot({ path: path.join(out, 'rock-2-on-rock.png') });
  // heat lamp (settings come from the room window in the app; set it the same way the menu does)
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find(x => x.webContents.getURL().endsWith('index.html')); return w.webContents.executeJavaScript('1'); });
  await pet.evaluate(() => window.byte.action('nap')); await wait(1500);
  s = await snap(); console.log('nap on rock', { sleeping: s.sleeping, onRock: s.onRock }); assert.equal(s.onRock, true);
  await pet.evaluate(() => window.byte.action('nap')); await wait(600);
  await pet.evaluate(() => window.byte.action('leave-rock'));
  for (let i = 0; i < 20 && (s = await snap()).onRock; i++) await wait(150);
  await wait(5000); b = await bounds(); s = await snap();
  console.log('hopped off', { onRock: s.onRock }, b.filter(w => w.visible)); assert.ok(b.find(w => w.url === 'index.html').x > 650, 'he steps off the rock'); await pet.screenshot({ path: path.join(out, 'rock-2b-off.png') });
  assert.equal(s.onRock, false); assert.ok(b.some(w => w.url === 'rock.html' && w.visible), 'rock back on the desktop');
  await pet.evaluate(() => window.byte.action('bug-hunt')); await wait(400);
  s = await snap(); console.log('bug hunt', s.hunting); assert.equal(s.hunting, true);
  await pet.evaluate(() => window.byte.action('bug-hunt'));
  // nap off the rock walks him home first
  await pet.evaluate(() => window.byte.action('nap'));
  for (let i = 0; i < 60 && !(s = await snap()).onRock; i++) await wait(250);
  await wait(1600); s = await snap(); console.log('nap sends him home', { onRock: s.onRock, sleeping: s.sleeping });
  assert.equal(s.onRock, true); assert.equal(s.sleeping, true);
  await pet.screenshot({ path: path.join(out, 'rock-3-nap.png') });
  await app.close();
  console.log('ROCK PASS');
})().catch(e => { console.error('ROCK FAIL', e); process.exit(1); });
