/* De reis in 3D (25-12-2026). Eén canvas achter de teksten: elke wereld is een echte render met dieptekaart (public/diepte/, wit = dichtbij),
   dus de voorgrond schuift los van de achtergrond. Tussen twee werelden ligt een hyperspace-sprong die op de scroll loopt.
   Zonder WebGL, met de beweging uit of met Save-Data blijft de gewone reis (server.css) staan. */
(() => {
  const root = document.documentElement, reis = document.querySelector('[data-reis3d]');
  const W = reis ? JSON.parse(reis.dataset.reis3d) : [], smal = matchMedia('(max-aspect-ratio: 4/5)'), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), glad = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const FS = `precision highp float; varying vec2 v; uniform sampler2D iA, dA, iB, dB; uniform vec2 uR, uCam; uniform vec3 uFA, uFB; uniform float uW, uT, uDolA, uDolB, uReis; uniform vec3 uK; uniform vec4 uL[5]; uniform float uS, uAsp, uZm, uRnd;
  float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
  vec2 dek(vec2 p, vec3 f){ p = (p - vec2(.5, .5 + f.z)) / f.y + .5; float a = uR.x / uR.y, b = uAsp; vec2 s = a > b ? vec2(1., b / a) : vec2(a / b, 1.); vec2 o = (vec2(1.) - s) * vec2(f.x, .5); return o + p * s; }
  vec2 vv;
  vec2 zoek(sampler2D d, vec2 u, vec2 c, vec2 cam, float dol){ vec2 off = cam + (u - c) * dol; if (uRnd > 0.) { vec2 e = smoothstep(vec2(0.), vec2(uRnd), vv) * smoothstep(vec2(1.), vec2(1. - uRnd), vv); off *= e.x * e.y; } vec2 s = u; float vh = 1., vd = 0.; for (int i = 0; i <= STAP; i++) { float h = 1. - float(i) / float(STAP); vec2 q = u - off * h; float z = texture2D(d, q).r; if (z >= h) { float a = z - h, b = vh - vd; float k = a / max(a + b, 1e-4); return u - off * mix(h, vh, i == 0 ? 0. : k); } vh = h; vd = z; s = q; } return s; }
  vec3 wereld(sampler2D im, sampler2D d, vec2 p, vec3 f, float dol, float veeg, bool licht){
    vec2 c = vec2(.5, .47), u = dek((p - .5) / uZm + .5, f); vec2 s = zoek(d, u, c, uCam, dol); vec3 k;
    if (veeg > .004) { k = vec3(0.); vec2 m = dek(vec2(.5, .5 + f.z), f); float g = h1(dot(floor(p * uR), vec2(1., 57.3))); for (int i = 0; i < 10; i++) { float a = (float(i) + g) / 10.; k += texture2D(im, m + (s - m) * (1. - veeg * a)).rgb; } k /= 10.; }
    else k = texture2D(im, s).rgb;
    if (licht) { float z = texture2D(d, s).r; for (int i = 0; i < 5; i++) { vec4 l = uL[i]; if (l.w == 0.) continue; vec2 r = (s - l.xy) * vec2(16. / 9., 1.); float g = .0011 + .003 * l.z; r.x *= r.x * sign(l.w) < 0. ? .16 : 1.; float e = exp(-dot(r, r) / (g * g)) + .28 * exp(-length(r) / (g * 3.4)); k += e * smoothstep(-.02, .02, l.z - z) * (l.w > 0. ? vec3(1., .82, .55) : vec3(.6, .82, 1.)) * abs(l.w); } }
    if (f.y < 1.) { vec2 e = smoothstep(vec2(0.), vec2(.10), u) * smoothstep(vec2(1.), vec2(.90), u); k *= e.y * e.x; }
    return k; }
  vec3 tunnel(vec2 q, float kr){ float r = length(q) + 1e-4, a = atan(q.y, q.x) / 6.28318 + .5; vec3 k = vec3(0.); for (int j = 0; j < 4; j++) { float J = float(j), n = 90. + 74. * J, id = mod(floor(a * n), n), f = fract(a * n) - .5, R = h1(id + J * 311.), z = .22 / r; float p = fract(z * (.35 + .3 * R) + R * 7. + uReis * (1.2 + R)); float len = .05 + .42 * kr; float l = smoothstep(0., .03, p) * smoothstep(len, len * .25, p); float b = smoothstep(.5, .04, abs(f)) * step(.35, h1(id * 3.7 + J)); k += l * b * mix(vec3(1.), uK, .25 + .7 * R) * smoothstep(.015, .4, r) * 1.05; }
    float g = exp(-r * 5.); k += uK * g * .55 * kr + vec3(1.) * exp(-r * 15.) * kr; k += uK * .10 * kr * smoothstep(1.2, .1, r); return k; }
  void main(){ vec2 p = v; vv = v; vec2 q = (p - .5) * vec2(uR.x / uR.y, 1.); vec3 k;
    if (uW <= 0.) { k = wereld(iA, dA, p, uFA, uDolA, 0., true); }
    else { float r = length(q), hk = atan(q.y, q.x), ruw = r * (1. + .10 * sin(hk * 37. + 3. * sin(hk * 11.)) + .07 * sin(hk * 83.)), kr = smoothstep(.0, .42, uW) * smoothstep(1., .58, uW);
      float a = 1. - smoothstep(.2, .5, uW + r * .12), rand = smoothstep(.47, .93, uW) * 1.7, b = smoothstep(rand, rand * .3 - .03, ruw) * step(.47, uW);
      k = tunnel(q, kr) * smoothstep(.02, .22, uW) * smoothstep(1., .72, uW);
      if (a > 0.) { float z = pow(uW / .5, 2.); vec3 A = wereld(iA, dA, (p - .5) / (1. + z * .9) + .5, uFA, uDolA + z * .5, .5 * z, false); k = k * (1. - a * .72) + A * a * (1. + z * .5); }
      if (b > 0.) { float z = pow(1. - clamp((uW - .5) / .5, 0., 1.), 2.); vec3 B = wereld(iB, dB, (p - .5) / (1. + z * .7) + .5, uFB, uDolB - z * .3, .55 * z, false); k = mix(k, B * (1. + z * 1.2), b) + uK * z * b * .22; k += uK * exp(-pow((ruw - rand * .7) * 4., 2.)) * .22 * smoothstep(1., .7, uW); }
      k += mix(uK, vec3(1.), .55) * exp(-pow((uW - .49) * 16., 2.)) * (.10 + .42 * exp(-r * 3.)); }
    if (uRnd == 0.) k *= 1. - .3 * smoothstep(.5, 1.15, length(q) / max(uR.x / uR.y, 1.) * 1.35); gl_FragColor = vec4(k * uS, 1.); }`;
  let doek, gl, L, T = {}, textuur, bind, vak, zicht = false, bezig = false, pos = null, schaal = 1, tijd = 0, vorig = 0, traag = 0, muis = [0, 0], cam = [0, 0], teksten, H = 1, top = 0, aan = false, reisT = 0;
  const kan = () => root.dataset.beweging !== 'uit' && !(navigator.connection && navigator.connection.saveData);
  const motor = () => {
    const doek = document.createElement('canvas'), o = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }, gl = doek.getContext('webgl', o); if (!gl) return null;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }, P = gl.createProgram(); const f = sh(gl.FRAGMENT_SHADER, FS.replace(/STAP/g, smal.matches ? '10' : '16'));
    gl.attachShader(P, sh(gl.VERTEX_SHADER, 'attribute vec2 a; varying vec2 v; void main(){ v = vec2(a.x, 1. - a.y); gl_Position = vec4(a * 2. - 1., 0., 1.); }')); gl.attachShader(P, f); gl.linkProgram(P);
    if (!gl.getProgramParameter(P, gl.LINK_STATUS)) { console.warn('reis3d', gl.getShaderInfoLog(f)); return null; }
    gl.useProgram(P); const L = new Proxy({}, { get: (m, n) => m[n] ??= gl.getUniformLocation(P, n) }); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); const a = gl.getAttribLocation(P, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    ['iA', 'dA', 'iB', 'dB'].forEach((n, i) => gl.uniform1i(L[n], i));
    const textuur = src => new Promise((ja, nee) => { const i = new Image(); i.decoding = 'async'; i.onload = () => (i.decode ? i.decode() : Promise.resolve()).catch(() => {}).then(() => { if (!gl) return nee(); const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, i); for (const [k, w] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, w); ja(t); }); i.onerror = nee; i.src = src; }), bind = (n, t) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); };
    return { doek, gl, L, textuur, bind }; };
  const bouw = () => { const m = motor(); if (!m) return false; ({ doek, gl, L, textuur, bind } = m); gl.uniform1f(L.uAsp, 16 / 9); gl.uniform1f(L.uZm, 1.07); gl.uniform1f(L.uRnd, 0); doek.addEventListener('webglcontextlost', e => { e.preventDefault(); uit(); }); return true; };
  const haal = i => { if (i < 0 || i >= W.length || T[i]) return; const w = W[i], b = w.b.find(x => x >= Math.max(innerWidth, innerHeight * 16 / 9) * Math.min(devicePixelRatio, 1.5) * .8) || w.b[w.b.length - 1], pad = `/beeld/${w.n}-${b}.`; T[i] = {}; Promise.all([textuur(pad + 'avif').catch(() => textuur(pad + 'webp')), textuur(`/diepte/${w.n}.webp`)]).then(([im, d]) => { T[i] = { im, d, ok: true }; start(); }).catch(() => { delete T[i]; }); };
  const maat = () => { H = innerHeight; const r = vak.parentElement.getBoundingClientRect(); top = r.top + scrollY; const d = Math.min(devicePixelRatio || 1, smal.matches ? 1.4 : 1.5) * schaal; doek.width = Math.round(vak.clientWidth * d); doek.height = Math.round(vak.clientHeight * d); gl.viewport(0, 0, doek.width, doek.height); };
  /* voorbijvliegend verkeer: x loopt, z = diepte, dus het verdwijnt achter torens */
  const verkeer = w => { const u = new Float32Array(20); (w.v || []).forEach(([y, z, s, f], i) => { const x = ((tijd * s + f) % 1.5 + 1.5) % 1.5 - .25; u.set([x, y + Math.sin(tijd * .4 + i) * .006, z, s > 0 ? 1.1 : -1.1], i * 4); }); return u; };
  const loop = nu => {
    if (!zicht || !aan) { bezig = false; return; }
    const dt = Math.min(60, nu - vorig || 16); vorig = nu; tijd += dt / 1000;
    if (dt > 26) traag++; else traag = Math.max(0, traag - .5); if (traag > 24 && schaal > .5) { schaal *= .8; traag = 0; maat(); }
    const doel = clamp((scrollY - top) / (H * LEN), -.7, W.length - 1 + .5); pos = pos === null ? doel : pos + (doel - pos) * (1 - Math.pow(.86, dt / 16.7)); for (const j of [0, 1]) cam[j] += (muis[j] - cam[j]) * .05;
    const p = Math.max(0, pos), i = Math.min(W.length - 1, Math.floor(p)), f = p - i, rust = 1 - 1 / LEN, w = i < W.length - 1 ? clamp((f - rust - .06) / (1 - rust - .12)) : 0, A = T[i], B = T[i + 1];
    haal(i); if (f > .1 || pos > -.3) haal(i + 1); if (i > 0 && !B) haal(i - 1);
    reisT += (w > 0 && w < 1 ? dt / 1000 * .35 : 0);
    if (A && A.ok) { const kan2 = B && B.ok; bind(0, A.im); bind(1, A.d); if (kan2) { bind(2, B.im); bind(3, B.d); } const a = W[i], b = W[i + 1] || a, sm = smal.matches;
      gl.uniform2f(L.uR, doek.width, doek.height); gl.uniform2f(L.uCam, (cam[0] * .016 + Math.sin(tijd * .33) * .007) * (sm ? .7 : 1), cam[1] * .010 + Math.cos(tijd * .27) * .004); const fz = q => sm && q.s ? [q.f[0], q.s[0], q.s[1]] : [q.f[0], 1, 0]; gl.uniform3fv(L.uFA, fz(a)); gl.uniform3fv(L.uFB, fz(b));
      const rustA = pos < 0 ? pos : Math.min(f, rust + .1); gl.uniform1f(L.uDolA, .05 + .16 * (pos < 0 ? pos * .7 : rustA)); gl.uniform1f(L.uDolB, .05); gl.uniform1f(L.uW, kan2 ? w : 0); gl.uniform1f(L.uReis, w * 2.2 + reisT); gl.uniform3fv(L.uK, b.k); gl.uniform4fv(L['uL[0]'], verkeer(a)); gl.uniform1f(L.uS, 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); if (!doek.dataset.klaar) { doek.dataset.klaar = ''; } }
    teksten.forEach((t, j) => { const d = pos - j, o = j === W.length - 1 && d > 0 ? 1 : j === 0 && d < 0 ? 1 : d < 0 ? glad((d + .13) / .11) : 1 - glad((d - rust - .01) / .1); if (t.o !== o) { t.o = o; t.e.style.opacity = o; t.e.style.visibility = o < .02 ? 'hidden' : ''; } });
    const sch = Math.max(...teksten.map(t => t.o)); if (vak.s !== sch) { vak.s = sch; vak.style.setProperty('--tekst', sch.toFixed(3)); }
    requestAnimationFrame(loop); };
  const start = () => { if (!bezig && zicht && aan) { bezig = true; vorig = performance.now(); requestAnimationFrame(loop); } };
  const LEN = 1.5;
  /* het eerste scherm: de foto krijgt diepte onder de lasers door; vuur.js leest dezelfde verschuiving uit window.HSCAM */
  function diep(h) {
    const cfg = JSON.parse(h.dataset.diep), lasers = 'vuur' in h.dataset, img = h.querySelector('img');
    let m = null, zien = true, loopt = false, t = 0, vo = 0, mu = [0, 0], c = [0, 0], bron = '', X = null, zak = 0, traag = 0, sch = 1;
    const maat = () => { if (!m) return; const d = Math.min(devicePixelRatio || 1, 1.5) * sch; m.doek.width = Math.round(h.clientWidth * d); m.doek.height = Math.round(h.clientHeight * d); m.gl.viewport(0, 0, m.doek.width, m.doek.height); };
    const laad = () => { const s = img.currentSrc; if (!s || s === bron) return; bron = s; const st = s.includes('-staand-'); Promise.all([m.textuur(s), m.textuur(`/diepte/${st && cfg.ds || cfg.d}.webp`)]).then(([im, d]) => { X = { im, d, st }; X.f = fx(); m.gl.uniform1f(m.L.uAsp, img.naturalWidth / img.naturalHeight); m.gl.uniform1f(m.L.uZm, 1); m.gl.uniform1f(m.L.uRnd, .07); m.bind(0, im); m.bind(1, d); m.bind(2, im); m.bind(3, d); beeld(); }).catch(() => {}); };
    const verkeer = cfg.v || [], fx = () => { const f = parseFloat(getComputedStyle(img).objectPosition) / 100; return isNaN(f) ? .5 : f; };
    const lus = nu => { if (!zien || !kan() || !X) { loopt = false; if (lasers) window.HSCAM = null; return; } const dt = Math.min(60, nu - vo || 16); vo = nu; t += dt / 1000; if (dt > 26) traag++; else traag = Math.max(0, traag - .5); if (traag > 24 && sch > .5) { sch *= .8; traag = 0; maat(); }
      for (const j of [0, 1]) c[j] += (mu[j] - c[j]) * .045; zak += (clamp(scrollY / innerHeight) - zak) * .15; const L = m.L, x = c[0] * .014 + Math.sin(t * .31) * .006, y = c[1] * .008 + Math.cos(t * .23) * .003, u = new Float32Array(20);
      verkeer.forEach(([yy, z, s, f], i) => u.set([((t * s + f) % 1.5 + 1.5) % 1.5 - .25, yy + Math.sin(t * .5 + i * 2) * .005, z, s > 0 ? 1.1 : -1.1], i * 4));
      m.gl.uniform2f(L.uR, m.doek.width, m.doek.height); m.gl.uniform2f(L.uCam, x, y); m.gl.uniform3f(L.uFA, X.f, 1, 0); m.gl.uniform3f(L.uFB, X.f, 1, 0); m.gl.uniform1f(L.uDolA, .02 + zak * .16); m.gl.uniform1f(L.uW, 0); m.gl.uniform1f(L.uS, 1); m.gl.uniform4fv(L['uL[0]'], u); m.gl.drawArrays(m.gl.TRIANGLE_STRIP, 0, 4); m.doek.style.opacity = 1; if (lasers) window.HSCAM = [x, y, .02 + zak * .16]; requestAnimationFrame(lus); };
    const beeld = () => { if (!loopt && zien && kan() && X) { loopt = true; vo = performance.now(); requestAnimationFrame(lus); } };
    const begin = () => { if (m || !kan()) return; m = motor(); if (!m) return; m.doek.className = 'hero__diep'; m.doek.setAttribute('aria-hidden', 'true'); h.querySelector('picture').after(m.doek); maat(); laad(); m.doek.addEventListener('webglcontextlost', e => { e.preventDefault(); X = null; m.doek.remove(); }); };
    const straks = () => (window.requestIdleCallback || (f => setTimeout(f, 200)))(begin, { timeout: 1200 }); document.readyState === 'complete' ? straks() : addEventListener('load', straks);
    img.addEventListener('load', () => m && laad()); addEventListener('hs-beweging', () => { if (!kan()) { if (m) m.doek.style.opacity = 0; } else { begin(); beeld(); } });
    let r; addEventListener('resize', () => { clearTimeout(r); r = setTimeout(maat, 120); }); new IntersectionObserver(e => { zien = e[e.length - 1].isIntersecting; beeld(); }).observe(h);
    if (matchMedia('(hover: hover)').matches) h.parentElement.addEventListener('pointermove', e => { mu = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1]; }, { passive: true });
  }
  const zetAan = () => { if (aan) return; if (!gl && !bouw()) { gl = null; return; } vak ||= Object.assign(document.createElement('div'), { className: 'reis3d__vak' }); if (!vak.parentElement) { const b = Object.assign(document.createElement('div'), { className: 'reis3d' }); b.setAttribute('aria-hidden', 'true'); vak.append(doek); b.append(vak); reis.prepend(b); }
    root.dataset.reis3d = ''; aan = true; teksten = [...reis.querySelectorAll('.reis__tekst')].map(e => ({ e, o: -1 })); maat(); start(); };
  const uit = () => { if (!aan) return; aan = false; delete root.dataset.reis3d; teksten.forEach(t => { t.e.style.opacity = t.e.style.visibility = ''; }); };
  const kies = () => kan() ? zetAan() : uit();
  document.querySelectorAll('[data-diep]').forEach(diep); if (!reis) return;
  kies(); addEventListener('hs-beweging', kies);
  new IntersectionObserver(e => { zicht = e[e.length - 1].isIntersecting; if (zicht && aan) maat(); start(); }, { rootMargin: '60% 0px' }).observe(reis);
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (aan) maat(); }, 120); }); addEventListener('load', () => aan && maat());
  if (matchMedia('(hover: hover)').matches) reis.addEventListener('pointermove', e => { muis = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1]; }, { passive: true });
})();
