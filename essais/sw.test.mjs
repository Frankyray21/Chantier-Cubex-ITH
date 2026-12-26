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
  new Function('self', 'caches', 'fetch', 'Response', SOURCE)(self, { open: async () => magasin, has: async nom => nom === 'cubex-site' }, fetch, class { constructor(t) { this.texte = t; } });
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

// ---------- mise à jour (événement « install ») ----------
// Faux navigateur à part : plusieurs caches, vraies réponses (Response de Node), vraies empreintes.
import { createHash } from 'node:crypto';
const h24 = t => createHash('sha256').update(t).digest('hex').slice(0, 24);
const listeDe = (version, contenus) => ({ version, empreinte: 'e' + version, fichiers: Object.entries(contenus).map(([f, t]) => ({ f, o: t.length, h: h24(t) })) });

function fausseMiseAJour({ ancien, nouveau, enCache = Object.keys(ancien), etat = null }) {
  const ecoutes = {}, tous = new Map();
  const S = { demandes: [], coupeApres: Infinity, abime: null, actif: false, version: 78, nouveau, plein: false };
  const magasin = nom => { if (!tous.has(nom)) tous.set(nom, new Map()); const m = tous.get(nom), u = r => (typeof r === 'string' ? r : r.url);
    return { match: async r => m.get(u(r))?.clone(), put: async (r, rep) => { if (S.plein) throw Object.assign(new Error('Quota exceeded.'), { name: 'QuotaExceededError' }); m.set(u(r), rep); }, delete: async r => m.delete(u(r)), keys: async () => [...m.keys()].map(url => ({ url })) }; };
  const caches = { open: async nom => magasin(nom), has: async nom => tous.has(nom), delete: async nom => tous.delete(nom) };
  const site = magasin('cubex-site'), json = o => new Response(JSON.stringify(o));
  for (const f of enCache) site.put(BASE + f, new Response(ancien[f]));
  site.put(BASE + 'hors-ligne.json', json(listeDe(77, ancien)));
  if (etat) site.put(BASE + '__etat-hors-ligne', json(etat));
  const fetch = async url => {
    const f = url.slice(BASE.length).split('?')[0];
    if (f === 'hors-ligne.json') return json(listeDe(S.version, S.nouveau));
    if (S.demandes.length >= S.coupeApres) throw new TypeError('Failed to fetch');
    S.demandes.push(f);
    return f in S.nouveau ? new Response(f === S.abime ? 'vieux reste' : S.nouveau[f]) : new Response('', { status: 404 });
  };
  const self = { location: BASE + 'sw.js', addEventListener: (n, f) => { ecoutes[n] = f; }, skipWaiting: async () => { S.actif = true; }, clients: { claim: async () => { } } };
  new Function('self', 'caches', 'fetch', SOURCE)(self, caches, fetch);
  // le navigateur active le nouveau service worker dès qu'il l'a demandé (skipWaiting) : c'est là que la version entre en service
  const joue = nom => { let p; ecoutes[nom]({ waitUntil(x) { p = x; } }); return p; };
  S.installe = async () => { await joue('install'); if (S.actif) await joue('activate'); };
  S.contenu = async () => { const o = {}; for (const [u, r] of tous.get('cubex-site')) o[u.slice(BASE.length)] = await r.clone().text(); return o; };
  S.caches = () => [...tous.keys()];
  return S;
}
const V77 = { 'index.html': 'page 77', 'js/main.js': 'main 77', 'js/vieux.js': 'vieux', 'modeles/a.glb': 'modèle' };
const V78 = { 'index.html': 'page 78', 'js/main.js': 'main 78', 'js/neuf.js': 'neuf', 'modeles/a.glb': 'modèle' };

test('mise à jour, jeu complet : fichiers changés remplacés, liste à jour, la validation suit', async () => {
  const S = fausseMiseAJour({ ancien: V77, nouveau: V78, etat: { complet: true, valide: 'e77', version: 77 } });
  await S.installe();
  const c = await S.contenu(), etat = JSON.parse(c['__etat-hors-ligne']);
  for (const f in V78) assert.equal(c[f], V78[f]);
  assert.equal('js/vieux.js' in c, false);
  assert.equal(JSON.parse(c['hors-ligne.json']).version, 78);
  assert.deepEqual([etat.complet, etat.valide, etat.version], [true, 'e78', 78]);
  assert.deepEqual(S.demandes.sort(), ['index.html', 'js/main.js', 'js/neuf.js']);   // rien de plus que ce qui change
  assert.deepEqual(S.caches(), ['cubex-site']); assert.equal(S.actif, true);
});

