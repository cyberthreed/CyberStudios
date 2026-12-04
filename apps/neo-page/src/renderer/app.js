// Neo-Page editor. Based on Eid's first build; adds blinkies, 88x31 buttons, Byte stickers, more templates and autosave.
const $ = id => document.getElementById(id);
const native = window.neoNative || null;

const STICKERS = { 'byte-sit': 'Byte (sitting)', 'byte-love': 'Byte (love)', 'byte-play': 'Byte (playing)', 'byte-nap': 'Byte (nap)', 'byte-snack': 'Byte (snack)', 'byte-walk': 'Byte (walking)' };
const BLINKIE_STYLES = ['pastel', 'neon', 'glitter', 'sky', 'bloodbath', 'static'];
const BUTTON_STYLES = ['bubblegum', 'chrome', 'lime', 'sky', 'midnight'];
// Each block: [type, text, extra]. extra = style for blinkies/buttons/stickers, link for buttons.
const BLOCKS = {
  Header: ['Welcome to my page'],
  Marquee: [''],
  'Text block': ['My little corner of the internet.'],
  Blinkie: ['under construction', 'pastel'],
  '88x31 button': ['my site ♡', 'bubblegum', ''],
  'Byte sticker': ['', 'byte-love'],
  Divider: [''],
  'Visitor counter': [''],
  Guestbook: ['Sign my guestbook'],
};
const TEMPLATES = {
  'Starter Cozy': { bg: '#fff4fb', accent: '#ff2e9a', pattern: 'checker', font: 'Courier New', marquee: 'Thanks for stopping by!', title: 'My little corner',
    items: [['Header', 'My little corner'], ['Marquee', ''], ['Byte sticker', '', 'byte-love'], ['Text block', 'My little corner of the internet.'], ['Blinkie', 'under construction', 'pastel'], ['Visitor counter', '']] },
  'Elsewhere Sky': { bg: '#cfe8ff', accent: '#2f86f0', pattern: 'sky', font: 'Trebuchet MS', marquee: '~*welcome to my cloud*~', title: 'somewhere elsewhere',
    items: [['Header', 'somewhere elsewhere ☁'], ['Marquee', ''], ['Text block', 'blue skies, glossy bubbles and my favorite things.'], ['Blinkie', 'cloud kid', 'sky'], ['88x31 button', 'elsewhere', 'sky', ''], ['Guestbook', 'say hi ♡']] },
  'Bubblegum Bloodbath': { bg: '#ff9bd2', accent: '#ff2e95', pattern: 'halftone', font: 'Impact', marquee: 'xXx enter if u dare xXx', title: 'bubblegum bloodbath',
    items: [['Header', 'BUBBLEGUM BLOODBATH'], ['Marquee', ''], ['Blinkie', 'sweet but deadly', 'bloodbath'], ['Text block', 'cute on the outside. do not trust the cute.'], ['Divider', ''], ['Guestbook', 'leave a mark']] },
  'Dead Signal': { bg: '#0c0f12', accent: '#c8ff2e', pattern: 'stars', font: 'Courier New', marquee: 'SIGNAL LOST · SIGNAL LOST · SIGNAL LOST', title: 'dead signal',
    items: [['Header', '// dead signal'], ['Marquee', ''], ['Blinkie', 'no carrier', 'static'], ['Text block', 'transmission received at 3:33. do not reply.'], ['Visitor counter', '']] },
  'Y2K Fan Shrine': { bg: '#f3e9ff', accent: '#b95cff', pattern: 'stars', font: 'Arial Black', marquee: '★ this shrine is dedicated to my favorite things ★', title: 'my fan shrine',
    items: [['Header', '✧ my fan shrine ✧'], ['Marquee', ''], ['Byte sticker', '', 'byte-play'], ['Blinkie', 'certified fan', 'glitter'], ['Text block', 'everything i love, all in one place.'], ['88x31 button', 'fan club', 'chrome', ''], ['Guestbook', 'fellow fans, sign here']] },
  'Late-Night Forum': { bg: '#d9b8ff', accent: '#c8ff2e', pattern: 'plain', font: 'Verdana', marquee: 'The boards are open', title: 'The Midnight Forum',
    items: [['Header', 'The Midnight Forum'], ['Marquee', ''], ['Guestbook', 'Sign the guestbook']] },
  'Pastel Shrine': { bg: '#fff4fb', accent: '#d9b8ff', pattern: 'plain', font: 'Georgia', marquee: 'made with love', title: 'My Pastel Shrine',
    items: [['Header', 'My Pastel Shrine'], ['Blinkie', 'made with love', 'pastel'], ['Text block', 'A shrine to my favorite things.']] },
  Blank: { bg: '#ffffff', accent: '#ff2e9a', pattern: 'plain', font: 'Courier New', marquee: 'Thanks for stopping by!', title: 'My Neo-Page', items: [] },
};
const EFFECTS = ['Cursor trail', 'Sparkle', 'Starfield'];
const SAVE_KEY = 'neo-page-project-v2';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeLink = v => /^https?:\/\/[^\s"'<>]+$/i.test(String(v || '').trim()) ? String(v).trim() : '';
const stickerData = {};   // name -> data URL (preview) ; stickerBytes -> Uint8Array (export)
const stickerBytes = {};
await Promise.all(Object.keys(STICKERS).map(async name => {
  const buf = new Uint8Array(await (await fetch(`../content/stickers/${name}.png`)).arrayBuffer());
  stickerBytes[name] = buf;
  let s = ''; for (const b of buf) s += String.fromCharCode(b);
  stickerData[name] = 'data:image/png;base64,' + btoa(s);
}));

let page;
function load() {
  try { const saved = JSON.parse(localStorage.getItem(SAVE_KEY)); if (saved && Array.isArray(saved.items)) return saved; } catch { /* first run */ }
  return null;
}
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(page)); } catch { /* storage blocked */ } }
function fromTemplate(name) { const t = TEMPLATES[name]; return { template: name, ...structuredClone(t), effects: [], badge: true }; }

