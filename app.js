'use strict';
/* Игрушки-говорушки — игрушки оживают и разговаривают. Всё хранится на устройстве. */

const LANGS = { ru: { code: 'ru-RU', name: 'Русский' }, en: { code: 'en-US', name: 'English' }, sr: { code: 'sr-RS', name: 'Srpski' } };
const SR_FALLBACK = ['sr', 'hr', 'bs', 'sl'];

const VERSION = '2.0';
// Меню: сюда добавляются новые режимы и функции. ready:false — пока «Скоро»; parent:true — только для родителей (удержание).
const FEATURES = [
  { id: 'toys', icon: '🧸', label: 'Игрушки', ready: true },
  { id: 'games', icon: '🎮', label: 'Игры', ready: false },
  { id: 'dance', icon: '💃', label: 'Танцы', ready: false },
  { id: 'settings', icon: '⚙️', label: 'Настройки', ready: true, parent: true },
  { id: 'about', icon: 'ℹ️', label: 'О приложении', ready: true, parent: true }
];

const $app = document.getElementById('app');
let state = null;
let puppet = null;          // текущий «оживший» объект (экран игры или настройка глаз)
let saveTimer = null;

/* ---------------- вспомогательное ---------------- */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  kids.flat(Infinity).forEach(c => { if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return el;
}
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------------- хранилище (IndexedDB, запасной вариант — localStorage) ---------------- */
const DB = {
  open() {
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('no idb'));
      const r = indexedDB.open('toytalk', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  },
  async get(key) {
    try {
      const db = await this.open();
      return await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    } catch (e) { try { return JSON.parse(localStorage.getItem('toytalk:' + key)); } catch (_) { return null; } }
  },
  async set(key, val) {
    try {
      const db = await this.open();
      await new Promise((res, rej) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(val, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    } catch (e) { try { localStorage.setItem('toytalk:' + key, JSON.stringify(val)); } catch (_) { toast('Не удалось сохранить: память заполнена'); } }
  }
};

function defaultState() {
  return {
    v: 1,
    toys: [],
    shared: [
      { t: 'Привет!', lang: 'ru' }, { t: 'Давай играть!', lang: 'ru' }, { t: 'Я тебя люблю!', lang: 'ru' },
      { t: 'Hello!', lang: 'en' }, { t: "Let's play!", lang: 'en' },
      { t: 'Zdravo!', lang: 'sr' }, { t: 'Hajde da se igramo!', lang: 'sr' }
    ]
  };
}
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(() => DB.set('state', state), 150); }
function newToy() {
  return { id: uid(), name: '', photo: null, eyes: [], eyeR: 0.05, mouth: null, mouthW: 0.08, cut: null, pitch: 1.6, rate: 1.0, phrases: [{ t: 'Привет!', lang: 'ru' }] };
}

/* удержание кнопки (защита от случайных нажатий ребёнка) */
function bindHold(el, cb, ms = 1450) {
  let timer = null;
  const start = e => { e.preventDefault(); el.classList.add('holding'); timer = setTimeout(() => { el.classList.remove('holding'); cb(); }, ms); };
  const cancel = () => { clearTimeout(timer); el.classList.remove('holding'); };
  el.addEventListener('pointerdown', start);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => el.addEventListener(ev, cancel));
  el.addEventListener('contextmenu', e => e.preventDefault());
}

/* ---------------- всплывающее сообщение ---------------- */
function toast(text) {
  const t = h('div', { class: 'msg', style: 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99;box-shadow:0 6px 18px rgba(0,0,0,.25);background:#fff' }, text);
  document.body.append(t); setTimeout(() => t.remove(), 3000);
}

/* ---------------- голос ---------------- */
let voices = [];
function loadVoices() { try { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; } catch (e) { voices = []; } }
if (window.speechSynthesis) { loadVoices(); speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', loadVoices); }

function pickVoice(lang) {
  const norm = v => v.lang.replace('_', '-').toLowerCase();
  const code = LANGS[lang].code.toLowerCase();
  let v = voices.find(x => norm(x) === code);
  if (v) return v;
  const prefixes = lang === 'sr' ? SR_FALLBACK : [lang];
  for (const p of prefixes) { v = voices.find(x => norm(x).startsWith(p)); if (v) return v; }
  return null;
}

let talkSafety = null, speechWarm = false, speakId = 0;
// «прогрев» синтезатора при первом касании — первая фраза иначе стартует с заметной задержкой
function warmSpeech() { if (speechWarm || !window.speechSynthesis) return; speechWarm = true; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) { } }
document.addEventListener('pointerdown', warmSpeech, { once: true, capture: true });

function speak(phrase, toy, pp, onDone) {
  const text = phrase.t;
  const lang = LANGS[phrase.lang] ? phrase.lang : 'ru';
  const est = clamp(text.length * 85, 700, 9000);
  const id = ++speakId;
  let finished = false, started = false, startFallback = null;
  const mine = () => id === speakId;
  const begin = () => { if (started || finished || !mine()) return; started = true; pp && pp.talk(true); };   // рот начинает двигаться, когда звук реально пошёл
  const done = () => {
    if (finished) return; finished = true;
    if (mine()) { clearTimeout(talkSafety); pp && pp.talk(false); }
    clearTimeout(startFallback); onDone && onDone();
  };
  clearTimeout(talkSafety);
  talkSafety = setTimeout(done, est + 4000);          // страховка, если озвучка не сообщит о конце
  startFallback = setTimeout(begin, 1500);            // если озвучка не сообщит о начале
  if (!window.speechSynthesis) { clearTimeout(startFallback); begin(); setTimeout(done, est); return; }
  try {
    if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = LANGS[lang].code;
    const v = pickVoice(lang); if (v) u.voice = v;
    u.pitch = clamp(toy ? toy.pitch : 1.5, 0.1, 2);
    u.rate = clamp(toy ? toy.rate : 1, 0.5, 1.5);
    u.onstart = begin; u.onboundary = () => { if (started && mine() && pp) pp.beat(); };
    u.onend = done; u.onerror = done;
    speechSynthesis.speak(u);
  } catch (e) { begin(); setTimeout(done, est); }
}

/* ---------------- фото ---------------- */
async function fileToPhoto(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) {
    bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); });
  }
  const W = bmp.width || bmp.naturalWidth, H = bmp.height || bmp.naturalHeight;
  const s = Math.min(1, 800 / Math.max(W, H));
  const c = document.createElement('canvas'); c.width = Math.round(W * s); c.height = Math.round(H * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.86);
}

