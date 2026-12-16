// Essais de la garde de la réserve des calculs (js/reserve-garde.js) : empreinte du code d'après la liste des fichiers,
// règles de confirmation d'une séance (verdictSeance), et le parcours complet dans un faux navigateur (service worker,
// cache « cubex-site », liste des chargements, IndexedDB de essais/fausse-idb.mjs) : une séance saine garde ses
// résultats, une séance prise dans une mise à jour n'en laisse aucun.
//   node --test essais/reserve-garde.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { estCode, empreinteCode, verdictSeance, releveSeance, repareCode, ouvreCalculs, clotCalculs, ligneCalculs } from '../js/reserve-garde.js';
import { fausseIDB } from './fausse-idb.mjs';

const h24 = t => createHash('sha256').update(t).digest('hex').slice(0, 24);
const BASE = 'https://jeu.test/Chantier/';
const SOURCES = { 'index.html': '<html>77</html>', 'js/main.js': 'import "./scene.js"', 'js/scene.js': 'export const a = 1', 'js/p3d/viewer/usure.js': 'export const u = 2', 'js/reserve-garde.js': 'export const garde = 1',
  'vendor/three.module.min.js': 'export const three = 169', 'vendor/basis/basis_transcoder.wasm': '\u0000asm', 'modeles/cubex.glb': 'glTF', 'donnees/boyaux_mat.json': '{}' };
const listeDe = (sources, version = 77) => {
  const fichiers = Object.keys(sources).sort().map(f => ({ f, o: sources[f].length, h: h24(sources[f]) }));
  return { version, empreinte: h24(fichiers.map(x => x.f + ':' + x.h).join('\n')).slice(0, 16), octets: 1, nombre: fichiers.length, fichiers };
};

// ---------------------------------------------------------------------------------------------------------- empreinte
test('fichiers de code : js/ et vendor/ seulement', () => {
  for (const f of ['js/main.js', 'js/p3d/viewer/usure.js', 'vendor/three.module.min.js', 'vendor/basis/basis_transcoder.wasm']) assert.equal(estCode(f), true, f);
  for (const f of ['index.html', 'modeles/js/x.glb', 'donnees/a.json', 'sw.js', 'xjs/a.js', '', null, undefined, 5]) assert.equal(estCode(f), false, String(f));
});

test('empreinte du code : change avec tout fichier de code, pas avec le reste ni avec l\'ordre', () => {
  const m = listeDe(SOURCES), e = empreinteCode(m);
  assert.match(e, /^[0-9a-z]+-[0-9a-f]{16}$/); assert.equal(e.includes('|'), false);
  assert.equal(e.split('-')[0], '6', 'six fichiers de code');
  assert.equal(empreinteCode({ ...m, fichiers: m.fichiers.slice().reverse() }), e);
  assert.equal(empreinteCode(listeDe({ ...SOURCES, 'index.html': 'autre', 'modeles/cubex.glb': 'autre', 'donnees/n.json': '1' }, 78)), e, 'données, modèles et page : sans effet');
  const vues = new Set([e]);
  for (const f of Object.keys(SOURCES).filter(estCode)) vues.add(empreinteCode(listeDe({ ...SOURCES, [f]: SOURCES[f] + ' ' })));
  vues.add(empreinteCode(listeDe({ ...SOURCES, 'js/neuf.js': 'x' })));
  const sans = { ...SOURCES }; delete sans['js/scene.js']; vues.add(empreinteCode(listeDe(sans)));
  const renomme = { ...sans, 'js/scene2.js': SOURCES['js/scene.js'] }; vues.add(empreinteCode(listeDe(renomme)));
  assert.equal(vues.size, 1 + 6 + 3);
  for (const rien of [null, undefined, {}, { fichiers: [] }, { fichiers: 'x' }, { fichiers: [{ f: 'index.html', h: 'a' }] }, { fichiers: [{ f: 'js/a.js' }, null] }]) assert.equal(empreinteCode(rien), null);
});

// ------------------------------------------------------------------------------------------------------------ verdict
const sain = () => ({ mode: 'sw', depart: { releve: true, controle: true, change: false, maj: false, plein: false }, maintenant: { meme: true, attente: false, actif: true },
  liste: { depart: 'e1', maintenant: 'e1' }, charges: ['js/reserve-garde.js', 'js/a.js', 'vendor/b.js'],
  fichiers: [{ f: 'js/a.js', h: 'h1', lu: 'h1' }, { f: 'vendor/b.js', h: 'h2', lu: 'h2' }, { f: 'js/reserve-garde.js', h: 'h0', lu: 'h0' }, { f: 'vendor/LICENSE', h: 'h3', lu: null }] });

test('verdict : une séance saine est confirmée', () => {
  assert.deepEqual(verdictSeance(sain()), { ok: true, raison: 'code conforme à la liste' });
  const apk = { ...sain(), mode: 'apk', maintenant: null, liste: null, depart: { releve: true, controle: false, change: false, maj: false, plein: false } };
  assert.equal(verdictSeance(apk).ok, false, 'dans l\'appli, tous les fichiers de la liste sont là');
  apk.fichiers[3].lu = 'h3';
  assert.equal(verdictSeance(apk).ok, true);
  assert.equal(verdictSeance({ ...apk, charges: [] }).ok, true, 'l\'appli ne dépend pas de la liste des chargements');
  // sous le service worker, un fichier de la liste que la page n'a pas chargé peut manquer au cache
  const f = sain(); f.fichiers[1].lu = null; f.charges = ['js/reserve-garde.js', 'js/a.js'];
  assert.equal(verdictSeance(f).ok, true);
});

