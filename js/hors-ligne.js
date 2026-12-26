// hors-ligne.js (v60) : le jeu sous terre, sans réseau. Inscrit le service worker (sw.js) et ouvre la fenêtre
// « Hors ligne » de l'accueil : télécharger tout le jeu dans l'appareil, puis valider que chaque fichier est complet
// (empreinte SHA-256 comparée à hors-ligne.json). Dans l'appli Android, tout est déjà dans l'appli : on valide seulement.
const CACHE = 'cubex-site', MANIFESTE = 'hors-ligne.json', ETAT = '__etat-hors-ligne';
const base = new URL('./', location.href).href;
const cle = f => base + f;
const nb = n => n + (n > 1 ? ' fichiers' : ' fichier'), s = n => (n > 1 ? 's' : '');
const Mo = o => (o / 1e6).toLocaleString('fr-CA', { maximumFractionDigits: 1 }) + ' Mo';
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const empreinte = async buf => hex(await crypto.subtle.digest('SHA-256', buf)).slice(0, 24);

// ---------- mettre une version en service (début : même texte dans sw.js et js/hors-ligne.js, essais/sw.test.mjs les compare) ----------
// Les fichiers d'une nouvelle version attendent dans une réserve, rangés à leur empreinte (« fichier?hl=… »). « __echange »,
// écrit en dernier, veut dire que tout y est. La version entre alors en service en UNE écriture, celle de la liste : un fichier
// gardé à l'empreinte que dit la liste en service passe avant celui rangé à son adresse simple. Les fichiers prennent ensuite leur
// place un à un. Appareil éteint ou plein à n'importe quel moment : sans réseau, le jeu ouvre l'ancienne version entière ou la
// nouvelle entière. (Jusqu'à la v81, les fichiers étaient remplacés un à un d'abord : un arrêt là laissait deux versions mêlées, et
// le jeu ne s'ouvrait plus sous terre.)
const RESERVE = 'cubex-site-maj', ATTENTE = 'cubex-site-telechargement';   // mise à jour prise par le service worker, téléchargement de la page
const ECHANGE = '__echange';               // { de : empreinte de la version remplacée, liste : la nouvelle, etat : son état }
const place = (f, h) => cle(f) + '?hl=' + h;
const json = o => new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json' } });
async function lisJson(cache, chemin) { const r = await cache.match(cle(chemin)); return r ? r.json().catch(() => null) : null; }
const empreintes = liste => new Map((liste?.fichiers || []).map(x => [x.f, x.h]));
// fichier du jeu rangé à cette adresse (null : la liste, l'état, l'ordre d'échange)
const cheminDe = r => { const f = r.url.startsWith(base) ? r.url.slice(base.length).split('?')[0] : ''; return !f || [MANIFESTE, ETAT, ECHANGE].includes(f) ? null : f; };
const enPlace = (r, h) => { const f = cheminDe(r); return !!f && h.has(f) && r.url === place(f, h.get(f)); };   // gardé à l'empreinte que dit cette liste

// l'état suit la liste ; coupé entre les deux, il parle encore de l'ancienne version, et la fenêtre « Hors ligne » dit « à valider »
async function noteEtat(cache, { liste, etat }) { const e = await lisJson(cache, ETAT); if (etat && ![e?.empreinte, e?.valide].includes(liste.empreinte)) await cache.put(cle(ETAT), json(etat)); }