/* ---------------- экраны ---------------- */
function mount(view) {
  if (puppet) { puppet.stop(); puppet = null; }
  try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) { }
  $app.textContent = ''; $app.append(view);
}

/* ГЛАВНЫЙ ЭКРАН (для ребёнка) */
function showHome() {
  const grid = h('div', { class: 'grid' });
  if (!state.toys.length) {
    grid.append(h('div', { class: 'empty', style: 'grid-column:1/-1' }, h('div', { class: 'big' }, '🧸'), h('div', {}, 'Здесь пока нет игрушек.'), h('div', { class: 'hint' }, 'Родителям: удерживайте ⚙️ в правом верхнем углу.')));
  }
  state.toys.forEach(t => grid.append(h('button', { class: 'tile', onclick: () => showPlay(t.id) }, h('img', { src: t.cut || t.photo, alt: '' }), h('span', {}, t.name || ' '))));
  const gear = h('button', { class: 'gear', 'aria-label': 'Для родителей' }, '⚙️');
  bindHold(gear, () => showParent('toys'));
  const menuBtn = h('button', { class: 'gear', 'aria-label': 'Меню', onclick: openMenu }, '☰');
  mount(h('div', { class: 'view' }, h('div', { class: 'home-top' }, menuBtn, gear), grid));
}

/* МЕНЮ (слева сверху) */
function openMenu() {
  const close = () => ov.remove();
  const items = FEATURES.map(f => {
    const b = h('button', { class: 'mi' + (f.ready ? '' : ' soon') },
      h('span', { class: 'mi-ic' }, f.icon), h('span', { class: 'mi-t' }, f.label),
      f.parent ? h('span', { class: 'mi-tag' }, '🔒 удерживать') : (f.ready ? null : h('span', { class: 'mi-tag' }, 'скоро')));
    const go = () => { close(); if (f.id === 'settings') showParent('toys'); else if (f.id === 'about') showParent('about'); else if (f.id === 'toys') showHome(); };
    if (f.parent) bindHold(b, go);
    else if (f.ready) b.addEventListener('click', go);
    else b.addEventListener('click', () => toast('Скоро! ✨'));
    return b;
  });
  const ov = h('div', { class: 'menu-ov', onclick: e => { if (e.target === ov) close(); } },
    h('div', { class: 'menu-panel' }, h('button', { class: 'menu-x', onclick: close, 'aria-label': 'Закрыть' }, '✕'), h('div', { class: 'menu-h' }, 'Меню'), items));
  document.body.append(ov);
}

