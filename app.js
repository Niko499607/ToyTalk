'use strict';
/* My Toy — игрушки оживают и разговаривают. Всё хранится на устройстве. */

const APP_NAME = 'My Toy';          // название приложения — меняется здесь (и в index.html / manifest.webmanifest)
const LANGS = { ru: { code: 'ru-RU', name: 'Русский' }, en: { code: 'en-US', name: 'English' }, sr: { code: 'sr-RS', name: 'Srpski' } };
const SR_FALLBACK = ['sr', 'hr', 'bs', 'sl'];
const MAX_REC_MS = 12000;

const VERSION = '2.5';
// Меню: сюда добавляются новые режимы и функции. ready:false — пока «Скоро»; parent:true — только для родителей (удержание).
const FEATURES = [
  { id: 'toys', icon: '🧸', label: 'Игрушки', ready: true },
  { id: 'games', icon: '🎮', label: 'Игры', ready: true },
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
// fx — на сколько полутонов «игрушечный голос» выше записи; vname — выбранные голоса озвучки по языкам
function newToy() {
  return { id: uid(), name: '', photo: null, eyes: [], eyeR: 0.05, mouth: null, mouthW: 0.08, cut: null, pitch: 1.6, rate: 1.0, fx: 5, vname: {}, jaw: 1, mouthS: 0, mouthSag: 0, mouthPts: null, phrases: [{ t: 'Привет!', lang: 'ru' }] };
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
  document.body.append(t); setTimeout(() => t.remove(), 3200);
}

/* ---------------- голос (встроенный синтезатор) ---------------- */
let voices = [];
function loadVoices() { try { voices = window.speechSynthesis ? speechSynthesis.getVoices() : []; } catch (e) { voices = []; } }
if (window.speechSynthesis) { loadVoices(); speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', loadVoices); }

const vnorm = v => v.lang.replace('_', '-').toLowerCase();
function voicesFor(lang) {
  const prefixes = lang === 'sr' ? SR_FALLBACK : [lang];
  return voices.filter(v => prefixes.some(p => vnorm(v).startsWith(p)));
}
function pickVoice(lang, toy) {
  const want = toy && toy.vname && toy.vname[lang];
  if (want) { const v = voices.find(x => (x.voiceURI || x.name) === want); if (v) return v; }
  const code = LANGS[lang].code.toLowerCase();
  const loc = (a, b) => (b.localService ? 1 : 0) - (a.localService ? 1 : 0);   // голоса, которые работают без интернета — в первую очередь
  let v = voices.filter(x => vnorm(x) === code).sort(loc)[0];
  if (v) return v;
  return voicesFor(lang).sort(loc)[0] || null;
}

let talkSafety = null, speechWarm = false, speakId = 0;
// «прогрев» синтезатора при первом касании — первая фраза иначе стартует с заметной задержкой
function warmSpeech() { if (speechWarm || !window.speechSynthesis) return; speechWarm = true; try { loadVoices(); speechSynthesis.resume(); } catch (e) { } }
document.addEventListener('pointerdown', warmSpeech, { once: true, capture: true });

function stopSpeech() { speakId++; clearTimeout(talkSafety); try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) { } Voice.stop(true); }

/* Говорит фразу: если есть запись голоса — воспроизводит её (с «игрушечным» голосом), иначе озвучивает текст.
   Рот игрушки двигается по настоящему звуку (запись) или по буквам текста (синтезатор). */
function speak(phrase, toy, pp, onDone) {
  const text = phrase.t || '';
  const lang = LANGS[phrase.lang] ? phrase.lang : 'ru';
  stopSpeech();
  const id = speakId;
  let finished = false;
  const mine = () => id === speakId;
  const done = () => { if (finished) return; finished = true; if (mine()) clearTimeout(talkSafety); onDone && onDone(); };

  if (phrase.rec) {
    Voice.playRec(phrase.rec, toy && toy.fx != null ? toy.fx : 5, pp, done).catch(() => { toast('Не удалось воспроизвести запись'); done(); });
    return;
  }

  const rate = clamp(toy ? toy.rate : 1, 0.5, 1.5);
  const est = clamp(text.length * 85 / rate, 700, 9000);
  const sync = new Voice.TextSync(text, rate);
  let started = false, startFallback = null, raf = 0;
  const lip = () => { if (!started || finished || !mine()) return; const s = sync.sample(performance.now()); pp && pp.drive(s.o, s.w, s.r); raf = requestAnimationFrame(lip); };
  const begin = () => { if (started || finished || !mine()) return; started = true; sync.start(); pp && pp.talk(true); lip(); };   // рот начинает двигаться, когда звук реально пошёл
  const end = () => { cancelAnimationFrame(raf); clearTimeout(startFallback); if (mine()) pp && pp.talk(false); done(); };
  talkSafety = setTimeout(end, est + 8000);           // страховка, если озвучка не сообщит о конце
  startFallback = setTimeout(begin, 1500);            // если озвучка не сообщит о начале
  if (!window.speechSynthesis) { clearTimeout(startFallback); begin(); setTimeout(end, est); return; }
  /* Озвучка с запасными попытками: 0 — выбранный голос; 1 — голос по умолчанию для языка; 2 — просто голос по умолчанию.
     Так фраза прозвучит, даже если выбранный голос «молчит» (сетевой голос без интернета, удалённый голос, зависшая очередь). */
  let attempt = 0, startTimer = 0;
  const fire = () => {
    if (finished || !mine()) return;
    try {
      const ss = speechSynthesis;
      try { ss.cancel(); ss.resume(); } catch (e) { }
      const u = new SpeechSynthesisUtterance(text);
      if (attempt < 2) u.lang = LANGS[lang].code;
      if (attempt === 0) { const v = pickVoice(lang, toy); if (v) u.voice = v; }
      u.pitch = clamp(toy ? toy.pitch : 1.5, 0.1, 2);
      u.rate = rate;
      u.onstart = () => { clearTimeout(startTimer); begin(); };
      u.onboundary = e => { if (started && mine()) { sync.boundary(e.charIndex || 0); pp && pp.beat(); } };
      u.onend = () => { clearTimeout(startTimer); end(); };
      u.onerror = e => {
        const code = e && e.error;
        if (code === 'canceled' || code === 'interrupted') return;
        clearTimeout(startTimer);
        if (!started && attempt < 2) { attempt++; setTimeout(fire, 80); } else { speechFail(code); end(); }
      };
      window.__utt = u;                                   // держим ссылку: иначе Chrome может «потерять» фразу
      setTimeout(() => { if (!finished && mine()) { try { ss.speak(u); } catch (e) { } } }, 70);   // пауза после cancel() — иначе часть телефонов молчит
      startTimer = setTimeout(() => { if (!started && !finished && mine()) { if (attempt < 2) { attempt++; fire(); } else { speechFail('no-start'); } } }, 2500);
    } catch (e) { begin(); setTimeout(end, est); }
  };
  fire();
}
let failToastAt = 0;
function speechFail(code) {                               // один раз в минуту подсказываем причину, а не молчим
  if (Date.now() - failToastAt < 60000) return; failToastAt = Date.now();
  toast('Нет звука от голоса телефона' + (code ? ' (' + code + ')' : '') + '. Проверьте «Синтез речи» в настройках или запишите голос кнопкой 🎙');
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
  stopSpeech();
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
  const gamesBtn = h('button', { class: 'gear', 'aria-label': 'Игры', onclick: () => Games.showGroups() }, '🎮');
  mount(h('div', { class: 'view' }, h('div', { class: 'home-top' }, menuBtn, gamesBtn, gear), grid));
}

/* МЕНЮ (слева сверху) */
function openMenu() {
  const close = () => ov.remove();
  const items = FEATURES.map(f => {
    const b = h('button', { class: 'mi' + (f.ready ? '' : ' soon') },
      h('span', { class: 'mi-ic' }, f.icon), h('span', { class: 'mi-t' }, f.label),
      f.parent ? h('span', { class: 'mi-tag' }, '🔒 удерживать') : (f.ready ? null : h('span', { class: 'mi-tag' }, 'скоро')));
    const go = () => { close(); if (f.id === 'settings') showParent('toys'); else if (f.id === 'about') showParent('about'); else if (f.id === 'toys') showHome(); else if (f.id === 'games') Games.showGroups(); };
    if (f.parent) bindHold(b, go);
    else if (f.ready) b.addEventListener('click', go);
    else b.addEventListener('click', () => toast('Скоро! ✨'));
    return b;
  });
  const ov = h('div', { class: 'menu-ov', onclick: e => { if (e.target === ov) close(); } },
    h('div', { class: 'menu-panel' }, h('button', { class: 'menu-x', onclick: close, 'aria-label': 'Закрыть' }, '✕'), h('div', { class: 'menu-h' }, 'Меню'), items));
  document.body.append(ov);
}

const hasVoice = p => !!(p && ((p.t && p.t.trim()) || p.rec));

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
    const pool = [...toy.phrases, ...state.shared.filter(p => !toy.noShared)].filter(hasVoice);
    if (!pool.length) return;
    let i; do { i = Math.floor(Math.random() * pool.length); } while (pool.length > 1 && i === last);
    last = i; busy = true;
    bubble.textContent = pool[i].t || '🎙'; bubble.classList.add('show');
    speak(pool[i], toy, pp, () => { busy = false; clearTimeout(bt); bt = setTimeout(() => bubble.classList.remove('show'), 1200); });
  };
  // реакция мгновенная (прыжок и моргание), пока синтезатор речи раскачивается
  stage.addEventListener('pointerdown', e => { pp.poke(); pp.look(e.clientX, e.clientY); if (!busy) say(); });
  setTimeout(() => { if (puppet === pp && !busy) { pp.poke(); say(); } }, 350);
  /* кнопки действий: ходить, танцевать, махать, прыгать, «попугай» (эхо голоса) */
  let dn = 0, dancing = false, strolling = false, rec = null;
  const alive = () => puppet === pp;
  const act = (name, ms) => { if (!alive() || strolling) return; pp.poke(); pp.act(name, { ms }); };
  const walk = () => {
    if (strolling || !pp.cw) return; dancing = false; strolling = true; const x0 = pp.xf.x, y0 = pp.xf.y; const tx = Math.max(-0.14, Math.min(0.14, x0 + (Math.random() < 0.5 ? -1 : 1) * (0.08 + Math.random() * 0.06)));
    pp.walkTo(tx, y0, () => { if (!alive()) return; pp.act('wave'); setTimeout(() => { if (!alive()) return; pp.walkTo(0, y0, () => { strolling = false; if (alive()) pp.poke(); }); }, 1500); });
  };
  const dance = () => { if (strolling) return; if (dancing) { dancing = false; pp.act(null); return; } dancing = true; const names = ['dance1', 'dance2', 'dance3']; const nxt = () => { if (!alive() || !dancing) return; pp.act(names[dn++ % 3], { ms: 4000, done: nxt }); }; nxt(); };
  const echoStart = async e => {
    e.preventDefault(); if (rec || busy) return; if (!Voice.supported()) return toast('Запись голоса не поддерживается в этом браузере');
    stopSpeech(); try { rec = await Voice.record(6000, () => {}); } catch (err) { rec = null; return toast('Нет доступа к микрофону. Разрешите его в настройках браузера.'); }
    echoBtn.classList.add('rec'); pp.act('nod'); pp.poke();
  };
  const echoEnd = async () => {
    if (!rec) return; const r = rec; rec = null; echoBtn.classList.remove('rec'); let url = null; try { url = await r.stop(); } catch (e) { }
    if (!url || !alive()) return; busy = true; bubble.textContent = '🦜'; bubble.classList.add('show');
    Voice.playRec(url, toy.fx != null ? toy.fx : 5, pp, () => { busy = false; clearTimeout(bt); bt = setTimeout(() => bubble.classList.remove('show'), 800); }).catch(() => { busy = false; toast('Не удалось воспроизвести'); });
  };
  const echoBtn = h('button', { class: 'pact', 'aria-label': 'Повторюшка' }, '🦜');
  echoBtn.addEventListener('pointerdown', echoStart); echoBtn.addEventListener('pointerup', echoEnd); echoBtn.addEventListener('pointercancel', echoEnd);
  const bar = h('div', { class: 'pbar' },
    h('button', { class: 'pact', 'aria-label': 'Погулять', onclick: walk }, '🚶'),
    h('button', { class: 'pact', 'aria-label': 'Танцевать', onclick: dance }, '🕺'),
    h('button', { class: 'pact', 'aria-label': 'Помахать', onclick: () => act('wave', 2400) }, '👋'),
    h('button', { class: 'pact', 'aria-label': 'Прыгнуть', onclick: () => act('jump', 900) }, '🤸'), echoBtn);
  stage.parentNode.append(bar);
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