/** Met en service la version toute prête dans cette réserve. Faux s'il n'y en a pas : rien n'a changé. */
async function metEnService(nom) {
  if (!await caches.has(nom)) return false;
  const reserve = await caches.open(nom), ordre = await lisJson(reserve, ECHANGE);
  if (!ordre) return false;
  const cache = await caches.open(CACHE), vieux = await lisJson(cache, MANIFESTE), neuve = ordre.liste.empreinte;
  if (vieux?.empreinte !== neuve) {
    if ((vieux?.empreinte ?? null) !== ordre.de) { await videReserve(nom); return false; }   // préparée pour remplacer une autre version que celle en service
    // jeu gardé en partie : un fichier changé que la nouvelle version n'a pas pris ne doit pas être servi avec elle
    const avant = empreintes(vieux), apres = empreintes(ordre.liste), pris = new Set((await reserve.keys()).map(r => r.url));
    for (const r of await cache.keys()) { const f = cheminDe(r); if (avant.has(f) && apres.has(f) && avant.get(f) !== apres.get(f) && !pris.has(place(f, apres.get(f)))) await cache.delete(r); }
    await cache.put(cle(MANIFESTE), json(ordre.liste));
  }
  await noteEtat(cache, ordre).catch(() => { });
  return true;
}

/** Range à leur adresse simple les fichiers de la version en service restés dans cette réserve. Coupé en route, il reprend. */
async function rangeReserve(nom) {
  if (!await caches.has(nom)) return;
  const reserve = await caches.open(nom), cache = await caches.open(CACHE), ordre = await lisJson(reserve, ECHANGE), liste = await lisJson(cache, MANIFESTE), h = empreintes(liste);
  let reste = 0;
  for (const r of await reserve.keys()) {
    if (!enPlace(r, h)) continue;
    const f = cheminDe(r), copie = async () => { const x = await reserve.match(r); if (x) await cache.put(cle(f), x); };
    try {
      await copie().catch(async () => { await cache.delete(cle(f)); await copie(); });   // pas la place des deux : l'ancien, qui ne sert plus, cède la sienne
      await reserve.delete(r);
    } catch (_) { reste++; }                 // toujours pas : il reste dans la réserve, et il est servi de là
  }
  if (!ordre || ordre.liste.empreinte !== liste?.empreinte) return;   // un téléchargement attend sa suite ici
  for (const r of await cache.keys()) { const f = cheminDe(r); if (f && !h.has(f)) await cache.delete(r); }   // fichiers retirés du jeu
  await noteEtat(cache, ordre).catch(() => { reste++; });
  if (!reste) await caches.delete(nom);
}

/** Rend la place d'une réserve, sauf les fichiers que la version en service y prend encore. */
async function videReserve(nom) {
  const reserve = await caches.open(nom), h = empreintes(await lisJson(await caches.open(CACHE), MANIFESTE));
  let reste = 0; await reserve.delete(cle(ECHANGE));
  for (const r of await reserve.keys()) if (enPlace(r, h)) reste++; else await reserve.delete(r);
  if (!reste) await caches.delete(nom);
}
// ---------- (fin du texte commun) ----------