/* ЭКРАН ИГРЫ */
function showPlay(id) {
  const toy = state.toys.find(t => t.id === id); if (!toy) return showHome();
  const stage = h('div', { class: 'stage' });
  const bubble = h('div', { class: 'bubble' });
  const back = h('button', { class: 'back', onclick: showHome, 'aria-label': 'Назад' }, '⬅');
  mount(h('div', { class: 'view play' }, stage, bubble, back));
  puppet = new Puppet(stage, toy);
  const pp = puppet;
  let last = -1, busy = false, bt = null;
  const say = () => {
    const pool = [...toy.phrases, ...state.shared.filter(p => !toy.noShared)].filter(p => p.t && p.t.trim());
    if (!pool.length) return;
    let i; do { i = Math.floor(Math.random() * pool.length); } while (pool.length > 1 && i === last);
    last = i; busy = true;
    bubble.textContent = pool[i].t; bubble.classList.add('show');
    speak(pool[i], toy, pp, () => { busy = false; clearTimeout(bt); bt = setTimeout(() => bubble.classList.remove('show'), 1200); });
  };
  // реакция мгновенная (прыжок и моргание), пока синтезатор речи раскачивается
  stage.addEventListener('pointerdown', () => { pp.poke(); if (!busy) say(); });
  setTimeout(() => { if (puppet === pp && !busy) { pp.poke(); say(); } }, 350);
}

/* РОДИТЕЛЬСКИЙ РАЗДЕЛ */
function showParent(tab, extra) {
  const tabs = [['toys', 'Игрушки'], ['shared', 'Общие фразы'], ['voice', 'Голос'], ['backup', 'Копия'], ['about', 'О приложении']];
  const body = h('div', { class: 'pbody' });
  const bar = h('div', { class: 'tabs' }, tabs.map(([k, n]) => h('button', { class: 'tab' + (k === tab ? ' on' : ''), onclick: () => showParent(k) }, n)));
  mount(h('div', { class: 'view parent' },
    h('div', { class: 'ptop' }, h('h1', {}, 'Для родителей'), h('button', { class: 'btn alt sm', onclick: showHome }, 'Закрыть')), bar, body));
  if (tab === 'toys') renderToys(body);
  if (tab === 'shared') renderShared(body);
  if (tab === 'voice') renderVoice(body);
  if (tab === 'backup') renderBackup(body);
  if (tab === 'about') renderAbout(body);
}

function renderToys(body) {
  body.append(h('button', { class: 'btn', style: 'width:100%;margin-bottom:12px', onclick: () => showEditToy(newToy(), true) }, '＋ Добавить игрушку'));
  if (!state.toys.length) body.append(h('div', { class: 'hint' }, 'Игрушек пока нет. Нажмите «Добавить игрушку» и сфотографируйте любимца.'));
  state.toys.forEach(t => body.append(h('div', { class: 'card row' },
    h('img', { class: 'thumb', src: t.cut || t.photo, alt: '' }),
    h('div', { style: 'flex:1;min-width:0' }, h('b', {}, t.name || 'Без имени'), h('div', { class: 'hint' }, `${t.phrases.length} фраз · ${t.eyes.length ? 'глаза ✓' : 'глаза не заданы'}`)),
    h('button', { class: 'btn alt sm', onclick: () => showEditToy(JSON.parse(JSON.stringify(t)), false) }, 'Изменить'),
    h('button', { class: 'btn bad sm', onclick: () => { if (confirm(`Удалить «${t.name || 'игрушку'}»?`)) { state.toys = state.toys.filter(x => x.id !== t.id); save(); showParent('toys'); } } }, '✕'))));
}

