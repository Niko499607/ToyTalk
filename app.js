'use strict';
/* Игрушки-говорушки — игрушки оживают и разговаривают. Всё хранится на устройстве. */

const LANGS = { ru: { code: 'ru-RU', name: 'Русский' }, en: { code: 'en-US', name: 'English' }, sr: { code: 'sr-RS', name: 'Srpski' } };
const SR_FALLBACK = ['sr', 'hr', 'bs', 'sl'];

const VERSION = '1.1';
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
  return { id: uid(), name: '', photo: null, eyes: [], eyeR: 0.05, mouth: null, pitch: 1.6, rate: 1.0, phrases: [{ t: 'Привет!', lang: 'ru' }] };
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

let talkSafety = null;
function speak(phrase, toy, pp, onDone) {
  const text = phrase.t;
  const lang = LANGS[phrase.lang] ? phrase.lang : 'ru';
  const est = clamp(text.length * 90, 700, 9000);
  let finished = false;
  const done = () => { if (finished) return; finished = true; clearTimeout(talkSafety); pp && pp.talk(false); onDone && onDone(); };
  pp && pp.talk(true);
  clearTimeout(talkSafety);
  talkSafety = setTimeout(done, est + 2500);          // страховка, если озвучка не сообщит о конце
  if (!window.speechSynthesis) { setTimeout(done, est); return; }
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = LANGS[lang].code;
    const v = pickVoice(lang); if (v) u.voice = v;
    u.pitch = clamp(toy ? toy.pitch : 1.5, 0.1, 2);
    u.rate = clamp(toy ? toy.rate : 1, 0.5, 1.5);
    u.onend = done; u.onerror = done;
    speechSynthesis.speak(u);
  } catch (e) { setTimeout(done, est); }
}