/** Ce que le service worker sert sans réseau : la liste en service, et où est gardé chaque fichier (mêmes règles que lui). */
async function enService() {
  const cache = await caches.open(CACHE), liste = await lisJson(cache, MANIFESTE), h = empreintes(liste), la = new Map();
  for (const r of await cache.keys()) { const f = cheminDe(r); if (f) la.set(f, [cache, r]); }
  for (const n of [ATTENTE, RESERVE]) if (await caches.has(n)) { const c = await caches.open(n); for (const r of await c.keys()) if (enPlace(r, h)) la.set(cheminDe(r), [c, r]); }
  return { cache, liste, h, la, entiere: !!liste && liste.fichiers.every(x => la.has(x.f)) };
}
// un fichier gardé : dans la réserve, ou déjà rangé à sa place entre-temps (le service worker range pendant que la page est ouverte)
const lisGarde = async (S, f) => { const [c, r] = S.la.get(f) || []; return c ? await c.match(r) || S.cache.match(cle(f)) : undefined; };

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
  // déjà pris et vérifiés lors d'un téléchargement coupé en route
  const enAttente = async () => new Set(await caches.has(ATTENTE) ? (await (await caches.open(ATTENTE)).keys()).map(r => r.url) : []);
  const ecrit = (t, cls) => { etat.textContent = t; etat.className = cls || ''; };
  const progres = p => { barre.style.width = (100 * p).toFixed(1) + '%'; };

  /** Ce que l'appareil a déjà de cette liste, et ce qu'il reste à prendre, écrit sur le bouton. Rien n'est demandé au réseau. */
  async function resteAPrendre(m) {
    const S = await enService(), presents = m.fichiers.filter(x => S.la.has(x.f) && (S.h.get(x.f) ?? x.h) === x.h);
    const attend = await enAttente(), reste = m.fichiers.filter(x => !presents.includes(x) && !attend.has(place(x.f, x.h)));
    const poids = l => Mo(l.reduce((t, x) => t + x.o, 0)), complet = presents.length === m.nombre, aPrendre = poids(reste);
    bTele.textContent = complet ? 'Tout retélécharger' : `Télécharger le jeu (${aPrendre})`;
    return { S, presents, reste, complet, aPrendre, pris: poids(presents) };
  }

  async function resume() {
    const m = await lisManifeste();
    if (!m) { ecrit('Liste des fichiers introuvable : connectez-vous une fois au réseau.', 'mal'); badge.textContent = 'Hors ligne : pas prêt'; badge.className = 'non'; return; }
    if (apk) {
      ecrit(`Appli Android : les ${m.nombre} fichiers du jeu (${Mo(m.octets)}) sont dans l'appli. Rien à télécharger : le jeu marche sans réseau. « Valider » relit chaque fichier.`);
      bTele.hidden = true; badge.textContent = '✓ Hors ligne : appli'; badge.className = 'ok'; return;
    }
    if (!swPossible) { ecrit('Ce navigateur ne permet pas le jeu hors ligne (service worker indisponible).', 'mal'); bTele.disabled = bValide.disabled = true; badge.textContent = 'Hors ligne : impossible ici'; badge.className = 'non'; return; }
    // un fichier d'une version précédente n'est pas compté : la fenêtre disait « tous les fichiers sont dans l'appareil »
    const { S, presents, reste, complet, aPrendre, pris } = await resteAPrendre(m), e = await lisEtat();
    if (complet && e?.valide === m.empreinte) ecrit(`✓ Prêt hors ligne : version ${m.version}, ${m.nombre} fichiers (${Mo(m.octets)}) dans l'appareil, validés.`, 'bien');
    else if (complet) ecrit(`Version ${m.version} : les ${m.nombre} fichiers sont dans l'appareil (${Mo(m.octets)}). Touchez « Valider » pour vérifier qu'aucun n'est abîmé.`);
    // la version en service est-elle entière ? (elle marche alors sans réseau, même si la neuve ajoute des fichiers)
    else if (S.entiere && S.liste.empreinte !== m.empreinte && (e?.complet || e?.valide === S.liste.empreinte)) ecrit(`Nouvelle version ${m.version} : ${nb(reste.length)} à prendre (${aPrendre}). Touchez « Télécharger » avant de descendre sous terre. D'ici là, la version déjà dans l'appareil marche encore.`);
    else if (!presents.length) ecrit(`La version ${m.version} n'est pas encore dans cet appareil (${nb(m.nombre)}, ${Mo(m.octets)}). Téléchargez-la avant de descendre sous terre.`, 'mal');
    else ecrit(`Version ${m.version} : ${nb(presents.length)} sur ${m.nombre} dans l'appareil (${pris} sur ${Mo(m.octets)}). Téléchargez le reste avant de descendre sous terre.`);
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
      for (const n of [RESERVE, ATTENTE]) await rangeReserve(n).catch(() => { });   // un rangement coupé en route finit d'abord
      // Avec une version déjà en service, tout ce qui n'en fait pas partie attend à part et n'entre en service qu'une fois tout
      // téléchargé (même règle que sw.js) : une coupure en route laissait un mélange de deux versions, alors que l'ancienne
      // marchait encore sous terre. Coupé en route, ce qui est déjà pris et vérifié attend la suite : l'essai suivant ne redemande
      // que le reste.
      const S = await enService(), direct = x => !S.liste || S.h.get(x.f) === x.h;
      const attente = await caches.open(ATTENTE), utiles = new Set(m.fichiers.map(x => place(x.f, x.h))), pris = new Set();
      await attente.delete(cle(ECHANGE));
      for (const r of await attente.keys()) { if (utiles.has(r.url)) pris.add(r.url); else if (!enPlace(r, S.h)) await attente.delete(r); }
      const a = tout ? m.fichiers : m.fichiers.filter(x => (direct(x) ? !S.la.has(x.f) : !pris.has(place(x.f, x.h))));
      const total = a.reduce((s, x) => s + x.o, 0) || 1; let fait = 0; const rates = [];
      ecrit(`Téléchargement de ${nb(a.length)} (${Mo(total)})…`);
      await parallele(a, 4, async x => {
        try {
          const r = await fetch(x.f + '?hl=' + x.h, { cache: 'no-store' });
          if (!r.ok) throw new Error(r.status);
          const buf = await r.arrayBuffer();
          if (await empreinte(buf) !== x.h) throw new Error('contenu différent de la liste');
          await (direct(x) ? S.cache : attente).put(direct(x) ? cle(x.f) : place(x.f, x.h), new Response(buf, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } }));
        } catch (e) { notePlein(e); rates.push(x.f + ' : ' + e.message); }
        fait += x.o; progres(fait / total); ecrit(`Téléchargement… ${Mo(fait)} sur ${Mo(total)}`);
      });
      if (rates.length) { montreListe('Fichiers non téléchargés', rates); throw new Error(`${nb(rates.length)} non téléchargé${s(rates.length)}`); }
      const etat = { complet: true, version: m.version, empreinte: m.empreinte, quand: new Date().toISOString() };
      if (S.liste?.empreinte === m.empreinte) { await videReserve(ATTENTE); await S.cache.put(cle(ETAT), json(etat)); }
      else {
        await attente.put(cle(ECHANGE), json({ de: S.liste?.empreinte ?? null, liste: m, etat }));
        await metEnService(ATTENTE); navigator.serviceWorker?.controller?.postMessage('oublie-liste');
        await rangeReserve(ATTENTE);
      }
      await valider();
      return;
    } catch (e) {
      notePlein(e);
      ecrit(plein ? `L'appareil n'a plus assez de place : le jeu complet prend ${Mo(m.octets)}. Libérez de l'espace (photos, vidéos, applis), puis touchez de nouveau « Télécharger ».`
        : 'Téléchargement interrompu : ' + e.message + '. Reconnectez-vous et touchez de nouveau « Télécharger ».', 'mal');
      if (plein) await videReserve(ATTENTE).catch(() => { });
      if (m && swPossible) await resteAPrendre(m).catch(() => { });   // le bouton annonçait encore le jeu entier, quand il n'en manquait plus qu'une partie
    } finally { occupe = false; bTele.disabled = bValide.disabled = false; }
  }

  async function valider() {
    const deja = occupe; occupe = true; bTele.disabled = bValide.disabled = true; detail.replaceChildren();
    try {
      const m = await lisManifeste(); if (!m) throw new Error('liste introuvable');
      const S = apk ? null : await enService();
      let lu = 0, ok = 0; const manque = [], abime = [], anciens = [];
      await parallele(m.fichiers, 3, async x => {
        let buf = null;
        if (apk) { try { const r = await fetch(x.f, { cache: 'no-store' }); if (r.ok) buf = await r.arrayBuffer(); } catch (_) { } }
        else { const r = await lisGarde(S, x.f); if (r) buf = await r.arrayBuffer(); }
        const h = buf && await empreinte(buf);
        // fichier entier, mais de la version que l'appareil avait déjà : on le garde (le jeu marche encore avec lui)
        if (!buf) manque.push(x.f); else if (h === x.h) ok++; else if (h === S?.h.get(x.f)) anciens.push(x.f); else abime.push(x.f);
        lu += x.o; progres(lu / m.octets); ecrit(`Validation… ${ok + manque.length + abime.length + anciens.length} / ${m.nombre} fichiers`);
      });
      // Une version plus neuve est publiée : celle de l'appareil est-elle entière ? (ses fichiers retirés de la neuve sont relus aussi)
      const neufs = manque.filter(f => S?.liste && !S.h.has(f));
      let encore = !!S?.liste && S.liste.empreinte !== m.empreinte && !abime.length && neufs.length === manque.length;
      if (encore) for (const { f, h } of S.liste.fichiers.filter(x => !m.fichiers.some(y => y.f === x.f))) { const r = await lisGarde(S, f); if (!r || await empreinte(await r.arrayBuffer()) !== h) encore = false; }
      if (!manque.length && !abime.length && !anciens.length) {
        if (!apk) { const e = await lisEtat() || {}; await S.cache.put(cle(ETAT), json({ ...e, complet: true, valide: m.empreinte, version: m.version, quand: new Date().toISOString() })); }
        progres(1);
      } else {
        if (manque.length && !encore) montreListe(`${nb(manque.length)} manquant${s(manque.length)}`, manque);
        if (abime.length) {
          montreListe(`${nb(abime.length)} abîmé${s(abime.length)} (retiré${s(abime.length)} : « Télécharger » ${abime.length > 1 ? 'les' : 'le'} remet)`, abime);
          if (S) for (const f of abime) { const [c, u] = S.la.get(f); await S.cache.delete(cle(f)); await c.delete(u); }
        }
      }
      await resume();
      if (!manque.length && !abime.length && !anciens.length) ecrit(`✓ Validé : les ${m.nombre} fichiers de la version ${m.version} (${Mo(m.octets)}) sont complets${apk ? ' dans l\'appli' : ' dans l\'appareil'}. Le jeu marche sans réseau.`, 'bien');
      else if (encore) {
        const quoi = [anciens.length && `${nb(anciens.length)} ${anciens.length > 1 ? 'ont' : 'a'} changé`, neufs.length && `${nb(neufs.length)} ${neufs.length > 1 ? 'sont nouveaux' : 'est nouveau'}`].filter(Boolean).join(', ');
        ecrit(`Nouvelle version ${m.version} publiée : ${quoi}. ${navigator.onLine ? 'Touchez « Télécharger » pour la prendre.' : 'Reconnectez-vous pour la prendre.'} D'ici là, la version déjà dans l'appareil marche sans réseau.`);
      } else ecrit(`✗ Validation : ${nb(ok)} bon${s(ok)} sur ${m.nombre}. ${navigator.onLine ? 'Touchez « Télécharger » pour compléter.' : 'Reconnectez-vous pour compléter.'}`, 'mal');
    } catch (e) {   // « Validation impossible : Quota exceeded. » ne disait pas quoi faire
      ecrit(e?.name === 'QuotaExceededError' ? 'L\'appareil n\'a plus assez de place pour finir. Libérez de l\'espace (photos, vidéos, applis), puis recommencez.' : 'Validation impossible : ' + e.message, 'mal');
    }
    finally { if (!deja) occupe = false; bTele.disabled = bValide.disabled = false; }
  }

  /** La page rouvrirait-elle si on la rechargeait ? Oui dans l'appli et avec le réseau ; sans réseau, seulement si tous les fichiers
   *  du jeu que cette page a chargés sont gardés dans l'appareil (service worker). Le reste ne compte pas : le lien « Version Unreal »
   *  demandé une fois sans réseau faisait dire « le jeu n'est pas au complet » jusqu'à la fermeture. */
  async function rechargeable() {
    if (apk) return true;
    // (HEAD : le service worker ne répond pas à sa place, c'est bien le réseau qu'on interroge)
    try { if (navigator.onLine !== false && (await fetch('sw.js', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout?.(5000) })).ok) return true; } catch (_) { }
    if (!swPossible) return false;
    const { h, la } = await enService();
    const lus = performance.getEntriesByType('resource').map(e => e.name.split(/[?#]/)[0]).filter(u => u.startsWith(base)).map(u => u.slice(base.length)).filter(f => h.has(f));
    return ['index.html', ...lus].every(f => h.has(f) && la.has(f));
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