/* редактор списка фраз (общий для игрушки и общих фраз) */
function phraseEditor(list, toy) {
  const box = h('div');
  const draw = () => {
    box.textContent = '';
    list.forEach((p, i) => {
      const inp = h('input', { type: 'text', value: p.t, placeholder: 'Что скажет…', oninput: e => { p.t = e.target.value; } });
      const sel = h('select', { onchange: e => { p.lang = e.target.value; } }, Object.entries(LANGS).map(([k, l]) => h('option', { value: k, selected: p.lang === k }, k.toUpperCase())));
      box.append(h('div', { class: 'row', style: 'margin-bottom:7px' }, inp, sel,
        h('button', { class: 'btn ok sm', onclick: () => speak(p, toy || { pitch: 1.5, rate: 1 }, null) }, '▶'),
        h('button', { class: 'btn alt sm', onclick: () => { list.splice(i, 1); draw(); } }, '✕')));
    });
    box.append(h('button', { class: 'btn alt sm', onclick: () => { list.push({ t: '', lang: list.length ? list[list.length - 1].lang : 'ru' }); draw(); } }, '＋ Фраза'));
  };
  draw(); return box;
}

function renderShared(body) {
  body.append(h('div', { class: 'hint' }, 'Эти фразы могут сказать все игрушки. У каждой игрушки есть ещё свои.'));
  const ed = phraseEditor(state.shared, null);
  body.append(h('div', { class: 'card' }, ed), h('button', { class: 'btn', onclick: () => { state.shared = state.shared.filter(p => p.t.trim()); save(); toast('Сохранено'); showParent('shared'); } }, 'Сохранить'));
}