function patternCSS(p, bg, accent, dark) {
  if (dark) return '';
  switch (p) {
    case 'checker': return `background-image:repeating-conic-gradient(${accent}22 0 25%,transparent 0 50%);background-size:48px 48px;`;
    case 'stars': return `background-image:radial-gradient(${accent}66 1.2px,transparent 1.6px),radial-gradient(#ffffff88 1px,transparent 1.4px);background-size:38px 38px,23px 23px;background-position:0 0,11px 17px;`;
    case 'halftone': return `background-image:radial-gradient(#ffffff55 3px,transparent 3.5px);background-size:22px 22px;`;
    case 'sky': return `background-image:linear-gradient(180deg,#7cc3ff 0%,${bg} 55%,#ffffff 100%);background-attachment:fixed;`;
    default: return '';
  }
}

/** The exported site. `stickerSrc` maps sticker names to URLs (data: in preview, files in the export). */
function siteHTML({ dark = false, preview = false, stickerSrc = stickerData } = {}) {
  const [ink, bg] = dark ? ['#fff4fb', '#1a0b2e'] : [page.bg === '#0c0f12' ? '#d7ffe0' : '#1a0b2e', page.bg];
  const cardBg = dark || page.bg === '#0c0f12' ? '#171c21' : '#ffffff';
  const markup = page.items.map(([type, value, extra, link]) => {
    const t = esc(value);
    switch (type) {
      case 'Header': return `<h1>${t}</h1>`;
      case 'Marquee': return `<div class="marquee"><span>${esc(page.marquee)}</span></div>`;
      case 'Blinkie': return `<p><span class="blinkie b-${BLINKIE_STYLES.includes(extra) ? extra : 'pastel'}">${t}</span></p>`;
      case '88x31 button': {
        const href = safeLink(link), inner = `<span class="btn88 s-${BUTTON_STYLES.includes(extra) ? extra : 'bubblegum'}">${t}</span>`;
        return `<p>${href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${inner}</a>` : inner}</p>`;
      }
      case 'Byte sticker': return stickerSrc[extra] ? `<p class="sticker"><img src="${esc(stickerSrc[extra])}" alt="Byte the pixel cat" width="120"></p>` : '';
      case 'Divider': return '<p class="divider" aria-hidden="true">✦ · ✧ · ✦ · ✧ · ✦</p>';
      case 'Visitor counter': return '<p>Visits on this browser <output data-counter>000001</output></p>';
      case 'Guestbook': return `<section data-guestbook><h2>${t}</h2><p class="small">Notes are saved in each visitor’s own browser.</p><form><label>Your note <input required maxlength="200"></label> <button>Sign</button></form><ul></ul></section>`;
      default: return `<p>${t}</p>`;
    }
  }).join('\n');
  const badge = page.badge ? `<p class="made"><a href="https://cyberthreed.github.io/CyberStudios/" target="_blank" rel="noopener"><span class="btn88 s-made">made w/<br>NEO-PAGE ✦</span></a></p>` : '';
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(page.title || 'My Neo-Page')}</title>
<style>*{box-sizing:border-box}body{margin:0;background:${bg};${patternCSS(page.pattern, bg, page.accent, dark)}color:${ink};font:16px Verdana,system-ui,sans-serif;padding:clamp(14px,5vw,46px)}
main{position:relative;z-index:1;max-width:760px;margin:auto;background:${cardBg};padding:clamp(16px,5vw,38px);border:3px solid ${ink};box-shadow:6px 6px ${ink};overflow-wrap:anywhere}
h1,h2{font-family:"${page.font}",Verdana,sans-serif}h1{font-size:clamp(28px,6vw,54px);margin-top:0}
.marquee{overflow:hidden;background:${page.accent};color:#1a0b2e;padding:9px;border:2px solid ${ink}}.marquee span{display:block;width:max-content;animation:scroll 12s linear infinite;font-weight:bold}
output,button{background:${page.accent};color:#1a0b2e;padding:5px 8px;border:2px solid ${ink};font:inherit}
.small{font-size:13px;opacity:.75}.sticker img{image-rendering:pixelated;filter:drop-shadow(3px 3px 0 ${ink}55)}.divider{text-align:center;letter-spacing:4px;color:${page.accent}}
.blinkie{display:inline-flex;align-items:center;justify-content:center;width:150px;height:20px;font:bold 11px/1 "Courier New",monospace;letter-spacing:.5px;border:1px solid #1a0b2e;overflow:hidden;white-space:nowrap}
.b-pastel{background:repeating-linear-gradient(90deg,#ffd6ee 0 10px,#e7d4ff 10px 20px);color:#c4127a;animation:blinkie 1s steps(1) infinite}
.b-neon{background:#111;color:#c8ff2e;text-shadow:0 0 4px #c8ff2e;animation:flick 1.2s steps(1) infinite}
.b-glitter{background:linear-gradient(90deg,#ffd1f2,#d8c2ff,#c2f0ff,#ffd1f2);background-size:300% 100%;color:#7a1f8f;animation:shine 2s linear infinite}
.b-sky{background:linear-gradient(#bfe2ff,#5aa9f5);color:#fff;text-shadow:1px 1px 0 #1d5fbf;animation:blinkie 1.4s steps(1) infinite}
.b-bloodbath{background:#ff4fa8;color:#fff;text-shadow:1px 1px 0 #6b0034;animation:flick .9s steps(1) infinite}
.b-static{background:repeating-linear-gradient(0deg,#333 0 1px,#555 1px 2px);color:#ddd;animation:flick .5s steps(1) infinite}
.btn88{display:inline-flex;align-items:center;justify-content:center;text-align:center;width:88px;height:31px;font:bold 9px/1.1 Verdana,sans-serif;border:2px outset #fff;overflow:hidden}
.s-bubblegum{background:linear-gradient(#ffb3dc,#ff2e9a);color:#fff;text-shadow:1px 1px 0 #8a0050}.s-chrome{background:linear-gradient(#fff,#c9ced6 50%,#9aa3ad 51%,#e6e9ee);color:#1a0b2e}
.s-lime{background:#1a0b2e;color:#c8ff2e}.s-sky{background:linear-gradient(#e6f4ff,#5aa9f5);color:#0b3c8c}.s-midnight{background:linear-gradient(#3b2b56,#0f0a18);color:#ff9bd2}
.s-made{background:linear-gradient(#d9b8ff,#ff2e9a);color:#1a0b2e}.made{text-align:right;margin:20px 0 0}a .btn88:hover{filter:brightness(1.1)}
.star,.trail{position:fixed;pointer-events:none}.star{color:${dark ? '#d9b8ff' : page.accent}}.twinkle{animation:sparkle 2.4s infinite alternate}.trail{z-index:2;color:#ff2e9a}
@keyframes scroll{from{transform:translateX(100vw)}to{transform:translateX(-100%)}}@keyframes blinkie{50%{filter:hue-rotate(40deg) brightness(1.15)}}@keyframes flick{50%{opacity:.45}}@keyframes shine{to{background-position:300% 0}}@keyframes sparkle{to{opacity:.3}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}</style>
<main>${markup}${badge}</main><script>(${siteBehavior.toString()})(${JSON.stringify(page.effects)},${preview})<\/script></html>`;
}

function siteBehavior(effects, preview) {
  const counters = document.querySelectorAll('[data-counter]');
  const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(location.pathname + key)) ?? fallback; } catch { return fallback; } };
  const write = (key, value) => { try { localStorage.setItem(location.pathname + key, JSON.stringify(value)); } catch { /* blocked */ } };
  if (!preview && counters.length) {
    const visits = Number(read(':visits', 0)) + 1; write(':visits', visits);
    counters.forEach(counter => { counter.textContent = String(visits).padStart(6, '0'); });
  }
  document.querySelectorAll('[data-guestbook]').forEach((guestbook, index) => {
    const key = ':entries:' + index, list = guestbook.querySelector('ul'), entries = read(key, []);
    const add = note => { const item = document.createElement('li'); item.textContent = note; list.append(item); };
    entries.forEach(add);
    guestbook.querySelector('form').onsubmit = event => {
      event.preventDefault();
      const input = event.currentTarget.querySelector('input'), note = input.value.trim();
      if (!note) return; entries.push(note); write(key, entries); add(note); input.value = '';
    };
  });
  if (effects.includes('Starfield') || effects.includes('Sparkle')) {
    for (let i = 0; i < (effects.includes('Starfield') ? 65 : 24); i++) {
      const star = document.createElement('span');
      star.className = 'star' + (effects.includes('Sparkle') ? ' twinkle' : '');
      star.setAttribute('aria-hidden', 'true'); star.textContent = effects.includes('Sparkle') ? '✦' : '·';
      star.style.cssText = 'left:' + Math.random() * 100 + '%;top:' + Math.random() * 100 + '%;animation-delay:' + Math.random() * 2 + 's';
      document.body.append(star);
    }
  }
  let last = 0;
  if (effects.includes('Cursor trail')) document.addEventListener('pointermove', event => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || performance.now() - last < 35) return;
    last = performance.now();
    const dot = document.createElement('span'); dot.className = 'trail'; dot.textContent = '✦'; dot.setAttribute('aria-hidden', 'true');
    dot.style.cssText = 'left:' + event.clientX + 'px;top:' + event.clientY + 'px';
    document.body.append(dot); setTimeout(() => dot.remove(), 350);
  });
}