test('verdict : chaque règle, une à une', () => {
  const cas = [
    [f => { f.mode = 'aucun'; }, /hors service worker/],
    [f => { f.depart.releve = false; }, /relevé de départ/],
    [f => { f.depart = null; }, /relevé de départ/],
    [f => { f.depart.plein = true; }, /chargements incomplète/],
    [f => { f.depart.controle = false; }, /non servie par le service worker/],
    [f => { f.depart.change = true; }, /service worker changé/],
    [f => { f.maintenant.meme = false; }, /service worker changé/],
    [f => { f.maintenant = null; }, /service worker changé/],
    [f => { f.depart.maj = true; }, /mise à jour/],
    [f => { f.maintenant.attente = true; }, /mise à jour/],
    [f => { f.maintenant.actif = false; }, /hors service/],
    [f => { f.liste.maintenant = 'e2'; }, /liste des fichiers changée/],
    [f => { f.liste.depart = null; f.liste.maintenant = null; }, /liste des fichiers changée/],
    [f => { f.liste = null; }, /liste des fichiers changée/],
    [f => { f.fichiers = []; }, /aucun fichier de code/],
    [f => { f.fichiers = null; }, /aucun fichier de code/],
    [f => { f.fichiers[1].lu = null; }, /absent : vendor\/b\.js/],
    [f => { f.fichiers[3].lu = null; f.charges.push('vendor/LICENSE'); }, /absent : vendor\/LICENSE/],
    [f => { f.fichiers[0].lu = 'h9'; }, /différent de la liste : js\/a\.js/],
    [f => { f.fichiers[3].lu = 'h9'; }, /différent de la liste : vendor\/LICENSE/],   // même jamais chargé
    [f => { f.fichiers[0].lu = 'illisible'; }, /illisible : js\/a\.js/],
    [f => { f.charges.push('js/inconnu.js'); }, /hors liste : js\/inconnu\.js/],
    [f => { f.charges = []; }, /chargements incomplète/],
    [f => { f.charges = ['js/a.js', 'vendor/b.js']; }, /chargements incomplète/],
    [f => { f.charges = null; }, /chargements incomplète/],
  ];
  for (const [abime, raison] of cas) {
    const f = sain(); abime(f);
    const v = verdictSeance(f);
    assert.equal(v.ok, false, String(raison)); assert.match(v.raison, raison);
  }
  assert.equal(verdictSeance(null).ok, false); assert.equal(verdictSeance(undefined).ok, false);
  // appli Android : pas de service worker à vérifier, mais les fichiers et la liste des chargements, si
  const apk = () => { const f = { ...sain(), mode: 'apk', maintenant: null, liste: null }; f.fichiers[3].lu = 'h3'; return f; };
  assert.equal(verdictSeance(apk()).ok, true);
  for (const abime of [f => { f.fichiers[0].lu = 'x'; }, f => { f.fichiers[0].lu = null; }, f => { f.fichiers[3].lu = null; }, f => { f.charges = ['vendor/z.js']; }, f => { f.depart.plein = true; }, f => { f.depart.releve = false; }]) {
    const f = apk(); abime(f); assert.equal(verdictSeance(f).ok, false);
  }
});

// --------------------------------------------------------------------------------------------------- faux navigateur
function fauxNavigateur({ sources = SOURCES, controle = true, idb = fausseIDB(), apk = false } = {}) {
  const liste = listeDe(sources), cache = new Map(), journal = { lusCache: [], reseau: [], ranges: [], pauses: [] };
  const reponse = texte => ({ ok: true, status: 200, headers: { get: n => (n === 'Content-Type' ? env.type : null) }, json: async () => JSON.parse(texte), arrayBuffer: async () => new TextEncoder().encode(texte).buffer });
  class Reponse { constructor(corps, o) { this.texte = new TextDecoder().decode(corps); this.type = o?.headers?.['Content-Type']; } }
  if (!apk) { for (const [f, t] of Object.entries(sources)) cache.set(BASE + f, t); cache.set(BASE + 'hors-ligne.json', JSON.stringify(liste)); }
  const ctrl = { scriptURL: BASE + 'sw.js', state: 'activated' }, reg = { installing: null, waiting: null, active: ctrl };
  const env = {
    location: { href: BASE + 'index.html?qualite=haute#x' }, crypto: globalThis.crypto, indexedDB: idb,
    navigator: { serviceWorker: apk ? undefined : { controller: controle ? ctrl : null, getRegistration: async () => reg } },
    caches: apk ? undefined : { open: async nom => { assert.equal(nom, 'cubex-site'); return {
      match: async url => {
        const f = url.slice(BASE.length), r = cache.has(url) ? reponse(cache.get(url)) : undefined;
        journal.lusCache.push(f); env.apresLecture?.(f, !!r);   // apresLecture : ce qui arrive pendant la vérification
        return r;
      },
      put: async (url, r) => { assert.ok(r instanceof Reponse); journal.ranges.push([url.slice(BASE.length), r.type]); cache.set(url, r.texte); } }; } },
    Response: Reponse, type: 'text/javascript',
    setTimeout: (f, ms) => { journal.pauses.push(ms); return setTimeout(f, ms); },
    performance: { getEntriesByType: t => (t === 'resource' ? env.charges.map(name => ({ name })) : []) },
    fetch: async (url, o) => {
      journal.reseau.push([url, o?.cache]);
      if (env.panneReseau) throw new TypeError('Failed to fetch');
      const f = (url.startsWith(BASE) ? url.slice(BASE.length) : url).split('?')[0];
      const t = f === 'hors-ligne.json' ? JSON.stringify(liste) : env.reseau[f];
      return t === undefined ? { ok: false, status: 404, headers: { get: () => 'text/html' } } : reponse(t);
    },
    __depart: { c: apk ? null : (controle ? ctrl : null), change: false, maj: false, plein: false, reg },
    charges: [BASE + 'js/main.js', BASE + 'js/scene.js?v=3', BASE + 'js/reserve-garde.js', BASE + 'vendor/three.module.min.js#x', BASE + 'modeles/cubex.glb', 'https://ailleurs.test/police.woff2', 'https://ailleurs.test/js/', BASE + 'donnees/boyaux_mat.json', BASE + 'index.html'],
    reseau: { ...sources },
  };
  return { env, cache, liste, journal, ctrl, reg, idb };
}
const U = n => new Uint16Array(n).fill(7);
const options = { delai: 300, attente: 100, attenteCache: 30 };