/* РЕДАКТОР ИГРУШКИ */
function showEditToy(toy, isNew) {
  const st = { step: 0, mode: 'eyes', orig: null, mask: null, tol: 38, brush: 26, drawing: false, pending: false, token: 0 };
  const status = h('div', { class: 'hint' });
  const stage = h('div', { class: 'stage eyecv' });
  let preview = null;
  const stepNames = ['Коснитесь ЛЕВОГО глаза', 'Коснитесь ПРАВОГО глаза', 'Коснитесь РТА — центра линии рта (или «Без рта»)'];
  const upStatus = () => {
    if (!toy.photo) { status.textContent = 'Сначала добавьте фото'; return; }
    if (st.mode === 'erase') status.textContent = 'Проведите пальцем по тому, что нужно убрать (фон)';
    else if (st.mode === 'restore') status.textContent = 'Проведите пальцем по тому, что нужно вернуть (часть игрушки)';
    else status.textContent = st.step < 3 ? stepNames[st.step] : 'Готово. Нажмите «Проверить» — игрушка моргнёт и заговорит.';
  };
  const curSource = () => st.mask ? maskToCanvas(st.orig, st.mask) : st.orig;
  const refresh = () => { if (puppet && st.orig) puppet.setSource(curSource()); };
  const refreshSoon = () => { if (st.pending) return; st.pending = true; requestAnimationFrame(() => { st.pending = false; refresh(); }); };
  const rig = () => { if (puppet) puppet.rebuild(); };

  // открыть сцену с текущим фото
  async function openScene() {
    if (puppet) { puppet.stop(); puppet = null; }
    stage.textContent = '';
    if (!toy.photo) { stage.append(h('div', { class: 'hint', style: 'padding:20px;text-align:center' }, 'Фото пока нет.')); upStatus(); return; }
    const token = ++st.token;
    const img = await loadImg(toy.photo); if (token !== st.token) return;
    st.orig = imageToCanvas(img, 700);
    if (toy.cut) { const ci = await loadImg(toy.cut); if (token !== st.token) return; const c = document.createElement('canvas'); c.width = st.orig.width; c.height = st.orig.height; c.getContext('2d').drawImage(ci, 0, 0, c.width, c.height); st.mask = maskFromCanvas(c); }
    else st.mask = null;
    puppet = new Puppet(stage, toy, { edit: true, src: curSource() });
    stage.style.touchAction = st.mode === 'eyes' ? 'manipulation' : 'none';
    upStatus();
  }
  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

  const runAuto = () => {
    if (!st.orig) return toast('Сначала добавьте фото');
    const w = st.orig.width, h2 = st.orig.height;
    const m = autoCutMask(st.orig.getContext('2d').getImageData(0, 0, w, h2), st.tol);
    let on = 0; for (let i = 0; i < m.length; i++) if (m[i] > 127) on++;
    const frac = on / m.length;
    st.mask = m; refresh();
    if (frac < 0.06 || frac > 0.97) toast('Вырезалось плохо — подвигайте «Чувствительность» или используйте кисть');
  };

  // касания по сцене: глаза/рот или кисть
  const pointerXY = e => puppet.toRel(e.clientX, e.clientY);
  const paintAt = e => {
    const p = pointerXY(e), w = st.orig.width, h2 = st.orig.height;
    if (!st.mask) st.mask = new Uint8Array(w * h2).fill(255);
    paintMask(st.mask, w, h2, p.x * w, p.y * h2, st.brush * (w / 700) * 0.5 + 3, st.mode === 'restore');
    refreshSoon();
  };
  stage.addEventListener('pointerdown', e => {
    if (!puppet || !puppet.ready) return;
    if (st.mode === 'erase' || st.mode === 'restore') { st.drawing = true; stage.setPointerCapture(e.pointerId); paintAt(e); return; }
    const p = pointerXY(e);
    if (st.step === 0) { toy.eyes = [p]; st.step = 1; }
    else if (st.step === 1) { toy.eyes[1] = p; st.step = 2; }
    else if (st.step === 2) { toy.mouth = p; st.step = 3; }
    else {
      const pts = [...toy.eyes.map((q, i) => ({ k: 'e' + i, q })), ...(toy.mouth ? [{ k: 'm', q: toy.mouth }] : [])];
      if (pts.length) { pts.sort((a, b) => Math.hypot(a.q.x - p.x, a.q.y - p.y) - Math.hypot(b.q.x - p.x, b.q.y - p.y)); const n = pts[0]; if (n.k === 'm') toy.mouth = p; else toy.eyes[+n.k.slice(1)] = p; }
    }
    rig(); upStatus();
  });
  stage.addEventListener('pointermove', e => { if (st.drawing) paintAt(e); });
  ['pointerup', 'pointercancel'].forEach(ev => stage.addEventListener(ev, () => { st.drawing = false; }));

  const nameIn = h('input', { type: 'text', value: toy.name, placeholder: 'Например: Мишка Топтыжка', oninput: e => { toy.name = e.target.value; } });
  const onFile = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    try {
      toy.photo = await fileToPhoto(f); toy.cut = null; toy.eyes = []; toy.mouth = null; st.step = 0; st.mode = 'eyes'; setMode('eyes');
      await openScene(); runAuto();
    } catch (err) { toast('Не удалось открыть фото'); }
  };
  const fCam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none', onchange: onFile });
  const fGal = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: onFile });

  const modeBtns = {};
  function setMode(m) {
    st.mode = m; stage.style.touchAction = m === 'eyes' ? 'manipulation' : 'none';
    Object.entries(modeBtns).forEach(([k, b]) => { b.className = 'btn sm' + (k === m ? '' : ' alt'); });
    upStatus();
  }
  const mkMode = (k, label) => (modeBtns[k] = h('button', { class: 'btn sm' + (k === st.mode ? '' : ' alt'), onclick: () => setMode(k) }, label));

  const tolIn = h('input', { type: 'range', min: 10, max: 100, step: 2, value: st.tol, onchange: e => { st.tol = +e.target.value; runAuto(); } });
  const brushIn = h('input', { type: 'range', min: 10, max: 80, step: 2, value: st.brush, oninput: e => { st.brush = +e.target.value; } });
  const sizeIn = h('input', { type: 'range', min: 0.02, max: 0.12, step: 0.005, value: toy.eyeR, oninput: e => { toy.eyeR = +e.target.value; rig(); } });
  const mouthIn = h('input', { type: 'range', min: 0.03, max: 0.2, step: 0.005, value: toy.mouthW, oninput: e => { toy.mouthW = +e.target.value; rig(); } });
  const pitchIn = h('input', { type: 'range', min: 0.5, max: 2, step: 0.05, value: toy.pitch, oninput: e => { toy.pitch = +e.target.value; } });
  const rateIn = h('input', { type: 'range', min: 0.6, max: 1.4, step: 0.05, value: toy.rate, oninput: e => { toy.rate = +e.target.value; } });
  const ed = phraseEditor(toy.phrases, toy);

  const test = () => {
    if (!puppet || !puppet.ready) return;
    const pool = toy.phrases.filter(p => p.t.trim()); const ph = pool[0] || { t: 'Привет!', lang: 'ru' };
    const pp = puppet; pp.animate = true; pp.poke();
    speak(ph, toy, pp, () => setTimeout(() => { if (puppet === pp) { pp.animate = false; } }, 600));
  };

  const saveBtn = h('button', { class: 'btn', onclick: () => {
    if (!toy.photo) return toast('Добавьте фото');
    toy.name = toy.name.trim() || 'Игрушка'; toy.phrases = toy.phrases.filter(p => p.t.trim());
    toy.cut = st.mask && st.orig ? maskToCanvas(st.orig, st.mask).toDataURL('image/png') : null;
    const i = state.toys.findIndex(t => t.id === toy.id);
    if (i >= 0) state.toys[i] = toy; else state.toys.push(toy);
    save(); showParent('toys');
  } }, 'Сохранить игрушку');

  const view = h('div', { class: 'view parent' },
    h('div', { class: 'ptop' }, h('h1', {}, isNew ? 'Новая игрушка' : 'Изменить игрушку'), h('button', { class: 'btn alt sm', onclick: () => showParent('toys') }, 'Отмена')),
    h('div', { class: 'pbody' },
      h('div', { class: 'card' },
        h('label', { class: 'f', style: 'margin-top:0' }, 'Имя'), nameIn,
        h('label', { class: 'f' }, 'Фото'),
        h('div', { class: 'row wrap' }, h('button', { class: 'btn sm', onclick: () => fCam.click() }, '📷 Сфотографировать'), h('button', { class: 'btn alt sm', onclick: () => fGal.click() }, '🖼 Из галереи'), fCam, fGal),
        h('div', { class: 'hint' }, 'Лучше всего: игрушка крупно, лицом к камере, на однотонном фоне (простыня, стена).')),
      h('div', { class: 'card sticky' },
        status, stage,
        h('div', { class: 'row wrap', style: 'margin-top:8px' }, mkMode('eyes', '👆 Глаза и рот'), mkMode('erase', '🧽 Стереть'), mkMode('restore', '✏ Вернуть'), h('button', { class: 'btn ok sm', onclick: test }, '▶ Проверить'))),
      h('div', { class: 'card' },
        h('b', {}, 'Вырезание фона'),
        h('div', { class: 'hint' }, 'Игрушка отделяется от фона, и двигается уже сама игрушка, а не вся фотография.'),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn sm', onclick: runAuto }, '✂ Вырезать автоматически'),
          h('button', { class: 'btn alt sm', onclick: () => { st.mask = null; refresh(); toast('Фон возвращён'); } }, 'Без вырезания')),
        h('label', { class: 'f' }, 'Чувствительность (выше — убирает больше фона)'), tolIn,
        h('label', { class: 'f' }, 'Размер кисти'), brushIn),
      h('div', { class: 'card' },
        h('b', {}, 'Глаза и рот'),
        h('div', { class: 'row wrap', style: 'margin-top:6px' },
          h('button', { class: 'btn alt sm', onclick: () => { toy.eyes = []; toy.mouth = null; st.step = 0; setMode('eyes'); rig(); } }, 'Заново'),
          h('button', { class: 'btn alt sm', onclick: () => { toy.mouth = null; if (st.step === 2) st.step = 3; rig(); upStatus(); } }, 'Без рта')),
        h('label', { class: 'f' }, 'Размер глаз'), sizeIn,
        h('label', { class: 'f' }, 'Ширина рта (красная линия)'), mouthIn),
      h('div', { class: 'card' },
        h('b', {}, 'Голос игрушки'),
        h('label', { class: 'f' }, 'Высота голоса (выше — тоньше и детскее)'), pitchIn,
        h('label', { class: 'f' }, 'Скорость речи'), rateIn),
      h('div', { class: 'card' }, h('b', {}, 'Свои фразы игрушки'), h('div', { class: 'hint' }, 'Язык фразы выбирается справа: RU, EN или SR.'), ed),
      saveBtn));
  mount(view); openScene(); upStatus();
}

