/* Gemeinsame Teile aller Seiten. SERVER ist die Web-App-URL des Apps-Script-Projekts (endet auf /exec). */
const SERVER = 'https://script.google.com/macros/s/AKfycbwKChEbmG_CZmaoHgj74zzDq1xZc2eTtEYVJunLkvZ3V_br7CfQAq-syxxxuJOygN2yHw/exec';

const schluessel = location.hash.slice(1);
const $ = id => document.getElementById(id);
const warte = ms => new Promise(ok => setTimeout(ok, ms));

/** Merkt sich Dinge im Browser. Im privaten Modus kann das fehlschlagen, dann eben nicht. */
const merken = {
  lies(name) { try { return localStorage.getItem(name); } catch (e) { return null; } },
  setze(name, wert) { try { localStorage.setItem(name, wert); } catch (e) {} },
};

async function server(anfrage) {
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), 60000);
  try {
    const antwort = await fetch(SERVER, {
      method: 'POST', body: JSON.stringify({ ...anfrage, schluessel }), credentials: 'omit', signal: abbruch.signal,
    });
    const daten = await antwort.json();
    if (!daten.ok) throw Object.assign(new Error(daten.fehler), { vomServer: true, endgueltig: !daten.nochmal });
    return daten;
  } finally {
    clearTimeout(uhr);
  }
}
const keinZugriff = e => e.vomServer && e.message === 'Kein Zugriff.';
const fehlertext = e => t(e.vomServer ? e.message : 'Keine Verbindung. Versuch es bitte noch einmal.');

/* ---- Sprache: Die deutschen Texte sind zugleich die Schlüssel in sprachen.js. ---- */
let sprache = 'de';
const t = (text, werte = {}) => ((sprache !== 'de' && UEBERSETZUNG[sprache][text]) || text)
  .replace(/\{(\w+)\}/g, (_, name) => werte[name]);

function setzeSprache(neu) {
  /* Prüfung und Verwaltung laden keine Übersetzungen und bleiben deutsch. */
  if (typeof UEBERSETZUNG === 'undefined') return;
  sprache = UEBERSETZUNG[neu] ? neu : 'de';
  if (document.documentElement.dataset.sprache === sprache) return;
  document.documentElement.dataset.sprache = sprache;
  document.documentElement.lang = sprache;
  document.documentElement.dir = sprache === 'he' ? 'rtl' : 'ltr';
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t = el.dataset.t || el.textContent);
  for (const el of document.querySelectorAll('[aria-label]')) {
    el.dataset.label = el.dataset.label || el.getAttribute('aria-label');
    el.setAttribute('aria-label', t(el.dataset.label));
  }
}

