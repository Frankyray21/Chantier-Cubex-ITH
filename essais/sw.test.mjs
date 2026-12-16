// Essais du service worker (sw.js), joué dans un faux navigateur : ce qu'il rend quand un fichier du jeu n'est pas
// encore dans le cache « cubex-site ». (v77) Un fichier manquant est demandé au réseau en revalidant (cache: 'no-cache'),
// pour ne jamais ranger dans « cubex-site » un vieux fichier resté dans le cache HTTP après une publication.
//   node --test essais/sw.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SOURCE = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const BASE = 'https://jeu.test/Chantier/';

function fauxServiceWorker({ liste = ['index.html', 'js/main.js', 'modeles/cubex.glb'], enCache = {} } = {}) {
  const ecoutes = {}, cache = new Map(Object.entries(enCache).map(([f, t]) => [BASE + f, t])), reseau = [];
  cache.set(BASE + 'hors-ligne.json', JSON.stringify({ version: 77, empreinte: 'e', fichiers: liste.map(f => ({ f, h: 'h-' + f })) }));
  const reponse = (texte, ok = true) => ({ ok, status: ok ? 200 : 404, texte, clone() { return reponse(texte, ok); }, json: async () => JSON.parse(texte) });
  const magasin = {
    match: async url => (cache.has(url) ? reponse(cache.get(url)) : undefined),
    put: async (url, r) => { cache.set(url, r.texte); }, delete: async url => cache.delete(url), keys: async () => [...cache.keys()].map(url => ({ url })),
  };
  const self = { location: BASE + 'sw.js', addEventListener: (n, f) => { ecoutes[n] = f; }, skipWaiting: async () => { }, clients: { claim: async () => { } } };
  const etat = { horsReseau: false, contenu: f => 'réseau:' + f };
  const fetch = async (cible, options) => {
    const url = typeof cible === 'string' ? cible : cible.url;
    reseau.push({ url: url.slice(BASE.length), options: options || null, telle: typeof cible !== 'string' });
    if (typeof cible !== 'string' && cible.mode === 'navigate' && options) throw new TypeError('une navigation ne se redemande pas avec des options');
    if (etat.horsReseau) throw new TypeError('Failed to fetch');
    return reponse(etat.contenu(url.slice(BASE.length).split('?')[0]));
  };
  new Function('self', 'caches', 'fetch', 'Response', SOURCE)(self, { open: async () => magasin }, fetch, class { constructor(t) { this.texte = t; } });
  // demande d'une page : rend la réponse du service worker, ou null s'il laisse passer la demande
  const demande = async (chemin, mode = 'cors', method = 'GET') => {
    let rendu = null;
    ecoutes.fetch({ request: { url: /^https?:/.test(chemin) ? chemin : BASE + chemin, method, mode }, respondWith(p) { rendu = p; } });
    return rendu ? { reponse: await rendu.catch(e => e) } : null;
  };
  return { demande, cache, reseau, etat };
}
const tour = () => new Promise(r => setTimeout(r, 2));

test('fichier absent du cache : demandé au réseau en revalidant, puis rangé', async () => {
  const S = fauxServiceWorker();
  const r = await S.demande('js/main.js');
  assert.equal(r.reponse.texte, 'réseau:js/main.js');
  assert.deepEqual(S.reseau, [{ url: 'js/main.js', options: { cache: 'no-cache' }, telle: true }]);
  await tour();
  assert.equal(S.cache.get(BASE + 'js/main.js'), 'réseau:js/main.js');
  // la fois suivante : servi par le cache, sans réseau
  const r2 = await S.demande('js/main.js?v=2');
  assert.equal(r2.reponse.texte, 'réseau:js/main.js'); assert.equal(S.reseau.length, 1);
});

test('fichier déjà dans le cache : servi tel quel, sans réseau', async () => {
  const S = fauxServiceWorker({ enCache: { 'modeles/cubex.glb': 'gardé' } });
  assert.equal((await S.demande('modeles/cubex.glb')).reponse.texte, 'gardé');
  assert.equal(S.reseau.length, 0);
});

test('fichier hors de la liste du jeu : rendu, pas rangé', async () => {
  const S = fauxServiceWorker();
  assert.equal((await S.demande('autre/page.css')).reponse.texte, 'réseau:autre/page.css');
  assert.deepEqual(S.reseau[0].options, { cache: 'no-cache' });
  await tour(); assert.equal(S.cache.has(BASE + 'autre/page.css'), false);
});

test('ouverture du jeu : la page est demandée en revalidant ; une autre navigation part telle quelle', async () => {
  const S = fauxServiceWorker();
  assert.equal((await S.demande('', 'navigate')).reponse.texte, 'réseau:index.html');
  assert.deepEqual(S.reseau[0], { url: 'index.html', options: { cache: 'no-cache' }, telle: false });
  await tour(); assert.equal(S.cache.get(BASE + 'index.html'), 'réseau:index.html');
  assert.equal((await S.demande('?qualite=haute', 'navigate')).reponse.texte, 'réseau:index.html'); assert.equal(S.reseau.length, 1);
  const r = await S.demande('notes/lisezmoi.html', 'navigate');
  assert.equal(r.reponse.texte, 'réseau:notes/lisezmoi.html');
  assert.deepEqual(S.reseau[1], { url: 'notes/lisezmoi.html', options: null, telle: true });
});

test('hors réseau : la page du cache répond aux navigations ; un fichier absent échoue', async () => {
  const S = fauxServiceWorker({ enCache: { 'index.html': 'page gardée' } });
  S.etat.horsReseau = true;
  assert.equal((await S.demande('', 'navigate')).reponse.texte, 'page gardée');
  assert.equal((await S.demande('dossier/', 'navigate')).reponse.texte, 'page gardée');
  assert.ok((await S.demande('js/main.js')).reponse instanceof TypeError);
});

test('la liste des fichiers : le réseau d\'abord, sans cache ; hors réseau, celle du cache', async () => {
  const S = fauxServiceWorker();
  S.etat.contenu = () => '{"version":78}';
  assert.equal((await S.demande('hors-ligne.json')).reponse.texte, '{"version":78}');
  assert.deepEqual(S.reseau[0].options, { cache: 'no-store' });
  S.etat.horsReseau = true;
  assert.match((await S.demande('hors-ligne.json')).reponse.texte, /"version":77/);
});

test('demandes laissées au navigateur : téléchargement direct (?hl=), version Unreal, sw.js, autres sites, envois', async () => {
  const S = fauxServiceWorker();
  assert.equal(await S.demande('js/main.js?hl=abc'), null);
  assert.equal(await S.demande('unreal/index.html'), null);
  assert.equal(await S.demande('sw.js'), null);
  assert.equal(await S.demande('https://ailleurs.test/js/main.js'), null);
  assert.equal(await S.demande('js/main.js', 'cors', 'POST'), null);
  assert.equal(S.reseau.length, 0);
});