test('séance saine sous service worker : écrit, confirme ; le lancement suivant relit sans rien vérifier', async () => {
  const N = fauxNavigateur();
  const o = await ouvreCalculs({ env: N.env, ...options });
  assert.ok(o); assert.equal(o.mode, 'sw'); assert.equal(o.ecrit, true); assert.equal(o.reserve.code, empreinteCode(N.liste));
  assert.deepEqual(N.journal.lusCache, ['hors-ligne.json'], 'la liste vient du cache du service worker');
  assert.equal(N.journal.reseau.length, 0, 'pas du réseau');
  const k = o.reserve.cle('usure', [1]);
  assert.equal(await o.reserve.lis([k]), 0); assert.equal(o.reserve.prend(k), undefined);
  assert.equal(o.reserve.note(k, U(50)), true);
  const fin = await clotCalculs(o);
  assert.equal(fin.confirmee, true); assert.equal(fin.raison, 'code conforme à la liste'); assert.equal(fin.bilan.confirmee, true); assert.equal(fin.menage.restent, 1);
  // la vérification a relu la liste et chacun des six fichiers de code, dans le cache seulement
  assert.deepEqual(N.journal.lusCache.slice(1).sort(), ['hors-ligne.json', ...Object.keys(SOURCES).filter(estCode)].sort());
  assert.equal(N.journal.reseau.length, 0); assert.deepEqual(N.journal.pauses, [], 'rien à attendre');
  o.reserve.ferme();
  // lancement suivant : tout est relu, rien n'est écrit, rien n'est vérifié
  const N2 = fauxNavigateur({ idb: N.idb }), o2 = await ouvreCalculs({ env: N2.env, ...options });
  assert.equal(await o2.reserve.lis([k]), 1); assert.deepEqual(o2.reserve.prend(k), U(50));
  const fin2 = await clotCalculs(o2);
  assert.equal(fin2.confirmee, false); assert.equal(fin2.raison, 'rien de nouveau à garder'); assert.equal(fin2.bilan.trouves, 1);
  assert.deepEqual(N2.journal.lusCache, ['hors-ligne.json'], 'aucun fichier relu');
  o2.reserve.ferme();
});

// une séance qui a écrit, puis qu'un fait disqualifie : rien ne doit rester pour le lancement suivant
async function seanceDisqualifiee(abime, raison, { avant = null } = {}) {
  const N = fauxNavigateur();
  if (avant) avant(N);
  const o = await ouvreCalculs({ env: N.env, ...options });
  assert.ok(o, 'réserve ouverte'); assert.equal(o.ecrit, true);
  const k = o.reserve.cle('usure', [1]);
  assert.equal(o.reserve.note(k, U(50)), true);
  await abime(N, o);
  const fin = await clotCalculs(o);
  assert.equal(fin.confirmee, false); assert.match(fin.raison, raison); assert.equal(fin.bilan.abandonnee, true);
  o.reserve.ferme();
  assert.equal(N.idb.magasin('valeurs').size, 0, 'rien ne reste'); assert.equal(N.idb.magasin('fiches').size, 0); assert.equal(N.idb.magasin('seances').size, 0);
  const N2 = fauxNavigateur({ idb: N.idb }), o2 = await ouvreCalculs({ env: N2.env, ...options });
  assert.equal(await o2.reserve.lis([k]), 0); assert.equal(o2.reserve.prend(k), undefined);
  o2.reserve.ferme();
}

test('mise à jour pendant le chargement : le service worker change, rien n\'est gardé', async () => {
  await seanceDisqualifiee(N => { N.env.__depart.change = true; }, /service worker changé/);
  await seanceDisqualifiee(N => { N.env.navigator.serviceWorker.controller = { scriptURL: BASE + 'sw.js', state: 'activated' }; }, /service worker changé/);
});
test('mise à jour pendant le chargement : une version s\'installe ou attend, rien n\'est gardé', async () => {
  await seanceDisqualifiee(N => { N.env.__depart.maj = true; }, /mise à jour/);
  await seanceDisqualifiee(N => { N.reg.installing = {}; }, /mise à jour/);
  await seanceDisqualifiee(N => { N.reg.waiting = {}; }, /mise à jour/);
  await seanceDisqualifiee(N => { N.env.navigator.serviceWorker.getRegistration = async () => undefined; }, /mise à jour/);
  await seanceDisqualifiee(N => { N.env.navigator.serviceWorker.getRegistration = async () => { throw new Error('x'); }; }, /mise à jour/);
  await seanceDisqualifiee(N => { N.reg.active = { scriptURL: BASE + 'sw.js', state: 'activated' }; }, /hors service/);
});
test('fichier de code du cache différent de la liste, ou absent : rien n\'est gardé', async () => {
  // un vieux fichier resté dans le cache (cas de la v60 à la v76 : rechargé depuis le cache HTTP pendant une mise à jour)
  await seanceDisqualifiee(() => { }, /différent de la liste : js\/scene\.js/, { avant: N => { N.cache.set(BASE + 'js/scene.js', 'export const a = 0   // version 76'); } });
  await seanceDisqualifiee(N => { N.cache.set(BASE + 'vendor/three.module.min.js', 'autre'); }, /différent de la liste : vendor\/three/);
  // un fichier que la page a chargé doit être dans le cache : sinon rien ne dit ce qu'elle a reçu
  await seanceDisqualifiee(N => { N.cache.delete(BASE + 'js/scene.js'); }, /absent : js\/scene\.js/);
  await seanceDisqualifiee(N => { N.cache.delete(BASE + 'js/p3d/viewer/usure.js'); N.env.charges.push(BASE + 'js/p3d/viewer/usure.js'); }, /absent : js\/p3d\/viewer\/usure\.js/);
  // la liste des chargements ne cite même pas le fichier de la garde : elle ne prouve rien
  await seanceDisqualifiee(N => { N.env.charges = N.env.charges.filter(u => !u.includes('reserve-garde')); }, /chargements incomplète/);
  await seanceDisqualifiee(N => { N.env.performance = {}; }, /chargements incomplète/);
});