test('mise à jour coupée en route : l\'ancienne version reste entière et en service', async () => {
  for (const etat of [{ complet: true, valide: 'e77', version: 77 }, null]) for (const n of [0, 1, 2]) {
    const S = fausseMiseAJour({ ancien: V77, nouveau: V78, etat }); S.coupeApres = n;
    const avant = await S.contenu();
    await assert.rejects(S.installe());
    assert.deepEqual(await S.contenu(), avant); assert.equal(S.actif, false); assert.equal(S.demandes.length, n);
    S.coupeApres = Infinity; await S.installe();                                  // réseau revenu : elle passe
    assert.equal((await S.contenu())['js/main.js'], 'main 78');
    // ce qui était déjà pris n'est pas redemandé, et la réserve rend sa place une fois la version en service
    assert.deepEqual(S.demandes.sort(), ['index.html', 'js/main.js', 'js/neuf.js']); assert.deepEqual(S.caches(), ['cubex-site']);
  }
});

test('mise à jour coupée, puis une autre publiée : la réserve ne sert que pour les mêmes contenus', async () => {
  const S = fausseMiseAJour({ ancien: V77, nouveau: V78, etat: { complet: true } }); S.coupeApres = 2;   // la page et main.js sont pris
  await assert.rejects(S.installe());
  S.version = 79; S.nouveau = { ...V78, 'index.html': 'page 79' }; S.coupeApres = Infinity; S.demandes.length = 0; await S.installe();
  const c = await S.contenu(); for (const f in S.nouveau) assert.equal(c[f], S.nouveau[f]);
  assert.deepEqual(S.demandes.sort(), ['index.html', 'js/neuf.js']); assert.deepEqual(S.caches(), ['cubex-site']);
});

test('mise à jour, appareil plein : l\'ancienne version reste, la place de la réserve est rendue', async () => {
  const S = fausseMiseAJour({ ancien: V77, nouveau: V78, etat: { complet: true } }), avant = await S.contenu(); S.plein = true;
  await assert.rejects(S.installe(), /Quota/); assert.deepEqual(await S.contenu(), avant); assert.deepEqual(S.caches(), ['cubex-site']);
});

test('mise à jour : un fichier qui n\'est pas celui de la liste l\'arrête, sans rien changer', async () => {
  const S = fausseMiseAJour({ ancien: V77, nouveau: V78, etat: { complet: true } }); S.abime = 'js/main.js';
  const avant = await S.contenu();
  await assert.rejects(S.installe(), /contenu différent/);
  assert.deepEqual(await S.contenu(), avant);
});

test('mise à jour, jeu pas téléchargé au complet : ce que l\'appareil avait est remplacé, pas seulement retiré', async () => {
  const S = fausseMiseAJour({ ancien: { ...V77, 'modeles/b.glb': 'b77' }, nouveau: { ...V78, 'modeles/b.glb': 'b78' }, enCache: Object.keys(V77) });
  await S.installe();
  const c = await S.contenu();
  assert.equal(c['index.html'], 'page 78'); assert.equal(c['js/main.js'], 'main 78'); assert.equal(c['js/neuf.js'], 'neuf');
  assert.equal('modeles/b.glb' in c, false);                                      // jamais demandé : pas téléchargé d'office
});

// La page et le code (moins de 4 Mo) : sans eux, une deuxième visite sans réseau tombait sur la page d'erreur du navigateur.
test('les deux copies du code qui met une version en service sont identiques (sw.js et js/hors-ligne.js)', () => {
  const bloc = f => /\/\/ -+ mettre une version en service[\s\S]*\(fin du texte commun\) -+\n/.exec(readFileSync(new URL('../' + f, import.meta.url), 'utf8'))?.[0];
  assert.ok(bloc('sw.js').length > 2000); assert.equal(bloc('sw.js'), bloc('js/hors-ligne.js'));
});

test('première installation : la page et le code sont gardés, aucun modèle n\'est téléchargé d\'office', async () => {
  const S = fausseMiseAJour({ ancien: V77, nouveau: V78, enCache: [] });
  await S.installe(); assert.deepEqual(S.demandes.sort(), ['index.html', 'js/main.js', 'js/neuf.js']);
  const c = await S.contenu(); assert.deepEqual(Object.keys(c).sort(), ['hors-ligne.json', 'index.html', 'js/main.js', 'js/neuf.js']);
  assert.equal(c['index.html'], 'page 78'); assert.equal(S.actif, true);
});

test('première installation, réseau qui lâche ou fichier douteux : elle se fait quand même, sans fichier faux', async () => {
  const S = fausseMiseAJour({ ancien: V77, nouveau: V78, enCache: [] }); S.coupeApres = 1;
  await S.installe(); assert.equal(S.actif, true); assert.equal(JSON.parse((await S.contenu())['hors-ligne.json']).version, 78);
  const T = fausseMiseAJour({ ancien: V77, nouveau: V78, enCache: [] }); T.abime = 'js/main.js';
  await T.installe(); assert.equal('js/main.js' in await T.contenu(), false); assert.equal((await T.contenu())['index.html'], 'page 78');
});
