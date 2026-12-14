'use strict';
/* games5.js — новые игры с оживлённой игрушкой: танцы, гулялки, огород, фонарик, поезд, суп.
   Игрушка ходит и танцует через Puppet.act()/walkTo(). Без проигрышей, для 3 лет. */
(() => {
  const K = Games.kit, { scene, sfx, tone, rnd, pick, shuffle, sleep, lvl, dragify, rel } = K;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const say = (toy, pp, t, cb) => { try { speak({ t, lang: 'ru' }, toy, pp, cb); } catch (e) { cb && cb(); } };
  const D = (cls, txt, css) => { const e = document.createElement('div'); e.className = cls || ''; if (txt) e.textContent = txt; if (css) e.style.cssText = css; return e; };
  const ready = async pp => { for (let k = 0; k < 60 && !(pp.ready && pp.cw && pp.bb); k++) await sleep(100); };
  const feet = pp => pp.uvToScreen((pp.bb.x0 + pp.bb.x1) / 2, pp.bb.y1);
  const walkPx = (pp, px, py, done) => { const f = feet(pp), xf = pp.xf; pp.walkTo(xf.x + (px - f.x) / pp.cw, xf.y + (py - f.y) / pp.ch, done); };
  const bodyC = pp => pp.uvToScreen((pp.bb.x0 + pp.bb.x1) / 2, (pp.bb.y0 + pp.bb.y1) / 2);

  /* ================= ТАНЦЫ ================= */
  function dance(toy, lv) {
    lv = lv || lvl('dance'); const goal = Math.min(9, 4 + lv);
    const sc = scene(toy, { bg: 'party', scale: 0.55, floor: 0.66 }), pp = sc.pp; let n = 0, busy = false;
    sc.hud('Ур. ' + lv + '  💃 0/' + goal);
    const W = sc.W(), H = sc.H();
    const lights = D('gdisco'); for (let i = 0; i < 5; i++) { const s = D('gspot'); s.style.left = (i * 22 - 4) + '%'; s.style.setProperty('--c', ['#ff6aa8', '#ffd24a', '#5ad1ff', '#9d7bff', '#5ee08a'][i]); s.style.animationDelay = (i * 0.25) + 's'; lights.append(s); }
    sc.root.insertBefore(lights, sc.host);
    const ball = D('gball', '🪩'); sc.layer.append(ball);
    const moves = [['🕺', 'dance1', 'Раз-два!'], ['💃', 'dance2', 'Кружимся!'], ['🤸', 'dance3', 'Прыг-скок!'], ['👏', 'clap', 'Хлоп-хлоп!'], ['👋', 'wave', 'Привет!'], ['🦘', 'jump', 'Ап!']];
    const bar = D('gdbar'); sc.layer.append(bar);
    const prevBeat = Puppet.onBeat;
    Puppet.onBeat = (name, b) => { if (!sc.alive()) { Puppet.onBeat = prevBeat; return; } const c = bodyC(pp); if (b % 2 === 0) sc.burst(c.x + rnd(-60, 60), c.y - 60, ['🎵', '🎶', '✨']); tone(260 + (b % 4) * 90, 260 + (b % 4) * 90, 0.12, 'triangle', 0.1); };
    moves.forEach(([ico, act, txt]) => {
      const b = D('gdbtn', ico); bar.append(b);
      b.addEventListener('pointerdown', async e => {
        e.preventDefault(); if (busy) return; busy = true; sfx.pop(); b.classList.add('on'); sc.hud('Ур. ' + lv + '  💃 ' + (n + 1) + '/' + goal);
        pp.act(act, { ms: act === 'wave' || act === 'jump' || act === 'clap' ? 2400 : 4200 });
        sc.root.classList.add('gflash'); await sleep(act === 'wave' || act === 'jump' || act === 'clap' ? 2500 : 4300);
        sc.root.classList.remove('gflash'); b.classList.remove('on'); n++; busy = false;
        if (!sc.alive()) return;
        if (n >= goal) { Puppet.onBeat = prevBeat; pp.act('jump'); return sc.win(() => dance(toy, lv + 1), lv, 'dance'); }
        sc.hud('Ур. ' + lv + '  💃 ' + n + '/' + goal);
      });
    });
    (async () => { await ready(pp); await sleep(500); say(toy, pp, 'Давай танцевать!'); })();
    sc.root.querySelector('.gback').addEventListener('click', () => { Puppet.onBeat = prevBeat; });
  }

  /* ================= ГУЛЯЛКИ ================= */
  function stroll(toy, lv) {
    lv = lv || lvl('stroll'); const goal = Math.min(12, 4 + lv);
    const sc = scene(toy, { bg: 'meadow', scale: 0.34, floor: 0.8 }), pp = sc.pp; let n = 0, moving = false; sc.hud('Ур. ' + lv + '  🌼 0/' + goal);
    const W = sc.W(), H = sc.H(), items = [], tap = D('gtap'); sc.layer.append(tap);
    ['🦋', '🦋', '☁️', '☁️'].forEach((e, i) => { const b = D('gfly', e); b.style.left = rnd(5, 85) + '%'; b.style.top = (e === '☁️' ? rnd(4, 20) : rnd(25, 50)) + '%'; b.style.animationDuration = rnd(5, 9) + 's'; b.style.fontSize = (e === '☁️' ? 54 : 28) + 'px'; sc.layer.append(b); });
    const kinds = ['🌼', '🌷', '🍄', '🍎', '🌸', '🍓'];
    const place = () => {
      const f = D('gitem', pick(kinds)); const x = rnd(0.12, 0.88) * W, y = rnd(0.66, 0.9) * H; f.style.left = x + 'px'; f.style.top = y + 'px'; f._x = x; f._y = y;
      f.addEventListener('pointerdown', e => { e.stopPropagation(); go(x, y); }); sc.layer.append(f); items.push(f);
    };
    for (let i = 0; i < Math.min(4, goal); i++) place();
    const go = (x, y) => {
      if (moving || !pp.cw) return; moving = true; y = clamp(y, H * 0.66, H * 0.9);
      const f = feet(pp); sfx.whoosh();
      walkPx(pp, x, y, () => {
        moving = false; const hit = items.filter(it => Math.hypot(it._x - x, it._y - y) < 70);
        hit.forEach(it => { items.splice(items.indexOf(it), 1); it.classList.add('got'); setTimeout(() => it.remove(), 600); sfx.ding(); sc.burst(it._x, it._y, ['✨', '⭐']); n++; });
        if (hit.length) { pp.act('jump'); sc.hud('Ур. ' + lv + '  🌼 ' + n + '/' + goal); if (n >= goal) return setTimeout(() => sc.win(() => stroll(toy, lv + 1), lv, 'stroll'), 700); while (items.length < Math.min(4, goal - n)) place(); if (n % 3 === 0) sc.say(); }
      });
    };
    tap.addEventListener('pointerdown', e => { const r = rel(sc, e); go(r.x, r.y); });
    (async () => { await ready(pp); say(toy, pp, 'Пойдём гулять!'); })();
  }

  /* ================= ОГОРОД ================= */
  function garden(toy, lv) {
    lv = lv || lvl('garden'); const np = Math.min(6, 2 + Math.ceil(lv / 2));
    const sc = scene(toy, { bg: 'meadow', scale: 0.3, floor: 0.5 }), pp = sc.pp; let done = 0; sc.hud('Ур. ' + lv + '  🌷 0/' + np);
    const W = sc.W(), H = sc.H(), pots = [], blooms = ['🌷', '🌻', '🌹', '🌼', '🌸', '🥕'];
    for (let i = 0; i < np; i++) {
      const x = (i + 0.5) / np * W, p = D('gbed2'); p.style.left = x + 'px'; p.style.top = H * 0.78 + 'px';
      const pl = D('gplant', '🌰'); p.append(pl); sc.layer.append(p); pots.push({ x, y: H * 0.78, w: 0, pl, bloom: false, ico: blooms[i % blooms.length] });
    }
    const can = D('gcan', '🚿'); sc.layer.append(can); can.style.left = W * 0.8 + 'px'; can.style.top = H * 0.32 + 'px';
    let dragging = false, drops = 0;
    dragify(can, {
      start() { dragging = true; can.classList.add('pour'); },
      move(e) { const r = rel(sc, e); can.style.left = r.x + 'px'; can.style.top = r.y + 'px'; if (++drops % 2) return;
        const d = D('gdrop', '💧'); d.style.left = (r.x - 30) + 'px'; d.style.top = (r.y + 20) + 'px'; sc.layer.append(d); setTimeout(() => d.remove(), 650);
        pots.forEach(p => { if (p.bloom || Math.abs(r.x - 30 - p.x) > 46 || r.y > p.y) return; p.w += 0.07; sfx.rub(); p.pl.style.transform = 'scale(' + (0.9 + p.w * 0.7) + ')'; if (p.w > 0.5 && p.pl.textContent === '🌰') p.pl.textContent = '🌱'; if (p.w >= 1) { p.bloom = true; p.pl.textContent = p.ico; p.pl.classList.add('bl'); sfx.ding(); sc.burst(p.x, p.y - 30, ['✨', '🦋', '💖']); done++; sc.hud('Ур. ' + lv + '  🌷 ' + done + '/' + np); pp.poke(); if (done >= np) setTimeout(() => { pp.act('dance1', { ms: 2000 }); sc.win(() => garden(toy, lv + 1), lv, 'garden'); }, 700); } });
      },
      end() { dragging = false; can.classList.remove('pour'); }
    });
    (async () => { await ready(pp); say(toy, pp, 'Давай польём цветочки!'); })();
  }

  /* ================= ФОНАРИК ================= */
  function flash(toy, lv) {
    lv = lv || lvl('flash'); const goal = Math.min(7, 3 + (lv >> 1));
    const sc = scene(toy, { bg: 'night', scale: 0.28, floor: 0.9 }), pp = sc.pp; let n = 0; sc.hud('Ур. ' + lv + '  ⭐ 0/' + goal);
    const W = sc.W(), H = sc.H(), dark = D('gdark'); sc.layer.append(dark);
    const sy = ['🧸', '🎈', '🦆', '🚗', '🍪', '🐠', '⚽', '🪁', '🎁'], list = shuffle(sy).slice(0, goal), its = [];
    list.forEach((e, i) => { const x = (i + 0.5) / goal * (W - 80) + 40 + rnd(-14, 14), y = rnd(0.16, 0.62) * H; const it = D('ghid', e); it.style.left = x + 'px'; it.style.top = y + 'px'; it._x = x; it._y = y; it._t = 0; sc.layer.insertBefore(it, dark); its.push(it); });
    const mx = { x: W / 2, y: H / 2, on: false }, R = Math.min(W, H) * 0.26;
    const setL = () => { dark.style.background = 'radial-gradient(circle at ' + mx.x + 'px ' + mx.y + 'px, rgba(8,10,40,0) ' + (R * 0.55) + 'px, rgba(8,10,40,.9) ' + R + 'px)'; };
    setL();
    const move = e => { const r = rel(sc, e); mx.x = r.x; mx.y = r.y; mx.on = true; setL(); };
    dark.addEventListener('pointerdown', e => { dark.setPointerCapture(e.pointerId); move(e); }); dark.addEventListener('pointermove', move);
    dark.style.pointerEvents = 'auto';
    sc.loop(dt => {
      its.forEach(it => { if (it._got) return; const near = Math.hypot(it._x - mx.x, it._y - mx.y) < R * 0.7; it._t = near ? it._t + dt : Math.max(0, it._t - dt * 2); it.style.opacity = clamp(0.1 + it._t * 1.6, 0, 1); it.style.transform = 'translate(-50%,-50%) scale(' + (1 + it._t * 0.4) + ')';
        if (it._t > 0.55) { it._got = true; it.classList.add('got'); sfx.ding(); sc.burst(it._x, it._y, ['⭐', '✨']); n++; sc.hud('Ур. ' + lv + '  ⭐ ' + n + '/' + goal); pp.act('jump'); setTimeout(() => it.remove(), 700); if (n >= goal) setTimeout(() => sc.win(() => flash(toy, lv + 1), lv, 'flash'), 800); } });
    });
    (async () => { await ready(pp); say(toy, pp, 'Ой, как темно! Что тут спряталось?'); })();
  }

  /* ================= ПОЕЗД С ЗВЕРЯТАМИ ================= */
  function train(toy, lv) {
    lv = lv || lvl('train'); const nw = Math.min(5, 2 + Math.ceil(lv / 2));
    const sc = scene(toy, { bg: 'sky', scale: 0.24, floor: 0.34 }), pp = sc.pp; let n = 0; sc.hud('Ур. ' + lv + '  🚂 0/' + nw);
    const W = sc.W(), H = sc.H(), cols = shuffle(['#ff6b6b', '#4dabf7', '#51cf66', '#fcc419', '#b197fc']).slice(0, nw);
    const an = { '#ff6b6b': ['🐞', '🦀', '🐙'], '#4dabf7': ['🐳', '🐬', '🐟'], '#51cf66': ['🐸', '🐢', '🐛'], '#fcc419': ['🐥', '🐝', '🦁'], '#b197fc': ['🦄', '🦋', '🐇'] };
    const track = D('gtrack'); sc.layer.append(track);
    const tr = D('gtrain'); sc.layer.append(tr); tr.style.top = H * 0.64 + 'px';
    const ww = Math.min(110, (W - 100) / (nw + 1)), eng = D('gengine', '🚂'); eng.style.width = ww + 'px'; eng.style.fontSize = ww * 0.8 + 'px'; tr.append(eng);
    const wag = cols.map((c, i) => { const w = D('gwag'); w.style.cssText = 'width:' + ww * 0.92 + 'px;height:' + ww * 0.7 + 'px;background:' + c; const wh = D('gwheels', '⚫ ⚫'); w.append(wh); tr.append(w); return { w, c, x: 0, y: 0 }; });
    const smoke = () => { if (!sc.alive()) return; const r = eng.getBoundingClientRect(), b = sc.root.getBoundingClientRect(); const s = D('gsmoke', '☁️'); s.style.left = (r.left - b.left + r.width * 0.3) + 'px'; s.style.top = (r.top - b.top) + 'px'; sc.layer.append(s); setTimeout(() => s.remove(), 1700); setTimeout(smoke, 700); }; smoke();
    const spawn = shuffle(cols.slice()).map((c, i) => ({ c, a: pick(an[c]) }));
    spawn.forEach((s, i) => {
      const el = D('ganim', s.a); el.style.left = ((i + 0.5) / nw * W) + 'px'; el.style.top = H * 0.5 + 'px'; el.style.background = s.c; el._hx = el.style.left; el._hy = el.style.top; sc.layer.append(el);
      dragify(el, {
        start() { el.classList.add('up'); el.style.zIndex = 20; },
        move(e) { const r = rel(sc, e); el.style.left = r.x + 'px'; el.style.top = r.y + 'px'; },
        end(e) {
          el.classList.remove('up'); el.style.zIndex = '';
          const r = rel(sc, e), hit = wag.find(g => { const q = g.w.getBoundingClientRect(), b = sc.root.getBoundingClientRect(); return Math.abs(r.x - (q.left - b.left + q.width / 2)) < q.width * 0.65 && Math.abs(r.y - (q.top - b.top + q.height / 2)) < q.height * 1.1; });
          if (hit && hit.c === s.c && !hit.full) {
            hit.full = true; const q = hit.w.getBoundingClientRect(), b = sc.root.getBoundingClientRect(); el.style.left = (q.left - b.left + q.width / 2) + 'px'; el.style.top = (q.top - b.top + q.height * 0.1) + 'px'; el.classList.add('seat'); sfx.ding(); sc.burst(parseFloat(el.style.left), parseFloat(el.style.top), ['✨']); pp.poke(); n++; sc.hud('Ур. ' + lv + '  🚂 ' + n + '/' + nw);
            if (n >= nw) setTimeout(go, 700);
          } else { if (hit) { sfx.boop(); } el.style.transition = 'left .35s,top .35s'; el.style.left = el._hx; el.style.top = el._hy; setTimeout(() => el.style.transition = '', 400); }
        }
      });
    });
    const go = () => { tone(600, 600, 0.2, 'square', 0.12); tone(800, 800, 0.4, 'square', 0.12, 0.25); pp.act('wave'); tr.classList.add('go'); sc.layer.querySelectorAll('.ganim').forEach(a => { const q = a.getBoundingClientRect(), b = sc.root.getBoundingClientRect(); a.style.transition = 'translate 2.2s ease-in'; a.style.translate = '120vw 0'; }); setTimeout(() => sc.win(() => train(toy, lv + 1), lv, 'train'), 2400); };
    (async () => { await ready(pp); say(toy, pp, 'Посадим зверят в поезд!'); })();
  }

  /* ================= СУП ================= */
  function soup(toy, lv) {
    lv = lv || lvl('soup'); const goal = Math.min(6, 2 + Math.ceil(lv / 2));
    const sc = scene(toy, { bg: 'kitchen', scale: 0.3, floor: 0.9 }), pp = sc.pp; let inPot = 0, stir = 0, phase = 0; sc.hud('Ур. ' + lv + '  🍲 0/' + goal);
    const W = sc.W(), H = sc.H(), px = W * 0.5, py = H * 0.52;
    const pot = D('gpot'); pot.style.left = px + 'px'; pot.style.top = py + 'px'; pot.append(D('gsoup'), D('gpotico', '🍲')); sc.layer.append(pot);
    const steam = () => { if (!sc.alive()) return; const s = D('gsteam', pick(['💨', '☁️'])); s.style.left = (px + rnd(-30, 30)) + 'px'; s.style.top = (py - 50) + 'px'; s.style.opacity = Math.min(1, 0.3 + inPot * 0.2); sc.layer.append(s); setTimeout(() => s.remove(), 1800); setTimeout(steam, 520); }; steam();
    const food = shuffle(['🥕', '🥔', '🍅', '🌽', '🧅', '🥦', '🍄', '🫑']).slice(0, goal), shelf = D('gshelf'); sc.layer.append(shelf);
    food.forEach((e, i) => {
      const f = D('gfood', e); f.style.left = ((i + 0.5) / goal * (W - 50) + 25) + 'px'; f.style.top = H * 0.2 + 'px'; f._hx = f.style.left; f._hy = f.style.top; sc.layer.append(f);
      dragify(f, {
        start() { f.classList.add('up'); }, move(e) { const r = rel(sc, e); f.style.left = r.x + 'px'; f.style.top = r.y + 'px'; },
        end(e) { f.classList.remove('up'); const r = rel(sc, e);
          if (Math.hypot(r.x - px, r.y - py) < 80 && phase === 0) { f.style.transition = 'all .3s'; f.style.left = px + 'px'; f.style.top = (py + 14) + 'px'; f.style.opacity = 0; f.style.transform = 'translate(-50%,-50%) scale(.3)'; setTimeout(() => f.remove(), 350); sfx.pop(); sc.burst(px, py - 10, ['💧', '✨']); pot.classList.add('splash'); setTimeout(() => pot.classList.remove('splash'), 300); inPot++; sc.hud('Ур. ' + lv + '  🍲 ' + inPot + '/' + goal); if (inPot >= goal) startStir(); }
          else { f.style.transition = 'all .35s'; f.style.left = f._hx; f.style.top = f._hy; setTimeout(() => f.style.transition = '', 400); } }
      });
    });
    function startStir() {
      phase = 1; sc.hud('Помешай суп! 🥄');
      const sp = D('gspoon', '🥄'); sp.style.left = (px + 90) + 'px'; sp.style.top = (py - 20) + 'px'; sc.layer.append(sp);
      let last = null, acc = 0;
      dragify(sp, {
        start() { last = null; },
        move(e) { const r = rel(sc, e); sp.style.left = r.x + 'px'; sp.style.top = r.y + 'px'; const a = Math.atan2(r.y - py, r.x - px), d = Math.hypot(r.x - px, r.y - py); if (d > 150) return; if (last !== null) { let da = a - last; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI; acc += Math.abs(da); if (Math.random() < 0.3) { sfx.rub(); sc.burst(px + rnd(-30, 30), py, ['🫧']); } pot.style.setProperty('--sp', (acc * 90) + 'deg'); if (acc > 6 * Math.PI) { sp.remove(); eat(); } } last = a; },
        end() { last = null; }
      });
    }
    async function eat() {
      phase = 2; sc.hud('Вкусно! 😋'); const b = D('gbowl', '🥣'); b.style.left = px + 'px'; b.style.top = py + 'px'; sc.layer.append(b);
      await sleep(100); b.classList.add('fly'); sfx.whoosh(); await sleep(900);
      walkPx(pp, W * 0.5, H * 0.9, null); b.style.top = H * 0.82 + 'px'; b.style.left = W * 0.5 + 'px'; await sleep(1200);
      for (let i = 0; i < 5; i++) { sfx.munch(); pp.poke(); pp.talk(true); pp.drive(0.8, 0, 0.3); await sleep(220); pp.drive(0.1, 0, 0); await sleep(220); }
      pp.talk(false); b.textContent = '🥣'; b.style.opacity = 0.4; sc.burst(W / 2, H * 0.7, ['😋', '💖', '✨']); say(toy, pp, 'Ням-ням! Очень вкусно!');
      pp.act('dance2', { ms: 2200 }); await sleep(2600); sc.win(() => soup(toy, lv + 1), lv, 'soup');
    }
    (async () => { await ready(pp); say(toy, pp, 'Сварим суп?'); })();
  }

  Games.register({ id: 'dance', icon: '🪩', name: 'Танцы', one: true }, dance);
  Games.register({ id: 'stroll', icon: '🚶', name: 'Гулялки', one: true }, stroll);
  Games.register({ id: 'garden', icon: '🌷', name: 'Огород', one: true }, garden);
  Games.register({ id: 'flash', icon: '🔦', name: 'Фонарик', one: true }, flash);
  Games.register({ id: 'train', icon: '🚂', name: 'Поезд', one: true }, train);
  Games.register({ id: 'soup', icon: '🍲', name: 'Суп', one: true }, soup);
})();
