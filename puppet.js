'use strict';
/* puppet.js — «оживление» игрушки: вырезание фона + сетчатая деформация на WebGL.
   Лицо двигается целиком: челюсть, щёки и уголки рта тянутся под звук (и/э — шире, у/о — «трубочкой»), глаза щурятся, брови приподнимаются,
   тело дышит, наклоняется и подпрыгивает. */

const sstep = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

/* ================= вырезание фона ================= */
function imageToCanvas(src, maxSide) {
  const W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
  const s = Math.min(1, maxSide / Math.max(W, H));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * s)); c.height = Math.max(1, Math.round(H * s));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c;
}

// Автовырезание: цвет фона берём по краям кадра, затем заливкой от краёв убираем всё, что на него похоже.
function autoCutMask(imgData, tol) {
  const w = imgData.width, h = imgData.height, d = imgData.data, n = w * h;
  const ring = [];
  const pushPx = (x, y) => { const i = (y * w + x) * 4; ring.push([d[i], d[i + 1], d[i + 2]]); };
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.012));
  for (let x = 0; x < w; x += 2) for (let b = 0; b < band; b++) { pushPx(x, b); pushPx(x, h - 1 - b); }
  for (let y = 0; y < h; y += 2) for (let b = 0; b < band; b++) { pushPx(b, y); pushPx(w - 1 - b, y); }
  const med = k => { const a = ring.map(p => p[k]).sort((x, y) => x - y); return a[a.length >> 1]; };
  const bg = [med(0), med(1), med(2)];
  const dist = i => { const o = i * 4; const dr = d[o] - bg[0], dg = d[o + 1] - bg[1], db = d[o + 2] - bg[2]; return Math.sqrt(dr * dr + dg * dg + db * db); };
  const isBg = new Uint8Array(n), stack = new Int32Array(n); let sp = 0;
  const seed = i => { if (!isBg[i] && dist(i) < tol) { isBg[i] = 1; stack[sp++] = i; } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (sp) {
    const i = stack[--sp], x = i % w, y = (i / w) | 0;
    if (x > 0) seed(i - 1); if (x < w - 1) seed(i + 1); if (y > 0) seed(i - w); if (y < h - 1) seed(i + w);
  }
  // оставляем только крупные связные куски переднего плана
  const lab = new Int32Array(n); const areas = [0]; let nl = 0;
  for (let s = 0; s < n; s++) {
    if (isBg[s] || lab[s]) continue;
    nl++; let a = 0; lab[s] = nl; stack[sp++] = s;
    while (sp) {
      const i = stack[--sp]; a++; const x = i % w, y = (i / w) | 0;
      const tryN = j => { if (!isBg[j] && !lab[j]) { lab[j] = nl; stack[sp++] = j; } };
      if (x > 0) tryN(i - 1); if (x < w - 1) tryN(i + 1); if (y > 0) tryN(i - w); if (y < h - 1) tryN(i + w);
    }
    areas[nl] = a;
  }
  const maxA = Math.max(0, ...areas);
  let m = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (lab[i] && areas[lab[i]] >= maxA * 0.06) m[i] = 255;
  // убираем кайму фона: сжатие на 1 пиксель, затем лёгкое размытие края
  const er = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!m[i]) continue;
    const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || !m[i - 1] || !m[i + 1] || !m[i - w] || !m[i + w];
    er[i] = edge ? 0 : 255;
  }
  const out = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, c = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; s += er[yy * w + xx]; c++; }
    out[y * w + x] = Math.round(s / c);
  }
  return out;
}

function maskToCanvas(orig, mask) {
  const w = orig.width, h = orig.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const id = orig.getContext('2d').getImageData(0, 0, w, h);
  for (let i = 0; i < w * h; i++) id.data[i * 4 + 3] = mask[i];
  ctx.putImageData(id, 0, 0);
  return c;
}

function maskFromCanvas(cv) {
  const w = cv.width, h = cv.height, id = cv.getContext('2d').getImageData(0, 0, w, h);
  const m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) m[i] = id.data[i * 4 + 3];
  return m;
}

function paintMask(mask, w, h, cx, cy, r, restore) {
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(h - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dd = Math.hypot(x - cx, y - cy); if (dd > r) continue;
    const k = sstep((dd - r * 0.6) / (r * 0.4));      // 0 в центре .. 1 на краю
    const i = y * w + x;
    if (restore) mask[i] = Math.max(mask[i], Math.round(255 * (1 - k)));
    else mask[i] = Math.min(mask[i], Math.round(255 * k));
  }
}

function alphaBBox(cv) {
  const w = cv.width, h = cv.height, d = cv.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return { x0: 0, y0: 0, x1: 1, y1: 1 };
  return { x0: x0 / w, y0: y0 / h, x1: (x1 + 1) / w, y1: (y1 + 1) / h };
}