test('fichier de la liste jamais chargé (licence, effets de l\'ordinateur) : il peut manquer au cache, la séance est confirmée', async () => {
  const N = fauxNavigateur();
  N.cache.delete(BASE + 'js/p3d/viewer/usure.js'); N.cache.delete(BASE + 'vendor/basis/basis_transcoder.wasm');
  const o = await ouvreCalculs({ env: N.env, ...options }), k = o.reserve.cle('usure', [1]);
  assert.equal(o.reserve.note(k, U(50)), true);
  const fin = await clotCalculs(o);
  assert.equal(fin.confirmee, true); assert.equal(fin.raison, 'code conforme à la liste'); assert.equal(fin.repares, 0);
  assert.equal(N.journal.reseau.length, 0, 'rien n\'est demandé au réseau'); assert.equal(N.journal.ranges.length, 0);
  assert.deepEqual(N.journal.pauses, [], 'aucune attente : ces fichiers n\'ont pas été chargés');
  o.reserve.ferme();
});

test('fichier chargé après le début de la vérification (fil de calcul des ombres) : il ne compte pas, la séance est confirmée', async () => {
  // v77, vu sur tablette lente simulée : le fil de calcul des ombres charge ses fichiers pendant la vérification ; le
  // service worker ne les a pas encore rangés. Ils n'ont servi à aucun calcul gardé.
  const N = fauxNavigateur();
  N.cache.delete(BASE + 'js/p3d/viewer/usure.js');
  const o = await ouvreCalculs({ env: N.env, ...options }), k = o.reserve.cle('usure', [1]);
  o.reserve.note(k, U(50));
  let vus = 0;   // dès la première lecture du cache par la vérification
  N.env.apresLecture = () => { if (vus++ === 0) N.env.charges.push(BASE + 'js/p3d/viewer/usure.js', BASE + 'outils/fil.mjs', 'https://cdn.test/fil.js'); };
  const fin = await clotCalculs(o);
  assert.equal(N.env.charges.length, 12, 'les trois fichiers sont arrivés pendant la vérification');
  assert.equal(fin.confirmee, true); assert.equal(fin.raison, 'code conforme à la liste');
  assert.deepEqual(N.journal.pauses, []);
  o.reserve.ferme();
});

test('fichier chargé à la toute fin, que le service worker range un peu plus tard : relu une fois, la séance est confirmée', async () => {
  const N = fauxNavigateur();
  const o = await ouvreCalculs({ env: N.env, ...options }), k = o.reserve.cle('usure', [1]);
  o.reserve.note(k, U(50));
  N.cache.delete(BASE + 'js/scene.js');
  N.env.apresLecture = (f, trouve) => { if (f === 'js/scene.js' && !trouve) N.cache.set(BASE + f, SOURCES[f]); };   // rangé juste après
  const fin = await clotCalculs(o);
  assert.equal(fin.confirmee, true); assert.equal(fin.raison, 'code conforme à la liste');
  assert.deepEqual(N.journal.pauses, [30], 'une seule attente, du délai demandé');
  assert.equal(N.journal.lusCache.filter(f => f === 'js/scene.js').length, 2, 'relu une fois');
  assert.equal(N.journal.lusCache.filter(f => f === 'js/main.js').length, 1, 'les autres, non');
  o.reserve.ferme();
  // toujours absent après l'attente : rien n'est gardé ; sans attente demandée, pas de seconde lecture
  for (const attenteCache of [30, 0]) {
    const M = fauxNavigateur();
    const p = await ouvreCalculs({ env: M.env, ...options, attenteCache }); p.reserve.note(k, U(50));
    M.cache.delete(BASE + 'js/scene.js');
    const f2 = await clotCalculs(p);
    assert.equal(f2.confirmee, false); assert.match(f2.raison, /absent : js\/scene\.js/);
    assert.deepEqual(M.journal.pauses, attenteCache ? [30] : []);
    assert.equal(M.journal.lusCache.filter(f => f === 'js/scene.js').length, attenteCache ? 2 : 1);
    p.reserve.ferme();
  }
});

test('reste d\'une ancienne publication dans le cache : remplacé par le fichier de la liste, la séance suivante est confirmée', async () => {
  const N = fauxNavigateur();
  N.cache.set(BASE + 'js/scene.js', 'export const a = 0   // version 76');
  N.cache.set(BASE + 'vendor/basis/basis_transcoder.wasm', 'vieux');           // jamais chargé par la page, mais périmé lui aussi
  const o = await ouvreCalculs({ env: N.env, ...options }), k = o.reserve.cle('usure', [1]);
  o.reserve.note(k, U(50));
  const fin = await clotCalculs(o);
  assert.equal(fin.confirmee, false); assert.match(fin.raison, /différent de la liste/); assert.equal(fin.repares, 2);
  assert.equal(N.idb.magasin('valeurs').size, 0, 'cette séance-ci ne garde rien');
  assert.deepEqual(N.journal.reseau.map(x => x[0]).sort(), ['js/scene.js', 'vendor/basis/basis_transcoder.wasm'].map(f => BASE + f + '?hl=' + N.liste.fichiers.find(x => x.f === f).h));
  assert.equal(N.journal.reseau.every(x => x[1] === 'no-store'), true);
  assert.deepEqual(N.journal.ranges.sort(), [['js/scene.js', 'text/javascript'], ['vendor/basis/basis_transcoder.wasm', 'text/javascript']]);
  assert.equal(N.cache.get(BASE + 'js/scene.js'), SOURCES['js/scene.js']);
  o.reserve.ferme();
  // séance suivante, même cache : confirmée
  const N2 = fauxNavigateur({ idb: N.idb }); for (const [u, t] of N.cache) N2.cache.set(u, t);
  const o2 = await ouvreCalculs({ env: N2.env, ...options }); o2.reserve.note(k, U(50));
  const fin2 = await clotCalculs(o2);
  assert.equal(fin2.confirmee, true); assert.equal(fin2.repares, 0); assert.equal(N2.journal.reseau.length, 0);
  o2.reserve.ferme();
});

