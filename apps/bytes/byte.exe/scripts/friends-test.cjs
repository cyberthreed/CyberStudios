'use strict';
// Live check of friends (dev only, throwaway test profile): friend windows, meeting, room switcher, swapping, crossing monitors.
// usage: node scripts/friends-test.cjs <out folder>
const { _electron: electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
(async () => {
  const out = process.argv[2] || '.';
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'byte-friends-'));
  // Byte just right of the monitor edge, Neo left of it: she has to cross screens to reach him.
  fs.writeFileSync(path.join(data, 'byte-state.json'), JSON.stringify({ version: 1,
    settings: { pet: 'byte', friends: ['neo', 'reggie'], wander: false, followCursor: false, speed: 100 },
    position: { x: 2000, y: 600 }, friendSpots: { neo: { x: 1700, y: 600 }, reggie: { x: 400, y: 600 } } }));
  const app = await electron.launch({ executablePath: require('electron'), args: [path.join(__dirname, '..'), '--byte-test', '--pet-only'], env: { ...process.env, BYTE_TEST_DATA: data }, timeout: 30000 });
  const pet = await app.firstWindow();
  const wait = ms => pet.waitForTimeout(ms);
  const wins = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(w => w.isVisible()).map(w => ({ page: w.webContents.getURL().split('/').pop(), title: w.getTitle(), ...w.getBounds() })));
  await wait(3000);
  let w = await wins(); console.log('windows', w.map(x => `${x.page} ${x.title} @${x.x},${x.y}`));
  assert.equal(w.filter(x => x.page === 'friend.html').length, 2, 'two friends out');
  // Neo seeks Byte (she favors him) and they meet.
  let met = null;
  for (let i = 0; i < 80 && !met; i++) {
    await wait(500);
    const s = await pet.evaluate(() => window.byte.snapshot());
    if (s.reaction?.kind === 'meet') met = { byte: s.reaction.text, others: s.friendsOut.map(f => `${f.name}: ${f.reaction?.text || ''}`) };
  }
  w = await wins(); console.log('met', met, w.filter(x => x.page !== 'index.html').map(x => `${x.title} @${x.x}`));
  assert.ok(met, 'byte met a friend');
  const neo = w.find(x => x.title.startsWith('Neo'));
  console.log('neo crossed to the second monitor:', neo.x + neo.width / 2 > 1920);
  // room: open it, use hangout, then pick Neo as the main pet (Byte becomes a friend)
  await pet.evaluate(() => window.byte.action('settings'));
  let panel; for (let i = 0; !panel && i < 30; i++) { await wait(200); panel = app.windows().find(p => p.url() === 'byte://app/settings.html'); }
  await wait(1500);
  await panel.evaluate(() => window.byte.action('hangout')); await wait(400);
  await panel.screenshot({ path: path.join(out, 'friends-room.png') });
  let s = await panel.evaluate(() => window.byte.settings({ pet: 'neo' }));
  console.log('after swap', s.petName, s.settings.friends);
  assert.equal(s.petName, 'Neo'); assert.deepEqual([...s.settings.friends].sort(), ['byte', 'reggie']);
  await wait(1500); await panel.screenshot({ path: path.join(out, 'friends-room-neo.png') });
  w = await wins(); console.log('windows after swap', w.map(x => `${x.page} ${x.title}`));
  await app.close();
  console.log('FRIENDS PASS');
})().catch(e => { console.error('FRIENDS FAIL', e); process.exit(1); });
