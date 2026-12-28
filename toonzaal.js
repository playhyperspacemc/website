/* Toonzaal: sleep, veeg of schuif om een voertuig te draaien. Een vel (6x6 standen) laadt pas als het blok in beeld is. */
(() => {
  const el = document.querySelector('[data-toon]'); if (!el) return;
  const root = document.documentElement, vlak = el.querySelector('[data-toon-vlak]'), img = vlak.querySelector('img'), doek = vlak.querySelector('canvas'), ctx = doek.getContext('2d'), schuif = el.querySelector('input'), K = [...el.querySelectorAll('button')], V = {};
  let nu = K[0], pos = 0, vaart = .12, vast = false, zelf = true, zicht = false, loopt = false, oudX = 0, klok = 0, stand = '';
  const stil = () => root.dataset.beweging === 'uit';
  const teken = () => {
    const v = V[nu.dataset.b], [b, h] = nu.dataset.m.split(' ').map(Number), i = ((Math.round(pos) % 36) + 36) % 36; if (!v?.klaar) return;
    const s = nu.dataset.b + i; if (s === stand) return; stand = s;
    if (doek.width !== b || doek.height !== h) { doek.width = b; doek.height = h; } else ctx.clearRect(0, 0, b, h);
    ctx.drawImage(v.F[i], 0, 0); el.dataset.toon = 'draait'; schuif.value = i;
  };
  const lus = t => { const dt = Math.min(50, t - klok || 16) / 16.7; klok = t;
    if (!vast) { pos += vaart * dt; const doel = zelf && !stil() ? .12 : 0; vaart += (doel - vaart) * Math.min(1, .05 * dt); }
    teken(); loopt = zicht && (vast || Math.abs(vaart) > .002); if (loopt) requestAnimationFrame(lus); };
  const ga = () => { if (!loopt && zicht) { loopt = true; klok = 0; requestAnimationFrame(lus); } };
  // uitpakken buiten de hoofddraad en per stand een eigen beeld: anders hapert een telefoon 0,5 s bij de eerste tekening
  const haal = async n => { if (V[n]) return; const v = V[n] = { F: [] }; try {
    const blob = await (await fetch(`/toonzaal/${n}.webp`)).blob(), vel = await createImageBitmap(blob), [b, h] = K.find(k => k.dataset.b === n).dataset.m.split(' ').map(Number);
    for (let i = 0; i < 36; i++) v.F[i] = await createImageBitmap(vel, i % 6 * b, Math.floor(i / 6) * h, b, h);
    vel.close(); v.klaar = true; stand = ''; ga(); teken(); } catch { delete V[n]; } };
  const kies = k => { nu = k; K.forEach(x => x.setAttribute('aria-pressed', x === k)); const [b, h] = k.dataset.m.split(' ');
    img.width = b; img.height = h; img.src = `/toonzaal/${k.dataset.b}-0.webp`; img.alt = k.querySelector('b').textContent; const kop = vlak.querySelector('.toon__naam'); kop.children[0].textContent = img.alt; kop.children[1].textContent = k.querySelector('.toon__prijs').textContent; pos = 0; stand = ''; el.dataset.toon = ''; if (!stil()) vaart = .9; haal(k.dataset.b); ga(); };
  K.forEach(k => k.addEventListener('click', () => kies(k)));
  schuif.addEventListener('input', () => { zelf = false; vaart = 0; haal(nu.dataset.b); pos = +schuif.value; teken(); });
  vlak.addEventListener('pointerdown', e => { vast = true; zelf = false; oudX = e.clientX; vaart = 0; vlak.setPointerCapture(e.pointerId); el.classList.add('is-gepakt'); haal(nu.dataset.b); ga(); });
  vlak.addEventListener('pointermove', e => { if (!vast) return; const d = (e.clientX - oudX) / vlak.clientWidth * -40; oudX = e.clientX; pos += d; vaart = vaart * .6 + d * .4; });
  const los = () => { vast = false; ga(); }; vlak.addEventListener('pointerup', los); vlak.addEventListener('pointercancel', los);
  addEventListener('hs-beweging', ga);
  new IntersectionObserver(([x]) => { zicht = x.isIntersecting; if (zicht) { if (!navigator.connection?.saveData) haal(nu.dataset.b); ga(); } }, { rootMargin: '200px 0px' }).observe(vlak);
})();