test('réparation du cache : seulement le fichier de la liste, jamais pendant une mise à jour, jamais d\'erreur', async () => {
  const vieux = 'export const a = 0   // version 76';
  // chaque cas : (N) → prépare ; nombre de fichiers remis ; le réseau est-il sollicité ?
  const cas = [
    [N => { N.env.reseau['js/scene.js'] = 'export const a = 2   // version 78'; }, 0, true, 'le réseau sert déjà une autre version'],
    [N => { delete N.env.reseau['js/scene.js']; }, 0, true, 'fichier introuvable'],
    [N => { N.env.panneReseau = true; }, 0, true, 'hors réseau'],
    [N => { N.env.type = null; }, 0, true, 'réponse sans type : un module rangé ainsi ne se chargerait plus'],
    [N => { N.env.__depart.maj = true; }, 0, false, 'mise à jour vue'],
    [N => { N.env.__depart.change = true; }, 0, false, 'service worker changé'],
    [N => { N.reg.installing = {}; }, 0, false, 'version en cours d\'installation'],
    [N => { N.reg.waiting = {}; }, 0, false, 'version en attente'],
    [N => { N.reg.active = {}; }, 0, false, 'autre service worker en service'],
    [N => { N.env.navigator.serviceWorker.controller = {}; }, 0, false, 'page passée à un autre service worker'],
    [N => { N.cache.set(BASE + 'hors-ligne.json', JSON.stringify(listeDe({ ...SOURCES, 'js/main.js': 'neuf' }, 78))); }, 0, false, 'liste remplacée'],
    [N => { N.env.navigator.serviceWorker.getRegistration = async () => { throw new Error('x'); }; }, 0, false, 'inscription illisible'],
    [N => { N.env.navigator.serviceWorker.getRegistration = async () => undefined; }, 0, false, 'inscription disparue'],
    [N => { N.env.__depart.c = null; }, 0, false, 'page hors service worker au départ'],
    [() => { }, 1, true, 'cas sain'],
  ];
  for (const [prepare, attendu, reseau, nom] of cas) {
    const N = fauxNavigateur(); N.cache.set(BASE + 'js/scene.js', vieux);
    const o = await ouvreCalculs({ env: N.env, ...options }); o.reserve.note(o.reserve.cle('usure', [1]), U(50));
    prepare(N);
    const fin = await clotCalculs(o);
    assert.equal(fin.confirmee, false, nom); assert.equal(fin.repares, attendu, nom);
    assert.equal(N.cache.get(BASE + 'js/scene.js'), attendu ? SOURCES['js/scene.js'] : vieux, nom);
    assert.equal(N.journal.ranges.length, attendu, nom);
    assert.equal(N.journal.reseau.length, reseau ? 1 : 0, nom + ' : réseau');
    o.reserve.ferme();
  }
  // une mise à jour qui arrive pendant le téléchargement du fichier : il n'est pas rangé
  const N = fauxNavigateur(); N.cache.set(BASE + 'js/scene.js', vieux);
  const faits = await releveSeance({ mode: 'sw', manifeste: N.liste, env: N.env });
  const reseau = N.env.fetch; N.env.fetch = async (...a) => { const r = await reseau(...a); N.reg.installing = {}; return r; };
  assert.equal(await repareCode({ faits, env: N.env }), 0); assert.equal(N.cache.get(BASE + 'js/scene.js'), vieux);
  // faits absents ou sans fichiers, fenêtre vide : rien, sans erreur
  const N3 = fauxNavigateur(); N3.cache.set(BASE + 'js/scene.js', vieux);
  assert.equal(await repareCode({ faits: null, env: N3.env }), 0);
  assert.equal(await repareCode({ faits: { ...faits, fichiers: null }, env: N3.env }), 0);
  assert.equal(await repareCode({ faits, env: {} }), 0);
  assert.equal(N3.journal.reseau.length, 0); assert.equal(N3.cache.get(BASE + 'js/scene.js'), vieux);
  // un fichier seulement absent du cache n'est pas redemandé (le service worker le prendra au prochain chargement)
  const N2 = fauxNavigateur(); N2.cache.delete(BASE + 'js/scene.js');
  const faits2 = await releveSeance({ mode: 'sw', manifeste: N2.liste, env: N2.env });
  assert.equal(await repareCode({ faits: faits2, env: N2.env }), 0); assert.equal(N2.journal.reseau.length, 0);
});
test('liste remplacée dans le cache pendant le chargement : rien n\'est gardé', async () => {
  await seanceDisqualifiee(N => { N.cache.set(BASE + 'hors-ligne.json', JSON.stringify(listeDe({ ...SOURCES, 'js/main.js': 'neuf' }, 78))); }, /liste des fichiers changée/);
  await seanceDisqualifiee(N => { N.cache.delete(BASE + 'hors-ligne.json'); }, /liste des fichiers changée/);
});
test('fichier de code chargé hors de la liste, ou liste des chargements débordée : rien n\'est gardé', async () => {
  await seanceDisqualifiee(N => { N.env.charges.push(BASE + 'js/nouveau.js?x=1'); }, /hors liste : js\/nouveau\.js/);
  await seanceDisqualifiee(N => { N.env.charges.push(BASE + 'vendor/autre/lib.js'); }, /hors liste : vendor\/autre\/lib\.js/);
  // du code venu d'un autre dossier ou d'un autre site : il n'est pas dans la liste
  await seanceDisqualifiee(N => { N.env.charges.push('https://ailleurs.test/js/autre.js'); }, /hors liste : https:\/\/ailleurs\.test\/js\/autre\.js/);
  await seanceDisqualifiee(N => { N.env.charges.push(BASE + 'outils/x.MJS#a'); }, /hors liste : outils\/x\.MJS/);
  await seanceDisqualifiee(N => { N.env.charges.push('https://cdn.test/lib.wasm?v=2'); }, /hors liste : https:\/\/cdn\.test\/lib\.wasm/);
  await seanceDisqualifiee(N => { N.env.__depart.plein = true; }, /chargements incomplète/);
  await seanceDisqualifiee(N => { N.env.__depart = null; }, /relevé de départ/);
});
test('vérification en panne : rien n\'est gardé', async () => {
  await seanceDisqualifiee(N => { N.env.caches.open = async () => { throw new Error('cache fermé'); }; }, /vérification impossible/);
  await seanceDisqualifiee(N => { N.env.crypto = { subtle: { digest: async () => { throw new Error('x'); } } }; }, /illisible/);
});

