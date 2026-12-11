'use strict';
/* cutout.js — вырезание игрушки из фона.
   Цветовые модели фона (по краям кадра) и игрушки (по центру или по вашим мазкам), затем «умное» сглаживание с учётом границ цвета.
   Мазки кисти — жёсткие подсказки: «Уточнить» подгоняет край под реальную границу игрушки, не трогая то, что вы закрасили. */
const Cutout = (() => {
  const lin = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  const fl = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const LW = 0.6;                       // вес яркости: тень на фоне не должна делать фон «игрушкой»
  function toLab(d, n) {
    const o = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = lin[d[i * 4]], g = lin[d[i * 4 + 1]], b = lin[d[i * 4 + 2]];
      const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, y = 0.2126 * r + 0.7152 * g + 0.0722 * b, z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
      const fx = fl(x), fy = fl(y), fz = fl(z);
      o[i * 3] = (116 * fy - 16) * LW; o[i * 3 + 1] = 500 * (fx - fy); o[i * 3 + 2] = 200 * (fy - fz);
    }
    return o;
  }
  let seed = 1; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  // k-средних по набору точек; результат — центры, дисперсии и веса кластеров
  function kmeans(P, n, k) {
    k = Math.max(1, Math.min(k, n)); seed = 12345;
    const mu = new Float32Array(k * 3); const first = (rnd() * n) | 0; mu.set(P.subarray(first * 3, first * 3 + 3), 0);
    for (let c = 1; c < k; c++) {                       // k-means++
      let tot = 0; const dd = new Float32Array(n);
      for (let i = 0; i < n; i++) { let m = 1e9; for (let q = 0; q < c; q++) { const a = P[i * 3] - mu[q * 3], b = P[i * 3 + 1] - mu[q * 3 + 1], e = P[i * 3 + 2] - mu[q * 3 + 2]; m = Math.min(m, a * a + b * b + e * e); } dd[i] = m; tot += m; }
      let r = rnd() * tot, pick = n - 1; for (let i = 0; i < n; i++) { r -= dd[i]; if (r <= 0) { pick = i; break; } }
      mu.set(P.subarray(pick * 3, pick * 3 + 3), c * 3);
    }
    const asg = new Int32Array(n), cnt = new Float32Array(k), sd = new Float32Array(k);
    for (let it = 0; it < 9; it++) {
      const sum = new Float32Array(k * 3); cnt.fill(0); sd.fill(0);
      for (let i = 0; i < n; i++) {
        let best = 0, bd = 1e9; for (let q = 0; q < k; q++) { const a = P[i * 3] - mu[q * 3], b = P[i * 3 + 1] - mu[q * 3 + 1], e = P[i * 3 + 2] - mu[q * 3 + 2], d = a * a + b * b + e * e; if (d < bd) { bd = d; best = q; } }
        asg[i] = best; cnt[best]++; sd[best] += bd; sum[best * 3] += P[i * 3]; sum[best * 3 + 1] += P[i * 3 + 1]; sum[best * 3 + 2] += P[i * 3 + 2];
      }
      for (let q = 0; q < k; q++) if (cnt[q] > 0) { mu[q * 3] = sum[q * 3] / cnt[q]; mu[q * 3 + 1] = sum[q * 3 + 1] / cnt[q]; mu[q * 3 + 2] = sum[q * 3 + 2] / cnt[q]; }
    }
    const s2 = new Float32Array(k), w = new Float32Array(k);
    for (let q = 0; q < k; q++) { s2[q] = (cnt[q] ? sd[q] / cnt[q] / 3 : 100) + 9; w[q] = Math.max(cnt[q], 1) / n; }
    return { mu, s2, w, k };
  }
  const cost = (M, l, a, b) => {
    let m = 1e9;
    for (let q = 0; q < M.k; q++) { const x = l - M.mu[q * 3], y = a - M.mu[q * 3 + 1], z = b - M.mu[q * 3 + 2]; const c = (x * x + y * y + z * z) / (2 * M.s2[q]) + 0.5 * Math.log(M.s2[q]) - Math.log(M.w[q]); if (c < m) m = c; }
    return m;
  };
  function sample(idxs, lab, max) {
    const step = Math.max(1, Math.floor(idxs.length / max)), out = [];
    for (let i = 0; i < idxs.length; i += step) out.push(idxs[i]);
    const P = new Float32Array(out.length * 3); out.forEach((p, i) => { P[i * 3] = lab[p * 3]; P[i * 3 + 1] = lab[p * 3 + 1]; P[i * 3 + 2] = lab[p * 3 + 2]; });
    return { P, n: out.length };
  }

  // уменьшение картинки усреднением блоков (быстрее считать, края потом уточняются на полном размере)
  function shrink(img, f) {
    const w = img.width, h = img.height, nw = Math.max(1, Math.floor(w / f)), nh = Math.max(1, Math.floor(h / f)), o = new Uint8ClampedArray(nw * nh * 4), d = img.data;
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let r = 0, g = 0, b = 0, c = 0;
      for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) { const xx = Math.min(w - 1, x * f + dx), yy = Math.min(h - 1, y * f + dy), i = (yy * w + xx) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; c++; }
      const j = (y * nw + x) * 4; o[j] = r / c; o[j + 1] = g / c; o[j + 2] = b / c; o[j + 3] = 255;
    }
    return { width: nw, height: nh, data: o };
  }
  function shrinkMap(m, w, h, nw, nh, f, mode) {      // mode 'seed': приоритет фона/игрушки; 'mask': среднее
    const o = new Uint8Array(nw * nh);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let has1 = false, has2 = false, sum = 0, c = 0;
      for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) { const xx = Math.min(w - 1, x * f + dx), yy = Math.min(h - 1, y * f + dy), v = m[yy * w + xx]; if (mode === 'seed') { if (v === 1) has1 = true; else if (v === 2) has2 = true; } else { sum += v; c++; } }
      o[y * nw + x] = mode === 'seed' ? (has2 ? 2 : has1 ? 1 : 0) : Math.round(sum / c);
    }
    return o;
  }

  // одно решение на уменьшенной картинке: возвращает мягкую «вероятность игрушки» b
  function solve(lab, w, h, seeds, prior, sens) {
    const n = w * h, band = Math.max(3, Math.round(Math.min(w, h) * 0.03));
    const bgI = [], fgI = [], sFg = [], sBg = [], pFg = [], pBg = [], R = Math.max(2, Math.round(Math.min(w, h) * 0.012));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x < band || y < band || x >= w - band || y >= h - band) bgI.push(i);
      else if (Math.abs(x / w - 0.5) < 0.17 && Math.abs(y / h - 0.5) < 0.17) fgI.push(i);
      if (seeds) { if (seeds[i] === 1) sFg.push(i); else if (seeds[i] === 2) sBg.push(i); }
      if (prior && x >= R && y >= R && x < w - R && y < h - R) {
        const v = prior[i];
        if (v > 245 && prior[i - R] > 245 && prior[i + R] > 245 && prior[i - R * w] > 245 && prior[i + R * w] > 245) pFg.push(i);
        else if (v < 10 && prior[i - R] < 10 && prior[i + R] < 10 && prior[i - R * w] < 10 && prior[i + R * w] < 10) pBg.push(i);
      }
    }
    // фон: края кадра (+ уверенный фон прошлого прохода + мазки «фон»); игрушка: центр или уверенная игрушка прошлого прохода, плюс мазки «игрушка»
    let bgSet = bgI.concat(sBg, sBg), fgSet = fgI.concat(sFg, sFg, sFg);
    if (pBg.length > 200) bgSet = bgSet.concat(pBg);
    if (pFg.length > 200) fgSet = pFg.concat(sFg, sFg, sFg);
    const sb = sample(bgSet, lab, 5000), sf = sample(fgSet, lab, 5000);
    const MB = kmeans(sb.P, sb.n, 4), MF = kmeans(sf.P, sf.n, 6);
    const L0 = new Float32Array(n), bias = ((sens == null ? 38 : sens) - 38) * 0.1;
    for (let i = 0; i < n; i++) {
      const l = lab[i * 3], a = lab[i * 3 + 1], b = lab[i * 3 + 2];
      let v = cost(MB, l, a, b) - cost(MF, l, a, b) - bias;
      v = Math.max(-14, Math.min(14, v));
      const x = i % w, y = (i / w) | 0;
      if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) v -= 8;       // край кадра — почти наверняка фон
      L0[i] = v;
    }
    // веса связей: на резкой границе цвета связь слабая, значит, разрез пойдёт по ней
    const wr = new Float32Array(n), wd = new Float32Array(n); let mean = 0, cnt = 0;
    const dist = (i, j) => { const a = lab[i * 3] - lab[j * 3], b = lab[i * 3 + 1] - lab[j * 3 + 1], c = lab[i * 3 + 2] - lab[j * 3 + 2]; return a * a + b * b + c * c; };
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) { const i = y * w + x; mean += dist(i, i + 1) + dist(i, i + w); cnt += 2; }
    const beta = 1 / (2 * (mean / cnt) + 1e-6);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x < w - 1) wr[i] = Math.exp(-beta * dist(i, i + 1)); if (y < h - 1) wd[i] = Math.exp(-beta * dist(i, i + w)); }
    // приближённое решение (mean-field)
    const b = new Float32Array(n), LAM = 2.6, fixed = new Uint8Array(n);
    for (let i = 0; i < n; i++) b[i] = 1 / (1 + Math.exp(-L0[i]));
    if (seeds) for (let i = 0; i < n; i++) { if (seeds[i] === 1) { b[i] = 1; fixed[i] = 1; } else if (seeds[i] === 2) { b[i] = 0; fixed[i] = 1; } }
    for (let it = 0; it < 26; it++) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (fixed[i]) continue;
        let s = 0;
        if (x > 0) s += wr[i - 1] * (2 * b[i - 1] - 1); if (x < w - 1) s += wr[i] * (2 * b[i + 1] - 1);
        if (y > 0) s += wd[i - w] * (2 * b[i - w] - 1); if (y < h - 1) s += wd[i] * (2 * b[i + w] - 1);
        const nb = 1 / (1 + Math.exp(-(L0[i] + LAM * s)));
        b[i] = 0.4 * b[i] + 0.6 * nb;
      }
    }
    return b;
  }

  /* imgData — {width,height,data}; opts: seeds (Uint8Array: 1 = игрушка, 2 = фон), prior (прошлая маска 0..255), sens (ползунок «чувствительность», выше — больше фона убирается) */
  function segment(imgData, opts) {
    opts = opts || {}; const w = imgData.width, h = imgData.height, n = w * h;
    const f = Math.max(1, Math.round(Math.max(w, h) / 360)), small = f > 1 ? shrink(imgData, f) : imgData, sw = small.width, sh = small.height;
    const lab = toLab(small.data, sw * sh);
    const sSeeds = opts.seeds && f > 1 ? shrinkMap(opts.seeds, w, h, sw, sh, f, 'seed') : (opts.seeds || null);
    let prior = opts.prior ? (f > 1 ? shrinkMap(opts.prior, w, h, sw, sh, f, 'mask') : opts.prior) : null;
    let bl = solve(lab, sw, sh, sSeeds, prior, opts.sens);
    if (!prior) {                                           // второй проход: модели цвета строятся по результату первого (как в GrabCut)
      const p = new Uint8Array(sw * sh); for (let i = 0; i < p.length; i++) p[i] = bl[i] > 0.5 ? 255 : 0;
      bl = solve(lab, sw, sh, sSeeds, p, opts.sens);
    }
    // растягиваем вероятность на полный размер (билинейно)
    const b = new Float32Array(n);
    for (let y = 0; y < h; y++) {
      const fy = Math.min(sh - 1.001, Math.max(0, (y + 0.5) / f - 0.5)), y0 = fy | 0, ty = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = Math.min(sw - 1.001, Math.max(0, (x + 0.5) / f - 0.5)), x0 = fx | 0, tx = fx - x0, i0 = y0 * sw + x0;
        b[y * w + x] = (bl[i0] * (1 - tx) + bl[i0 + 1] * tx) * (1 - ty) + (bl[i0 + sw] * (1 - tx) + bl[i0 + sw + 1] * tx) * ty;
      }
    }
    const fixed = new Uint8Array(n);
    if (opts.seeds) for (let i = 0; i < n; i++) { if (opts.seeds[i] === 1) { b[i] = 1; fixed[i] = 1; } else if (opts.seeds[i] === 2) { b[i] = 0; fixed[i] = 1; } }
    return finish(b, w, h, fixed, opts.seeds || null);
  }

  // бинаризация, крупные куски игрушки, закрашивание мелких дыр, мягкий край
  function finish(b, w, h, fixed, seeds) {
    const n = w * h, m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = b[i] > 0.5 ? 1 : 0;
    const stack = new Int32Array(n), lab = new Int32Array(n), areas = [0]; let nl = 0, sp = 0;
    const flood = (s, test, id) => { let a = 0; lab[s] = id; stack[sp++] = s; while (sp) { const i = stack[--sp]; a++; const x = i % w, y = (i / w) | 0; const t = j => { if (!lab[j] && test(j)) { lab[j] = id; stack[sp++] = j; } }; if (x > 0) t(i - 1); if (x < w - 1) t(i + 1); if (y > 0) t(i - w); if (y < h - 1) t(i + w); if (x > 0 && y > 0) t(i - w - 1); if (x < w - 1 && y > 0) t(i - w + 1); if (x > 0 && y < h - 1) t(i + w - 1); if (x < w - 1 && y < h - 1) t(i + w + 1); } return a; };
    for (let s = 0; s < n; s++) if (m[s] && !lab[s]) { nl++; areas[nl] = flood(s, j => m[j] === 1, nl); }
    const maxA = Math.max(0, ...areas), keep = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (m[i] && areas[lab[i]] >= maxA * 0.06) keep[i] = 1;
    if (seeds) for (let i = 0; i < n; i++) if (seeds[i] === 1) keep[i] = 1;      // закрашенное вручную остаётся
    // дыры: области фона, не касающиеся края кадра и меньше 2.5% кадра, становятся частью игрушки
    lab.fill(0); const bgl = [0]; let nb = 0;
    for (let s = 0; s < n; s++) if (!keep[s] && !lab[s]) {
      nb++; let touches = false; lab[s] = nb; stack[sp++] = s; let a = 0; const members = [];
      while (sp) { const i = stack[--sp]; a++; members.push(i); const x = i % w, y = (i / w) | 0; if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches = true;
        const t = j => { if (!lab[j] && !keep[j]) { lab[j] = nb; stack[sp++] = j; } }; if (x > 0) t(i - 1); if (x < w - 1) t(i + 1); if (y > 0) t(i - w); if (y < h - 1) t(i + w); }
      if (!touches && a < n * 0.025) for (const i of members) if (!(seeds && seeds[i] === 2)) keep[i] = 1;
    }
    // убираем кайму фона (сжатие на пиксель) и смягчаем край
    const er = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!keep[i]) continue; const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || !keep[i - 1] || !keep[i + 1] || !keep[i - w] || !keep[i + w]; er[i] = edge ? 0 : 255; }
    const out = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; s += er[yy * w + xx]; c++; }
      out[y * w + x] = Math.round(s / c);
    }
    if (seeds) for (let i = 0; i < n; i++) { if (seeds[i] === 1 && out[i] < 255 && keep[i]) { /* внутри мазка — полностью видно */ const x = i % w, y = (i / w) | 0; let inner = true; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && seeds[yy * w + xx] !== 1) inner = false; } if (inner) out[i] = 255; } if (seeds[i] === 2) out[i] = 0; }
    return out;
  }
  return { segment, toLab, finish };
})();
if (typeof module !== 'undefined') module.exports = Cutout;