function preview() { $('preview').srcdoc = siteHTML({ dark: $('dark').checked, preview: true }); save(); }
function select(options, value, onChange) {
  const s = document.createElement('select');
  for (const [v, label] of options) s.add(new Option(label, v));
  s.value = value; s.onchange = () => onChange(s.value); return s;
}
function refresh() {
  for (const key of ['bg', 'accent', 'font', 'marquee', 'title', 'pattern']) $(key).value = page[key] ?? '';
  $('badge').checked = page.badge !== false;
  $('effects').querySelectorAll('input').forEach(input => { input.checked = page.effects.includes(input.value); });
  $('edit').replaceChildren();
  if (!page.items.length) { const p = document.createElement('p'); p.textContent = 'Your page is empty. Click a block on the left to add one ✦'; $('edit').append(p); }
  page.items.forEach((item, index) => {
    const [kind, value, extra, link] = item;
    const row = document.createElement('div'); row.className = 'row';
    const title = document.createElement('span'); title.textContent = kind; row.append(title);
    if (!['Visitor counter', 'Marquee', 'Byte sticker', 'Divider'].includes(kind)) {
      const field = document.createElement('input'); field.type = 'text'; field.value = value; field.maxLength = kind === 'Blinkie' ? 22 : kind === '88x31 button' ? 20 : 400;
      field.setAttribute('aria-label', kind + ' text'); field.oninput = () => { item[1] = field.value; preview(); }; row.append(field);
    }
    if (kind === 'Blinkie') row.append(select(BLINKIE_STYLES.map(s => [s, s]), extra, v => { item[2] = v; preview(); }));
    if (kind === '88x31 button') {
      row.append(select(BUTTON_STYLES.map(s => [s, s]), extra, v => { item[2] = v; preview(); }));
      const url = document.createElement('input'); url.type = 'url'; url.placeholder = 'https://link (optional)'; url.value = link || '';
      url.setAttribute('aria-label', 'Button link'); url.oninput = () => { item[3] = url.value; preview(); }; row.append(url);
    }
    if (kind === 'Byte sticker') row.append(select(Object.entries(STICKERS), extra, v => { item[2] = v; preview(); }));
    const up = document.createElement('button'); up.textContent = '↑'; up.setAttribute('aria-label', 'Move ' + kind + ' up'); up.disabled = index === 0;
    up.onclick = () => { [page.items[index - 1], page.items[index]] = [page.items[index], page.items[index - 1]]; refresh(); };
    const remove = document.createElement('button'); remove.textContent = 'Remove'; remove.setAttribute('aria-label', 'Remove ' + kind);
    remove.onclick = () => { page.items.splice(index, 1); refresh(); };
    row.append(up, remove); $('edit').append(row);
  });
  preview();
}

