// sw.js (v60) : jeu hors ligne. Sert les fichiers du jeu depuis le cache « cubex-site » (sous terre, sans réseau).
// La liste des fichiers et leurs empreintes viennent de hors-ligne.json (outils/manifeste-hors-ligne.mjs).
// - Tout fichier du jeu chargé en ligne est gardé dans le cache.
// - Le bouton « Hors ligne » de l'accueil (js/hors-ligne.js) télécharge tout le reste et valide chaque fichier.
// - Nouvelle version publiée : seuls les fichiers dont l'empreinte a changé sont retirés du cache, et retéléchargés
//   tout de suite si le jeu avait été téléchargé au complet. Hors réseau, l'ancienne version reste en service.
// La version Unreal (unreal/) a son propre service worker : on n'y touche pas.
const EMPREINTE = '77-8fcba958adf939b8';   // écrite par outils/manifeste-hors-ligne.mjs : change à chaque contenu publié
const CACHE = 'cubex-site';
const MANIFESTE = 'hors-ligne.json';
const ETAT = '__etat-hors-ligne';          // { complet, version, empreinte } : écrit par la page après un téléchargement complet
const base = new URL('./', self.location).href;
const cle = chemin => base + chemin;

async function lisJson(cache, chemin) { const r = await cache.match(cle(chemin)); return r ? r.json().catch(() => null) : null; }

self.addEventListener('install', e => e.waitUntil((async () => {
  const neuf = await fetch(cle(MANIFESTE), { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const cache = await caches.open(CACHE);
  const vieux = await lisJson(cache, MANIFESTE), etat = await lisJson(cache, ETAT);
  const avant = new Map((vieux?.fichiers || []).map(x => [x.f, x.h]));
  const apres = new Map(neuf.fichiers.map(x => [x.f, x.h]));
  // fichiers retirés ou changés : sortis du cache (la nouvelle version les rechargera)
  const changes = [];
  for (const r of await cache.keys()) {
    const f = r.url.startsWith(base) ? r.url.slice(base.length).split('?')[0] : null;
    if (!f || f === MANIFESTE || f === ETAT) continue;
    if (!apres.has(f) || avant.get(f) !== apres.get(f)) await cache.delete(r);
  }
  for (const [f, h] of apres) if (avant.get(f) !== h) changes.push(f);
  // jeu téléchargé au complet : les fichiers changés sont retéléchargés maintenant (le jeu reste complet hors ligne)
  if (etat?.complet) {
    let i = 0;
    const suivant = async () => {
      while (i < changes.length) {
        const f = changes[i++];
        const r = await fetch(cle(f), { cache: 'no-store' });
        if (!r.ok) throw new Error(f + ' : ' + r.status);
        await cache.put(cle(f), r);
      }
    };
    await Promise.all([suivant(), suivant(), suivant(), suivant()]);
    await cache.put(cle(ETAT), new Response(JSON.stringify({ ...etat, version: neuf.version, empreinte: neuf.empreinte, maj: changes.length })));
  } else if (etat) await cache.put(cle(ETAT), new Response(JSON.stringify({ ...etat, complet: false })));
  await cache.put(cle(MANIFESTE), new Response(JSON.stringify(neuf), { headers: { 'Content-Type': 'application/json' } }));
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
