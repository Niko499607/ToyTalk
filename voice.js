'use strict';
/* voice.js — запись голоса, «игрушечный» голос (сдвиг высоты), движения рта по тексту и по настоящему звуку. */
const Voice = (() => {
  const W = typeof window !== 'undefined' ? window : {};
  const AC = W.AudioContext || W.webkitAudioContext;
  let ctx = null, cur = null;
  const cache = new Map();
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const audio = () => { if (!ctx && AC) ctx = new AC(); if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => { }); return ctx; };

  /* ---------- сдвиг высоты без изменения длины (WSOLA + передискретизация) ---------- */
  function wsola(x, stretch, sr) {
    const win = 2 * Math.round(sr * 0.0125), hs = win >> 1, tol = hs >> 1, ha = hs / stretch, n = x.length, off = tol;
    const xp = new Float32Array(n + win * 3 + 2 * tol); xp.set(x, off);
    const outLen = Math.ceil(n * stretch) + win, y = new Float32Array(outLen);
    const w = new Float32Array(win); for (let i = 0; i < win; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / win);
    let prev = 0;
    for (let k = 0; ; k++) {
      const o = k * hs; if (o + win > outLen) break;
      const nat = Math.round(k * ha); if (nat > n + win) break;
      let s = nat;
      if (k > 0) {
        const tg = prev + hs + off; let best = -Infinity;
        for (let d = -tol; d <= tol; d += 2) {
          const c = nat + d + off; let cr = 0, en = 1e-9;
          for (let i = 0; i < hs; i += 2) { const a = xp[c + i]; cr += a * xp[tg + i]; en += a * a; }
          const sc = cr / Math.sqrt(en); if (sc > best) { best = sc; s = nat + d; }
        }
      }
      prev = s;
      const b = s + off; for (let i = 0; i < win; i++) y[o + i] += xp[b + i] * w[i];
    }
    return y;
  }
  function pitchShift(x, sr, semis) {
    if (Math.abs(semis) < 0.05) return x;
    const r = Math.pow(2, semis / 12), y = wsola(x, r, sr);
    const m = Math.floor(Math.min(y.length, Math.ceil(x.length * r)) / r), out = new Float32Array(m);
    for (let i = 0; i < m; i++) { const p = i * r, j = p | 0, f = p - j; out[i] = y[j] * (1 - f) + (y[j + 1] || 0) * f; }
    return out;
  }
  // обрезаем тишину в начале и конце, выравниваем громкость
  function trimNorm(x, sr) {
    let pk = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > pk) pk = a; }
    if (pk < 1e-4) return { data: x, peak: pk };
    const fr = Math.max(1, Math.round(sr * 0.01)), nf = Math.floor(x.length / fr), th = pk * 0.06, rms = new Float32Array(nf);
    for (let f = 0; f < nf; f++) { let s = 0; for (let i = 0; i < fr; i++) { const v = x[f * fr + i]; s += v * v; } rms[f] = Math.sqrt(s / fr); }
    let a = 0, b = nf - 1; while (a < nf && rms[a] < th) a++; while (b > a && rms[b] < th) b--;
    const m = Math.round(0.07 * sr), s0 = Math.max(0, a * fr - m), s1 = Math.min(x.length, (b + 1) * fr + m);
    const out = x.slice(s0, Math.max(s0 + 1, s1)), g = Math.min(20, 0.9 / pk);
    for (let i = 0; i < out.length; i++) out[i] *= g;
    return { data: out, peak: pk };
  }

  /* ---------- разбор речи по кадрам: форманты (F1 — раскрытие рта, F2 — «и/э» против «у/о»), громкость, шипящие ---------- */
  const FPS = 62.5;                                    // кадров разбора в секунду (шаг 16 мс)
  function analyzeTrack(x, sr) {
    const tsr = 8000, f = sr / tsr, m = Math.floor(x.length / f), y = new Float32Array(m);
    for (let i = 0; i < m; i++) { const p = i * f, j = Math.floor(p), k = Math.min(x.length - 1, Math.floor(p + f)); let s = 0, c = 0; for (let q = j; q <= k; q++) { s += x[q]; c++; } y[i] = s / c; }
    const win = 200, hop = 128, ord = 10, nF = Math.max(1, Math.floor((m - win) / hop) + 1), out = { o: new Float32Array(nF), w: new Float32Array(nF), r: new Float32Array(nF), n: nF, fps: tsr / hop };
    const ham = new Float32Array(win); for (let i = 0; i < win; i++) ham[i] = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (win - 1));
    const fr = new Float32Array(win), r = new Float32Array(ord + 1), A = new Float32Array(ord + 1), tmp = new Float32Array(ord + 1);
    const nf = 96, fr0 = 200, df = 40, env = new Float32Array(nf);
    const F1 = new Float32Array(nF), F2 = new Float32Array(nF), G = new Float32Array(nF), FR = new Float32Array(nF), VO = new Float32Array(nF);
    for (let t = 0; t < nF; t++) {
      const s0 = t * hop; let e = 0;
      for (let i = 0; i < win; i++) { const v = y[s0 + i] - (i ? 0.97 * y[s0 + i - 1] : 0); fr[i] = v * ham[i]; }
      let raw = 0; for (let i = 0; i < win; i++) raw += y[s0 + i] * y[s0 + i];
      const db = 20 * Math.log10(Math.sqrt(raw / win) + 1e-6); G[t] = sstep01((db + 46) / 18);
      for (let l = 0; l <= ord; l++) { let a = 0; for (let i = l; i < win; i++) a += fr[i] * fr[i - l]; r[l] = a; }
      // голос ли это: сильная периодичность на частотах 80–400 Гц
      let pk = 0; { let r0 = 0; for (let i = 0; i < win; i++) r0 += y[s0 + i] * y[s0 + i]; for (let lag = 20; lag <= 100; lag++) { let a = 0; for (let i = lag; i < win; i++) a += y[s0 + i] * y[s0 + i - lag]; if (a / (r0 + 1e-9) > pk) pk = a / (r0 + 1e-9); } }
      VO[t] = pk;
      r[0] = r[0] * 1.0001 + 1e-9; A.fill(0); A[0] = 1; let err = r[0];
      for (let i = 1; i <= ord; i++) { let acc = r[i]; for (let j = 1; j < i; j++) acc += A[j] * r[i - j]; const k = -acc / err; tmp.set(A); for (let j = 1; j < i; j++) A[j] = tmp[j] + k * tmp[i - j]; A[i] = k; err *= (1 - k * k); if (err <= 0) break; }
      for (let q = 0; q < nf; q++) { const wq = 2 * Math.PI * (fr0 + q * df) / tsr; let re = 1, im = 0; for (let j = 1; j <= ord; j++) { re += A[j] * Math.cos(wq * j); im -= A[j] * Math.sin(wq * j); } env[q] = 1 / (re * re + im * im + 1e-12); }
      const peaks = []; for (let q = 1; q < nf - 1; q++) if (env[q] > env[q - 1] && env[q] >= env[q + 1]) peaks.push(fr0 + q * df);
      let f1 = peaks.find(p => p >= 260) || 500, f2 = peaks.find(p => p > f1 + 250) || Math.min(2400, f1 + 700);
      F1[t] = f1; F2[t] = f2;
      let hi = 0, lo = 0; for (let q = 0; q < nf; q++) { const fq = fr0 + q * df; if (fq >= 3000) hi += env[q]; else if (fq <= 1000) lo += env[q]; } FR[t] = hi / (hi + lo + 1e-12);
    }
    // сглаживание формант медианой по трём кадрам, затем превращаем в форму рта
    const med3 = (a, i) => { const p = a[Math.max(0, i - 1)], q = a[i], z = a[Math.min(nF - 1, i + 1)]; return Math.max(Math.min(p, q), Math.min(Math.max(p, q), z)); };
    for (let t = 0; t < nF; t++) {
      const f1 = med3(F1, t), f2 = med3(F2, t), g = G[t], voiced = VO[t] > 0.35;
      if (voiced) {
        out.o[t] = g * (0.22 + 0.78 * cl((f1 - 280) / 480));
        out.w[t] = g * cl((f2 - 1500) / 850) * (f1 < 520 ? 1 : 0.6);
        out.r[t] = g * cl((1150 - f2) / 450);
      } else if (FR[t] > 0.35) { out.o[t] = g * 0.2; out.w[t] = g * 0.45; out.r[t] = 0; }      // с, ш, ф: зубки почти сомкнуты
      else { out.o[t] = g * 0.3; out.w[t] = 0; out.r[t] = 0; }
    }
    return out;
  }
  const sstep01 = v => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); };
  const cl = v => Math.min(1, Math.max(0, v));
  function trackAt(tr, t) {                              // значение формы рта в момент t (сек), линейная интерполяция
    const p = Math.min(tr.n - 1, Math.max(0, t * tr.fps)), i = Math.floor(p), k = Math.min(tr.n - 1, i + 1), f = p - i;
    return { o: tr.o[i] * (1 - f) + tr.o[k] * f, w: tr.w[i] * (1 - f) + tr.w[k] * f, r: tr.r[i] * (1 - f) + tr.r[k] * f };
  }

  /* ---------- запись и воспроизведение ---------- */
  const supported = () => !!(W.navigator && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && W.MediaRecorder);
  const blobToDataURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
  async function record(maxMs, onTick) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(m => MediaRecorder.isTypeSupported(m));
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined);
    const chunks = []; mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const t0 = Date.now(); let timer = 0, cancelled = false;
    const done = new Promise(res => {
      mr.onstop = async () => {
        clearInterval(timer); stream.getTracks().forEach(t => t.stop());
        if (cancelled) return res(null);
        res(await blobToDataURL(new Blob(chunks, { type: mr.mimeType || mime || 'audio/webm' })));
      };
    });
    mr.start();
    timer = setInterval(() => { const ms = Date.now() - t0; onTick && onTick(ms); if (ms >= maxMs && mr.state !== 'inactive') mr.stop(); }, 100);
    return { stop() { if (mr.state !== 'inactive') mr.stop(); return done; }, cancel() { cancelled = true; if (mr.state !== 'inactive') mr.stop(); } };
  }
  function dataToBuf(url) { const b = atob(url.slice(url.indexOf(',') + 1)), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }
  async function decode(url) {
    const c = audio(); if (!c) throw new Error('no audio');
    const buf = await new Promise((ok, no) => { const p = c.decodeAudioData(dataToBuf(url), ok, no); if (p && p.catch) p.catch(no); });
    const n = buf.length, ch = buf.numberOfChannels, d = new Float32Array(n);
    for (let k = 0; k < ch; k++) { const s = buf.getChannelData(k); for (let i = 0; i < n; i++) d[i] += s[i] / ch; }
    return { data: d, sr: buf.sampleRate };
  }
  // проверка записи: возвращает { ok, sec, peak }
  async function check(url) {
    const d = await decode(url), t = trimNorm(d.data, d.sr);
    return { ok: t.peak > 0.015, sec: t.data.length / d.sr, peak: t.peak };
  }
  function prepared(url, semis) {
    const key = url.length + ':' + url.slice(-40) + ':' + semis.toFixed(1);
    if (!cache.has(key)) cache.set(key, (async () => {
      const d = await decode(url), t = trimNorm(d.data, d.sr), out = pitchShift(t.data, d.sr, semis);
      const buf = audio().createBuffer(1, out.length, d.sr); buf.copyToChannel(out, 0);
      let track = null; try { track = analyzeTrack(t.data, d.sr); } catch (e) { }      // форма рта считается по исходному голосу (до сдвига высоты) и совпадает по времени
      return { buf, track };
    })().catch(e => { cache.delete(key); throw e; }));
    return cache.get(key);
  }

  /* ---------- форма рта по звуку: громкость → раскрытие, спектр → «и/э» или «у/о» ---------- */
  function lipShape(td, fd, sr, N) {
    let s = 0; for (let i = 0; i < td.length; i++) s += td[i] * td[i];
    const rms = Math.sqrt(s / td.length), open = Math.pow(clamp((rms - 0.012) / 0.13, 0, 1), 0.65);
    const bw = sr / N, e = (f0, f1) => { let t = 0; for (let i = Math.round(f0 / bw); i <= Math.round(f1 / bw) && i < fd.length; i++) { const m = Math.pow(10, (-100 + 70 * fd[i] / 255) / 20); t += m * m; } return t; };
    const lo = e(250, 900), hi = e(1800, 3800), ratio = hi / (lo + hi + 1e-12);
    return { o: open, w: clamp((ratio - 0.3) / 0.3, 0, 1) * open, r: clamp((0.22 - ratio) / 0.18, 0, 1) * open };
  }
  function stop(silent) { const c = cur; cur = null; if (c) c.end(silent); }
  async function playRec(url, semis, pp, onDone) {
    stop(true);
    const c = audio(); if (!c) throw new Error('no audio');
    const prep = await prepared(url, semis), track = prep.track;
    const src = c.createBufferSource(); src.buffer = prep.buf;
    const an = c.createAnalyser(); an.fftSize = 1024; an.smoothingTimeConstant = 0.15;
    src.connect(an); an.connect(c.destination);
    const LEAD = 0.045, td = new Float32Array(an.fftSize), fd = new Uint8Array(an.frequencyBinCount);
    let raf = 0, ended = false;
    const h = {
      end(silent) {
        if (ended) return; ended = true; cancelAnimationFrame(raf);
        try { src.stop(); } catch (e) { } try { src.disconnect(); an.disconnect(); } catch (e) { }
        if (cur === h) cur = null;
        if (pp) pp.talk(false); if (!silent && onDone) onDone();
      }
    };
    const tick = () => {
      if (ended) return;
      let s;
      if (track) s = trackAt(track, c.currentTime - (c.outputLatency || 0) - t0 + LEAD);                        // рот чуть опережает звук, как у живого человека
      else { an.getFloatTimeDomainData(td); an.getByteFrequencyData(fd); s = lipShape(td, fd, c.sampleRate, an.fftSize); }
      if (pp) pp.drive(s.o, s.w, s.r);
      raf = requestAnimationFrame(tick);
    };
    src.onended = () => h.end(false);
    cur = h; if (pp) pp.talk(true); const t0 = c.currentTime + 0.02; src.start(t0); tick();
    return h;
  }

  /* ---------- форма рта по тексту (для встроенного голоса) ---------- */
  // [раскрытие, растяжение «и/э», округление «у/о»]
  const VIS = { 'а': [1, .2, 0], 'я': [.9, .5, 0], 'о': [.7, 0, .7], 'ё': [.7, 0, .7], 'у': [.3, 0, 1], 'ю': [.35, .1, .9], 'э': [.65, .5, 0], 'е': [.6, .5, 0], 'и': [.3, 1, 0], 'ы': [.3, .8, 0],
    'a': [1, .2, 0], 'e': [.65, .5, 0], 'i': [.3, 1, 0], 'o': [.7, 0, .7], 'u': [.3, 0, 1], 'y': [.3, .8, 0] };
  function visemeTrack(text) {
    const units = []; let t = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i].toLowerCase(); let u = VIS[ch], d = 1;
      if (!u) {
        if ('мбпmbp'.includes(ch)) { u = [0, 0, .12]; d = .55; }
        else if ('фвfv'.includes(ch)) { u = [.1, .3, 0]; d = .55; }
        else if (/\s/.test(ch)) { u = [.05, 0, 0]; d = .3; }
        else if ('.,!?;:…—-'.includes(ch)) { u = [0, 0, 0]; d = .9; }
        else if (/[a-zа-яёčćšžđ]/.test(ch)) { u = [.22, .2, 0]; d = .5; }
        else { u = [.1, 0, 0]; d = .2; }
      }
      units.push({ t, d, o: u[0], w: u[1], r: u[2] }); t += d;
    }
    return { units, total: t };
  }
  class TextSync {
    constructor(text, rate) { this.tr = visemeTrack(text); this.ut = 0.085 / Math.max(0.5, rate || 1); this.t0 = performance.now(); this.k = 0; }
    start() { this.t0 = performance.now(); this.k = 0; }
    boundary(ci) { const u = this.tr.units[Math.min(Math.max(0, ci), this.tr.units.length - 1)]; if (u) { this.t0 = performance.now() - u.t * this.ut * 1000; this.k = 0; } }
    sample(now) {
      const U = this.tr.units, t = (now - this.t0) / 1000 / this.ut;
      if (t < 0 || !U.length || t > this.tr.total + 1.5) return { o: 0, w: 0, r: 0 };
      let k = Math.min(this.k, U.length - 1); while (k > 0 && U[k].t > t) k--; while (k < U.length - 1 && U[k].t + U[k].d <= t) k++; this.k = k;
      const u = U[k]; return { o: u.o, w: u.w, r: u.r };
    }
  }
  return { analyzeTrack, trackAt, pitchShift, wsola, trimNorm, visemeTrack, TextSync, lipShape, record, playRec, stop, check, supported };
})();
if (typeof module !== 'undefined') module.exports = Voice;
