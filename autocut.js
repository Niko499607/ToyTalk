'use strict';
/* autocut.js — умное вырезание: нейросеть U²-Net-lite (на видеокарте телефона) находит игрушку,
   затем классический алгоритм (Cutout) подгоняет край под реальную границу по цвету. Всё работает без интернета. */
const AutoCut = (() => {
  let net = null, netRes = 0;
  const load = async res => {
    const [G, WB] = await Promise.all([fetch('u2netp_' + res + '.json').then(r => r.json()), fetch('u2netp.bin').then(r => r.arrayBuffer())]);
    return U2GL.create(G, WB);
  };
  // вероятность «это игрушка» для каждого пикселя картинки (0..1) или null, если видеокарта не подходит
  async function prob(canvas, onProgress) {
    if (typeof U2GL === 'undefined' || !U2GL.supported()) return null;
    for (const res of [256, 192]) {
      try {
        if (!net || netRes !== res) { if (net) net.dispose(); net = null; net = await load(res); netRes = res; }
        const c = document.createElement('canvas'); c.width = c.height = res; const x = c.getContext('2d'); x.drawImage(canvas, 0, 0, res, res);
        const d = x.getImageData(0, 0, res, res).data, n = res * res, inp = new Float32Array(3 * n), mean = [0.485, 0.456, 0.406], sd = [0.229, 0.224, 0.225];
        for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) inp[k * n + i] = (d[i * 4 + k] / 255 - mean[k]) / sd[k];
        const o = await net.run(inp, onProgress);
        let mn = 1e9, mx = -1e9; for (let i = 0; i < o.length; i++) { if (o[i] < mn) mn = o[i]; if (o[i] > mx) mx = o[i]; }
        if (!(mx - mn > 1e-3)) throw new Error('flat');
        const g = x.createImageData(res, res), s = 255 / (mx - mn); for (let i = 0; i < n; i++) { const v = (o[i] - mn) * s; g.data[i * 4] = g.data[i * 4 + 1] = g.data[i * 4 + 2] = v; g.data[i * 4 + 3] = 255; }
        x.putImageData(g, 0, 0);
        const w = canvas.width, h = canvas.height, big = document.createElement('canvas'); big.width = w; big.height = h; const bx = big.getContext('2d'); bx.imageSmoothingQuality = 'high'; bx.drawImage(c, 0, 0, w, h);
        const bd = bx.getImageData(0, 0, w, h).data, p = new Float32Array(w * h); for (let i = 0; i < p.length; i++) p[i] = bd[i * 4] / 255;
        return p;
      } catch (e) { console.warn('u2net', res, e); try { net && net.dispose(); } catch (_) { } net = null; }
    }
    return null;
  }
  // направляющий фильтр: край маски «прилипает» к реальной границе на фото (He et al.), без раздувания и дыр
  function boxMean(src, w, h, r) {
    const out = new Float32Array(w * h), tmp = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { let s = 0; const row = y * w; for (let x = -r; x <= r; x++) s += src[row + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { tmp[row + x] = s; s += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)]; } }
    const k = 1 / ((2 * r + 1) * (2 * r + 1));
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { out[y * w + x] = s * k; s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; } }
    return out;
  }
  function guided(p, rgba, w, h, r, eps) {
    const n = w * h, I = new Float32Array(n); for (let i = 0; i < n; i++) I[i] = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255;
    const mI = boxMean(I, w, h, r), mP = boxMean(p, w, h, r), II = new Float32Array(n), IP = new Float32Array(n);
    for (let i = 0; i < n; i++) { II[i] = I[i] * I[i]; IP[i] = I[i] * p[i]; }
    const cII = boxMean(II, w, h, r), cIP = boxMean(IP, w, h, r), a = new Float32Array(n), b = new Float32Array(n);
    for (let i = 0; i < n; i++) { const v = cII[i] - mI[i] * mI[i], c = cIP[i] - mI[i] * mP[i]; a[i] = c / (v + eps); b[i] = mP[i] - a[i] * mI[i]; }
    const ma = boxMean(a, w, h, r), mb = boxMean(b, w, h, r), q = new Float32Array(n);
    for (let i = 0; i < n; i++) q[i] = Math.min(1, Math.max(0, ma[i] * I[i] + mb[i]));
    return q;
  }
  function rethreshold(c, sens) {
    const n = c.w * c.h, thr = 0.5 + ((sens == null ? 38 : sens) - 38) * 0.003, b = new Float32Array(n);
    for (let i = 0; i < n; i++) b[i] = c.q[i] > thr ? 1 : 0;
    return Cutout.finish(b, c.w, c.h, new Uint8Array(n), null);
  }
  /* canvas — фото; возвращает { mask: Uint8Array 0..255 } или null (тогда вызывающий берёт обычный способ) */
  async function run(canvas, opts) {
    opts = opts || {}; const w = canvas.width, h = canvas.height, n = w * h;
    const p = await prob(canvas, opts.onProgress); if (!p) return null;
    let on = 0; for (let i = 0; i < n; i++) if (p[i] > 0.5) on++;
    const frac = on / n; if (frac < 0.03 || frac > 0.95) return null;
    const rgba = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    const q = guided(p, rgba, w, h, Math.max(3, Math.round(Math.min(w, h) * 0.01)), 4e-4);
    // порог чуть ниже 0.5 при «Чувствительности» выше: больше фона уходит (sens 10..100, по умолчанию 38)
    const cache = { q, w, h }; return { mask: rethreshold(cache, opts.sens), p, q, cache };
  }
  return { run, prob, rethreshold };
})();