/* редактор списка фраз (общий для игрушки и общих фраз): текст, язык, прослушать, записать свой голос */
let activeRec = null;        // идущая сейчас запись: { handle, btn }
async function recordInto(p, btn, redraw) {
  if (activeRec) { const a = activeRec; activeRec = null; const url = await a.handle.stop(); return a.finish(url); }
  if (!Voice.supported()) return toast('Запись голоса не поддерживается в этом браузере');
  stopSpeech();
  let handle;
  try { handle = await Voice.record(MAX_REC_MS, ms => { if (activeRec) btn.textContent = `■ ${(ms / 1000).toFixed(1)} с`; if (ms >= MAX_REC_MS) { const a = activeRec; activeRec = null; a && a.handle.stop().then(a.finish); } }); }
  catch (e) { return toast('Нет доступа к микрофону. Разрешите его для этого сайта в настройках браузера.'); }
  btn.classList.add('rec'); btn.textContent = '■ 0.0 с';
  activeRec = {
    handle,
    finish: async url => {
      btn.classList.remove('rec');
      if (!url) return redraw();
      try {
        const c = await Voice.check(url);
        if (!c.ok) { toast('Почти не слышно — говорите ближе к микрофону'); return redraw(); }
        p.rec = url; p.recSec = Math.round(c.sec * 10) / 10; toast('Записано ✓');
      } catch (e) { toast('Не удалось прочитать запись'); }
      redraw();
    }
  };
}
function phraseEditor(list, toy) {
  const box = h('div');
  const draw = () => {
    box.textContent = '';
    list.forEach((p, i) => {
      const inp = h('input', { type: 'text', value: p.t, placeholder: p.rec ? 'Подпись (необязательно)' : 'Что скажет…', oninput: e => { p.t = e.target.value; } });
      const sel = h('select', { onchange: e => { p.lang = e.target.value; } }, Object.entries(LANGS).map(([k, l]) => h('option', { value: k, selected: p.lang === k }, k.toUpperCase())));
      const mic = h('button', { class: 'btn sm ' + (p.rec ? 'alt' : 'mic'), onclick: () => recordInto(p, mic, draw), 'aria-label': 'Записать голос' }, p.rec ? `🎙 ${p.recSec || ''} с ↻` : '🎙');
      box.append(h('div', { class: 'row wrap', style: 'margin-bottom:8px' }, inp, sel,
        h('button', { class: 'btn ok sm', onclick: () => { if (hasVoice(p)) speak(p, toy || { pitch: 1.5, rate: 1, fx: 5 }, null); } }, '▶'), mic,
        p.rec ? h('button', { class: 'btn alt sm', title: 'Убрать запись', onclick: () => { delete p.rec; delete p.recSec; draw(); } }, '🗑') : null,
        h('button', { class: 'btn alt sm', onclick: () => { list.splice(i, 1); draw(); } }, '✕')));
    });
    box.append(h('button', { class: 'btn alt sm', onclick: () => { list.push({ t: '', lang: list.length ? list[list.length - 1].lang : 'ru' }); draw(); } }, '＋ Фраза'));
  };
  draw(); return box;
}