/* ---------------- «оживший» рисунок на canvas ---------------- */
class Puppet {
  constructor(canvas, toy, opts = {}) {
    this.cv = canvas; this.toy = toy; this.edit = !!opts.edit;
    this.ctx = canvas.getContext('2d');
    this.speaking = false; this.mouth = 0; this.pop = 0; this.blink = 0;
    this.nextBlink = performance.now() + 1200; this.blinkStart = -1;
    this.lids = []; this.raf = 0; this.alive = true;
    this.img = new Image();
    this.img.onload = () => { this.sample(); this.resize(); this.loop(performance.now()); };
    this.img.src = toy.photo;
    this._rs = () => this.resize();
    window.addEventListener('resize', this._rs);
  }
  stop() { this.alive = false; cancelAnimationFrame(this.raf); window.removeEventListener('resize', this._rs); }
  talk(on) { this.speaking = on; }
  poke() { this.pop = 1; }
  // цвет «века» берём вокруг глаза, чтобы веко сливалось с мехом
  sample() {
    this.lids = [];
    const W = this.img.naturalWidth, H = this.img.naturalHeight;
    const off = document.createElement('canvas'); off.width = W; off.height = H;
    const c = off.getContext('2d', { willReadFrequently: true }); c.drawImage(this.img, 0, 0);
    for (const e of this.toy.eyes) {
      let r = 0, g = 0, b = 0, n = 0;
      const rad = this.toy.eyeR * W * 1.35;
      for (let k = 0; k < 24; k++) {
        const a = k / 24 * Math.PI * 2;
        const x = Math.round(e.x * W + Math.cos(a) * rad), y = Math.round(e.y * H + Math.sin(a) * rad);
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const d = c.getImageData(x, y, 1, 1).data; r += d[0]; g += d[1]; b += d[2]; n++;
      }
      this.lids.push(n ? `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})` : '#c9a27a');
    }
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.cv.clientWidth, h2 = this.cv.clientHeight;
    this.cv.width = Math.max(1, Math.round(w * dpr)); this.cv.height = Math.max(1, Math.round(h2 * dpr));
    this.dpr = dpr; this.cw = w; this.ch = h2;
  }
  rect() {
    const iw = this.img.naturalWidth, ih = this.img.naturalHeight;
    const pad = this.edit ? 0 : 24;
    const s = Math.min((this.cw - pad * 2) / iw, (this.ch - pad * 2) / ih);
    const w = iw * s, h2 = ih * s;
    return { x: (this.cw - w) / 2, y: (this.ch - h2) / 2 + (this.edit ? 0 : 20), w, h: h2 };
  }
  loop(t) {
    if (!this.alive) return;
    this.draw(t / 1000);
    this.raf = requestAnimationFrame(tt => this.loop(tt));
  }
  draw(t) {
    const ctx = this.ctx; if (!this.cw) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cw, this.ch);
    // моргание
    const now = performance.now();
    if (this.blinkStart < 0 && now > this.nextBlink) { this.blinkStart = now; }
    if (this.blinkStart >= 0) {
      const p = (now - this.blinkStart) / 200;
      if (p >= 1) { this.blinkStart = -1; this.blink = 0; this.nextBlink = now + 2200 + Math.random() * 3000; if (Math.random() < 0.2) this.nextBlink = now + 250; }
      else this.blink = Math.sin(p * Math.PI);
    }
    // рот и тело
    const target = this.speaking ? (0.45 + 0.55 * Math.abs(Math.sin(t * 13))) * (0.65 + 0.35 * Math.sin(t * 4.1)) : 0;
    this.mouth += (target - this.mouth) * 0.35;
    this.pop = Math.max(0, this.pop - 0.04);
    const R = this.rect();
    const sp = this.speaking ? 1 : 0;
    const sy = 1 + 0.006 * Math.sin(t * 2) + sp * 0.025 * Math.sin(t * 10) + this.pop * 0.08 * Math.sin(this.pop * 9);
    const rot = sp * 0.018 * Math.sin(t * 6.3) + this.pop * 0.03 * Math.sin(this.pop * 12);
    ctx.save();
    ctx.translate(R.x + R.w / 2, R.y + R.h); ctx.rotate(rot); ctx.scale(1 / Math.sqrt(sy), sy); ctx.translate(-(R.x + R.w / 2), -(R.y + R.h));
    ctx.save();
    ctx.beginPath(); if (!this.edit && ctx.roundRect) ctx.roundRect(R.x, R.y, R.w, R.h, 28); else ctx.rect(R.x, R.y, R.w, R.h); ctx.clip();
    ctx.drawImage(this.img, R.x, R.y, R.w, R.h);
    // веки
    this.toy.eyes.forEach((e, i) => {
      const cx = R.x + e.x * R.w, cy = R.y + e.y * R.h, r = this.toy.eyeR * R.w;
      const k = this.edit ? 0 : this.blink;
      if (k > 0.02) {
        ctx.fillStyle = this.lids[i] || '#c9a27a';
        ctx.beginPath(); ctx.ellipse(cx, cy, r * 1.25, r * 1.25 * k, 0, 0, Math.PI * 2); ctx.fill();
        if (k > 0.55) { ctx.strokeStyle = 'rgba(40,20,10,.55)'; ctx.lineWidth = Math.max(1.5, r * 0.12); ctx.beginPath(); ctx.arc(cx, cy - r * 0.35, r * 0.9, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }
      }
    });
    // рот
    const m = this.toy.mouth;
    if (m && this.mouth > 0.03) {
      const mx = R.x + m.x * R.w, my = R.y + m.y * R.h, mw = R.w * 0.06;
      ctx.fillStyle = '#4a1d1d'; ctx.beginPath(); ctx.ellipse(mx, my, mw, mw * 0.8 * this.mouth, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e0606a'; ctx.beginPath(); ctx.ellipse(mx, my + mw * 0.35 * this.mouth, mw * 0.55, mw * 0.3 * this.mouth, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.restore();
    // метки при настройке
    if (this.edit) {
      ctx.lineWidth = 2.5;
      this.toy.eyes.forEach((e, i) => {
        const cx = R.x + e.x * R.w, cy = R.y + e.y * R.h, r = this.toy.eyeR * R.w;
        ctx.strokeStyle = '#7b5cff'; ctx.beginPath(); ctx.arc(cx, cy, r * 1.25, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#7b5cff'; ctx.font = 'bold 13px sans-serif'; ctx.fillText(String(i + 1), cx - 4, cy - r * 1.4);
      });
      if (this.toy.mouth) {
        const mx = R.x + this.toy.mouth.x * R.w, my = R.y + this.toy.mouth.y * R.h, mw = R.w * 0.06;
        ctx.strokeStyle = '#e5484d'; ctx.beginPath(); ctx.ellipse(mx, my, mw, mw * 0.8, 0, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }
  // координаты касания -> доли изображения
  toRel(clientX, clientY) {
    const b = this.cv.getBoundingClientRect(); const R = this.rect();
    return { x: clamp((clientX - b.left - R.x) / R.w, 0, 1), y: clamp((clientY - b.top - R.y) / R.h, 0, 1) };
  }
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
  state.toys.forEach(t => grid.append(h('button', { class: 'tile', onclick: () => showPlay(t.id) }, h('img', { src: t.photo, alt: '' }), h('span', {}, t.name || ' '))));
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
  const cv = h('canvas');
  const bubble = h('div', { class: 'bubble' });
  const back = h('button', { class: 'back', onclick: showHome, 'aria-label': 'Назад' }, '⬅');
  mount(h('div', { class: 'view play' }, cv, bubble, back));
  puppet = new Puppet(cv, toy);
  const pp = puppet;
  let last = -1, busy = false, bt = null;
  const say = () => {
    const pool = [...toy.phrases, ...state.shared.filter(p => !toy.noShared)].filter(p => p.t && p.t.trim());
    if (!pool.length) { pp.poke(); return; }
    let i; do { i = Math.floor(Math.random() * pool.length); } while (pool.length > 1 && i === last);
    last = i; busy = true;
    bubble.textContent = pool[i].t; bubble.classList.add('show');
    speak(pool[i], toy, pp, () => { busy = false; clearTimeout(bt); bt = setTimeout(() => bubble.classList.remove('show'), 1200); });
  };
  cv.addEventListener('pointerdown', () => { pp.poke(); if (!busy) say(); });
  setTimeout(() => { if (puppet === pp && !busy) say(); }, 400);   // приветствие при входе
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
    h('img', { class: 'thumb', src: t.photo, alt: '' }),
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
  const cvWrap = h('div'); const step = { v: 0 };           // 0 левый глаз, 1 правый, 2 рот
  const status = h('div', { class: 'hint' });
  let cv = null;
  const stepNames = ['Коснитесь ЛЕВОГО глаза', 'Коснитесь ПРАВОГО глаза', 'Коснитесь РТА (или нажмите «Без рта»)'];
  const upStatus = () => { status.textContent = !toy.photo ? 'Сначала добавьте фото' : (step.v < 3 ? stepNames[step.v] : 'Готово. Нажмите «Проверить», чтобы увидеть моргание и речь.'); };

  function drawCanvas() {
    if (puppet) { puppet.stop(); puppet = null; }
    cvWrap.textContent = '';
    if (!toy.photo) { cvWrap.append(h('div', { class: 'hint' }, 'Фото пока нет.')); upStatus(); return; }
    cv = h('canvas', { class: 'eyecv' }); cvWrap.append(cv);
    puppet = new Puppet(cv, toy, { edit: true });
    cv.addEventListener('pointerdown', e => {
      const p = puppet.toRel(e.clientX, e.clientY);
      if (step.v === 0) { toy.eyes = [p]; step.v = 1; }
      else if (step.v === 1) { toy.eyes[1] = p; step.v = 2; puppet.sample(); }
      else if (step.v === 2) { toy.mouth = p; step.v = 3; }
      else { // повторная правка: ближайшая точка
        const pts = [...toy.eyes.map((q, i) => ({ k: 'e' + i, q })), ...(toy.mouth ? [{ k: 'm', q: toy.mouth }] : [])];
        pts.sort((a, b) => Math.hypot(a.q.x - p.x, a.q.y - p.y) - Math.hypot(b.q.x - p.x, b.q.y - p.y));
        const n = pts[0]; if (n.k === 'm') toy.mouth = p; else toy.eyes[+n.k.slice(1)] = p;
      }
      puppet.sample(); upStatus();
    });
    upStatus();
  }

  const nameIn = h('input', { type: 'text', value: toy.name, placeholder: 'Например: Мишка Топтыжка', oninput: e => { toy.name = e.target.value; } });
  const onFile = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    try { toy.photo = await fileToPhoto(f); toy.eyes = []; toy.mouth = null; step.v = 0; drawCanvas(); } catch (err) { toast('Не удалось открыть фото'); }
  };
  const fCam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none', onchange: onFile });
  const fGal = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: onFile });

  const sizeIn = h('input', { type: 'range', min: 0.02, max: 0.12, step: 0.005, value: toy.eyeR, oninput: e => { toy.eyeR = +e.target.value; puppet && puppet.sample(); } });
  const pitchIn = h('input', { type: 'range', min: 0.5, max: 2, step: 0.05, value: toy.pitch, oninput: e => { toy.pitch = +e.target.value; } });
  const rateIn = h('input', { type: 'range', min: 0.6, max: 1.4, step: 0.05, value: toy.rate, oninput: e => { toy.rate = +e.target.value; } });
  const ed = phraseEditor(toy.phrases, toy);

  const test = () => {
    if (!puppet) return;
    puppet.edit = false; puppet.sample();
    const pool = toy.phrases.filter(p => p.t.trim()); const ph = pool[0] || { t: 'Привет!', lang: 'ru' };
    speak(ph, toy, puppet, () => { if (puppet) puppet.edit = true; });
    puppet.blinkStart = performance.now();
  };

  const saveBtn = h('button', { class: 'btn', onclick: () => {
    if (!toy.photo) return toast('Добавьте фото');
    toy.name = toy.name.trim() || 'Игрушка'; toy.phrases = toy.phrases.filter(p => p.t.trim());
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
        h('div', { class: 'hint' }, 'Лучше фотографировать игрушку крупно, лицом к камере, на однотонном фоне.')),
      h('div', { class: 'card' },
        h('b', {}, 'Глаза и рот'), status, cvWrap,
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn alt sm', onclick: () => { toy.eyes = []; toy.mouth = null; step.v = 0; puppet && puppet.sample(); upStatus(); } }, 'Заново'),
          h('button', { class: 'btn alt sm', onclick: () => { toy.mouth = null; if (step.v === 2) step.v = 3; upStatus(); } }, 'Без рта'),
          h('button', { class: 'btn ok sm', onclick: test }, '▶ Проверить')),
        h('label', { class: 'f' }, 'Размер глаз'), sizeIn),
      h('div', { class: 'card' },
        h('b', {}, 'Голос игрушки'),
        h('label', { class: 'f' }, 'Высота голоса (выше — тоньше и детскее)'), pitchIn,
        h('label', { class: 'f' }, 'Скорость речи'), rateIn),
      h('div', { class: 'card' }, h('b', {}, 'Свои фразы игрушки'), h('div', { class: 'hint' }, 'Язык фразы выбирается справа: RU, EN или SR.'), ed),
      saveBtn));
  mount(view); drawCanvas();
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
          d.toys.forEach(t => { t.id = t.id || uid(); t.eyes = t.eyes || []; t.phrases = t.phrases || []; t.eyeR = t.eyeR || 0.05; t.pitch = t.pitch || 1.5; t.rate = t.rate || 1; });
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
