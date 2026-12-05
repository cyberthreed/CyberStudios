import { Sprite } from './sprite.mjs';
const sprite = new Sprite(document.querySelector('#preview'));
const fields = ['followCursor', 'wander', 'alwaysOnTop', 'reducedMotion', 'nightRoom', 'pet', 'scale', 'theme', 'speed'];
const views = ['room', 'care', 'activity', 'settings'];
const error = document.querySelector('#error');
const stage = document.querySelector('#stage'), roomPet = document.querySelector('#room-pet');
const toyWord = () => current?.toy?.word || 'star';
const toyStar = document.querySelector('#toy-star'), toyButton = document.querySelector('#star-game');
const toyHelp = document.querySelector('#toy-help'), motion = matchMedia('(prefers-reduced-motion: reduce)');
let current = null, activeView = 'room', artError = '', toyActive = false, flight = null, token = 0;
const moods = { idle:'☁ curious', walk:'✦ exploring', sleep:'☾ dreaming', pet:'♡ loved', feed:'✿ snack time', play:'✧ playful' };
const speech = { idle:'hello again ✧', walk:'a tiny adventure ✧', sleep:'dreaming of starlight ☾', pet:'purrr… thank you ♡', feed:'a snack? for me? ✿', play:'catch a little magic ✧' };
function showError(message) { error.textContent = message; error.hidden = !message; }
function drawSprite(state = current) {
  if (!state || activeView !== 'room' || !state.roomActive || document.hidden) { sprite.stop(); return; }
  const view = { ...state, settings: { ...state.settings, reducedMotion: state.settings.reducedMotion || motion.matches } };
  sprite.update(flight ? { ...view, mode: 'walk', facing: flight.facing } : view);
}
function selectView(name, focus = false) {
  if (!views.includes(name)) return;
  if (name !== 'room' && toyActive) stopGame();
  activeView = name; document.body.dataset.view = name;
  for (const view of views) {
    document.getElementById(`${view}-view`).hidden = view !== name;
    const tab = document.getElementById(`${view}-tab`);
    tab.setAttribute('aria-selected', String(view === name)); tab.tabIndex = view === name ? 0 : -1;
  }
  window.scrollTo({top:0,behavior:'auto'});
  if (focus) document.getElementById(`${name}-tab`).focus();
  drawSprite();
}
function stopFlight() {
  token++; if (flight) clearTimeout(flight.timer);
  flight = null; toyStar.hidden = true; roomPet.style.left = ''; roomPet.style.transitionDuration = '';
  drawSprite();
}
function stopGame() {
  toyActive = false; stopFlight(); stage.dataset.toy = 'none'; toyButton.setAttribute('aria-pressed', 'false');
  toyButton.innerHTML = `✧ Toss a ${toyWord()} <kbd>6</kbd>`;
  toyHelp.textContent = 'A little chat, a tiny game, a happy wiggle.';
}
function toggleGame() {
  if (toyActive) { stopGame(); return; }
  if (!current?.roomActive) return;
  selectView('room'); toyActive = true; stage.dataset.toy = 'star';
  toyButton.setAttribute('aria-pressed','true'); toyButton.textContent = `✧ Finish ${toyWord()} game`;
  toyHelp.textContent = `Click a spot in the room, or press Space, to toss a ${toyWord()}.`; stage.focus();
}
async function tossStar(x) {
  if (!toyActive || !current?.roomActive || activeView !== 'room' || document.hidden) return;
  stopFlight();
  const bounds = stage.getBoundingClientRect(), half = roomPet.getBoundingClientRect().width / 2;
  const target = Math.max(half, Math.min(x, bounds.width - half)), start = bounds.width / 2;
  const reduced = current.settings.reducedMotion || motion.matches;
  const duration = reduced ? 0 : Math.round(450 + Math.abs(target - start) * 3), myToken = ++token;
  toyStar.style.left = `${target}px`; toyStar.hidden = false;
  roomPet.style.transitionDuration = `${duration}ms`; roomPet.style.left = `${target}px`;
  flight = { facing: target >= start ? 1 : -1, timer: null };
  drawSprite(); toyHelp.textContent = `A little ${toyWord()}, a little chase…`;
  flight.timer = setTimeout(async () => {
    if (myToken !== token || !toyActive || activeView !== 'room' || !current?.roomActive || document.hidden) return;
    flight = null; toyStar.hidden = true;
    try { await window.byte.action('catch-star'); toyHelp.textContent = 'Caught it! Click another spot to play again.'; }
    catch { showError(`That ${toyWord()} slipped away. Try tossing another.`); }
    roomPet.style.transitionDuration = ''; roomPet.style.left = ''; drawSprite();
  }, duration + 40);
}
function updateMemories(state) {
  const list = document.querySelector('#activity-list'); list.replaceChildren();
  for (const item of state.care.activity) {
    const words = state.activityText[item.type] || state.activityText.hello;
    const li = document.createElement('li'), symbol = document.createElement('span'), copy = document.createElement('div');
    const title = document.createElement('strong'), detail = document.createElement('p');
    symbol.className = 'memory-symbol'; symbol.textContent = '✧'; symbol.setAttribute('aria-hidden','true');
    copy.className = 'memory-copy'; title.textContent = words[0]; detail.textContent = words[1]; copy.append(title,detail); li.append(symbol,copy);
    const date = new Date(item.at);
    if (item.at && Number.isFinite(date.getTime())) {
      const time = document.createElement('time'); time.dateTime = date.toISOString();
      time.textContent = new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(date); li.append(time);
    }
    list.append(li);
  }
}
// Friends: the pet picker chips, the "invite out" toggles, and friends standing in the room.
const roomFriends = new Map();
const switcher = document.querySelector('#pet-switcher'), friendToggles = document.querySelector('#friend-toggles'), friendLayer = document.querySelector('#room-friends');
function renderFriends(state) {
  const choices = state.choices || [], out = state.settings.friends || [];
  const sig = JSON.stringify([choices.map(c => c.id), state.settings.pet, out]);
  if (switcher.dataset.sig !== sig) {
    switcher.dataset.sig = sig;
    switcher.replaceChildren(...choices.map(c => {
      const b = document.createElement('button'); b.className = 'pet-chip'; b.textContent = c.name;
      b.setAttribute('aria-pressed', String(c.id === state.settings.pet)); b.title = `Make ${c.name} the one who lives here`;
      b.addEventListener('click', () => { if (c.id !== current?.settings.pet) void save({ pet: c.id }); });
      return b;
    }));
    friendToggles.replaceChildren(...choices.filter(c => c.id !== state.settings.pet).map(c => {
      const on = out.includes(c.id), b = document.createElement('button');
      b.className = 'small-button'; b.setAttribute('aria-pressed', String(on));
      b.textContent = on ? `${c.name} is out ♡` : `+ ${c.name}`;
      b.title = on ? `Send ${c.name} home` : `Bring ${c.name} out on the desktop too`;
      b.addEventListener('click', () => {
        const now = current?.settings.friends || [];
        void save({ friends: now.includes(c.id) ? now.filter(x => x !== c.id) : [...now, c.id] });
      });
      return b;
    }));
  }
  document.querySelector('#hangout').hidden = !(state.friendsOut || []).length;
  const here = new Set((state.friendsOut || []).map(f => f.id));
  for (const [id, item] of roomFriends) if (!here.has(id)) { item.sprite.stop(); item.button.remove(); roomFriends.delete(id); }
  for (const f of state.friendsOut || []) {
    let item = roomFriends.get(f.id);
    if (!item) {
      const button = document.createElement('button'); button.className = 'room-friend'; button.setAttribute('aria-label', `Pet ${f.name}`);
      const say = document.createElement('span'); say.className = 'friend-say';
      const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
      button.append(say, canvas); friendLayer.append(button);
      button.addEventListener('click', () => void act(`friend:${f.id}:pet`));
      item = { button, say, sprite: new Sprite(canvas), image: null, loading: null };
      roomFriends.set(f.id, item);
    }
    const view = { mode: f.mode, facing: f.facing, settings: state.settings };
    item.say.textContent = f.reaction?.text || '';
    if (item.image !== f.manifest.image) {
      item.image = f.manifest.image;
      item.loading = item.sprite.load(f.manifest).then(() => item.sprite.update(view)).catch(() => {});
    } else if (item.sprite.ready) item.sprite.update(view);
  }
}
function update(state) {
  if (state.manifest && sprite.manifest && state.manifest.image !== sprite.manifest.image) { void sprite.load(state.manifest).then(() => update(state)); return; }
  current = state;
  const reggie = state.settings.pet === 'reggie';
  for (const el of document.querySelectorAll('[data-reggie]')) el.hidden = !reggie;
  document.querySelector('#go-rock').textContent = state.onRock ? '🐾 Hop off the rock' : state.goingHome ? '🪨 Heading home…' : '🪨 Go to your rock';
  document.querySelector('#go-rock').disabled = Boolean(state.goingHome);
  document.querySelector('#heat-lamp').setAttribute('aria-pressed', String(Boolean(state.settings.heatLamp)));
  document.querySelector('#heat-lamp').textContent = state.settings.heatLamp ? '☀ Heat lamp: on' : '☀ Heat lamp: off';
  document.querySelector('#bug-hunt').setAttribute('aria-pressed', String(Boolean(state.hunting)));
  document.querySelector('#bug-hunt').textContent = state.hunting ? '🐛 Stop bug hunt' : '🐛 Bug hunt';
  const name = state.petName || 'Byte';
  for (const el of document.querySelectorAll('[data-pet-name]')) el.textContent = el.dataset.petName === 'upper' ? name.toUpperCase() : el.dataset.petName === 'room' ? `${name.toLowerCase()}'s room` : name;
  for (const el of document.querySelectorAll('[data-pet-label]')) el.setAttribute('aria-label', el.dataset.petLabel.replace('{name}', name));
  document.body.dataset.theme = state.settings.theme;
  document.body.dataset.reducedMotion = String(state.settings.reducedMotion);
  document.body.dataset.night = String(state.settings.nightRoom);
  document.body.dataset.dancing = String(state.reaction?.kind === 'dance');
  if (toyActive && (!state.roomActive || state.sleeping || state.reaction?.kind === 'dance')) stopGame();
  for (const name of fields) {
    const field = document.getElementById(name);
    if (field.type === 'checkbox') field.checked = state.settings[name];
    else if (document.activeElement !== field) field.value = state.settings[name];
  }
  for (const [name, value] of Object.entries(state.care.stats)) {
    document.getElementById(name).value = value; document.getElementById(name).textContent = `${value}%`;
    document.getElementById(`${name}-value`).value = `${value}%`;
  }
  updateMemories(state);
  const toy = state.toy || { icon: '✦', word: 'star', plural: 'stars' };
  document.querySelector('#star-count').textContent = `${toy.icon} ${state.care.starsCaught} ${state.care.starsCaught === 1 ? toy.word : toy.plural} caught`;
  toyStar.textContent = toy.icon; toyStar.dataset.toy = toy.word;
  if (!toyActive) toyButton.innerHTML = `✧ Toss a ${toy.word} <kbd>6</kbd>`;
  document.querySelector('#speed-value').value = state.settings.speed;
  document.querySelector('#nap-label').textContent = state.sleeping ? 'Wake' : 'Rest';
  document.querySelector('#mood').textContent = moods[state.mode] || moods.idle;
  document.querySelector('#speech').textContent = state.reaction?.text || (state.speech || speech)[state.mode] || (state.speech || speech).idle;
  document.querySelector('#version').textContent = `✧ v${state.version}`;
  document.querySelector('#save-status').textContent = state.saveError ? '● save needs attention' : '● saved locally';
  document.querySelector('#night').textContent = state.settings.nightRoom ? '☀ Day room' : '☾ Night room';
  document.querySelector('#night').setAttribute('aria-pressed',String(state.settings.nightRoom));
  document.querySelector('#room-mode').textContent = state.settings.nightRoom ? '☾ starlight mode' : '☀ daydream mode';
  document.querySelector('#toggle-pet').textContent = state.petVisible ? `Hide desktop ${state.petName || 'pet'}` : `Show desktop ${state.petName || 'pet'}`;
  document.querySelector('#toggle-pet').setAttribute('aria-pressed',String(state.petVisible));
  document.querySelector('#behavior-note').textContent = state.settings.reducedMotion
    ? 'Reduced motion pauses animation, wandering, and cursor following.'
    : state.settings.followCursor ? 'Following takes priority over wandering. Use Desktop mode to resume desktop strolls.'
    : 'Desktop strolls pause while this room is open. Desktop mode keeps Byte on your desktop.';
  renderFriends(state);
  showError(state.saveError || artError); drawSprite();
}
async function act(name) {
  if (name !== 'catch-star' && toyActive) stopGame();
  try { await window.byte.action(name); } catch { showError('Byte could not do that. Please try again.'); }
}
async function save(patch) { try { update(await window.byte.settings(patch)); } catch { showError('Could not save preferences. Please try again.'); } }
try {
  const initial = await window.byte.snapshot(); window.byte.onChange(update);
  try { await sprite.load(initial.manifest); } catch { artError = 'The sprite pack could not load. Check assets/sprites.json.'; }
  // The native room may become visible while the atlas decodes; refresh its state.
  update(await window.byte.snapshot());
} catch { showError('The room could not connect to Byte. Please restart the app.'); }
for (const name of views) document.getElementById(`${name}-tab`).addEventListener('click', () => selectView(name));
document.querySelector('.room-nav').addEventListener('keydown', event => {
  if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
  event.preventDefault();
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? views.length - 1
    : (views.indexOf(activeView) + (event.key === 'ArrowRight' ? 1 : -1) + views.length) % views.length;
  selectView(views[index],true);
});
for (const button of document.querySelectorAll('[data-open-room]')) button.addEventListener('click', () => selectView('room',true));
for (const name of fields) {
  const field = document.getElementById(name);
  field.addEventListener('change', () => {
    const value = field.type === 'checkbox' ? field.checked : ['scale','speed'].includes(name) ? Number(field.value) : field.value;
    void save({[name]:value});
  });
}
document.querySelector('#speed').addEventListener('input', event => { document.querySelector('#speed-value').value = event.target.value; });
for (const name of ['feed','play','nap','talk','dance']) document.getElementById(name).addEventListener('click', () => void act(name));
document.querySelector('#go-rock').addEventListener('click', () => void act(current?.onRock ? 'leave-rock' : 'go-rock'));
document.querySelector('#heat-lamp').addEventListener('click', () => void save({ heatLamp: !current?.settings.heatLamp }));
document.querySelector('#bug-hunt').addEventListener('click', () => void act('bug-hunt'));
document.querySelector('#hangout').addEventListener('click', () => void act('hangout'));
document.querySelector('#quit-header').addEventListener('click', () => void act('quit'));
document.querySelector('#pet-action').addEventListener('click', () => void act('pet'));
roomPet.addEventListener('click', () => { if (!toyActive) void act('pet'); });
toyButton.addEventListener('click', toggleGame);
stage.addEventListener('click', event => { if (toyActive) void tossStar(event.clientX - stage.getBoundingClientRect().left); });
stage.addEventListener('keydown', event => {
  if (toyActive && event.key === ' ' && event.target === stage) { event.preventDefault(); void tossStar(60 + Math.random() * (stage.clientWidth - 120)); }
});
for (const id of ['desktop-mode','preferences-desktop-mode']) document.getElementById(id).addEventListener('click', () => void act('desktop-mode'));
document.querySelector('#toggle-pet').addEventListener('click', () => void act('toggle-pet'));
document.querySelector('#reset').addEventListener('click', () => void act('reset-position'));
document.querySelector('#night').addEventListener('click', () => { if (current) void save({nightRoom:!current.settings.nightRoom}); });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    if (toyActive) stopGame(); else if (activeView !== 'room') selectView('room',true); else void window.byte.closeSettings();
    return;
  }
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
  if (event.key === '6') { event.preventDefault(); toggleGame(); return; }
  const action = {1:'pet',2:'feed',3:'play',4:'nap',5:'talk',7:'dance'}[event.key];
  if (action) { event.preventDefault(); selectView('room'); void act(action); }
});
motion.addEventListener('change', () => drawSprite());
document.addEventListener('visibilitychange', () => { if (document.hidden && toyActive) stopGame(); drawSprite(); });
window.addEventListener('resize', () => { if (flight) { stopFlight(); toyHelp.textContent = `Click a spot in the room, or press Space, to toss a ${toyWord()}.`; } });
window.addEventListener('unload', () => { stopFlight(); sprite.stop(); });