/* ГОЛОС */
function renderVoice(body) {
  loadVoices();
  if (!window.speechSynthesis) { body.append(h('div', { class: 'msg warn' }, 'Этот браузер не умеет озвучивать текст. Игрушки будут двигаться, но молча.')); return; }
  const sample = { ru: 'Привет, давай играть!', en: "Hello, let's play!", sr: 'Zdravo, hajde da se igramo!' };
  body.append(h('div', { class: 'hint' }, 'Проверьте, как звучат языки на этом телефоне. Если для языка нет голоса, установите его в настройках Android: «Синтез речи» → Google → «Установить голосовые данные».'));
  Object.keys(LANGS).forEach(k => {
    const v = pickVoice(k);
    body.append(h('div', { class: 'card' },
      h('div', { class: 'row' }, h('b', { style: 'flex:1' }, LANGS[k].name), h('button', { class: 'btn ok sm', onclick: () => speak({ t: sample[k], lang: k }, { pitch: 1.5, rate: 1 }, null) }, '▶ Проверить')),
      h('div', { class: 'msg' + (v ? '' : ' warn') }, v ? `Голос: ${v.name} (${v.lang})` : 'Подходящего голоса не найдено — будет использован голос по умолчанию, произношение может быть неверным.')));
  });
  const all = voices.filter(v => /^(ru|en|sr|hr|bs|sl)/i.test(v.lang));
  body.append(h('details', { class: 'card' }, h('summary', {}, `Все подходящие голоса (${all.length})`), all.map(v => h('div', { class: 'voice' }, `${v.name} — ${v.lang}`))));
}