function renderShared(body) {
  body.append(h('div', { class: 'hint' }, 'Эти фразы могут сказать все игрушки. У каждой игрушки есть ещё свои. К любой фразе можно записать настоящий голос (🎙) — он зазвучит «игрушечным» голосом.'));
  const ed = phraseEditor(state.shared, null);
  body.append(h('div', { class: 'card' }, ed), h('button', { class: 'btn', onclick: () => { state.shared = state.shared.filter(hasVoice); save(); toast('Сохранено'); showParent('shared'); } }, 'Сохранить'));
}

/* РЕДАКТОР ИГРУШКИ */
function showEditToy(toy, isNew) {
  const st = { step: toy.mouth || toy.eyes.length >= 2 ? 5 : 0, mode: 'eyes', orig: null, mask: null, seeds: null, tol: 38, brush: 26, zoom: 4, smart: true, netCache: null, drawing: false, pending: false, token: 0, cur: null, last: null, busy: false };
  if (toy.fx == null) toy.fx = 5; if (!toy.vname) toy.vname = {};
  const status = h('div', { class: 'hint' });
  const stage = h('div', { class: 'stage eyecv' });
  let preview = null;
  const stepNames = ['Коснитесь ЛЕВОГО глаза', 'Коснитесь ПРАВОГО глаза', 'Коснитесь ЛЕВОГО уголка рта', 'Коснитесь ПРАВОГО уголка рта', 'Коснитесь СЕРЕДИНЫ губ (если рот изогнут) или нажмите «Готово»'];
  const upStatus = () => {
    if (!toy.photo) { status.textContent = 'Сначала добавьте фото'; return; }
    if (st.mode === 'erase') status.textContent = 'Водите пальцем по фону, который нужно убрать. Над пальцем — лупа.';
    else if (st.mode === 'restore') status.textContent = 'Водите пальцем по части игрушки, которую нужно вернуть. Над пальцем — лупа.';
    else status.textContent = st.step < 5 ? stepNames[st.step] : 'Готово. Нажмите «Проверить». Чтобы поправить точку — удерживайте и перетащите (появится лупа).';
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
    stage.style.touchAction = 'none';
    upStatus();
  }
  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

  /* ---------- вырезание: автоматически, с подсказками кисти и вручную с лупой ---------- */
  const imgData = () => { const w = st.orig.width, h2 = st.orig.height; const d = st.orig.getContext('2d').getImageData(0, 0, w, h2); return { width: w, height: h2, data: d.data }; };
  const pushHist = () => { st.hist = st.hist || []; st.hist.push({ m: st.mask ? st.mask.slice() : null, s: st.seeds ? st.seeds.slice() : null }); if (st.hist.length > 8) st.hist.shift(); };
  const undo = () => { const x = st.hist && st.hist.pop(); if (!x) return toast('Больше нечего отменять'); st.mask = x.m; st.seeds = x.s; refresh(); };
  const withBusy = (msg, fn) => {
    if (st.busy) return; st.busy = true; toast(msg);
    setTimeout(() => { try { fn(); } catch (e) { toast('Не получилось вырезать — попробуйте кисть'); } st.busy = false; }, 60);
  };
  const runAuto = async () => {
    if (!st.orig) return toast('Сначала добавьте фото');
    if (st.busy) return; st.busy = true; toast('Ищу игрушку на фото…');
    try {
      pushHist(); let m = null, via = 'net';
      try { const r = await AutoCut.run(st.orig, { sens: st.tol, onProgress: p => toast('Ищу игрушку… ' + Math.round(p * 100) + '%') }); if (r) { m = r.mask; st.netCache = r.cache; } } catch (e) { console.warn(e); }
      if (!m) { via = 'old'; st.netCache = null; toast('Вырезаю…'); await new Promise(r => setTimeout(r, 60)); m = Cutout.segment(imgData(), { sens: st.tol }); }
      let on = 0; for (let i = 0; i < m.length; i++) if (m[i] > 127) on++;
      const frac = on / m.length;
      st.mask = m; st.seeds = null; refresh();
      if (frac < 0.06 || frac > 0.97) toast('Вырезалось плохо — подвигайте «Чувствительность» или поправьте кистью');
      else toast(via === 'net' ? 'Готово ✓ Если край не идеален — поправьте кистью' : 'Готово (упрощённый способ). Край можно поправить кистью');
    } catch (e) { toast('Не получилось вырезать — попробуйте кисть'); }
    st.busy = false;
  };
  // ползунок «Чувствительность»: если нейросеть уже отработала, просто пересчитываем порог (мгновенно, без повторного поиска)
  const sensChanged = () => {
    if (st.netCache && st.orig) { pushHist(); st.mask = AutoCut.rethreshold(st.netCache, st.tol); st.seeds = null; refresh(); } else runAuto();
  };
  // «Уточнить»: край подгоняется под реальную границу игрушки, а всё, что вы закрасили кистью, остаётся как закрашено
  const runRefine = () => {
    if (!st.orig) return toast('Сначала добавьте фото');
    if (!st.seeds) return toast('Сначала проведите кистью «Вернуть» по игрушке и «Стереть» по фону — грубо, края не обязательны');
    withBusy('Уточняю…', () => { pushHist(); st.mask = Cutout.segment(imgData(), { seeds: st.seeds, prior: st.mask, sens: st.tol }); refresh(); });
  };

  // лупа: увеличенный кусок фото над пальцем; красным закрашено то, что сейчас вырезано (убрано), белая линия — край
  const LS = 150, loupe = h('canvas', { width: LS, height: LS, style: `position:fixed;z-index:60;width:${LS}px;height:${LS}px;border-radius:50%;border:3px solid #fff;box-shadow:0 4px 16px rgba(0,0,0,.45);pointer-events:none;display:none;background:#fff` });
  const showLoupe = (e, rel, brushR) => {
    if (!st.orig || !puppet || !puppet.s) return;
    const cx = e.clientX, cy = e.clientY, vw = window.innerWidth;
    let lx = cx - LS / 2, ly = cy - LS - 46;
    if (ly < 6) { ly = Math.max(6, cy - LS / 2); lx = cx < vw / 2 ? cx + 50 : cx - LS - 50; }
    lx = Math.max(4, Math.min(vw - LS - 4, lx));
    loupe.style.left = lx + 'px'; loupe.style.top = ly + 'px'; loupe.style.display = 'block';
    const g = loupe.getContext('2d'), w = st.orig.width, h2 = st.orig.height, side = LS / (st.zoom * puppet.s);
    const sx = rel.x * w - side / 2, sy = rel.y * h2 - side / 2;
    g.fillStyle = '#ddd'; g.fillRect(0, 0, LS, LS);
    g.imageSmoothingEnabled = true; g.drawImage(st.orig, sx, sy, side, side, 0, 0, LS, LS);
    if (st.mask) {
      const im = g.getImageData(0, 0, LS, LS), d = im.data, k = side / LS, M = st.mask;
      const at = (px, py) => { const X = Math.floor(sx + px * k), Y = Math.floor(sy + py * k); return X < 0 || Y < 0 || X >= w || Y >= h2 ? 0 : M[Y * w + X] > 127 ? 1 : 0; };
      for (let py = 0; py < LS; py++) for (let px = 0; px < LS; px++) {
        const v = at(px, py), i = (py * LS + px) * 4;
        if (!v) { d[i] = d[i] * 0.45 + 255 * 0.55; d[i + 1] = d[i + 1] * 0.45 + 60 * 0.55; d[i + 2] = d[i + 2] * 0.45 + 80 * 0.55; }
        if (v !== at(px + 2, py) || v !== at(px, py + 2)) { d[i] = d[i + 1] = d[i + 2] = 255; }
      }
      g.putImageData(im, 0, 0);
    }
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(0,0,0,.75)';
    if (brushR) { g.beginPath(); g.arc(LS / 2, LS / 2, Math.max(3, brushR * puppet.s * st.zoom), 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(LS / 2 - 7, LS / 2); g.lineTo(LS / 2 + 7, LS / 2); g.moveTo(LS / 2, LS / 2 - 7); g.lineTo(LS / 2, LS / 2 + 7); g.stroke();
  };
  const hideLoupe = () => { loupe.style.display = 'none'; };

  const pointerXY = e => puppet.toRel(e.clientX, e.clientY);
  const brushR = () => st.brush * (st.orig.width / 700) * 0.5 + 3;     // радиус кисти в пикселях фото
  const paintSeed = (cx, cy, r, val) => {
    const w = st.orig.width, h2 = st.orig.height; if (!st.seeds) st.seeds = new Uint8Array(w * h2);
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(h2 - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) st.seeds[y * w + x] = val;
  };
  const ensureLab = () => { if (st.lab && st.labFor === st.orig) return st.lab; const w = st.orig.width, h2 = st.orig.height; st.lab = Cutout.toLab(st.orig.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h2).data, w * h2); st.labFor = st.orig; return st.lab; };
  // умная кисть: меняет только то, что по цвету похоже на место под центром мазка — на соседний цвет не заходит
  const paintSmart = (cx, cy, r, restore) => {
    const w = st.orig.width, h2 = st.orig.height, lab = ensureLab(), ix = Math.max(1, Math.min(w - 2, Math.round(cx))), iy = Math.max(1, Math.min(h2 - 2, Math.round(cy)));
    let c0 = [0, 0, 0]; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = ((iy + dy) * w + ix + dx) * 3; c0[0] += lab[j] / 9; c0[1] += lab[j + 1] / 9; c0[2] += lab[j + 2] / 9; }
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(h2 - 1, Math.ceil(cy + r)), TOL = 22 * 22, seedR = r * 0.6;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dd = Math.hypot(x - cx, y - cy); if (dd > r) continue;
      const i = y * w + x, j = i * 3, a = lab[j] - c0[0], b = lab[j + 1] - c0[1], c = lab[j + 2] - c0[2];
      if (dd > r * 0.3 && a * a + b * b + c * c > TOL) continue;
      const k = dd <= r * 0.6 ? 0 : (dd - r * 0.6) / (r * 0.4), kk = k * k * (3 - 2 * k);
      if (restore) st.mask[i] = Math.max(st.mask[i], Math.round(255 * (1 - kk))); else st.mask[i] = Math.min(st.mask[i], Math.round(255 * kk));
      if (dd <= seedR) st.seeds[i] = restore ? 1 : 2;
    }
  };
  const dabAt = p => {
    const w = st.orig.width, h2 = st.orig.height, r = brushR(), restore = st.mode === 'restore';
    if (!st.mask) st.mask = new Uint8Array(w * h2).fill(255);
    if (st.smart) { if (!st.seeds) st.seeds = new Uint8Array(w * h2); paintSmart(p.x * w, p.y * h2, r, restore); }
    else { paintMask(st.mask, w, h2, p.x * w, p.y * h2, r, restore); paintSeed(p.x * w, p.y * h2, r * 0.6, restore ? 1 : 2); }
  };
  const paintTo = e => {                                              // мазок с заполнением промежутков между событиями
    const raw = pointerXY(e), w = st.orig.width, h2 = st.orig.height, last = st.lastP;
    const p = st.sp ? { x: st.sp.x + (raw.x - st.sp.x) * 0.55, y: st.sp.y + (raw.y - st.sp.y) * 0.55 } : raw; st.sp = p;      // сглаживание: дрожь пальца не рисует лишнего
    if (last) { const dist = Math.hypot((p.x - last.x) * w, (p.y - last.y) * h2), n = Math.max(1, Math.ceil(dist / (brushR() * 0.4))); for (let i = 1; i <= n; i++) dabAt({ x: last.x + (p.x - last.x) * i / n, y: last.y + (p.y - last.y) * i / n }); }
    else dabAt(p);
    st.lastP = p; refreshSoon(); showLoupe(e, raw, brushR());
  };

  // точки: глаза и уголки рта
  const mouthFromPts = () => {
    const P = toy.mouthPts; if (!P || !P.l || !P.r) return;
    let l = P.l, r = P.r; if (l.x > r.x) { const t = l; l = r; r = t; P.l = l; P.r = r; }
    const dx = Math.max(0.02, r.x - l.x), S = (r.y - l.y) / dx;
    toy.mouth = { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 }; toy.mouthW = dx / 2; toy.mouthS = S;
    toy.mouthSag = P.m ? Math.max(-0.05, Math.min(0.08, P.m.y - (l.y + (P.m.x - l.x) * S))) : 0;
    mouthIn && (mouthIn.value = toy.mouthW);
  };
  const ptsOf = () => {
    const out = [];
    toy.eyes.forEach((q, i) => out.push({ k: 'e' + i, q }));
    if (toy.mouth) { if (!toy.mouthPts) { const w = toy.mouthW || 0.08; toy.mouthPts = { l: { x: toy.mouth.x - w, y: toy.mouth.y }, r: { x: toy.mouth.x + w, y: toy.mouth.y }, m: null }; }
      out.push({ k: 'l', q: toy.mouthPts.l }, { k: 'r', q: toy.mouthPts.r }); if (toy.mouthPts.m) out.push({ k: 'm', q: toy.mouthPts.m }); }
    return out;
  };
  const setPt = (k, p) => {
    if (k[0] === 'e') toy.eyes[+k[1]] = p; else { toy.mouthPts = toy.mouthPts || {}; toy.mouthPts[k] = p; mouthFromPts(); }
    rig();
  };
  const commitStep = p => {
    if (st.step === 0) { toy.eyes = [p]; st.step = 1; }
    else if (st.step === 1) { toy.eyes[1] = p; st.step = 2; }
    else if (st.step === 2) { toy.mouthPts = { l: p, r: null, m: null }; toy.mouth = null; st.step = 3; }
    else if (st.step === 3) { toy.mouthPts.r = p; mouthFromPts(); st.step = 4; }
    else if (st.step === 4) { toy.mouthPts.m = p; mouthFromPts(); st.step = 5; }
    rig(); upStatus();
  };
  stage.addEventListener('pointerdown', e => {
    if (!puppet || !puppet.ready || !st.orig) return;
    stage.setPointerCapture(e.pointerId);
    const p = pointerXY(e);
    if (st.mode === 'erase' || st.mode === 'restore') { pushHist(); st.drawing = true; st.lastP = null; st.sp = null; paintTo(e); return; }
    if (st.step < 5) { st.drag = { place: true, p }; showLoupe(e, p, 0); return; }
    const pts = ptsOf(); if (!pts.length) return;
    pts.sort((a, b) => Math.hypot(a.q.x - p.x, a.q.y - p.y) - Math.hypot(b.q.x - p.x, b.q.y - p.y));
    st.drag = { k: pts[0].k, p }; setPt(pts[0].k, p); showLoupe(e, p, 0);
  });
  stage.addEventListener('pointermove', e => {
    if (!puppet || !st.orig) return;
    if (st.drawing) { paintTo(e); return; }
    if (st.drag) { const p = pointerXY(e); st.drag.p = p; if (st.drag.k) setPt(st.drag.k, p); showLoupe(e, p, 0); }
  });
  const endPtr = () => {
    if (st.drawing) { st.drawing = false; st.lastP = null; st.sp = null; st.netCache = null; refresh(); }
    if (st.drag) { const d = st.drag; st.drag = null; if (d.place) commitStep(d.p); else upStatus(); }
    hideLoupe();
  };
  ['pointerup', 'pointercancel'].forEach(ev => stage.addEventListener(ev, endPtr));

  const nameIn = h('input', { type: 'text', value: toy.name, placeholder: 'Например: Мишка Топтыжка', oninput: e => { toy.name = e.target.value; } });
  const onFile = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    try {
      toy.photo = await fileToPhoto(f); toy.cut = null; toy.eyes = []; toy.mouth = null; toy.mouthPts = null; toy.mouthS = 0; toy.mouthSag = 0; st.step = 0; st.mode = 'eyes'; st.seeds = null; st.hist = []; setMode('eyes');
      await openScene(); runAuto();
    } catch (err) { toast('Не удалось открыть фото'); }
  };
  const fCam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none', onchange: onFile });
  const fGal = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: onFile });

  const modeBtns = {};
  function setMode(m) {
    st.mode = m; stage.style.touchAction = 'none';
    Object.entries(modeBtns).forEach(([k, b]) => { b.className = 'btn sm' + (k === m ? '' : ' alt'); });
    upStatus();
  }
  const mkMode = (k, label) => (modeBtns[k] = h('button', { class: 'btn sm' + (k === st.mode ? '' : ' alt'), onclick: () => setMode(k) }, label));

  const tolIn = h('input', { type: 'range', min: 10, max: 100, step: 2, value: st.tol, onchange: e => { st.tol = +e.target.value; sensChanged(); } });
  const brushIn = h('input', { type: 'range', min: 6, max: 80, step: 2, value: st.brush, oninput: e => { st.brush = +e.target.value; } });
  const zoomIn = h('input', { type: 'range', min: 2, max: 8, step: 1, value: st.zoom, oninput: e => { st.zoom = +e.target.value; } });
  const jawIn = h('input', { type: 'range', min: 0.5, max: 1.7, step: 0.05, value: toy.jaw == null ? 1 : toy.jaw, oninput: e => { toy.jaw = +e.target.value; } });
  const sizeIn = h('input', { type: 'range', min: 0.02, max: 0.12, step: 0.005, value: toy.eyeR, oninput: e => { toy.eyeR = +e.target.value; rig(); } });
  const mouthIn = h('input', { type: 'range', min: 0.03, max: 0.2, step: 0.005, value: toy.mouthW, oninput: e => { toy.mouthW = +e.target.value; if (toy.mouthPts && toy.mouth) { const w = toy.mouthW, S = toy.mouthS || 0; toy.mouthPts.l = { x: toy.mouth.x - w, y: toy.mouth.y - S * w }; toy.mouthPts.r = { x: toy.mouth.x + w, y: toy.mouth.y + S * w }; } rig(); } });
  const pitchIn = h('input', { type: 'range', min: 0.5, max: 2, step: 0.05, value: toy.pitch, oninput: e => { toy.pitch = +e.target.value; } });
  const rateIn = h('input', { type: 'range', min: 0.6, max: 1.4, step: 0.05, value: toy.rate, oninput: e => { toy.rate = +e.target.value; } });
  const fxVal = h('b', {}, '');
  const fxLabel = v => v === 0 ? 'без изменений' : (v > 0 ? `выше на ${v}` : `ниже на ${-v}`);
  fxVal.textContent = fxLabel(toy.fx);
  const fxIn = h('input', { type: 'range', min: -6, max: 12, step: 1, value: toy.fx, oninput: e => { toy.fx = +e.target.value; fxVal.textContent = fxLabel(toy.fx); } });
  const ed = phraseEditor(toy.phrases, toy);

  // выбор голоса синтезатора для каждого языка
  loadVoices();
  const voicePick = h('div');
  Object.keys(LANGS).forEach(lang => {
    const list = voicesFor(lang); if (!list.length) return;
    const cur = toy.vname[lang] || '';
    const sel = h('select', { style: 'width:100%', onchange: e => { toy.vname[lang] = e.target.value; } },
      h('option', { value: '' }, 'Автоматически'), list.map(v => h('option', { value: v.voiceURI || v.name, selected: (v.voiceURI || v.name) === cur }, `${v.name} (${v.lang})`)));
    voicePick.append(h('label', { class: 'f' }, 'Голос озвучки — ' + LANGS[lang].name), sel);
  });
  if (!voicePick.children.length) voicePick.append(h('div', { class: 'msg warn' }, 'Голоса озвучки не найдены. Установите их в настройках телефона («Синтез речи»), либо запишите свой голос к фразам кнопкой 🎙.'));

  const test = () => {
    if (!puppet || !puppet.ready) return;
    const all = toy.phrases.filter(hasVoice); const ph = all.find(p => p.rec) || all[0] || { t: 'Привет!', lang: 'ru' };
    const pp = puppet; pp.animate = true; pp.poke();
    speak(ph, toy, pp, () => setTimeout(() => { if (puppet === pp) { pp.animate = false; } }, 600));
  };

  const saveBtn = h('button', { class: 'btn', onclick: () => {
    if (!toy.photo) return toast('Добавьте фото');
    toy.name = toy.name.trim() || 'Игрушка'; toy.phrases = toy.phrases.filter(hasVoice);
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
        h('div', { class: 'row wrap', style: 'margin-top:8px' }, mkMode('eyes', '👆 Глаза и рот'), mkMode('erase', '🧽 Стереть'), mkMode('restore', '✏ Вернуть'), h('button', { class: 'btn alt sm', onclick: undo }, '↩ Отмена'), h('button', { class: 'btn ok sm', onclick: test }, '▶ Проверить'))),
      h('div', { class: 'card' },
        h('b', {}, 'Вырезание фона'),
        h('div', { class: 'hint' }, 'Игрушка отделяется от фона, и двигается уже сама игрушка, а не вся фотография. Умное вырезание работает без интернета (первый раз может занять несколько секунд).'),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn sm', onclick: runAuto }, '✂ Вырезать автоматически'),
          h('button', { class: 'btn alt sm', onclick: () => { pushHist(); st.mask = null; st.seeds = null; refresh(); toast('Фон возвращён'); } }, 'Без вырезания')),
        h('label', { class: 'f' }, 'Чувствительность (выше — убирает больше фона)'), tolIn,
        h('div', { class: 'hint', style: 'margin-top:10px' }, 'Вручную: выберите «🧽 Стереть» или «✏ Вернуть» над фото и ведите пальцем — над пальцем появится лупа. Если лень доводить края: проведите грубо кистью «Вернуть» по игрушке и «Стереть» по фону, затем нажмите «Уточнить» — край подгонится сам, а закрашенное останется.'),
        h('div', { class: 'row wrap' }, h('button', { class: 'btn sm', onclick: runRefine }, '✨ Уточнить по мазкам')),
        h('label', { class: 'row', style: 'gap:8px;align-items:center;margin-top:8px' }, h('input', { type: 'checkbox', checked: true, onchange: e => { st.smart = e.target.checked; } }), h('span', {}, 'Умная кисть (не заходит на другой цвет, меньше случайно стирает)')),
        h('label', { class: 'f' }, 'Размер кисти'), brushIn,
        h('label', { class: 'f' }, 'Увеличение лупы (×)'), zoomIn),
      h('div', { class: 'card' },
        h('b', {}, 'Глаза и рот'),
        h('div', { class: 'row wrap', style: 'margin-top:6px' },
          h('button', { class: 'btn alt sm', onclick: () => { toy.eyes = []; toy.mouth = null; toy.mouthPts = null; toy.mouthS = 0; toy.mouthSag = 0; st.step = 0; setMode('eyes'); rig(); } }, 'Заново'),
          h('button', { class: 'btn alt sm', onclick: () => { toy.mouth = null; toy.mouthPts = null; toy.mouthS = 0; toy.mouthSag = 0; if (st.step >= 2 && st.step < 5) st.step = 5; rig(); upStatus(); } }, 'Без рта'),
          h('button', { class: 'btn alt sm', onclick: () => { if (st.step === 4) { st.step = 5; upStatus(); rig(); } } }, 'Готово')),
        h('div', { class: 'hint' }, 'Глаза — по центру зрачка; рот — левый и правый уголки, затем середина губ (чтобы улыбка или наклон повторили линию на фото).'),
        h('label', { class: 'f' }, 'Размер глаз'), sizeIn,
        h('label', { class: 'f' }, 'Ширина рта (красная линия)'), mouthIn,
        h('label', { class: 'f' }, 'Раскрытие рта при речи'), jawIn),
      h('div', { class: 'card' },
        h('b', {}, 'Голос игрушки'),
        h('div', { class: 'hint' }, 'Если к фразе записан живой голос (🎙), игрушка говорит им, а рот двигается по настоящему звуку. Иначе фразу озвучивает синтезатор.'),
        h('label', { class: 'f' }, h('span', {}, 'Игрушечный голос для записей: '), fxVal), fxIn,
        h('div', { class: 'hint' }, 'Поднимает записанный голос выше, как у маленького зверька. Разным игрушкам можно задать разное — одна запись прозвучит по-разному.'),
        voicePick,
        h('label', { class: 'f' }, 'Высота голоса синтезатора'), pitchIn,
        h('div', { class: 'hint' }, 'Выше 1.7 у некоторых голосов звучит «роботом» — тогда лучше записать свой голос.'),
        h('label', { class: 'f' }, 'Скорость речи'), rateIn),
      h('div', { class: 'card' }, h('b', {}, 'Свои фразы игрушки'), h('div', { class: 'hint' }, 'Язык фразы выбирается справа: RU, EN или SR. 🎙 — записать свой голос (до 12 секунд), ▶ — прослушать.'), ed),
      saveBtn));
  view.append(loupe); mount(view); openScene(); upStatus();
}

