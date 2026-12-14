'use strict';
/* dress.js — «Наряди игрушку» (одежда как наклейка, которая сидит на игрушке) и «Спокойной ночи» (вечерний ритуал по шагам).
   Одежда рисуется по силуэту игрушки: цветная ткань обтягивает тело, головные уборы и очки привязаны к глазам. Слои двигаются вместе с игрушкой. */
(() => {
  const K = Games.kit, { scene, sfx, tone, rnd, pick, shuffle, sleep, lvl, dragify, rel } = K;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const cvs = (w, hh) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(hh)); return c; };
  const say = (toy, pp, t, cb) => { try { speak({ t, lang: 'ru' }, toy, pp, cb); } catch (e) { cb && cb(); } };
  const canFilter = (() => { try { return 'filter' in document.createElement('canvas').getContext('2d'); } catch (e) { return false; } })();

  /* ---------- узоры ткани ---------- */
  function pattern(ctx, it) {
    const c = cvs(48, 48), x = c.getContext('2d');
    x.fillStyle = it.col; x.fillRect(0, 0, 48, 48);
    if (it.pat === 'stripes') { x.fillStyle = it.col2 || '#fff'; x.fillRect(0, 0, 48, 12); x.fillRect(0, 24, 48, 12); }
    else if (it.pat === 'dots') { x.fillStyle = it.col2 || '#fff'; [[12, 12], [36, 36], [36, -2], [12, 50], [-2, 36], [50, 12]].forEach(([a, b]) => { x.beginPath(); x.arc(a, b, 6, 0, 7); x.fill(); }); }
    else if (it.pat === 'stars') {
      x.fillStyle = it.col2 || '#ffe27a';
      [[12, 12, 7], [36, 34, 6], [38, 8, 3], [8, 38, 3]].forEach(([a, b, r]) => { x.beginPath(); for (let i = 0; i < 10; i++) { const ang = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; x.lineTo(a + Math.cos(ang) * rr, b + Math.sin(ang) * rr); } x.closePath(); x.fill(); });
    }
    return ctx.createPattern(c, 'repeat');
  }

  /* ---------- вещи ---------- */
  // slot: head / face / neck / body / ear1 / ear2. draw(ctx, G, it) рисует в координатах картинки игрушки (пиксели)
  const ITEMS = {
    party: { ico: '🎉', slot: 'head', draw(x, G) { const w = G.hw * 0.52, hh = G.hw * 0.72, cx = G.cx, y = G.top + G.d * 0.55; x.save(); x.translate(cx, y); x.rotate(-0.12); const g = x.createLinearGradient(-w / 2, 0, w / 2, 0); g.addColorStop(0, '#ff6fa8'); g.addColorStop(1, '#ff3f86'); x.fillStyle = g; x.beginPath(); x.moveTo(-w / 2, 0); x.lineTo(0, -hh); x.lineTo(w / 2, 0); x.closePath(); x.fill(); x.save(); x.clip(); x.strokeStyle = '#ffe27a'; x.lineWidth = w * 0.1; for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(-w / 2, -hh * i * 0.24 + 6); x.lineTo(w / 2, -hh * i * 0.24 - 10); x.stroke(); } x.restore(); x.fillStyle = '#ffe27a'; x.beginPath(); x.arc(0, -hh, w * 0.1, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.ellipse(0, 2, w / 2, w * 0.07, 0, 0, 7); x.fill(); x.restore(); } },
    tophat: { ico: '🎩', slot: 'head', draw(x, G) { const w = G.hw * 0.52, hh = G.hw * 0.5, cx = G.cx, y = G.top + G.d * 0.6; x.save(); x.translate(cx, y); x.rotate(0.07); x.fillStyle = '#26262e'; x.fillRect(-w / 2, -hh, w, hh); x.beginPath(); x.ellipse(0, -hh, w / 2, w * 0.1, 0, 0, 7); x.fillStyle = '#3a3a46'; x.fill(); x.fillStyle = '#c93a4d'; x.fillRect(-w / 2, -hh * 0.3, w, hh * 0.2); x.fillStyle = '#26262e'; x.beginPath(); x.ellipse(0, 0, w * 0.78, w * 0.12, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,.15)'; x.fillRect(-w * 0.35, -hh, w * 0.1, hh * 0.7); x.restore(); } },
    crown: { ico: '👑', slot: 'head', draw(x, G) { const w = G.hw * 0.54, hh = G.hw * 0.36, cx = G.cx, y = G.top + G.d * 0.55; x.save(); x.translate(cx, y); x.rotate(-0.05); const g = x.createLinearGradient(0, -hh, 0, 0); g.addColorStop(0, '#ffe680'); g.addColorStop(1, '#e9a91a'); x.fillStyle = g; x.strokeStyle = '#b87a10'; x.lineWidth = 3; x.beginPath(); x.moveTo(-w / 2, 0); x.lineTo(-w / 2, -hh * 0.55); x.lineTo(-w / 4, -hh * 0.25); x.lineTo(0, -hh); x.lineTo(w / 4, -hh * 0.25); x.lineTo(w / 2, -hh * 0.55); x.lineTo(w / 2, 0); x.closePath(); x.fill(); x.stroke(); [['#e63b5a', -w / 4], ['#3b8be6', 0], ['#3bd16f', w / 4]].forEach(([c, dx]) => { x.fillStyle = c; x.beginPath(); x.arc(dx, -hh * 0.2, hh * 0.1, 0, 7); x.fill(); }); x.restore(); } },
    sunhat: { ico: '👒', slot: 'head', draw(x, G) { const w = G.hw * 1.2, cx = G.cx, y = G.top + G.d * 0.55; x.save(); x.translate(cx, y); x.fillStyle = '#e8c76a'; x.strokeStyle = '#b08d2e'; x.lineWidth = 3; x.beginPath(); x.ellipse(0, 0, w / 2, w * 0.13, -0.04, 0, 7); x.fill(); x.stroke(); x.beginPath(); x.moveTo(-w * 0.27, 0); x.quadraticCurveTo(-w * 0.27, -w * 0.4, 0, -w * 0.4); x.quadraticCurveTo(w * 0.27, -w * 0.4, w * 0.27, 0); x.closePath(); x.fill(); x.stroke(); x.fillStyle = '#ff6a8a'; x.fillRect(-w * 0.27, -w * 0.1, w * 0.54, w * 0.06); x.restore(); } },
    night: { ico: '🌙', slot: 'head', draw(x, G) { const w = G.hw * 0.7, cx = G.cx, y = G.top + G.d * 0.55; x.save(); x.translate(cx, y); x.fillStyle = '#6f8bff'; x.strokeStyle = '#4558c9'; x.lineWidth = 3; x.beginPath(); x.moveTo(-w / 2, 0); x.quadraticCurveTo(-w * 0.45, -w * 0.7, w * 0.1, -w * 0.75); x.quadraticCurveTo(w * 0.7, -w * 0.7, w * 0.62, -w * 0.15); x.quadraticCurveTo(w * 0.5, -w * 0.5, w * 0.3, -w * 0.3); x.lineTo(w / 2, 0); x.closePath(); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.beginPath(); x.ellipse(0, 2, w / 2, w * 0.08, 0, 0, 7); x.fill(); x.beginPath(); x.arc(w * 0.62, -w * 0.15, w * 0.1, 0, 7); x.fill(); x.fillStyle = '#ffe27a'; [[-0.2, -0.3], [0.05, -0.5], [0.25, -0.2]].forEach(([a, b]) => { x.beginPath(); x.arc(w * a, w * b, w * 0.035, 0, 7); x.fill(); }); x.restore(); } },
    bow: { ico: '🎀', slot: 'ear1', draw(x, G) { const s = G.d * 1.25, cx = G.cx + G.hw * 0.36, y = G.top + G.d * 0.55; x.save(); x.translate(cx, y); x.rotate(0.35); x.fillStyle = '#ff5f9b'; x.strokeStyle = '#c93274'; x.lineWidth = 3; [-1, 1].forEach(sd => { x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(sd * s * 0.6, -s * 0.7, sd * s * 0.95, -s * 0.2); x.quadraticCurveTo(sd * s * 0.9, s * 0.55, 0, 0); x.fill(); x.stroke(); }); x.fillStyle = '#ff3f86'; x.beginPath(); x.arc(0, 0, s * 0.2, 0, 7); x.fill(); x.stroke(); x.restore(); } },
    flower: { ico: '🌸', slot: 'ear2', draw(x, G) { const s = G.d * 0.55, cx = G.cx - G.hw * 0.36, y = G.top + G.d * 0.6; x.save(); x.translate(cx, y); for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; x.fillStyle = '#ffb3d1'; x.strokeStyle = '#e0709f'; x.lineWidth = 2; x.beginPath(); x.arc(Math.cos(a) * s * 0.8, Math.sin(a) * s * 0.8, s * 0.65, 0, 7); x.fill(); x.stroke(); } x.fillStyle = '#ffd84d'; x.beginPath(); x.arc(0, 0, s * 0.5, 0, 7); x.fill(); x.restore(); } },
    sun: { ico: '🕶️', slot: 'face', draw(x, G) { const E = G.eyes, r = G.d * 0.5; x.save(); x.strokeStyle = '#1b1b22'; x.lineWidth = G.d * 0.08; x.lineCap = 'round'; x.beginPath(); x.moveTo(E[0].x + r * 0.9, E[0].y); x.lineTo(E[1].x - r * 0.9, E[1].y); x.stroke(); x.beginPath(); x.moveTo(E[0].x - r * 0.9, E[0].y); x.lineTo(E[0].x - r * 1.9, E[0].y - r * 0.15); x.moveTo(E[1].x + r * 0.9, E[1].y); x.lineTo(E[1].x + r * 1.9, E[1].y - r * 0.15); x.stroke(); E.forEach(e => { const g = x.createLinearGradient(e.x, e.y - r, e.x, e.y + r); g.addColorStop(0, '#3a3a48'); g.addColorStop(1, '#101018'); x.fillStyle = g; x.strokeStyle = '#101018'; x.beginPath(); x.ellipse(e.x, e.y, r * 1.05, r * 0.92, 0, 0, 7); x.fill(); x.stroke(); x.fillStyle = 'rgba(255,255,255,.4)'; x.beginPath(); x.ellipse(e.x - r * 0.35, e.y - r * 0.35, r * 0.28, r * 0.14, -0.6, 0, 7); x.fill(); }); x.restore(); } },
    glasses: { ico: '👓', slot: 'face', draw(x, G) { const E = G.eyes, r = G.d * 0.5; x.save(); x.strokeStyle = '#c0392b'; x.lineWidth = G.d * 0.07; x.lineCap = 'round'; E.forEach(e => { x.fillStyle = 'rgba(210,235,255,.25)'; x.beginPath(); x.arc(e.x, e.y, r * 1.05, 0, 7); x.fill(); x.stroke(); }); x.beginPath(); x.moveTo(E[0].x + r * 1.05, E[0].y); x.quadraticCurveTo((E[0].x + E[1].x) / 2, E[0].y - r * 0.4, E[1].x - r * 1.05, E[1].y); x.moveTo(E[0].x - r * 1.05, E[0].y); x.lineTo(E[0].x - r * 1.8, E[0].y - r * 0.1); x.moveTo(E[1].x + r * 1.05, E[1].y); x.lineTo(E[1].x + r * 1.8, E[1].y - r * 0.1); x.stroke(); x.restore(); } },
    scarf: { ico: '🧣', slot: 'neck', draw(x, G) { const w = G.hw * 0.86, hh = G.d * 0.55, cx = G.cx, y = G.neck; x.save(); x.translate(cx, y); const pat = x.createPattern((() => { const c = cvs(36, 36), q = c.getContext('2d'); q.fillStyle = '#e84a5f'; q.fillRect(0, 0, 36, 36); q.fillStyle = '#fff'; q.fillRect(0, 0, 36, 9); q.fillRect(0, 18, 36, 9); return c; })(), 'repeat'); x.fillStyle = pat; x.strokeStyle = '#a9283c'; x.lineWidth = 3; x.beginPath(); x.moveTo(-w / 2, -hh * 0.3); x.quadraticCurveTo(0, hh * 0.9, w / 2, -hh * 0.3); x.lineTo(w / 2, hh * 0.3); x.quadraticCurveTo(0, hh * 1.5, -w / 2, hh * 0.3); x.closePath(); x.fill(); x.stroke(); x.save(); x.translate(w * 0.22, hh * 0.9); x.rotate(0.15); x.fillRect(0, 0, hh * 0.9, G.d * 1.5); x.strokeRect(0, 0, hh * 0.9, G.d * 1.5); x.restore(); x.restore(); } },
    tie: { ico: '🦋', slot: 'neck', draw(x, G) { const s = G.d * 0.9, cx = G.cx, y = G.neck + G.d * 0.25; x.save(); x.translate(cx, y); x.fillStyle = '#3d7bff'; x.strokeStyle = '#1f4cc2'; x.lineWidth = 3; [-1, 1].forEach(sd => { x.beginPath(); x.moveTo(0, 0); x.lineTo(sd * s, -s * 0.55); x.lineTo(sd * s, s * 0.55); x.closePath(); x.fill(); x.stroke(); }); x.fillStyle = '#5a93ff'; x.beginPath(); x.arc(0, 0, s * 0.22, 0, 7); x.fill(); x.stroke(); x.restore(); } },
    tee: { ico: '👕', slot: 'body', body: true, col: '#4aa3f0', col2: '#ffffff', pat: 'stripes', hem: 0.72 },
    dress: { ico: '👗', slot: 'body', body: true, col: '#ff8fb8', col2: '#ffffff', pat: 'dots', hem: 0.93, skirt: true },
    pj: { ico: '🌙', slot: 'body', body: true, col: '#7a93ff', col2: '#ffe27a', pat: 'stars', hem: 1.0, buttons: true }
  };
  Object.keys(ITEMS).forEach(k => ITEMS[k].id = k);

  /* ---------- геометрия игрушки в пикселях исходной картинки ---------- */
  function geom(pp, toy) {
    const iw = pp.iw, ih = pp.ih, bb = pp.bb, E = (toy.eyes || []).map(e => ({ x: e.x * iw, y: e.y * ih }));
    const bw = (bb.x1 - bb.x0) * iw, bh = (bb.y1 - bb.y0) * ih; let eyes, d;
    if (E.length >= 2) { eyes = [E[0], E[1]]; d = Math.hypot(E[1].x - E[0].x, E[1].y - E[0].y); if (eyes[0].x > eyes[1].x) eyes = [eyes[1], eyes[0]]; }
    else { const c = E[0] || { x: (bb.x0 + bb.x1) / 2 * iw, y: bb.y0 * ih + bh * 0.3 }; d = bw * 0.22; eyes = [{ x: c.x - d / 2, y: c.y }, { x: c.x + d / 2, y: c.y }]; }
    const cx = (eyes[0].x + eyes[1].x) / 2, cy = (eyes[0].y + eyes[1].y) / 2, hw = clamp(d * 3.2, bw * 0.4, bw * 0.98), top = Math.max(bb.y0 * ih, cy - d * 1.6);
    return { iw, ih, bw, bh, d, cx, cy, hw, top, neck: cy + d * 1.55, bot: bb.y1 * ih, x0: bb.x0 * iw, x1: bb.x1 * iw, eyes };
  }

  /* ---------- одежда на тело: ткань по силуэту, с тенью и воротником ---------- */
  function bodyLayer(pp, G, it, k) {
    const rw = Math.round(G.iw * k), rh = Math.round(G.ih * k), top = G.neck - G.d * 0.1, bot = G.neck + (G.bot - G.neck) * it.hem;
    const M = cvs(rw, rh), mx = M.getContext('2d'); mx.drawImage(pp.src, 0, 0, rw, rh);
    mx.globalCompositeOperation = 'destination-in'; mx.fillStyle = '#000'; mx.fillRect(0, top * k, rw, (bot - top) * k);
    const C = cvs(rw, rh), c = C.getContext('2d'); c.fillStyle = pattern(c, it); c.save(); c.scale(k * 1.6, k * 1.6); c.fillRect(0, 0, rw / k / 1.6, rh / k / 1.6); c.restore();
    c.globalCompositeOperation = 'destination-in'; c.drawImage(M, 0, 0);
    if (canFilter) { const T = cvs(rw, rh), t = T.getContext('2d'); t.filter = 'grayscale(1) brightness(1.9) contrast(.7)'; t.drawImage(pp.src, 0, 0, rw, rh); c.globalCompositeOperation = 'multiply'; c.drawImage(T, 0, 0); c.globalCompositeOperation = 'destination-in'; c.drawImage(M, 0, 0); }
    c.globalCompositeOperation = 'source-atop';
    const g = c.createLinearGradient(0, top * k, 0, bot * k); g.addColorStop(0, 'rgba(255,255,255,.16)'); g.addColorStop(0.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.26)'); c.fillStyle = g; c.fillRect(0, top * k, rw, (bot - top) * k);
    const sg = c.createLinearGradient(G.x0 * k, 0, G.x1 * k, 0); sg.addColorStop(0, 'rgba(0,0,0,.2)'); sg.addColorStop(0.25, 'rgba(0,0,0,0)'); sg.addColorStop(0.75, 'rgba(0,0,0,0)'); sg.addColorStop(1, 'rgba(0,0,0,.2)'); c.fillStyle = sg; c.fillRect(0, top * k, rw, (bot - top) * k);
    c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(0, (bot - G.d * 0.14) * k, rw, G.d * 0.14 * k);                                       // подгиб края
    c.fillStyle = 'rgba(255,255,255,.95)'; c.fillRect(0, (top + G.d * 0.02) * k, rw, G.d * 0.34 * k); c.fillStyle = 'rgba(0,0,0,.1)'; c.fillRect(0, (top + G.d * 0.36) * k, rw, G.d * 0.05 * k);   // воротник
    if (it.buttons || it.id === 'tee') { c.fillStyle = it.id === 'tee' ? '#fff' : '#ffe27a'; for (let i = 1; i <= 3; i++) { c.beginPath(); c.arc(G.cx * k, (G.neck + G.d * (0.7 + i * 0.5)) * k, G.d * 0.09 * k, 0, 7); c.fill(); } }
    return C;
  }
  function itemLayer(pp, toy, it) {
    const G = geom(pp, toy), k = Math.min(1.25, 760 / Math.max(G.iw, G.ih));
    if (it.body) return { cv: bodyLayer(pp, G, it, k), k };
    const C = cvs(G.iw * k, G.ih * k), x = C.getContext('2d'); x.scale(k, k); x.shadowColor = 'rgba(0,0,0,.28)'; x.shadowBlur = 7 * k; x.shadowOffsetY = 3 * k; it.draw(x, G); return { cv: C, k };
  }

  /* ---------- шкаф: слои одежды, которые двигаются вместе с игрушкой ---------- */
  function wardrobe(sc, pp, toy) {
    const worn = {}; let popAt = 0;
    const wrap = h('div', { class: 'gwardrobe' }); sc.layer.append(wrap);
    const place = () => {
      if (!pp.ready || !pp.cw) return;
      const xf = pp.xf, mm = pp.m, pz = pp.pz, W = pp.Wp, H = pp.Hp, bx = (pp.bb.x0 + pp.bb.x1) / 2 * W, by = pp.bb.y1 * H, flip = xf.flip ? -1 : 1;
      const sqT = pp.sq + 0.007 * Math.sin(pp.t * 2.6), sx = 1 - 0.6 * sqT, sy = 1 + sqT, xr = xf.r + mm.rot * flip + pz.r, tx = (xf.x + pz.x + mm.dx) * pp.cw, ty = (xf.y + pz.y) * pp.ch, lift = -(pp.hop + mm.bob) * H;
      Object.values(worn).forEach(o => {
        const pop = o.pop > 0 ? 1 + 0.35 * Math.sin(o.pop * Math.PI) : 1; o.pop = Math.max(0, o.pop - 0.05);
        o.el.style.cssText = `left:${pp.R.x}px;top:${pp.R.y}px;width:${W}px;height:${H}px;transform-origin:${bx}px ${by}px;transform:translate(${tx}px,${ty}px) rotate(${xr}rad) scale(${flip * xf.s},${xf.s}) translate(0,${lift}px) scale(${sx * pop},${sy * pop})`;
      });
    };
    const unwear = slot => { const o = worn[slot]; if (!o) return; o.el.remove(); delete worn[slot]; };
    const wear = it => {
      if (!pp.ready || !pp.cw) return false;
      unwear(it.slot); const { cv } = itemLayer(pp, toy, it); cv.className = 'gworncv'; wrap.append(cv); worn[it.slot] = { it, el: cv, pop: 1 }; place();
      const G = geom(pp, toy), p = pp.uvToScreen(G.cx / G.iw, (it.slot === 'body' ? G.neck + G.d : G.top + G.d * 0.5) / G.ih); sc.burst(p.x, p.y, ['✨', '💖', '⭐']);
      return true;
    };
    const clear = () => Object.keys(worn).forEach(unwear);
    return { worn, wear, unwear, clear, place, has: id => Object.values(worn).some(o => o.it.id === id), count: () => Object.keys(worn).length };
  }

  /* ================= НАРЯДИ ИГРУШКУ ================= */
  function dress(toy) {
    const sc = scene(toy, { bg: 'party', scale: 0.62, floor: 0.66 }), pp = sc.pp; const W0 = wardrobe(sc, pp, toy); let praised = false;
    sc.hud('🎩 0'); const tray = h('div', { class: 'gwtray' }); sc.layer.append(tray);
    const chips = h('div', { class: 'gchips' }); sc.layer.append(chips);
    const drawChips = () => { chips.innerHTML = ''; Object.values(W0.worn).forEach(o => chips.append(h('button', { class: 'gchip', 'aria-label': 'Снять', onclick: () => { W0.unwear(o.it.slot); sfx.boop(); drawChips(); upd(); } }, o.it.ico, h('span', {}, '✕')))); };
    const upd = () => { sc.hud('🎩 ' + W0.count()); drawChips(); };
    const mkTray = it => {
      const t = h('div', { class: 'gfood gwi' }, it.ico); tray.append(t);
      dragify(t, {
        start: e => { t.classList.add('drag'); t.style.position = 'fixed'; t.style.zIndex = 60; mv(e); }, move: mv,
        end: e => {
          t.classList.remove('drag'); t.style.position = ''; t.style.zIndex = ''; t.style.left = t.style.top = '';
          if (!pp.ready || !pp.cw) return; const r = sc.root.getBoundingClientRect(), bb = pp.bb, c = pp.uvToScreen((bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2), rad = Math.max((bb.x1 - bb.x0) * pp.Wp, (bb.y1 - bb.y0) * pp.Hp) * pp.xf.s * 0.7 + 30;
          if (Math.hypot(e.clientX - r.left - c.x, e.clientY - r.top - c.y) < rad) {
            if (W0.has(it.id)) return;
            const prev = W0.worn[it.slot]; if (prev) { mkTray(prev.it); }
            t.remove(); W0.wear(it); sfx.ding(); pp.poke(); upd();
            if (W0.count() >= 3 && !praised) { praised = true; sfx.win(); pp.act('dance2', { ms: 3200 }); sc.say(); sc.burst(sc.W() / 2, sc.H() * 0.3, ['✨', '💖', '🎉']); }
          }
        }
      });
      function mv(e) { t.style.left = e.clientX - 34 + 'px'; t.style.top = e.clientY - 34 + 'px'; }
    };
    const ORDER = ['party', 'tophat', 'crown', 'sunhat', 'bow', 'flower', 'sun', 'glasses', 'scarf', 'tie', 'tee', 'dress'];
    ORDER.forEach(id => mkTray(ITEMS[id]));
    sc.loop(() => W0.place());
  }

  /* ================= СПОКОЙНОЙ НОЧИ: вечерний ритуал ================= */
  function bed(toy, lv) {
    lv = lv || lvl('bed'); const sc = scene(toy, { bg: 'party', scale: 0.56, floor: 0.7 }), pp = sc.pp, W = sc.W(), H = sc.H(); const W0 = wardrobe(sc, pp, toy);
    const STEPS = [['🧹', 'Уберём игрушки'], ['🪥', 'Почистим зубки'], ['👕', 'Наденем пижаму'], ['🛏️', 'Ложимся'], ['💡', 'Выключим свет'], ['🌙', 'Укроемся']]; let step = 0, alive = () => sc.alive();
    const hud = () => sc.hud(STEPS.map((s, i) => i < step ? '✅' : i === step ? s[0] : '▫️').join(' '));
    const cap = h('div', { class: 'gcap' }); sc.layer.append(cap); const say2 = t => { cap.textContent = t; };
    const D = (cls, html) => { const e = h('div', { class: cls }); if (html) e.innerHTML = html; return e; };
    const ready = async () => { for (let k = 0; k < 60 && !(pp.ready && pp.cw); k++) await sleep(100); };
    const next = async (msg) => { step++; hud(); sfx.ding(); pp.act('jump'); sc.burst(W / 2, H * 0.35, ['✨', '⭐']); await sleep(900); };
    const pivot = () => { const bx = (pp.bb.x0 + pp.bb.x1) / 2, p = pp.uvToScreen(bx, pp.bb.y1); return { x: p.x, y: p.y }; };

    /* --- 1. уборка --- */
    const clean = () => new Promise(async res => {
      const box = D('gtoybox', '<svg viewBox="0 0 120 90"><path d="M8 30h104l-8 56H16z" fill="#e8a14b" stroke="#a8671d" stroke-width="4" stroke-linejoin="round"/><rect x="4" y="16" width="112" height="20" rx="6" fill="#f4bf6a" stroke="#a8671d" stroke-width="4"/><path d="M40 52l40 0" stroke="#a8671d" stroke-width="5" stroke-linecap="round"/></svg>');
      box.style.cssText = `left:${W * 0.04}px;top:${H * 0.76}px;width:${Math.min(150, W * 0.36)}px`; sc.layer.append(box);
      const TOYS = ['🧸', '🚗', '🧱', '📘', '⚽', '🪀'].slice(0, 5); let left = TOYS.length;
      say2('Помоги убрать игрушки в коробку'); say(toy, pp, 'Ой, как много игрушек! Давай уберём их в коробку!');
      TOYS.forEach((e, i) => {
        const t = h('div', { class: 'gmess' }, e); const x = W * (0.12 + 0.76 * ((i * 0.37 + 0.1) % 1)), y = H * (0.66 + 0.16 * ((i * 0.61) % 1)); t.style.left = x + 'px'; t.style.top = y + 'px'; t.style.transform = `rotate(${(i - 2) * 25}deg)`; sc.layer.append(t); const home = { x, y };
        dragify(t, {
          start: e2 => { t.style.zIndex = 50; t.style.transition = 'none'; mv(e2); }, move: mv,
          end: e2 => { const q = rel(sc, e2), b = box.getBoundingClientRect(), r = sc.root.getBoundingClientRect(); if (e2.clientX > b.left - 10 && e2.clientX < b.right + 10 && e2.clientY > b.top - 30 && e2.clientY < b.bottom + 10) { t.style.transition = 'transform .35s,opacity .35s,left .35s,top .35s'; t.style.left = b.left - r.left + b.width / 2 + 'px'; t.style.top = b.top - r.top + 20 + 'px'; t.style.transform = 'scale(.2)'; t.style.opacity = 0; sfx.pop(); box.classList.remove('wig'); void box.offsetWidth; box.classList.add('wig'); setTimeout(() => t.remove(), 400); sc.burst(q.x, q.y, ['✨']); left--; cap.style.opacity = 0.0; if (left <= 0) { say(toy, pp, 'Порядок! Молодцы!'); setTimeout(() => { box.style.transition = 'opacity .5s'; box.style.opacity = 0; setTimeout(() => box.remove(), 600); }, 900); res(); } } else { t.style.transition = 'left .3s,top .3s'; t.style.left = home.x + 'px'; t.style.top = home.y + 'px'; } }
        });
        function mv(e2) { const q = rel(sc, e2); t.style.left = q.x + 'px'; t.style.top = q.y + 'px'; t.style.transform = 'rotate(0)'; }
      });
    });

    /* --- 2. зубки --- */
    const teeth = () => new Promise(async res => {
      sc.root.className = 'gview bath'; say2('Почисти зубки щёткой'); say(toy, pp, 'Пора чистить зубки!');
      const mouth = () => { const m = toy.mouth; if (m && pp.ready) return pp.uvToScreen(m.x, m.y); const G = geom(pp, toy); return pp.uvToScreen(G.cx / G.iw, (G.cy + G.d * 1.1) / G.ih); };
      const brush = h('div', { class: 'gbrush' }, '🪥'); brush.style.left = W * 0.7 + 'px'; brush.style.top = H * 0.82 + 'px'; sc.layer.append(brush); const home = { x: W * 0.7, y: H * 0.82 };
      let scrub = 0, last = null, active = false; const need = Math.max(700, W * 2.2);
      dragify(brush, {
        start: e => { active = true; last = null; brush.style.transition = 'none'; mv(e); }, move: mv,
        end: async () => { active = false; pp.talk(false); if (scrub < need) { brush.style.transition = 'left .3s,top .3s'; brush.style.left = home.x + 'px'; brush.style.top = home.y + 'px'; } }
      });
      function mv(e) {
        const q = rel(sc, e); brush.style.left = q.x + 'px'; brush.style.top = q.y + 'px'; const m = mouth();
        if (Math.hypot(q.x - m.x, q.y - m.y) < Math.max(60, pp.Wp * 0.18)) {
          if (last) scrub += Math.hypot(q.x - last.x, q.y - last.y); last = q; pp.talk(true); pp.drive(0.5, 0.75, 0);
          if (Math.random() < 0.35) { const b = h('div', { class: 'gfoam' }); b.style.left = m.x + rnd(-26, 26) + 'px'; b.style.top = m.y + rnd(-16, 16) + 'px'; b.style.width = b.style.height = rnd(10, 24) + 'px'; sc.layer.append(b); setTimeout(() => b.remove(), 1400); }
          if (Math.random() < 0.15) sfx.rub();
          if (scrub >= need && !teeth.done) { teeth.done = true; active = false; pp.talk(false); brush.remove(); finish(); }
        } else { pp.talk(false); last = null; }
      }
      const finish = async () => { sc.burst(mouth().x, mouth().y, ['✨', '🦷', '💖']); sfx.win(); say2('Теперь пополоскай — нажми на стаканчик'); const cup = h('div', { class: 'gcupw pulse' }, '🥤'); cup.style.left = W * 0.74 + 'px'; cup.style.top = H * 0.78 + 'px'; sc.layer.append(cup); cup.addEventListener('pointerdown', async e => { e.preventDefault(); cup.remove(); sfx.whoosh(); for (let i = 0; i < 8; i++) { const b = h('div', { class: 'gfoam' }); b.style.left = mouth().x + rnd(-30, 30) + 'px'; b.style.top = mouth().y + rnd(-20, 20) + 'px'; b.style.width = b.style.height = rnd(14, 28) + 'px'; sc.layer.append(b); setTimeout(() => b.remove(), 1200); } pp.act('shake'); await sleep(900); say(toy, pp, 'Зубки чистые! Ам-ам!'); sc.burst(mouth().x, mouth().y, ['✨', '😁']); await sleep(1300); res(); }); };
      teeth.done = false;
    });

    /* --- 3. пижама --- */
    const pyjamas = () => new Promise(async res => {
      sc.root.className = 'gview party'; say2('Надень пижаму и колпачок'); say(toy, pp, 'Давай наденем пижаму!');
      const tray = h('div', { class: 'gwtray' }); sc.layer.append(tray); const need = new Set(['pj', 'night']);
      const mk = it => {
        const t = h('div', { class: 'gfood gwi' }, it.ico); tray.append(t);
        dragify(t, {
          start: e => { t.classList.add('drag'); t.style.position = 'fixed'; t.style.zIndex = 60; mv(e); }, move: mv,
          end: e => {
            t.classList.remove('drag'); t.style.position = ''; t.style.zIndex = ''; t.style.left = t.style.top = ''; const r = sc.root.getBoundingClientRect(), bb = pp.bb, c = pp.uvToScreen((bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2), rad = Math.max((bb.x1 - bb.x0) * pp.Wp, (bb.y1 - bb.y0) * pp.Hp) * pp.xf.s * 0.7 + 30;
            if (Math.hypot(e.clientX - r.left - c.x, e.clientY - r.top - c.y) >= rad) return;
            if (!need.has(it.id)) { sfx.boop(); pp.act('shake'); say(toy, pp, 'Это не для сна!'); return; }
            t.remove(); W0.wear(it); sfx.ding(); pp.poke(); need.delete(it.id); if (!need.size) { say(toy, pp, 'Ура, я в пижамке!'); setTimeout(() => { tray.remove(); res(); }, 1400); }
          }
        });
        function mv(e) { t.style.left = e.clientX - 34 + 'px'; t.style.top = e.clientY - 34 + 'px'; }
      };
      shuffle(['pj', 'night', 'party', 'sun']).forEach(id => mk(ITEMS[id]));
    });

    /* --- 4. ложимся --- */
    let bedEl = null, L = null;
    const lieDown = () => new Promise(async res => {
      sc.root.className = 'gview party'; say2('Нажми на кроватку'); say(toy, pp, 'Я хочу спать!');
      const full = (pp.bb.y1 - pp.bb.y0) * pp.Hp, sf = clamp((W * 0.94 - 120) / full, 0.35, 0.85), phpx = full * sf, bedW = Math.min(W * 0.96, phpx + 120), bl = (W - bedW) / 2, top = H * 0.8;
      bedEl = D('gbed pulse'); bedEl.style.cssText = `left:${bl}px;top:${top}px;width:${bedW}px;height:${H * 0.11}px`; bedEl.innerHTML = '<div class="gbed-mat"></div><div class="gbed-pil"></div><div class="gbed-leg l"></div><div class="gbed-leg r"></div>'; sc.root.insertBefore(bedEl, sc.host);
      const go = async e => {
        e.preventDefault(); bedEl.removeEventListener('pointerdown', go); bedEl.classList.remove('pulse'); cap.textContent = '';
        const bx = (pp.bb.x0 + pp.bb.x1) / 2, py = pp.uvToScreen(bx, pp.bb.y1), tgtX = bl + 84 + phpx, walkX = (tgtX - py.x) / pp.cw;
        await new Promise(r => pp.walkTo(clamp(walkX + 0.0, -0.5, 0.5), 0, r)); pp.setScale(sf);
        const pv = pivot(), tgtY = top + H * 0.02 - Math.max(34, (pp.bb.x1 - pp.bb.x0) * pp.Wp * sf * 0.42);
        pp.setPose({ r: -Math.PI / 2 + 0.03, x: (tgtX - pv.x) / pp.cw, y: (tgtY - pv.y) / pp.ch }); sfx.boop(); await sleep(1300); L = { bl, bedW, tx: tgtX, ty: tgtY, len: phpx, top, sf }; res();
      };
      bedEl.addEventListener('pointerdown', go);
    });

    /* --- 5+6. свет и одеяло --- */
    const lightsCover = () => new Promise(async res => {
      let lampOff = false, covered = false; say2('Выключи свет и укрой игрушку'); say(toy, pp, 'Спокойной ночи... Укрой меня, пожалуйста');
      const night = D('gb-night'), stars = D('gb-stars'), moon = D('gb-moon', '<svg viewBox="0 0 100 100"><path d="M62 6a44 44 0 1 0 34 66A36 36 0 1 1 62 6z" fill="#ffe9a0"/></svg>'), lamp = D('gb-lamp pulse', '<div class="gb-glow"></div><svg viewBox="0 0 80 110"><path d="M18 8h44l12 46H6z" fill="#ffd84d" stroke="#d9a520" stroke-width="3" stroke-linejoin="round"/><rect x="36" y="54" width="8" height="34" fill="#9a8a7a"/><ellipse cx="40" cy="96" rx="22" ry="9" fill="#b49a82"/></svg>');
      for (let i = 0; i < 16; i++) { const s = D('gb-star'); s.style.left = rnd(3, 95) + '%'; s.style.top = rnd(3, 38) + '%'; s.style.animationDelay = rnd(0, 3) + 's'; s.style.fontSize = rnd(8, 16) + 'px'; s.textContent = '✦'; stars.append(s); }
      moon.style.right = '12%'; lamp.style.top = H * 0.3 + 'px'; sc.layer.append(night, stars, moon, lamp);
      const blanket = D('gb-blanket pulse', '<div class="gb-fold"></div>'); const Bw = L.len * 0.75, Bh = Math.max(110, (pp.bb.x1 - pp.bb.x0) * pp.Wp * L.sf * 1.15); blanket.style.width = Bw + 'px'; blanket.style.height = Bh + 'px'; blanket.style.zIndex = 40;
      const park = { x: W - 70, y: H * 0.45 }; const put = (x, y, k) => { blanket.style.left = x + 'px'; blanket.style.top = y + 'px'; blanket.style.setProperty('--k', k); }; put(park.x, park.y, 0.4); sc.layer.append(blanket);
      const tgt = { x: L.tx - L.len * 0.4, y: L.ty };
      const tryEnd = async () => {
        if (!lampOff || !covered) return; pp.sleep(true); sfx.lullaby(); await sleep(400); say(toy, pp, 'Спокойной ночи!');
        for (let i = 0; i < 5; i++) { const z = D('gb-z'); z.textContent = i % 2 ? 'z' : 'Z'; z.style.left = L.tx - L.len + i * 12 + 'px'; z.style.top = L.ty - 40 + 'px'; z.style.animationDelay = i * 1.1 + 's'; sc.layer.append(z); setTimeout(() => z.remove(), 8000); }
        say2(''); await sleep(2600); res({ lamp, night, stars, moon, blanket });
      };
      lamp.addEventListener('pointerdown', e => { e.preventDefault(); if (lampOff) return; lampOff = true; sfx.boop(); lamp.classList.remove('pulse'); lamp.classList.add('off'); night.style.opacity = 1; stars.style.opacity = 1; tryEnd(); });
      dragify(blanket, {
        start: e => { blanket.classList.remove('pulse'); blanket.classList.add('lift'); mv(e); }, move: mv,
        end: e => { blanket.classList.remove('lift'); const q = rel(sc, e); if (Math.hypot(q.x - tgt.x, q.y - tgt.y) < Math.max(140, L.len * 0.7)) { covered = true; put(tgt.x, tgt.y, 1); blanket.style.transform = 'translate(-50%,-50%) rotate(-90deg) scale(1)'; sfx.ding(); tryEnd(); } else { put(park.x, park.y, 0.4); } }
      });
      function mv(e) { const q = rel(sc, e); put(q.x, q.y, 0.7); }
    });

    const run = async () => {
      await ready(); hud(); pp.poke(); await clean(); if (!alive()) return; await next();
      await teeth(); if (!alive()) return; await next();
      await pyjamas(); if (!alive()) return; await next();
      await lieDown(); if (!alive()) return; await next();
      const o = await lightsCover(); if (!alive()) return; step = 5; hud();
      const wake = h('button', { class: 'gb-sun', 'aria-label': 'Разбудить' }, '☀️'); sc.layer.append(wake);
      wake.addEventListener('click', async () => { wake.remove(); pp.sleep(false); pp.setPose(null); pp.setScale(1); o.night.style.opacity = 0; o.stars.style.opacity = 0; o.blanket.remove(); sc.root.className = 'gview sky'; if (bedEl) bedEl.remove(); sc.burst(W / 2, H * 0.3, ['☀️', '✨', '💖']); sfx.win(); await sleep(500); pp.act('dance1', { ms: 2400 }); sc.say(); await sleep(1600); step = 6; sc.win(() => bed(toy, lv + 1), lv, 'bed'); });
    };
    run();
    sc.loop(() => W0.place());
  }

  Games.register({ id: 'dress', icon: '🎩', name: 'Наряди игрушку', one: true }, dress);
  Games.register({ id: 'bed', icon: '🌙', name: 'Спокойной ночи', one: true }, bed);
  Games.wardrobe = { wardrobe, ITEMS, geom };
})();
