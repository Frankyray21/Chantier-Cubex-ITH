// sw.js (v60) : jeu hors ligne. Sert les fichiers du jeu depuis le cache « cubex-site » (sous terre, sans réseau).
// La liste des fichiers et leurs empreintes viennent de hors-ligne.json (outils/manifeste-hors-ligne.mjs).
// - Tout fichier du jeu chargé en ligne est gardé dans le cache ; la page et le code le sont dès la première visite.
// - Le bouton « Hors ligne » de l'accueil (js/hors-ligne.js) télécharge tout le reste et valide chaque fichier.
// - Nouvelle version publiée : seuls les fichiers dont l'empreinte a changé sont remplacés dans le cache, tous d'un coup
//   une fois téléchargés et vérifiés. Hors réseau ou réseau coupé en route, l'ancienne version reste en service, entière.
// La version Unreal (unreal/) a son propre service worker : on n'y touche pas.
const EMPREINTE = '80-f23576ab2744ed4e';   // écrite par outils/manifeste-hors-ligne.mjs : change à chaque contenu publié
const CACHE = 'cubex-site';
const MANIFESTE = 'hors-ligne.json';
const ETAT = '__etat-hors-ligne';          // { complet, version, empreinte } : écrit par la page après un téléchargement complet
const base = new URL('./', self.location).href;
const cle = chemin => base + chemin;

async function lisJson(cache, chemin) { const r = await cache.match(cle(chemin)); return r ? r.json().catch(() => null) : null; }

const RESERVE = 'cubex-site-maj';         // fichiers d'une mise à jour en cours de téléchargement, pas encore en service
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