/* ГОЛОС */
function renderVoice(body) {
  loadVoices();
  body.append(h('div', { class: 'card' }, h('b', {}, 'Свой голос'),
    h('div', { class: 'hint' }, 'К любой фразе (у игрушки или в «Общих фразах») можно записать живой голос кнопкой 🎙: папа, мама или сам ребёнок. Запись обрезается, выравнивается по громкости и звучит «игрушечным» голосом — высоту задаёте в настройках игрушки. Рот двигается по настоящему звуку.'),
    h('div', { class: 'hint' }, Voice.supported() ? 'Запись голоса на этом устройстве поддерживается.' : 'Запись голоса на этом устройстве недоступна.')));
  if (window.speechSynthesis && !voices.length) body.append(h('div', { class: 'msg warn' }, 'Телефон не сообщил ни одного голоса. Откройте «Синтез речи» в настройках и установите голосовые данные для русского языка — или используйте записи голоса 🎙.'));
  if (!window.speechSynthesis) { body.append(h('div', { class: 'msg warn' }, 'Этот браузер не умеет озвучивать текст. Игрушки будут двигаться, но молча — используйте записи голоса.')); return; }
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
  body.append(h('div', { class: 'card' }, h('b', {}, APP_NAME), h('div', { class: 'hint' }, 'Версия ' + VERSION),
    h('div', { class: 'hint' }, 'Все данные и записи голоса хранятся только на этом телефоне.')),
    h('div', { class: 'card' }, h('b', {}, 'В меню'), FEATURES.map(f => h('div', { class: 'voice' }, `${f.icon} ${f.label} — ${f.ready ? 'работает' : 'скоро'}`))));
}

