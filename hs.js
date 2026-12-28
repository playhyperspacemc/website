/* Hyperspace MC, werking van de site (overgenomen uit de richtingen, 16-11).
   - [data-kopieer="tekst"]    knop die het adres kopieert, met melding in [data-kopieer-melding]
   - [data-status]             vult het spelersaantal live in (zie STATUS_URL); nooit een verzonnen getal
   - [role=tablist]            tabbladen Java / Bedrock (pijltjestoetsen werken)
   - ?taal=de-proef            proef: zet lange Duitse woorden in alles met [data-de] en meet of de pagina breder wordt
   In de echte site komt de status van een eigen eindpunt (/api/status, zie PLAN.md), niet rechtstreeks van een derde. */
(() => {
  const STATUS_URL = 'https://api.mcstatus.io/v2/status/java/play.hyperspacemc.com';
  const qs = new URLSearchParams(location.search);
  // teksten die dit script zelf schrijft, per taal van de pagina
  const T = ({
    nl: { ok: 'Gekopieerd', fout: 'Kopiëren lukte niet: selecteer het adres', uit: 'De server is nu offline.', onbekend: 'Status nu niet op te halen.',
      zin: (n, m) => n === 0 ? `Er zijn ${m} plekken vrij.` : n === 1 ? `1 speler online, ${m - 1} plekken vrij.` : `${n} spelers online, ${m - n} plekken vrij.` },
    en: { ok: 'Copied', fout: 'Copying failed: select the address', uit: 'The server is offline right now.', onbekend: 'Status unavailable right now.',
      zin: (n, m) => n === 0 ? `${m} spots open.` : `${n} ${n === 1 ? 'player' : 'players'} online, ${m - n} spots open.` },
    ru: { ok: 'Скопировано', fout: 'Не удалось скопировать: выделите адрес', uit: 'Сервер сейчас не в сети.', onbekend: 'Статус сейчас недоступен.',
      zin: (n, m) => n === 0 ? `Свободных мест: ${m}.` : `Игроков онлайн: ${n}, свободных мест: ${m - n}.` },
    es: { ok: 'Copiado', fout: 'No se pudo copiar: selecciona la dirección', uit: 'El servidor está desconectado ahora.', onbekend: 'Estado no disponible ahora.',
      zin: (n, m) => n === 0 ? `Hay ${m} plazas libres.` : `${n} ${n === 1 ? 'jugador conectado' : 'jugadores conectados'}, ${m - n} plazas libres.` },
  })[document.documentElement.lang] || {};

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
      if (melding) melding.textContent = ok ? (btn.dataset.ok || T.ok) : T.fout;
      clearTimeout(btn._t); btn._t = setTimeout(() => { btn.classList.remove('is-gekopieerd'); if (melding) melding.textContent = ''; }, 2200);
    });
  });

  // ---- status ----
  const vakken = document.querySelectorAll('[data-status]');
  const zet = (st) => vakken.forEach(v => {
    v.dataset.toestand = st.toestand;
    v.querySelectorAll('[data-status-aantal]').forEach(e => e.textContent = st.aantal ?? '–');
    v.querySelectorAll('[data-status-max]').forEach(e => e.textContent = st.max ?? '120');
    v.querySelectorAll('[data-status-zin]').forEach(e => e.textContent = st.zin);
  });
  const zin = T.zin;
  async function haal() {
    // testhaak voor de layout (niet voor publieke screenshots): ?spelers=12
    if (qs.has('spelers')) { const n = +qs.get('spelers'); return zet({ toestand: 'online', aantal: n, max: 120, zin: zin(n, 120) }); }
    try {
      const r = await fetch(STATUS_URL, { headers: { Accept: 'application/json' } });
      const j = await r.json();
      if (!r.ok || typeof j.online !== 'boolean') throw 0;   // storing bij de statusdienst (429, 500) is geen server die uit staat
      if (!j.online) return zet({ toestand: 'offline', aantal: '–', max: '120', zin: T.uit });
      zet({ toestand: 'online', aantal: j.players.online, max: j.players.max, zin: zin(j.players.online, j.players.max) });
    } catch (e) {
      zet({ toestand: 'onbekend', aantal: '–', max: '120', zin: T.onbekend });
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
        if (e.altKey || e.ctrlKey || e.metaKey) return;   // alt+pijl is terug/vooruit in de browser
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (d) { e.preventDefault(); kies(tabs[(i + d + tabs.length) % tabs.length], true); }
      });
    });
  });

  // ---- beweging: één knop voor de lasers (vuur.js) en de scrollfilm (reis-film.js) ----
  // 22-12: beweging staat standaard AAN, ook bij 'minder beweging' in Windows. De knop is de terugval en onthoudt de keuze in localStorage.
  // <html data-beweging=uit> stopt de lasers (vuur.js luistert naar 'hs-beweging'), data-film weg stopt de film (reis-film.js, MutationObserver).
  (() => {
    const knoppen = [...document.querySelectorAll('[data-beweging-knop]')];
    if (!knoppen.length) return;
    const d = document.documentElement;
    const kanFilm = typeof CanvasRenderingContext2D !== 'undefined' && !!document.querySelector('[data-reis]');
    const toon = () => {
      const uit = d.dataset.beweging === 'uit';
      knoppen.forEach(k => { k.hidden = false; k.setAttribute('aria-pressed', String(uit)); k.textContent = uit ? k.dataset.uit : k.dataset.aan; });
    };
    const zet = uit => {
      if (uit) { d.dataset.beweging = 'uit'; delete d.dataset.film; } else { delete d.dataset.beweging; if (kanFilm) d.dataset.film = 'aan'; }
      try { if (uit) localStorage.setItem('hs-beweging', 'uit'); else localStorage.removeItem('hs-beweging'); } catch (e) {}
      toon();
      window.dispatchEvent(new CustomEvent('hs-beweging', { detail: { uit } }));
    };
    knoppen.forEach(k => k.addEventListener('click', () => zet(d.dataset.beweging !== 'uit')));
    toon();
  })();

  // ---- held-film: een lus van ±30 s (render-agent) in plaats van de stilstaande plaat, met de live lasers (vuur.js) als terugval ----
  // Alleen als nl.ts held.film is gezet (data-held-film). Speelt alleen op een breed scherm, zonder Save-Data / trage verbinding / 'minder data',
  // met de beweging aan, en alleen terwijl de held zichtbaar is (>=15%) en de tab open staat. De poster is de plaat zelf; de video komt er
  // geruisloos overheen zodra hij echt speelt (geen CLS: absoluut gepositioneerd). Mislukt hij, dan blijft alles zoals het was.
  (() => {
    const held = document.querySelector('[data-held-film]');
    if (!held) return;
    const naam = held.dataset.heldFilm, d = document.documentElement, vak = held.querySelector('[data-vuur]');
    const c = navigator.connection || {};
    if (!naam || !vak || innerWidth < 600 || c.saveData || /^(slow-2g|2g|3g)$/.test(c.effectiveType || '') || matchMedia('(prefers-reduced-data: reduce)').matches) return;
    const staand = innerWidth / innerHeight <= 1;
    const bron = staand ? [naam + '-staand-720'] : [naam + (innerWidth >= 1500 ? '-1920' : '-1280')];
    let v = null, zichtbaar = 0;
    const meld = aan => window.dispatchEvent(new CustomEvent('hs-held-film', { detail: { aan } }));
    const speel = () => {
      if (!v) return;
      if (d.dataset.beweging === 'uit' || document.hidden || zichtbaar < 0.15) v.pause();
      else v.play().catch(() => {});
    };
    const maak = () => {
      if (v) return;
      v = document.createElement('video');
      v.className = 'hero__film'; v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.preload = 'metadata';
      v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
      v.poster = staand ? held.dataset.heldPosterStaand : held.dataset.heldPoster;
      [['video/webm', 'webm'], ['video/mp4', 'mp4']].forEach(([t, e]) => { if (v.canPlayType(t)) { const s = document.createElement('source'); s.src = '/film/' + bron[0] + '.' + e; s.type = t; v.appendChild(s); } });
      if (!v.querySelector('source')) { v = null; return; }
      v.addEventListener('playing', () => { held.classList.add('hero--film'); meld(true); });
      v.addEventListener('pause', () => { held.classList.remove('hero--film'); meld(false); });
      v.addEventListener('error', () => { held.classList.remove('hero--film'); meld(false); if (v) v.remove(); v = null; }, true);   // bestand ontbreekt of kapot: terug naar plaat + lasers
      vak.appendChild(v);
      speel();
    };
    new IntersectionObserver(([e]) => { zichtbaar = e.isIntersecting ? e.intersectionRatio : 0; if (zichtbaar >= 0.15) maak(); speel(); }, { threshold: [0, 0.15, 0.5, 1] }).observe(held);
    document.addEventListener('visibilitychange', speel);
    window.addEventListener('hs-beweging', speel);
  })();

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

  // ---- De reis (voorpagina): de route rechts licht de plek op die in beeld is. Onzichtbare markeringen op de natuurlijke plek
  // van elke scène + een observer; er wordt niets uitgelezen (geen scrollY). Zonder JavaScript staat de route er gewoon. ----
  document.querySelectorAll('[data-reis]').forEach(reis => {
    const stops = new Map([...reis.querySelectorAll('[data-reis-stop]')].map(a => [a.dataset.reisStop, a]));
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      stops.forEach((a, id) => id === e.target.dataset.reisMerk ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current'));
    }), { rootMargin: '-50% 0px -50% 0px' });
    reis.querySelectorAll('[data-reis-merk]').forEach(m => io.observe(m));
    // Toetsenbord achteruit: een scène die achter de volgende vastzit krijgt focus zonder dat de browser scrolt. Dan zelf naar de plek.
    reis.querySelectorAll('[data-reis-scene]').forEach(sc => sc.addEventListener('focusin', () => {
      const nu = reis.querySelector('[data-reis-stop][aria-current]');
      if (!nu || nu.dataset.reisStop !== sc.dataset.reisScene) document.getElementById('reis-' + sc.dataset.reisScene).scrollIntoView({ block: 'start' });
    }));
  });

  // ---- Serie: de YouTube-speler laadt pas bij een klik. Vooraf gaat er geen verzoek naar YouTube of Google. ----
  document.querySelectorAll('[data-serie]').forEach(kader => {
    const knop = kader.querySelector('[data-serie-speel]');
    if (!knop) return;
    knop.hidden = false;   // zonder JavaScript staat er alleen de poster en de gewone link
    knop.addEventListener('click', () => {
      const f = document.createElement('iframe');
      f.src = kader.dataset.embed; f.title = kader.dataset.titel;
      f.allow = 'autoplay; encrypted-media; picture-in-picture'; f.allowFullscreen = true;
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      kader.replaceChildren(f); f.focus();
    });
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