// Mise à jour en deux temps. 1) Tout ce qu'il faut est téléchargé à part (RESERVE) et vérifié ; « cubex-site » n'est pas
// touché : si le réseau lâche en route (on descend sous terre), l'ancienne version reste entière et marche encore.
// 2) Une fois tout là, sans plus rien demander au réseau, les fichiers changés sont remplacés et la liste en dernier.
// (Avant, les fichiers changés étaient retirés d'abord : une coupure pendant le téléchargement laissait le jeu troué.)
self.addEventListener('install', e => e.waitUntil((async () => {
  const neuf = await fetch(cle(MANIFESTE), { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const cache = await caches.open(CACHE);
  const vieux = await lisJson(cache, MANIFESTE), etat = await lisJson(cache, ETAT);
  const avant = new Map((vieux?.fichiers || []).map(x => [x.f, x.h]));
  const apres = new Map(neuf.fichiers.map(x => [x.f, x.h]));
  const cheminDe = r => { const f = r.url.startsWith(base) ? r.url.slice(base.length).split('?')[0] : null; return !f || f === MANIFESTE || f === ETAT ? null : f; };
  const changes = [...apres].filter(([f, h]) => avant.get(f) !== h).map(([f]) => f);
  const present = new Set((await cache.keys()).map(cheminDe));
  // jeu téléchargé au complet : tous les fichiers changés. Sinon, ceux que l'appareil avait déjà et ceux qui viennent
  // d'être ajoutés au jeu : ce qui marchait sans réseau grâce aux visites passées marche encore après la mise à jour.
  const aPrendre = changes.filter(f => etat?.complet || present.has(f) || (!avant.has(f) && present.has('index.html')));
  // La page et le code (3,5 Mo sur 92) sont toujours gardés, dès la première visite : sans réseau, le jeu s'ouvre et dit ce
  // qu'il lui manque. Rien n'était gardé à cette première visite (le service worker arrive après la page), et la suivante,
  // sous terre, tombait sur la page d'erreur du navigateur. La page vient de les charger : ils sont repris du cache du
  // navigateur s'ils y sont (empreinte vérifiée), du réseau sinon. S'ils n'arrivent pas, l'installation se fait quand même.
  const coeur = [...apres.keys()].filter(f => /^(index\.html$|js\/|vendor\/|donnees\/)/.test(f) && !present.has(f) && !aPrendre.includes(f));
  // Réseau coupé en route : les fichiers déjà pris et vérifiés restent dans la réserve, l'essai suivant ne redemande que le
  // reste (une grosse mise à jour coupée repartait de zéro à chaque fois). Rangés à leur empreinte, donc jamais confondus
  // avec ceux d'une autre version ; ceux qui ne servent plus sont jetés.
  const reserve = await caches.open(RESERVE), place = f => cle(f) + '?hl=' + apres.get(f), utiles = new Set(aPrendre.map(place)), pretes = new Set();
  for (const r of await reserve.keys()) { if (utiles.has(r.url)) pretes.add(r.url); else await reserve.delete(r); }
  try {
    let i = 0;
    const suivant = async () => {
      while (i < aPrendre.length) {
        const f = aPrendre[i++];
        if (!pretes.has(place(f))) await reserve.put(place(f), await prend(f, apres.get(f)));
      }
    };
    // les quatre files vont au bout avant d'abandonner : ce qui est en train d'arriver est gardé
    const rate = (await Promise.allSettled([suivant(), suivant(), suivant(), suivant()])).find(x => x.status === 'rejected');
    if (rate) throw rate.reason;
    // fichiers retirés ou changés : sortis du cache, sauf ceux qu'on remplace juste après
    const pris = new Set(aPrendre);
    for (const r of await cache.keys()) {
      const f = cheminDe(r);
      if (f && !pris.has(f) && (!apres.has(f) || avant.get(f) !== apres.get(f))) await cache.delete(r);
    }
    for (const f of aPrendre) await cache.put(cle(f), await reserve.match(place(f)));
  } catch (e) { if (e?.name === 'QuotaExceededError') await caches.delete(RESERVE); throw e; }   // appareil plein : la place est rendue
  await caches.delete(RESERVE);
  if (etat?.complet) {
    // la version précédente était validée et chaque fichier remplacé vient d'être vérifié : celle-ci l'est aussi
    const valide = etat.valide && etat.valide === vieux?.empreinte ? neuf.empreinte : etat.valide;
    await cache.put(cle(ETAT), new Response(JSON.stringify({ ...etat, valide, version: neuf.version, empreinte: neuf.empreinte, maj: changes.length })));
  } else if (etat) await cache.put(cle(ETAT), new Response(JSON.stringify({ ...etat, complet: false })));
  await cache.put(cle(MANIFESTE), new Response(JSON.stringify(neuf), { headers: { 'Content-Type': 'application/json' } }));
  await Promise.all(coeur.map(f => prend(f, apres.get(f), cle(f), 'force-cache').catch(() => prend(f, apres.get(f))).then(r => cache.put(cle(f), r)).catch(() => { })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

let liste = null;   // fichiers du manifeste (chemins), pour ne garder en cache que ceux du jeu
async function fichiersDuJeu() {
  if (liste) return liste;
  const m = await lisJson(await caches.open(CACHE), MANIFESTE);
  if (m) liste = new Set(m.fichiers.map(x => x.f));
  return liste || new Set();
}

self.addEventListener('message', e => { if (e.data === 'oublie-liste') liste = null; });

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
    const cache = await caches.open(CACHE);
    const r = await cache.match(cle(f));
    if (r) return r;
    try {
      // (v77) demandé au réseau en revalidant, jamais pris tel quel dans le cache HTTP du navigateur : dans les dix
      // minutes suivant une publication, celui-ci pouvait rendre l'ancien fichier, qui restait alors pour de bon dans
      // « cubex-site », mêlé à la nouvelle version. (Une navigation ne se redemande pas avec des options : telle quelle.)
      const n = await (req.mode === 'navigate' ? (f === 'index.html' ? fetch(cle(f), { cache: 'no-cache' }) : fetch(req)) : fetch(req, { cache: 'no-cache' }));
      if (n.ok && n.status === 200 && (await fichiersDuJeu()).has(f)) cache.put(cle(f), n.clone()).catch(() => { });
      return n;
    } catch (err) {
      if (req.mode === 'navigate') { const i = await cache.match(cle('index.html')); if (i) return i; }
      throw err;
    }
  })());
});
