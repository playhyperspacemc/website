/* vuur.js - lasers die door een stilstaande stadsfoto schieten, met echte diepte.
 *
 * Hang het in een pagina met [data-vuur] om een foto; zie VERSLAG.md voor het contract.
 * Alleen stralen en inslagen worden getekend (WebGL, mix-blend-mode: screen) over de <img>.
 * De dieptekaart (log-diepte, 8 bit) bepaalt per beeldpunt of een straal achter een toren valt.
 * Geen bibliotheken, niets bij het inlezen van het script behalve het aanhaken van waarnemers.
 */
(function () {
  'use strict';

  // ---- afstellen ------------------------------------------------------------
  var STAART = 0.18;          // staart = deel van de baan (in wereldfractie)
  var R_GLOED = 1.56, R_KERN = 0.39;   // 22-12: +30% (was 1,2 / 0,3), Gio wil ze groter en feller zien   // stralen in blokken (gemeten op de proefscene; 0,6/0,15 was te dun, zie VERSLAG)
  var R_FLITS = 18.0;          // straal van de inslaggloed in blokken
  var MAX_TEGELIJK = 6;
  var DPR_MAX = 1.5, BREEDTE_MAX = 2560;
  var ZICHT_MIN = 0.15;       // onder dit deel van het vak komt er niets nieuws bij
  var FLITS_VOL = 80, FLITS_DOOF = 110, FLITS_EIND = 560; // ms
  var KIJK_VOORUIT = '350px 0px 350px 0px';

  var mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null; // reduce: geen canvas, geen verzoeken

  var stil = document.documentElement.getAttribute('data-beweging') === 'uit';   // stilgezet (site-knop, localStorage) of Save-Data
  var instanties = [];
  var filmAan = false;   // de held speelt een video: dan tekenen de lasers niet (de film heeft zijn eigen lasers)
  window.addEventListener('hs-held-film', function (e) {
    filmAan = !!(e.detail && e.detail.aan);
    for (var i = 0; i < instanties.length; i++) { if (instanties[i].cv) instanties[i].cv.style.visibility = filmAan ? 'hidden' : ''; kick(instanties[i]); }
  });
  window.addEventListener('hs-beweging', function (e) {   // de knop van de site (hs.js)
    stil = !!(e.detail && e.detail.uit);
    for (var i = 0; i < instanties.length; i++) { probeer(instanties[i]); kick(instanties[i]); tip(instanties[i]); }
  });
  var haak = { beelden: 0, levend: 0, maxLevend: 0, log: [], proef: null, bench: null, klaar: null, info: null };
  var haakKlaar;
  haak.klaar = new Promise(function (ok) { haakKlaar = ok; });

  // ---- shaders -------------------------------------------------------------
  var VS = [
    'attribute vec2 aC;',
    'uniform vec2 uQa, uQb, uRes; uniform float uE;',
    'varying vec2 vP;',
    'void main(){',
    '  vec2 d = uQb - uQa; float l = length(d);',
    '  vec2 al = l > 1e-3 ? d / l : vec2(1.0, 0.0); vec2 pe = vec2(-al.y, al.x);',
    '  vec2 pos = mix(uQa, uQb, aC.x) + al * (aC.x * 2.0 - 1.0) * uE + pe * aC.y * uE;',
    '  vP = pos;',
    '  gl_Position = vec4(pos.x / uRes.x * 2.0 - 1.0, 1.0 - pos.y / uRes.y * 2.0, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FS = [
    'precision highp float;',
    'uniform float uMode, uWa, uWb, uTauT, uTauH, uP, uTail, uVol, uFW, uRG, uRC, uStr, uInt, uRad, uZb;',
    'uniform vec2 uP0, uP1, uOff, uSz, uZ; uniform vec3 uCam3;',
    'uniform sampler2D uD;',
    'varying vec2 vP;',
    'const vec3 KERN = vec3(1.0, 0.953, 0.918);',   // #fff3ea
    'const vec3 GLOED = vec3(1.0, 0.267, 0.2);',    // #ff4433
    // zelfde log-schaal als de dieptekaart, in grijswaarden
    'float diepteV(float z){ return clamp(log(z / uZ.x) / uZ.y, 0.0, 1.0) * 255.0; }',
    'void main(){',
    '  vec3 col; float vis;',
    '  vec2 du = (vP - uOff) / uSz, ds = du, df = uCam3.xy + (du - vec2(0.5, 0.47)) * uCam3.z;',   // 25-12: de foto schuift met de diepte mee (reis3d.js), de torens dekken de laser dus op de nieuwe plek af
    '  for (int i = 0; i < 3; i++) ds = du - df * (1.0 - texture2D(uD, ds).r);',
    '  float sf = texture2D(uD, ds).r * 255.0;',
    '  if (uMode < 0.5) {',
    '    vec2 d = uP1 - uP0; float dd = max(dot(d, d), 1e-3);',
    '    float tau = clamp(dot(vP - uP0, d) / dd, uTauT, uTauH);',
    '    float invz = mix(uWa, uWb, tau);',           // 1/z loopt lineair over het scherm
    '    float z = 1.0 / invz; float s = tau * uWb * z;',  // s = wereldfractie op deze plek
    '    float ramp = uVol > 0.5 ? 1.0 : clamp((s - (uP - uTail)) / uTail, 0.0, 1.0);',
    '    float dist = length(vP - (uP0 + d * tau));',
    '    float wG = clamp(uRG * uFW * invz, 2.1, 48.0);',
    '    float wC = clamp(uRC * uFW * invz, 1.2, 17.0);',
    '    float r = dist / wG, rc = dist / wC;',
    '    float glow = exp(-r * r) * 0.75 + exp(-r * 0.9) * 0.22 + exp(-r * 0.32) * 0.07;',  // + zachte nevel eromheen
    '    float core = exp(-rc * rc);',
    '    float hot = ramp;',
    '    vec2 hv = vP - (uP0 + d * uTauH); float hd = length(hv) / (wG * 3.0);',  // kop van de lans
    '    col = GLOED * glow * hot + KERN * core * pow(ramp, 1.5) * 1.1',
    '        + GLOED * exp(-hd * hd) * 0.55 + KERN * exp(-hd * hd * 6.0) * 0.5;',
    '    vis = 1.0 - smoothstep(sf + 2.0, sf + 5.0, diepteV(z));',
    '  } else {',
    '    vec2 dv = vP - uP0; float r = length(dv) / uRad;',
    '    float rk = length(dv) / min(uRad * 0.2, 9.0);',   // 22-12 (r4): de witte kern blijft een vonk (max ~9 px), ook bij een dichtbije inslag
    '    float core = exp(-rk * rk), glow = exp(-r * r * 5.5) * 0.75;',
    '    float prox = 1.0 - smoothstep(5.0, 18.0, abs(sf - diepteV(uZb)));',  // alleen op vlakken op gelijke diepte (de gevel)
    '    float yy = dv.y / (0.05 * uRad + 0.8);',
    '    float st = exp(-abs(dv.x) / (uRad * 0.3)) * exp(-yy * yy) * 0.5;',  // lage horizontale streep
    '    float an = atan(dv.y, dv.x);',
    '    float ster = exp(-r * 3.2) * pow(abs(cos(an * 3.0 + 0.4)), 30.0) * 0.55;',   // zes zachte stralen
    '    col = (KERN * (core * 1.2 + ster * 0.5) + GLOED * (glow + st + ster + exp(-r * r * 1.1) * 1.0 * prox)) * uInt * 1.3;',
    '    float bz = diepteV(uZb);',
    // ruimere marge dan de straal: de schijf ligt op een schuin vlak (grond) en mag niet half wegvallen;
    // weg achter een dichterbije toren; niet uitsmeren over ver oppervlak (lucht) erachter
    '    vis = (1.0 - smoothstep(sf + 6.0, sf + 14.0, bz)) * mix(1.0, 0.35, smoothstep(6.0, 20.0, sf - bz));',
    '  }',
    '  col = clamp(col * vis * uStr, 0.0, 1.0);',
    '  gl_FragColor = vec4(col, max(col.r, max(col.g, col.b)));',  // voorvermenigvuldigd
    '}'
  ].join('\n');

  var UNIFORMEN = ['uMode', 'uWa', 'uWb', 'uTauT', 'uTauH', 'uP', 'uTail', 'uVol', 'uFW', 'uRG', 'uRC', 'uStr', 'uInt',
    'uRad', 'uZb', 'uP0', 'uP1', 'uOff', 'uSz', 'uZ', 'uCam3', 'uD', 'uQa', 'uQb', 'uRes', 'uE'];

  function glad(x, a, b) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function tussen(a, b) { return a + Math.random() * (b - a); }

  // Schermfractie t bij wereldfractie s (1/z is lineair over de lijn op het scherm).
  function schermT(s, wa, wb) {
    return s * wa / ((1 - s) * wb + s * wa); //PERSP
  }

  // ---- een instantie per [data-vuur] -----------------------------------------
  function maak(el) {
    var img = el.querySelector('img');
    if (!img) return;
    var S = {
      el: el, img: img, cv: null, gl: null, L: null, prog: null, tex: null, buf: null,
      data: null, diepteIm: null, bron: '', laadNr: 0, ready: false, dood: false,
      dichtbij: false, zicht: 0, vast: false,
      oX: 0, oY: 0, sW: 1, sH: 1, cwPx: 0, chPx: 0,
      balken: [], levend: 0, raf: 0, timer: 0, volgende: 0, salvo: 0, laatste: -1, laatste2: -1,
      flitsen: new Float64Array(8), flitsN: 0, ver: [], scheer: []
    };
    for (var i = 0; i < MAX_TEGELIJK; i++) S.balken.push({ aan: false, r: null, t0: 0, dur: 1 });
    instanties.push(S);

    // -- waarnemers (alleen aanhaken; geen layout lezen)
    var ioDicht = new IntersectionObserver(function (es) {
      var e = es[es.length - 1];
      S.nabij = e.isIntersecting; probeer(S);
    }, { rootMargin: KIJK_VOORUIT });
    ioDicht.observe(el);
    S.weg = [function () { ioDicht.disconnect(); }];

    var stappen = []; for (var k = 0; k <= 50; k++) stappen.push(k / 50);
    var ioZicht = new IntersectionObserver(function (es) {
      var e = es[es.length - 1];
      var h = Math.min(e.boundingClientRect.height, innerHeight) || 1;
      S.zicht = e.isIntersecting ? Math.min(1, e.intersectionRect.height / h) : 0;
      kick(S);
    }, { threshold: stappen });
    ioZicht.observe(el);
    S.weg.push(function () { ioZicht.disconnect(); });

    var vis = function () { kick(S); }, laden = function () { if (S.dichtbij) controleerBron(S); };
    document.addEventListener('visibilitychange', vis);
    img.addEventListener('load', laden);
    S.weg.push(function () { document.removeEventListener('visibilitychange', vis); img.removeEventListener('load', laden); });
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () { if (S.ready) pas(S); });
      ro.observe(el); S.weg.push(function () { ro.disconnect(); });
    }
    return S;
  }

  // Stilgezet (knop, Save-Data): niets ophalen, geen canvas, geen WebGL. Zodra de beweging weer aan gaat, alsnog starten.
  function probeer(S) { if (S.nabij && !S.dichtbij && !stil && !S.dood) { S.dichtbij = true; start(S); } }
  function wil(S) {
    return S.ready && !S.dood && !S.vast && !stil && !filmAan && !document.hidden && S.zicht > ZICHT_MIN;
  }
  function sterkte(S) { return 0.2 + 0.8 * glad(S.zicht, ZICHT_MIN, 0.6); }

  // ---- opstart: canvas, GL, data -------------------------------------------
  function start(S) {
    var cs = getComputedStyle(S.el);
    if (cs.position === 'static') S.el.style.position = 'relative';
    var cv = S.cv = document.createElement('canvas');
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:absolute;pointer-events:none;mix-blend-mode:screen;display:block;left:0;top:0;width:0;height:0';
    S.el.appendChild(cv);
    cv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); verlies(S); });
    cv.addEventListener('webglcontextrestored', function () { herstel(S); });
    bouwGL(S, function (ok) { if (!ok) return uit(S); controleerBron(S); });
  }

  function uit(S) { // netjes niets
    S.dood = true; stopAlles(S);
    if (S.cv && S.cv.parentNode) S.cv.parentNode.removeChild(S.cv);
    tip(S);
  }

  // Asynchroon: de shaders worden gecompileerd en gelinkt zonder dat we erop wachten (KHR_parallel_shader_compile, waar die er is), en de rest van
  // de opzet gebeurt in een volgende taak. Zo blokkeert het starten van de lasers de pagina niet (gemeten 22-12: 263 ms in één taak bij 4x CPU, software-GL).
  function bouwGL(S, klaar) {
    var gl = S.gl = S.cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    if (!gl) return klaar(false);
    function sh(type, src) {
      var o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o);
      return gl.getShaderParameter(o, gl.COMPILE_STATUS) ? o : null;
    }
    var ext = gl.getExtension('KHR_parallel_shader_compile');
    var vs = gl.createShader(gl.VERTEX_SHADER), fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(vs, VS); gl.compileShader(vs); gl.shaderSource(fs, FS); gl.compileShader(fs);
    var p = S.prog = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    var wacht = function () {
      if (S.dood || gl.isContextLost()) return;
      if (ext && !gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)) { setTimeout(wacht, 16); return; }
      afronden();
    };
    if (ext) wacht(); else setTimeout(wacht, 0);
    function afronden() {
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS) || !gl.getShaderParameter(fs, gl.COMPILE_STATUS) || !gl.getProgramParameter(p, gl.LINK_STATUS)) return klaar(false);
    gl.useProgram(p);
    S.L = {};
    for (var i = 0; i < UNIFORMEN.length; i++) S.L[UNIFORMEN[i]] = gl.getUniformLocation(p, UNIFORMEN[i]);
    S.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, S.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    var a = gl.getAttribLocation(p, 'aC');
    gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.clearColor(0, 0, 0, 0);
    S.tex = gl.createTexture();
    zetTextuur(S);
    gl.uniform1i(S.L.uD, 0);
    klaar(true);
    }
  }

  // zonder dieptekaart: alles "lucht" (255), dus alles zichtbaar
  function zetTextuur(S) {
    var gl = S.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, S.tex);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (S.diepteIm) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, S.diepteIm);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  function verlies(S) { S.ready = false; stopAlles(S); }
  function herstel(S) {
    bouwGL(S, function (ok) { if (!ok) return uit(S); S.ready = !!S.data; if (S.ready) { pas(S); kick(S); } });
  }

  // Staat er '-staand-' in currentSrc, dan de staand-bestanden; opnieuw laden bij een andere bron.
  function controleerBron(S) {
    if (!S.L) return; // shaders nog niet klaar; start() roept dit daarna zelf aan
    var src = S.img.currentSrc || S.img.src || '';
    var staand = src.indexOf('-staand-') >= 0;
    var a = S.el.dataset;
    var dUrl = (staand && a.vuurDiepteStaand) || a.vuurDiepte;
    var sUrl = (staand && a.vuurStralenStaand) || a.vuurStralen;
    var bron = dUrl + '|' + sUrl;
    if (!dUrl || !sUrl || bron === S.bron) { if (S.ready) pas(S); return; }
    S.bron = bron; S.isStaand = staand; S.ready = false; stopAlles(S);
    var nr = ++S.laadNr;
    var pJson = fetch(sUrl).then(function (r) { if (!r.ok) throw 0; return r.json(); });
    var pIm = new Promise(function (ok) {
      var im = new Image();
      im.onload = function () { ok(im); };
      im.onerror = function () { ok(null); };  // geen diepte: alles zichtbaar
      im.src = dUrl;
    });
    Promise.all([pJson, pIm]).then(function (r) {
      if (nr !== S.laadNr || S.dood) return;
      S.data = r[0]; S.diepteIm = r[1];
      zetLijsten(S);
      zetTextuur(S);
      S.ready = true; pas(S); kick(S);
      if (!S.klik) { S.klik = true; klikken(S); }
      if (S === instanties[0]) haakKlaar(true);
    }).catch(function () { /* geen data: niets doen */ });
  }

  // ---- welke stralen (r4, 22-12): alleen die door het zichtbare deel van de foto lopen ------------------
  // Op een staand scherm is de foto links en rechts weggesneden en de onderste helft ligt onder de tekst: de meeste stralen sloegen buiten beeld in.
  // Een straal doet mee als zijn lijn van begin naar inslag minstens twee van tien punten in het zichtbare vak heeft; ligt de inslag zelf in beeld, dan telt hij driemaal.
  function zetLijsten(S) {
    var R = S.data.stralen, rc = null;
    if (S.sW > 1 && S.cv) {
      var cw = S.cv.width, ch = S.cv.height, m = 0.04;
      var vrij = S.vrij || 1;
      rc = [cw * m, ch * m, cw * (1 - m), ch * Math.min(1 - m, vrij)];
    }
    var ver = [], scheer = [];
    for (var i = 0; i < R.length; i++) {
      var w = 1;
      if (rc) {
        var r = R[i], n = 0, bin = false;
        for (var k = 0; k <= 10; k++) {
          var t = k / 10, u = r.a[0] + (r.b[0] - r.a[0]) * t, v = r.a[1] + (r.b[1] - r.a[1]) * t;
          var x = S.oX + u * S.sW, y = S.oY + v * S.sH;
          var ok = x >= rc[0] && x <= rc[2] && y >= rc[1] && y <= rc[3];
          if (ok) { n++; if (k === 10) bin = true; }
        }
        w = n < 2 ? 0 : (bin ? 3 : 1);
      }
      for (var q = 0; q < w; q++) (R[i].soort === 'scheer' ? scheer : ver).push(i);
    }
    S.ver = ver.length >= 3 ? ver : []; S.scheer = scheer;
    if (!S.ver.length && !S.scheer.length) for (i = 0; i < R.length; i++) (R[i].soort === 'scheer' ? S.scheer : S.ver).push(i);
  }

  // ---- maat en cover -------------------------------------------------------
  function deel(tok, vrij) { return tok.slice(-1) === '%' ? vrij * parseFloat(tok) / 100 : (parseFloat(tok) || 0); }

  function pas(S) {
    var img = S.img, el = S.el, gl = S.gl;
    if (!gl || !S.data) return;
    var bw = img.offsetWidth, bh = img.offsetHeight;
    if (!bw || !bh) return;
    var iw = img.naturalWidth || S.data.beeld[0], ih = img.naturalHeight || S.data.beeld[1];
    var sc = Math.min(Math.max(1, Math.min(devicePixelRatio || 1, DPR_MAX)), 1e9);
    sc = Math.min(sc, BREEDTE_MAX / bw);
    var cw = Math.max(1, Math.round(bw * sc)), ch = Math.max(1, Math.round(bh * sc));
    var cv = S.cv;
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    cv.style.left = img.offsetLeft + 'px'; cv.style.top = img.offsetTop + 'px';
    cv.style.width = bw + 'px'; cv.style.height = bh + 'px';
    // object-fit: cover met object-position
    var k = Math.max(bw / iw, bh / ih), shw = iw * k, shh = ih * k;
    var op = (getComputedStyle(img).objectPosition || '50% 50%').split(' ');
    var ox = deel(op[0] || '50%', bw - shw), oy = deel(op[1] || op[0] || '50%', bh - shh);
    S.oX = ox * sc; S.oY = oy * sc; S.sW = shw * sc; S.sH = shh * sc;
    var vs = (S.isStaand && el.dataset.vuurVrijStaand) || '';
    S.vrij = 0;
    if (vs) { var te = el.parentNode.querySelector(vs); if (te) S.vrij = Math.max(0.2, (te.getBoundingClientRect().top - el.getBoundingClientRect().top - 12) / bh); }
    zetLijsten(S);
    gl.viewport(0, 0, cw, ch);
    var L = S.L;
    gl.uniform2f(L.uRes, cw, ch);
    gl.uniform2f(L.uOff, S.oX, S.oY); gl.uniform2f(L.uSz, S.sW, S.sH);
    gl.uniform1f(L.uFW, S.sW);
    gl.uniform2f(L.uZ, S.data.znear, Math.log(S.data.zfar / S.data.znear));
    gl.uniform1f(L.uRG, R_GLOED * S.data.f); gl.uniform1f(L.uRC, R_KERN * S.data.f);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  // ---- tekenen -------------------------------------------------------------
  function quad(S, ax, ay, bx, by, e) {
    var L = S.L, gl = S.gl;
    gl.uniform2f(L.uQa, ax, ay); gl.uniform2f(L.uQb, bx, by); gl.uniform1f(L.uE, e);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // p = voortgang (1 = kop is aangekomen), staart in wereldfractie, str = sterkte
  function teken1(S, r, p, staart, vol, str, flitsMs, flitsAan) {
    var gl = S.gl, L = S.L, d = S.data;
    var ax = S.oX + r.a[0] * S.sW, ay = S.oY + r.a[1] * S.sH;
    var bx = S.oX + r.b[0] * S.sW, by = S.oY + r.b[1] * S.sH;
    var wa = 1 / r.a[2], wb = 1 / r.b[2];
    var kop = p < 1 ? p : 1, eind = p - staart; if (eind < 0) eind = 0;
    if (kop < 0) kop = 0;
    if (eind < 1 || flitsAan) {
      if (eind < 1) {
        var tH = schermT(kop, wa, wb), tT = schermT(eind, wa, wb);
        var zmin = 1 / Math.max(wa + (wb - wa) * tH, wa + (wb - wa) * tT);
        var wGm = Math.min(48, Math.max(2.1, R_GLOED * d.f * S.sW / zmin));
        gl.uniform1f(L.uMode, 0);
        gl.uniform2f(L.uP0, ax, ay); gl.uniform2f(L.uP1, bx, by);
        gl.uniform1f(L.uWa, wa); gl.uniform1f(L.uWb, wb);
        gl.uniform1f(L.uTauT, tT); gl.uniform1f(L.uTauH, tH);
        gl.uniform1f(L.uP, p); gl.uniform1f(L.uTail, staart); gl.uniform1f(L.uVol, vol ? 1 : 0);
        gl.uniform1f(L.uStr, str);
        quad(S, ax + (bx - ax) * tT, ay + (by - ay) * tT, ax + (bx - ax) * tH, ay + (by - ay) * tH, 8 * wGm + 3);
      }
    }
    if (flitsAan && flitsMs < FLITS_EIND) {
      var fi = flitsMs < FLITS_VOL ? 1 : Math.exp(-(flitsMs - FLITS_VOL) / FLITS_DOOF);
      var rad = Math.min(90, Math.max(8, R_FLITS * d.f * S.sW / r.b[2]));
      gl.uniform1f(L.uMode, 1);
      gl.uniform2f(L.uP0, bx, by); gl.uniform1f(L.uRad, rad); gl.uniform1f(L.uZb, r.b[2]);
      gl.uniform1f(L.uInt, fi); gl.uniform1f(L.uStr, str);
      quad(S, bx, by, bx, by, rad * 2.0);
    }
  }

  function levend(S, n) { S.levend = n; if (S === instanties[0]) haak.levend = n; }

  function lus(S) {
    S.raf = 0;
    var now = performance.now();
    if (!wil(S)) { stopAlles(S); return; }
    if (now >= S.volgende) spawn(S, now);
    var gl = S.gl, str = haak.str = glad(S.zicht, ZICHT_MIN, 0.75), n = 0;  // alfa mee met zicht: dooft zacht uit
    gl.clear(gl.COLOR_BUFFER_BIT); var c3 = window.HSCAM || [0, 0, 0]; gl.uniform3f(S.L.uCam3, c3[0], c3[1], c3[2]);
    for (var i = 0; i < MAX_TEGELIJK; i++) {
      var b = S.balken[i];
      if (!b.aan) continue;
      var p = (now - b.t0) / b.dur;
      var fl = (p - 1) * b.dur;               // ms sinds aankomst
      var klaar = b.r.raak ? fl >= FLITS_EIND : p - STAART >= 1;
      if (klaar) { b.aan = false; continue; }
      n++;
      teken1(S, b.r, p, STAART, false, str, fl, b.r.raak && p >= 1);
    }
    levend(S, n);
    if (S === instanties[0]) haak.beelden++;
    if (n > 0) S.raf = requestAnimationFrame(function () { lus(S); });
    else { gl.clear(gl.COLOR_BUFFER_BIT); plan(S); }
  }

  function plan(S) {
    if (S.timer) clearTimeout(S.timer);
    S.timer = setTimeout(function () {
      S.timer = 0;
      if (wil(S) && !S.raf) S.raf = requestAnimationFrame(function () { lus(S); });
    }, Math.max(0, S.volgende - performance.now()));
  }

  function kick(S) {
    if (!wil(S)) { if (S.raf || S.timer || S.levend) stopAlles(S); return; }
    if (!S.raf && !S.timer) {
      S.volgende = performance.now() + tussen(150, 450);
      if (S.levend > 0) S.raf = requestAnimationFrame(function () { lus(S); }); else plan(S);
    }
  }

  function stopAlles(S) {
    if (S.raf) cancelAnimationFrame(S.raf);
    if (S.timer) clearTimeout(S.timer);
    S.raf = 0; S.timer = 0;
    for (var i = 0; i < S.balken.length; i++) S.balken[i].aan = false;
    S.salvo = 0; levend(S, 0);
    if (S.gl && !S.gl.isContextLost()) S.gl.clear(S.gl.COLOR_BUFFER_BIT);
  }

  // ---- ritme -----------------------------------------------------------------
  // Mag er op tijdstip fT een flits bij zonder dat er meer dan `hooguit` binnen een seconde vallen? Zo ja, dan telt hij meteen mee (ook die van een klik).
  function flitsMag(S, now, fT, hooguit) {
    var n = 0, w = 0, j;
    for (j = 0; j < S.flitsN; j++) if (S.flitsen[j] > now - 1500) S.flitsen[w++] = S.flitsen[j];
    S.flitsN = w;
    for (j = 0; j < w; j++) if (Math.abs(S.flitsen[j] - fT) < 1000) n++;
    if (n >= hooguit || w >= S.flitsen.length) return false;
    S.flitsen[S.flitsN++] = fT;
    return true;
  }
  function spawn(S, now) {
    var vrij = -1;
    for (var i = 0; i < MAX_TEGELIJK; i++) if (!S.balken[i].aan) { vrij = i; break; }
    var st = sterkte(S);
    if (vrij < 0) { S.volgende = now + 120; return; }
    var lijst = Math.random() < 1 / 5 && S.scheer.length ? S.scheer : (S.ver.length ? S.ver : S.scheer);
    if (!lijst.length) { S.volgende = now + 1000; return; }
    var idx = lijst[(Math.random() * lijst.length) | 0];
    if (lijst.length > 2) for (var t = 0; t < 4 && (idx === S.laatste || idx === S.laatste2); t++) idx = lijst[(Math.random() * lijst.length) | 0];
    var r = S.data.stralen[idx];
    var dur = r.soort === 'scheer' ? tussen(200, 320) : tussen(350, 600);
    // hooguit drie felle flitsen per seconde
    if (r.raak) {
      // wie zelf schiet krijgt de ruimte: dan wachten de eigen lansen
      if (!flitsMag(S, now, now + dur, now - laatsteKlik < 1500 ? 1 : 3)) { S.volgende = now + 250; return; }
    }
    var b = S.balken[vrij];
    b.aan = true; b.r = r; b.t0 = now; b.dur = dur;
    S.laatste2 = S.laatste; S.laatste = idx;
    // volgende: salvo van 2 of 3, anders een gewone tussenpoos (gemiddeld ~0,45 s per lans; drukker gemaakt 21-12, Gio zag te weinig)
    if (S.salvo > 0) { S.salvo--; S.volgende = now + tussen(110, 240); }
    else {
      if (Math.random() < 0.35) { S.salvo = Math.random() < 0.5 ? 1 : 2; S.volgende = now + tussen(110, 240); }
      else S.volgende = now + tussen(450, 800) / st;
    }
    levend(S, S.levend + 1);
    if (S === instanties[0]) { if (S.levend > haak.maxLevend) haak.maxLevend = S.levend; if (haak.log.length < 600) haak.log.push([now, dur, r.raak, r.soort]); }
  }

  // ---- klik: een live lans op het aangeklikte punt -------------------------------
  // Een straal van een vaste bron buiten beeld (boven, aan de kant van het punt) naar het punt, op de diepte die de dieptekaart daar geeft.
  // Daarmee valt hij ook achter een dichterbije toren weg. Hooguit één per 400 ms; alleen als de lasers draaien.
  var laatsteKlik = 0;
  function diepteOp(S, u, v) {
    if (!S.diepteIm) return null;
    if (!S.dCv) { S.dCv = document.createElement('canvas'); S.dCv.width = S.diepteIm.naturalWidth; S.dCv.height = S.diepteIm.naturalHeight; S.dCx = S.dCv.getContext('2d', { willReadFrequently: true }); S.dCx.drawImage(S.diepteIm, 0, 0); }
    var x = Math.min(S.dCv.width - 1, Math.max(0, Math.floor(u * S.dCv.width))), y = Math.min(S.dCv.height - 1, Math.max(0, Math.floor(v * S.dCv.height)));
    return S.dCx.getImageData(x, y, 1, 1).data[0];
  }
  function schietOp(S, cx, cy) {
    var now = performance.now();
    if (now - laatsteKlik < 400 || !wil(S) || !S.cv) return;
    var rc = S.cv.getBoundingClientRect(), sc = S.cv.width / (rc.width || 1);
    var px = (cx - rc.left) * sc, py = (cy - rc.top) * sc;
    var u = (px - S.oX) / S.sW, v = (py - S.oY) / S.sH;          // plek in de foto (0..1)
    if (u < 0 || u > 1 || v < 0 || v > 1) return;
    var g = diepteOp(S, u, v);
    var d = S.data, zb = g == null ? d.zfar * 0.5 : d.znear * Math.exp(g / 255 * Math.log(d.zfar / d.znear));
    var vrij = -1;
    for (var i = 0; i < MAX_TEGELIJK; i++) if (!S.balken[i].aan) { vrij = i; break; }
    if (vrij < 0) return;
    laatsteKlik = now;
    var za = Math.max(d.znear * 1.05, zb * 0.4);
    var dur = tussen(300, 420);
    var r = { a: [u < 0.5 ? u - 0.45 : u + 0.45, -0.32, za], b: [u, v, zb], raak: flitsMag(S, now, now + dur, 3), soort: 'ver' };
    var b = S.balken[vrij]; b.aan = true; b.r = r; b.t0 = now; b.dur = dur;
    if (!S.raf && S.timer) { clearTimeout(S.timer); S.timer = 0; }   // midden in een pauze: niet wachten op de volgende eigen lans
    levend(S, S.levend + 1); kick(S);
  }
  function klikken(S) {
    var vak = S.el.parentNode;                                      // de held: klikken op tekst en knoppen telt niet
    var f = function (e) { if (e.target.closest && e.target.closest('a, button, input, select, textarea, summary, [data-vuur-nee]')) return; if (window.getSelection && String(window.getSelection())) return; schietOp(S, e.clientX, e.clientY); };
    vak.addEventListener('click', f); S.weg.push(function () { vak.removeEventListener('click', f); });
    tip(S);
  }
  // "Klik op het beeld om te schieten" en het richtkruis: alleen als een klik ook echt iets doet
  function tip(S) {
    var vak = S.el.parentNode, kan = !!S.klik && !stil && !S.dood, hint = vak.querySelector('[data-vuur-hint]');
    vak.classList.toggle('hero--schiet', kan); if (hint) hint.hidden = !kan;
  }

  // ---- knop ------------------------------------------------------------------
  var knopLuisteraars = [];
  function knoppen() {
    var bs = document.querySelectorAll('[data-vuur-knop]');
    var klik = function () {
      stil = !stil;
      for (var k = 0; k < bs.length; k++) {
        bs[k].setAttribute('aria-pressed', stil ? 'true' : 'false');
        var tekst = stil ? bs[k].getAttribute('data-uit') : bs[k].getAttribute('data-aan');
        if (tekst) bs[k].textContent = tekst;
      }
      for (var j = 0; j < instanties.length; j++) kick(instanties[j]);
    };
    for (var i = 0; i < bs.length; i++) { bs[i].addEventListener('click', klik); knopLuisteraars.push([bs[i], klik]); }
  }

  // ---- proefhaken (voor meet.js) -------------------------------------------
  // proef({straal, s, staart, vol, flits}): een straal bevroren op wereldfractie s, rest stil.
  haak.proef = function (o) {
    var S = instanties[0];
    if (!S || !S.ready) return false;
    S.vast = true; stopAlles(S); pas(S);
    var lijst = Array.isArray(o) ? o : [o];
    S.gl.clear(S.gl.COLOR_BUFFER_BIT);
    for (var i = 0; i < lijst.length; i++) {
      var q = lijst[i], s = q.s == null ? 0.5 : q.s;
      teken1(S, S.data.stralen[q.straal | 0], s, q.staart == null ? STAART : q.staart, !!q.vol, 1, q.flitsMs || 0, !!q.flits && s >= 1);
    }
    return true;
  };
  haak.los = function () { var S = instanties[0]; if (S) { S.vast = false; S.gl.clear(S.gl.COLOR_BUFFER_BIT); kick(S); } };

  // bench(n, k): n beelden met k bevroren stralen (+ inslagen); tijd per beeld in ms (met uitlezen om te synchroniseren)
  haak.bench = function (n, k) {
    var S = instanties[0]; if (!S || !S.ready) return null;
    S.vast = true; stopAlles(S); pas(S);
    var gl = S.gl, px = new Uint8Array(4), tijden = [], m = S.data.stralen.length;
    for (var i = 0; i < n; i++) {
      var t0 = performance.now();
      gl.clear(gl.COLOR_BUFFER_BIT);
      for (var j = 0; j < k; j++) teken1(S, S.data.stralen[(j + i) % m], 0.35 + 0.65 * ((i + j * 3) % 10) / 10, STAART, false, 1, 100, true);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      tijden.push(performance.now() - t0);
    }
    return tijden;
  };

  haak.info = function () {
    var S = instanties[0]; if (!S) return null;
    var dbg = S.gl && S.gl.getExtension('WEBGL_debug_renderer_info');
    return {
      canvas: S.cv ? [S.cv.width, S.cv.height] : null, oX: S.oX, oY: S.oY, sW: S.sW, sH: S.sH, bron: S.bron,
      gpu: dbg ? S.gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null, raf: !!S.raf, timer: !!S.timer, levend: S.levend, zicht: S.zicht, str: haak.str
    };
  };

  var gestart = false;
  // Minder beweging: niet vanzelf starten, maar de knop mag het vuur bewust aanzetten.
  var toestemming = false, wacht = false;
  function wachtOpKnop() {
    if (wacht) return;
    wacht = true;
    var bs = document.querySelectorAll('[data-vuur-knop]');
    var zet = function (uit) {
      for (var k = 0; k < bs.length; k++) {
        bs[k].setAttribute('aria-pressed', uit ? 'true' : 'false');
        var t = bs[k].getAttribute(uit ? 'data-uit' : 'data-aan');
        if (t) bs[k].textContent = t;
      }
    };
    var aan = function () {
      for (var k = 0; k < bs.length; k++) bs[k].removeEventListener('click', aan);
      wacht = false; toestemming = true; stil = false; zet(false); init();
    };
    zet(true);
    for (var i = 0; i < bs.length; i++) bs[i].addEventListener('click', aan);
  }
  function init() {
    if (gestart) return;
    if (!toestemming && document.querySelector('[data-vuur][data-vuur-altijd]')) toestemming = true; // keuze van de site: altijd starten
    if (mq && mq.matches && !toestemming) { wachtOpKnop(); return; }
    gestart = true;
    if (/[?&]vuurtest/.test(location.search)) window.__vuur = haak; // meethaken alleen op verzoek
    var els = document.querySelectorAll('[data-vuur]');
    for (var i = 0; i < els.length; i++) maak(els[i]);
    knoppen();
  }
  // wisselt de voorkeur voor minder beweging tijdens het bezoek: dan helemaal weg (of weer op)
  function afbreken() {
    gestart = false;
    for (var i = 0; i < instanties.length; i++) {
      var S = instanties[i]; S.dood = true; stopAlles(S);
      for (var k = 0; k < S.weg.length; k++) S.weg[k]();
      if (S.cv && S.cv.parentNode) S.cv.parentNode.removeChild(S.cv);
    }
    instanties.length = 0;
    for (var j = 0; j < knopLuisteraars.length; j++) knopLuisteraars[j][0].removeEventListener('click', knopLuisteraars[j][1]);
    knopLuisteraars.length = 0;
  }
  function voorkeur() { if (mq.matches && !toestemming) { afbreken(); wachtOpKnop(); } else init(); }
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', voorkeur); else if (mq.addListener) mq.addListener(voorkeur); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
