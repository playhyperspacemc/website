/* Skyblock: het schip groeit op de scroll. Eerst elk achtste beeld, dan de rest; tekent het dichtstbijzijnde dat er al is. */
(() => {
  const el = document.querySelector('[data-schip]'); if (!el) return;
  const root = document.documentElement, klein = matchMedia('(max-width: 760px), (max-aspect-ratio: 1/1)').matches, N = 116, stap = klein ? 2 : 1, B = [], doek = el.querySelector('canvas'), ctx = doek.getContext('2d');
  const F = [...el.querySelectorAll('.schip__fase')].map(e => ({ e, van: +e.dataset.van, tot: +e.dataset.tot || 0, blok: +e.dataset.blok })), tel = el.querySelector('[data-schip-tel]'), balk = el.querySelector('.schip__balk i'), getal = new Intl.NumberFormat(root.lang || 'nl', { useGrouping: 'always' });
  let pos = 0, laatst = -1, fase = -1, loopt = false, bezig = 0, rij = [], aan = false; const uit = () => root.dataset.beweging === 'uit';
  const laad = () => { while (bezig < 6 && rij.length) { const i = rij.shift(), b = new Image(); bezig++; b.onload = () => { B[i] = b; bezig--; laad(); laatst = -1; vraag(); }; b.onerror = () => { bezig--; laad(); }; b.src = `/schipfilm/${klein ? 'klein' : 'groot'}/${String(i).padStart(3, '0')}.webp`; } };
  const dicht = i => { for (let d = 0; d < N; d++) { if (B[i - d]) return i - d; if (B[i + d]) return i + d; } return -1; };
  const teken = () => { const r = el.getBoundingClientRect(), d = uit() ? 0 : Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight) * 1.04)); pos = Math.abs(d - pos) < .0004 ? d : pos + (d - pos) * .15; const f = pos * (N - 1), i = dicht(Math.round(f));
    if (i >= 0 && i !== laatst) { const b = B[i]; if (doek.width !== b.naturalWidth) { doek.width = b.naturalWidth; doek.height = b.naturalHeight; } ctx.drawImage(b, 0, 0); laatst = i; }
    const k = F.findLastIndex(x => f >= x.van - .01); if (k !== fase) { fase = k; F.forEach((x, j) => x.e.classList.toggle('nu', j === k)); }
    const x = F[k], oud = k ? F[k - 1].blok : x.blok, t = x.tot ? Math.min(1, Math.max(0, (f - x.van) / (x.tot - x.van))) : 1; tel.textContent = getal.format(Math.round(oud + (x.blok - oud) * t)); balk.style.transform = `scaleY(${pos})`;
    loopt = pos !== d; if (loopt) requestAnimationFrame(teken); };
  const vraag = () => { if (!loopt) { loopt = true; requestAnimationFrame(teken); } };
  const begin = () => { if (aan || uit()) return; aan = true; for (const s of [8, 4, 2, 1]) for (let i = 0; i < N; i += s) if (i % stap === 0 && !rij.includes(i)) rij.push(i); laad(); };
  addEventListener('scroll', vraag, { passive: true }); addEventListener('resize', vraag); addEventListener('hs-beweging', () => { begin(); vraag(); }); vraag();
  document.readyState === 'complete' ? begin() : addEventListener('load', begin);
})();
