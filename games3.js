'use strict';
/* games3.js — мини-игры (2/3): песок, грузовики, животные, цвета, огоньки. Для 3 лет, без проигрышей. */
(() => {
  const K = Games.kit, { scene, sfx, tone, rnd, pick, shuffle, sleep, lvl, dragify, rel } = K;
  const { SHAPES, SHAPE_NAMES } = Games.shapes;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const say = (toy, pp, t, cb) => { try { speak({ t, lang: 'ru' }, toy, pp, cb); } catch (e) { cb && cb(); } };

  const sayT = (toy, pp, t, ms) => new Promise(res => { let d = false; const f = () => { if (!d) { d = true; res(); } }; say(toy, pp, t, f); setTimeout(f, ms || 3500); });

  /* ================= ПЕСОК: заполни фигуру ================= */
  const SAND = ['#e8c36a', '#f08a5d', '#5aa7f0', '#7bc96f', '#c58af0', '#ff7fae', '#4fd0c8'];
  function sandfill(toy, lv) {
    lv = lv || lvl('sandfill'); const keys = Object.keys(SHAPES), key = keys[(lv - 1) % keys.length], col = SAND[(lv - 1) % SAND.length];
    const sc = scene(null, { bg: pick(['kitchen', 'candy', 'sky']) }); const W = sc.W(), H = sc.H(), S = Math.min(W * 0.84, H * 0.52), ox = (W - S) / 2, oy = H * 0.16, k = S / 100;
    const bgc = h('canvas', { class: 'gcv' }), cv = h('canvas', { class: 'gcv' }); bgc.width = cv.width = W; bgc.height = cv.height = H; sc.layer.append(bgc, cv);
    const path = new Path2D(SHAPES[key]), b = bgc.getContext('2d'), c = cv.getContext('2d');
    b.save(); b.translate(ox, oy); b.scale(k, k); b.fillStyle = 'rgba(80,60,40,.16)'; b.fill(path); b.lineWidth = 2.5; b.setLineDash([5, 4]); b.strokeStyle = 'rgba(255,255,255,.95)'; b.stroke(path); b.restore();
    const pts = []; const t = document.createElement('canvas').getContext('2d'); for (let u = 2; u < 100; u += 4) for (let v = 2; v < 100; v += 4) if (t.isPointInPath(path, u, v)) pts.push({ x: ox + u * k, y: oy + v * k, d: false }); let got = 0;
    const R = Math.max(20, S * 0.085); let last = null, done = false, snd = 0;
    sc.hud('Ур. ' + lv + '  ⏳ 0%');
    const grains = (x, y) => {
      c.save(); c.translate(ox, oy); c.scale(k, k); c.clip(path); c.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < 26; i++) { const a = rnd(0, 6.28), d = Math.sqrt(Math.random()) * R; c.fillStyle = `hsl(${hue(col)},${rnd(55, 80)}%,${rnd(48, 68)}%)`; c.beginPath(); c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, rnd(1.6, 3.4), 0, 7); c.fill(); }
      c.restore();
      for (const p of pts) if (!p.d && Math.hypot(p.x - x, p.y - y) < R * 0.95) { p.d = true; got++; }
    };
    const hue = hx => { const r = parseInt(hx.slice(1, 3), 16) / 255, g = parseInt(hx.slice(3, 5), 16) / 255, bl = parseInt(hx.slice(5, 7), 16) / 255, mx = Math.max(r, g, bl), mn = Math.min(r, g, bl), d = mx - mn; if (!d) return 0; let hh = mx === r ? ((g - bl) / d) % 6 : mx === g ? (bl - r) / d + 2 : (r - g) / d + 4; return Math.round((hh * 60 + 360) % 360); };
    const move = e => {
      if (done) return; const p = rel(sc, e); const a = last || p, n = Math.max(1, Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) / (R * 0.5)));
      for (let i = 1; i <= n; i++) grains(a.x + (p.x - a.x) * i / n, a.y + (p.y - a.y) * i / n); last = p;
      if (performance.now() - snd > 90) { snd = performance.now(); sfx.rub(); }
      const pct = Math.round(got / pts.length * 100); sc.hud('Ур. ' + lv + '  ⏳ ' + Math.min(100, pct) + '%');
      if (got >= pts.length * 0.9) { done = true; c.save(); c.translate(ox, oy); c.scale(k, k); c.fillStyle = col; c.globalAlpha = 1; c.fill(path); c.restore(); sc.burst(W / 2, H * 0.4, ['✨', '⭐', '💖']); sfx.win(); setTimeout(() => sc.win(() => sandfill(null, lv + 1), lv, 'sandfill'), 700); }
    };
    cv.addEventListener('pointerdown', e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); last = null; move(e); });
    cv.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') move(e); });
    cv.addEventListener('pointerup', () => { last = null; });
    const nm = h('div', { class: 'gcap' }, 'Насыпь песок в фигуру'); sc.layer.append(nm);
  }

  /* ================= ГРУЗОВИКИ ЗАБИРАЮТ ПЕСОК ================= */
  const TC = [['#e8504f', 'красный'], ['#f2c230', 'жёлтый'], ['#3f9bea', 'синий'], ['#4cb85a', 'зелёный'], ['#a46be0', 'фиолетовый']];
  const truckSvg = c => `<svg viewBox="0 0 120 70"><rect x="4" y="10" width="68" height="38" rx="5" fill="#f4f0ea" stroke="#bdb5a8" stroke-width="2"/><rect class="tl" x="7" y="13" width="62" height="32" rx="3" fill="${c}"/><path d="M74 20h22l16 16v14H74z" fill="${c}" stroke="#8a8478" stroke-width="2"/><path d="M80 25h14l9 10H80z" fill="#d7efff"/><circle cx="28" cy="54" r="10" fill="#333"/><circle cx="28" cy="54" r="4" fill="#bbb"/><circle cx="92" cy="54" r="10" fill="#333"/><circle cx="92" cy="54" r="4" fill="#bbb"/></svg>`;
  function sandtrucks(toy, lv) {
    lv = lv || lvl('sandtrucks'); const nc = Math.min(5, 2 + Math.floor((lv + 1) / 2)), cols = TC.slice(0, nc);
    const sc = scene(null, { bg: 'kitchen' }); const W = sc.W(), H = sc.H(), cs = Math.max(7, Math.floor(W / 40)), pw = Math.floor(W * 0.86 / cs) * cs, ph = Math.floor(H * 0.38 / cs) * cs, px = (W - pw) / 2, py = H * 0.13;
    const cv = h('canvas', { class: 'gcv' }); cv.width = W; cv.height = H; sc.layer.append(cv); const c = cv.getContext('2d');
    const cx = Math.floor(pw / cs), cy = Math.floor(ph / cs);
    // регионы: каждый цвет — несколько кусочков, чтобы получилась «картинка»
    const cells = []; for (let y = 0; y < cy; y++) for (let x = 0; x < cx; x++) { const wv = Math.sin(x * 0.3) * 0.09 + Math.sin(x * 0.11 + 1) * 0.07; let ci = Math.min(nc - 1, Math.max(0, Math.floor((y / cy + wv) * nc))); if (Math.hypot((x - cx * 0.72) * 1, (y - cy * 0.3) * 1.2) < cy * 0.2) ci = (ci + 1) % nc; cells.push({ x: px + x * cs + cs / 2 + rnd(-1.5, 1.5), y: py + y * cs + cs / 2 + rnd(-1.5, 1.5), c: ci, a: true, s: rnd(cs * 0.34, cs * 0.52), l: rnd(-10, 10) }); }
    const fly = []; let trucks = [], cur = null, left = nc; sc.hud('Ур. ' + lv + '  🚚 0/' + nc);
    const tw = Math.min(110, W / (nc + 0.6)), ty = H * 0.78;
    cols.forEach((cc, i) => { const t = h('div', { class: 'gtruck' }); t.innerHTML = truckSvg(cc[0]); t.style.width = tw + 'px'; const tx = W * (i + 0.5) / nc - tw / 2; t.style.left = tx + 'px'; t.style.top = ty + 'px'; t._home = tx; t._i = i; t.classList.add('pulse'); sc.layer.append(t); trucks.push(t); t.addEventListener('pointerdown', e => { e.preventDefault(); go(t); }); });
    const draw = () => {
      c.clearRect(0, 0, W, H); c.fillStyle = 'rgba(120,90,50,.18)'; c.fillRect(px - 8, py - 8, pw + 16, ph + 16);
      for (const q of cells) if (q.a) { const hx = cols[q.c][0]; c.fillStyle = hx; c.globalAlpha = 1; c.beginPath(); c.arc(q.x, q.y, q.s, 0, 7); c.fill(); c.fillStyle = 'rgba(255,255,255,' + (0.2 + q.l / 100) + ')'; c.beginPath(); c.arc(q.x - 1, q.y - 1, q.s * 0.45, 0, 7); c.fill(); }
      for (const f of fly) { c.fillStyle = cols[f.c][0]; c.beginPath(); c.arc(f.x, f.y, f.s, 0, 7); c.fill(); }
    };
    const go = async t => {
      if (cur || t._done) return; cur = t; t.classList.remove('pulse'); sfx.whoosh(); tone(90, 70, 0.4, 'sawtooth', 0.06);
      const i = t._i, tx = W / 2 - tw / 2, tyy = py + ph + 14; t.style.transition = 'left .8s ease-in-out, top .8s ease-in-out'; t.style.left = tx + 'px'; t.style.top = tyy + 'px'; await sleep(900);
      const mine = cells.filter(q => q.a && q.c === i).sort((a, b) => b.y - a.y), tl = t.querySelector('.tl'); let tot = mine.length, loaded = 0; const tgt = { x: tx + tw * 0.35, y: tyy + tw * 0.22 };
      tl.style.opacity = 0.25; // кузов пустой
      await new Promise(res => {
        let idx = 0; const tick = () => {
          if (!sc.alive()) return res();
          for (let n = 0; n < Math.max(5, tot / 55) && idx < mine.length; n++, idx++) { const q = mine[idx]; q.a = false; fly.push({ x: q.x, y: q.y, s: q.s, c: i, t: 0, sx: q.x, sy: q.y, tx: tgt.x + rnd(-10, 10), ty: tgt.y + rnd(-4, 4) }); }
          for (let j = fly.length - 1; j >= 0; j--) { const f = fly[j]; f.t += 0.06; const e = f.t > 1 ? 1 : f.t * f.t * (3 - 2 * f.t); f.x = f.sx + (f.tx - f.sx) * e; f.y = f.sy + (f.ty - f.sy) * e - Math.sin(e * Math.PI) * 40; if (f.t >= 1) { fly.splice(j, 1); loaded++; tl.style.opacity = 0.25 + 0.75 * loaded / tot; } }
          if (loaded % 12 === 0) tone(500 + rnd(0, 200), 300, 0.05, 'sine', 0.04);
          draw(); if (idx >= mine.length && !fly.length) return res(); requestAnimationFrame(tick);
        }; tick();
      });
      t._done = true; left--; sc.hud('Ур. ' + lv + '  🚚 ' + (nc - left) + '/' + nc); sfx.ding(); await sleep(300); t.style.transition = 'left 1.1s ease-in, top 1.1s'; t.style.left = W + 40 + 'px'; tone(100, 80, 0.8, 'sawtooth', 0.05); await sleep(1100); t.style.display = 'none'; cur = null;
      if (!left) { sc.burst(W / 2, H * 0.3, ['✨', '🚚', '💖']); sc.win(() => sandtrucks(null, lv + 1), lv, 'sandtrucks'); }
    };
    draw();
  }

  /* ================= КТО КАК ГОВОРИТ ================= */
  const AN = [['🐮', 'Му-у-у!', 'Это корова!'], ['🐶', 'Гав-гав!', 'Это собачка!'], ['🐱', 'Мя-а-у!', 'Это кошка!'], ['🐷', 'Хрю-хрю!', 'Это свинка!'], ['🐸', 'Ква-ква!', 'Это лягушка!'], ['🐑', 'Бе-е-е!', 'Это овечка!'], ['🐔', 'Ко-ко-ко!', 'Это курочка!'], ['🦆', 'Кря-кря!', 'Это утка!'], ['🐴', 'И-го-го!', 'Это лошадка!'], ['🐭', 'Пи-пи-пи!', 'Это мышка!'], ['🐦', 'Чик-чирик!', 'Это птичка!'], ['🐝', 'Ж-ж-ж!', 'Это пчёлка!']];
  function animals(toy, lv) {
    lv = lv || lvl('animals'); const nopt = lv >= 6 ? 4 : lv >= 3 ? 3 : 2, rounds = 6; let r = 0, busy = false, cur = null;
    const sc = scene(toy, { bg: 'meadow', scale: 0.36, floor: 0.4 }), pp = sc.pp; sc.hud('Ур. ' + lv + '  🐮 0/' + rounds);
    const box = h('div', { class: 'gopts big' }); sc.layer.append(box);
    const ask = async () => {
      busy = true; box.innerHTML = ''; const set = shuffle(AN).slice(0, nopt); cur = pick(set);
      set.forEach(a => { const b = h('button', { class: 'gopt' }, a[0]); b.addEventListener('pointerdown', e => { e.preventDefault(); tap(a, b); }); box.append(b); });
      await sleep(500); await sayT(toy, pp, cur[1], 2500); busy = false;
    };
    const tap = async (a, b) => {
      if (busy) return; if (a !== cur) { sfx.boop(); b.classList.remove('wig'); void b.offsetWidth; b.classList.add('wig'); say(toy, pp, cur[1]); return; }
      busy = true; b.classList.add('ok'); sfx.ding(); pp.poke(); r++; sc.hud('Ур. ' + lv + '  🐮 ' + r + '/' + rounds); const q = b.getBoundingClientRect(); sc.burst(q.left + q.width / 2, q.top + q.height / 2);
      await sayT(toy, pp, cur[2], 3000); await sleep(400); if (r >= rounds) return sc.win(() => animals(toy, lv + 1), lv, 'animals'); ask();
    };
    ask();
  }

  /* ================= НАЙДИ ЦВЕТ ================= */
  const CL = [['красный', 'красное', ['🍎', '🍓', '🚗', '🌹', '🍒']], ['жёлтый', 'жёлтое', ['🍌', '🌻', '🐥', '⭐', '🍋']], ['зелёный', 'зелёное', ['🥦', '🐸', '🌲', '🍏', '🥒']], ['синий', 'синее', ['🫐', '🐳', '🦋', '🧢', '🔵']], ['оранжевый', 'оранжевое', ['🍊', '🥕', '🦊', '🎃', '🏀']], ['розовый', 'розовое', ['🌸', '🐷', '🎀', '🍬', '🦩']], ['фиолетовый', 'фиолетовое', ['🍇', '🍆', '🔮', '☂️', '🟣']]];
  function colors(toy, lv) {
    lv = lv || lvl('colors'); const nopt = lv >= 4 ? 4 : 3, rounds = 6; let r = 0, busy = false, cur = null;
    const sc = scene(toy, { bg: 'candy', scale: 0.36, floor: 0.4 }), pp = sc.pp; sc.hud('Ур. ' + lv + '  🌈 0/' + rounds);
    const box = h('div', { class: 'gopts big' }); sc.layer.append(box);
    const ask = async () => {
      busy = true; box.innerHTML = ''; const set = shuffle(CL).slice(0, nopt); cur = pick(set);
      set.forEach(cc => { const b = h('button', { class: 'gopt' }, pick(cc[2])); b.addEventListener('pointerdown', e => { e.preventDefault(); tap(cc, b); }); box.append(b); });
      sc.hud('Ур. ' + lv + '  🌈 ' + r + '/' + rounds + '  ' + cur[0]); await sleep(400); await sayT(toy, pp, 'Найди ' + cur[1] + '!', 2500); busy = false;
    };
    const tap = async (cc, b) => {
      if (busy) return; if (cc !== cur) { sfx.boop(); b.classList.remove('wig'); void b.offsetWidth; b.classList.add('wig'); return; }
      busy = true; b.classList.add('ok'); sfx.ding(); pp.poke(); r++; sc.hud('Ур. ' + lv + '  🌈 ' + r + '/' + rounds); const q = b.getBoundingClientRect(); sc.burst(q.left + q.width / 2, q.top + q.height / 2);
      await sayT(toy, pp, 'Да, ' + cur[1] + '!', 2500); await sleep(300); if (r >= rounds) return sc.win(() => colors(toy, lv + 1), lv, 'colors'); ask();
    };
    ask();
  }

  /* ================= ОГОНЬКИ (запомни порядок) ================= */
  function simon(toy, lv) {
    lv = lv || lvl('simon'); const start = Math.min(4, 1 + Math.ceil(lv / 2)), rounds = 3, PAD = ['#ee4a4a', '#f4c430', '#4bbf5a', '#3f8fe8'], NOTE = [262, 330, 392, 523]; let len = start, win = 0, seq = [], pos = 0, accept = false;
    const sc = scene(toy, { bg: 'party', scale: 0.32, floor: 0.34 }), pp = sc.pp; sc.hud('Ур. ' + lv + '  💡 0/' + rounds);
    const grid = h('div', { class: 'gsimon' }); sc.layer.append(grid); const pads = PAD.map((cc, i) => { const p = h('div', { class: 'gsp' }); p.style.background = cc; p.addEventListener('pointerdown', e => { e.preventDefault(); press(i); }); grid.append(p); return p; });
    const flash = async i => { pads[i].classList.add('on'); tone(NOTE[i], NOTE[i], 0.4, 'triangle', 0.2); await sleep(420); pads[i].classList.remove('on'); await sleep(160); };
    const play = async () => { accept = false; pos = 0; seq = Array.from({ length: len }, () => Math.floor(Math.random() * 4)); await sleep(700); pp.poke(); for (const i of seq) { if (!sc.alive()) return; await flash(i); } accept = true; };
    const replay = async () => { accept = false; pos = 0; await sleep(600); for (const i of seq) { if (!sc.alive()) return; await flash(i); } accept = true; };
    const press = async i => {
      if (!accept) return; pads[i].classList.add('on'); tone(NOTE[i], NOTE[i], 0.3, 'triangle', 0.2); setTimeout(() => pads[i].classList.remove('on'), 220);
      if (i !== seq[pos]) { accept = false; sfx.boop(); await sleep(500); replay(); return; }
      pos++; if (pos >= seq.length) { accept = false; win++; sc.hud('Ур. ' + lv + '  💡 ' + win + '/' + rounds); sfx.ding(); pp.spin(); sc.burst(sc.W() / 2, sc.H() * 0.4); await sleep(900); if (win >= rounds) return sc.win(() => simon(toy, lv + 1), lv, 'simon'); len = Math.min(7, len + 1); play(); }
    };
    play();
  }

  Games.register({ id: 'sandfill', icon: '⏳', name: 'Насыпь песок', one: false }, sandfill);
  Games.register({ id: 'sandtrucks', icon: '🚚', name: 'Грузовики с песком', one: false }, sandtrucks);
  Games.register({ id: 'animals', icon: '🐮', name: 'Кто как говорит', one: true }, animals);
  Games.register({ id: 'colors', icon: '🌈', name: 'Найди цвет', one: true }, colors);
  Games.register({ id: 'simon', icon: '💡', name: 'Огоньки', one: true }, simon);
})();