/* ================= «живая» игрушка ================= */
class Puppet {
  /* host — div с position:relative; toy — данные игрушки; opts.edit — режим настройки (без сцены и без движения) */
  constructor(host, toy, opts = {}) {
    this.host = host; this.toy = toy; this.edit = !!opts.edit; this.animate = !this.edit;
    this.alive = true; this.ready = false; this.raf = 0;
    host.textContent = '';
    const mk = () => { const c = document.createElement('canvas'); c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'; host.append(c); return c; };
    this.bg = mk(); this.cv = mk(); this.ov = this.edit ? mk() : null;
    this.bgx = this.bg.getContext('2d'); this.ovx = this.ov ? this.ov.getContext('2d') : null;
    this.initGL();
    // состояние анимации
    this.t = 0; this.last = performance.now();
    this.blink = 0; this.blinkStart = -1; this.nextBlink = performance.now() + 1500;
    this.hop = 0; this.hopV = 0; this.sq = 0; this.sqV = 0; this.lean = 0; this.leanV = 0;
    this.J = 0; this.Jt = 0; this.nextSyl = 0; this.speaking = false; this.nod = 0;
    this.o = 0; this.w = 0; this.rd = 0;                 // сглаженная форма рта: раскрытие, растяжение (и/э), округление (у/о)
    this.tg = { o: 0, w: 0, r: 0 }; this.extT = -1e9;   // целевая форма (её задаёт озвучка через drive)
    this.en = 0; this.prevTo = 0; this.lastOn = 0;
    this.opt = opts;                                       // game: масштаб/пол/без сцены для мини-игр
    this.xf = { x: 0, y: 0, s: 1, r: 0, flip: false }; this.tw = null; this.spinT = -1; this.floppy = null; this.asleep = false; this.lastStep = 0;
    this.mo = null; this.m = { on: 0, rot: 0, bob: 0, dx: 0, legL: 0, legR: 0, armL: 0, armR: 0, sx: 0 }; this.pose = null; this.pz = { r: 0, x: 0, y: 0 };
    this.gx = 0; this.gy = 0; this.gtx = 0; this.gty = 0; this.nextGaze = performance.now() + 1500; this.lookUntil = 0;   // направление взгляда
    this._rs = () => this.resize();
    window.addEventListener('resize', this._rs);
    this.loop = this.loop.bind(this);
    const src = opts.src; if (src) this.setSource(src);
    else { const img = new Image(); img.onload = () => { if (this.alive) this.setSource(img); }; img.src = toy.cut || toy.photo; }
  }

  /* ---------- WebGL ---------- */
  initGL() {
    const opt = { alpha: true, premultipliedAlpha: true, antialias: false };
    const gl = this.cv.getContext('webgl', opt) || this.cv.getContext('experimental-webgl', opt);
    this.gl = gl || null;
    if (!gl) { this.c2 = this.cv.getContext('2d'); return; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 aPos;attribute vec2 aUV;uniform vec2 uRes;varying vec2 vUV;void main(){vec2 q=aPos/uRes*2.0-1.0;gl_Position=vec4(q.x,-q.y,0.0,1.0);vUV=aUV;}'));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, 'precision mediump float;uniform sampler2D uTex;varying vec2 vUV;void main(){gl_FragColor=texture2D(uTex,vUV);}'));
    gl.linkProgram(p); gl.useProgram(p);
    this.prog = p; this.locPos = gl.getAttribLocation(p, 'aPos'); this.locUV = gl.getAttribLocation(p, 'aUV'); this.locRes = gl.getUniformLocation(p, 'uRes');
    this.posBuf = gl.createBuffer(); this.uvBuf = gl.createBuffer(); this.idxBuf = gl.createBuffer(); this.tex = gl.createTexture();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.cv.addEventListener('webglcontextlost', e => e.preventDefault());
  }

  stop() {
    this.alive = false; cancelAnimationFrame(this.raf); window.removeEventListener('resize', this._rs);
    try { const ext = this.gl && this.gl.getExtension('WEBGL_lose_context'); ext && ext.loseContext(); } catch (e) { }
  }

  /* ---------- картинка ---------- */
  setSource(src) {
    this.src = src;
    this.iw = src.naturalWidth || src.width; this.ih = src.naturalHeight || src.height; this.ar = this.iw / this.ih;
    this.bb = (this.toy.cut || (src.getContext && this.edit)) ? this.safeBBox(src) : { x0: 0, y0: 0, x1: 1, y1: 1 };
    const gl = this.gl;
    if (gl) {
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    if (!this.ready) { this.ready = true; this.rebuild(); this.resize(); this.raf = requestAnimationFrame(this.loop); }
    else this.updateBBox();
  }
  safeBBox(src) {
    try {
      let cv = src;
      if (!cv.getContext) { cv = document.createElement('canvas'); cv.width = src.naturalWidth; cv.height = src.naturalHeight; cv.getContext('2d').drawImage(src, 0, 0); }
      return alphaBBox(cv);
    } catch (e) { return { x0: 0, y0: 0, x1: 1, y1: 1 }; }
  }
  updateBBox() { if (this.toy.cut || this.src.getContext) this.bb = this.safeBBox(this.src); this.layout(); }

  /* ---------- сетка ---------- */
  rebuild() {
    const t = this.toy, ar = this.ar || 1;
    const X = new Set(), Y = new Set();
    for (let i = 0; i <= 14; i++) { X.add(i / 14); Y.add(i / 14); }
    const r = t.eyeR || 0.05;
    for (const e of t.eyes || []) for (const k of [-2.6, -2, -1.4, -0.8, -0.4, 0, 0.4, 0.8, 1.4, 2, 2.6]) { X.add(e.x + k * r); Y.add(e.y + k * r * ar); }
    // над глазами — несколько строк для бровей
    for (const e of t.eyes || []) for (const k of [-3.2, -3.8]) Y.add(e.y + k * r * ar);
    const mw = t.mouthW || 0.08; this.mw = mw;
    const m = t.mouth; let seam = null;
    if (m) {
      seam = m.y; this.jawDepth = Math.max(0.09, 2.4 * mw * ar); this.jawAmp = 0.75 * mw * ar;
      for (const k of [-2.6, -2.1, -1.8, -1.35, -1, -0.7, -0.45, -0.22, 0, 0.22, 0.45, 0.7, 1, 1.35, 1.8, 2.1, 2.6]) X.add(m.x + k * mw);
      for (const f of [0.02, 0.05, 0.1, 0.17, 0.27, 0.4, 0.6, 0.85, 1]) Y.add(m.y + f * this.jawDepth);
      for (const f of [0.15, 0.35, 0.6]) Y.add(m.y - f * this.jawDepth * 0.5);
      Y.add(seam);
    }
    const norm = (S, keep) => {
      const a = [...S].map(v => Math.min(1, Math.max(0, v))).sort((p, q) => p - q), o = [];
      for (const v of a) {
        if (keep != null && Math.abs(v - keep) < 0.004 && v !== keep) continue;
        if (o.length && v - o[o.length - 1] < 0.004) { if (keep != null && v === keep) o[o.length - 1] = v; continue; }
        o.push(v);
      }
      return o;
    };
    this.xs = norm(X); const ys = norm(Y, seam);
    this.rows = [];
    for (const v of ys) {
      if (seam != null && v === seam) { this.rows.push({ v, seam: 1 }); this.rows.push({ v, seam: 2 }); } // 1 — верхняя губа, 2 — нижняя
      else this.rows.push({ v, seam: 0 });
    }
    const nx = this.xs.length, R = this.rows.length; this.nx = nx;
    const uv = new Float32Array(nx * R * 2);
    for (let j = 0; j < R; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 2; uv[k] = this.xs[i]; uv[k + 1] = this.rows[j].v; }
    const idx = [];
    for (let j = 0; j < R - 1; j++) {
      if (this.rows[j].seam === 1 && this.rows[j + 1].seam === 2) continue;   // щель рта — дырка
      for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; idx.push(a, b, c, b, d, c); }
    }
    // линия рта может быть наклонной и изогнутой (улыбка): строки сетки возле рта идут вдоль неё, поэтому щель рта повторяет линию на фото
    this.cOff = new Float32Array(nx * R); this.mS = t.mouthS || 0; this.mSag = t.mouthSag || 0;
    if (m && (this.mS || this.mSag)) {
      for (let j = 0; j < R; j++) {
        const dv = Math.abs(this.rows[j].v - m.y) / (this.jawDepth * 0.9), by = 1 - sstep((dv - 0.25) / 1.2);
        if (by <= 0) continue;
        for (let i = 0; i < nx; i++) {
          const dx = this.xs[i] - m.x, bx = 1 - sstep((Math.abs(dx) / mw - 1.5) / 2.5);
          this.cOff[j * nx + i] = by * bx * (this.mS * dx + this.mSag * Math.max(0, 1 - (dx / (mw * 1.1)) ** 2));
        }
      }
      for (let j = 0; j < R; j++) for (let i = 0; i < nx; i++) uv[(j * nx + i) * 2 + 1] = Math.min(1, Math.max(0, uv[(j * nx + i) * 2 + 1] + this.cOff[j * nx + i]));
    }
    this.pos = new Float32Array(nx * R * 2); this.nIdx = idx.length;
    const gl = this.gl;
    if (gl) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf); gl.bufferData(gl.ARRAY_BUFFER, this.pos.byteLength, gl.DYNAMIC_DRAW);
    }
    this.seamRowUp = this.rows.findIndex(r => r.seam === 1);
  }

