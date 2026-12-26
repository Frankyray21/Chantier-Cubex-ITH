// sw.js (v60) : jeu hors ligne. Sert les fichiers du jeu depuis le cache « cubex-site » (sous terre, sans réseau).
// La liste des fichiers et leurs empreintes viennent de hors-ligne.json (outils/manifeste-hors-ligne.mjs).
// - Tout fichier du jeu chargé en ligne est gardé dans le cache ; la page et le code le sont dès la première visite.
// - Le bouton « Hors ligne » de l'accueil (js/hors-ligne.js) télécharge tout le reste et valide chaque fichier.
// - Nouvelle version publiée : seuls les fichiers dont l'empreinte a changé sont téléchargés, à part, puis mis en service tous
//   d'un coup. Hors réseau, réseau coupé en route ou appareil éteint, une seule version est en service, entière.
// La version Unreal (unreal/) a son propre service worker : on n'y touche pas.
const EMPREINTE = '81-9f245c4678c2fb55';   // écrite par outils/manifeste-hors-ligne.mjs : change à chaque contenu publié
const CACHE = 'cubex-site';
const MANIFESTE = 'hors-ligne.json';
const ETAT = '__etat-hors-ligne';          // { complet, version, empreinte } : écrit par la page après un téléchargement complet
const base = new URL('./', self.location).href;
const cle = chemin => base + chemin;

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

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const empreinteDe = async buf => hex(await crypto.subtle.digest('SHA-256', buf)).slice(0, 24);   // comme js/hors-ligne.js

// un fichier du jeu demandé au réseau, rendu seulement si son contenu est bien celui de la liste (empreinte h)
async function prend(f, h, url = cle(f) + '?hl=' + h, cache = 'no-store') {
  const r = await fetch(url, { cache });
  if (!r.ok) throw new Error(f + ' : ' + r.status);
  const buf = await r.arrayBuffer();
  if (await empreinteDe(buf) !== h) throw new Error(f + ' : contenu différent de la liste');
  return new Response(buf, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } });
}