test('page hors service worker (première visite, rechargement forcé, ?sw=0) : pas de réserve', async () => {
  const N = fauxNavigateur({ controle: false });
  assert.equal(await ouvreCalculs({ env: N.env, ...options }), null);
  assert.equal(N.idb.etat.transactions, 0); assert.equal(N.journal.lusCache.length, 0);
  const fin = await clotCalculs(null);
  assert.deepEqual(fin, { reserve: false, confirmee: false, raison: 'pas de réserve dans ce navigateur', bilan: null, menage: null, repares: 0 });
  // navigateur sans service worker ni cache
  assert.equal(await ouvreCalculs({ env: { location: { href: BASE }, navigator: {}, indexedDB: N.idb }, ...options }), null);
  assert.equal(await ouvreCalculs({ env: { location: { href: BASE }, navigator: { serviceWorker: { controller: {} } }, indexedDB: N.idb }, ...options }), null);
});

test('page prise en charge en cours de route, ou relevé de départ douteux : rien n\'est lu ni écrit', async () => {
  // une séance saine garde un résultat
  const N = fauxNavigateur(), o = await ouvreCalculs({ env: N.env, ...options }), k = o.reserve.cle('usure', [1]);
  o.reserve.note(k, U(50)); assert.equal((await clotCalculs(o)).confirmee, true); o.reserve.ferme();
  // la page ne tourne peut-être pas avec le code de la liste : elle calcule tout, comme à une première visite
  const cas = [N2 => { N2.env.__depart.c = null; }, N2 => { N2.env.__depart.change = true; }, N2 => { N2.env.__depart.maj = true; },
    N2 => { N2.env.__depart = undefined; }, N2 => { N2.env.__depart.c = { scriptURL: BASE + 'sw.js' }; }];
  for (const abime of cas) {
    const N2 = fauxNavigateur({ idb: N.idb }); abime(N2);
    const ecritures = N.idb.etat.ecritures;
    const o2 = await ouvreCalculs({ env: N2.env, ...options });
    assert.ok(o2); assert.equal(o2.ecrit, false);
    assert.equal(await o2.reserve.lis([k]), 0); assert.equal(o2.reserve.prend(k), undefined);            // lire, non
    assert.equal(o2.reserve.note(o2.reserve.cle('galerie', [2]), U(10)), false);                         // écrire, non
    const fin = await clotCalculs(o2);
    assert.equal(fin.confirmee, false); assert.equal(fin.raison, 'mise à jour du jeu vue pendant le chargement'); assert.equal(fin.bilan.bloquees, 1);
    assert.equal(N.idb.magasin('valeurs').size, 1);
    assert.deepEqual(N2.journal.lusCache, ['hors-ligne.json']);
    o2.reserve.ferme();
    assert.ok(N.idb.etat.ecritures - ecritures <= 1, 'au plus le ménage');
  }
  // liste des chargements débordée dès le départ : le code est sûr, on lit ; mais la séance ne pourra pas être vérifiée,
  // on n'écrit pas
  const N3 = fauxNavigateur({ idb: N.idb }); N3.env.__depart.plein = true;
  const o3 = await ouvreCalculs({ env: N3.env, ...options });
  assert.equal(o3.ecrit, false);
  assert.equal(await o3.reserve.lis([k]), 1); assert.deepEqual(o3.reserve.prend(k), U(50));
  assert.equal(o3.reserve.note(o3.reserve.cle('galerie', [2]), U(10)), false);
  assert.equal((await clotCalculs(o3)).raison, 'lecture seule');
  o3.reserve.ferme();
});

test('mise à jour arrivée en plein chargement : plus rien n\'est lu, et ce qui est calculé ensuite n\'est pas gardé', async () => {
  const N = fauxNavigateur(), o = await ouvreCalculs({ env: N.env, ...options }), r = o.reserve;
  const k1 = r.cle('usure', [1]), k2 = r.cle('galerie', [2]);
  r.note(k1, U(5)); r.note(k2, U(6)); assert.equal((await clotCalculs(o)).confirmee, true); r.ferme();
  const cas = [N2 => { N2.env.__depart.maj = true; }, N2 => { N2.env.__depart.change = true; },
    N2 => { N2.env.navigator.serviceWorker.controller = { scriptURL: BASE + 'sw.js', state: 'activated' }; }];
  for (const abime of cas) {
    const N2 = fauxNavigateur({ idb: N.idb }), o2 = await ouvreCalculs({ env: N2.env, ...options }), r2 = o2.reserve;
    assert.equal(o2.ecrit, true);
    assert.equal(await r2.lis([k1]), 1); assert.deepEqual(r2.prend(k1), U(5));              // avant la mise à jour : lu
    abime(N2);
    assert.equal(await r2.lis([k2]), 0); assert.equal(r2.prend(k2), undefined);              // après : plus rien
    const k3 = r2.cle('boyaux', [3]); assert.equal(r2.note(k3, U(7)), true);
    const fin = await clotCalculs(o2);
    assert.equal(fin.confirmee, false); assert.equal(fin.bilan.bloquees, 1); assert.equal(fin.bilan.trouves, 1);
    assert.deepEqual([...N.idb.magasin('valeurs').keys()].sort(), [k1, k2].sort(), 'rien de cette séance ne reste');
    r2.ferme();
  }
});

test('nouvelle version du jeu : autre empreinte de code, les anciens résultats ne sont pas relus puis sont retirés', async () => {
  const N = fauxNavigateur(), o = await ouvreCalculs({ env: N.env, ...options }), k = o.reserve.cle('usure', [1]);
  o.reserve.note(k, U(50)); await clotCalculs(o); o.reserve.ferme();
  const N2 = fauxNavigateur({ idb: N.idb, sources: { ...SOURCES, 'js/p3d/viewer/usure.js': 'export const u = 3' } });
  const o2 = await ouvreCalculs({ env: N2.env, ...options }), k2 = o2.reserve.cle('usure', [1]);
  assert.notEqual(o2.reserve.code, o.reserve.code); assert.notEqual(k2, k);
  assert.equal(await o2.reserve.lis([k, k2]), 0);
  o2.reserve.note(k2, U(60));
  const fin = await clotCalculs(o2);
  assert.equal(fin.confirmee, true); assert.equal(fin.menage.retirees, 1); assert.equal(fin.menage.restent, 1);
  assert.deepEqual([...N.idb.magasin('valeurs').keys()], [k2]);
  o2.reserve.ferme();
});