// Templates, blocks, effects, properties
for (const name of Object.keys(TEMPLATES)) $('template').add(new Option(name, name));
$('template').onchange = e => {
  if (page.items.length && !confirm('Switch template? Your current blocks will be replaced.')) { $('template').value = page.template; return; }
  page = fromTemplate(e.target.value); refresh();
};
$('reset').onclick = () => { if (confirm('Start over from the “' + page.template + '” template?')) { page = fromTemplate(page.template); refresh(); } };
for (const [kind, defaults] of Object.entries(BLOCKS)) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = '+ ' + kind;
  b.onclick = () => { page.items.push([kind, ...structuredClone(defaults)]); refresh(); }; $('blocks').append(b);
}
for (const effect of EFFECTS) {
  const label = document.createElement('label'), input = document.createElement('input');
  label.className = 'check'; input.type = 'checkbox'; input.value = effect;
  input.onchange = () => { page.effects = Array.from($('effects').querySelectorAll('input:checked'), f => f.value); preview(); };
  label.append(input, ' ' + effect); $('effects').append(label);
}
for (const key of ['bg', 'accent', 'font', 'marquee', 'title', 'pattern']) $(key).oninput = $(key).onchange = () => { page[key] = $(key).value; preview(); };
$('badge').onchange = () => { page.badge = $('badge').checked; preview(); };
$('dark').onchange = preview;

