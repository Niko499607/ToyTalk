'use strict';
/* sand.js — настоящий песок: каждая песчинка падает и осыпается (клеточный автомат).
   Две игры: «Насыпь песок» (льём песок в банку из ведёрка) и «Грузовики с песком» (картинка из песка, грузовики забирают слои). */
(() => {
  const K = Games.kit, { scene, sfx, tone, rnd, pick, shuffle, sleep, lvl } = K;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hex = s => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
  const raf = () => new Promise(r => requestAnimationFrame(r));

  /* ---------- движок песка ---------- */
  class Sand {
    constructor(w, h) { this.w = w; this.h = h; this.c = new Uint8Array(w * h); this.s = new Uint8Array(w * h); this.fr = 0; this.mv = 0; this.img = null; this.cv = document.createElement('canvas'); this.cv.width = w; this.cv.height = h; this.x = this.cv.getContext('2d'); }
    put(x, y, v) { const i = y * this.w + x; this.c[i] = v; this.s[i] = (Math.random() * 255) | 0; }
    step() {
      const { w, h, c, s } = this; let mv = 0; this.fr++;
      for (let y = h - 2; y >= 0; y--) {
        const lr = (this.fr + y) & 1;
        for (let k = 0; k < w; k++) {
          const x = lr ? w - 1 - k : k, i = y * w + x, v = c[i];
          if (v === 0 || v === 255) continue;
          const b = i + w;
          if (c[b] === 0) { c[b] = v; s[b] = s[i]; c[i] = 0; mv++; continue; }
          const l = x > 0 && c[b - 1] === 0 && c[i - 1] === 0, r = x < w - 1 && c[b + 1] === 0 && c[i + 1] === 0;
          if (l || r) { const t = (l && r) ? (Math.random() < 0.5 ? -1 : 1) : (l ? -1 : 1); c[b + t] = v; s[b + t] = s[i]; c[i] = 0; mv++; }
        }
      }
      this.mv = mv; return mv;
    }
    render(pal) {
      const { w, h, c, s } = this; if (!this.img) this.img = this.x.createImageData(w, h); const d = this.img.data;
      for (let i = 0, j = 0; i < c.length; i++, j += 4) {
        const v = c[i];
        if (v === 0 || v === 255) { d[j + 3] = 0; continue; }
        const p = pal[v - 1], k = 0.86 + 0.26 * s[i] / 255; d[j] = Math.min(255, p[0] * k); d[j + 1] = Math.min(255, p[1] * k); d[j + 2] = Math.min(255, p[2] * k); d[j + 3] = 255;
      }
      this.x.putImageData(this.img, 0, 0); return this.cv;
    }
  }

  /* ================= 1. НАСЫПЬ ПЕСОК: льём из ведёрка в банку ================= */
  // банки: открытая сверху линия стекла (рисуется как ломаная, заливка замыкает горлышко)
  const JARS = [
    { n: 'кружка', d: 'M 18 18 L 24 90 Q 25 96 32 96 L 68 96 Q 75 96 76 90 L 82 18', top: 22 },
    { n: 'банка', d: 'M 36 4 L 36 18 Q 14 24 14 44 L 14 88 Q 14 96 22 96 L 78 96 Q 86 96 86 88 L 86 44 Q 86 24 64 18 L 64 4', top: 30 },
    { n: 'колба', d: 'M 40 4 L 40 30 Q 8 46 8 70 Q 8 96 50 96 Q 92 96 92 70 Q 92 46 60 30 L 60 4', top: 40 },
    { n: 'бутылка', d: 'M 42 2 L 42 30 Q 22 40 22 58 L 22 90 Q 22 98 30 98 L 70 98 Q 78 98 78 90 L 78 58 Q 78 40 58 30 L 58 2', top: 40 },
    { n: 'сердечко', d: 'M 43 26 C 38 10 8 10 6 36 C 4 60 38 80 50 97 C 62 80 96 60 94 36 C 92 10 62 10 57 26', top: 30 }
  ];
  const SANDC = [['#f0c96a', 'жёлтый'], ['#ee6a5a', 'красный'], ['#4fa6f0', 'синий'], ['#6cc76a', 'зелёный'], ['#b57bea', 'фиолетовый'], ['#ff8fb8', 'розовый']];
  const SANDP = SANDC.map(c => hex(c[0]));

  function sandpour(toy, lv) {
    lv = lv || lvl('sandfill'); const J = JARS[(lv - 1) % JARS.length];
    const sc = scene(null, { bg: pick(['kitchen', 'candy', 'sky']) }); const W = sc.W(), H = sc.H();
    const cell = Math.max(3, Math.round(W / 100)), gw = Math.ceil(W / cell), gh = Math.ceil(H / cell), G = new Sand(gw, gh);
    const tableY = Math.floor(gh * 0.93); for (let y = tableY; y < gh; y++) for (let x = 0; x < gw; x++) G.c[y * gw + x] = 255;
    const S = Math.min(W * 0.8, H * 0.56), jx = (W - S) / 2, jy = tableY * cell - S;
    // маски банки: стекло (стенки) и внутренность
    const mk = () => { const c = document.createElement('canvas'); c.width = gw; c.height = gh; return c; };
    const mf = mk(), ms = mk(), path = new Path2D(J.d), k = S / cell / 100;
    for (const [cv, fill] of [[mf, true], [ms, false]]) { const x = cv.getContext('2d'); x.setTransform(k, 0, 0, k, jx / cell, jy / cell); if (fill) x.fill(path); else { x.lineWidth = 2.6 / k; x.lineJoin = 'round'; x.stroke(path); } }
    const fd = mf.getContext('2d').getImageData(0, 0, gw, gh).data, sd = ms.getContext('2d').getImageData(0, 0, gw, gh).data; let cap = 0; const inside = new Uint8Array(gw * gh), capTop = Math.floor((jy + S * J.top / 100) / cell);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const i = y * gw + x; if (sd[i * 4 + 3] > 90) { if (y < tableY) G.c[i] = 255; } else if (fd[i * 4 + 3] > 90) { inside[i] = 1; if (y >= capTop) cap++; } }
    // слои: стекло и блеск рисуем гладко поверх песка
    const glass = h('canvas', { class: 'gcv' }), sandCv = h('canvas', { class: 'gcv' }), fx = h('canvas', { class: 'gcv' }); [glass, sandCv, fx].forEach(c => { c.width = W; c.height = H; });
    sc.layer.append(sandCv, glass, fx); const sx = sandCv.getContext('2d'), gx = glass.getContext('2d'), fxx = fx.getContext('2d'); sx.imageSmoothingEnabled = false;
    gx.save(); gx.translate(jx, jy); gx.scale(S / 100, S / 100); gx.fillStyle = 'rgba(255,255,255,.22)'; gx.fill(path);
    gx.lineJoin = 'round'; gx.lineCap = 'round'; gx.lineWidth = 3.2; gx.strokeStyle = 'rgba(255,255,255,.92)'; gx.stroke(path); gx.lineWidth = 1.2; gx.strokeStyle = 'rgba(120,170,200,.55)'; gx.stroke(path);
    gx.beginPath(); gx.moveTo(20, 45); gx.lineTo(20, 80); gx.lineWidth = 3; gx.strokeStyle = 'rgba(255,255,255,.55)'; gx.stroke(); gx.restore();
    gx.fillStyle = '#c8a070'; gx.fillRect(0, tableY * cell, W, H - tableY * cell); gx.fillStyle = 'rgba(0,0,0,.12)'; gx.fillRect(0, tableY * cell, W, 5);
    // ведёрко и палитра
    let col = 0, pouring = false, bx = W / 2, bt = 0; const by = H * 0.1;
    const bucket = h('div', { class: 'gpail' }); bucket.innerHTML = '<svg viewBox="0 0 100 90"><path d="M12 14h76l-9 68H21z" fill="#ff7a5c" stroke="#c4472d" stroke-width="4" stroke-linejoin="round"/><rect x="8" y="8" width="84" height="12" rx="6" fill="#ffb09e" stroke="#c4472d" stroke-width="3"/><path d="M26 14q24-34 48 0" fill="none" stroke="#c4472d" stroke-width="5" stroke-linecap="round"/></svg>';
    const sandTop = h('div', { class: 'gpail-s' }); bucket.append(sandTop); sc.layer.append(bucket);
    const pal = h('div', { class: 'gsandpal' }); const setCol = i => { col = i; [...pal.children].forEach((b, j) => b.classList.toggle('on', j === i)); sandTop.style.background = SANDC[i][0]; sfx.boop(); };
    SANDC.forEach((c, i) => { const b = h('button', { class: 'gsandc', 'aria-label': c[1] }); b.style.background = c[0]; b.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); setCol(i); }); pal.append(b); }); sc.layer.append(pal); setCol(0);
    const cap2 = h('div', { class: 'gcap' }, 'Нажми и лей песок в ' + (J.n === 'кружка' ? 'кружку' : J.n === 'банка' ? 'банку' : J.n === 'колба' ? 'колбу' : J.n === 'бутылка' ? 'бутылку' : 'сердечко')); sc.layer.append(cap2);
    const P = []; let done = false, snd = 0; sc.hud('Ур. ' + lv + '  ⏳ 0%');
    const pos = e => { const r = sc.root.getBoundingClientRect(); bx = clamp(e.clientX - r.left, 24, W - 24); };
    fx.addEventListener('pointerdown', e => { e.preventDefault(); fx.setPointerCapture(e.pointerId); pouring = !done; pos(e); cap2.style.opacity = 0; });
    fx.addEventListener('pointermove', e => { if (pouring) pos(e); else if (e.buttons) pos(e); });
    ['pointerup', 'pointercancel'].forEach(ev => fx.addEventListener(ev, () => { pouring = false; }));
    let chk = 0;
    sc.loop(dt => {
      bt += ((pouring ? 1 : 0) - bt) * Math.min(1, dt * 9);
      bucket.style.transform = `translate(${bx}px,${by}px) translate(-50%,-30%) rotate(${-bt * 42}deg)`;
      if (pouring && !done) {
        for (let n = 0; n < 8 && P.length < 900; n++) P.push({ x: bx - 30 * bt + rnd(-2.5, 2.5), y: by + 30 + bt * 10, vx: rnd(-14, 14) - 30 * bt, vy: rnd(120, 190), c: col + 1 });
        if (performance.now() - snd > 120) { snd = performance.now(); tone(380 + Math.random() * 120, 300, 0.07, 'sine', 0.035); }
      }
      for (let i = P.length - 1; i >= 0; i--) {
        const p = P[i]; p.vy += 1100 * dt; const dx = p.vx * dt, dy = p.vy * dt, st = Math.max(1, Math.ceil(Math.abs(dy) / (cell * 0.7))); let hit = false;
        for (let q = 0; q < st; q++) {
          const nx = p.x + dx / st, ny = p.y + dy / st, gxx = Math.floor(nx / cell), gyy = Math.floor(ny / cell);
          if (gxx < 0 || gxx >= gw || gyy >= gh) { P.splice(i, 1); hit = true; break; }
          if (gyy >= 0 && G.c[gyy * gw + gxx] !== 0) {
            let yy = Math.floor(p.y / cell), xx = Math.floor(p.x / cell); yy = clamp(yy, 0, gh - 1); xx = clamp(xx, 0, gw - 1);
            while (yy > 0 && G.c[yy * gw + xx] !== 0) yy--;
            if (G.c[yy * gw + xx] === 0) G.put(xx, yy, p.c); P.splice(i, 1); hit = true; break;
          }
          p.x = nx; p.y = ny;
        }
      }
      let m = 0; for (let s2 = 0; s2 < 2; s2++) m += G.step();
      sx.clearRect(0, 0, W, H); sx.drawImage(G.render(SANDP), 0, 0, W, H);
      fxx.clearRect(0, 0, W, H); for (const p of P) { fxx.fillStyle = SANDC[p.c - 1][0]; fxx.fillRect(p.x - 1.5, p.y - 3, 3, 6); }
      if (++chk % 20 === 0 && !done) {
        let n = 0; for (let i = 0; i < inside.length; i++) if (inside[i] && G.c[i] !== 0 && ((i / gw) | 0) >= capTop) n++;
        const pc = Math.min(100, Math.round(n / cap * 100)); sc.hud('Ур. ' + lv + '  ⏳ ' + pc + '%');
        if (pc >= 92 && m < 8) { done = true; pouring = false; bucket.style.transition = 'transform .6s'; sc.burst(W / 2, jy + S * 0.4, ['✨', '⭐', '💖']); sfx.win(); setTimeout(() => sc.win(() => sandpour(null, lv + 1), lv, 'sandfill'), 700); }
      }
    });
  }

  /* ================= 2. ГРУЗОВИКИ С ПЕСКОМ ================= */
  const TCOL = ['#e8504f', '#f59a3b', '#f2c230', '#4cb85a', '#3f9bea', '#a46be0', '#8a5a34', '#f4efe4', '#8fd3ff', '#ff8fb8'], TNAME = ['красный', 'оранжевый', 'жёлтый', 'зелёный', 'синий', 'фиолетовый', 'коричневый', 'белый', 'голубой', 'розовый'];
  const [R, O, Y, Gr, B, V, Br, Wh, Lb, Pk] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const inE = (u, v, cx, cy, rx, ry) => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 < 1;
  const MOTIFS = [
    (u, v) => { const d = Math.hypot((u - 0.5) * 1.5, v - 1.08) / 0.15; if (d < 1) return R; const i = Math.floor(d) - 1; return i < 5 ? [Y, Gr, B, V, R][i] : Lb; },                                      // радуга
    (u, v) => { if (inE(u, v, 0.78, 0.26, 0.13, 0.11)) return inE(u, v, 0.78, 0.26, 0.08, 0.065) ? Y : O; if (inE(u, v, 0.24, 0.2, 0.16, 0.07) || inE(u, v, 0.33, 0.15, 0.09, 0.06)) return Wh; if (v > 0.9) return Br; if (v > 0.74 + 0.07 * Math.sin(u * 5 + 2)) return Gr; if (v > 0.56 + 0.1 * Math.sin(u * 6)) return Gr === 3 ? Y : Gr; return Lb; },   // холмы и солнце
    (u, v) => { if (v > 0.88) return Y; if (inE(u, v, 0.34, 0.4, 0.16, 0.09) || (u > 0.5 && u < 0.58 && Math.abs(v - 0.4) < (u - 0.5) * 1.6 + 0.0)) return O; if (inE(u, v, 0.68, 0.62, 0.12, 0.07)) return Pk; if ((Math.abs(u - 0.13) < 0.022 || Math.abs(u - 0.9) < 0.022) && v > 0.52) return Gr; if (inE(u, v, 0.55, 0.18, 0.035, 0.035) || inE(u, v, 0.62, 0.1, 0.025, 0.025)) return Wh; return B; },   // море и рыбки
    (u, v) => { if (v > 0.9) return Br; for (const [cx, cy, col] of [[0.2, 0.4, R], [0.5, 0.32, Y], [0.8, 0.44, Pk]]) { if (inE(u, v, cx, cy, 0.1, 0.1 * 0.62)) return Math.hypot(u - cx, (v - cy) * 1.6) < 0.035 ? Br : col; if (Math.abs(u - cx) < 0.014 && v > cy && v < 0.76) return Gr; } if (v > 0.74) return Gr; return Lb; }   // цветочки
  ];
  const truckSvg = c => `<svg viewBox="0 0 120 70"><rect x="4" y="10" width="68" height="38" rx="5" fill="#f4f0ea" stroke="#bdb5a8" stroke-width="2"/><rect class="tl" x="7" y="13" width="62" height="32" rx="3" fill="${c}"/><path d="M74 20h22l16 16v14H74z" fill="${c}" stroke="#8a8478" stroke-width="2"/><path d="M80 25h14l9 10H80z" fill="#d7efff"/><circle cx="28" cy="54" r="10" fill="#333"/><circle cx="28" cy="54" r="4" fill="#bbb"/><circle cx="92" cy="54" r="10" fill="#333"/><circle cx="92" cy="54" r="4" fill="#bbb"/></svg>`;

  function sandtrucks(toy, lv) {
    lv = lv || lvl('sandtrucks'); const mot = (lv - 1) % MOTIFS.length, sc = scene(null, { bg: 'kitchen' }), W = sc.W(), H = sc.H();
    const cols = 40, pw = Math.floor(W * 0.68), cs = pw / cols, ph = Math.floor(H * 0.38 / cs) * cs, rows = Math.round(ph / cs), px = Math.round(W * 0.05), py = Math.round(H * 0.13);
    const G = new Sand(cols, rows), f = MOTIFS[mot];
    // картинка из песка; на высоких уровнях добавляем «сюрпризы» — кармашки другого цвета внутри слоёв
    const used = new Set(); for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const c = f((x + 0.5) / cols, (y + 0.5) / rows); G.put(x, y, c + 1); used.add(c); }
    const set = [...used]; for (let b = 0; b < Math.min(5, lv - 2); b++) { const bx = rnd(4, cols - 4) | 0, by = rnd(rows * 0.3, rows - 5) | 0, r = rnd(2.5, 4.5), cc = pick(set); for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (Math.hypot(x - bx, (y - by) * 1.3) < r) G.put(x, y, cc + 1); }
    const order = [...used].sort((a, b) => a - b), PAL = TCOL.map(hex); let total = 0; G.c.forEach(v => { if (v) total++; });
    const bg = h('canvas', { class: 'gcv' }), cv = h('canvas', { class: 'gcv' }); bg.width = cv.width = W; bg.height = cv.height = H; sc.layer.append(bg, cv);
    const b = bg.getContext('2d'), c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
    // парковка слева, дорога по низу вправо, затем вверх вдоль песочницы и за экран
    const ty = H * 0.88, rx = Math.min(W * 0.9, px + pw + (W - px - pw) * 0.55), bayY = py + ph * 0.55, rw = Math.max(34, W * 0.1);
    const nc = order.length, perRow = nc > 3 ? 3 : nc, nrow = Math.ceil(nc / perRow), tw = Math.min(104, (rx - W * 0.06) / (perRow + 0.15)), lotTop = py + ph + 46, lotBot = ty - rw * 0.62;
    b.fillStyle = '#9a9aa6'; b.beginPath(); b.roundRect ? b.roundRect(W * 0.03, lotTop - 8, rx - W * 0.03 + rw * 0.5, lotBot - lotTop + 8, 14) : b.rect(W * 0.03, lotTop - 8, rx - W * 0.03, lotBot - lotTop + 8); b.fill();
    b.strokeStyle = 'rgba(255,255,255,.55)'; b.lineWidth = 3; for (let i = 0; i <= perRow; i++) { const x = W * 0.05 + i * (rx - W * 0.1 - rw * 0.5) / perRow; b.beginPath(); b.moveTo(x, lotTop); b.lineTo(x, lotBot - 4); b.stroke(); }
    b.lineCap = 'butt'; b.strokeStyle = '#6d6d78'; b.lineWidth = rw; b.beginPath(); b.moveTo(0, ty); b.lineTo(rx, ty); b.lineTo(rx, -10); b.stroke();
    b.strokeStyle = '#f7f0c8'; b.lineWidth = 3; b.setLineDash([14, 12]); b.beginPath(); b.moveTo(0, ty); b.lineTo(rx, ty); b.lineTo(rx, -10); b.stroke(); b.setLineDash([]);
    b.fillStyle = '#b9824f'; b.fillRect(px - 10, py - 10, pw + 20, ph + 20); b.fillStyle = '#e9f6ff'; b.fillRect(px - 4, py - 4, pw + 8, ph + 8);
    const trucks = [], lenOf = s => Math.hypot(s[2] - s[0], s[3] - s[1]);
    const mkAt = segs => d => { let a = d; for (const s of segs) { const L = lenOf(s); if (a <= L) { const t = L ? a / L : 0; return { x: s[0] + (s[2] - s[0]) * t, y: s[1] + (s[3] - s[1]) * t, vert: s[0] === s[2] }; } a -= L; } const s = segs[segs.length - 1]; return { x: s[2], y: s[3], vert: true }; };
    const fly = []; let busy = 0, left = total; sc.hud('Ур. ' + lv + '  🚚 ' + Math.round((1 - left / total) * 100) + '%');
    const exposed = (i, v) => { const x = i % cols, y = (i / cols) | 0; return G.c[i] === v && (y === 0 || G.c[i - cols] === 0 || (x > 0 && G.c[i - 1] === 0) || (x < cols - 1 && G.c[i + 1] === 0)); };
    const countExp = () => { const n = new Array(10).fill(0); for (let i = 0; i < G.c.length; i++) { const v = G.c[i]; if (v && v !== 255 && exposed(i, v)) n[v - 1]++; } return n; };
    const hint = () => { const n = countExp(); trucks.forEach(t => { t.classList.toggle('pulse', !t._away && n[t._c] > 0 && !busy); t._has = n[t._c]; }); };
    const draw = () => {
      c.clearRect(0, 0, W, H); c.drawImage(G.render(PAL), px, py, pw, ph);
      for (const q of fly) { c.fillStyle = TCOL[q.c]; c.fillRect(q.x - 2, q.y - 2, 4, 4); }
    };
    const place = (t, x, y, vert) => { t.style.transform = `translate(${x - tw / 2}px,${y - tw * 0.58}px) rotate(${vert ? -6 : 0}deg)`; };
    order.forEach((col, i) => {
      const t = h('div', { class: 'gtruck' }); t.innerHTML = truckSvg(TCOL[col]); t.style.width = tw + 'px'; t.style.left = t.style.top = '0'; t._c = col;
      const rr = Math.floor(i / perRow), cc = i % perRow, inRow = Math.min(perRow, nc - rr * perRow), x0 = W * 0.05 + (cc + 0.5) * (rx - W * 0.1 - rw * 0.5) / perRow + (perRow - inRow) * 0 , y0 = lotTop + (rr + 0.55) * ((lotBot - lotTop) / nrow);
      t._home = { x: x0, y: y0 }; t._segs = [[x0, y0, x0, ty], [x0, ty, rx, ty], [rx, ty, rx, bayY], [rx, bayY, rx, -H * 0.15]]; t._at = mkAt(t._segs); t._L = t._segs.map(lenOf);
      place(t, x0, y0, false); t.querySelector('.tl').style.opacity = 0.25; sc.layer.append(t); trucks.push(t);
      t.addEventListener('pointerdown', e => { e.preventDefault(); go(t); });
    });
    const go = async t => {
      if (busy || t._away) return;
      if (!t._has) { sfx.boop(); t.classList.remove('wig'); void t.offsetWidth; t.classList.add('wig'); return; }       // сверху этого цвета пока нет — подожди
      busy = 1; t.classList.remove('pulse'); t.style.zIndex = 5; const tl = t.querySelector('.tl'); tone(110, 80, 0.5, 'sawtooth', 0.05); sfx.whoosh();
      const at = t._at, total_len = t._L.reduce((p, q) => p + q, 0), dStart = 0, bayD = t._L[0] + t._L[1] + t._L[2], v1 = W * 0.55;
      const drive = (from, to, spd) => new Promise(res => { const t0 = performance.now(), dur = Math.max(60, Math.abs(to - from) / spd * 1000); const stp = () => { if (!sc.alive()) return res(); const q = Math.min(1, (performance.now() - t0) / dur), e = q * q * (3 - 2 * q), p = at(from + (to - from) * e); place(t, p.x, p.y, p.vert); if (q >= 1) res(); else requestAnimationFrame(stp); }; stp(); });
      await drive(dStart, bayD, v1); tl.style.opacity = 0.25; let taken = 0; const bed = at(bayD);
      for (; ;) {
        if (!sc.alive()) return;
        let n = 0; const lim = Math.max(8, total / 45);
        for (let i = 0; i < G.c.length && n < lim; i++) if (G.c[i] === t._c + 1 && exposed(i, t._c + 1)) { const x = i % cols, y = (i / cols) | 0; G.c[i] = 0; n++; taken++; left--; fly.push({ x: px + (x + 0.5) * cs, y: py + (y + 0.5) * cs, sx: px + (x + 0.5) * cs, sy: py + (y + 0.5) * cs, tx: bed.x - tw * 0.32 + rnd(-8, 8), ty: bed.y - tw * 0.1 + rnd(-3, 3), t: 0, c: t._c }); }
        G.step(); G.step();
        for (let j = fly.length - 1; j >= 0; j--) { const q = fly[j]; q.t += 0.07; const e = Math.min(1, q.t); q.x = q.sx + (q.tx - q.sx) * e; q.y = q.sy + (q.ty - q.sy) * e - Math.sin(e * Math.PI) * 46; if (q.t >= 1) { fly.splice(j, 1); tl.style.opacity = Math.min(1, 0.25 + taken / 140); } }
        if (taken % 9 === 0 && n) tone(520 + rnd(0, 200), 340, 0.04, 'sine', 0.035);
        draw(); sc.hud('Ур. ' + lv + '  🚚 ' + Math.round((1 - left / total) * 100) + '%');
        if (!n && !fly.length && !G.mv) break; await raf();
      }
      tl.style.opacity = 1; sfx.ding(); await sleep(250); tone(100, 80, 0.7, 'sawtooth', 0.05);
      await drive(bayD, total_len, v1 * 1.1); t._away = 1; t.style.opacity = 0; place(t, t._home.x, t._home.y, false); tl.style.opacity = 0.25;
      await sleep(500); if (!sc.alive()) return; t._away = 0; t.style.zIndex = ''; t.style.opacity = 1; busy = 0;
      if (left <= 0 || !G.c.some(v => v && v !== 255)) { sc.burst(W / 2, H * 0.3, ['✨', '🚚', '💖']); trucks.forEach(x => x.classList.remove('pulse')); return sc.win(() => sandtrucks(null, lv + 1), lv, 'sandtrucks'); }
      hint();
    };
    draw(); hint();
    sc.loop(() => { if (!busy) { if (G.step()) draw(); if (G.fr % 30 === 0) hint(); } });
    const cp = h('div', { class: 'gcap' }, 'Какой грузовик поедет первым?'); cp.style.cssText = 'top:' + (py + ph + 8) + 'px;bottom:auto;font-size:19px'; sc.layer.append(cp);
  }

  Games.register({ id: 'sandfill', icon: '⏳', name: 'Насыпь песок', one: false }, sandpour);
  Games.register({ id: 'sandtrucks', icon: '🚚', name: 'Грузовики с песком', one: false }, sandtrucks);
  Games.sand = { Sand, sandpour, sandtrucks };
})();
