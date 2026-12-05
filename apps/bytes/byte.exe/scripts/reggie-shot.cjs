'use strict';
// Opens Byte.exe hidden-ish with Reggie picked and saves screenshots of the room and the desktop pet. Dev check only.
// usage: node scripts/reggie-shot.cjs <out folder>
const { _electron: electron } = require('playwright-core');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
(async () => {
  const out = process.argv[2] || '.';
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'byte-reggie-'));
  fs.writeFileSync(path.join(data, 'byte-state.json'), JSON.stringify({ version: 1, settings: { pet: 'reggie', followCursor: false, wander: false } }));
  const executablePath = require('electron');
  const app = await electron.launch({ executablePath, args: [path.join(__dirname, '..'), '--byte-test'], env: { ...process.env, BYTE_TEST_DATA: data }, timeout: 30000 });
  const pet = await app.firstWindow();
  await pet.waitForTimeout(2500);
  let panel = app.windows().find(p => p.url() === 'byte://app/settings.html');
  for (let i = 0; !panel && i < 20; i++) { await pet.waitForTimeout(250); panel = app.windows().find(p => p.url() === 'byte://app/settings.html'); }
  const snap = await pet.evaluate(() => window.byte.snapshot());
  console.log('pet', snap.petName, snap.manifest.image, 'bubble', snap.bubbles.pet);
  await pet.screenshot({ path: path.join(out, 'reggie-pet-window.png') });
  if (panel) { await panel.waitForTimeout(800); await panel.screenshot({ path: path.join(out, 'reggie-room.png') }); }
  await pet.evaluate(() => window.byte.action('pet')); await pet.waitForTimeout(700);
  await pet.screenshot({ path: path.join(out, 'reggie-petted.png') });
  await app.close();
})().catch(e => { console.error(e); process.exit(1); });