  /* ---------- размеры и расположение ---------- */
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cw = this.host.clientWidth; this.ch = this.host.clientHeight; this.dpr = dpr;
    for (const c of [this.bg, this.cv, this.ov]) if (c) { c.width = Math.max(1, Math.round(this.cw * dpr)); c.height = Math.max(1, Math.round(this.ch * dpr)); }
    this.layout();
  }
  layout() {
    const cw = this.cw, ch = this.ch; if (!cw || !this.iw) return;
    const iw = this.iw, ih = this.ih, bb = this.bb;
    if (this.edit) {
      const pad = 6; this.s = Math.min((cw - 2 * pad) / iw, (ch - 2 * pad) / ih);
      this.R = { x: (cw - iw * this.s) / 2, y: (ch - ih * this.s) / 2 }; this.floorY = null;
    } else {
      const bw = (bb.x1 - bb.x0), bh = (bb.y1 - bb.y0);
      this.s = Math.min(cw * 0.86 / (iw * bw), ch * 0.6 / (ih * bh)) * (this.opt.scale || 1);
      this.floorY = ch * (this.opt.floor || 0.8);
      this.R = { x: cw / 2 - (bb.x0 + bb.x1) / 2 * iw * this.s, y: this.floorY - bb.y1 * ih * this.s };
    }
    this.Wp = iw * this.s; this.Hp = ih * this.s;
  }
  toRel(clientX, clientY) {
    const b = this.host.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (clientX - b.left - this.R.x) / this.Wp)), y: Math.min(1, Math.max(0, (clientY - b.top - this.R.y) / this.Hp)) };
  }

  /* ---------- управление ---------- */
  talk(on) { this.speaking = on; if (!on) { this.Jt = 0; this.tg.o = this.tg.w = this.tg.r = 0; } else { this.nextSyl = 0; this.extT = -1e9; } }
  // озвучка сообщает целевую форму рта: o — раскрытие 0..1, w — «и/э» 0..1, r — «у/о» 0..1
  drive(o, w, r) { this.tg.o = o; this.tg.w = w; this.tg.r = r; this.extT = performance.now(); }
  poke() {                       // мгновенная реакция на касание
    this.hopV = 0.8; this.sqV -= 1.1; this.leanV += (Math.random() < 0.5 ? -1 : 1) * 0.5;
    this.blinkStart = performance.now(); this.nextBlink = this.blinkStart + 2500;
  }
  beat() { this.nextSyl = 0; }   // начало нового слова
  blinkNow() { this.blinkStart = performance.now(); }

  /* ---------- анимация ---------- */
  step(dt, now) {
    this.t += dt; const t = this.t;
    if (!this.animate) { this.blink = 0; this.J = 0; this.o = this.w = this.rd = this.en = 0; this.gx = this.gy = 0; this.hop = this.sq = this.lean = this.nod = 0; return; }
    // моргание
    if (this.blinkStart < 0 && now > this.nextBlink) this.blinkStart = now;
    if (this.blinkStart >= 0) {
      const p = (now - this.blinkStart) / 190;
      if (p >= 1) { this.blinkStart = -1; this.blink = 0; this.nextBlink = now + (Math.random() < 0.2 ? 230 : 2200 + Math.random() * 3200); }
      else this.blink = sstep(p < 0.38 ? p / 0.38 : (1 - p) / 0.62);
    }
    // речь: форма рта приходит от озвучки (drive); если её нет — случайные слоги
    const ext = this.speaking && (now - this.extT) < 300;
    if (this.speaking && !ext) {
      if (t >= this.nextSyl) {
        if (Math.random() < 0.15) { this.Jt = 0; this.nextSyl = t + 0.1 + Math.random() * 0.12; }
        else { this.Jt = 0.3 + Math.random() * 0.7; this.nextSyl = t + 0.12 + Math.random() * 0.13; this.sqV += 0.25 * this.Jt; }
      }
      this.tg.o = this.Jt; this.tg.w = 0.5 * Math.max(0, Math.sin(t * 5.3)) * this.Jt; this.tg.r = 0.5 * Math.max(0, Math.sin(t * 3.1 + 2)) * this.Jt;
    } else if (!this.speaking) { this.tg.o = this.tg.w = this.tg.r = 0; }
    else if (this.tg.o - this.prevTo > 0.3 && t - this.lastOn > 0.09) { this.sqV += 0.22 * this.tg.o; this.lastOn = t; }   // начало слога — лёгкий толчок телом
    this.prevTo = this.tg.o;
    this.o += (this.tg.o - this.o) * (1 - Math.exp(-dt * (this.tg.o > this.o ? 30 : 18)));
    this.w += (this.tg.w - this.w) * (1 - Math.exp(-dt * 16));
    this.rd += (this.tg.r - this.rd) * (1 - Math.exp(-dt * 16));
    this.en += (this.o - this.en) * (1 - Math.exp(-dt * 6));
    this.J = this.o;
    // пружины (шаги по 1/120 c для устойчивости)
    let rest = dt;
    while (rest > 0) {
      const h = Math.min(rest, 1 / 120); rest -= h;
      this.sqV += (-230 * this.sq - 15 * this.sqV) * h; this.sq += this.sqV * h;
      const lt = (this.speaking ? 0.014 * Math.sin(t * 2.3) : 0.006 * Math.sin(t * 0.8));
      this.leanV += (-70 * (this.lean - lt) - 7.5 * this.leanV) * h; this.lean += this.leanV * h;
      if (this.hop > 0 || this.hopV > 0) {
        this.hopV -= 7 * h; this.hop += this.hopV * h;
        if (this.hop <= 0) { if (this.hopV < -0.25) this.sqV -= 0.9 + (-this.hopV) * 1.6; this.hop = 0; this.hopV = 0; }
      }
    }
    this.nod = this.o * 0.012;
    // перемещение с «шагами»-подпрыгиваниями, кружение, падение, сон
    if (this.tw) {
      const q = Math.min(1, (now - this.tw.t0) / this.tw.ms), e = q * q * (3 - 2 * q), xf = this.xf;
      xf.x = this.tw.x0 + (this.tw.x1 - this.tw.x0) * e; xf.y = this.tw.y0 + (this.tw.y1 - this.tw.y0) * e;
      if (Math.abs(this.tw.x1 - this.tw.x0) > 0.01) xf.flip = this.tw.x1 < this.tw.x0;
      if (q < 1 && this.hop === 0 && t - this.lastStep > 0.26 && !(this.mo && this.mo.name === 'walk')) { this.hopV = 0.42; this.sqV -= 0.35; this.lastStep = t; }
      if (q >= 1) { const cb = this.tw.done; this.tw = null; cb && cb(); }
    }
    if (this.spinT >= 0) { const q = (now - this.spinT) / 700; if (q >= 1) { this.spinT = -1; this.xf.r = 0; } else this.xf.r = Math.PI * 2 * (q * q * (3 - 2 * q)); }
    if (this.floppy) { const q = (now - this.floppy.t0) / 1100; if (q >= 1) { this.floppy = null; this.xf.r = 0; } else this.xf.r = this.floppy.dir * 1.35 * Math.sin(Math.min(1, q * 1.15) * Math.PI) * (1 - 0.15 * q); }
    if (this.asleep) { this.blink = 0.96; this.nextBlink = now + 1000; this.sqV += (0.0 - this.sqV) * 0.1; }
    this.stepMotion(dt, now);
    // взгляд: иногда оглядывается, а если ребёнок коснулся экрана — смотрит туда
    if (now > this.lookUntil && now > this.nextGaze) {
      if (Math.random() < 0.45) { this.gtx = 0; this.gty = 0; } else { this.gtx = (Math.random() - 0.5) * 1.5; this.gty = (Math.random() - 0.5) * 0.8; }
      this.nextGaze = now + 1200 + Math.random() * 3000;
    }
    if (this.lookUntil && now > this.lookUntil) { this.lookUntil = 0; this.gtx = 0; this.gty = 0; }
    this.gx += (this.gtx - this.gx) * (1 - Math.exp(-dt * 13)); this.gy += (this.gty - this.gy) * (1 - Math.exp(-dt * 13));
  }
  /* ---------- движения всего тела: ходьба, танцы, приветствие, прыжок ---------- */
  // act('walk'|'dance1'|'dance2'|'dance3'|'wave'|'jump'|'nod'|'shake'|'clap'|'sway', {ms}) ; act(null) — остановить
  act(name, o) {
    o = o || {};
    if (!name) { if (this.mo) this.mo.end = performance.now(); return; }
    const ONE = { wave: 2400, jump: 900, nod: 1100, shake: 1100, clap: 2000 };
    this.mo = { name, t0: performance.now(), ms: o.ms || ONE[name] || 0, end: 0, done: o.done || null, beat: -1, tune: o.tune !== false };
  }
  isActing() { return !!(this.mo && !this.mo.end); }
  setPose(p) { this.pose = p || null; }    // { r, x, y } — поза лёжа/сидя: поворот (рад) и сдвиг (доли сцены)
  stepMotion(dt, now) {
    const m = this.m, mo = this.mo, k = 1 - Math.exp(-dt * 9);
    let T = { rot: 0, bob: 0, dx: 0, legL: 0, legR: 0, armL: 0, armR: 0, sx: 0 }, on = 0;
    if (mo) {
      const el = (now - mo.t0) / 1000, ph = el * (mo.name === 'walk' ? 2.7 : 2.0), S = Math.sin(ph * Math.PI), A = Math.abs(S);
      if (mo.end) { if (now - mo.end > 260) { const cb = mo.done; this.mo = null; cb && cb(); } }
      else if (mo.ms && now - mo.t0 > mo.ms) { mo.end = now; }
      else {
        on = 1;
        const beat = Math.floor(ph);
        if (beat !== mo.beat) { mo.beat = beat; if (mo.name === 'walk' || mo.name === 'dance2' || mo.name === 'dance3') { this.sqV -= 0.28; if (mo.tune) this.stepTick && this.stepTick(mo.name, beat); } }
        switch (mo.name) {
          case 'walk': T.rot = S * 0.075; T.bob = A * 0.03; T.legL = Math.max(0, S); T.legR = Math.max(0, -S); T.armL = -S * 0.5; T.armR = S * 0.5; break;
          case 'sway': case 'dance1': { const q = Math.sin(el * 2.6); T.rot = q * 0.2; T.dx = q * 0.02; T.bob = (1 - Math.cos(el * 5.2)) * 0.008; T.armL = Math.max(0, q) * 1.2 + 0.2; T.armR = Math.max(0, -q) * 1.2 + 0.2; T.legL = Math.max(0, -q) * 0.6; T.legR = Math.max(0, q) * 0.6; break; }
          case 'dance2': T.bob = A * 0.055; T.rot = S * 0.06; T.armL = A * 1.4; T.armR = A * 1.4; T.legL = Math.max(0, S) * 0.7; T.legR = Math.max(0, -S) * 0.7; break;
          case 'dance3': { T.rot = Math.sin(el * 11) * 0.22; T.dx = Math.sin(el * 5.5) * 0.012; T.bob = Math.abs(Math.sin(el * 11)) * 0.02; T.armL = 0.5 + Math.sin(el * 11) * 0.9; T.armR = 0.5 - Math.sin(el * 11) * 0.9; if (beat % 6 === 5 && this.spinT < 0 && now - (mo.sp || 0) > 1500) { this.spinT = now; mo.sp = now; } break; }
          case 'wave': { const q = Math.min(1, el / 0.3); T.armR = q * (1.5 + 0.6 * Math.sin(el * 14)); T.rot = -0.05 * q; T.sx = 0; break; }
          case 'clap': { T.armL = T.armR = A * 1.2; T.bob = A * 0.01; T.rot = Math.sin(ph * Math.PI * 0.5) * 0.05; break; }
          case 'jump': { const q = el / 0.9; if (q < 1) { T.bob = Math.sin(q * Math.PI) * 0.12; T.armL = T.armR = Math.sin(q * Math.PI) * 1.4; if (!mo.j) { mo.j = 1; this.sqV -= 0.6; } } break; }
          case 'nod': T.bob = 0; this.nodX = Math.sin(el * 9) * 0.02 * Math.max(0, 1 - el / 1.1); break;
          case 'shake': T.rot = Math.sin(el * 14) * 0.12 * Math.max(0, 1 - el / 1.1); break;
        }
      }
    }
    m.on = on; for (const k2 in T) m[k2] += (T[k2] - m[k2]) * (k2 === 'rot' || k2 === 'bob' ? Math.min(1, k * 1.6) : k);
    const P = this.pose || { r: 0, x: 0, y: 0 }, pk = 1 - Math.exp(-dt * 4.5), pz = this.pz;
    pz.r += (P.r - pz.r) * pk; pz.x += ((P.x || 0) - pz.x) * pk; pz.y += ((P.y || 0) - pz.y) * pk;
  }
  stepTick(name, beat) { if (Puppet.onBeat) Puppet.onBeat(name, beat); }
  // пройти (с покачиванием и махом лапок) в точку сцены; fx, fy — смещение в долях сцены
  walkTo(fx, fy, done) { const xf = this.xf, d = Math.hypot((fx - xf.x) * this.cw, (fy - xf.y) * this.ch) / Math.max(200, this.cw); this.act('walk', { tune: false }); this.goto(fx, fy, Math.max(600, d * 3400), () => { this.act(null); done && done(); }); }
  goto(fx, fy, ms, done) { const xf = this.xf; this.tw = { x0: xf.x, y0: xf.y, x1: fx, y1: fy, t0: performance.now(), ms: Math.max(80, ms || 600), done }; }   // fx, fy — смещение в долях сцены
  spin() { this.spinT = performance.now(); }
  flop() { this.floppy = { t0: performance.now(), dir: Math.random() < 0.5 ? -1 : 1 }; }
  sleep(on) { this.asleep = !!on; if (!on) { this.nextBlink = performance.now() + 800; } }
  setScale(s) { this.xf.s = s; }
  // точка на игрушке (в долях картинки) → координаты на сцене в пикселях (без учёта сжатий и дыхания)
  uvToScreen(u, v) {
    const bb = this.bb, W = this.Wp, H = this.Hp, xf = this.xf, pvx = this.R.x + (bb.x0 + bb.x1) / 2 * W, pvy = this.R.y + bb.y1 * H;
    let dx = this.R.x + u * W - pvx, dy = this.R.y + v * H - pvy; if (xf.flip) dx = -dx;
    dx *= xf.s; dy *= xf.s; const c = Math.cos(xf.r), sn = Math.sin(xf.r);
    return { x: pvx + xf.x * this.cw + dx * c - dy * sn, y: pvy + xf.y * this.ch - this.hop * this.Hp * xf.s + dx * sn + dy * c };
  }
  look(clientX, clientY) {         // игрушка смотрит на точку экрана
    const eyes = this.toy.eyes || []; if (!eyes.length || !this.R) return;
    const q = this.toRel(clientX, clientY), ex = eyes.reduce((a, e) => a + e.x, 0) / eyes.length, ey = eyes.reduce((a, e) => a + e.y, 0) / eyes.length;
    this.gtx = Math.max(-1, Math.min(1, (q.x - ex) / 0.3)); this.gty = Math.max(-1, Math.min(1, (q.y - ey) / 0.3)); this.lookUntil = performance.now() + 1800;
  }

  // позиции всех вершин
  compute() {
    const t = this.toy, ar = this.ar, nx = this.nx, R = this.rows, pos = this.pos;
    const eyes = t.eyes || [], r = t.eyeR || 0.05, rv = r * ar;
    const bb = this.bb, bx = (bb.x0 + bb.x1) / 2, by = bb.y1, hb = Math.max(0.2, bb.y1 - bb.y0);
    const breathe = 0.007 * Math.sin(this.t * 2.6);
    const sqT = this.sq + breathe, sx = 1 - 0.6 * sqT, sy = 1 + sqT;
    const mouth = t.mouth, mw = this.mw, jd = this.jawDepth, ja = this.jawAmp * (t.jaw == null ? 1 : t.jaw), J = this.o, WD = this.w, RD = this.rd, tilt = (this.mS || 0) / (ar * ar), gx = this.gx, gy = this.gy, cOff = this.cOff;
    const eff = Math.max(this.blink, 0.16 * WD);               // моргание или прищур на «и/э»
    const doBlink = eff > 0.01 && eyes.length;
    const kBlink = 1 - 0.92 * eff;
    const browUp = this.en * 0.011;
    const W = this.Wp, H = this.Hp, ox = this.R.x, oy = this.R.y;
    const xf = this.xf, mm = this.m, pz = this.pz, xr = xf.r + mm.rot * (xf.flip ? -1 : 1) + pz.r, xox = (xf.x + pz.x) * this.cw + mm.dx * this.cw, xoy = (xf.y + pz.y) * this.ch, xfOn = xf.s !== 1 || xr !== 0 || xox !== 0 || xoy !== 0 || xf.flip, xc = Math.cos(xr), xs = Math.sin(xr), bwh = Math.max(0.05, (bb.x1 - bb.x0) / 2), lg = mm.legL + mm.legR + mm.armL + mm.armR > 0.002, pvx = ox + bx * W, pvy = oy + by * H;
    for (let j = 0; j < R.length; j++) {
      const row = R[j], v0 = row.v;
      for (let i = 0; i < nx; i++) {
        const u0 = this.xs[i]; let u = u0, v = v0 + cOff[j * nx + i];
        if (doBlink) {
          for (const e of eyes) {
            const dx = (u0 - e.x) / (r * 2.6), dy = (v0 - e.y) / (rv * 2.6), d = Math.sqrt(dx * dx + dy * dy);
            if (d < 1) { const wB = d <= 0.45 ? 1 : sstep((1 - d) / 0.55); v += (e.y - v0) * (1 - kBlink) * wB; }
          }
        }
        if (browUp > 0.0005) {          // брови и лоб над глазами приподнимаются, пока игрушка говорит
          for (const e of eyes) {
            if (v0 < e.y) { const dx = (u0 - e.x) / (r * 3.4), dy = (e.y - v0) / (rv * 4.2); const d = Math.sqrt(dx * dx + dy * dy); if (d < 1) v -= browUp * sstep(1 - d); }
          }
        }
        if ((gx || gy) && eyes.length) {      // зрачки смещаются вместе с мехом вокруг
          for (const e of eyes) {
            const dx = (u0 - e.x) / (r * 2.6), dy = (v0 - e.y) / (rv * 2.6), d = Math.sqrt(dx * dx + dy * dy);
            if (d < 1) { const wB = d <= 0.45 ? 1 : sstep((1 - d) / 0.55); u += gx * r * 0.3 * wB; v += gy * rv * 0.3 * wB; }
          }
        }
        if (mouth) {
          if (J > 0.003) {
            const a = Math.abs(u0 - mouth.x) / (mw * 1.25);
            if (a < 1) {
              const bump = Math.cos(a * Math.PI / 2) ** 2;
              if (row.seam === 2 || (row.seam === 0 && v0 > mouth.y)) {
                let fy = row.seam === 2 ? 1 : Math.max(0, 1 - (v0 - mouth.y) / jd); fy = fy * fy * (3 - 2 * fy);
                const dj = J * ja * bump * fy; v += dj; u -= dj * tilt;
              } else if (row.seam === 1 || (row.seam === 0 && v0 < mouth.y)) {
                const fu = row.seam === 1 ? 1 : Math.max(0, 1 - (mouth.y - v0) / (jd * 0.35));
                v -= J * ja * 0.05 * bump * fu * fu;
              }
            }
          }
          // вся мордочка: уголки и щёки тянутся в стороны («и/э») или собираются («у/о»)
          if (WD > 0.003 || RD > 0.003 || J > 0.003) {
            const ax = (u0 - mouth.x) / (mw * 2.7), ay = (v0 - mouth.y) / (jd * 1.15), d2 = ax * ax + ay * ay;
            if (d2 < 1) { const f = (1 - d2) * (1 - d2); u += (u0 - mouth.x) * (0.26 * WD - 0.34 * RD + 0.07 * J) * f; v += (v0 - mouth.y) * (-0.10 * RD) * f; }
          }
        }
        // общие движения тела (от основания)
        const w = Math.min(1.4, Math.max(-0.2, (by - v) / hb));
        u = bx + (u - bx) * sx; v = by + (v - by) * sy;
        u += (this.lean * 1.0) * w * w * hb;
        v += this.nod * w * w;
        v -= this.hop + mm.bob;
        if (lg) {
          const sd = Math.max(-1, Math.min(1, (u0 - bx) / (bwh * 0.5))), wl = Math.max(0, 1 - w / 0.32), wl2 = wl * wl;
          if (wl2 > 0) v -= (mm.legL * (1 - sd) + mm.legR * (1 + sd)) * 0.5 * hb * 0.08 * wl2;
          const wa = Math.exp(-(((w - 0.55) / 0.2) ** 2)) * sstep(Math.max(0, Math.min(1, (Math.abs(u0 - bx) / bwh - 0.45) / 0.4)));
          if (wa > 0.01) { const am = u0 < bx ? mm.armL : mm.armR; v -= am * hb * 0.13 * wa; u += (u0 < bx ? -1 : 1) * am * 0.02 * wa; }
        }
        if (this.nodX) v += this.nodX * w * w;
        const k = (j * nx + i) * 2; let X = ox + u * W, Y = oy + v * H;
        if (xfOn) { let dx = X - pvx, dy = Y - pvy; if (xf.flip) dx = -dx; dx *= xf.s; dy *= xf.s; X = pvx + xox + dx * xc - dy * xs; Y = pvy + xoy + dx * xs + dy * xc; }
        pos[k] = X; pos[k + 1] = Y;
      }
    }
  }

  /* ---------- рисование ---------- */
  drawScene() {
    const c = this.bgx, dpr = this.dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, this.cw, this.ch);
    if (this.edit) {   // шахматка: видно прозрачность вырезанного
      const s = 14; for (let y = 0; y < this.ch; y += s) for (let x = 0; x < this.cw; x += s) { c.fillStyle = ((x / s + y / s) & 1) ? '#e9e9e9' : '#f8f8f8'; c.fillRect(x, y, s, s); }
    } else if (this.opt.bare) {
      const bb = this.bb, wpx = (bb.x1 - bb.x0) * this.Wp * this.xf.s, k = Math.max(0.4, 1 - this.hop * 2.4), lie = Math.max(0, 1 - Math.abs(this.pz.r) / 0.8);
      c.fillStyle = `rgba(30,40,60,${0.22 * k * lie})`; c.beginPath();
      c.ellipse(this.R.x + (bb.x0 + bb.x1) / 2 * this.Wp + this.xf.x * this.cw, this.floorY + 4 + this.xf.y * this.ch, wpx * 0.42 * k, 9 * k * this.xf.s, 0, 0, Math.PI * 2); c.fill();
    } else {
      const fy = this.floorY, g = c.createLinearGradient(0, fy - 40, 0, this.ch);
      g.addColorStop(0, '#9be0a0'); g.addColorStop(1, '#6fc27a');
      c.fillStyle = g; c.beginPath(); c.moveTo(0, fy + 6); c.quadraticCurveTo(this.cw / 2, fy - 26, this.cw, fy + 6); c.lineTo(this.cw, this.ch); c.lineTo(0, this.ch); c.closePath(); c.fill();
      // тень под игрушкой
      const bb = this.bb, wpx = (bb.x1 - bb.x0) * this.Wp, k = Math.max(0.4, 1 - this.hop * 2.4);
      c.fillStyle = `rgba(30,60,30,${0.26 * k})`; c.beginPath();
      c.ellipse(this.R.x + (bb.x0 + bb.x1) / 2 * this.Wp, this.floorY + 4, wpx * 0.42 * k, 9 * k, 0, 0, Math.PI * 2); c.fill();
    }
  }
  // полость рта между верхней и нижней «губой» — рисуется ПОД игрушкой, чтобы мех закрывал края; проявляется плавно, с глубиной и языком
  drawMouthInside() {
    if (!(this.toy.mouth && this.o > 0.003 && this.seamRowUp >= 0)) return;
    const c = this.bgx, nx = this.nx, up = this.seamRowUp * nx, lo = up + nx, p = this.pos;
    let a = -1, b = -1;
    for (let i = 0; i < nx; i++) { if (p[(lo + i) * 2 + 1] - p[(up + i) * 2 + 1] > 0.25) { if (a < 0) a = i; b = i; } }
    if (a < 0) return;
    a = Math.max(0, a - 1); b = Math.min(nx - 1, b + 1);
    const T = [], B = []; let minY = 1e9, maxY = -1e9, gapMax = 0, gi = a;
    for (let i = a; i <= b; i++) {
      const ty = p[(up + i) * 2 + 1] - 1, by = p[(lo + i) * 2 + 1] + 1; T.push([p[(up + i) * 2], ty]); B.push([p[(lo + i) * 2], by]);
      minY = Math.min(minY, ty); maxY = Math.max(maxY, by); if (by - ty > gapMax) { gapMax = by - ty; gi = i; }
    }
    c.save(); c.globalAlpha = Math.min(1, this.o / 0.18);
    const curve = (pts, first) => { if (first) c.moveTo(pts[0][0], pts[0][1]); else c.lineTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length - 1; k++) c.quadraticCurveTo(pts[k][0], pts[k][1], (pts[k][0] + pts[k + 1][0]) / 2, (pts[k][1] + pts[k + 1][1]) / 2); c.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]); };
    c.beginPath(); curve(T, true); curve(B.slice().reverse(), false); c.closePath();
    const g = c.createLinearGradient(0, minY, 0, maxY); g.addColorStop(0, '#1a0407'); g.addColorStop(0.55, '#45101a'); g.addColorStop(1, '#6e1a24');
    c.fillStyle = g; c.strokeStyle = '#1a0407'; c.lineWidth = 2; c.lineJoin = 'round'; c.fill(); c.stroke();
    c.clip();
    const cx = p[(lo + gi) * 2], span = Math.abs(p[(lo + b) * 2] - p[(lo + a) * 2]), by = p[(lo + gi) * 2 + 1];
    if (gapMax > 7) {                                    // язычок виден, когда рот достаточно открыт
      const rx = Math.min(span * 0.3, gapMax * 0.95), ry = gapMax * 0.5, tg = c.createRadialGradient(cx, by, 1, cx, by, Math.max(rx, ry));
      tg.addColorStop(0, '#f08a92'); tg.addColorStop(1, '#c4434f');
      c.fillStyle = tg; c.beginPath(); c.ellipse(cx, by + ry * 0.15, rx, ry, 0, 0, Math.PI * 2); c.fill();
    }
    const sh = c.createLinearGradient(0, minY, 0, minY + Math.max(4, gapMax * 0.45)); sh.addColorStop(0, 'rgba(0,0,0,.6)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sh; c.fillRect(p[(up + a) * 2] - 4, minY - 2, span + 8, Math.max(4, gapMax * 0.45) + 2);
    c.restore();
  }

  drawToy() {
    const gl = this.gl;
    if (!gl) {   // запасной вариант без WebGL: простое смещение
      const c = this.c2, d = this.dpr; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, this.cw, this.ch);
      c.save(); c.translate(this.R.x + this.Wp / 2, this.R.y + this.Hp * this.bb.y1 - this.hop * this.Hp);
      c.rotate(this.lean * 0.6); c.scale(1 - 0.6 * this.sq, 1 + this.sq);
      c.drawImage(this.src, -this.Wp / 2, -this.Hp * this.bb.y1, this.Wp, this.Hp); c.restore(); return;
    }
    gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.prog); gl.uniform2f(this.locRes, this.cw, this.ch);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pos);
    gl.enableVertexAttribArray(this.locPos); gl.vertexAttribPointer(this.locPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf); gl.enableVertexAttribArray(this.locUV); gl.vertexAttribPointer(this.locUV, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf); gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_SHORT, 0);
  }

  drawMarkers() {
    const c = this.ovx, d = this.dpr; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, this.cw, this.ch);
    if (this.animate) return;
    const t = this.toy, r = (t.eyeR || 0.05) * this.Wp; c.lineWidth = 2.5; c.font = 'bold 13px sans-serif';
    (t.eyes || []).forEach((e, i) => {
      const x = this.R.x + e.x * this.Wp, y = this.R.y + e.y * this.Hp;
      c.strokeStyle = '#7b5cff'; c.beginPath(); c.ellipse(x, y, r * 1.3, r * 1.3, 0, 0, Math.PI * 2); c.stroke();
      c.fillStyle = '#7b5cff'; c.fillText(String(i + 1), x - 4, y - r * 1.5);
    });
    if (t.mouth) {
      const X = q => this.R.x + q.x * this.Wp, Y = q => this.R.y + q.y * this.Hp, w = (t.mouthW || 0.08), S = t.mouthS || 0, G = t.mouthSag || 0;
      const L = { x: t.mouth.x - w, y: t.mouth.y - S * w }, Rr = { x: t.mouth.x + w, y: t.mouth.y + S * w }, M = { x: t.mouth.x, y: t.mouth.y + G };
      c.strokeStyle = '#e5484d'; c.beginPath(); c.moveTo(X(L), Y(L)); c.quadraticCurveTo(X(M), Y({ y: t.mouth.y + 2 * G }), X(Rr), Y(Rr)); c.stroke();
      c.fillStyle = '#e5484d';
      for (const q of (t.mouthPts ? [t.mouthPts.l, t.mouthPts.r, t.mouthPts.m].filter(Boolean) : [t.mouth])) { c.beginPath(); c.arc(X(q), Y(q), 5, 0, Math.PI * 2); c.fill(); }
    }
  }

  loop(now) {
    if (!this.alive) return;
    const dt = Math.min(0.034, Math.max(0.001, (now - this.last) / 1000)); this.last = now;
    if (this.cw) {
      this.step(dt, now); this.compute(); this.drawScene(); this.drawMouthInside(); this.drawToy(); if (this.ovx) this.drawMarkers();
    } else this.resize();
    this.raf = requestAnimationFrame(this.loop);
  }
}
