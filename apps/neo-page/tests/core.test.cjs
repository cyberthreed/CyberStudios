'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'app.js'), 'utf8');
test('every sticker the editor offers is bundled', () => {
  const names = [...src.matchAll(/'(byte-[a-z]+)': 'Byte/g)].map(m => m[1]);
  assert.ok(names.length >= 6);
  for (const n of names) assert.ok(fs.existsSync(path.join(__dirname, '..', 'src', 'content', 'stickers', n + '.png')), n);
});
test('no Comic Sans anywhere', () => {
  for (const f of ['renderer/app.js', 'renderer/style.css', 'renderer/index.html'])
    assert.ok(!/comic sans/i.test(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')), f);
});
test('update check only offers newer versions', () => {
  const { newer } = require('../src/lib/version.cjs');
  assert.equal(newer('1.0.1', '1.0.0'), true); assert.equal(newer('1.0.0', '1.0.0'), false);
});