/* О ПРИЛОЖЕНИИ */
function renderAbout(body) {
  body.append(h('div', { class: 'card' }, h('b', {}, 'Игрушки-говорушки'), h('div', { class: 'hint' }, 'Версия ' + VERSION),
    h('div', { class: 'hint' }, 'Все данные хранятся только на этом телефоне.')),
    h('div', { class: 'card' }, h('b', {}, 'В меню'), FEATURES.map(f => h('div', { class: 'voice' }, `${f.icon} ${f.label} — ${f.ready ? 'работает' : 'скоро'}`))));
}

/* КОПИЯ */
function renderBackup(body) {
  body.append(
    h('div', { class: 'card' }, h('b', {}, 'Сохранить копию'), h('div', { class: 'hint' }, 'Один файл со всеми игрушками, фото и фразами. Храните его в надёжном месте.'),
      h('button', { class: 'btn', onclick: () => {
        const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
        const a = h('a', { href: URL.createObjectURL(blob), download: `toytalk-${new Date().toISOString().slice(0, 10)}.json` }); document.body.append(a); a.click(); a.remove();
      } }, '⬇ Скачать копию')),
    h('div', { class: 'card' }, h('b', {}, 'Восстановить из копии'), h('div', { class: 'hint' }, 'Текущие данные будут заменены.'),
      h('input', { type: 'file', accept: '.json,application/json', onchange: async e => {
        const f = e.target.files[0]; if (!f) return;
        try {
          const d = JSON.parse(await f.text());
          if (!d || !Array.isArray(d.toys) || !Array.isArray(d.shared)) throw new Error('bad');
          if (!confirm(`Заменить данные? В копии игрушек: ${d.toys.length}`)) return;
          d.toys.forEach(t => { t.id = t.id || uid(); t.eyes = t.eyes || []; t.phrases = t.phrases || []; t.eyeR = t.eyeR || 0.05; t.mouthW = t.mouthW || 0.08; t.pitch = t.pitch || 1.5; t.rate = t.rate || 1; });
          state = d; save(); toast('Восстановлено'); showParent('toys');
        } catch (err) { toast('Это не файл копии'); }
      } })),
    h('div', { class: 'card' }, h('b', {}, 'Стереть всё'), h('div', { class: 'hint' }, 'Удалит игрушки и фразы с этого устройства.'),
      h('button', { class: 'btn bad', onclick: () => { if (confirm('Точно стереть всё?')) { state = defaultState(); save(); showParent('toys'); } } }, 'Стереть')));
}

/* ---------------- запуск ---------------- */
(async function init() {
  state = (await DB.get('state')) || defaultState();
  if (!Array.isArray(state.toys)) state.toys = [];
  if (!Array.isArray(state.shared)) state.shared = defaultState().shared;
  showHome();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
})();
