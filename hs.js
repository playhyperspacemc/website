/* Hyperspace MC, werking van de site (overgenomen uit de richtingen, 16-11).
   - [data-kopieer="tekst"]    knop die het adres kopieert, met melding in [data-kopieer-melding]
   - [data-status]             vult het spelersaantal live in (zie STATUS_URL); nooit een verzonnen getal
   - [role=tablist]            tabbladen Java / Bedrock (pijltjestoetsen werken)
   - ?taal=de-proef            proef: zet lange Duitse woorden in alles met [data-de] en meet of de pagina breder wordt
   In de echte site komt de status van een eigen eindpunt (/api/status, zie PLAN.md), niet rechtstreeks van een derde. */
(() => {
  const STATUS_URL = 'https://api.mcstatus.io/v2/status/java/play.hyperspacemc.com';
  const qs = new URLSearchParams(location.search);

  // ---- kopiëren ----
  document.querySelectorAll('[data-kopieer]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const tekst = btn.getAttribute('data-kopieer');
      let ok = false;
      try { await navigator.clipboard.writeText(tekst); ok = true; } catch (e) {
        const ta = Object.assign(document.createElement('textarea'), { value: tekst });
        document.body.append(ta); ta.select();
        try { ok = document.execCommand('copy'); } catch (_) {} ta.remove();
      }
      const melding = btn.querySelector('[data-kopieer-melding]') || document.querySelector('[data-kopieer-melding]');
      btn.classList.toggle('is-gekopieerd', ok);
      if (melding) melding.textContent = ok ? (btn.dataset.ok || 'Gekopieerd') : 'Kopiëren lukte niet: selecteer het adres';
      clearTimeout(btn._t); btn._t = setTimeout(() => { btn.classList.remove('is-gekopieerd'); if (melding) melding.textContent = ''; }, 2200);
    });
  });

  // ---- status ----
  const vakken = document.querySelectorAll('[data-status]');
  const zet = (st) => vakken.forEach(v => {
    v.dataset.toestand = st.toestand;
    v.querySelectorAll('[data-status-aantal]').forEach(e => e.textContent = st.aantal ?? '–');
    v.querySelectorAll('[data-status-max]').forEach(e => e.textContent = st.max ?? '40');
    v.querySelectorAll('[data-status-zin]').forEach(e => e.textContent = st.zin);
  });
  const zin = (on, max) => on === 0 ? `Nu stil. Er zijn ${max} plekken vrij.` : on === 1 ? `1 speler online, ${max - 1} plekken vrij.` : `${on} spelers online, ${max - on} plekken vrij.`;
  async function haal() {
    // testhaak voor de layout (niet voor publieke screenshots): ?spelers=12
    if (qs.has('spelers')) { const n = +qs.get('spelers'); return zet({ toestand: 'online', aantal: n, max: 40, zin: zin(n, 40) }); }
    try {
      const r = await fetch(STATUS_URL, { headers: { Accept: 'application/json' } });
      const j = await r.json();
      if (!j.online) return zet({ toestand: 'offline', aantal: '–', max: '40', zin: 'De server is nu offline.' });
      zet({ toestand: 'online', aantal: j.players.online, max: j.players.max, zin: zin(j.players.online, j.players.max) });
    } catch (e) {
      zet({ toestand: 'onbekend', aantal: '–', max: '40', zin: 'Status nu niet op te halen.' });
    }
  }
  if (vakken.length) { haal(); setInterval(haal, 60000); }

  // ---- tabbladen ----
  document.querySelectorAll('[role=tablist]').forEach(list => {
    const tabs = [...list.querySelectorAll('[role=tab]')];
    const kies = (t, focus) => {
      tabs.forEach(x => {
        const on = x === t;
        x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1;
        document.getElementById(x.getAttribute('aria-controls')).hidden = !on;
      });
      if (focus) t.focus();
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => kies(t));
      t.addEventListener('keydown', e => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (d) { e.preventDefault(); kies(tabs[(i + d + tabs.length) % tabs.length], true); }
      });
    });
  });

  // ---- video: niet afspelen bij 'minder beweging' ----
  const rm = matchMedia('(prefers-reduced-motion: reduce)');
  document.querySelectorAll('video[data-sfeer]').forEach(v => {
    const pas = () => { if (rm.matches) { v.pause(); v.removeAttribute('autoplay'); } else v.play().catch(() => {}); };
    pas(); rm.addEventListener('change', pas);
    const knop = document.querySelector('[data-video-knop]');
    if (knop) knop.addEventListener('click', () => { if (v.paused) { v.play(); knop.setAttribute('aria-pressed', 'false'); knop.textContent = knop.dataset.pauze; } else { v.pause(); knop.setAttribute('aria-pressed', 'true'); knop.textContent = knop.dataset.speel; } });
  });

  // ---- Menu in de kop: een onthulling. Esc sluit (focus terug op de knop), een klik ernaast of op een link ook. ----
  document.querySelectorAll('[data-menu]').forEach(knop => {
    const paneel = document.getElementById(knop.getAttribute('aria-controls'));
    if (!paneel) return;
    const open = () => knop.getAttribute('aria-expanded') === 'true';
    const zet = aan => { knop.setAttribute('aria-expanded', String(aan)); paneel.hidden = !aan; };
    knop.addEventListener('click', () => zet(!open()));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && open()) { zet(false); knop.focus(); } });
    document.addEventListener('click', e => { if (open() && !paneel.contains(e.target) && !knop.contains(e.target)) zet(false); });
    paneel.addEventListener('click', e => { if (e.target.closest('a')) zet(false); });
  });

  // ---- inhoudsmenu (hulp): het onderwerp dat je leest krijgt aria-current. Een observer, geen scroll-listener. ----
  document.querySelectorAll('[data-inhoud-nav]').forEach(nav => {
    const links = [...nav.querySelectorAll('a[href^="#"]')];
    const delen = links.map(a => document.getElementById(a.getAttribute('href').slice(1))).filter(Boolean);
    const zichtbaar = new Set();
    const zet = () => {
      const nu = delen.find(d => zichtbaar.has(d));        // het eerste zichtbare in de volgorde van de pagina
      if (!nu) {
        // niets in de band: boven het eerste onderwerp = niets markeren; tussen twee onderwerpen = de vorige stand houden.
        // (In de callback van de observer is de layout al klaar; dit leest dus niets af bij het laden.)
        if (delen[0] && delen[0].getBoundingClientRect().top > innerHeight * 0.3) links.forEach(a => a.removeAttribute('aria-current'));
        return;
      }
      links.forEach(a => a.getAttribute('href') === '#' + nu.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
    };
    const io = new IntersectionObserver(es => { es.forEach(e => e.isIntersecting ? zichtbaar.add(e.target) : zichtbaar.delete(e.target)); zet(); },
      { rootMargin: '-30% 0px -60% 0px' });
    delen.forEach(d => io.observe(d));
    // in één sprong terug naar boven (Home-toets): dan komt de paginakop in beeld en is er geen onderwerp "nu"
    const kopje = document.querySelector('.pagina-kop');
    if (kopje) new IntersectionObserver(([e]) => { if (e.isIntersecting) links.forEach(a => a.removeAttribute('aria-current')); }).observe(kopje);
  });

  // ---- proef met lange Duitse woorden ----
  if (qs.get('taal') === 'de-proef') {
    document.documentElement.lang = 'de';
    document.querySelectorAll('[data-de]').forEach(e => { e.textContent = e.getAttribute('data-de'); });
    requestAnimationFrame(() => setTimeout(() => {
      const te = [...document.querySelectorAll('body *')].filter(e => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && (r.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 1) && getComputedStyle(e).overflowX === 'visible' && !e.closest('[data-mag-schuiven]');
      }).map(e => e.tagName.toLowerCase() + (e.className ? '.' + String(e.className).split(' ')[0] : ''));
      const breed = document.documentElement.scrollWidth > innerWidth + 1;
      document.documentElement.dataset.proef = breed || te.length ? 'FOUT' : 'OK';
      window.__proef = { paginaBreder: breed, scrollWidth: document.documentElement.scrollWidth, innerWidth, uitstekers: te.slice(0, 10) };
      console.log('DE-PROEF', JSON.stringify(window.__proef));
    }, 400));
  }
})();

// Aftelklok tot de opening (Opening.astro). Na het moment blijft hij verborgen.
document.querySelectorAll('[data-aftel]').forEach((el) => {
  const doel = Date.parse(el.dataset.aftel);
  const tik = () => {
    const s = Math.max(0, Math.floor((doel - Date.now()) / 1000));
    const twee = (n) => String(n).padStart(2, '0');
    el.hidden = s === 0;
    el.textContent = `${Math.floor(s / 86400)}d ${twee(Math.floor(s / 3600) % 24)}u ${twee(Math.floor(s / 60) % 60)}m ${twee(s % 60)}s`;
  };
  tik();
  setInterval(tik, 1000);
});
