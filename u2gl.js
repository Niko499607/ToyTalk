'use strict';
/* u2gl.js — запускает нейросеть U²-Net-lite на видеокарте телефона (WebGL2): считает «где игрушка».
   Тензор (каналы×H×W) хранится в текстуре RGBA: по 4 канала на пиксель, группы каналов выложены плиткой. */
const U2GL = (() => {
  const VS = `#version 300 es
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;
  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
out vec4 o;
vec4 tex(sampler2D t,int g,int x,int y,int W,int H,int TX){ return texelFetch(t,ivec2((g%TX)*W+x,(g/TX)*H+y),0); }
`;
  const FS = {
    conv: HEAD + `uniform sampler2D src,wt; uniform int sW,sH,sTX,sG,Cin,dW,dH,dTX,dG,K,PAD,DIL,wbase,bbase,act;
vec4 fw(int i){ return texelFetch(wt,ivec2(i&2047,i>>11),0); }
void main(){
 ivec2 fc=ivec2(gl_FragCoord.xy); int go=fc.x/dW+dTX*(fc.y/dH); int ox=fc.x%dW, oy=fc.y%dH;
 if(go>=dG){o=vec4(0.0);return;}
 vec4 acc=fw(bbase+go); int kk=K*K;
 for(int gi=0;gi<sG;gi++){
  int nci=min(4,Cin-gi*4); int wb=wbase+(go*Cin+gi*4)*kk;
  for(int ky=0;ky<K;ky++){ int iy=oy+ky*DIL-PAD; if(iy<0||iy>=sH)continue;
   for(int kx=0;kx<K;kx++){ int ix=ox+kx*DIL-PAD; if(ix<0||ix>=sW)continue;
    vec4 v=tex(src,gi,ix,iy,sW,sH,sTX); int wi=wb+ky*K+kx;
    acc+=v.x*fw(wi); if(nci>1)acc+=v.y*fw(wi+kk); if(nci>2)acc+=v.z*fw(wi+2*kk); if(nci>3)acc+=v.w*fw(wi+3*kk);
   } } }
 if(act==1)acc=max(acc,0.0); o=acc; }`,
    pool: HEAD + `uniform sampler2D src; uniform int sW,sH,sTX,dW,dH,dTX,dG;
void main(){ ivec2 fc=ivec2(gl_FragCoord.xy); int g=fc.x/dW+dTX*(fc.y/dH); int ox=fc.x%dW, oy=fc.y%dH; if(g>=dG){o=vec4(0.0);return;}
 vec4 m=vec4(-1e30);
 for(int dy=0;dy<2;dy++)for(int dx=0;dx<2;dx++){ int x=ox*2+dx,y=oy*2+dy; if(x<sW&&y<sH) m=max(m,tex(src,g,x,y,sW,sH,sTX)); }
 o=m; }`,
    up: HEAD + `uniform sampler2D src; uniform int sW,sH,sTX,dW,dH,dTX,dG;
void main(){ ivec2 fc=ivec2(gl_FragCoord.xy); int g=fc.x/dW+dTX*(fc.y/dH); int ox=fc.x%dW, oy=fc.y%dH; if(g>=dG){o=vec4(0.0);return;}
 float fy=max(0.0,(float(oy)+0.5)*float(sH)/float(dH)-0.5), fx=max(0.0,(float(ox)+0.5)*float(sW)/float(dW)-0.5);
 int y0=int(floor(fy)), x0=int(floor(fx)); float ty=fy-float(y0), tx=fx-float(x0); int y1=min(sH-1,y0+1), x1=min(sW-1,x0+1); y0=min(sH-1,y0); x0=min(sW-1,x0);
 o=(tex(src,g,x0,y0,sW,sH,sTX)*(1.0-tx)+tex(src,g,x1,y0,sW,sH,sTX)*tx)*(1.0-ty)+(tex(src,g,x0,y1,sW,sH,sTX)*(1.0-tx)+tex(src,g,x1,y1,sW,sH,sTX)*tx)*ty; }`,
    add: HEAD + `uniform sampler2D a,b; void main(){ ivec2 fc=ivec2(gl_FragCoord.xy); o=texelFetch(a,fc,0)+texelFetch(b,fc,0); }`,
    unary: HEAD + `uniform sampler2D a; uniform int mode; void main(){ vec4 v=texelFetch(a,ivec2(gl_FragCoord.xy),0); o= mode==0 ? max(v,0.0) : 1.0/(1.0+exp(-v)); }`,
    copy: HEAD + `uniform sampler2D src; uniform ivec2 so,dof; uniform int comp;
void main(){ ivec2 fc=ivec2(gl_FragCoord.xy); vec4 v=texelFetch(src,fc-dof+so,0); if(comp>=0){ float f= comp==0?v.x:comp==1?v.y:comp==2?v.z:v.w; o=vec4(f); } else o=v; }`
  };
  const lay = (C, H, W, maxT) => { const G = Math.ceil(C / 4), TX = Math.max(1, Math.min(G, Math.floor(maxT / W))), TY = Math.ceil(G / TX); if (TY * H > maxT) throw new Error('texture too big'); return { C, H, W, G, TX, TY, tw: TX * W, th: TY * H }; };

  function supported() {
    try { const c = document.createElement('canvas'), gl = c.getContext('webgl2'); if (!gl) return false; if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return false; return gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 4096; } catch (e) { return false; }
  }

  function create(G, WB) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 1;
    const gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl2');
    const extF = gl.getExtension('EXT_color_buffer_float'); if (!extF && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('no float render');
    const maxT = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 8192);
    const progs = {};
    const prog = name => {
      if (progs[name]) return progs[name];
      const mk = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(name + ': ' + gl.getShaderInfoLog(s)); return s; };
      const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, FS[name])); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ' link: ' + gl.getProgramInfoLog(p));
      const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
      return progs[name] = { p, u };
    };
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    // ---- веса → текстура: на каждый (группа выходных каналов, входной канал, точка ядра) один пиксель с 4 весами
    const wmeta = {}; let wt = 0; const wl = [];
    for (const op of G.ops) if (op.op === 'conv') {
      const w = G.w[op.w], b = G.w[op.b], Co = b.n, Cin = w.shape[1], kk = op.k * op.k, Go = Math.ceil(Co / 4);
      wmeta[op.o] = { wbase: wt, bbase: wt + Go * Cin * kk, Co, Cin, Go }; wt += Go * Cin * kk + Go;
    }
    const wrows = Math.ceil(wt / 2048), wdata = new Float32Array(2048 * wrows * 4);
    for (const op of G.ops) if (op.op === 'conv') {
      const m = wmeta[op.o], w = G.w[op.w], b = G.w[op.b], W = new Float32Array(WB, w.off * 4, w.n), B = new Float32Array(WB, b.off * 4, b.n), kk = op.k * op.k;
      for (let go = 0; go < m.Go; go++) {
        for (let ci = 0; ci < m.Cin; ci++) for (let t = 0; t < kk; t++) { const i = (m.wbase + (go * m.Cin + ci) * kk + t) * 4; for (let c = 0; c < 4; c++) { const co = go * 4 + c; if (co < m.Co) wdata[i + c] = W[(co * m.Cin + ci) * kk + t]; } }
        const bi = (m.bbase + go) * 4; for (let c = 0; c < 4; c++) { const co = go * 4 + c; if (co < m.Co) wdata[bi + c] = B[co]; }
      }
    }
    const mkTex = (w, h, fmt, type, data) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, gl.RGBA, type, data || null); return t;
    };
    const wtex = mkTex(2048, wrows, gl.RGBA32F, gl.FLOAT, wdata);
    const fbo = gl.createFramebuffer();
    const pool = {};                                                      // повторное использование текстур
    const getT = L => { const k = L.tw + 'x' + L.th, a = pool[k]; return a && a.length ? a.pop() : { tex: mkTex(L.tw, L.th, gl.RGBA16F, gl.HALF_FLOAT), k, L }; };
    const putT = t => { (pool[t.k] = pool[t.k] || []).push(t); };
    const bindDst = (t, L, mask) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0); gl.viewport(0, 0, L.tw, L.th); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); };
    const unit = (loc, tex, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, i); };
    const draw = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

    async function run(input, onProgress) {
      const T = {}, LY = {}, refs = {};
      const L0 = lay(3, G.shapes[G.input][2], G.shapes[G.input][3], maxT); LY[G.input] = L0;
      const inTex = mkTex(L0.tw, L0.th, gl.RGBA32F, gl.FLOAT, (() => { const d = new Float32Array(L0.tw * L0.th * 4), HW = L0.H * L0.W; for (let i = 0; i < HW; i++) { d[i * 4] = input[i]; d[i * 4 + 1] = input[HW + i]; d[i * 4 + 2] = input[2 * HW + i]; } return d; })());
      T[G.input] = { tex: inTex, own: true, L: L0 };
      for (const op of G.ops) for (const i of [].concat(op.i)) refs[i] = (refs[i] || 0) + 1;
      const outs = new Set(G.outs), free = n => { if (--refs[n] === 0 && !outs.has(n)) { const t = T[n]; if (t && !t.own) putT(t); else if (t) gl.deleteTexture(t.tex); delete T[n]; } };
      let nOp = 0;
      for (const op of G.ops) {
        const sh = G.shapes[op.o], L = lay(sh[1], sh[2], sh[3], maxT); LY[op.o] = L;
        const ins = [].concat(op.i), dst = getT(L); bindDst(dst, L); gl.bindVertexArray(vao);
        if (op.op === 'conv') {
          const P = prog('conv'), u = P.u, S = T[op.i], SL = LY[op.i], m = wmeta[op.o]; gl.useProgram(P.p);
          unit(u.src, S.tex, 0); unit(u.wt, wtex, 1);
          gl.uniform1i(u.sW, SL.W); gl.uniform1i(u.sH, SL.H); gl.uniform1i(u.sTX, SL.TX); gl.uniform1i(u.sG, SL.G); gl.uniform1i(u.Cin, m.Cin);
          gl.uniform1i(u.dW, L.W); gl.uniform1i(u.dH, L.H); gl.uniform1i(u.dTX, L.TX); gl.uniform1i(u.dG, L.G); gl.uniform1i(u.K, op.k); gl.uniform1i(u.PAD, op.p); gl.uniform1i(u.DIL, op.d);
          gl.uniform1i(u.wbase, m.wbase); gl.uniform1i(u.bbase, m.bbase); gl.uniform1i(u.act, op.act ? 1 : 0); draw();
        } else if (op.op === 'pool' || op.op === 'up') {
          const P = prog(op.op), u = P.u, S = T[op.i], SL = LY[op.i]; gl.useProgram(P.p); unit(u.src, S.tex, 0);
          gl.uniform1i(u.sW, SL.W); gl.uniform1i(u.sH, SL.H); gl.uniform1i(u.sTX, SL.TX); gl.uniform1i(u.dW, L.W); gl.uniform1i(u.dH, L.H); gl.uniform1i(u.dTX, L.TX); gl.uniform1i(u.dG, L.G); draw();
        } else if (op.op === 'add') {
          const P = prog('add'), u = P.u; gl.useProgram(P.p); unit(u.a, T[op.i[0]].tex, 0); unit(u.b, T[op.i[1]].tex, 1); draw();
        } else if (op.op === 'relu' || op.op === 'sig') {
          const P = prog('unary'), u = P.u; gl.useProgram(P.p); unit(u.a, T[op.i].tex, 0); gl.uniform1i(u.mode, op.op === 'relu' ? 0 : 1); draw();
        } else if (op.op === 'cat') {
          const P = prog('copy'), u = P.u; gl.useProgram(P.p); gl.enable(gl.SCISSOR_TEST); let off = 0;
          const tile = (Lx, g) => [(g % Lx.TX) * Lx.W, Math.floor(g / Lx.TX) * Lx.H];
          for (const n of ins) {
            const S = T[n], SL = LY[n]; unit(u.src, S.tex, 0);
            if (off % 4 === 0 && SL.C % 4 === 0) { for (let gi = 0; gi < SL.G; gi++) { const [sx, sy] = tile(SL, gi), [dx, dy] = tile(L, off / 4 + gi); gl.viewport(dx, dy, L.W, L.H); gl.scissor(dx, dy, L.W, L.H); gl.uniform2i(u.so, sx, sy); gl.uniform2i(u.dof, dx, dy); gl.uniform1i(u.comp, -1); draw(); } }
            else { for (let ch = 0; ch < SL.C; ch++) { const gc = off + ch, [sx, sy] = tile(SL, ch >> 2), [dx, dy] = tile(L, gc >> 2), cm = gc & 3; gl.viewport(dx, dy, L.W, L.H); gl.scissor(dx, dy, L.W, L.H); gl.colorMask(cm === 0, cm === 1, cm === 2, cm === 3); gl.uniform2i(u.so, sx, sy); gl.uniform2i(u.dof, dx, dy); gl.uniform1i(u.comp, ch & 3); draw(); } gl.colorMask(true, true, true, true); }
            off += SL.C;
          }
          gl.disable(gl.SCISSOR_TEST);
        }
        T[op.o] = dst; dst.L = L; for (const i of ins) free(i);
        if (++nOp % 16 === 0) { if (onProgress) onProgress(nOp / G.ops.length); await new Promise(r => setTimeout(r, 0)); }
      }
      // читаем первый выход (1 канал → компонента R плитки 0)
      const o = T[G.outs[0]], L = o.L, res = new Float32Array(L.W * L.H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o.tex, 0);
      if (extF) { const buf = new Float32Array(L.W * L.H * 4); gl.readPixels(0, 0, L.W, L.H, gl.RGBA, gl.FLOAT, buf); for (let i = 0; i < res.length; i++) res[i] = buf[i * 4]; }
      else { const buf = new Uint16Array(L.W * L.H * 4); gl.readPixels(0, 0, L.W, L.H, gl.RGBA, gl.HALF_FLOAT, buf); const hf = h => { const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e === 0 ? s * Math.pow(2, -14) * (f / 1024) : e === 31 ? (f ? NaN : s * Infinity) : s * Math.pow(2, e - 15) * (1 + f / 1024); }; for (let i = 0; i < res.length; i++) res[i] = hf(buf[i * 4]); }
      // чистим всё
      Object.keys(T).forEach(k => { gl.deleteTexture(T[k].tex); });
      Object.values(pool).forEach(a => a.forEach(t => gl.deleteTexture(t.tex))); for (const k in pool) delete pool[k];
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return res;
    }
    return { run, dispose() { try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch (e) { } } };
  }
  return { create, supported };
})();
if (typeof module !== 'undefined') module.exports = U2GL;
