// hors-ligne.js (v60) : le jeu sous terre, sans réseau. Inscrit le service worker (sw.js) et ouvre la fenêtre
// « Hors ligne » de l'accueil : télécharger tout le jeu dans l'appareil, puis valider que chaque fichier est complet
// (empreinte SHA-256 comparée à hors-ligne.json). Dans l'appli Android, tout est déjà dans l'appli : on valide seulement.
const CACHE = 'cubex-site', MANIFESTE = 'hors-ligne.json', ETAT = '__etat-hors-ligne';
const ATTENTE = 'cubex-site-telechargement';   // fichiers d'une nouvelle version pris par la page, pas encore en service
const base = new URL('./', location.href).href;
const cle = f => base + f;
const place = x => cle(x.f) + '?hl=' + x.h;      // … rangés à leur empreinte : jamais confondus avec ceux d'une autre version
const nb = n => n + (n > 1 ? ' fichiers' : ' fichier'), s = n => (n > 1 ? 's' : '');
const Mo = o => (o / 1e6).toLocaleString('fr-CA', { maximumFractionDigits: 1 }) + ' Mo';
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const empreinte = async buf => hex(await crypto.subtle.digest('SHA-256', buf)).slice(0, 24);

export function installeHorsLigne({ apk = false } = {}) {
  const $ = s => document.querySelector(s);
  const swPossible = !apk && 'serviceWorker' in navigator && 'caches' in window && (location.protocol === 'https:' || location.hostname === 'localhost');
  const params = new URLSearchParams(location.search);
  if (swPossible && params.get('sw') !== '0') navigator.serviceWorker.register('sw.js').catch(e => console.warn('service worker :', e));

  const fen = $('#hors-ligne'), etat = $('#hl-etat'), barre = $('#hl-barre i'), detail = $('#hl-detail');
  const bTele = $('#hl-telecharger'), bValide = $('#hl-valider'), badge = $('#hl-badge');
  let occupe = false, manifeste = null;

  async function lisManifeste() {
    // en ligne : la liste publiée ; hors réseau : celle du cache (le service worker répond pour les deux)
    try { const r = await fetch(MANIFESTE, { cache: 'no-store' }); if (r.ok) return (manifeste = await r.json()); } catch (_) { }
    if ('caches' in window) { const r = await caches.open(CACHE).then(c => c.match(cle(MANIFESTE))); if (r) return (manifeste = await r.json()); }
    return manifeste;
  }
  const lisEtat = async () => { if (!('caches' in window)) return null; const r = await caches.open(CACHE).then(c => c.match(cle(ETAT))); return r ? r.json().catch(() => null) : null; };
  // empreintes des fichiers que l'appareil a gardés, selon la liste rangée avec eux : le jeu publié peut être plus récent
  const lisGardes = async cache => new Map((await cache.match(cle(MANIFESTE)).then(r => (r ? r.json() : null)).catch(() => null))?.fichiers?.map(x => [x.f, x.h]) || []);
  // déjà pris et vérifiés lors d'un téléchargement coupé en route
  const enAttente = async () => new Set(await caches.has(ATTENTE) ? (await (await caches.open(ATTENTE)).keys()).map(r => r.url) : []);
  const ecrit = (t, cls) => { etat.textContent = t; etat.className = cls || ''; };
  const progres = p => { barre.style.width = (100 * p).toFixed(1) + '%'; };

  async function resume() {
    const m = await lisManifeste();
    if (!m) { ecrit('Liste des fichiers introuvable : connectez-vous une fois au réseau.', 'mal'); badge.textContent = 'Hors ligne : pas prêt'; badge.className = 'non'; return; }
    if (apk) {
      ecrit(`Appli Android : les ${m.nombre} fichiers du jeu (${Mo(m.octets)}) sont dans l'appli. Rien à télécharger : le jeu marche sans réseau. « Valider » relit chaque fichier.`);
      bTele.hidden = true; badge.textContent = '✓ Hors ligne : appli'; badge.className = 'ok'; return;
    }
    if (!swPossible) { ecrit('Ce navigateur ne permet pas le jeu hors ligne (service worker indisponible).', 'mal'); bTele.disabled = bValide.disabled = true; badge.textContent = 'Hors ligne : impossible ici'; badge.className = 'non'; return; }
    const cache = await caches.open(CACHE), cles = new Set((await cache.keys()).map(r => r.url.split('?')[0]));
    // un fichier d'une version précédente n'est pas compté : la fenêtre disait « tous les fichiers sont dans l'appareil »
    const gardes = await lisGardes(cache), presents = m.fichiers.filter(x => cles.has(cle(x.f)) && (gardes.get(x.f) ?? x.h) === x.h);
    const attend = await enAttente(), reste = m.fichiers.filter(x => !presents.includes(x) && !attend.has(place(x)));
    const poids = l => l.reduce((t, x) => t + x.o, 0), oct = poids(presents), aPrendre = Mo(poids(reste)), e = await lisEtat();
    const complet = presents.length === m.nombre;
    bTele.textContent = complet ? 'Tout retélécharger' : `Télécharger le jeu (${aPrendre})`;
    if (complet && e?.valide === m.empreinte) ecrit(`✓ Prêt hors ligne : version ${m.version}, ${m.nombre} fichiers (${Mo(m.octets)}) dans l'appareil, validés.`, 'bien');
    else if (complet) ecrit(`Version ${m.version} : les ${m.nombre} fichiers sont dans l'appareil (${Mo(m.octets)}). Touchez « Valider » pour vérifier qu'aucun n'est abîmé.`);
    else if (m.fichiers.every(x => cles.has(cle(x.f)))) ecrit(`Nouvelle version ${m.version} : ${nb(reste.length)} à prendre (${aPrendre}). Touchez « Télécharger » avant de descendre sous terre. D'ici là, la version déjà dans l'appareil marche encore.`);
    else ecrit(`Version ${m.version} : ${nb(presents.length)} sur ${m.nombre} dans l'appareil (${Mo(oct)} sur ${Mo(m.octets)}). Téléchargez le reste avant de descendre sous terre.`, presents.length ? '' : 'mal');
    badge.textContent = complet && e?.valide === m.empreinte ? `✓ Hors ligne : v${m.version} validée` : complet ? 'Hors ligne : à valider' : 'Hors ligne : à télécharger';
    badge.className = complet && e?.valide === m.empreinte ? 'ok' : 'non';
  }

  // n tâches en parallèle sur la liste
  async function parallele(liste, n, f) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < liste.length) await f(liste[i++]); })); }

  async function telecharger(tout = false) {
    if (occupe) return; occupe = true; bTele.disabled = bValide.disabled = true; detail.replaceChildren();
    let m = null, plein = false; const notePlein = e => { if (e?.name === 'QuotaExceededError') plein = true; };
    try {
      m = await lisManifeste(); if (!m) throw new Error('liste introuvable');
      if (!navigator.onLine) throw new Error('pas de réseau');
      try { await navigator.storage?.persist?.(); } catch (_) { }
      const cache = await caches.open(CACHE), cles = new Set((await cache.keys()).map(r => r.url.split('?')[0]));
      // un fichier gardé d'une version précédente (la liste vient de changer) est à reprendre lui aussi
      const garde = await lisGardes(cache), perime = x => cles.has(cle(x.f)) && garde.has(x.f) && garde.get(x.f) !== x.h;
      // Il ne remplace l'ancien qu'une fois tout téléchargé (même règle que sw.js) : une coupure en route laissait un
      // mélange de deux versions, alors que l'ancienne marchait encore sous terre.
      // Coupé en route, ce qui est déjà pris et vérifié attend la suite : l'essai suivant ne redemande que le reste.
      const attente = await caches.open(ATTENTE), utiles = new Set(m.fichiers.map(place)), pris = new Set();
      for (const r of await attente.keys()) { if (utiles.has(r.url)) pris.add(r.url); else await attente.delete(r); }
      const remplace = m.fichiers.filter(perime), a = tout ? m.fichiers : m.fichiers.filter(x => !cles.has(cle(x.f)) || perime(x) && !pris.has(place(x)));
      const total = a.reduce((s, x) => s + x.o, 0) || 1; let fait = 0; const rates = [];
      ecrit(`Téléchargement de ${nb(a.length)} (${Mo(total)})…`);
      await parallele(a, 4, async x => {
        try {
          const r = await fetch(x.f + '?hl=' + x.h, { cache: 'no-store' });
          if (!r.ok) throw new Error(r.status);
          const buf = await r.arrayBuffer();
          if (await empreinte(buf) !== x.h) throw new Error('contenu différent de la liste');
          await (perime(x) ? attente : cache).put(perime(x) ? place(x) : cle(x.f), new Response(buf, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } }));
        } catch (e) { notePlein(e); rates.push(x.f + ' : ' + e.message); }
        fait += x.o; progres(fait / total); ecrit(`Téléchargement… ${Mo(fait)} sur ${Mo(total)}`);
      });
      if (rates.length) { montreListe('Fichiers non téléchargés', rates); throw new Error(`${nb(rates.length)} non téléchargé${s(rates.length)}`); }
      for (const x of remplace) await cache.put(cle(x.f), await attente.match(place(x)));
      await cache.put(cle(MANIFESTE), new Response(JSON.stringify(m), { headers: { 'Content-Type': 'application/json' } }));
      navigator.serviceWorker?.controller?.postMessage('oublie-liste'); await caches.delete(ATTENTE);
      await cache.put(cle(ETAT), new Response(JSON.stringify({ complet: true, version: m.version, empreinte: m.empreinte, quand: new Date().toISOString() })));
      await valider();
      return;
    } catch (e) {
      notePlein(e);
      ecrit(plein ? `L'appareil n'a plus assez de place : le jeu complet prend ${Mo(m.octets)}. Libérez de l'espace (photos, vidéos, applis), puis touchez de nouveau « Télécharger ».`
        : 'Téléchargement interrompu : ' + e.message + '. Reconnectez-vous et touchez de nouveau « Télécharger ».', 'mal');
      if (plein) await caches.delete(ATTENTE).catch(() => { });
    } finally { occupe = false; bTele.disabled = bValide.disabled = false; }
  }

  async function valider() {
    const deja = occupe; occupe = true; bTele.disabled = bValide.disabled = true; detail.replaceChildren();
    try {
      const m = await lisManifeste(); if (!m) throw new Error('liste introuvable');
      const cache = apk ? null : await caches.open(CACHE);
      const gardes = cache ? await lisGardes(cache) : new Map();
      let lu = 0, ok = 0; const manque = [], abime = [], anciens = [];
      await parallele(m.fichiers, 3, async x => {
        let buf = null;
        if (apk) { try { const r = await fetch(x.f, { cache: 'no-store' }); if (r.ok) buf = await r.arrayBuffer(); } catch (_) { } }
        else { const r = await cache.match(cle(x.f)); if (r) buf = await r.arrayBuffer(); }
        const h = buf && await empreinte(buf);
        // fichier entier, mais de la version que l'appareil avait déjà : on le garde (le jeu marche encore avec lui)
        if (!buf) manque.push(x.f); else if (h === x.h) ok++; else if (h === gardes.get(x.f)) anciens.push(x.f); else abime.push(x.f);
        lu += x.o; progres(lu / m.octets); ecrit(`Validation… ${ok + manque.length + abime.length + anciens.length} / ${m.nombre} fichiers`);
      });
      if (!manque.length && !abime.length && !anciens.length) {
        if (!apk) { const e = await lisEtat() || {}; await cache.put(cle(ETAT), new Response(JSON.stringify({ ...e, complet: true, valide: m.empreinte, version: m.version, quand: new Date().toISOString() }))); }
        progres(1);
      } else {
        if (manque.length) montreListe(`${nb(manque.length)} manquant${s(manque.length)}`, manque);
        if (abime.length) {
          montreListe(`${nb(abime.length)} abîmé${s(abime.length)} (retiré${s(abime.length)} : « Télécharger » ${abime.length > 1 ? 'les' : 'le'} remet)`, abime);
          if (cache) for (const f of abime) await cache.delete(cle(f));
        }
      }
      await resume();
      if (anciens.length && !manque.length && !abime.length) ecrit(`Nouvelle version ${m.version} publiée : ${nb(anciens.length)} ${anciens.length > 1 ? 'ont' : 'a'} changé. ${navigator.onLine ? 'Touchez « Télécharger » pour la prendre.' : 'Reconnectez-vous pour la prendre.'} D'ici là, la version déjà dans l'appareil marche sans réseau.`);
      else if (manque.length || abime.length) ecrit(`✗ Validation : ${nb(ok)} bon${s(ok)} sur ${m.nombre}. ${navigator.onLine ? 'Touchez « Télécharger » pour compléter.' : 'Reconnectez-vous pour compléter.'}`, 'mal');
      else ecrit(`✓ Validé : les ${m.nombre} fichiers de la version ${m.version} (${Mo(m.octets)}) sont complets${apk ? ' dans l\'appli' : ' dans l\'appareil'}. Le jeu marche sans réseau.`, 'bien');
    } catch (e) { ecrit('Validation impossible : ' + e.message, 'mal'); }
    finally { if (!deja) occupe = false; bTele.disabled = bValide.disabled = false; }
  }

  /** La page rouvrirait-elle si on la rechargeait ? Oui dans l'appli et avec le réseau ; sans réseau, seulement si tout ce
   *  que cette page a chargé est gardé dans l'appareil (service worker). */
  async function rechargeable() {
    if (apk) return true;
    // (HEAD : le service worker ne répond pas à sa place, c'est bien le réseau qu'on interroge)
    try { if (navigator.onLine !== false && (await fetch('sw.js', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout?.(5000) })).ok) return true; } catch (_) { }
    if (!swPossible) return false;
    const gardes = new Set((await (await caches.open(CACHE)).keys()).map(r => r.url.split('?')[0]));
    const lus = performance.getEntriesByType('resource').map(e => e.name.split(/[?#]/)[0]).filter(u => u.startsWith(base) && !['sw.js', MANIFESTE].includes(u.slice(base.length)));
    return [cle('index.html'), ...lus].every(u => gardes.has(u));
  }

  function montreListe(titre, l) {
    const d = document.createElement('details'), s = document.createElement('summary'); s.textContent = titre; d.appendChild(s);
    const ul = document.createElement('ul'); for (const f of l.slice(0, 60)) { const li = document.createElement('li'); li.textContent = f; ul.appendChild(li); }
    d.appendChild(ul); detail.appendChild(d);
  }

  // stockage refusé par le navigateur (navigation privée, réglages) : on le dit, au lieu de laisser « … »
  const enPanne = e => { ecrit(`Le stockage du navigateur ne répond pas (${e?.message || e}) : le jeu ne peut pas être préparé hors ligne ici.`, 'mal'); badge.textContent = 'Hors ligne : impossible ici'; badge.className = 'non'; };
  $('#btn-hors-ligne').onclick = () => { fen.hidden = false; if (occupe) return; progres(0); detail.replaceChildren(); resume().catch(enPanne); };   // (téléchargement en cours : on le retrouve où il en est)
  $('#hl-fermer').onclick = () => { fen.hidden = true; };
  bTele.onclick = () => telecharger(bTele.textContent.startsWith('Tout'));
  bValide.onclick = () => valider();
  addEventListener('online', () => { if (!fen.hidden && !occupe) resume().catch(enPanne); });
  resume().catch(enPanne);
  return { resume, telecharger, valider, rechargeable, get occupe() { return occupe; } };
}