test('séance non confirmée d\'un autre code : elle ne retire pas les résultats des autres', async () => {
  const N = fauxNavigateur(), o = await ouvreCalculs({ env: N.env, ...options }), k = o.reserve.cle('usure', [1]);
  o.reserve.note(k, U(50)); await clotCalculs(o); o.reserve.ferme();
  // une page d'une autre version, prise dans une mise à jour : son code n'est pas sûr, elle ne fait pas le grand ménage
  const autres = { ...SOURCES, 'js/scene.js': 'export const a = 2' };
  const N2 = fauxNavigateur({ idb: N.idb, sources: autres }), o2 = await ouvreCalculs({ env: N2.env, ...options });
  o2.reserve.note(o2.reserve.cle('usure', [1]), U(60)); N2.env.__depart.maj = true;
  const fin = await clotCalculs(o2);
  assert.equal(fin.confirmee, false); assert.equal(fin.menage.retirees, 0);
  assert.deepEqual([...N.idb.magasin('valeurs').keys()], [k]);
  o2.reserve.ferme();
  // de même en lecture seule
  const N3 = fauxNavigateur({ idb: N.idb, sources: autres }); N3.env.__depart.c = null;
  const o3 = await ouvreCalculs({ env: N3.env, ...options }), fin3 = await clotCalculs(o3);
  assert.equal(fin3.raison, 'lecture seule'); assert.equal(fin3.menage.retirees, 0); assert.equal(N.idb.magasin('valeurs').size, 1);
  o3.reserve.ferme();
});

test('appli Android : liste et fichiers lus dans l\'appli, séance confirmée ; fichier différent, rien n\'est gardé', async () => {
  const N = fauxNavigateur({ apk: true });
  const o = await ouvreCalculs({ apk: true, env: N.env, ...options });
  assert.ok(o); assert.equal(o.mode, 'apk'); assert.equal(o.ecrit, true);
  assert.deepEqual(N.journal.reseau, [['hors-ligne.json', 'no-store']]);
  const k = o.reserve.cle('usure', [1]); o.reserve.note(k, U(50));
  const fin = await clotCalculs(o);
  assert.equal(fin.confirmee, true);
  assert.deepEqual(N.journal.reseau.slice(1).map(x => x[0]).sort(), Object.keys(SOURCES).filter(estCode).sort());
  assert.equal(N.journal.reseau.every(x => x[1] === 'no-store'), true);
  o.reserve.ferme();
  const N2 = fauxNavigateur({ apk: true, idb: N.idb }), o2 = await ouvreCalculs({ apk: true, env: N2.env, ...options });
  assert.equal(await o2.reserve.lis([k]), 1); o2.reserve.ferme();
  // un fichier de l'appli ne correspond pas à sa liste
  const N3 = fauxNavigateur({ apk: true }); N3.env.reseau['js/scene.js'] = 'autre';
  const o3 = await ouvreCalculs({ apk: true, env: N3.env, ...options });
  o3.reserve.note(o3.reserve.cle('usure', [1]), U(50));
  const fin3 = await clotCalculs(o3);
  assert.equal(fin3.confirmee, false); assert.match(fin3.raison, /différent de la liste : js\/scene\.js/); assert.equal(N3.idb.magasin('valeurs').size, 0);
  o3.reserve.ferme();
  // sans relevé de départ (index.html d'une autre version) : lecture seule
  const N4 = fauxNavigateur({ apk: true }); N4.env.__depart = undefined;
  assert.equal((await ouvreCalculs({ apk: true, env: N4.env, ...options })).ecrit, false);
});

test('ouverture : jamais d\'erreur (cache en panne, liste abîmée, IndexedDB absente)', async () => {
  const N = fauxNavigateur(); N.env.caches.open = async () => { throw new Error('x'); };
  assert.equal(await ouvreCalculs({ env: N.env, ...options }), null);
  const N2 = fauxNavigateur(); N2.cache.set(BASE + 'hors-ligne.json', '{ pas du json');
  assert.equal(await ouvreCalculs({ env: N2.env, ...options }), null);
  const N3 = fauxNavigateur(); N3.cache.delete(BASE + 'hors-ligne.json');
  assert.equal(await ouvreCalculs({ env: N3.env, ...options }), null);
  const N4 = fauxNavigateur(); N4.env.indexedDB = undefined;
  assert.equal(await ouvreCalculs({ env: N4.env, ...options }), null);
  const N5 = fauxNavigateur({ idb: fausseIDB({ ouverture: 'muette' }) });
  assert.equal(await ouvreCalculs({ env: N5.env, delai: 40 }), null);
  const N6 = fauxNavigateur({ apk: true }); N6.env.fetch = async () => { throw new Error('x'); };
  assert.equal(await ouvreCalculs({ apk: true, env: N6.env, ...options }), null);
  assert.equal(await ouvreCalculs({ env: {} }), null);
});

