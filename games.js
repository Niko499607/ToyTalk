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
    sc.win = (again) => celebrate(sc, again);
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
  function celebrate(sc, again) {
    sfx.win(); if (sc.pp) { sc.pp.spin(); sc.pp.poke(); }
    for (let i = 0; i < 26; i++) { const e = h('div', { class: 'gconf' }, pick(['🎉', '⭐', '✨', '🎈', '💖'])); e.style.left = rnd(2, 94) + '%'; e.style.animationDelay = rnd(0, 0.9) + 's'; e.style.fontSize = rnd(22, 40) + 'px'; sc.layer.append(e); setTimeout(() => e.remove(), 3200); }
    sc.say();
    const box = h('div', { class: 'gwin' }, h('div', { class: 'gwin-t' }, 'Молодец!'),
      h('div', { class: 'row', style: 'justify-content:center;gap:14px' },
        h('button', { class: 'gbtn', onclick: () => again() }, '🔄 Ещё раз'), h('button', { class: 'gbtn alt', onclick: () => showGames() }, '🎮 Другие игры')));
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
  const EMO = ['🍎', '🚗', '🐟', '🌸', '⭐', '🍌', '🦋', '🎈'];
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
  function stars(toy) {
    const sc = scene(toy, { bg: 'sky', scale: 0.4, floor: 0.92 }), pp = sc.pp, goal = 8; let n = 0, tx = 0, spawn = 0.4; const items = [];
    sc.hud('⭐ 0/' + goal);
    const set = e => { const r = rel(sc, e); tx = Math.max(-0.36, Math.min(0.36, r.x / sc.W() - 0.5)); };
    sc.root.addEventListener('pointerdown', set); sc.root.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') set(e); });
    sc.loop(dt => {
      const W = sc.W(), H = sc.H(), xf = pp.xf, old = xf.x; xf.x += (tx - xf.x) * Math.min(1, dt * 7); if (Math.abs(xf.x - old) > 0.0008) xf.flip = xf.x < old;
      if (Math.abs(tx - xf.x) > 0.02 && pp.hop === 0 && Math.random() < dt * 3) { pp.hopV = 0.3; }
      spawn -= dt; if (spawn <= 0 && n < goal) { spawn = rnd(0.9, 1.5); const e = h('div', { class: 'gstar' }, '⭐'); const s = { e, x: rnd(0.1, 0.9) * W, y: -30, vy: rnd(90, 150) }; e.style.left = s.x + 'px'; layer(); items.push(s); function layer() { sc.layer.append(e); } }
      const tX = W / 2 + xf.x * W;
      for (let i = items.length - 1; i >= 0; i--) {
        const s = items[i]; s.y += s.vy * dt; s.e.style.transform = `translate(-50%,${s.y}px) rotate(${s.y * 0.5}deg)`;
        if (Math.abs(s.x - tX) < W * 0.17 && s.y > H * 0.6 && s.y < H * 0.94) { items.splice(i, 1); s.e.remove(); n++; sfx.ding(); pp.poke(); sc.burst(s.x, s.y); sc.hud('⭐ ' + n + '/' + goal); if (n % 3 === 0) sc.say(); if (n >= goal) { sc.win(() => stars(toy)); } }
        else if (s.y > H + 40) { items.splice(i, 1); s.e.remove(); }
      }
    });
  }

  /* ================= 2. ЛОПАЙ ШАРИКИ ================= */
  const BCOL = ['#ff5d73', '#ffb020', '#3ccf7d', '#4aa8ff', '#b46bff', '#ff7ac8'];
  function balloons(toy) {
    const sc = scene(toy, { bg: 'sky', scale: 0.4, floor: 0.93 }), pp = sc.pp, goal = 10; let n = 0, spawn = 0.2; const items = [];
    sc.hud('🎈 0/' + goal);
    sc.loop(dt => {
      const W = sc.W(), H = sc.H();
      spawn -= dt; if (spawn <= 0 && items.length < 6 && n < goal) {
        spawn = rnd(0.7, 1.2); const col = pick(BCOL), e = h('div', { class: 'gballoon' }, h('i')); e.style.setProperty('--c', col);
        const b = { e, x: rnd(0.12, 0.88) * W, y: H + 70, vy: rnd(55, 95), ph: rnd(0, 6), done: false };
        e.addEventListener('pointerdown', ev => { ev.preventDefault(); if (b.done) return; b.done = true; n++; sfx.pop(); sc.burst(b.x, b.y, ['💥', '✨', '🎉']); e.remove(); pp.poke(); sc.hud('🎈 ' + n + '/' + goal); if (n % 3 === 0) sc.say(); if (n >= goal) sc.win(() => balloons(toy)); });
        sc.layer.append(e); items.push(b);
      }
      for (let i = items.length - 1; i >= 0; i--) { const b = items[i]; if (b.done) { items.splice(i, 1); continue; } b.y -= b.vy * dt; b.ph += dt * 1.6; b.sx = b.x + Math.sin(b.ph) * 14; b.e.style.transform = `translate(${b.sx - 34}px,${b.y}px)`; if (b.y < -120) { b.e.remove(); items.splice(i, 1); } }
    });
  }

  /* ================= 3. ПРЯТКИ ================= */
  function hide(toy) {
    const sc = scene(toy, { bg: 'meadow', scale: 0.3, floor: 0.8 }), pp = sc.pp, goal = 3, xs = [0.2, 0.5, 0.8], em = ['🌳', '⛺', '🌲']; let round = 0, found = 0, spot = 0, lock = true, spots = [];
    sc.hud('🔎 0/' + goal);
    const build = () => {
      spots.forEach(s => s.remove()); spots = xs.map((x, i) => { const e = h('div', { class: 'gspot' }, em[i]); e.style.left = x * 100 + '%'; e.addEventListener('pointerdown', ev => { ev.preventDefault(); tap(i); }); sc.layer.append(e); return e; });
    };
    const start = async () => {
      lock = true; pp.xf.flip = false; spots.forEach(s => s.classList.remove('gone')); await sleep(600);
      spot = Math.floor(Math.random() * 3); pp.goto(xs[spot] - 0.5, 0, 1100, () => { lock = false; });
    };
    const tap = async i => {
      if (lock) return; const e = spots[i];
      if (i !== spot) { sfx.boop(); e.classList.remove('wig'); void e.offsetWidth; e.classList.add('wig'); return; }
      lock = true; sfx.whoosh(); e.classList.add('gone'); pp.poke(); pp.spin(); found++; sc.hud('🔎 ' + found + '/' + goal); const r = e.getBoundingClientRect(); sc.burst(r.left + r.width / 2, r.top + r.height / 2);
      await sleep(900); sc.say();
      if (found >= goal) return sc.win(() => hide(toy));
      await sleep(1400); pp.goto(0, 0, 600); await sleep(900); start();
    };
    build(); start();
  }

  /* ================= 4. ПОКОРМИ ИГРУШКУ ================= */
  function feed(toy) {
    const sc = scene(toy, { bg: 'kitchen', scale: 0.62, floor: 0.66 }), pp = sc.pp, goal = 6, foods = ['🍎', '🍌', '🍪', '🥕', '🍓', '🍉']; let n = 0, eating = false;
    sc.hud('🍎 0/' + goal);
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
            pp.talk(false); pp.poke(); n++; sc.hud('🍎 ' + n + '/' + goal); sc.burst(r.left + m.x, r.top + m.y, ['💖', '😋', '✨']); eating = false; mkFood();
            if (n % 2 === 0) sc.say(); if (n >= goal) sc.win(() => feed(toy));
          } else { pp.talk(false); }
        }
      });
      function place(e) { f.style.left = e.clientX - 34 + 'px'; f.style.top = e.clientY - 34 + 'px'; }
    };
    for (let i = 0; i < 4; i++) mkFood();
  }

  /* ================= 5. НАЙДИ ПАРУ ================= */
  const PLV = [{ c: 2, r: 2 }, { c: 2, r: 3 }, { c: 3, r: 4 }, { c: 4, r: 4 }];
  async function pair(lv) {
    lv = Math.min(PLV.length - 1, lv == null ? 1 : lv);
    const sc = scene(null, { bg: 'candy' }), { c, r } = PLV[lv], pairs = c * r / 2, kinds = pieceKinds(pairs); let first = null, lock = false, left = pairs;
    sc.hud('🃏 0/' + pairs);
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
        if (a.k.id === card.k.id) { a.classList.add('ok'); card.classList.add('ok'); sfx.ding(); left--; sc.hud('🃏 ' + (pairs - left) + '/' + pairs); const rc = card.getBoundingClientRect(); sc.burst(rc.left + rc.width / 2, rc.top + rc.height / 2); if (card.k.toy) { const t = card.k.toy, pool = [...t.phrases].filter(hasVoice); if (pool.length) speak(pick(pool), t, null); }
          lock = false; if (!left) { await sleep(500); sc.win(() => pair(lv + 1)); } }
        else { sfx.boop(); a.classList.remove('up'); card.classList.remove('up'); lock = false; }
      });
      grid.append(card);
    }
  }

  /* ================= 6. ТРИ В РЯД ================= */
  async function trio() {
    const sc = scene(null, { bg: 'candy' }), C = 5, R = 6, goal = 18, kinds = pieceKinds(4); let popped = 0, lock = false, hintT = 0;
    sc.hud('🧩 0/' + goal);
    const W = sc.W(), Hh = sc.H(), cell = Math.min((W * 0.94) / C, (Hh * 0.74) / R), size = cell - 8;
    const board = h('div', { class: 'gtrio' }); board.style.width = C * cell + 'px'; board.style.height = R * cell + 'px'; sc.layer.append(board);
    const proto = await Promise.all(kinds.map(k => pieceEl(k, size)));
    const g = Array.from({ length: R }, () => Array(C).fill(null)), mkCell = (k, row, col, from) => {
      const el = proto[k].cloneNode(true); const cv = el.querySelector('canvas'); if (cv) cv.getContext('2d').drawImage(proto[k].querySelector('canvas'), 0, 0);
      el.classList.add('tcell'); const x = col * cell + 4; el.style.transform = `translate(${x}px,${(from != null ? from : row) * cell + 4}px)`;
      el.addEventListener('pointerdown', ev => { ev.preventDefault(); tap(el.cell); }); board.append(el); return el;
    };
    const place = (cl, row, col) => { cl.row = row; cl.col = col; cl.el.style.transform = `translate(${col * cell + 4}px,${row * cell + 4}px)`; };
    const group = (r0, c0) => { const k = g[r0][c0].k, seen = new Set([r0 * C + c0]), st = [[r0, c0]], out = []; while (st.length) { const [y, x] = st.pop(); out.push([y, x]); for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const yy = y + dy, xx = x + dx; if (yy >= 0 && xx >= 0 && yy < R && xx < C && g[yy][xx] && g[yy][xx].k === k && !seen.has(yy * C + xx)) { seen.add(yy * C + xx); st.push([yy, xx]); } } } return out; };
    const anyGroup = () => { for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) if (g[y][x]) { const o = group(y, x); if (o.length >= 3) return o; } return null; };
    const fill = () => { for (let x = 0; x < C; x++) { let wr = R - 1; for (let y = R - 1; y >= 0; y--) if (g[y][x]) { if (wr !== y) { g[wr][x] = g[y][x]; g[y][x] = null; place(g[wr][x], wr, x); } wr--; } for (let y = wr; y >= 0; y--) { const k = Math.floor(Math.random() * kinds.length), el = mkCell(k, y, x, -1 - (wr - y)), cl = { k, el, row: y, col: x }; el.cell = cl; g[y][x] = cl; void el.offsetWidth; place(cl, y, x); } } };
    const ensure = () => { if (anyGroup()) return; const y = Math.floor(Math.random() * R), k = g[y][0].k; for (let x = 1; x < 3; x++) { g[y][x].k = k; const ne = proto[k].cloneNode(true); const cv = ne.querySelector('canvas'); if (cv) cv.getContext('2d').drawImage(proto[k].querySelector('canvas'), 0, 0); ne.className = g[y][x].el.className; ne.style.transform = g[y][x].el.style.transform; ne.addEventListener('pointerdown', ev => { ev.preventDefault(); tap(ne.cell); }); ne.cell = g[y][x]; g[y][x].el.replaceWith(ne); g[y][x].el = ne; } };
    for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) { const k = Math.floor(Math.random() * kinds.length), el = mkCell(k, y, x), cl = { k, el, row: y, col: x }; el.cell = cl; g[y][x] = cl; }
    ensure();
    const hint = () => { document.querySelectorAll('.tcell.hint').forEach(e => e.classList.remove('hint')); const o = anyGroup(); if (o) o.forEach(([y, x]) => g[y][x].el.classList.add('hint')); };
    const tap = async cl => {
      if (lock) return; const o = group(cl.row, cl.col);
      if (o.length < 3) { sfx.boop(); cl.el.classList.remove('wig'); void cl.el.offsetWidth; cl.el.classList.add('wig'); return; }
      lock = true; sfx.pop(); document.querySelectorAll('.tcell.hint').forEach(e => e.classList.remove('hint'));
      o.forEach(([y, x]) => { const c2 = g[y][x]; c2.el.classList.add('pop'); const rc = c2.el.getBoundingClientRect(); sc.burst(rc.left + rc.width / 2, rc.top + rc.height / 2, ['✨']); g[y][x] = null; setTimeout(() => c2.el.remove(), 260); });
      popped += o.length; sc.hud('🧩 ' + Math.min(goal, popped) + '/' + goal); await sleep(280); fill(); await sleep(320); ensure(); lock = false;
      if (popped >= goal) return sc.win(() => trio());
      clearTimeout(hintT); hintT = setTimeout(hint, 6000);
    };
    hintT = setTimeout(hint, 6000);
  }

  /* ================= 7. ГДЕ ИГРУШКА? ================= */
  async function cups(toy) {
    const sc = scene(null, { bg: 'meadow' }), goal = 3; let wins = 0, lock = true, slots = [0, 1, 2], hasIdx = 1; const W = sc.W(), cw = Math.min(W * 0.26, 110), xs = [W * 0.2, W * 0.5, W * 0.8];
    sc.hud('🥤 0/' + goal); const face = await faceCanvas(toy, 120);
    const mk = i => {
      const w = h('div', { class: 'gcup' }), tok = h('div', { class: 'gtok' }), cover = h('div', { class: 'gcover' }, '');
      face.getContext && tok.append(face.cloneNode ? (() => { const c2 = document.createElement('canvas'); c2.width = c2.height = 120; c2.getContext('2d').drawImage(face, 0, 0); c2.style.cssText = 'width:100%;height:100%;border-radius:50%'; return c2; })() : '');
      w.style.width = cw + 'px'; w.append(tok, cover); w.tok = tok; w.cover = cover; w.addEventListener('pointerdown', e => { e.preventDefault(); choose(i); }); sc.layer.append(w); return w;
    };
    const els = [0, 1, 2].map(mk), setX = () => els.forEach((e, i) => { e.style.transform = `translate(${xs[slots[i]] - cw / 2}px,0)`; });
    const lift = (i, up) => { els[i].classList.toggle('lift', up); }, token = i => els.forEach((e, k) => e.tok.style.visibility = k === i ? 'visible' : 'hidden');
    const round = async () => {
      lock = true; slots = [0, 1, 2]; setX(); hasIdx = Math.floor(Math.random() * 3); token(hasIdx); await sleep(500); lift(hasIdx, true); await sleep(1100); lift(hasIdx, false); await sleep(600);
      const swaps = 3 + wins * 2; for (let s = 0; s < swaps; s++) { const a = Math.floor(Math.random() * 3); let b = Math.floor(Math.random() * 3); if (b === a) b = (a + 1) % 3; [slots[a], slots[b]] = [slots[b], slots[a]]; setX(); sfx.whoosh(); await sleep(Math.max(380, 640 - wins * 90)); }
      lock = false;
    };
    const choose = async i => {
      if (lock) return; lock = true; lift(i, true); token(hasIdx);
      if (i === hasIdx) { sfx.win(); wins++; sc.hud('🥤 ' + wins + '/' + goal); const rc = els[i].getBoundingClientRect(); sc.burst(rc.left + rc.width / 2, rc.top, ['🎉', '✨']); const pool = toy.phrases.filter(hasVoice); if (pool.length) speak(pick(pool), toy, null); await sleep(1500); lift(i, false); if (wins >= goal) return sc.win(() => cups(toy)); await sleep(500); round(); }
      else { sfx.boop(); await sleep(700); lift(hasIdx, true); await sleep(1100); lift(hasIdx, false); lift(i, false); await sleep(500); round(); }
    };
    round();
  }

  /* ================= 8. ПОМОЙ ИГРУШКУ ================= */
  function wash(toy) {
    const sc = scene(toy, { bg: 'bath', scale: 0.78, floor: 0.82 }), pp = sc.pp; let total = 0, done = false;
    sc.hud('🫧 0%');
    const cv = h('canvas', { class: 'gdirt' }); sc.layer.append(cv);
    const init = () => {
      if (!pp.ready || !pp.cw) return setTimeout(init, 120);
      const W = sc.W(), H = sc.H(); cv.width = W; cv.height = H; const x = cv.getContext('2d');
      for (let i = 0; i < 18; i++) { const bx = pp.R.x + rnd(pp.bb.x0, pp.bb.x1) * pp.Wp, by = pp.R.y + rnd(pp.bb.y0, pp.bb.y1) * pp.Hp, r = rnd(22, 46); const g = x.createRadialGradient(bx, by, 2, bx, by, r); g.addColorStop(0, 'rgba(96,62,28,.95)'); g.addColorStop(0.7, 'rgba(110,74,34,.85)'); g.addColorStop(1, 'rgba(110,74,34,0)'); x.fillStyle = g; x.beginPath(); x.arc(bx, by, r, 0, 7); x.fill(); }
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
    const chk = setInterval(() => { if (!sc.alive()) return clearInterval(chk); if (!total || done) return; const left = count(), pct = Math.max(0, Math.round(100 - left / total * 100)); sc.hud('🫧 ' + Math.min(100, pct) + '%'); if (left < total * 0.07) { done = true; clearInterval(chk); cv.style.transition = 'opacity .5s'; cv.style.opacity = 0; sc.burst(sc.W() / 2, sc.H() * 0.5, ['✨', '🫧', '💖']); setTimeout(() => sc.win(() => wash(toy)), 400); } }, 450);
    init();
  }

  /* ================= 9. НАРЯДИ ИГРУШКУ ================= */
  function dress(toy) {
    const sc = scene(toy, { bg: 'party', scale: 0.62, floor: 0.7 }), pp = sc.pp; let worn = 0, praised = false;
    sc.hud('🎩 0');
    const ITEMS = [{ e: '🎩', dx: 0, dy: -1.9, sz: 2.4 }, { e: '👑', dx: 0, dy: -1.7, sz: 2.2 }, { e: '🎀', dx: 1.6, dy: -1.4, sz: 1.7 }, { e: '🕶️', dx: 0, dy: 0.05, sz: 2.6 }, { e: '🌸', dx: -1.6, dy: -1.4, sz: 1.7 }, { e: '🧣', dx: 0, dy: 3.1, sz: 3.0 }];
    const anchor = () => { const eyes = toy.eyes || []; let m, d; if (eyes.length >= 2) { m = { x: (eyes[0].x + eyes[1].x) / 2, y: (eyes[0].y + eyes[1].y) / 2 }; d = Math.hypot((eyes[1].x - eyes[0].x) * pp.Wp, (eyes[1].y - eyes[0].y) * pp.Hp); } else { m = { x: (pp.bb.x0 + pp.bb.x1) / 2, y: pp.bb.y0 + (pp.bb.y1 - pp.bb.y0) * 0.28 }; d = pp.Wp * 0.18; } return { m, d: d * pp.xf.s }; };
    const tray = h('div', { class: 'gtray dress' }); sc.layer.append(tray); const on = [];
    const mkTray = it => {
      const t = h('div', { class: 'gfood' }, it.e); tray.append(t);
      dragify(t, {
        start: e => { t.classList.add('drag'); t.style.position = 'fixed'; t.style.zIndex = 30; mv(e); }, move: mv,
        end: e => {
          t.classList.remove('drag'); t.style.position = ''; t.style.zIndex = ''; t.style.left = t.style.top = '';
          const r = sc.root.getBoundingClientRect(), a = anchor(), c = pp.uvToScreen(a.m.x, a.m.y);
          if (Math.hypot(e.clientX - r.left - c.x, e.clientY - r.top - c.y + a.d) < Math.max(sc.W() * 0.34, a.d * 4)) { t.remove(); wear(it); sfx.ding(); }
        }
      });
      function mv(e) { t.style.left = e.clientX - 34 + 'px'; t.style.top = e.clientY - 34 + 'px'; }
    };
    const wear = it => {
      const el = h('div', { class: 'gworn' }, it.e); sc.layer.append(el); const o = { it, el }; on.push(o); worn++; sc.hud('🎩 ' + worn); pp.poke();
      el.addEventListener('pointerdown', ev => { ev.preventDefault(); el.remove(); on.splice(on.indexOf(o), 1); worn--; sc.hud('🎩 ' + worn); sfx.boop(); mkTray(it); });
      if (worn >= 3 && !praised) { praised = true; sc.burst(sc.W() / 2, sc.H() * 0.35, ['✨', '💖', '🎉']); pp.spin(); sfx.win(); sc.say(); }
    };
    ITEMS.forEach(mkTray);
    sc.loop(() => { if (!pp.ready || !pp.cw) return; const a = anchor(); on.forEach(({ it, el }) => { const c = pp.uvToScreen(a.m.x, a.m.y), fl = pp.xf.flip ? -1 : 1; el.style.fontSize = a.d * it.sz + 'px'; el.style.transform = `translate(${c.x + it.dx * a.d * fl}px,${c.y + it.dy * a.d}px) translate(-50%,-50%) rotate(${pp.xf.r}rad)`; }); });
  }

  /* ================= 10. СПОКОЙНОЙ НОЧИ ================= */
  function bed(toy) {
    const sc = scene(toy, { bg: 'night', scale: 0.55, floor: 0.72 }), pp = sc.pp; let lampOff = false, covered = false, asleep = false;
    sc.hud('🌙');
    const night = h('div', { class: 'gnight' }); const moon = h('div', { class: 'gmoon' }, '🌙');
    const lamp = h('div', { class: 'glamp pulse' }, '💡'), blanket = h('div', { class: 'gblanket pulse' }, h('span', {}, '🛏️'));
    sc.layer.append(night, moon, lamp, blanket);
    const state2 = () => { lamp.classList.toggle('pulse', !lampOff); blanket.classList.toggle('pulse', lampOff && !covered); };
    lamp.addEventListener('pointerdown', e => { e.preventDefault(); lampOff = !lampOff; night.style.opacity = lampOff ? 0.6 : 0; sfx.boop(); state2(); tryAsleep(); });
    dragify(blanket, {
      start: e => { blanket.style.transition = 'none'; mv(e); }, move: mv,
      end: e => {
        const r = sc.root.getBoundingClientRect(); blanket.style.transition = '';
        if (e.clientY - r.top < sc.H() * 0.78 && Math.abs(e.clientX - r.left - sc.W() / 2) < sc.W() * 0.34) { covered = true; blanket.classList.add('on'); blanket.style.left = '50%'; blanket.style.top = sc.H() * 0.62 + 'px'; sfx.whoosh(); tryAsleep(); }
        else { covered = false; blanket.classList.remove('on'); blanket.style.left = blanket.style.top = ''; }
        state2();
      }
    });
    function mv(e) { const r = sc.root.getBoundingClientRect(); blanket.style.left = e.clientX - r.left + 'px'; blanket.style.top = e.clientY - r.top + 'px'; }
    const tryAsleep = async () => {
      if (asleep || !lampOff || !covered) return; asleep = true; pp.sleep(true); sfx.lullaby();
      speak({ t: 'Спокойной ночи!', lang: 'ru' }, toy, pp); sc.pp.poke();
      for (let i = 0; i < 4; i++) { const z = h('div', { class: 'gz' }, '💤'); z.style.left = 54 + i * 3 + '%'; z.style.animationDelay = i * 1.2 + 's'; sc.layer.append(z); setTimeout(() => z.remove(), 6500); }
      sc.hud('💤');
    };
    sc.root.addEventListener('pointerdown', e => { if (!asleep || e.target.closest('.gback')) return; if (e.target === sc.root || e.target.closest('.ghost') || e.target.classList.contains('glayer')) { /* разбудить касанием */ } });
    pp.look; 
    const wake = h('button', { class: 'gbtn alt gwake', onclick: () => { asleep = false; lampOff = false; covered = false; pp.sleep(false); night.style.opacity = 0; blanket.classList.remove('on'); blanket.style.left = blanket.style.top = ''; wake.style.display = 'none'; pp.poke(); pp.spin(); sfx.win(); sc.say(); state2(); sc.hud('🌙'); } }, '☀️ Разбудить');
    wake.style.display = 'none'; sc.layer.append(wake); setInterval(() => { if (!sc.alive()) return; wake.style.display = asleep ? 'block' : 'none'; }, 500);
  }

  /* ---------- меню игр ---------- */
  function showGames() {
    const grid = h('div', { class: 'ggrid' });
    LIST.forEach(g => grid.append(h('button', { class: 'gcardbtn', onclick: () => choose(g) }, h('span', { class: 'gi' }, g.icon), h('span', { class: 'gn' }, g.name))));
    const back = h('button', { class: 'gback', onclick: showHome, 'aria-label': 'Назад' }, '⬅');
    mount(h('div', { class: 'view gmenu' }, back, h('h1', { class: 'gh' }, 'Игры'), grid));
  }
  function choose(g) {
    if (!state.toys.length) return toast('Сначала добавьте игрушку (⚙️ → Игрушки)');
    AX();
    if (!g.one || state.toys.length === 1) return start(g, state.toys[0]);
    const ov = h('div', { class: 'menu-ov', onclick: e => { if (e.target === ov) ov.remove(); } },
      h('div', { class: 'gchoose' }, h('div', { class: 'menu-h' }, 'Кто будет играть?'), h('div', { class: 'grid' }, state.toys.map(t => h('button', { class: 'tile', onclick: () => { ov.remove(); start(g, t); } }, h('img', { src: t.cut || t.photo, alt: '' }), h('span', {}, t.name || ' '))))));
    document.body.append(ov);
  }
  function start(g, toy) { ({ stars, balloons, hide, feed, pair: () => pair(), trio, cups, wash, dress, bed })[g.id](toy); }
  return { LIST, showGames, sfx };
})();
if (typeof showGamesGlobal === 'undefined') { /* точка входа: Games.showGames() */ }