/* КОПИЯ */
function renderBackup(body) {
  body.append(
    h('div', { class: 'card' }, h('b', {}, 'Сохранить копию'), h('div', { class: 'hint' }, 'Один файл со всеми игрушками, фото, записями голоса и фразами. Храните его в надёжном месте.'),
      h('button', { class: 'btn', onclick: () => {
        const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
        const a = h('a', { href: URL.createObjectURL(blob), download: `mytoy-${new Date().toISOString().slice(0, 10)}.json` }); document.body.append(a); a.click(); a.remove();
      } }, '⬇ Скачать копию')),
    h('div', { class: 'card' }, h('b', {}, 'Восстановить из копии'), h('div', { class: 'hint' }, 'Текущие данные будут заменены.'),
      h('input', { type: 'file', accept: '.json,application/json', onchange: async e => {
        const f = e.target.files[0]; if (!f) return;
        try {
          const d = JSON.parse(await f.text());
          if (!d || !Array.isArray(d.toys) || !Array.isArray(d.shared)) throw new Error('bad');
          if (!confirm(`Заменить данные? В копии игрушек: ${d.toys.length}`)) return;
          d.toys.forEach(t => { t.id = t.id || uid(); t.eyes = t.eyes || []; t.phrases = t.phrases || []; t.eyeR = t.eyeR || 0.05; t.mouthW = t.mouthW || 0.08; t.pitch = t.pitch || 1.5; t.rate = t.rate || 1; if (t.fx == null) t.fx = 5; t.vname = t.vname || {}; });
          state = d; save(); toast('Восстановлено'); showParent('toys');
        } catch (err) { toast('Это не файл копии'); }
      } })),
    h('div', { class: 'card' }, h('b', {}, 'Стереть всё'), h('div', { class: 'hint' }, 'Удалит игрушки, записи и фразы с этого устройства.'),
      h('button', { class: 'btn bad', onclick: () => { if (confirm('Точно стереть всё?')) { state = defaultState(); save(); showParent('toys'); } } }, 'Стереть')));
}

/* ---------------- запуск ---------------- */
(async function init() {
  state = (await DB.get('state')) || defaultState();
  if (!Array.isArray(state.toys)) state.toys = [];
  state.toys.forEach(t => { if (t.fx == null) t.fx = 5; if (!t.vname) t.vname = {}; });
  if (!Array.isArray(state.shared)) state.shared = defaultState().shared;
  showHome();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
})();
