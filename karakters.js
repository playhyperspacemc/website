/* karakters.js: maakt van /karakters/ een selectiescherm (opzet B). Zonder dit script staan alle rollen als gewone kaarten onder het team. */
(function () {
  var root = document.documentElement;
  var teams = [].slice.call(document.querySelectorAll('.team'));
  if (!teams.length) return;
  root.classList.add('kar-js');
  var knoppen = [].slice.call(document.querySelectorAll('[data-team-knop]'));
  var gekozen = {};                 // per team: gekozen karakter
  var smal = window.matchMedia('(max-width: 700px)');
  var rustig = window.matchMedia('(prefers-reduced-motion: reduce)');

  function teamEl(slug) { return document.getElementById('team-' + slug); }
  function actief() { return root.getAttribute('data-kar-team') || 'alliantie'; }
  function figs(t) { return [].slice.call(t.querySelectorAll('.fig')); }
  function rijen(t) { return [].slice.call(t.querySelectorAll('.rij')).map(function (r) { return [].slice.call(r.querySelectorAll('.fig')); }); }

  function bal(t, slug) {
    var art = document.getElementById(slug), fig = t.querySelector('.fig[data-slug="' + slug + '"]'), b = t.querySelector('[data-bal]');
    if (!art || !fig || !b) return;
    b.textContent = '';
    var p = document.createElement('div'); p.className = 'bal__portret';
    var g = fig.getAttribute('data-groot');
    if (g) { var pic = document.createElement('picture'); pic.innerHTML = '<source type="image/avif" srcset="' + g + '.avif"><source type="image/webp" srcset="' + g + '.webp"><img src="' + g + '.webp" width="1500" height="1100" alt="" decoding="async">'; p.appendChild(pic); }
    var tk = document.createElement('div'); tk.className = 'bal__tekst';
    var kant = document.createElement('p'); kant.className = 'bal__kant'; kant.textContent = t.querySelector('h2').textContent; tk.appendChild(kant);
    var h = document.createElement('h3'); h.className = 'bal__naam'; h.textContent = art.querySelector('h3').textContent;
    tk.appendChild(h); tk.appendChild(art.querySelector('.rol__status').cloneNode(true));
    var dl = art.querySelector('dl').cloneNode(true);
    b.appendChild(p); b.appendChild(tk); b.appendChild(dl);
  }

  // het gekozen karakter krijgt de grote set (1500x1100, pas dan geladen); de rest blijft de kleine
  function groot(f, aan) {
    var g = f.getAttribute('data-groot'), pic = f.querySelector('picture'); if (!g || !pic) return;
    var suffix = aan ? '' : '-klein', img = pic.querySelector('img'), src = pic.querySelectorAll('source');
    if (img.getAttribute('data-set') === (aan ? 'groot' : 'klein')) return;
    if (!aan && img.getAttribute('data-set') == null) return;
    src[0].setAttribute('srcset', g + suffix + '.avif'); src[1].setAttribute('srcset', g + suffix + '.webp'); img.src = g + suffix + '.webp';
    img.setAttribute('data-set', aan ? 'groot' : 'klein');
  }

  function kies(slug, o) {
    o = o || {};
    var art = document.getElementById(slug); if (!art) return;
    var t = art.closest('.team'), ts = t.getAttribute('data-team');
    toonTeam(ts, { stil: true });   // altijd: ook bij binnenkomst via #karakter moet de teamknop kleuren
    gekozen[ts] = slug;
    figs(t).forEach(function (f) {
      var aan = f.getAttribute('data-slug') === slug;
      if (aan) f.setAttribute('aria-current', 'true'); else f.removeAttribute('aria-current');
      f.setAttribute('tabindex', aan ? '0' : '-1');
      f.classList.toggle('is-gekozen', aan);
      if (aan) groot(f, true); else groot(f, false);
    });
    bal(t, slug);
    if (o.focus) { var f2 = t.querySelector('.fig[data-slug="' + slug + '"]'); if (f2) f2.focus({ preventScroll: true }); }
    if (o.url !== false && history.replaceState) history.replaceState(null, '', '#' + slug);
    if (o.scroll && smal.matches) { var b = t.querySelector('[data-bal]'); if (b) b.scrollIntoView({ block: 'nearest', behavior: rustig.matches ? 'auto' : 'smooth' }); }
  }

  function standaard(t) {
    var voor = rijen(t)[1] || rijen(t)[0];
    return voor[Math.floor(voor.length / 2)].getAttribute('data-slug');
  }

  function toonTeam(slug, o) {
    o = o || {};
    root.setAttribute('data-kar-team', slug);
    knoppen.forEach(function (k) { if (k.getAttribute('data-team-knop') === slug) k.setAttribute('aria-current', 'true'); else k.removeAttribute('aria-current'); });
    var t = teamEl(slug);
    if (!o.stil) kies(gekozen[slug] || standaard(t), { url: false });
    if (!o.stil && o.url !== false && history.replaceState) history.replaceState(null, '', '#team-' + slug);
  }

  // klikken
  document.addEventListener('click', function (e) {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;      // openen in een nieuw tabblad of venster blijft van de browser
    var f = e.target.closest && e.target.closest('.fig');
    if (f) { e.preventDefault(); kies(f.getAttribute('data-slug'), { scroll: true }); return; }
    var k = e.target.closest && e.target.closest('[data-team-knop]');
    if (k) { e.preventDefault(); toonTeam(k.getAttribute('data-team-knop')); }
  });

  // pijltjes: rechts/links langs de rij, omhoog/omlaag naar de andere rij, Home/End
  document.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;        // alt+pijl is terug/vooruit in de browser
    var f = e.target.closest && e.target.closest('.fig'); if (!f) return;
    var t = f.closest('.team'), R = rijen(t), ri = R[0].indexOf(f) >= 0 ? 0 : 1, i = R[ri].indexOf(f), doel = null;
    if (e.key === 'ArrowRight') doel = R[ri][i + 1] || (R[ri + 1] && R[ri + 1][0]);
    else if (e.key === 'ArrowLeft') doel = R[ri][i - 1] || (R[ri - 1] && R[ri - 1][R[ri - 1].length - 1]);
    else if (e.key === 'ArrowDown' && ri === 0 && R[1]) doel = R[1][Math.round(i * (R[1].length - 1) / Math.max(1, R[0].length - 1))];
    else if (e.key === 'ArrowUp' && ri === 1) doel = R[0][Math.round(i * (R[0].length - 1) / Math.max(1, R[1].length - 1))];
    else if (e.key === 'Home') doel = R[0][0];
    else if (e.key === 'End') doel = R[R.length - 1][R[R.length - 1].length - 1];
    if (doel) { e.preventDefault(); kies(doel.getAttribute('data-slug'), { focus: true, url: true }); }
  });

  function vanHash() {
    var h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch (e) {}   // een kapot adres ('#%') mag het scherm niet leeg laten
    if (h.indexOf('team-') === 0 && teamEl(h.slice(5))) { toonTeam(h.slice(5), { url: false }); return; }
    if (h && document.getElementById(h) && document.getElementById(h).classList.contains('rol')) { kies(h, { url: false }); return; }
    toonTeam(actief(), { url: false });
  }
  window.addEventListener('hashchange', vanHash);
  vanHash();
})();