/** Link zu einer Seite. Die Sprache steht mit darin, damit die Seite sofort richtig erscheint. */
const seitenlink = (seite, schluessel, sprache) =>
  new URL(seite, location.href.split(/[?#]/)[0]).href + (sprache && sprache !== 'de' ? '?' + sprache : '') + '#' + schluessel;

/* ---- Aussehen des Events ---- */
function gestalte(info) {
  setzeSprache(info.sprache);
  document.body.dataset.thema = info.hintergrund;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(info.akzent.slice(i, i + 2), 16) / 255)
    .map(w => w <= .04045 ? w / 12.92 : ((w + .055) / 1.055) ** 2.4);
  const hell = .2126 * r + .7152 * g + .0722 * b;
  document.documentElement.style.setProperty('--akzent', info.akzent);
  document.documentElement.style.setProperty('--akzenttext', hell > .2 ? '#141a3a' : '#ffffff');
  for (const el of document.querySelectorAll('[data-info]')) el.textContent = info[el.dataset.info];
  const art = document.body.dataset.titel;
  document.title = art ? `${t(art)} – ${info.titel}` : info.titel;
  return 'ohneHimmel' in document.body.dataset ? null : zeichneHimmel(info.hintergrund);
}

let himmel = null;
async function zeichneHimmel(hintergrund) {
  const mitBild = hintergrund === 'silvester' || hintergrund === 'skyline';
  if (mitBild && !himmel) {
    himmel = document.createElement('div');
    document.body.prepend(himmel);
    try { himmel.innerHTML = await (await fetch('hintergrund.html')).text(); } catch (e) { himmel.remove(); himmel = null; return; }
  }
  if (!himmel) return;
  himmel.hidden = !mitBild;
  himmel.querySelectorAll('.rakete').forEach(r => { r.toggleAttribute('hidden', hintergrund === 'skyline'); });
}

/** Zeigt sofort das zuletzt bekannte Aussehen, bevor der Server antwortet. */
function gestalteAusSpeicher() {
  setzeSprache(location.search.slice(1));
  const text = merken.lies('info_' + schluessel);
  if (!text) return null;
  const info = JSON.parse(text);
  gestalte(info);
  return info;
}
function uebernehme(info) {
  merken.setze('info_' + schluessel, JSON.stringify(info));
  return gestalte(info);
}

/* ---- Fotos ---- */
function beschreibe(foto) {
  const teile = /^(\d+)-(\d+)-(\d+)_(\d+)-(\d+)-\d+_(.+)_[^_]+\.\w+$/.exec(foto.name);
  const art = foto.video ? 'Video' : 'Foto';
  if (!teile) return t(art);
  const [, , monat, tag, stunde, minute, name] = teile;
  /* Die Sonderzeichen trennen die Schreibrichtung des Namens vom übrigen Satz. */
  const wer = name === 'Gast' ? t(art) : t(art + ' von {gast}', { gast: '\u2068' + name.replace(/_/g, ' ') + '\u2069' });
  return t('{foto}, {datum} um {zeit} Uhr', { foto: wer, datum: `${Number(tag)}.${Number(monat)}.`, zeit: `${stunde}:${minute}` });
}
const uhrzeit = ms => new Date(ms).toLocaleString(sprache === 'he' ? 'he-IL' : 'de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

/* Große Bilder: die letzten behalten, damit Blättern schnell geht. */
const grosse = new Map();
function ladeGross(id, behalten = 30) {
  if (!grosse.has(id)) {
    grosse.set(id, server({ aktion: 'bild', id }).then(({ bild }) =>
      URL.createObjectURL(new Blob([Uint8Array.from(atob(bild.daten), z => z.charCodeAt(0))], { type: bild.typ }))));
    grosse.get(id).catch(() => grosse.delete(id));
    for (const alt of [...grosse.keys()]) {
      if (grosse.size <= behalten) break;
      if (alt !== id) vergissGross(alt);
    }
  }
  return grosse.get(id);
}
function vergissGross(id) {
  const versprechen = grosse.get(id);
  grosse.delete(id);
  /* Etwas später freigeben, falls das Bild gerade noch zu sehen ist. */
  if (versprechen) versprechen.then(url => setTimeout(() => URL.revokeObjectURL(url), 60000), () => {});
}

/* ---- Videos abspielen ---- */
/** Lädt ein Video in ein <video>. Ist die Adresse abgelaufen, holt es eine neue und macht an derselben Stelle weiter. */
function ladeFilm(film, id, misslungen) {
  let versuche = 0;
  film.dataset.film = id;
  const aktuell = () => film.dataset.film === id;
  const hole = async () => {
    try {
      const { adresse } = await server({ aktion: 'video', id });
      if (aktuell()) film.src = adresse;
    } catch (e) { if (aktuell()) misslungen(); }
  };
  film.onplaying = () => { versuche = 0; };
  film.onerror = async () => {
    if (!aktuell()) return;
    if (++versuche > 1) { misslungen(); return; }
    const stelle = film.currentTime;
    const lief = !film.paused;
    await hole();
    if (!aktuell()) return;
    film.currentTime = stelle;
    if (lief) film.play().catch(() => {});
  };
  hole();
}
function stoppeFilm(film) {
  delete film.dataset.film;
  film.onerror = film.onplaying = null;
  film.pause();
  film.removeAttribute('src');
  film.removeAttribute('poster');
  film.load();
}

/* Kleine Bilder: erst laden, wenn die Kachel gleich sichtbar wird, immer mehrere auf einmal. */
const kleine = new Map();
const vorschau = (() => {
  const gewuenscht = new Map();
  const versuche = new Map();
  let laufend = 0;

  function zeige(kachel, url) {
    if (kachel.querySelector('img')) return;
    const img = document.createElement('img');
    img.alt = '';
    img.src = url;
    kachel.prepend(img);
  }
  async function lade() {
    if (laufend >= 2 || !gewuenscht.size) return;
    const teil = [...gewuenscht].slice(0, 12);
    teil.forEach(([id]) => gewuenscht.delete(id));
    laufend++;
    lade();
    let bilder = {};
    try { bilder = (await server({ aktion: 'vorschau', ids: teil.map(([id]) => id) })).bilder; } catch (e) { await warte(2000); }
    for (const [id, kachel] of teil) {
      if (bilder[id]) {
        kleine.set(id, bilder[id]);
        /* Dasselbe Foto kann mehrmals vorkommen, zum Beispiel neben mehreren Kommentaren. */
        document.querySelectorAll(`.kachel[data-id="${CSS.escape(id)}"]`).forEach(k => zeige(k, bilder[id]));
      } else {
        const n = (versuche.get(id) || 0) + 1;
        versuche.set(id, n);
        if (n < 6) setTimeout(() => { if (kachel.isConnected) { gewuenscht.set(id, kachel); lade(); } }, 3000 * n);
      }
    }
    laufend--;
    lade();
  }
  const beobachter = new IntersectionObserver(eintraege => {
    for (const { target: kachel, isIntersecting } of eintraege) {
      const id = kachel.dataset.id;
      if (kleine.has(id)) zeige(kachel, kleine.get(id));
      else if (isIntersecting) gewuenscht.set(id, kachel);
      else gewuenscht.delete(id);
    }
    lade();
  }, { rootMargin: '600px' });
  return { beobachte: k => beobachter.observe(k), vergiss: k => beobachter.unobserve(k) };
})();

/** Gleicht die Kacheln in einem Gitter mit einer Fotoliste ab, ohne vorhandene neu zu laden. */
function zeichneGitter(gitter, kacheln, fotos, antippen, schild = () => '') {
  const da = new Set(fotos.map(f => f.id));
  for (const [id, k] of kacheln) if (!da.has(id)) { vorschau.vergiss(k); k.remove(); kacheln.delete(id); }
  fotos.forEach((foto, i) => {
    let k = kacheln.get(foto.id);
    if (!k) {
      k = document.createElement('button');
      k.type = 'button';
      k.className = 'kachel';
      k.dataset.id = foto.id;
      k.append(document.createElement('span'));
      k.addEventListener('click', () => antippen(foto.id));
      kacheln.set(foto.id, k);
      vorschau.beobachte(k);
    }
    if (gitter.children[i] !== k) gitter.insertBefore(k, gitter.children[i] || null);
    k.lastElementChild.textContent = [foto.video && '▶', schild(foto)].filter(Boolean).join(' ');
    k.setAttribute('aria-label', beschreibe(foto));
  });
}

/** Zweimal tippen statt Rückfrage-Fenster. */
function mitBestaetigung(knopf, frage, tun) {
  const text = knopf.textContent;
  let uhr;
  const zurueck = () => { clearTimeout(uhr); knopf.textContent = text; delete knopf.dataset.sicher; };
  knopf.addEventListener('click', () => {
    if (!knopf.dataset.sicher) {
      knopf.dataset.sicher = '1';
      knopf.textContent = frage;
      uhr = setTimeout(zurueck, 5000);
      return;
    }
    zurueck();
    tun();
  });
}
