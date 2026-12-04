'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Desktop, CURSOR_ROLES } = require('../src/lib/system.cjs');
const content = path.join(__dirname, '..', 'src', 'content');
const catalog = JSON.parse(fs.readFileSync(path.join(content, 'catalog.json'), 'utf8'));

test('every catalog file exists and ids are unique', () => {
  const ids = new Set();
  for (const item of catalog.items) {
    assert.ok(!ids.has(item.id), 'duplicate ' + item.id); ids.add(item.id);
    if (item.thumb) assert.ok(fs.existsSync(path.join(content, 'thumbs', item.thumb)), item.thumb);
    if (item.file) assert.ok(fs.existsSync(path.join(content, 'wallpapers', item.file)), item.file);
  }
  for (const item of catalog.items.filter(i => i.category === 'Themes'))
    for (const part of item.includes) assert.ok(ids.has(part.split(':')[1]), item.id + ' → ' + part);
});
test('the CyberSpace set covers every Windows cursor role with a real file', () => {
  assert.deepEqual(Object.keys(catalog.cursorRoles).sort(), [...CURSOR_ROLES].sort());
  for (const file of Object.values(catalog.cursorRoles)) assert.ok(fs.existsSync(path.join(content, 'cursors', 'cyberspace', file)), file);
});
test('preview-only and unknown items are refused before touching the desktop', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cys-'));
  const d = new Desktop(dir, content, catalog);
  await assert.rejects(d.apply('cyber-cyan'), /preview-only/);
  await assert.rejects(d.apply('nope'), /Unknown item/);
  await assert.rejects(d.restore('missing'), /missing/);
  assert.deepEqual(d.points(), []);
});
test('themes expand to their wallpaper and cursors', () => {
  const d = new Desktop(fs.mkdtempSync(path.join(os.tmpdir(), 'cys-')), content, catalog);
  assert.deepEqual(d.parts(d.item('elsewhere-classic')).map(p => p.id), ['elsewhere-sky', 'cyberspace']);
});
test('update check only offers newer versions', () => {
  const { newer } = require('../src/lib/version.cjs');
  assert.equal(newer('1.0.1', '1.0.0'), true); assert.equal(newer('1.0.0', '1.0.0'), false);
});
test('wallpaper copies get a real image extension', () => {
  const { imageExt } = require('../src/lib/system.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cys-'));
  const jpg = path.join(dir, 'TranscodedWallpaper'); fs.writeFileSync(jpg, Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
  const png = path.join(dir, 'x'); fs.writeFileSync(png, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  assert.equal(imageExt(jpg), '.jpg'); assert.equal(imageExt(png), '.png');
});