test('ligne « Mesure » : ce que la réserve a fait à ce lancement, en 42 caractères au plus', async () => {
  assert.equal(ligneCalculs(null), 'calculs du lancement : refaits');
  assert.equal(ligneCalculs(await clotCalculs(null)), 'calculs du lancement : refaits', 'pas de réserve');
  // première séance sous service worker : deux calculs faits et gardés
  const N = fauxNavigateur(), o = await ouvreCalculs({ env: N.env, ...options }), r = o.reserve;
  const k1 = r.cle('usure', [1]), k2 = r.cle('galerie', [2]), k3 = r.cle('boyaux', [3]);
  await r.lis([k1, k2]); r.prend(k1); r.prend(k2); r.note(k1, U(5)); r.note(k2, U(6));
  assert.equal(ligneCalculs(await clotCalculs(o)), 'calculs du lancement : 2 gardés');
  r.ferme();
  // séance suivante : les deux sont relus, un troisième est calculé et gardé
  const N2 = fauxNavigateur({ idb: N.idb }), o2 = await ouvreCalculs({ env: N2.env, ...options }), r2 = o2.reserve;
  await r2.lis([k1, k2, k3]); r2.prend(k1); r2.prend(k2); r2.prend(k3); r2.note(k3, U(7));
  assert.equal(ligneCalculs(await clotCalculs(o2)), 'calculs : 2 relus, 1 gardé');
  r2.ferme();
  // puis tout est relu
  const N3 = fauxNavigateur({ idb: N.idb }), o3 = await ouvreCalculs({ env: N3.env, ...options }), r3 = o3.reserve;
  await r3.lis([k1, k2, k3]); r3.prend(k1); r3.prend(k2); r3.prend(k3);
  assert.equal(ligneCalculs(await clotCalculs(o3)), 'calculs du lancement : 3 relus');
  r3.ferme();
  // séance prise dans une mise à jour : ce qu'elle a calculé n'est pas gardé
  const N4 = fauxNavigateur({ idb: N.idb }), o4 = await ouvreCalculs({ env: N4.env, ...options }), r4 = o4.reserve, k4 = r4.cle('usure', [4]);
  await r4.lis([k1, k4]); r4.prend(k1); r4.prend(k4); r4.note(k4, U(8));
  N4.env.__depart.maj = true;
  assert.equal(ligneCalculs(await clotCalculs(o4)), 'calculs : 1 relu, autres non gardés');
  r4.ferme();
  // états donnés à la main : chaque tournure, et la longueur
  const b = { trouves: 0, manques: 0, notes: 0, abandonnee: false };
  const cas = [
    [{ reserve: true, confirmee: false, bilan: null }, 'calculs du lancement : refaits'],
    [{ reserve: false, confirmee: false, bilan: b }, 'calculs du lancement : refaits'],
    [{ reserve: true, confirmee: false, bilan: b }, 'calculs du lancement : refaits'],
    [{ reserve: true, confirmee: false, bilan: { ...b, manques: 4 } }, 'calculs du lancement : 4 refaits'],
    [{ reserve: true, confirmee: false, bilan: { ...b, manques: 1 } }, 'calculs du lancement : 1 refait'],
    [{ reserve: true, confirmee: false, bilan: { ...b, trouves: 3, manques: 1 } }, 'calculs : 3 relus, 1 refait'],
    [{ reserve: true, confirmee: false, bilan: { ...b, trouves: 1 } }, 'calculs du lancement : 1 relu'],
    [{ reserve: true, confirmee: true, bilan: { ...b, manques: 4, notes: 4 } }, 'calculs du lancement : 4 gardés'],
    [{ reserve: true, confirmee: true, bilan: { ...b, trouves: 99, manques: 99, notes: 99 } }, 'calculs : 99 relus, 99 gardés'],
    [{ reserve: true, confirmee: false, bilan: { ...b, manques: 4, notes: 4, abandonnee: true } }, 'calculs du lancement : non gardés'],
    [{ reserve: true, confirmee: false, bilan: { ...b, trouves: 99, manques: 99, notes: 99, abandonnee: true } }, 'calculs : 99 relus, autres non gardés'],
  ];
  for (const [etat, ligne] of cas) { assert.equal(ligneCalculs(etat), ligne); assert.ok(ligne.length <= 42, ligne); }
});

test('la tête de index.html relève l\'état du service worker avant le premier module', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const tete = html.indexOf('window.__depart'), module = html.indexOf('<script type="module"'), carte = html.indexOf('<script type="importmap"');
  assert.ok(tete > 0, 'relevé présent'); assert.ok(tete < module && tete < carte, 'avant les modules');
  const debut = html.lastIndexOf('<script>', tete), fin = html.indexOf('</script>', tete);
  assert.ok(debut > 0 && fin > tete);
  const source = html.slice(debut + '<script>'.length, fin);
  // joué dans une fausse fenêtre : page servie par un service worker, puis une mise à jour arrive
  const ecoutes = {}, ctrl = { scriptURL: 'sw.js' }, regEcoutes = {}, reg = { installing: null, waiting: null, addEventListener: (n, f) => { regEcoutes[n] = f; } };
  let tampon = 0, promesse = null;
  const fen = { performance: { setResourceTimingBufferSize: n => { tampon = n; }, addEventListener: (n, f) => { ecoutes['perf:' + n] = f; } },
    navigator: { serviceWorker: { controller: ctrl, addEventListener: (n, f) => { ecoutes[n] = f; }, getRegistration: () => (promesse = Promise.resolve(reg)) } } };
  new Function('window', 'navigator', 'performance', source)(fen, fen.navigator, fen.performance);
  const d = fen.__depart;
  assert.ok(d); assert.equal(d.c, ctrl); assert.deepEqual([d.change, d.maj, d.plein], [false, false, false]);
  assert.ok(tampon >= 2000, 'liste des chargements agrandie');
  return promesse.then(() => Promise.resolve()).then(() => {
    assert.equal(d.maj, false);
    regEcoutes.updatefound(); assert.equal(d.maj, true);
    ecoutes.controllerchange(); assert.equal(d.change, true);
    ecoutes['perf:resourcetimingbufferfull'](); assert.equal(d.plein, true);
    // sans service worker (appli Android, vieux navigateur) : relevé fait, page non servie
    const f2 = { performance: fen.performance, navigator: {} };
    new Function('window', 'navigator', 'performance', source)(f2, f2.navigator, f2.performance);
    assert.deepEqual([f2.__depart.c, f2.__depart.change, f2.__depart.maj, f2.__depart.plein], [null, false, false, false]);
    // une version déjà en attente au départ compte comme une mise à jour
    const reg3 = { installing: null, waiting: {}, addEventListener() { } }; let p3;
    const f3 = { performance: fen.performance, navigator: { serviceWorker: { controller: ctrl, addEventListener() { }, getRegistration: () => (p3 = Promise.resolve(reg3)) } } };
    new Function('window', 'navigator', 'performance', source)(f3, f3.navigator, f3.performance);
    return p3.then(() => Promise.resolve()).then(() => { assert.equal(f3.__depart.maj, true); });
  });
});
