'use strict';
/* games.js — мини-игры с игрушками ребёнка. Для 3 лет: крупные цели, никаких проигрышей, игрушка радуется своим голосом.
   Использует глобальные функции приложения: h, mount, speak, hasVoice, toast, state, showHome, Puppet. */
const Games = (() => {
  const LIST = [
    { id: 'stars', icon: '⭐', name: 'Лови звёздочки', one: true },
    { id: 'balloons', icon: '🎈', name: 'Лопай шарики', one: true },
    { id: 'hide', icon: '🌳', name: 'Прятки', one: true },
    { id: 'feed', icon: '🍎', name: 'Покорми игрушку', one: true },
    { id: 'pair', icon: '🃏', name: 'Найди пару', one: false },
    { id: 'trio', icon: '🧩', name: 'Три в ряд', one: false },
    { id: 'cups', icon: '🥤', name: 'Где игрушка?', one: true },
    { id: 'wash', icon: '🫧', name: 'Помой игрушку', one: true },
    { id: 'dress', icon: '🎩', name: 'Наряди игрушку', one: true },
    { id: 'bed', icon: '🌙', name: 'Спокойной ночи', one: true }
  ];
  const LVKEY = 'mytoy_glv'; let LV = {}; try { LV = JSON.parse(localStorage.getItem(LVKEY) || '{}') || {}; } catch (e) { }
  const lvl = id => Math.max(1, LV[id] | 0 || 1), setLvl = (id, n) => { LV[id] = n; try { localStorage.setItem(LVKEY, JSON.stringify(LV)); } catch (e) { } };
  const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)], shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- звуки (простые тона, без файлов) ---------- */
  let ac = null;
  const AX = () => { if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (C) ac = new C(); } if (ac && ac.state === 'suspended') ac.resume().catch(() => { }); return ac; };
  function tone(f0, f1, dur, type, vol, delay) {
    const c = AX(); if (!c) return; const t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.18, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  const sfx = {
    pop() { tone(700, 120, 0.13, 'triangle', 0.3); }, ding() { tone(880, 880, 0.25, 'sine', 0.2); tone(1320, 1320, 0.3, 'sine', 0.12, 0.07); },
    boop() { tone(320, 190, 0.16, 'sine', 0.22); }, flip() { tone(640, 420, 0.09, 'triangle', 0.18); }, munch() { tone(180, 90, 0.09, 'square', 0.12); tone(160, 80, 0.09, 'square', 0.1, 0.12); },
    whoosh() { tone(300, 900, 0.18, 'sine', 0.12); }, rub() { tone(900 + Math.random() * 300, 700, 0.05, 'sine', 0.05); },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.28, 'triangle', 0.18, i * 0.12)); },
    lullaby() { [[392, 0], [392, 0.5], [523, 1.0], [494, 1.5], [440, 2.0], [392, 2.5], [349, 3.0], [330, 3.5], [294, 4.2], [330, 4.7], [262, 5.4]].forEach(([f, t]) => tone(f, f * 0.999, 0.45, 'sine', 0.1, t)); }
  };
  document.addEventListener('pointerdown', () => AX(), { capture: true });

  /* ---------- общий каркас игры ---------- */
  function scene(toy, o) {
    o = o || {};
    const root = h('div', { class: 'gview ' + (o.bg || 'sky') });
    const host = h('div', { class: 'ghost' }), layer = h('div', { class: 'glayer' });
    const score = h('div', { class: 'gscore' }, '');
    const back = h('button', { class: 'gback', 'aria-label': 'Назад', onclick: () => showGames() }, '⬅');
    root.append(host, layer, back, score);
    mount(root);
    let pp = null;
    if (toy) { pp = new Puppet(host, toy, { bare: true, scale: o.scale || 0.5, floor: o.floor || 0.85 }); puppet = pp; }
    const sc = { root, host, layer, pp, toy, alive: () => root.isConnected, W: () => root.clientWidth, H: () => root.clientHeight, busy: false };
    sc.hud = (txt) => { score.textContent = txt; };
    // игрушка говорит своим голосом (если уже не говорит)
    sc.say = (cb) => {
      if (!toy || sc.busy) return cb && cb();
      const pool = [...toy.phrases, ...state.shared.filter(p => !toy.noShared)].filter(hasVoice);
      if (!pool.length) return cb && cb();
      sc.busy = true; speak(pick(pool), toy, pp, () => { sc.busy = false; cb && cb(); });
    };
    sc.burst = (x, y, em) => burst(layer, x, y, em);
    sc.loop = fn => { let last = performance.now(); const f = now => { if (!sc.alive()) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; fn(dt, now); requestAnimationFrame(f); }; requestAnimationFrame(f); };
    sc.win = (next, lv, gid) => celebrate(sc, next, lv, gid);
    return sc;
  }
  function burst(layer, x, y, ems) {
    ems = ems || ['✨', '⭐', '💫'];
    for (let i = 0; i < 7; i++) {
      const e = h('div', { class: 'gpart' }, pick(ems)), a = rnd(0, Math.PI * 2), d = rnd(40, 110);
      e.style.left = x + 'px'; e.style.top = y + 'px'; e.style.setProperty('--dx', Math.cos(a) * d + 'px'); e.style.setProperty('--dy', Math.sin(a) * d - 30 + 'px');
      layer.append(e); setTimeout(() => e.remove(), 900);
    }
  }
  function celebrate(sc, next, lv, gid) {
    if (gid) setLvl(gid, lv + 1);
    sfx.win(); if (sc.pp) { sc.pp.spin(); sc.pp.poke(); }
    for (let i = 0; i < 26; i++) { const e = h('div', { class: 'gconf' }, pick(['🎉', '⭐', '✨', '🎈', '💖'])); e.style.left = rnd(2, 94) + '%'; e.style.animationDelay = rnd(0, 0.9) + 's'; e.style.fontSize = rnd(22, 40) + 'px'; sc.layer.append(e); setTimeout(() => e.remove(), 3200); }
    sc.say();
    const box = h('div', { class: 'gwin' }, h('div', { class: 'gwin-t' }, 'Молодец!'), h('div', { class: 'gwin-s' }, 'Уровень ' + lv + ' пройден ⭐'),
      h('div', { class: 'row', style: 'justify-content:center;gap:14px' },
        h('button', { class: 'gbtn', onclick: () => next() }, '▶ Дальше'), h('button', { class: 'gbtn alt', onclick: () => showGames() }, '🎮 Другие игры')));
    setTimeout(() => sc.layer.append(box), 1400);
  }
  const dragify = (el, o) => {                                                       // перетаскивание пальцем
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); el.setPointerCapture(e.pointerId); o.start && o.start(e);
      const mv = ev => o.move && o.move(ev), up = ev => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); o.end && o.end(ev); };
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    });
  };
  const rel = (sc, e) => { const r = sc.root.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  /* ---------- лица игрушек для карточек и фишек ---------- */
  const imgCache = new Map();
  const loadImg = src => { if (!imgCache.has(src)) imgCache.set(src, new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; })); return imgCache.get(src); };
  async function faceCanvas(toy, size) {
    size = size || 140; const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
    const bg = x.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size * 0.7); bg.addColorStop(0, '#fff7df'); bg.addColorStop(1, '#ffe2a8');
    x.fillStyle = bg; x.fillRect(0, 0, size, size);
    try {
      const im = await loadImg(toy.cut || toy.photo), iw = im.naturalWidth, ih = im.naturalHeight;
      let cx = iw / 2, cy = ih * 0.35, side = Math.min(iw, ih) * 0.55;
      if (toy.eyes && toy.eyes.length >= 2) { const a = toy.eyes[0], b = toy.eyes[1], d = Math.hypot((b.x - a.x) * iw, (b.y - a.y) * ih); cx = (a.x + b.x) / 2 * iw; cy = (a.y + b.y) / 2 * ih + d * 0.45; side = Math.max(60, d * 3.3); }
      x.drawImage(im, cx - side / 2, cy - side / 2, side, side, 0, 0, size, size);
    } catch (e) { x.font = size * 0.6 + 'px serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🧸', size / 2, size / 2); }
    return c;
  }
  const EMO = ['🍎', '🚗', '🐟', '🌸', '⭐', '🍌', '🦋', '🎈', '🐞', '🍓', '🐢', '🚀', '🍩', '🐠', '🌈', '🍪', '🐥', '⚽', '🍉', '🚂', '🐙', '🍇', '🦆', '🎁'];
  // набор фишек: лица игрушек, а если игрушек мало — смайлики; каждая фишка: { id, toy?, emoji? }
  function pieceKinds(n) {
    const kinds = state.toys.slice(0, n).map(t => ({ id: 't' + t.id, toy: t }));
    shuffle(EMO).forEach(e => { if (kinds.length < n) kinds.push({ id: 'e' + e, emoji: e }); });
    return kinds;
  }
  async function pieceEl(k, size) {
    const d = h('div', { class: 'gpiece' }); d.style.width = d.style.height = size + 'px';
    if (k.toy) { const c = await faceCanvas(k.toy, 128); c.style.cssText = 'width:100%;height:100%;border-radius:22%'; d.append(c); } else { d.textContent = k.emoji; d.style.fontSize = size * 0.62 + 'px'; }
    return d;
  }

  /* ================= 1. ЛОВИ ЗВЁЗДОЧКИ ================= */
  function stars(toy, lv) {
    lv = lv || lvl('stars'); const goal = Math.min(22, 8 + 2 * (lv - 1)), spd = Math.min(1.9, 1 + 0.08 * (lv - 1)), th = pick(['⭐', '🌟', '🍬', '🍒', '🦋', '🍭', '🍩']);
    const sc = scene(toy, { bg: pick(['sky', 'meadow', 'candy']), scale: 0.4, floor: 0.92 }), pp = sc.pp; let n = 0, tx = 0, spawn = 0.4; const items = [];
    sc.hud('Ур. ' + lv + '  ' + th + ' 0/' + goal);
    const set = e => { const r = rel(sc, e); tx = Math.max(-0.36, Math.min(0.36, r.x / sc.W() - 0.5)); };
    sc.root.addEventListener('pointerdown', set); sc.root.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') set(e); });
    sc.loop(dt => {
      const W = sc.W(), H = sc.H(), xf = pp.xf, old = xf.x; xf.x += (tx - xf.x) * Math.min(1, dt * 7); if (Math.abs(xf.x - old) > 0.0008) xf.flip = xf.x < old;
      if (Math.abs(tx - xf.x) > 0.02 && pp.hop === 0 && Math.random() < dt * 3) { pp.hopV = 0.3; }
      spawn -= dt; if (spawn <= 0 && n < goal) { spawn = rnd(0.9, 1.5) / spd; const e = h('div', { class: 'gstar' }, th); const s = { e, x: rnd(0.1, 0.9) * W, y: -30, vy: rnd(90, 150) * spd }; e.style.left = s.x + 'px'; layer(); items.push(s); function layer() { sc.layer.append(e); } }
      const tX = W / 2 + xf.x * W;
      for (let i = items.length - 1; i >= 0; i--) {
        const s = items[i]; s.y += s.vy * dt; s.e.style.transform = `translate(-50%,${s.y}px) rotate(${s.y * 0.5}deg)`;
        if (Math.abs(s.x - tX) < W * 0.17 && s.y > H * 0.6 && s.y < H * 0.94) { items.splice(i, 1); s.e.remove(); n++; sfx.ding(); pp.poke(); sc.burst(s.x, s.y); sc.hud('Ур. ' + lv + '  ' + th + ' ' + n + '/' + goal); if (n % 3 === 0) sc.say(); if (n >= goal) { sc.win(() => stars(toy, lv + 1), lv, 'stars'); } }
        else if (s.y > H + 40) { items.splice(i, 1); s.e.remove(); }
      }
    });
  }

  /* ================= 2. ЛОПАЙ ШАРИКИ ================= */
  const BCOL = ['#ff5d73', '#ffb020', '#3ccf7d', '#4aa8ff', '#b46bff', '#ff7ac8'];
  function balloons(toy, lv) {
    lv = lv || lvl('balloons'); const goal = Math.min(26, 10 + 2 * (lv - 1)), spd = Math.min(1.7, 1 + 0.07 * (lv - 1)), cap = Math.min(9, 6 + (lv >> 1));
    const sc = scene(toy, { bg: pick(['sky', 'meadow', 'candy']), scale: 0.4, floor: 0.93 }), pp = sc.pp; let n = 0, spawn = 0.2; const items = [];
    sc.hud('Ур. ' + lv + '  🎈 0/' + goal);
    sc.loop(dt => {
      const W = sc.W(), H = sc.H();
      spawn -= dt; if (spawn <= 0 && items.length < cap && n < goal) {
        spawn = rnd(0.7, 1.2) / spd; const col = pick(BCOL), e = h('div', { class: 'gballoon' }, h('i')); e.style.setProperty('--c', col);
        const b = { e, x: rnd(0.12, 0.88) * W, y: H + 70, vy: rnd(55, 95) * spd, ph: rnd(0, 6), done: false };
        e.addEventListener('pointerdown', ev => { ev.preventDefault(); if (b.done) return; b.done = true; n++; sfx.pop(); sc.burst(b.x, b.y, ['💥', '✨', '🎉']); e.remove(); pp.poke(); sc.hud('Ур. ' + lv + '  🎈 ' + n + '/' + goal); if (n % 3 === 0) sc.say(); if (n >= goal) sc.win(() => balloons(toy, lv + 1), lv, 'balloons'); });
        sc.layer.append(e); items.push(b);
      }
      for (let i = items.length - 1; i >= 0; i--) { const b = items[i]; if (b.done) { items.splice(i, 1); continue; } b.y -= b.vy * dt; b.ph += dt * 1.6; b.sx = b.x + Math.sin(b.ph) * 14; b.e.style.transform = `translate(${b.sx - 34}px,${b.y}px)`; if (b.y < -120) { b.e.remove(); items.splice(i, 1); } }
    });
  }

  /* ================= 3. ПРЯТКИ ================= */
  const DECO = {
    bush: '<svg viewBox="0 0 100 100"><ellipse cx="50" cy="72" rx="50" ry="28" fill="#2f8a3a"/><circle cx="24" cy="58" r="26" fill="#3fa143"/><circle cx="76" cy="56" r="27" fill="#3a9a40"/><circle cx="50" cy="42" r="32" fill="#4fb64d"/><circle cx="40" cy="36" r="4" fill="#e8584f"/><circle cx="62" cy="52" r="4" fill="#e8584f"/><circle cx="30" cy="62" r="4" fill="#e8584f"/></svg>',
    rock: '<svg viewBox="0 0 100 100"><path d="M2 100 C0 60 18 22 50 18 C82 22 100 60 98 100Z" fill="#8c8f99"/><path d="M14 100 C14 66 28 38 50 32 C40 50 36 76 40 100Z" fill="#a7aab4"/><path d="M62 100 C70 80 78 60 90 52 C94 66 96 84 96 100Z" fill="#767985"/></svg>',
    hay: '<svg viewBox="0 0 100 100"><path d="M2 100 C2 50 24 14 50 14 C76 14 98 50 98 100Z" fill="#e9c24d"/><path d="M10 78 H90 M18 58 H82 M30 38 H70" stroke="#c99a2e" stroke-width="3" fill="none"/><path d="M30 100 L38 14 M62 100 L56 14" stroke="#d6aa3a" stroke-width="2" fill="none"/></svg>',
    house: '<svg viewBox="0 0 100 100"><rect x="6" y="46" width="88" height="54" fill="#f08a5d"/><path d="M0 50 L50 6 L100 50Z" fill="#b5533c"/><rect x="40" y="62" width="20" height="38" fill="#6b3b2a"/><rect x="14" y="58" width="16" height="16" fill="#cfeaff" stroke="#fff" stroke-width="3"/><rect x="70" y="58" width="16" height="16" fill="#cfeaff" stroke="#fff" stroke-width="3"/></svg>',
    tent: '<svg viewBox="0 0 100 100"><path d="M0 100 L26 18 H74 L100 100Z" fill="#e6504f"/><path d="M26 18 L36 100 M74 18 L64 100 M50 18 V100" stroke="#fff" stroke-width="5" fill="none" opacity=".85"/><path d="M38 100 L50 52 L62 100Z" fill="#7a2a2a"/><circle cx="50" cy="14" r="6" fill="#ffd34d"/></svg>',
    tree: '<svg viewBox="0 0 100 100"><rect x="38" y="70" width="24" height="30" rx="4" fill="#8a5a3a"/><ellipse cx="50" cy="48" rx="50" ry="46" fill="#3c9a45"/><circle cx="28" cy="50" r="22" fill="#47ab4d"/><circle cx="72" cy="46" r="22" fill="#47ab4d"/><circle cx="50" cy="26" r="22" fill="#53bb55"/><circle cx="36" cy="30" r="4" fill="#ff7a7a"/><circle cx="66" cy="62" r="4" fill="#ff7a7a"/></svg>'
  };
  function hide(toy, lv) {
    lv = lv || lvl('hide'); const nsp = lv >= 5 ? 5 : lv >= 3 ? 4 : 3, goal = Math.min(7, 3 + (lv >> 1)), xs = nsp === 3 ? [0.2, 0.5, 0.8] : nsp === 4 ? [0.14, 0.38, 0.62, 0.86] : [0.1, 0.3, 0.5, 0.7, 0.9], em = shuffle(Object.keys(DECO)).slice(0, nsp);
    const sc = scene(toy, { bg: 'meadow', scale: nsp === 3 ? 0.27 : nsp === 4 ? 0.23 : 0.2, floor: 0.8 }), pp = sc.pp; let round = 0, found = 0, spot = 0, lock = true, spots = [];
    sc.hud('Ур. ' + lv + '  🔎 0/' + goal);
    const size = () => { const tw = (pp.bb.x1 - pp.bb.x0) * pp.Wp * pp.xf.s, th = (pp.bb.y1 - pp.bb.y0) * pp.Hp * pp.xf.s; return Math.max(th * 1.45, tw * 1.5, 90); };
    const build = () => {
      spots.forEach(s => s.remove()); spots = xs.map((x, i) => { const e = h('div', { class: 'gspot deco' }); e.innerHTML = DECO[em[i]]; e.style.left = x * 100 + '%'; e.style.width = e.style.height = '110px'; e.addEventListener('pointerdown', ev => { ev.preventDefault(); tap(i); }); sc.layer.append(e); return e; });
    };
    const start = async () => {
      lock = true; pp.xf.flip = false; spots.forEach(s => s.classList.remove('gone'));
      for (let k = 0; k < 30 && !(pp.ready && pp.cw); k++) await sleep(100);
      const sz = size() + 'px'; spots.forEach(s => { s.style.width = s.style.height = sz; });
      await sleep(600);
      spot = Math.floor(Math.random() * nsp); pp.goto(xs[spot] - 0.5, 0, 1100, () => { lock = false; });
    };
    const tap = async i => {
      if (lock) return; const e = spots[i];
      if (i !== spot) { sfx.boop(); e.classList.remove('wig'); void e.offsetWidth; e.classList.add('wig'); return; }
      lock = true; sfx.whoosh(); e.classList.add('gone'); pp.poke(); pp.spin(); found++; sc.hud('Ур. ' + lv + '  🔎 ' + found + '/' + goal); const r = e.getBoundingClientRect(); sc.burst(r.left + r.width / 2, r.top + r.height / 2);
      await sleep(900); sc.say();
      if (found >= goal) return sc.win(() => hide(toy, lv + 1), lv, 'hide');
      await sleep(1400); pp.goto(0, 0, 600); await sleep(900); start();
    };
    build(); start();
  }

  /* ================= 4. ПОКОРМИ ИГРУШКУ ================= */
  function feed(toy, lv) {
    lv = lv || lvl('feed'); const goal = Math.min(16, 6 + (lv - 1)), foods = shuffle(['🍎', '🍌', '🍪', '🥕', '🍓', '🍉', '🍇', '🥦', '🍕', '🧁', '🍐', '🥐']).slice(0, 6);
    const sc = scene(toy, { bg: 'kitchen', scale: 0.62, floor: 0.66 }), pp = sc.pp; let n = 0, eating = false;
    sc.hud('Ур. ' + lv + '  ' + foods[0] + ' 0/' + goal);
    const mouthXY = () => { const t = toy; const q = t.mouth ? t.mouth : (t.eyes && t.eyes.length ? { x: t.eyes.reduce((a, e) => a + e.x, 0) / t.eyes.length, y: t.eyes[0].y + 0.12 } : { x: 0.5, y: 0.5 }); return pp.uvToScreen(q.x, q.y); };
    const tray = h('div', { class: 'gtray' }); sc.layer.append(tray);
    const mkFood = () => {
      const f = h('div', { class: 'gfood' }, pick(foods)); tray.append(f);
      dragify(f, {
        start: e => { f.classList.add('drag'); f.style.position = 'fixed'; f.style.zIndex = 30; place(e); },
        move: e => { place(e); const m = mouthXY(), r = sc.root.getBoundingClientRect(), d = Math.hypot(e.clientX - r.left - m.x, e.clientY - r.top - m.y); if (d < sc.W() * 0.2) { pp.talk(true); pp.drive(0.9, 0.1, 0.15); } else if (!eating) { pp.drive(0, 0, 0); } },
        end: async e => {
          const m = mouthXY(), r = sc.root.getBoundingClientRect(), d = Math.hypot(e.clientX - r.left - m.x, e.clientY - r.top - m.y);
          f.classList.remove('drag'); f.style.position = ''; f.style.zIndex = ''; f.style.left = f.style.top = '';
          if (d < sc.W() * 0.2 && !eating) {
            eating = true; f.remove(); for (let k = 0; k < 3; k++) { pp.drive(0.9, 0.1, 0.1); sfx.munch(); await sleep(190); pp.drive(0.05, 0, 0); await sleep(150); }
            pp.talk(false); pp.poke(); n++; sc.hud('Ур. ' + lv + '  ' + foods[0] + ' ' + n + '/' + goal); sc.burst(r.left + m.x, r.top + m.y, ['💖', '😋', '✨']); eating = false; mkFood();
            if (n % 2 === 0) sc.say(); if (n >= goal) sc.win(() => feed(toy, lv + 1), lv, 'feed');
          } else { pp.talk(false); }
        }
      });
      function place(e) { f.style.left = e.clientX - 34 + 'px'; f.style.top = e.clientY - 34 + 'px'; }
    };
    for (let i = 0; i < 4; i++) mkFood();
  }

  /* ================= 5. НАЙДИ ПАРУ ================= */
  const PLV = [{ c: 2, r: 2 }, { c: 2, r: 3 }, { c: 3, r: 4 }, { c: 4, r: 4 }, { c: 4, r: 5 }, { c: 4, r: 6 }];
  async function pair(lv) {
    lv = lv || lvl('pair');
    const sc = scene(null, { bg: pick(['candy', 'sky', 'meadow']) }), { c, r } = PLV[Math.min(PLV.length - 1, lv - 1)], pairs = c * r / 2, kinds = pieceKinds(pairs); let first = null, lock = false, left = pairs;
    sc.hud('Ур. ' + lv + '  🃏 0/' + pairs);
    const W = sc.W(), Hh = sc.H(), cell = Math.min((W * 0.9) / c, (Hh * 0.72) / r), gap = 10, size = cell - gap;
    const grid = h('div', { class: 'gpair' }); grid.style.width = c * cell + 'px'; grid.style.gridTemplateColumns = `repeat(${c},${cell}px)`; sc.layer.append(grid);
    const deck = shuffle([...kinds, ...kinds]);
    for (const k of deck) {
      const front = await pieceEl(k, size); front.classList.add('cfront');
      const card = h('div', { class: 'gcard', style: `width:${size}px;height:${size}px;margin:${gap / 2}px` }, h('div', { class: 'cback' }, '❓'), front); card.k = k;
      card.addEventListener('pointerdown', async ev => {
        ev.preventDefault(); if (lock || card.classList.contains('up') || card.classList.contains('ok')) return; sfx.flip(); card.classList.add('up');
        if (!first) { first = card; return; }
        const a = first; first = null; lock = true; await sleep(750);
        if (a.k.id === card.k.id) { a.classList.add('ok'); card.classList.add('ok'); sfx.ding(); left--; sc.hud('Ур. ' + lv + '  🃏 ' + (pairs - left) + '/' + pairs); const rc = card.getBoundingClientRect(); sc.burst(rc.left + rc.width / 2, rc.top + rc.height / 2); if (card.k.toy) { const t = card.k.toy, pool = [...t.phrases].filter(hasVoice); if (pool.length) speak(pick(pool), t, null); }
          lock = false; if (!left) { await sleep(500); sc.win(() => pair(lv + 1), lv, 'pair'); } }
        else { sfx.boop(); a.classList.remove('up'); card.classList.remove('up'); lock = false; }
      });
      grid.append(card);
    }
  }

  /* ================= 6. ТРИ В РЯД (как Fishdom: меняем соседние фишки местами) ================= */
  async function trio(_t, lv) {
    lv = lv || lvl('trio');
    const sc = scene(null, { bg: 'candy' }), C = 6, R = 7, NK = lv <= 2 ? 4 : 5, kinds = pieceKinds(NK);
    sc.hud('Ур. ' + lv);
    const W = sc.W(), Hh = sc.H(), cell = Math.min((W * 0.96) / C, (Hh * 0.68) / R), size = cell - 6;
    const board = h('div', { class: 'gtrio' }); board.style.width = C * cell + 'px'; board.style.height = R * cell + 'px'; sc.layer.append(board);
    const proto = await Promise.all(kinds.map(k => pieceEl(k, size)));
    const copyCv = (src, dst) => { const a = src.querySelector('canvas'), b = dst.querySelector('canvas'); if (a && b) b.getContext('2d').drawImage(a, 0, 0); };
    const key = (r, c) => r * C + c, inb = (r, c) => r >= 0 && c >= 0 && r < R && c < C;
    // ---- цели уровня
    const kidx = shuffle([...Array(NK).keys()]), goals = [], ph = lv % 3; let iceN = 0;
    if (ph === 1) goals.push({ k: kidx[0], n: Math.min(26, 10 + 2 * Math.floor(lv / 3)) });
    else if (ph === 2) { const n = Math.min(18, 7 + Math.floor(lv / 3)); goals.push({ k: kidx[0], n }, { k: kidx[1], n }); }
    else { iceN = Math.min(24, 10 + 2 * Math.floor(lv / 3)); if (lv >= 6) goals.push({ k: kidx[0], n: Math.min(16, 6 + Math.floor(lv / 4)) }); }
    const ice = Array.from({ length: R }, () => Array(C).fill(null));
    { const cells = []; for (let r = 1; r < R; r++) for (let c = 0; c < C; c++) cells.push([r, c]); shuffle(cells).slice(0, iceN).forEach(([r, c]) => { const e = h('div', { class: 'm3ice' }); e.style.width = e.style.height = cell + 'px'; e.style.transform = `translate(${c * cell}px,${r * cell}px)`; board.append(e); ice[r][c] = e; }); }
    let iceLeft = iceN;
    const bar = h('div', { class: 'm3goals' }); sc.layer.append(bar);
    goals.forEach(gl => { const ic = proto[gl.k].cloneNode(true); copyCv(proto[gl.k], ic); ic.className = 'm3gi'; ic.style.width = ic.style.height = '34px'; gl.num = h('span', {}, String(gl.n)); bar.append(h('div', { class: 'm3g' }, ic, gl.num)); });
    const iceNum = h('span', {}, String(iceN)); if (iceN) bar.append(h('div', { class: 'm3g' }, h('span', { class: 'm3gi ice' }, '❄️'), iceNum));
    // ---- фишки
    const g = Array.from({ length: R }, () => Array(C).fill(null));
    const mkEl = (k, sp) => {
      let el;
      if (sp === 'rainbow') { el = h('div', { class: 'gpiece m3rb' }, '🌈'); el.style.width = el.style.height = size + 'px'; el.style.fontSize = size * 0.66 + 'px'; }
      else { el = proto[k].cloneNode(true); copyCv(proto[k], el); }
      el.classList.add('tcell'); if (sp === 'h' || sp === 'v' || sp === 'bomb') el.append(h('span', { class: 'm3sp ' + sp }, sp === 'h' ? '↔' : sp === 'v' ? '↕' : '💣'));
      return el;
    };
    const put = p => { p.el.style.transform = `translate(${p.c * cell + 3}px,${p.r * cell + 3}px)`; };
    const add = (k, sp, r, c, fromR) => { const el = mkEl(k, sp); el.style.transform = `translate(${c * cell + 3}px,${(fromR != null ? fromR : r) * cell + 3}px)`; board.append(el); const p = { k, sp, el, r, c }; el.p = p; return p; };
    const runs = () => {
      const out = [], ok = p => p && p.sp !== 'rainbow';
      for (let r = 0; r < R; r++) { let c = 0; while (c < C) { const p = g[r][c]; if (!ok(p)) { c++; continue; } let e = c + 1; while (e < C && ok(g[r][e]) && g[r][e].k === p.k) e++; if (e - c >= 3) out.push({ dir: 'h', k: p.k, cells: Array.from({ length: e - c }, (_, i) => [r, c + i]) }); c = e; } }
      for (let c = 0; c < C; c++) { let r = 0; while (r < R) { const p = g[r][c]; if (!ok(p)) { r++; continue; } let e = r + 1; while (e < R && ok(g[e][c]) && g[e][c].k === p.k) e++; if (e - r >= 3) out.push({ dir: 'v', k: p.k, cells: Array.from({ length: e - r }, (_, i) => [r + i, c]) }); r = e; } }
      return out;
    };
    const swapModel = (a, b) => { const ar = a.r, ac = a.c; g[a.r][a.c] = b; g[b.r][b.c] = a; a.r = b.r; a.c = b.c; b.r = ar; b.c = ac; put(a); put(b); };
    const validSwap = (a, b) => {
      if (a.sp === 'rainbow' || b.sp === 'rainbow' || (a.sp && b.sp)) return true;
      swapModel(a, b); const ok = runs().length > 0; swapModel(a, b); return ok;
    };
    const findMove = () => { for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { if (c + 1 < C && validSwap(g[r][c], g[r][c + 1])) return [g[r][c], g[r][c + 1]]; if (r + 1 < R && validSwap(g[r][c], g[r + 1][c])) return [g[r][c], g[r + 1][c]]; } return null; };
    const fillInit = () => {
      for (let tries = 0; tries < 60; tries++) {
        for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
          if (g[r][c]) { g[r][c].el.remove(); g[r][c] = null; }
          let k; do { k = Math.floor(Math.random() * NK); } while ((c >= 2 && g[r][c - 1].k === k && g[r][c - 2].k === k) || (r >= 2 && g[r - 1][c].k === k && g[r - 2][c].k === k));
          g[r][c] = add(k, null, r, c);
        }
        if (findMove()) return;
      }
    };
    fillInit();
    const reskin = (p, k) => { p.k = k; const el = mkEl(k, null); el.style.transform = p.el.style.transform; p.el.replaceWith(el); p.el = el; el.p = p; };
    const shuffleBoard = async () => {
      const ps = []; for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (g[r][c] && !g[r][c].sp) ps.push(g[r][c]);
      for (let t = 0; t < 40; t++) { ps.forEach(p => { p.k = Math.floor(Math.random() * NK); }); if (!runs().length && findMove()) break; }
      ps.forEach(p => reskin(p, p.k)); sfx.whoosh(); await sleep(350);
    };
    // ---- что очищает особая фишка
    const blast = (p, set) => {
      if (p.sp === 'h') for (let c = 0; c < C; c++) set.add(key(p.r, c));
      else if (p.sp === 'v') for (let r = 0; r < R; r++) set.add(key(r, p.c));
      else if (p.sp === 'bomb') { for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (inb(p.r + dr, p.c + dc)) set.add(key(p.r + dr, p.c + dc)); }
      else if (p.sp === 'rainbow') { const cnt = Array(NK).fill(0); g.forEach(row => row.forEach(q => { if (q && q.k >= 0) cnt[q.k]++; })); const k = cnt.indexOf(Math.max(...cnt)); g.forEach(row => row.forEach(q => { if (q && q.k === k) set.add(key(q.r, q.c)); })); set.add(key(p.r, p.c)); }
    };
    const expand = set => { const q = [...set], seen = new Set(set); while (q.length) { const kk = q.pop(), p = g[(kk / C) | 0][kk % C]; if (!p || !p.sp) continue; const add2 = new Set(); blast(p, add2); add2.forEach(x => { if (!seen.has(x)) { seen.add(x); set.add(x); q.push(x); } }); } };
    const updGoals = () => { goals.forEach(gl => { gl.num.textContent = Math.max(0, gl.n); gl.num.parentNode.classList.toggle('done', gl.n <= 0); }); iceNum.textContent = Math.max(0, iceLeft); if (iceN) iceNum.parentNode.classList.toggle('done', iceLeft <= 0); };
    const gravity = async () => {
      for (let c = 0; c < C; c++) {
        let wr = R - 1; for (let r = R - 1; r >= 0; r--) if (g[r][c]) { if (wr !== r) { const p = g[r][c]; g[wr][c] = p; g[r][c] = null; p.r = wr; } wr--; }
        for (let r = wr; r >= 0; r--) { const p = add(Math.floor(Math.random() * NK), null, r, c, -1 - (wr - r)); g[r][c] = p; }
      }
      void board.offsetWidth;
      for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (g[r][c]) put(g[r][c]);
      await sleep(340);
    };
    const doClear = async (set, made) => {
      expand(set);
      for (const m of made) { set.delete(key(m.r, m.c)); const old = g[m.r][m.c]; if (old) old.el.remove(); const np = add(m.k, m.sp, m.r, m.c); np.el.classList.add('born'); g[m.r][m.c] = np; }
      let n = 0;
      set.forEach(kk => {
        const r = (kk / C) | 0, c = kk % C, p = g[r][c]; if (!p) return; n++;
        p.el.classList.add('pop'); setTimeout(() => p.el.remove(), 270); g[r][c] = null;
        if (p.k >= 0) goals.forEach(gl => { if (gl.k === p.k) gl.n--; });
        if (ice[r][c]) { const e = ice[r][c]; ice[r][c] = null; iceLeft--; e.classList.add('crack'); setTimeout(() => e.remove(), 400); }
        if (n <= 10) sc.burst(board.getBoundingClientRect().left - sc.root.getBoundingClientRect().left + c * cell + cell / 2, board.getBoundingClientRect().top - sc.root.getBoundingClientRect().top + r * cell + cell / 2, ['✨', '💫']);
      });
      sfx.pop(); updGoals(); await sleep(290); await gravity();
    };
    const resolve = async focus => {
      for (let combo = 0; ; combo++) {
        const rs = runs(); if (!rs.length) break; if (combo) sfx.ding();
        const clear = new Set(), made = [], hC = new Map(), vC = new Map();
        rs.forEach(run => run.cells.forEach(([r, c]) => { clear.add(key(r, c)); (run.dir === 'h' ? hC : vC).set(key(r, c), run); }));
        const anchor = run => (focus && run.cells.find(([r, c]) => focus.some(([fr, fc]) => fr === r && fc === c))) || run.cells[Math.floor(run.cells.length / 2)];
        const put2 = m => { const i = made.findIndex(x => x.r === m.r && x.c === m.c); const pr = { rainbow: 3, bomb: 2, h: 1, v: 1 }; if (i < 0) made.push(m); else if (pr[m.sp] > pr[made[i].sp]) made[i] = m; };
        rs.forEach(run => { if (run.cells.length >= 5) { const [r, c] = anchor(run); put2({ r, c, k: -1, sp: 'rainbow' }); } else if (run.cells.length === 4) { const [r, c] = anchor(run); put2({ r, c, k: run.k, sp: run.dir }); } });
        hC.forEach((run, kk) => { if (vC.has(kk)) put2({ r: (kk / C) | 0, c: kk % C, k: run.k, sp: 'bomb' }); });
        focus = null; await doClear(clear, made);
      }
    };
    // ---- ход
    let lock = false, sel = null, drag = null, hintT = 0, moves = 0;
    const adj = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;
    const unsel = () => { if (sel) sel.el.classList.remove('sel'); sel = null; };
    const clearHint = () => { clearTimeout(hintT); board.querySelectorAll('.tcell.hint').forEach(e => e.classList.remove('hint')); };
    const hint = () => { const m = findMove(); if (m) m.forEach(p => p.el.classList.add('hint')); };
    const sched = ms => { clearTimeout(hintT); hintT = setTimeout(() => { if (sc.alive() && !lock) hint(); }, ms || 6000); };
    const won = () => goals.every(gl => gl.n <= 0) && iceLeft <= 0;
    const trySwap = async (a, b) => {
      if (lock) return; lock = true; clearHint(); unsel();
      swapModel(a, b); sfx.whoosh(); await sleep(230);
      let forced = null;
      if (a.sp === 'rainbow' || b.sp === 'rainbow') {
        forced = new Set(); const rb = a.sp === 'rainbow' ? a : b, o = rb === a ? b : a;
        if (o.sp === 'rainbow') { for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) forced.add(key(r, c)); }
        else { g.forEach(row => row.forEach(q => { if (q && q.k === o.k) forced.add(key(q.r, q.c)); })); forced.add(key(rb.r, rb.c)); }
      } else if (a.sp && b.sp) { forced = new Set(); blast(a, forced); blast(b, forced); forced.add(key(a.r, a.c)); forced.add(key(b.r, b.c)); }
      if (forced) { moves++; await doClear(forced, []); await resolve(null); }
      else if (runs().length) { moves++; await resolve([[a.r, a.c], [b.r, b.c]]); }
      else { swapModel(a, b); sfx.boop(); await sleep(240); lock = false; sched(); return; }
      if (won()) { sfx.win(); setTimeout(() => sc.win(() => trio(null, lv + 1), lv, 'trio'), 500); return; }
      if (!findMove()) await shuffleBoard();
      lock = false; sched();
    };
    board.addEventListener('pointerdown', e => {
      const el = e.target.closest('.tcell'); if (!el || lock) return; e.preventDefault(); clearHint(); const p = el.p;
      if (sel && sel !== p && adj(sel, p)) { const a = sel; unsel(); trySwap(a, p); return; }
      if (sel === p) { unsel(); return; }
      unsel(); sel = p; p.el.classList.add('sel'); drag = { p, x: e.clientX, y: e.clientY };
    });
    board.addEventListener('pointermove', e => {
      if (!drag || lock) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.max(Math.abs(dx), Math.abs(dy)) < cell * 0.35) return;
      const p = drag.p; drag = null; let r = p.r, c = p.c; if (Math.abs(dx) > Math.abs(dy)) c += dx > 0 ? 1 : -1; else r += dy > 0 ? 1 : -1;
      if (!inb(r, c)) return; trySwap(p, g[r][c]);
    });
    ['pointerup', 'pointercancel'].forEach(ev => board.addEventListener(ev, () => { drag = null; }));
    updGoals(); sched(lv === 1 ? 1800 : 6000);
    const allMoves = () => { const o = []; for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { if (c + 1 < C && validSwap(g[r][c], g[r][c + 1])) o.push([g[r][c], g[r][c + 1]]); if (r + 1 < R && validSwap(g[r][c], g[r + 1][c])) o.push([g[r][c], g[r + 1][c]]); } return o; };
    window.__m3 = { g, runs, findMove, allMoves, trySwap, get lock() { return lock; }, goals, R, C, cell };   // для проверки
  }


  /* ================= 7. ГДЕ ИГРУШКА? ================= */
  async function cups(toy, lv) {
    lv = lv || lvl('cups'); const sc = scene(null, { bg: pick(['meadow', 'sky', 'candy']) }), goal = Math.min(7, 3 + (lv >> 1)), spdLv = Math.min(8, lv - 1); let wins = 0, lock = true, slots = [0, 1, 2], hasIdx = 1; const W = sc.W(), cw = Math.min(W * 0.26, 110), xs = [W * 0.2, W * 0.5, W * 0.8];
    sc.hud('Ур. ' + lv + '  🥤 0/' + goal); const face = await faceCanvas(toy, 120);
    const mk = i => {
      const w = h('div', { class: 'gcup' }), tok = h('div', { class: 'gtok' }), cover = h('div', { class: 'gcover' }, '');
      face.getContext && tok.append(face.cloneNode ? (() => { const c2 = document.createElement('canvas'); c2.width = c2.height = 120; c2.getContext('2d').drawImage(face, 0, 0); c2.style.cssText = 'width:100%;height:100%;border-radius:50%'; return c2; })() : '');
      w.style.width = cw + 'px'; w.append(tok, cover); w.tok = tok; w.cover = cover; w.addEventListener('pointerdown', e => { e.preventDefault(); choose(i); }); sc.layer.append(w); return w;
    };
    const els = [0, 1, 2].map(mk), setX = () => els.forEach((e, i) => { e.style.transform = `translate(${xs[slots[i]] - cw / 2}px,0)`; });
    const lift = (i, up) => { els[i].classList.toggle('lift', up); }, token = i => els.forEach((e, k) => e.tok.style.visibility = k === i ? 'visible' : 'hidden');
    const round = async () => {
      lock = true; slots = [0, 1, 2]; setX(); hasIdx = Math.floor(Math.random() * 3); token(hasIdx); await sleep(500); lift(hasIdx, true); await sleep(1100); lift(hasIdx, false); await sleep(600);
      const swaps = Math.min(14, 3 + wins * 2 + spdLv); for (let s = 0; s < swaps; s++) { const a = Math.floor(Math.random() * 3); let b = Math.floor(Math.random() * 3); if (b === a) b = (a + 1) % 3; [slots[a], slots[b]] = [slots[b], slots[a]]; setX(); sfx.whoosh(); await sleep(Math.max(260, 640 - wins * 70 - spdLv * 30)); }
      lock = false;
    };
    const choose = async i => {
      if (lock) return; lock = true; lift(i, true); token(hasIdx);
      if (i === hasIdx) { sfx.win(); wins++; sc.hud('Ур. ' + lv + '  🥤 ' + wins + '/' + goal); const rc = els[i].getBoundingClientRect(); sc.burst(rc.left + rc.width / 2, rc.top, ['🎉', '✨']); const pool = toy.phrases.filter(hasVoice); if (pool.length) speak(pick(pool), toy, null); await sleep(1500); lift(i, false); if (wins >= goal) return sc.win(() => cups(toy, lv + 1), lv, 'cups'); await sleep(500); round(); }
      else { sfx.boop(); await sleep(700); lift(hasIdx, true); await sleep(1100); lift(hasIdx, false); lift(i, false); await sleep(500); round(); }
    };
    round();
  }

  /* ================= 8. ПОМОЙ ИГРУШКУ ================= */
  function wash(toy, lv) {
    lv = lv || lvl('wash'); const nd = Math.min(40, 18 + 3 * (lv - 1)), dcol = pick([[96, 62, 28], [150, 40, 70], [70, 40, 120], [40, 110, 60], [30, 90, 150]]);
    const sc = scene(toy, { bg: 'bath', scale: 0.78, floor: 0.82 }), pp = sc.pp; let total = 0, done = false;
    sc.hud('Ур. ' + lv + '  🫧 0%');
    const cv = h('canvas', { class: 'gdirt' }); sc.layer.append(cv);
    const init = () => {
      if (!pp.ready || !pp.cw) return setTimeout(init, 120);
      const W = sc.W(), H = sc.H(); cv.width = W; cv.height = H; const x = cv.getContext('2d');
      for (let i = 0; i < nd; i++) { const bx = pp.R.x + rnd(pp.bb.x0, pp.bb.x1) * pp.Wp, by = pp.R.y + rnd(pp.bb.y0, pp.bb.y1) * pp.Hp, r = rnd(22, 46); const g = x.createRadialGradient(bx, by, 2, bx, by, r); g.addColorStop(0, `rgba(${dcol},.95)`); g.addColorStop(0.7, `rgba(${dcol},.85)`); g.addColorStop(1, `rgba(${dcol},0)`); x.fillStyle = g; x.beginPath(); x.arc(bx, by, r, 0, 7); x.fill(); }
      x.globalCompositeOperation = 'destination-in'; x.drawImage(pp.src, pp.R.x, pp.R.y, pp.Wp, pp.Hp); x.globalCompositeOperation = 'source-over';
      total = count(); if (total < 200) total = 200;
    };
    const tmp = document.createElement('canvas'); const tctx = tmp.getContext('2d');
    const count = () => { const W = cv.width, H = cv.height; tmp.width = Math.max(1, W >> 3); tmp.height = Math.max(1, H >> 3); tctx.clearRect(0, 0, tmp.width, tmp.height); tctx.drawImage(cv, 0, 0, tmp.width, tmp.height); const d = tctx.getImageData(0, 0, tmp.width, tmp.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 90) n++; return n; };
    let wiping = false, last = null;
    const wipe = e => {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, c = cv.getContext('2d'); c.globalCompositeOperation = 'destination-out'; c.lineWidth = 54; c.lineCap = 'round';
      c.beginPath(); c.moveTo(last ? last.x : x, last ? last.y : y); c.lineTo(x, y); c.stroke(); c.globalCompositeOperation = 'source-over'; last = { x, y };
      if (Math.random() < 0.5) { const b = h('div', { class: 'gbub' }); b.style.left = x + rnd(-24, 24) + 'px'; b.style.top = y + rnd(-24, 24) + 'px'; b.style.width = b.style.height = rnd(10, 26) + 'px'; sc.layer.append(b); setTimeout(() => b.remove(), 1100); }
      if (Math.random() < 0.18) sfx.rub(); if (Math.random() < 0.06) { pp.poke(); }
    };
    sc.root.addEventListener('pointerdown', e => { wiping = true; last = null; wipe(e); }); sc.root.addEventListener('pointermove', e => { if (wiping && !done) wipe(e); });
    ['pointerup', 'pointercancel'].forEach(ev => sc.root.addEventListener(ev, () => { wiping = false; last = null; }));
    const chk = setInterval(() => { if (!sc.alive()) return clearInterval(chk); if (!total || done) return; const left = count(), pct = Math.max(0, Math.round(100 - left / total * 100)); sc.hud('Ур. ' + lv + '  🫧 ' + Math.min(100, pct) + '%'); if (left < total * 0.07) { done = true; clearInterval(chk); cv.style.transition = 'opacity .5s'; cv.style.opacity = 0; sc.burst(sc.W() / 2, sc.H() * 0.5, ['✨', '🫧', '💖']); setTimeout(() => sc.win(() => wash(toy, lv + 1), lv, 'wash'), 400); } }, 450);
    init();
  }

  /* ================= 9. НАРЯДИ ИГРУШКУ ================= */
  function dress(toy) {
    const sc = scene(toy, { bg: 'party', scale: 0.6, floor: 0.66 }), pp = sc.pp; let worn = 0, praised = false;
    sc.hud('🎩 0');
    const ITEMS = [{ e: '🎩', slot: 'head' }, { e: '👑', slot: 'head' }, { e: '👒', slot: 'head' }, { e: '🎀', slot: 'earR' }, { e: '🌸', slot: 'earL' }, { e: '🕶️', slot: 'eyes' }, { e: '👓', slot: 'eyes' }, { e: '🧣', slot: 'neck' }];
    const geo = () => {
      const bb = pp.bb, eyes = toy.eyes || [], bw = bb.x1 - bb.x0, bh = bb.y1 - bb.y0, s = pp.xf.s; let ex, ey, d;
      if (eyes.length >= 2) { ex = (eyes[0].x + eyes[1].x) / 2; ey = (eyes[0].y + eyes[1].y) / 2; d = Math.hypot((eyes[1].x - eyes[0].x) * pp.Wp, (eyes[1].y - eyes[0].y) * pp.Hp) * s; }
      else if (eyes.length === 1) { ex = eyes[0].x; ey = eyes[0].y; d = bw * pp.Wp * s * 0.25; }
      else { ex = (bb.x0 + bb.x1) / 2; ey = bb.y0 + bh * 0.3; d = bw * pp.Wp * s * 0.25; }
      return { bb, ex, ey, d, bw, bh, pw: bw * pp.Wp * s, ph: bh * pp.Hp * s };
    };
    const place = (slot, g) => {
      const U = (u, v) => pp.uvToScreen(u, v), bb = g.bb, cl = (v, a, b) => Math.max(a, Math.min(b, v)); let p, size, dy = 0;
      switch (slot) {
        case 'head': size = cl(g.d * 2.8, g.pw * 0.38, g.pw * 0.7); p = U((bb.x0 + bb.x1) / 2, bb.y0 + g.bh * 0.07); dy = -size * 0.22; break;
        case 'earR': size = cl(g.d * 1.5, g.pw * 0.22, g.pw * 0.34); p = U(bb.x0 + g.bw * 0.76, bb.y0 + g.bh * 0.1); break;
        case 'earL': size = cl(g.d * 1.5, g.pw * 0.22, g.pw * 0.34); p = U(bb.x0 + g.bw * 0.24, bb.y0 + g.bh * 0.1); break;
        case 'eyes': size = cl(g.d * 1.6, g.pw * 0.26, g.pw * 0.6); p = U(g.ex, g.ey); dy = size * 0.02; break;
        default: size = cl(g.pw * 0.62, 40, 400); p = U(g.ex, g.ey + (bb.y1 - g.ey) * 0.42); break;
      }
      return { x: p.x, y: p.y + dy, size };
    };
    const tray = h('div', { class: 'gtray dress' }); sc.layer.append(tray); const slots = {};
    const mkTray = it => {
      const t = h('div', { class: 'gfood' }, it.e); t.dataset.slot = it.slot; tray.append(t);
      dragify(t, {
        start: e => { t.classList.add('drag'); t.style.position = 'fixed'; t.style.zIndex = 30; mv(e); }, move: mv,
        end: e => {
          t.classList.remove('drag'); t.style.position = ''; t.style.zIndex = ''; t.style.left = t.style.top = '';
          if (!pp.ready || !pp.cw) return;
          const r = sc.root.getBoundingClientRect(), g = geo(), c = pp.uvToScreen((g.bb.x0 + g.bb.x1) / 2, (g.bb.y0 + g.bb.y1) / 2);
          if (Math.hypot(e.clientX - r.left - c.x, e.clientY - r.top - c.y) < Math.max(g.pw, g.ph) * 0.85 + 30) { t.remove(); wear(it); sfx.ding(); }
        }
      });
      function mv(e) { t.style.left = e.clientX - 34 + 'px'; t.style.top = e.clientY - 34 + 'px'; }
    };
    const unwear = o => { o.el.remove(); delete slots[o.it.slot]; worn--; sc.hud('🎩 ' + worn); };
    const wear = it => {
      if (slots[it.slot]) { const old = slots[it.slot]; unwear(old); mkTray(old.it); }
      const el = h('div', { class: 'gworn' }, it.e); sc.layer.append(el); const o = { it, el }; slots[it.slot] = o; worn++; sc.hud('🎩 ' + worn); pp.poke();
      el.addEventListener('pointerdown', ev => { ev.preventDefault(); unwear(o); sfx.boop(); mkTray(it); });
      if (worn >= 3 && !praised) { praised = true; sc.burst(sc.W() / 2, sc.H() * 0.3, ['✨', '💖', '🎉']); pp.spin(); sfx.win(); sc.say(); }
    };
    ITEMS.forEach(mkTray);
    sc.loop(() => {
      if (!pp.ready || !pp.cw) return; const g = geo();
      Object.values(slots).forEach(({ it, el }) => { const p = place(it.slot, g); el.style.fontSize = p.size + 'px'; el.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%) rotate(${pp.xf.r}rad)`; });
    });
  }

  /* ================= 10. СПОКОЙНОЙ НОЧИ ================= */
  function bed(toy) {
    const sc = scene(toy, { bg: 'party', scale: 0.55, floor: 0.7 }), pp = sc.pp; let lampOff = false, covered = false, asleep = false, ready = false, wakeFn = null;
    sc.hud('🌙 0/2');
    const D = (cls, html) => { const e = h('div', { class: cls }); if (html) e.innerHTML = html; return e; };
    const head = D('gb-head'), pillow = D('gb-pillow'), foot = D('gb-foot'), blanket = D('gb-blanket pulse'), night = D('gb-night'), stars = D('gb-stars');
    sc.root.insertBefore(head, sc.host); sc.root.insertBefore(pillow, sc.host);
    for (let i = 0; i < 16; i++) { const s = D('gb-star'); s.style.left = rnd(3, 95) + '%'; s.style.top = rnd(3, 38) + '%'; s.style.animationDelay = rnd(0, 3) + 's'; s.style.fontSize = rnd(8, 16) + 'px'; s.textContent = '✦'; stars.append(s); }
    const moon = D('gb-moon', '<svg viewBox="0 0 100 100"><path d="M62 6a44 44 0 1 0 34 66A36 36 0 1 1 62 6z" fill="#ffe9a0"/></svg>');
    const lamp = D('gb-lamp pulse', '<div class="gb-glow"></div><svg viewBox="0 0 80 110"><path d="M18 8h44l12 46H6z" fill="#ffd84d" stroke="#d9a520" stroke-width="3" stroke-linejoin="round"/><rect x="36" y="54" width="8" height="34" fill="#9a8a7a"/><ellipse cx="40" cy="96" rx="22" ry="9" fill="#b49a82"/></svg>');
    blanket.innerHTML = '<div class="gb-fold"></div>';
    sc.layer.append(foot, blanket, night, stars, moon, lamp);
    const wake = h('button', { class: 'gb-sun', 'aria-label': 'Разбудить' }, '☀️'); wake.style.display = 'none'; sc.layer.append(wake);
    let L = null;
    const layout = () => {
      const bb = pp.bb, s = pp.xf.s, pw = (bb.x1 - bb.x0) * pp.Wp * s, ph = (bb.y1 - bb.y0) * pp.Hp * s, c = pp.uvToScreen((bb.x0 + bb.x1) / 2, bb.y1), F = c.y, X = c.x;
      L = { pw, ph, F, X }; const bw = Math.min(sc.W() * 0.98, pw * 1.75), px = v => v + 'px';
      const set = (e, l, t, w, hh) => { e.style.left = px(l); e.style.top = px(t); e.style.width = px(w); e.style.height = px(hh); };
      set(head, X - bw / 2, F - ph * 0.82, bw, ph * 0.95); set(pillow, X - pw * 0.55, F - ph * 0.86, pw * 1.1, ph * 0.4); set(foot, X - bw / 2 - 6, F - ph * 0.1, bw + 12, ph * 0.34);
      const Bw = pw * 1.4, Bh = ph * 0.46; blanket.style.width = px(Bw); blanket.style.height = px(Bh); L.Bw = Bw; L.Bh = Bh; L.bx = X; L.by = F - ph * 0.27;
      if (!covered) putBlanket(sc.W() - 66, sc.H() - 70, Math.max(0.2, 100 / Bw)); else putBlanket(L.bx, L.by, 1);
      moon.style.right = '12%'; ready = true;
    };
    const putBlanket = (x, y, k) => { blanket.style.left = x + 'px'; blanket.style.top = y + 'px'; blanket.style.setProperty('--k', k); };
    const upd = () => { const n = (lampOff ? 1 : 0) + (covered ? 1 : 0); sc.hud(asleep ? '💤' : '🌙 ' + n + '/2'); lamp.classList.toggle('pulse', !lampOff); blanket.classList.toggle('pulse', !covered && lampOff); night.style.opacity = lampOff ? 1 : 0; stars.style.opacity = lampOff ? 1 : 0; lamp.classList.toggle('off', lampOff); };
    lamp.addEventListener('pointerdown', e => { e.preventDefault(); if (asleep) return; lampOff = !lampOff; sfx.boop(); upd(); tryAsleep(); });
    dragify(blanket, {
      start: e => { if (asleep || !ready) return false; blanket.classList.add('lift'); blanket.classList.remove('pulse'); mv(e, 0.7); }, move: e => mv(e, 0.7),
      end: e => {
        blanket.classList.remove('lift'); if (asleep || !ready) return; const r = sc.root.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        blanket.classList.add('ret'); setTimeout(() => blanket.classList.remove('ret'), 400);
        if (Math.hypot(x - L.X, y - (L.F - L.ph * 0.5)) < L.ph * 0.8) { covered = true; putBlanket(L.bx, L.by, 1); sfx.whoosh(); sc.pp.poke(); }
        else { covered = false; putBlanket(sc.W() - 66, sc.H() - 70, Math.max(0.2, 100 / L.Bw)); }
        upd(); tryAsleep();
      }
    });
    function mv(e, k) { const r = sc.root.getBoundingClientRect(); putBlanket(e.clientX - r.left, e.clientY - r.top, k); }
    const tryAsleep = async () => {
      if (asleep || !lampOff || !covered) return; asleep = true; upd(); await sleep(500); pp.sleep(true); sfx.lullaby();
      speak({ t: 'Спокойной ночи!', lang: 'ru' }, toy, pp);
      for (let i = 0; i < 5; i++) { const z = D('gb-z'); z.textContent = i % 2 ? 'z' : 'Z'; z.style.left = L.X + L.pw * 0.2 + i * 10 + 'px'; z.style.top = L.F - L.ph * 0.8 + 'px'; z.style.animationDelay = i * 1.1 + 's'; sc.layer.append(z); setTimeout(() => z.remove(), 7000); }
      setTimeout(() => { if (asleep) wake.style.display = 'block'; }, 2500);
    };
    wake.addEventListener('click', () => { asleep = false; lampOff = false; covered = false; pp.sleep(false); wake.style.display = 'none'; layout(); upd(); pp.poke(); pp.spin(); sfx.win(); sc.say(); sc.burst(sc.W() / 2, sc.H() * 0.3, ['☀️', '✨', '💖']); });
    upd();
    (async () => { for (let k = 0; k < 40 && !(pp.ready && pp.cw); k++) await sleep(100); layout(); pp.poke(); })();
    sc.loop(() => { if (pp.ready && pp.cw && !asleep) { const b = pp.uvToScreen((pp.bb.x0 + pp.bb.x1) / 2, pp.bb.y1); if (L && Math.abs(b.x - L.X) > 2) layout(); } });
  }

  /* ---------- меню игр ---------- */
  /* группы игр: чтобы не всё на одной странице */
  const GROUPS = [
    { id: 'toy', icon: '🧸', name: 'С игрушкой', col: '#ffd9a8', ids: ['hide', 'feed', 'wash', 'dress', 'bed', 'doctor', 'soup', 'stroll', 'dance'] },
    { id: 'think', icon: '🧠', name: 'Думаем', col: '#d4e4ff', ids: ['pair', 'trio', 'puzzle', 'sorter', 'count', 'colors', 'simon', 'shadow', 'cups'] },
    { id: 'art', icon: '🎨', name: 'Музыка и краски', col: '#ffd6ec', ids: ['draw', 'music', 'animals'] },
    { id: 'sand', icon: '🏖', name: 'Песок и техника', col: '#fff0b8', ids: ['sandfill', 'sandtrucks', 'train', 'tower'] },
    { id: 'nature', icon: '🌳', name: 'Природа', col: '#d3f2c4', ids: ['garden', 'flash', 'fishing', 'leeches', 'bees', 'beehide'] },
    { id: 'skill', icon: '🏃', name: 'Ловкость', col: '#e5d6ff', ids: ['stars', 'balloons', 'basket', 'popup'] }
  ];
  let curGroup = null;
  function showGroups() {
    curGroup = null;
    const grid = h('div', { class: 'ggrid' });
    const used = new Set(GROUPS.flatMap(g => g.ids)), rest = LIST.filter(g => !used.has(g.id)).map(g => g.id);
    GROUPS.concat(rest.length ? [{ id: 'more', icon: '✨', name: 'Ещё', col: '#eee', ids: rest }] : []).forEach(gr => {
      const items = gr.ids.map(id => LIST.find(g => g.id === id)).filter(Boolean);
      grid.append(h('button', { class: 'gcardbtn ggroup', style: 'background:' + gr.col, onclick: () => showGroup(gr) }, h('span', { class: 'gi' }, gr.icon), h('span', { class: 'gn' }, gr.name), h('span', { class: 'ggi' }, items.slice(0, 5).map(g => g.icon).join(' '))));
    });
    const back = h('button', { class: 'gback', onclick: showHome, 'aria-label': 'Назад' }, '⬅');
    mount(h('div', { class: 'view gmenu' }, back, h('h1', { class: 'gh' }, 'Игры'), grid));
  }
  function showGroup(gr) {
    curGroup = gr;
    const grid = h('div', { class: 'ggrid' });
    gr.ids.map(id => LIST.find(g => g.id === id)).filter(Boolean).forEach(g => grid.append(h('button', { class: 'gcardbtn', onclick: () => choose(g) }, h('span', { class: 'gi' }, g.icon), h('span', { class: 'gn' }, g.name), lvl(g.id) > 1 ? h('span', { class: 'glvb' }, 'ур. ' + lvl(g.id)) : '')));
    const back = h('button', { class: 'gback', onclick: showGroups, 'aria-label': 'Назад' }, '⬅');
    mount(h('div', { class: 'view gmenu' }, back, h('h1', { class: 'gh' }, gr.icon + ' ' + gr.name), grid));
  }
  function showGames() { curGroup ? showGroup(curGroup) : showGroups(); }
  function choose(g) {
    if (!state.toys.length) return toast('Сначала добавьте игрушку (⚙️ → Игрушки)');
    AX();
    if (!g.one || state.toys.length === 1) return start(g, state.toys[0]);
    const ov = h('div', { class: 'menu-ov', onclick: e => { if (e.target === ov) ov.remove(); } },
      h('div', { class: 'gchoose' }, h('div', { class: 'menu-h' }, 'Кто будет играть?'), h('div', { class: 'grid' }, state.toys.map(t => h('button', { class: 'tile', onclick: () => { ov.remove(); start(g, t); } }, h('img', { src: t.cut || t.photo, alt: '' }), h('span', {}, t.name || ' '))))));
    document.body.append(ov);
  }
  const REG = { stars, balloons, hide, feed, pair: (t, l) => pair(l), trio: (t, l) => trio(t, l), cups, wash, dress, bed };
  function start(g, toy) { REG[g.id](toy); }
  /* дополнительные игры (games2.js, games3.js, games4.js) подключаются через register */
  const register = (entry, fn) => { if (!REG[entry.id]) LIST.push(entry); REG[entry.id] = fn; };
  const kit = { scene, sfx, tone, AX, rnd, pick, shuffle, sleep, burst, celebrate, dragify, rel, lvl, setLvl, faceCanvas, pieceKinds, pieceEl, EMO, loadImg, showGames };
  return { LIST, showGames, showGroups, sfx, register, kit, deco: k => DECO[k] };
})();
if (typeof showGamesGlobal === 'undefined') { /* точка входа: Games.showGames() */ }
