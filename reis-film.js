/* De reis: scrollfilm-speler (21-12-2026). Alleen op de voorpagina, defer.
   Per scène met data-film-naam speelt een beeldreeks op het <canvas class="reis__film"> terwijl je door de baan scrolt
   (--reis-baan, server.css). De still eronder blijft de terugval en is het aankomstbeeld (klasse is-aangekomen).
   Techniek: canvas + array Image-objecten; voortgang uit getBoundingClientRect in rAF (dat is de bewuste uitzondering op
   "nooit scrollY/innerHeight uitlezen", DESIGN.md; geen uitlezing bij het laden van dit script, alleen in een rAF na scroll).
   Aan/uit: html[data-film="aan"] (inline script in <head>). Zonder dat attribuut doet dit script niets en gaat er niets naar /film/. */
(() => {
  const root = document.documentElement;
  const reis = document.querySelector('[data-reis]');
  if (!reis) return;
  const MAAT = { staand: [720, 900], breed: [1280, 720], groot: [1920, 1080] };
  const MAX_TEGELIJK = 6;
  const portret = matchMedia('(max-aspect-ratio: 4/5)');
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  // ---- verzoeken: hooguit 6 tegelijk, eerst-gevraagd eerst ----
  let bezig = 0; const wacht = [];
  const plan = (taak) => new Promise((klaar) => { wacht.push([taak, klaar]); loop(); });
  function loop() {
    while (bezig < MAX_TEGELIJK && wacht.length) {
      const [taak, klaar] = wacht.shift(); bezig++;
      taak().catch(() => {}).finally(() => { bezig--; klaar(); loop(); });
    }
  }

  const scenes = [...reis.querySelectorAll('[data-film-naam]')].map((el) => ({
    el, id: el.dataset.reisScene, naam: el.dataset.filmNaam,
    aantallen: { staand: +el.dataset.filmStaand || 0, breed: +el.dataset.filmBreed || 0, groot: +el.dataset.filmGroot || 0 },
    canvas: el.querySelector('.reis__film'), merk: reis.querySelector(`[data-reis-merk="${el.dataset.reisScene}"]`),
    set: null, N: 0, beelden: [], klaar: new Set(), grof: false, getekend: -1, nabij: false, ver: true, start: 0,
    ctx: null, cw: 0, ch: 0,
  }));
  if (!scenes.length) return;

  function kiesSet(s) {
    const a = s.aantallen;
    const dl = navigator.connection && navigator.connection.downlink;
    const groot = a.groot && !portret.matches && innerWidth * (devicePixelRatio || 1) >= 2400 && (dl === undefined || dl >= 8);
    if (groot) return 'groot';
    if (portret.matches) return a.staand ? 'staand' : 'breed';
    return a.breed ? 'breed' : 'staand';
  }
  const url = (s, i) => `/film/${s.naam}/${s.set}/${String(i).padStart(3, '0')}.webp`;

  // ---- laden: 0 en elk 8e (+ laatste), dan elk 4e, elk 2e, de rest; decode() vóór een beeld meetelt ----
  function volgorde(N) {
    const gezien = new Set(), uit = [];
    const voeg = (i) => { if (i >= 0 && i < N && !gezien.has(i)) { gezien.add(i); uit.push(i); } };
    const fase0 = []; for (let i = 0; i < N; i += 8) fase0.push(i); fase0.push(N - 1);
    fase0.forEach(voeg);
    const grofLen = uit.length;
    for (const stap of [4, 2, 1]) for (let i = 0; i < N; i += stap) voeg(i);
    return { uit, grofLen };
  }
  function laad(s) {
    s.set = kiesSet(s); s.N = s.aantallen[s.set]; s.beelden = new Array(s.N); s.klaar = new Set(); s.grof = false; s.getekend = -1;
    const ronde = ++s.start; const { uit, grofLen } = volgorde(s.N);
    for (const i of uit) {
      plan(async () => {
        if (s.start !== ronde) return;
        const img = new Image(); img.src = url(s, i);
        await img.decode();
        if (s.start !== ronde) return;
        s.beelden[i] = img; s.klaar.add(i);
      }).then(() => {
        if (s.start !== ronde) return;
        if (!s.grof && uit.slice(0, grofLen).every((k) => s.klaar.has(k))) { s.grof = true; s.canvas.dataset.klaar = '1'; }
        plan2();
      });
    }
  }
  function vrij(s) {
    s.start++; s.beelden = []; s.klaar = new Set(); s.grof = false; s.getekend = -1; s.set = null;
    delete s.canvas.dataset.klaar; delete s.canvas.dataset.beeld;
  }

  // ---- tekenen ----
  function maatCanvas(s) {
    const [fw, fh] = MAAT[s.set];
    const dpr = Math.min(devicePixelRatio || 1, 2);
    let w = s.canvas.clientWidth * dpr, h = s.canvas.clientHeight * dpr;
    const k = Math.min(1, fw / w, fh / h);                 // nooit groter dan de beeldmaat van de gekozen set
    w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
    if (s.canvas.width !== w || s.canvas.height !== h) { s.canvas.width = w; s.canvas.height = h; s.getekend = -1; }
    s.cw = w; s.ch = h;
  }
  function teken(s, i) {
    // dichtstbijzijnde geladen beeld
    let d = 0, j = -1;
    for (; d < s.N; d++) { if (s.klaar.has(i - d)) { j = i - d; break; } if (s.klaar.has(i + d)) { j = i + d; break; } }
    if (j < 0 || j === s.getekend) return;
    const img = s.beelden[j]; if (!img) return;
    if (!s.ctx) s.ctx = s.canvas.getContext('2d', { alpha: false });
    const sc = Math.max(s.cw / img.naturalWidth, s.ch / img.naturalHeight);   // zelfde wiskunde als object-fit: cover
    const dw = img.naturalWidth * sc, dh = img.naturalHeight * sc;
    s.ctx.drawImage(img, (s.cw - dw) / 2, (s.ch - dh) / 2, dw, dh);
    s.getekend = j; s.canvas.dataset.beeld = j;
  }

  // ---- voortgang: in rAF na scroll of resize ----
  let wacht2 = false, aan = false, actief = false;
  function plan2() { if (!wacht2 && actief) { wacht2 = true; requestAnimationFrame(tik); } }
  function tik() {
    wacht2 = false;
    if (!actief) return;
    const vh = innerHeight;
    for (const s of scenes) {
      if (!s.set || !s.grof) continue;
      const r = s.merk.getBoundingClientRect();
      const baan = r.height - vh;
      if (baan <= 0) continue;
      const p = clamp((0.6 * vh - r.top) / (0.6 * vh + 0.9 * baan), 0, 1);
      s.el.classList.toggle('is-aangekomen', p >= 0.997);   // 0,997 ipv 1: een geklikt anker landt op een heel getal pixels
      teken(s, Math.round(p * (s.N - 1)));
    }
  }
  const opScroll = () => plan2();
  const opResize = () => { for (const s of scenes) if (s.set) maatCanvas(s); plan2(); };

  // Niets laden voordat de bezoeker voor het eerst scrolt: een pagina die alleen geladen wordt (of door een bot) kost geen filmbytes,
  // ook niet als de reis dicht bij de bovenkant ligt (korte pagina, groot scherm).
  let gescrold = false;
  addEventListener('scroll', () => { gescrold = true; scenes.forEach((s) => { if (s.nabij && was && !s.set) { laad(s); maatCanvas(s); } }); plan2(); }, { passive: true, once: true });

  // ---- aan/uit: het attribuut van <html>, de observers voor dichtbij en ver weg ----
  const nabijIO = new IntersectionObserver((es) => es.forEach((e) => {
    const s = scenes.find((x) => x.merk === e.target); s.nabij = e.isIntersecting;
    if (e.isIntersecting && root.dataset.film === 'aan' && !s.set && gescrold) { laad(s); maatCanvas(s); plan2(); }
  }), { rootMargin: '150% 0px 150% 0px' });
  const verIO = new IntersectionObserver((es) => es.forEach((e) => {
    const s = scenes.find((x) => x.merk === e.target);
    s.ver = !e.isIntersecting;
    if (s.ver && s.set) vrij(s);                         // meer dan drie schermhoogtes weg: geheugen terug
  }), { rootMargin: '300% 0px 300% 0px' });
  const sectieIO = new IntersectionObserver(([e]) => {
    const nu = e.isIntersecting && root.dataset.film === 'aan';
    if (nu === aan) return;
    aan = nu; actief = nu;
    if (nu) { addEventListener('scroll', opScroll, { passive: true }); addEventListener('resize', opResize, { passive: true }); plan2(); }
    else { removeEventListener('scroll', opScroll); removeEventListener('resize', opResize); }
  }, { rootMargin: '150% 0px 150% 0px' });

  function aanzetten() {
    scenes.forEach((s) => { nabijIO.observe(s.merk); verIO.observe(s.merk); });
    sectieIO.observe(reis);
  }
  function uitzetten() {
    nabijIO.disconnect(); verIO.disconnect(); sectieIO.disconnect();
    removeEventListener('scroll', opScroll); removeEventListener('resize', opResize);
    aan = false; actief = false;
    scenes.forEach((s) => { vrij(s); s.el.classList.remove('is-aangekomen'); });
  }
  let was = root.dataset.film === 'aan';
  if (was) aanzetten();
  new MutationObserver(() => {
    const nu = root.dataset.film === 'aan';
    if (nu === was) return; was = nu; nu ? aanzetten() : uitzetten();
  }).observe(root, { attributes: true, attributeFilter: ['data-film'] });

  // draaien van het scherm: andere set (staand/breed/groot), dus opnieuw laden
  portret.addEventListener('change', () => {
    if (!was) return;
    scenes.forEach((s) => { if (s.set) { vrij(s); if (s.nabij) { laad(s); maatCanvas(s); } } });
    plan2();
  });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (was) opResize(); }).observe(reis);
})();
