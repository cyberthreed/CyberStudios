// Cy's Shop screen. The catalog lists what's for sale; the desktop bridge (window.shopNative) applies it for real.
const $ = id => document.getElementById(id);
const native = window.shopNative || null;
const catalog = await (await fetch('../content/catalog.json')).json();
const items = catalog.items;
const CATEGORIES = ['Themes', 'Wallpapers', 'Cursors', 'Accents', 'Favorites'];
const thumb = name => '../content/thumbs/' + name;

let info = native ? await native.info() : { platform: 'Preview', supported: {}, points: [], update: null };
let mode = 'Browse', category = 'Themes', selection = items[0].id, notice = '', busy = false;
let favorites = []; try { favorites = JSON.parse(localStorage.getItem('cys-favorites')) || []; } catch { /* private mode */ }
const saveFavorites = () => { try { localStorage.setItem('cys-favorites', JSON.stringify(favorites)); } catch { /* ignore */ } };
let applied = null; try { applied = localStorage.getItem('cys-applied'); } catch { /* ignore */ }

const lookup = id => items.find(i => i.id === id);
const parts = item => item.category === 'Themes' ? item.includes.map(s => lookup(s.split(':')[1])).filter(Boolean) : [item];
function add(parent, tag, text, className) { const el = document.createElement(tag); if (text) el.textContent = text; if (className) el.className = className; parent.append(el); return el; }
function button(parent, label, action, className) { const el = add(parent, 'button', label, className); el.type = 'button'; el.onclick = action; return el; }

async function act(fn, success) {
  if (busy) return; busy = true; notice = 'Working…'; render();
  try { const result = await fn(); info.points = result.points || info.points; if (result.applied) { applied = result.applied; try { localStorage.setItem('cys-applied', applied); } catch { /* ignore */ } } notice = success; }
  catch (error) { notice = String(error.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); }
  finally { busy = false; render(); }
}

function preview(item) {
  const d = $('desktop'), p = item ? parts(item) : [];
  const wall = p.find(x => x.category === 'Wallpapers'), cursors = p.find(x => x.category === 'Cursors');
  d.style.backgroundImage = wall ? `url("${thumb(wall.thumb)}")` : '';
  d.style.setProperty('--accent', item?.accent || '#c9ced6');
  $('pointer').replaceChildren(cursors ? Object.assign(document.createElement('img'), { src: thumb('cyberspace-pointer.png'), alt: '' }) : document.createTextNode('➤'));
  
  $('sample').textContent = item?.name || 'Original desktop';
}