// Mise à jour en deux temps. 1) « install » : tout ce qu'il faut est téléchargé à part (RESERVE) et vérifié ; « cubex-site » n'est
// pas touché : si le réseau lâche en route (on descend sous terre), l'ancienne version reste entière et marche encore.
// 2) « activate » : sans plus rien demander au réseau, la nouvelle version est mise en service puis rangée.
self.addEventListener('install', e => e.waitUntil((async () => {
  const neuf = await fetch(cle(MANIFESTE), { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  for (const n of [RESERVE, ATTENTE]) await rangeReserve(n).catch(() => { });   // un rangement coupé en route finit d'abord
  const cache = await caches.open(CACHE);
  const vieux = await lisJson(cache, MANIFESTE), etat = await lisJson(cache, ETAT);
  const avant = empreintes(vieux), apres = empreintes(neuf);
  const changes = [...apres].filter(([f, h]) => avant.get(f) !== h).map(([f]) => f);
  const present = new Set((await cache.keys()).map(cheminDe));
  for (const n of [RESERVE, ATTENTE]) if (await caches.has(n)) for (const r of await (await caches.open(n)).keys()) if (enPlace(r, avant)) present.add(cheminDe(r));   // resté là faute de place
  // jeu téléchargé au complet : tous les fichiers changés. Sinon, ceux que l'appareil avait déjà et ceux qui viennent
  // d'être ajoutés au jeu : ce qui marchait sans réseau grâce aux visites passées marche encore après la mise à jour.
  const aPrendre = changes.filter(f => etat?.complet || present.has(f) || (!avant.has(f) && present.has('index.html')));
  // La page et le code (3,5 Mo sur 92) sont toujours gardés, dès la première visite : sans réseau, le jeu s'ouvre et dit ce
  // qu'il lui manque. Rien n'était gardé à cette première visite (le service worker arrive après la page), et la suivante,
  // sous terre, tombait sur la page d'erreur du navigateur. La page vient de les charger : ils sont repris du cache du
  // navigateur s'ils y sont (empreinte vérifiée), du réseau sinon. S'ils n'arrivent pas, l'installation se fait quand même.
  const coeur = [...apres.keys()].filter(f => /^(index\.html$|js\/|vendor\/|donnees\/)/.test(f) && !present.has(f) && !aPrendre.includes(f));
  const prendCoeur = (la, ou, dans) => Promise.all(coeur.filter(f => !la.has(ou(f))).map(f => prend(f, apres.get(f), cle(f), 'force-cache').catch(() => prend(f, apres.get(f))).then(r => dans.put(ou(f), r)).catch(() => { })));
  const ici = f => place(f, apres.get(f));
  if (!vieux && !aPrendre.length) {
    // première installation : rien n'est en service, les fichiers vont droit à leur place
    await caches.delete(RESERVE); await cache.put(cle(MANIFESTE), json(neuf));
    await prendCoeur(new Set(), cle, cache); await self.skipWaiting(); return;
  }
  // Réseau coupé en route : les fichiers déjà pris et vérifiés restent dans la réserve, l'essai suivant ne redemande que le
  // reste (une grosse mise à jour coupée repartait de zéro à chaque fois). Rangés à leur empreinte, donc jamais confondus
  // avec ceux d'une autre version ; ceux qui ne servent plus sont jetés.
  const reserve = await caches.open(RESERVE), utiles = new Set([...aPrendre, ...coeur].map(ici)), pretes = new Set();
  await reserve.delete(cle(ECHANGE));
  for (const r of await reserve.keys()) { if (utiles.has(r.url)) pretes.add(r.url); else if (!enPlace(r, avant)) await reserve.delete(r); }
  try {
    let i = 0;
    const suivant = async () => {
      while (i < aPrendre.length) {
        const f = aPrendre[i++];
        if (!pretes.has(ici(f))) await reserve.put(ici(f), await prend(f, apres.get(f)));
      }
    };
    // les quatre files vont au bout avant d'abandonner : ce qui est en train d'arriver est gardé
    const rate = (await Promise.allSettled([suivant(), suivant(), suivant(), suivant()])).find(x => x.status === 'rejected');
    if (rate) throw rate.reason;
    await prendCoeur(pretes, ici, reserve);
    // Tout est-il là, et prêt pour la version encore en service ? Sinon (réserve vidée, « Télécharger » passé avant), on
    // recommence au prochain passage ; ce qui est pris n'est pas redemandé.
    const la = new Set((await (await caches.open(RESERVE)).keys()).map(r => r.url)), sert = (await lisJson(cache, MANIFESTE))?.empreinte;
    if (sert !== neuf.empreinte && (sert !== vieux?.empreinte || !aPrendre.every(f => la.has(ici(f))))) throw new Error('mise à jour à reprendre');
    // la version précédente était validée et chaque fichier remplacé vient d'être vérifié : celle-ci l'est aussi
    const valide = etat?.valide && etat.valide === vieux?.empreinte ? neuf.empreinte : etat?.valide;
    await reserve.put(cle(ECHANGE), json({ de: vieux?.empreinte ?? null, liste: neuf,
      etat: etat && { ...etat, version: neuf.version, empreinte: neuf.empreinte, ...(etat.complet ? { valide, maj: changes.length } : { complet: false }) } }));
  } catch (e) { if (e?.name === 'QuotaExceededError') await videReserve(RESERVE); throw e; }   // appareil plein : la place est rendue
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  const range = [];
  for (const n of [RESERVE, ATTENTE]) try { if (await metEnService(n)) range.push(rangeReserve(n).catch(() => { })); } catch (_) { }   // plus de place : l'ancienne version sert encore, entière ; repris à la prochaine ouverture
  // les demandes d'une page déjà ouverte attendent la fin d'« activate » : deux secondes au plus. Le rangement continue après, ou à
  // la prochaine ouverture ; d'ici là, les fichiers sont servis de la réserve.
  if (range.length) await Promise.race([Promise.all(range), new Promise(r => setTimeout(r, 2000))]);
  service = null; await self.clients.claim();
})()));

let service = null;   // ce qui est en service : empreintes de la liste, et réserves où un fichier peut encore attendre sa place
async function enService() {
  if (service) return service;
  const liste = await lisJson(await caches.open(CACHE), MANIFESTE), s = { liste: empreintes(liste), reserves: [] };
  if (liste) for (const n of [RESERVE, ATTENTE]) if (await caches.has(n)) s.reserves.push(await caches.open(n));
  return liste ? (service = s) : s;
}
/** Le fichier gardé dans l'appareil, celui de la version en service. */
async function garde(f) {
  const s = await enService();
  if (s.liste.has(f)) for (const r of s.reserves) { const x = await r.match(place(f, s.liste.get(f))); if (x) return x; }
  return (await caches.open(CACHE)).match(cle(f));
}
/** Une page s'ouvre : une version toute prête entre en service avant elle, et se range pendant qu'elle se charge. */
async function ouvrePage(e) {
  service = null;
  for (const n of [RESERVE, ATTENTE]) if (await caches.has(n)) { await metEnService(n).catch(() => { }); e.waitUntil(rangeReserve(n).catch(() => { })); }
}

self.addEventListener('message', e => { if (e.data === 'oublie-liste') service = null; });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(base) || /[?&]hl=/.test(req.url)) return;   // ?hl= : téléchargement de la page, direct
  let f = req.url.slice(base.length).split('#')[0].split('?')[0];
  if (f.startsWith('unreal/') || f === 'sw.js') return;
  if (f === '' || req.mode === 'navigate') f = f === '' || !f.includes('.') ? 'index.html' : f;
  if (f === MANIFESTE) {   // la liste : le réseau d'abord (savoir s'il y a du nouveau), sinon celle du cache
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(() => caches.open(CACHE).then(c => c.match(cle(MANIFESTE))).then(r => r || Response.error())));
    return;
  }
  e.respondWith((async () => {
    if (req.mode === 'navigate') await ouvrePage(e).catch(() => { });
    const r = await garde(f);
    if (r) return r;
    try {
      // (v77) demandé au réseau en revalidant, jamais pris tel quel dans le cache HTTP du navigateur : dans les dix
      // minutes suivant une publication, celui-ci pouvait rendre l'ancien fichier, qui restait alors pour de bon dans
      // « cubex-site », mêlé à la nouvelle version. (Une navigation ne se redemande pas avec des options : telle quelle.)
      const n = await (req.mode === 'navigate' ? (f === 'index.html' ? fetch(cle(f), { cache: 'no-cache' }) : fetch(req)) : fetch(req, { cache: 'no-cache' }));
      if (n.ok && n.status === 200 && (await enService()).liste.has(f)) { const c = n.clone(); caches.open(CACHE).then(x => x.put(cle(f), c)).catch(() => { }); }
      return n;
    } catch (err) {
      if (req.mode === 'navigate') { const i = await garde('index.html'); if (i) return i; }
      throw err;
    }
  })());
});
