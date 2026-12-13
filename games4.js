'use strict';
/* games4.js — мини-игры (3/3): рыбалка, башня, тень, выскочки, пчёлы. Для 3 лет, без проигрышей. */
(() => {
  const K = Games.kit, { scene, sfx, tone, AX, rnd, pick, shuffle, sleep, lvl, rel, faceCanvas } = K;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const say = (toy, pp, t, cb) => { try { speak({ t, lang: 'ru' }, toy, pp, cb); } catch (e) { cb && cb(); } };
  const D = (cls, txt) => { const e = document.createElement('div'); e.className = cls; if (txt) e.textContent = txt; return e; };

  /* ================= РЫБАЛКА ================= */
  function fishing(toy, lv) {
    lv = lv || lvl('fishing'); const goal = Math.min(14, 4 + lv), sp = 1 + Math.min(1, lv * 0.06);
    const sc = scene(toy, { bg: 'sky', scale: 0.3, floor: 0.3 }), pp = sc.pp; let n = 0; sc.hud('Ур. ' + lv + '  🐟 0/' + goal);
    const W = sc.W(), H = sc.H(), pond = D('gpond'); sc.layer.append(pond); const top = H * 0.4;
    const bucket = D('gbucket', '🪣'); sc.layer.append(bucket);
    const fish = []; const em = ['🐟', '🐠', '🐡', '🦈'];
    for (let i = 0; i < 5; i++) { const f = D('gfish', pick(em)); const o = { e: f, x: rnd(0.1, 0.9) * W, y: top + 40 + rnd(0, H * 0.3), v: rnd(30, 70) * sp * (Math.random() < 0.5 ? -1 : 1), ph: rnd(0, 6), caught: false }; sc.layer.append(f); fish.push(o); f.addEventListener('pointerdown', e => { e.preventDefault(); catchIt(o); }); }
    const catchIt = async o => {
      if (o.caught) return; o.caught = true; sfx.whoosh(); const b = bucket.getBoundingClientRect(), r = sc.root.getBoundingClientRect();
      o.e.style.transition = 'left .7s cubic-bezier(.3,-.6,.6,1), top .7s cubic-bezier(.3,-.8,.6,1), transform .7s'; o.e.style.left = (b.left - r.left + 40) + 'px'; o.e.style.top = (b.top - r.top) + 'px'; o.e.style.transform = 'translate(-50%,-50%) rotate(540deg) scale(.7)'; await sleep(700);
      o.e.remove(); sfx.pop(); pp.poke(); n++; sc.hud('Ур. ' + lv + '  🐟 ' + n + '/' + goal); sc.burst(b.left - r.left + 40, b.top - r.top, ['💦', '✨']); bucket.classList.add('wig'); setTimeout(() => bucket.classList.remove('wig'), 400);
      if (n % 3 === 0) sc.say(); if (n >= goal) return sc.win(() => fishing(toy, lv + 1), lv, 'fishing');
      const f = D('gfish', pick(em)), q = { e: f, x: Math.random() < 0.5 ? -30 : W + 30, y: top + 40 + rnd(0, H * 0.3), v: rnd(30, 70) * sp, ph: rnd(0, 6), caught: false }; q.v *= q.x < 0 ? 1 : -1; sc.layer.append(f); fish.push(q); f.addEventListener('pointerdown', e => { e.preventDefault(); catchIt(q); });
    };
    sc.loop((dt, now) => { bucket.style.left = '12px'; bucket.style.top = (top - 66) + 'px'; for (const o of fish) { if (o.caught) continue; o.x += o.v * dt; if (o.x < 20) { o.v = Math.abs(o.v); } if (o.x > W - 20) { o.v = -Math.abs(o.v); } o.e.style.left = o.x + 'px'; o.e.style.top = (o.y + Math.sin(now / 600 + o.ph) * 10) + 'px'; o.e.style.transform = `translate(-50%,-50%) scaleX(${o.v < 0 ? 1 : -1})`; } });
  }

  /* ================= БАШНЯ ================= */
  function tower(toy, lv) {
    lv = lv || lvl('tower'); const goal = Math.min(9, 4 + Math.ceil(lv / 2)), spd = 0.55 + Math.min(0.5, lv * 0.04);
    const sc = scene(toy, { bg: 'sky', scale: 0.26, floor: 0.97 }), pp = sc.pp; sc.hud('Ур. ' + lv + '  🧱 0/' + goal);
    const W = sc.W(), H = sc.H(), bw = Math.min(W * 0.3, 120), bh = Math.min(H * 0.062, 46), baseY = H * 0.9, COL = ['#ee5b5b', '#f4b63a', '#58c06a', '#4aa3e8', '#a46be0', '#ff8fb8', '#4fd0c8'];
    const ground = D('gtbase'); ground.style.top = baseY + 'px'; sc.layer.append(ground); sc.root.addEventListener('pointerdown', () => { }, { passive: true });
    let stack = [], sw = null, drop = null, t0 = 0, n = 0; const cxm = W / 2;
    const mk = () => { const e = D('gtb'); e.style.width = bw + 'px'; e.style.height = bh + 'px'; e.style.background = COL[n % COL.length]; sc.layer.append(e); return e; };
    const nxt = () => { sw = { e: mk(), x: cxm, y: H * 0.1 }; t0 = performance.now(); };
    nxt(); setTimeout(() => pp.goto(-0.38, 0, 400), 900);
    sc.root.addEventListener('pointerdown', e => { if (e.target.closest('.gback') || !sw || drop) return; drop = sw; sw = null; drop.vy = 0; sfx.whoosh(); });
    sc.loop((dt, now) => {
      if (sw) { sw.x = cxm + Math.sin((now - t0) / 1000 * spd * 2.2) * (W * 0.32); sw.e.style.transform = `translate(${sw.x - bw / 2}px,${sw.y}px)`; }
      if (drop) {
        drop.vy += 1800 * dt; drop.y += drop.vy * dt; const topY = baseY - (stack.length + 1) * bh, prev = stack[stack.length - 1], px = prev ? prev.x : cxm;
        drop.e.style.transform = `translate(${drop.x - bw / 2}px,${drop.y}px)`;
        if (drop.y >= topY) {
          if (Math.abs(drop.x - px) < bw * 0.55) { drop.x = px + (drop.x - px) * 0.35; drop.y = topY; drop.e.style.transform = `translate(${drop.x - bw / 2}px,${drop.y}px)`; stack.push(drop); n++; sfx.pop(); tone(300 + n * 60, 300 + n * 60, 0.2, 'triangle', 0.15); sc.hud('Ур. ' + lv + '  🧱 ' + n + '/' + goal); pp.poke(); drop = null;
            if (n >= goal) { sc.burst(cxm, H * 0.3, ['⭐', '✨', '🎉']); pp.goto(0, -0.05, 700); setTimeout(() => sc.win(() => tower(toy, lv + 1), lv, 'tower'), 900); } else nxt(); }
          else { const d = drop; drop = null; sfx.boop(); d.e.style.transition = 'transform .8s ease-in, opacity .8s'; d.e.style.transform = `translate(${d.x - bw / 2 + (d.x > px ? 120 : -120)}px,${H + 60}px) rotate(${d.x > px ? 120 : -120}deg)`; d.e.style.opacity = 0; setTimeout(() => d.e.remove(), 900); nxt(); }
        }
      }
    });
  }

  /* ================= НАЙДИ ТЕНЬ ================= */
  const SH = ['🐘', '🦒', '🐢', '🦋', '🐟', '🚗', '🏠', '🌳', '🐶', '🐱', '🍎', '🎈', '🚀', '⭐', '🐻', '🦆', '🐙', '🍄'];
  function shadow(toy, lv) {
    lv = lv || lvl('shadow'); const nopt = lv >= 5 ? 4 : lv >= 2 ? 3 : 2, rounds = 6; let r = 0, busy = false, cur = null;
    const sc = scene(toy, { bg: 'candy', scale: 0.3, floor: 0.3 }), pp = sc.pp; sc.hud('Ур. ' + lv + '  🌑 0/' + rounds);
    const sil = D('gsil'); const box = D('gopts'); sc.layer.append(sil, box);
    const ask = () => {
      busy = false; box.innerHTML = ''; sil.classList.remove('rev'); const set = shuffle(SH).slice(0, nopt); cur = pick(set); sil.textContent = cur;
      set.forEach(a => { const b = D('gopt', a); b.addEventListener('pointerdown', e => { e.preventDefault(); tap(a, b); }); box.append(b); });
    };
    const tap = async (a, b) => {
      if (busy) return; if (a !== cur) { sfx.boop(); b.classList.remove('wig'); void b.offsetWidth; b.classList.add('wig'); return; }
      busy = true; b.classList.add('ok'); sil.classList.add('rev'); sfx.ding(); pp.poke(); r++; sc.hud('Ур. ' + lv + '  🌑 ' + r + '/' + rounds); const q = sil.getBoundingClientRect(); sc.burst(q.left + q.width / 2, q.top + q.height / 2);
      await sleep(1200); if (r >= rounds) return sc.win(() => shadow(toy, lv + 1), lv, 'shadow'); ask();
    };
    ask();
  }

  /* ================= ВЫСКОЧКИ ================= */
  function popup(toy, lv) {
    lv = lv || lvl('popup'); const goal = Math.min(18, 6 + 2 * lv), up = Math.max(1.0, 2.1 - lv * 0.1), every = Math.max(0.55, 1.1 - lv * 0.05);
    const sc = scene(null, { bg: 'meadow' }); sc.hud('Ур. ' + lv + '  🎯 0/' + goal);
    const W = sc.W(), H = sc.H(), cell = Math.min(W / 3.4, H / 4.8, 130), grid = D('gmoles'); grid.style.gridTemplateColumns = `repeat(3,${cell}px)`; grid.style.gap = cell * 0.18 + 'px'; sc.layer.append(grid);
    const toys = (state.toys && state.toys.length) ? state.toys : []; const faces = []; let n = 0, tm = 0.3, spawned = 0;
    (async () => { for (const t of toys.slice(0, 6)) { try { faces.push(await faceCanvas(t, Math.round(cell * 1.2))); } catch (e) { } } })();
    const holes = Array.from({ length: 9 }, () => { const m = D('gmole'); m.style.width = m.style.height = cell + 'px'; const f = D('gmf'); m.append(f, D('ghole2')); grid.append(m); m._f = f; m._up = 0; m.addEventListener('pointerdown', e => { e.preventDefault(); hit(m); }); return m; });
    const mkFace = () => { const f = D('gmface'); const c = faces.length ? pick(faces) : null; if (c) { const x = document.createElement('canvas'); x.width = c.width; x.height = c.height; x.getContext('2d').drawImage(c, 0, 0); x.style.cssText = 'width:100%;height:100%;border-radius:50%'; f.append(x); } else f.textContent = pick(['🐹', '🐰', '🐻', '🐱']); return f; };
    const hit = m => { if (!m._up) return; m._up = 0; m._f.classList.remove('up'); m._f.classList.add('hit'); sfx.pop(); const r = m.getBoundingClientRect(); sc.burst(r.left + r.width / 2, r.top + r.height / 2, ['💥', '✨']); n++; sc.hud('Ур. ' + lv + '  🎯 ' + n + '/' + goal); setTimeout(() => m._f.classList.remove('hit'), 300); if (n >= goal) { tm = 1e9; sc.win(() => popup(null, lv + 1), lv, 'popup'); } };
    sc.loop(dt => { tm -= dt; if (tm <= 0 && n < goal) { tm = rnd(every * 0.8, every * 1.3); const free = holes.filter(m => !m._up); if (!free.length) return; const m = pick(free); m._up = 1; m._f.innerHTML = ''; m._f.append(mkFace()); void m._f.offsetWidth; m._f.classList.add('up'); tone(500, 800, 0.1, 'sine', 0.1); setTimeout(() => { if (m._up) { m._up = 0; m._f.classList.remove('up'); } }, up * 1000); } });
  }

  /* ================= ЖУЖЖАНИЕ ПЧЁЛ (звук) ================= */
  function buzzer() {
    const c = AX(); if (!c) return { set() { }, stop() { } };
    const o = c.createOscillator(), o2 = c.createOscillator(), am = c.createGain(), lfo = c.createOscillator(), lg = c.createGain(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.value = 180; o2.type = 'square'; o2.frequency.value = 184; lfo.frequency.value = 34; lg.gain.value = 0.45; am.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain);
    f.type = 'bandpass'; f.frequency.value = 760; f.Q.value = 0.8; g.gain.value = 0; o.connect(am); o2.connect(am); am.connect(f); f.connect(g); g.connect(c.destination); [o, o2, lfo].forEach(x => x.start());
    return {
      set(v, p) { const t = c.currentTime; g.gain.setTargetAtTime(clamp(v, 0, 1) * 0.2, t, 0.06); o.frequency.setTargetAtTime(160 + (p || 0) * 70, t, 0.1); o2.frequency.setTargetAtTime(164 + (p || 0) * 70, t, 0.1); lfo.frequency.setTargetAtTime(30 + (p || 0) * 14, t, 0.1); },
      stop() { try { g.gain.setTargetAtTime(0, c.currentTime, 0.05); setTimeout(() => { try { o.stop(); o2.stop(); lfo.stop(); } catch (e) { } }, 300); } catch (e) { } }
    };
  }
  const beeEl = () => { const b = D('gbee'); b.innerHTML = '<span class="bw">🐝</span>'; return b; };

  /* ---- хлопай пчёл ---- */
  function bees(toy, lv) {
    lv = lv || lvl('bees'); const goal = Math.min(16, 5 + lv * 2), spd = 38 + Math.min(40, lv * 4);
    const sc = scene(toy, { bg: 'meadow', scale: 0.4, floor: 0.7 }), pp = sc.pp; let spawned = 0, popped = 0, gone = 0, tm = 0.8; const bs = []; sc.hud('Ур. ' + lv + '  🐝 0/' + goal);
    const bz = buzzer(); let bumpAt = 0;
    const W = () => sc.W(), H = () => sc.H();
    const spawn = () => { const side = Math.floor(rnd(0, 4)), w = W(), hh = H(); const [x, y] = side === 0 ? [-40, rnd(0, hh * 0.6)] : side === 1 ? [w + 40, rnd(0, hh * 0.6)] : side === 2 ? [rnd(0, w), -40] : [rnd(0, w), -40]; const e = beeEl(); sc.layer.append(e); const b = { e, x, y, ph: rnd(0, 6), v: spd * rnd(0.85, 1.2), dead: false }; e.addEventListener('pointerdown', ev => { ev.preventDefault(); pop(b); }); bs.push(b); spawned++; };
    const pop = b => { if (b.dead) return; b.dead = true; sfx.pop(); popped++; gone++; sc.hud('Ур. ' + lv + '  🐝 ' + popped + '/' + goal); sc.burst(b.x, b.y, ['💨', '⭐']); b.e.remove(); fin(); };
    const fin = () => { if (gone >= goal) { bz.set(0); setTimeout(() => bz.stop(), 200); sc.win(() => bees(toy, lv + 1), lv, 'bees'); } };
    sc.loop((dt, now) => {
      if (!sc.alive()) { bz.stop(); return; } const w = W(), hh = H(), c = pp.ready && pp.cw ? pp.uvToScreen((pp.bb.x0 + pp.bb.x1) / 2, (pp.bb.y0 + pp.bb.y1) / 2) : { x: w / 2, y: hh * 0.5 };
      tm -= dt; if (tm <= 0 && spawned < goal) { tm = rnd(1.2, 2.2) - Math.min(0.6, lv * 0.05); spawn(); }
      let near = 1e9;
      for (let i = bs.length - 1; i >= 0; i--) { const b = bs[i]; if (b.dead) { bs.splice(i, 1); continue; }
        if (b.flee) { b.y -= 160 * dt; b.x += (b.x < w / 2 ? -1 : 1) * 160 * dt; if (b.y < -60) { b.dead = true; b.e.remove(); gone++; fin(); } }
        else { const dx = c.x - b.x, dy = c.y - b.y, d = Math.hypot(dx, dy) || 1; b.x += dx / d * b.v * dt + Math.sin(now / 160 + b.ph) * 36 * dt; b.y += dy / d * b.v * dt + Math.cos(now / 190 + b.ph) * 36 * dt; near = Math.min(near, d);
          if (d < Math.max(40, w * 0.12)) { b.flee = true; sfx.boop(); pp.poke(); pp.spin && 0; sc.burst(c.x, c.y, ['💫', '😵']); } }
        b.e.style.transform = `translate(${b.x}px,${b.y}px) translate(-50%,-50%) scaleX(${(c.x - b.x) > 0 ? 1 : -1})`; }
      bz.set(bs.length ? clamp(1.2 - near / (hh * 0.7), 0.12, 1) : 0, bs.length ? clamp(1 - near / hh, 0, 1) : 0);
    });
  }

  /* ---- спрячь игрушку от пчёл ---- */
  function beehide(toy, lv) {
    lv = lv || lvl('beehide'); const goal = Math.min(6, 2 + Math.ceil(lv / 2)), nb = Math.min(8, 3 + lv);
    const sc = scene(toy, { bg: 'meadow', scale: 0.26, floor: 0.8 }), pp = sc.pp; let ok = 0, hidden = -1, state2 = 'wait'; sc.hud('Ур. ' + lv + '  🏠 0/' + goal);
    const xs = [0.18, 0.5, 0.82], types = shuffle(['house', 'bush', 'tent', 'tree', 'rock', 'hay']).slice(0, 3); const spots = [];
    const bz = buzzer(); let swarm = [], tx = 0.5, near = 1e9, busy = false;
    const DEC = Games.decos || null;
    xs.forEach((x, i) => { const e = D('gspot deco'); e.innerHTML = (Games.deco ? Games.deco(types[i]) : ''); e.style.left = x * 100 + '%'; e.style.width = e.style.height = '120px'; e.addEventListener('pointerdown', ev => { ev.preventDefault(); goHide(i); }); sc.layer.append(e); spots.push(e); });
    const goHide = i => { if (busy) return; hidden = i; pp.goto(xs[i] - 0.5, 0, 700); sfx.whoosh(); spots[i].classList.add('wig'); setTimeout(() => spots[i].classList.remove('wig'), 400); };
    const round = async () => {
      for (let k = 0; k < 30 && !(pp.ready && pp.cw); k++) await sleep(100);
      const sz = Math.max(80, (pp.bb.y1 - pp.bb.y0) * pp.Hp * pp.xf.s * 1.2) + 'px'; spots.forEach(s => { s.style.width = s.style.height = sz; });
      hidden = -1; busy = false; pp.goto(0, 0, 500); await sleep(900); say(toy, pp, 'Ой, пчёлы! Прячься!');
      const w = sc.W(), hh = sc.H(); swarm.forEach(b => b.e.remove()); swarm = Array.from({ length: nb }, () => { const e = beeEl(); sc.layer.append(e); return { e, x: rnd(-0.1, 1.1) * w, y: -rnd(40, 200), ph: rnd(0, 6), ox: rnd(-50, 50), oy: rnd(-50, 30) }; });
      state2 = 'come';
    };
    sc.loop((dt, now) => {
      if (!sc.alive()) { bz.stop(); return; } const w = sc.W(), hh = sc.H(); if (!(pp.ready && pp.cw) || !swarm.length) { bz.set(0); return; }
      const toyP = pp.uvToScreen((pp.bb.x0 + pp.bb.x1) / 2, (pp.bb.y0 + pp.bb.y1) / 2); const isHid = hidden >= 0; near = 1e9;
      for (const b of swarm) {
        let gx, gy, sp = 150; if (state2 === 'leave') { gx = b.x < w / 2 ? -80 : w + 80; gy = -80; sp = 240; } else if (isHid && state2 === 'search') { gx = (xs[hidden] * w) + Math.sin(now / 700 + b.ph) * 150; gy = hh * 0.35 + Math.cos(now / 500 + b.ph) * 70; sp = 90; } else { gx = toyP.x + b.ox + Math.sin(now / 300 + b.ph) * 30; gy = toyP.y + b.oy + Math.cos(now / 260 + b.ph) * 30; sp = state2 === 'come' ? 110 : 170; }
        const dx = gx - b.x, dy = gy - b.y, d = Math.hypot(dx, dy) || 1; b.x += dx / d * Math.min(d, sp * dt * (state2 === 'search' ? 1 : 1)); b.y += dy / d * Math.min(d, sp * dt); near = Math.min(near, Math.hypot(toyP.x - b.x, toyP.y - b.y)); b.e.style.transform = `translate(${b.x}px,${b.y}px) translate(-50%,-50%) scaleX(${dx > 0 ? 1 : -1})`;
      }
      bz.set(state2 === 'leave' ? 0.35 : clamp(1.15 - near / (hh * 0.6), 0.2, 1), clamp(1 - near / hh, 0, 1));
      if (state2 === 'come' && near < Math.max(60, w * 0.18)) { state2 = isHid ? 'search' : 'attack'; if (state2 === 'attack') { busy = true; sfx.boop(); pp.poke(); pp.spin(); sc.burst(toyP.x, toyP.y, ['💫', '😵']); say(toy, pp, 'Ой-ой-ой!'); setTimeout(() => { if (state2 === 'attack') state2 = 'leave'; }, 2200); setTimeout(() => { if (sc.alive() && state2 === 'leave') again(); }, 4600); } else { setTimeout(() => { if (state2 === 'search') state2 = 'leave'; }, 2800); setTimeout(() => { if (sc.alive() && state2 === 'leave') success(); }, 4600); } }
    });
    const again = async () => { swarm.forEach(b => b.e.remove()); swarm = []; state2 = 'wait'; await sleep(600); round(); };
    const success = async () => {
      swarm.forEach(b => b.e.remove()); swarm = []; bz.set(0); state2 = 'wait'; ok++; sc.hud('Ур. ' + lv + '  🏠 ' + ok + '/' + goal); sfx.ding(); const e = spots[hidden]; e.classList.add('gone'); pp.poke(); pp.spin(); const r = e.getBoundingClientRect(); sc.burst(r.left + r.width / 2, r.top + r.height / 2); await sleep(900); sc.say();
      if (ok >= goal) { bz.stop(); return sc.win(() => beehide(toy, lv + 1), lv, 'beehide'); }
      await sleep(1200); e.classList.remove('gone'); round();
    };
    round();
  }


  /* ================= ДОКТОР ================= */
  // Фразы игрушки — здесь, в одном месте. spot: где болит; tool: чем лечить; ok: что говорит после лечения.
  const DOC = [
    { t: 'Ой-ой, у меня болит голова!', spot: 'head', tool: '🌡️', ok: 'Ура, голова больше не болит!' },
    { t: 'Ой, у меня болит животик!', spot: 'belly', tool: '🩺', ok: 'Ура, животик не болит!' },
    { t: 'Ой, я ударился! Больно!', spot: 'side', tool: '🩹', ok: 'Спасибо, уже не больно!' },
    { t: 'Ой, у меня болит зубик!', spot: 'mouth', tool: '🪥', ok: 'Ура, зубик здоровый!' },
    { t: 'Ой, у меня болит горлышко!', spot: 'neck', tool: '🍯', ok: 'Ура, горлышко не болит!' },
    { t: 'Ой, у меня болит ушко!', spot: 'ear', tool: '💧', ok: 'Ура, ушко не болит!' },
    { t: 'Ой, я поцарапал коленку!', spot: 'foot', tool: '🩹', ok: 'Спасибо, доктор!' }
  ];
  const TOOLS = ['🌡️', '🩺', '🩹', '🪥', '🍯', '💧'];
  function doctor(toy, lv) {
    lv = lv || lvl('doctor'); const rounds = 5, nopt = lv >= 6 ? 4 : lv >= 3 ? 3 : 2; let r = 0, busy = true, cur = null, pend = 0;
    const sc = scene(toy, { bg: 'candy', scale: 0.55, floor: 0.66 }), pp = sc.pp; sc.hud('Ур. ' + lv + '  🩺 0/' + rounds);
    const spot = D('gdspot', '❗'); spot.style.display = 'none'; sc.layer.append(spot); const tray = D('gtray'); sc.layer.append(tray);
    const geo = () => { const bb = pp.bb, eyes = toy.eyes || [], bw = bb.x1 - bb.x0, bh = bb.y1 - bb.y0, ex = eyes.length ? eyes.reduce((a, e) => a + e.x, 0) / eyes.length : (bb.x0 + bb.x1) / 2, ey = eyes.length ? eyes.reduce((a, e) => a + e.y, 0) / eyes.length : bb.y0 + bh * 0.3; return { bb, bw, bh, ex, ey, mouth: toy.mouth || { x: ex, y: ey + bh * 0.12 } }; };
    const where = k => { const g = geo(), bb = g.bb; switch (k) { case 'head': return [g.ex, bb.y0 + g.bh * 0.08]; case 'belly': return [(bb.x0 + bb.x1) / 2, bb.y0 + g.bh * 0.72]; case 'side': return [bb.x0 + g.bw * 0.14, bb.y0 + g.bh * 0.66]; case 'mouth': return [g.mouth.x, g.mouth.y]; case 'neck': return [g.ex, g.ey + (bb.y1 - g.ey) * 0.4]; case 'ear': return [bb.x0 + g.bw * 0.82, bb.y0 + g.bh * 0.14]; default: return [(bb.x0 + bb.x1) / 2 + g.bw * 0.18, bb.y1 - g.bh * 0.06]; } };
    const pos = () => { const [u, v] = where(cur.spot), p = pp.uvToScreen(u, v); return p; };
    const ask = async () => {
      busy = true; cur = pick(DOC); tray.innerHTML = ''; spot.style.display = 'none'; const tools = shuffle([cur.tool, ...shuffle(TOOLS.filter(t => t !== cur.tool)).slice(0, nopt - 1)]);
      tools.forEach(t => { const e = D('gfood', t); tray.append(e); K.dragify(e, { start: ev => { e.classList.add('drag'); e.style.position = 'fixed'; e.style.zIndex = 30; mv(ev); }, move: mv, end: ev => { e.classList.remove('drag'); e.style.position = ''; e.style.zIndex = ''; e.style.left = e.style.top = ''; drop(t, e, ev); } }); function mv(ev) { e.style.left = ev.clientX - 34 + 'px'; e.style.top = ev.clientY - 34 + 'px'; } });
      await sleep(500); for (let k = 0; k < 30 && !(pp.ready && pp.cw); k++) await sleep(100); spot.style.display = 'block'; pp.poke(); await new Promise(res => { say(toy, pp, cur.t, res); setTimeout(res, 3500); }); busy = false;
    };
    const drop = async (t, e, ev) => {
      if (busy || !cur) return; const rr = sc.root.getBoundingClientRect(), p = pos(), g = geo(), R = Math.max(60, Math.max(g.bw * pp.Wp, g.bh * pp.Hp) * pp.xf.s * 0.28);
      if (Math.hypot(ev.clientX - rr.left - p.x, ev.clientY - rr.top - p.y) > R) return;
      if (t !== cur.tool) { sfx.boop(); e.classList.remove('wig'); void e.offsetWidth; e.classList.add('wig'); return; }
      busy = true; e.remove(); sfx.ding(); spot.textContent = '✅'; sc.burst(p.x, p.y, ['💖', '✨', '🩹']); pp.spin(); r++; sc.hud('Ур. ' + lv + '  🩺 ' + r + '/' + rounds);
      await new Promise(res => { say(toy, pp, cur.ok, res); setTimeout(res, 3500); }); await sleep(500); spot.textContent = '❗'; if (r >= rounds) return sc.win(() => doctor(toy, lv + 1), lv, 'doctor'); ask();
    };
    sc.loop(() => { if (!cur || !pp.ready || !pp.cw) return; const p = pos(); spot.style.left = p.x + 'px'; spot.style.top = p.y + 'px'; });
    ask();
  }

  Games.register({ id: 'doctor', icon: '🩺', name: 'Доктор', one: true }, doctor);

  /* ================= ПРУД: увернись от пиявок ================= */
  function leeches(toy, lv) {
    lv = lv || lvl('leeches'); const T = Math.min(40, 16 + lv * 3), n = Math.min(6, 2 + Math.ceil(lv / 2)), spd = 55 + Math.min(45, lv * 5);
    const sc = scene(toy, { bg: 'pond', scale: 0.3, floor: 0.5 }), pp = sc.pp; let left = T, done = false, tx = null, ty = null, stun = 0, flipDir = 1; const W = sc.W(), H = sc.H();
    sc.hud('Ур. ' + lv + '  🐛 ' + T + ' c');
    const fx = D('gpondfx'); for (let i = 0; i < 8; i++) { const l = D('glily'); const sz = rnd(46, 96); l.style.width = l.style.height = sz + 'px'; l.style.left = rnd(0, 0.92) * W + 'px'; l.style.top = rnd(0.18, 0.92) * H + 'px'; l.style.animationDelay = rnd(0, 3) + 's'; fx.append(l); } sc.root.insertBefore(fx, sc.host);
    const cv = document.createElement('canvas'); cv.className = 'gcv'; cv.width = W; cv.height = H; cv.style.pointerEvents = 'none'; sc.layer.append(cv); const c = cv.getContext('2d');
    const NS = 9, GAP = 10; const mk = () => { const left2 = Math.random() < 0.5, x = left2 ? -30 : W + 30, y = rnd(0.25, 0.9) * H; return { seg: Array.from({ length: NS }, (_, i) => ({ x: x - (left2 ? 1 : -1) * i * GAP, y })), ph: rnd(0, 6), flee: 0, dir: left2 ? 1 : -1 }; };
    const L = Array.from({ length: n }, mk);
    const set = e => { const p = rel(sc, e); tx = p.x; ty = p.y; };
    sc.root.addEventListener('pointerdown', e => { if (e.target.closest('.gback')) return; const p = rel(sc, e); for (const l of L) if (Math.hypot(l.seg[0].x - p.x, l.seg[0].y - p.y) < 40) { l.flee = 1.8; sfx.pop(); sc.burst(p.x, p.y, ['💨', '💦']); return; } set(e); });
    sc.root.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') set(e); });
    let blip = 0;
    sc.loop((dt, now) => {
      if (!sc.alive()) return; if (!(pp.ready && pp.cw)) return;
      const bb = pp.bb, cen = pp.uvToScreen((bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2), toyW = (bb.x1 - bb.x0) * pp.Wp * pp.xf.s, toyH = (bb.y1 - bb.y0) * pp.Hp * pp.xf.s;
      if (tx !== null) { const k = Math.min(1, dt * (stun > 0 ? 1.5 : 6)); const dx = (tx - cen.x) * k, dy = (ty - cen.y) * k; pp.xf.x += dx / W; pp.xf.y += dy / H; if (Math.abs(dx) > 0.4) pp.xf.flip = dx < 0; }
      stun = Math.max(0, stun - dt); blip -= dt; if (blip <= 0) { blip = rnd(0.8, 2); tone(rnd(300, 500), rnd(500, 800), 0.12, 'sine', 0.05); }
      const R = Math.max(30, toyW * 0.32);
      for (const l of L) {
        const h0 = l.seg[0]; let dx = cen.x - h0.x, dy = cen.y - h0.y; const d = Math.hypot(dx, dy) || 1; if (l.flee > 0) { l.flee -= dt; dx = -dx; dy = -dy; }
        const sp = spd * (l.flee > 0 ? 1.7 : 1), px = -dy / d, py = dx / d, wob = Math.sin(now / 170 + l.ph) * 45;
        h0.x += (dx / d * sp + px * wob) * dt; h0.y += (dy / d * sp + py * wob) * dt;
        for (let i = 1; i < NS; i++) { const a = l.seg[i - 1], b = l.seg[i], ddx = b.x - a.x, ddy = b.y - a.y, dd = Math.hypot(ddx, ddy) || 1; if (dd > GAP) { b.x = a.x + ddx / dd * GAP; b.y = a.y + ddy / dd * GAP; } }
        if (l.flee <= 0 && Math.hypot(cen.x - h0.x, cen.y - h0.y) < R + 8) { l.flee = 1.6; stun = 0.8; sfx.boop(); pp.poke(); sc.burst(cen.x, cen.y, ['💦', '😵']); }
        if (l.flee > 0 && (h0.x < -80 || h0.x > W + 80 || h0.y < -80 || h0.y > H + 80)) { Object.assign(l, mk()); }
      }
      c.clearRect(0, 0, W, H);
      for (const l of L) { for (let i = NS - 1; i >= 0; i--) { const s = l.seg[i], r = 3.5 + 6 * Math.sin(Math.PI * (i + 0.6) / (NS + 0.4)); c.fillStyle = i % 2 ? '#15110d' : '#241b14'; c.beginPath(); c.arc(s.x, s.y, r, 0, 7); c.fill(); } const h0 = l.seg[0], nx = l.seg[1]; const a = Math.atan2(h0.y - nx.y, h0.x - nx.x); c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(l.seg[3].x - 1, l.seg[3].y - 2, 2.2, 0, 7); c.fill(); for (const sd of [-1, 1]) { c.fillStyle = '#fff'; c.beginPath(); c.arc(h0.x + Math.cos(a) * 3 + Math.cos(a + 1.57) * 3.2 * sd, h0.y + Math.sin(a) * 3 + Math.sin(a + 1.57) * 3.2 * sd, 2.3, 0, 7); c.fill(); c.fillStyle = '#000'; c.beginPath(); c.arc(h0.x + Math.cos(a) * 4 + Math.cos(a + 1.57) * 3.2 * sd, h0.y + Math.sin(a) * 4 + Math.sin(a + 1.57) * 3.2 * sd, 1, 0, 7); c.fill(); } }
      if (!done) { left -= dt; sc.hud('Ур. ' + lv + '  🐛 ' + Math.max(0, Math.ceil(left)) + ' c'); if (left <= 0) { done = true; sfx.win(); sc.burst(cen.x, cen.y, ['⭐', '✨', '💖']); pp.spin(); setTimeout(() => sc.win(() => leeches(toy, lv + 1), lv, 'leeches'), 700); } }
    });
  }

  Games.register({ id: 'leeches', icon: '🐛', name: 'Пруд: пиявки', one: true }, leeches);
  Games.register({ id: 'fishing', icon: '🎣', name: 'Рыбалка', one: true }, fishing);
  Games.register({ id: 'tower', icon: '🧱', name: 'Башня', one: true }, tower);
  Games.register({ id: 'shadow', icon: '🌑', name: 'Найди тень', one: true }, shadow);
  Games.register({ id: 'popup', icon: '🎯', name: 'Выскочки', one: false }, popup);
  Games.register({ id: 'bees', icon: '🐝', name: 'Пчёлы: хлопай!', one: true }, bees);
  Games.register({ id: 'beehide', icon: '🏠', name: 'Пчёлы: спрячь!', one: true }, beehide);
})();