function render() {
  $('browse').setAttribute('aria-pressed', String(mode === 'Browse'));
  $('installed').setAttribute('aria-pressed', String(mode === 'Installed'));
  const u = $('update');
  u.hidden = !info.update; if (info.update) u.textContent = info.update.ready ? `Restart to update (v${info.update.ready})` : `New version v${info.update.available} ✦`;

  $('categories').replaceChildren();
  for (const name of CATEGORIES) {
    const b = button($('categories'), name, () => { mode = 'Browse'; category = name; selection = visible()[0]?.id || null; render(); });
    b.setAttribute('aria-pressed', String(mode === 'Browse' && category === name));
  }
  $('listing').textContent = mode === 'Installed' ? 'Installed & restore points' : category;
  $('cards').replaceChildren(); $('history').replaceChildren(); $('detail').replaceChildren();

  const list = visible();
  if (!list.length) add($('cards'), 'p', mode === 'Installed' ? 'Nothing applied yet.' : category === 'Favorites' ? 'no favorites yet ♡' : 'No items yet.');
  for (const item of list) {
    const card = button($('cards'), '', () => { selection = item.id; render(); }, 'card');
    card.setAttribute('aria-pressed', String(selection === item.id));
    if (item.thumb) { const img = add(card, 'img', '', 'thumb'); img.src = thumb(item.thumb); img.alt = ''; }
    else { const sw = add(card, 'span', '', 'thumb'); sw.style.setProperty('--swatch', item.accent); }
    add(card, 'strong', item.name); add(card, 'small', item.category === 'Themes' ? 'Theme · ' + parts(item).length + ' pieces' : item.category);
  }

  if (mode === 'Installed') {
    add($('history'), 'h2', 'Restore points');
    const ul = add($('history'), 'ul', '', 'history');
    if (!info.points.length) add(ul, 'li', 'No restore points yet. Applying anything saves one first.');
    for (const point of info.points) {
      const li = add(ul, 'li'); add(li, 'span', `${point.label} · ${new Date(point.at).toLocaleString()}`);
      button(li, 'Revert to this', () => act(() => native.restore(point.id), 'Restored ✦'), 'cyan').disabled = busy || !native;
    }
  }

  const item = lookup(selection);
  preview(item);
  if (item) {
    add($('detail'), 'h2', item.name);
    add($('detail'), 'p', item.description);
    if (item.category === 'Themes') add($('detail'), 'p', 'Includes: ' + parts(item).map(p => p.name + ' ' + p.category.toLowerCase().replace(/s$/, '')).join(' + '));
    const tags = add($('detail'), 'div', '', 'tags');
    const canApply = Boolean(info.supported[item.id]);
    if (item.previewOnly) add(tags, 'span', 'Preview only (for now)', 'tag');
    else {
      const onlyWin = parts(item).every(p => p.category === 'Cursors');
      add(tags, 'span', onlyWin ? 'Windows only' : parts(item).some(p => p.category === 'Cursors') ? 'Windows · Mac (wallpaper only)' : 'Windows + Mac', 'tag');
      add(tags, 'span', canApply ? 'Works on this computer' : native ? 'Not on this computer' : 'Open the app to apply', 'tag ' + (canApply ? 'ok' : 'no'));
    }
    if (canApply) button($('detail'), item.category === 'Themes' ? 'Apply theme to my desktop' : 'Apply to my desktop', () => act(() => native.apply(item.id), `${item.name} applied ✦ Restore point saved.`), 'pink').disabled = busy;
    if (info.seelen && parts(item).some(p => p.category === 'Wallpapers')) add($('detail'), 'p', 'You’re using Seelen UI, which shows its own wallpaper on top of Windows’. Cursors apply normally; to see a new wallpaper, pick it in Seelen’s wallpaper settings too.');
    if (info.platform === 'macOS' && parts(item).some(p => p.category === 'Cursors')) add($('detail'), 'p', 'macOS doesn’t let apps change system cursors, so themes apply their wallpaper only.');
    const starred = favorites.includes(item.id);
    const fav = button($('detail'), starred ? 'Remove favorite ♡' : 'Add favorite ♡', () => { favorites = starred ? favorites.filter(id => id !== item.id) : [...favorites, item.id]; saveFavorites(); render(); });
    fav.setAttribute('aria-pressed', String(starred));
  } else add($('detail'), 'p', 'Choose an item to see its details.');
  const latest = info.points[0];
  const rev = button($('detail'), 'Revert latest change', () => act(() => native.restore(latest.id), 'Restored ✦'), 'cyan');
  rev.disabled = busy || !latest || !native;
  $('status').textContent = 'Last applied · ' + (lookup(applied)?.name || 'nothing yet') + (notice ? ' · ' + notice : '');
}
function visible() {
  if (mode === 'Installed') return items.filter(i => i.id === applied);
  return items.filter(i => category === 'Favorites' ? favorites.includes(i.id) : i.category === category);
}
$('browse').onclick = () => { mode = 'Browse'; selection = visible()[0]?.id || null; render(); };
$('installed').onclick = () => { mode = 'Installed'; selection = applied; render(); };
$('update').onclick = () => native?.update();
native?.onUpdate(state => { info.update = state; render(); });
render();
