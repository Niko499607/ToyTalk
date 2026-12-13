'use strict';
/* games2.js — ещё мини-игры (1/3): рисование и раскраска, пазл, музыка, сортер, корзинка, счёт. Для 3 лет, без проигрышей. */
(() => {
  const K = Games.kit, { scene, sfx, tone, AX, rnd, pick, shuffle, burst, celebrate, dragify, rel, lvl, faceCanvas } = K;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---- общие фигурки (используют сортер и песок) ---- */
  const SHAPES = {
    circle: 'M50 8a42 42 0 1 0 0.01 0z', square: 'M14 14h72v72H14z', triangle: 'M50 10L92 86H8Z',
    star: 'M50 6L61 38L95 38L67 58L78 92L50 71L22 92L33 58L5 38L39 38Z',
    heart: 'M50 88C10 58 6 30 28 20C40 15 50 24 50 32C50 24 60 15 72 20C94 30 90 58 50 88Z',
    diamond: 'M50 6L90 50L50 94L10 50Z', hexagon: 'M27 10H73L96 50L73 90H27L4 50Z', moon: 'M64 8A42 42 0 1 0 92 68A34 34 0 1 1 64 8Z'
  };
  const SHAPE_NAMES = Object.keys(SHAPES);
  const COLORS = ['#ff5a5f', '#ff9f1c', '#ffd23f', '#3ccf6e', '#2ec4e6', '#5b7cff', '#a05cff', '#ff6fb5'];
  const svgEl = (d, fill, size, extra) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('width', size); s.setAttribute('height', size);
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); p.setAttribute('fill', fill); if (extra) for (const k in extra) p.setAttribute(k, extra[k]); s.append(p); return s;
  };
  Games.shapes = { SHAPES, SHAPE_NAMES, COLORS, svgEl };

  /* квадрат с игрушкой (для пазла) */
  async function toySquare(toy, w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    const bg = x.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#bfe9ff'); bg.addColorStop(1, '#ffe9c2'); x.fillStyle = bg; x.fillRect(0, 0, w, h);
    try {
      const im = await K.loadImg(toy.cut || toy.photo), iw = im.naturalWidth, ih = im.naturalHeight;
      if (toy.cut) { const k = Math.min(w / iw, h / ih) * 0.94; x.drawImage(im, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k); }
      else { const k = Math.max(w / iw, h / ih); x.drawImage(im, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k); }
    } catch (e) { x.font = Math.min(w, h) * 0.7 + 'px serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🧸', w / 2, h / 2); }
    return c;
  }

  /* ================= РИСУЙ И РАСКРАШИВАЙ ================= */
  const PAGES = [
    // рыбка
    [['<ellipse cx="140" cy="150" rx="85" ry="55"/>'], ['<path d="M215 150L285 95L285 205Z"/>'], ['<path d="M120 100Q150 50 180 100Z"/>'], ['<circle cx="100" cy="135" r="13"/>'], ['<circle cx="55" cy="70" r="16"/>'], ['<circle cx="85" cy="40" r="10"/>'], ['<path d="M130 215Q160 250 190 215Z"/>']],
    // дом
    [['<rect x="60" y="140" width="180" height="120"/>'], ['<path d="M40 145L150 50L260 145Z"/>'], ['<rect x="125" y="190" width="50" height="70"/>'], ['<rect x="75" y="165" width="35" height="35"/>'], ['<rect x="190" y="165" width="35" height="35"/>'], ['<circle cx="250" cy="55" r="28"/>'], ['<rect x="10" y="260" width="280" height="30"/>']],
    // цветок
    [['<circle cx="150" cy="95" r="26"/>'], ['<circle cx="150" cy="45" r="26"/>'], ['<circle cx="198" cy="75" r="26"/>'], ['<circle cx="198" cy="125" r="26"/>'], ['<circle cx="150" cy="145" r="26"/>'], ['<circle cx="102" cy="125" r="26"/>'], ['<circle cx="102" cy="75" r="26"/>'], ['<rect x="142" y="170" width="16" height="110"/>'], ['<ellipse cx="108" cy="225" rx="34" ry="14"/>'], ['<ellipse cx="192" cy="240" rx="34" ry="14"/>']],
    // машина
    [['<rect x="30" y="150" width="240" height="65" rx="14"/>'], ['<path d="M80 150L110 100H190L225 150Z"/>'], ['<circle cx="90" cy="220" r="30"/>'], ['<circle cx="210" cy="220" r="30"/>'], ['<rect x="118" y="108" width="30" height="36"/>'], ['<rect x="156" y="108" width="30" height="36"/>'], ['<circle cx="40" cy="60" r="22"/>'], ['<rect x="0" y="252" width="300" height="30"/>']]
  ];
  function draw(toy) {
    const sc = scene(null, { bg: 'candy' }), root = sc.root; let mode = 'draw', color = COLORS[0], size = 14, rainbow = false, eraser = false, hue = 0, page = 0;
    const W = root.clientWidth, H = root.clientHeight;
    const area = h('div', { style: 'position:absolute;left:8px;right:8px;top:74px;bottom:120px;border-radius:22px;background:#fff;box-shadow:0 8px 24px rgba(0,0,0,.18);overflow:hidden' });
    const cv = h('canvas'); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
    const colorHost = h('div', { style: 'position:absolute;inset:0;display:none;align-items:center;justify-content:center' });
    area.append(cv, colorHost); sc.layer.append(area);
    let ctx = null, last = null;
    const fit = () => { const r = area.getBoundingClientRect(); const old = cv.width ? cv : null; if (cv.width !== Math.round(r.width) || cv.height !== Math.round(r.height)) { const keep = document.createElement('canvas'); keep.width = cv.width; keep.height = cv.height; if (cv.width) keep.getContext('2d').drawImage(cv, 0, 0); cv.width = Math.round(r.width); cv.height = Math.round(r.height); ctx = cv.getContext('2d'); ctx.lineCap = ctx.lineJoin = 'round'; if (keep.width) ctx.drawImage(keep, 0, 0); } ctx = ctx || cv.getContext('2d'); };
    setTimeout(fit, 30);
    const pt = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
    const stroke = (a, b) => {
      ctx.strokeStyle = eraser ? '#fff' : rainbow ? `hsl(${(hue += 6) % 360} 90% 55%)` : color; ctx.lineWidth = eraser ? size * 2.2 : size;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x + 0.01, b.y + 0.01); ctx.stroke();
    };
    cv.addEventListener('pointerdown', e => { if (mode !== 'draw') return; fit(); cv.setPointerCapture(e.pointerId); last = pt(e); stroke(last, last); sfx.rub(); });
    cv.addEventListener('pointermove', e => { if (!last) return; const p = pt(e); stroke(last, p); last = p; if (Math.random() < 0.12) sfx.rub(); });
    ['pointerup', 'pointercancel'].forEach(ev => cv.addEventListener(ev, () => { last = null; }));
    /* раскраска */
    const showPage = () => {
      colorHost.innerHTML = ''; const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 300 300'); svg.style.cssText = 'width:100%;height:100%;max-height:100%;touch-action:none';
      PAGES[page].forEach(([m]) => { const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.innerHTML = m; const el = g.firstChild; el.setAttribute('fill', '#fff'); el.setAttribute('stroke', '#333'); el.setAttribute('stroke-width', '4'); el.setAttribute('stroke-linejoin', 'round'); el.style.cursor = 'pointer';
        el.addEventListener('pointerdown', e => { e.preventDefault(); el.setAttribute('fill', eraser ? '#fff' : rainbow ? `hsl(${(hue += 47) % 360} 90% 60%)` : color); sfx.pop(); const r = root.getBoundingClientRect(); burst(sc.layer, e.clientX - r.left, e.clientY - r.top, ['✨', '💖']); }); svg.append(el); });
      colorHost.append(svg);
    };
    const setMode = m => { mode = m; cv.style.display = m === 'draw' ? 'block' : 'none'; colorHost.style.display = m === 'color' ? 'flex' : 'none'; btnD.classList.toggle('on', m === 'draw'); btnC.classList.toggle('on', m === 'color'); nav.style.display = m === 'color' ? 'flex' : 'none'; if (m === 'color') showPage(); else setTimeout(fit, 10); };
    const btnD = h('button', { class: 'gtab on', onclick: () => setMode('draw') }, '🖌 Рисуй'), btnC = h('button', { class: 'gtab', onclick: () => setMode('color') }, '🖍 Раскраска');
    const top = h('div', { class: 'gtabs' }, btnD, btnC);
    const nav = h('div', { class: 'gnav', style: 'display:none' }, h('button', { class: 'gbtn alt', onclick: () => { page = (page + PAGES.length - 1) % PAGES.length; showPage(); } }, '◀'), h('button', { class: 'gbtn alt', onclick: () => { page = (page + 1) % PAGES.length; showPage(); } }, '▶'));
    /* палитра */
    const bar = h('div', { class: 'gpal' });
    const marks = [];
    COLORS.forEach(c => { const b = h('button', { class: 'gcol', style: 'background:' + c, 'aria-label': 'цвет', onclick: () => { color = c; rainbow = eraser = false; mark(); sfx.flip(); } }); marks.push([b, () => !rainbow && !eraser && color === c]); bar.append(b); });
    const rb = h('button', { class: 'gcol', style: 'background:conic-gradient(red,orange,yellow,lime,cyan,blue,magenta,red)', onclick: () => { rainbow = true; eraser = false; mark(); sfx.flip(); } }); marks.push([rb, () => rainbow]); bar.append(rb);
    const er = h('button', { class: 'gcol', style: 'background:#fff;font-size:26px', onclick: () => { eraser = true; rainbow = false; mark(); sfx.flip(); } }, '🧽'); marks.push([er, () => eraser]); bar.append(er);
    const mark = () => marks.forEach(([b, f]) => b.classList.toggle('on', f()));
    const bar2 = h('div', { class: 'gpal', style: 'bottom:12px;gap:10px' },
      [8, 16, 30].map(s => h('button', { class: 'gsz', onclick: () => { size = s; sfx.flip(); } }, h('i', { style: `width:${s * 0.8 + 4}px;height:${s * 0.8 + 4}px` }))),
      h('button', { class: 'gbtn alt', onclick: () => { if (mode === 'draw') { fit(); ctx.clearRect(0, 0, cv.width, cv.height); sfx.whoosh(); } else showPage(); } }, '🗑 Очистить'));
    root.append(top, nav, bar, bar2); mark();
  }

  /* ================= ПАЗЛ ================= */
  const PUZ = [[2, 2], [2, 3], [3, 3], [3, 4], [4, 4]];
  async function puzzle(toy, lv) {
    lv = lv || lvl('puzzle'); const [cols, rows] = PUZ[Math.min(PUZ.length - 1, lv - 1)];
    const t = pick(state.toys.length ? state.toys : [toy]), sc = scene(null, { bg: 'meadow' });
    const W = sc.W(), H = sc.H(), total0 = cols * rows;
    let cell = Math.floor(Math.min(W * 0.9, 520) / cols);
    for (; cell > 40; cell -= 4) { const tc = Math.max(1, Math.floor((W - 12) / (cell + 8))), need = Math.ceil(total0 / tc); if (76 + rows * cell + 24 + need * (cell + 8) + 12 <= H) break; }
    const BW = cell * cols, BH = cell * rows;
    const bx = (W - BW) / 2, by = 76;
    sc.hud('Ур. ' + lv);
    const src = await toySquare(t, BW, BH); if (!sc.alive()) return;
    const board = h('div', { class: 'gboard', style: `left:${bx}px;top:${by}px;width:${BW}px;height:${BH}px` });
    const ghost = src.cloneNode(); ghost.getContext('2d').drawImage(src, 0, 0); ghost.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;opacity:.22;filter:grayscale(1)'; board.append(ghost);
    for (let i = 1; i < cols; i++) board.append(h('i', { class: 'gl', style: `left:${i * cell}px;top:0;width:2px;height:100%` }));
    for (let j = 1; j < rows; j++) board.append(h('i', { class: 'gl', style: `top:${j * cell}px;left:0;height:2px;width:100%` }));
    sc.layer.append(board);
    const trayTop = by + BH + 24, trayH = H - trayTop - 12; let placed = 0; const total = cols * rows;
    const SL = []; { const tc = Math.max(1, Math.floor((W - 12) / (cell + 8))), tr = Math.max(1, Math.floor(trayH / (cell + 8))), ox = (W - tc * (cell + 8) + 8) / 2;
      for (let r = 0; r < tr; r++) for (let c = 0; c < tc; c++) SL.push({ x: ox + c * (cell + 8), y: trayTop + r * (cell + 8) }); shuffle(SL); }
    const cells = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push({ r, c });
    shuffle(cells).forEach((cl, idx) => {
      const pc = document.createElement('canvas'); pc.width = pc.height = cell; pc.getContext('2d').drawImage(src, cl.c * cell, cl.r * cell, cell, cell, 0, 0, cell, cell);
      pc.className = 'gpz'; pc.style.width = pc.style.height = cell + 'px';
      const hx = bx + cl.c * cell, hy = by + cl.r * cell;                              // где кусочек должен лежать
      const slot = SL[idx % SL.length], place = () => ({ x: slot.x, y: slot.y });
      pc.dataset.hx = hx; pc.dataset.hy = hy; let p = place(); pc.style.left = p.x + 'px'; pc.style.top = p.y + 'px'; sc.layer.append(pc);
      let dx = 0, dy = 0, locked = false;
      dragify(pc, {
        start: e => { if (locked) return; const r = rel(sc, e); dx = r.x - parseFloat(pc.style.left); dy = r.y - parseFloat(pc.style.top); pc.classList.add('lift'); sfx.flip(); },
        move: e => { if (locked) return; const r = rel(sc, e); pc.style.left = (r.x - dx) + 'px'; pc.style.top = (r.y - dy) + 'px'; },
        end: () => {
          if (locked) return; pc.classList.remove('lift'); const x = parseFloat(pc.style.left), y = parseFloat(pc.style.top);
          if (Math.hypot(x - hx, y - hy) < cell * 0.62) { locked = true; pc.classList.add('ret'); pc.style.left = hx + 'px'; pc.style.top = hy + 'px'; pc.classList.add('set'); sfx.ding(); sc.burst(hx + cell / 2, hy + cell / 2); placed++; if (placed === total) setTimeout(() => { ghost.style.opacity = 1; ghost.style.filter = 'none'; sc.win(() => puzzle(toy, lv + 1), lv, 'puzzle'); }, 500); }
          else { const q = place(); pc.classList.add('ret'); pc.style.left = q.x + 'px'; pc.style.top = q.y + 'px'; sfx.boop(); setTimeout(() => pc.classList.remove('ret'), 320); }
        }
      });
    });
  }

  /* ================= МУЗЫКА ================= */
  const NOTES = [261.63, 293.66, 329.63, 349.23, 392, 440, 493.88, 523.25], KC = ['#ff5a5f', '#ff9f1c', '#ffd23f', '#3ccf6e', '#2ec4e6', '#5b7cff', '#a05cff', '#ff6fb5'];
  const MEL = [[0, 0, 4, 4, 5, 5, 4, 3, 3, 2, 2, 1, 1, 0], [2, 2, 3, 4, 4, 3, 2, 1, 0, 0, 1, 2, 2, 1, 1], [4, 2, 2, 3, 1, 1, 0, 1, 2, 3, 4, 4, 4]];
  function noise(vol, dur, hp) {
    const c = AX(); if (!c) return; const n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol; s.buffer = buf; s.connect(f); f.connect(g); g.connect(c.destination); s.start();
  }
  function music(toy, lv) {
    lv = lv || lvl('music'); const sc = scene(toy, { bg: 'party', scale: 0.34, floor: 0.3 }), pp = sc.pp; let inst = 'piano', guided = false, mi = 0, melody = [], pad = null;
    const keys = h('div', { class: 'gkeys' }); sc.layer.append(keys);
    const hit = (i, el) => {
      if (inst === 'piano') tone(NOTES[i], NOTES[i], 0.7, 'triangle', 0.3); else if (inst === 'xylo') { tone(NOTES[i] * 2, NOTES[i] * 2, 0.5, 'sine', 0.3); tone(NOTES[i] * 4, NOTES[i] * 4, 0.12, 'sine', 0.1); }
      else { if (i % 4 === 0) { tone(160, 45, 0.25, 'sine', 0.55); } else if (i % 4 === 1) { noise(0.4, 0.18, 1200); tone(220, 160, 0.1, 'triangle', 0.2); } else if (i % 4 === 2) noise(0.28, 0.07, 6000); else { tone(260, 110, 0.3, 'sine', 0.4); } }
      el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 150); pp && pp.poke();
      if (guided) { if (i === melody[mi]) { mi++; if (mi >= melody.length) { guided = false; ml.classList.remove('on'); glow(); setTimeout(() => sc.win(() => music(toy, lv + 1), lv, 'music'), 500); } else glow(); } }
    };
    const glow = () => { [...keys.children].forEach((k, i) => k.classList.toggle('want', guided && i === melody[mi])); };
    const build = () => {
      keys.innerHTML = ''; const n = inst === 'drums' ? 4 : 8; keys.className = 'gkeys ' + inst;
      for (let i = 0; i < n; i++) { const k = h('button', { class: 'gkey', style: 'background:' + KC[inst === 'drums' ? i * 2 : i], 'aria-label': 'нота' }); k.addEventListener('pointerdown', e => { e.preventDefault(); hit(i, k); }); keys.append(k); }
      glow();
    };
    const mk = (id, t) => h('button', { class: 'gtab' + (id === 'piano' ? ' on' : ''), onclick: e => { inst = id; guided = false; ml.classList.remove('on'); tabs.querySelectorAll('.gtab').forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); build(); } }, t);
    const ml = h('button', { class: 'gtab', onclick: () => { if (inst === 'drums') { inst = 'piano'; tabs.firstChild.click(); } guided = !guided; ml.classList.toggle('on', guided); if (guided) { const m = MEL[(lv - 1) % MEL.length]; melody = m.slice(0, Math.min(m.length, 4 + lv * 2)); mi = 0; } glow(); } }, '⭐ Мелодия');
    const tabs = h('div', { class: 'gtabs' }, mk('piano', '🎹'), mk('xylo', '🎼'), mk('drums', '🥁'), ml); sc.root.append(tabs);
    build(); sc.hud('');
  }

  /* ================= СОРТЕР ФИГУРОК ================= */
  function sorter(toy, lv) {
    lv = lv || lvl('sorter'); const n = Math.min(6, 3 + (lv >> 1)), sc = scene(null, { bg: 'kitchen' }); const W = sc.W(), H = sc.H();
    const names = shuffle(SHAPE_NAMES).slice(0, n), cols = shuffle(COLORS).slice(0, n), size = Math.min(110, (W - 30) / Math.min(n, 3) - 14); let done = 0;
    sc.hud('Ур. ' + lv + '  0/' + n);
    const per = Math.min(n, 3), rowsTop = Math.ceil(n / per), holes = [];
    const box = h('div', { class: 'gsortbox' }); sc.layer.append(box);
    names.forEach((nm, i) => {
      const r = Math.floor(i / per), c = i % per, cnt = Math.min(per, n - r * per), x = (W - (cnt * (size + 16) - 16)) / 2 + c * (size + 16), y = 90 + r * (size + 16);
      const hole = h('div', { class: 'ghole', style: `left:${x}px;top:${y}px;width:${size}px;height:${size}px` }, svgEl(SHAPES[nm], '#3b3550', size)); sc.layer.append(hole); holes.push({ nm, x, y, hole, ok: false, col: cols[i] });
    });
    const trayY = 90 + rowsTop * (size + 16) + 40;
    const order = shuffle(names.map((_, i) => i));
    order.forEach((i, k) => {
      const nm = names[i], col = cols[i], sh = h('div', { class: 'gshape' }, svgEl(SHAPES[nm], col, size, { stroke: 'rgba(0,0,0,.25)', 'stroke-width': 3 })); sh.style.width = sh.style.height = size + 'px';
      const slot = (W - (n * (size + 10) - 10)) / 2; const bx = n * (size + 10) <= W ? slot + k * (size + 10) : 8 + (k % 3) * (size + 10), by0 = n * (size + 10) <= W ? trayY + rnd(0, 30) : trayY + Math.floor(k / 3) * (size + 10);
      sh.dataset.hx = holes[i].x; sh.dataset.hy = holes[i].y; sh.style.left = bx + 'px'; sh.style.top = by0 + 'px'; sc.layer.append(sh);
      let dx = 0, dy = 0, locked = false;
      dragify(sh, {
        start: e => { if (locked) return; const r = rel(sc, e); dx = r.x - parseFloat(sh.style.left); dy = r.y - parseFloat(sh.style.top); sh.classList.add('lift'); sfx.flip(); },
        move: e => { if (locked) return; const r = rel(sc, e); sh.style.left = (r.x - dx) + 'px'; sh.style.top = (r.y - dy) + 'px'; },
        end: () => {
          if (locked) return; sh.classList.remove('lift'); const x = parseFloat(sh.style.left), y = parseFloat(sh.style.top), ho = holes[i];
          if (Math.hypot(x - ho.x, y - ho.y) < size * 0.6) { locked = true; sh.classList.add('ret'); sh.style.left = ho.x + 'px'; sh.style.top = ho.y + 'px'; sh.classList.add('set'); sfx.ding(); sc.burst(ho.x + size / 2, ho.y + size / 2); done++; sc.hud('Ур. ' + lv + '  ' + done + '/' + n); if (done === n) setTimeout(() => sc.win(() => sorter(toy, lv + 1), lv, 'sorter'), 500); }
          else { sh.classList.add('ret'); sh.style.left = bx + 'px'; sh.style.top = by0 + 'px'; sfx.boop(); setTimeout(() => sh.classList.remove('ret'), 320); }
        }
      });
    });
  }

  /* ================= КОРЗИНКА ================= */
  const FR = ['🍎', '🍌', '🍇', '🍓', '🍊', '🍐', '🍒', '🥕', '🍉'];
  function basket(toy, lv) {
    lv = lv || lvl('basket'); const goal = Math.min(18, 6 + 2 * lv), spd = Math.min(1.8, 1 + 0.07 * (lv - 1)), want = pick(FR), others = shuffle(FR.filter(f => f !== want)).slice(0, 3);
    const sc = scene(toy, { bg: pick(['meadow', 'sky']), scale: 0.4, floor: 0.92 }), pp = sc.pp; let n = 0, tx = 0, spawn = 0.4; const items = [];
    sc.hud('Ур. ' + lv + '  Лови ' + want + ' 0/' + goal);
    const bk = h('div', { class: 'gbasket' }, '🧺'); sc.layer.append(bk);
    const set = e => { const r = rel(sc, e); tx = clamp(r.x / sc.W() - 0.5, -0.36, 0.36); };
    sc.root.addEventListener('pointerdown', set); sc.root.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') set(e); });
    sc.loop(dt => {
      const W = sc.W(), H = sc.H(), xf = pp.xf, old = xf.x; xf.x += (tx - xf.x) * Math.min(1, dt * 7); if (Math.abs(xf.x - old) > 0.0008) xf.flip = xf.x < old;
      const tX = W / 2 + xf.x * W; bk.style.left = tX + 'px'; bk.style.top = H * 0.8 + 'px';
      spawn -= dt; if (spawn <= 0 && n < goal) { spawn = rnd(0.8, 1.3) / spd; const em = Math.random() < 0.55 ? want : pick(others), e = h('div', { class: 'gstar' }, em), s = { e, em, x: rnd(0.1, 0.9) * W, y: -30, vy: rnd(90, 150) * spd }; e.style.left = s.x + 'px'; sc.layer.append(e); items.push(s); }
      for (let i = items.length - 1; i >= 0; i--) {
        const s = items[i]; s.y += s.vy * dt; s.e.style.transform = `translate(-50%,${s.y}px)`;
        if (Math.abs(s.x - tX) < W * 0.15 && s.y > H * 0.72 && s.y < H * 0.9) { items.splice(i, 1); s.e.remove();
          if (s.em === want) { n++; sfx.ding(); pp.poke(); sc.burst(s.x, s.y); sc.hud('Ур. ' + lv + '  Лови ' + want + ' ' + n + '/' + goal); if (n % 3 === 0) sc.say(); if (n >= goal) { sc.win(() => basket(toy, lv + 1), lv, 'basket'); return; } }
          else { sfx.boop(); sc.burst(s.x, s.y, ['💨']); } }
        else if (s.y > H + 40) { items.splice(i, 1); s.e.remove(); }
      }
    });
  }

  /* ================= СЧЁТ ================= */
  const NUMW = ['', 'Один', 'Два', 'Три', 'Четыре', 'Пять', 'Шесть', 'Семь', 'Восемь', 'Девять', 'Десять'];
  function count(toy, lv) {
    lv = lv || lvl('count'); const maxN = Math.min(10, 2 + lv * 2), rounds = 6; let r = 0;
    const sc = scene(toy, { bg: 'kitchen', scale: 0.3, floor: 0.26 }), pp = sc.pp, W = sc.W(), H = sc.H();
    const field = h('div', { class: 'gcount' }), opts = h('div', { class: 'gopts' }); sc.layer.append(field, opts);
    const next = () => {
      if (!sc.alive()) return; field.innerHTML = opts.innerHTML = ''; sc.hud('Ур. ' + lv + '  ' + (r + 1) + '/' + rounds);
      const n = 1 + Math.floor(Math.random() * maxN), em = pick(EMO_C); sc.hud('Ур. ' + lv + '  ' + (r + 1) + '/' + rounds);
      for (let i = 0; i < n; i++) { const e = h('span', { class: 'gcem' }, em); e.style.transform = `rotate(${rnd(-14, 14)}deg)`; field.append(e); }
      const set = new Set([n]); while (set.size < 3) { const v = clamp(n + pick([-2, -1, 1, 2]), 1, Math.max(3, maxN)); set.add(v); }
      shuffle([...set]).forEach(v => { const b = h('button', { class: 'gnum', onclick: () => {
        if (v === n) { sfx.ding(); sc.burst(W / 2, H * 0.4); b.classList.add('ok'); pp && pp.poke(); try { speak({ t: NUMW[n] + '!', lang: 'ru' }, toy, pp, null); } catch (e) { } r++; opts.querySelectorAll('button').forEach(x => x.disabled = true); setTimeout(() => { if (r >= rounds) sc.win(() => count(toy, lv + 1), lv, 'count'); else next(); }, 1300); }
        else { sfx.boop(); b.classList.add('no'); setTimeout(() => b.classList.remove('no'), 400); } } }, v); opts.append(b); });
    };
    next();
  }
  const EMO_C = ['🍎', '🐥', '⭐', '🍓', '🚗', '🐟', '🎈', '🍪', '🦋'];

  Games.register({ id: 'draw', icon: '🎨', name: 'Рисуй и раскрашивай', one: false }, draw);
  Games.register({ id: 'puzzle', icon: '🧩', name: 'Пазл с игрушкой', one: true }, puzzle);
  Games.register({ id: 'music', icon: '🎹', name: 'Музыка', one: true }, music);
  Games.register({ id: 'sorter', icon: '🔷', name: 'Фигурки по местам', one: false }, sorter);
  Games.register({ id: 'basket', icon: '🧺', name: 'Лови в корзинку', one: true }, basket);
  Games.register({ id: 'count', icon: '🔢', name: 'Посчитай', one: true }, count);
})();