// Export: index.html + any Byte stickers used, in a zip.
function crc32(data) { let c = 0xffffffff; for (const b of data) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0); } return (c ^ 0xffffffff) >>> 0; }
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let offset = 0, dirSize = 0;
  for (const [filename, content] of Object.entries(files)) {
    const name = enc.encode(filename), data = typeof content === 'string' ? enc.encode(content) : content, crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30)), index = new DataView(new ArrayBuffer(46));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(10, 0, true); local.setUint16(12, 33, true);
    local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true); local.setUint16(26, name.length, true);
    index.setUint32(0, 0x02014b50, true); index.setUint16(4, 20, true); index.setUint16(6, 20, true); index.setUint16(14, 33, true);
    index.setUint32(16, crc, true); index.setUint32(20, data.length, true); index.setUint32(24, data.length, true);
    index.setUint16(28, name.length, true); index.setUint32(42, offset, true);
    parts.push(new Uint8Array(local.buffer), name, data); central.push(new Uint8Array(index.buffer), name);
    offset += 30 + name.length + data.length; dirSize += 46 + name.length;
  }
  const end = new DataView(new ArrayBuffer(22)), count = Object.keys(files).length;
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true); end.setUint32(12, dirSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)], out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0; for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}
function exportBytes() {
  const used = [...new Set(page.items.filter(i => i[0] === 'Byte sticker' && STICKERS[i[2]]).map(i => i[2]))];
  const files = { 'index.html': siteHTML({ stickerSrc: Object.fromEntries(used.map(n => [n, `stickers/${n}.png`])) }),
    'README.txt': 'Upload index.html (and the stickers folder, if there is one) to the root of your Neocities or GitHub Pages site.\nGuestbook notes and visits are saved in each visitor\'s own browser.\nMade with Neo-Page by CyberStudios ✦\n' };
  for (const n of used) files[`stickers/${n}.png`] = stickerBytes[n];
  return makeZip(files);
}
window.neoTest = { exportBytes };
$('export').onclick = async () => {
  const bytes = exportBytes(), name = (page.title || 'my-neo-page').toLowerCase();
  if (native) {
    try { const r = await native.saveZip(bytes, name); $('status').textContent = r.saved ? `Saved ${r.file} ✦` : ''; }
    catch (e) { $('status').textContent = 'Couldn’t save: ' + e.message; }
    return;
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
  const a = document.createElement('a'); a.href = url; a.download = name + '.zip'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  $('status').textContent = 'ZIP exported ✦';
};
const upd = $('update');
native?.onUpdate(state => { upd.hidden = false; upd.textContent = state.ready ? `Restart to update (v${state.ready})` : `New version v${state.available} ✦`; });
upd.onclick = () => native?.update();

page = load() || fromTemplate('Starter Cozy');
$('template').value = page.template in TEMPLATES ? page.template : 'Starter Cozy';
refresh();
