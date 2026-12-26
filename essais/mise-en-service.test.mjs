// Mise en service d'une nouvelle version, arrêtée à CHACUNE de ses écritures : node --test essais/mise-en-service.test.mjs
// Un appareil simulé (caches communs au service worker et à la page, écritures comptées) ; à l'écriture k, il s'éteint net, ou la
// place manque une fois, ou il est plein pour de bon. On relit ensuite le jeu comme une page sans réseau : tout ce que le
// service worker sert doit faire UNE version, l'ancienne entière ou la nouvelle entière. (Jusqu'à la v81, un arrêt pendant le
// remplacement laissait des fichiers des deux versions : le jeu ne s'ouvrait plus sous terre, et la fenêtre le disait validé.)
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';

const BASE = 'http://localhost/jeu/', SW = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const h = t => crypto.createHash('sha256').update(t).digest('hex').slice(0, 24);
const publie = (version, contenu) => ({ contenu, liste: { version, empreinte: 'e' + version, nombre: Object.keys(contenu).length, octets: Object.values(contenu).join('').length,
  fichiers: Object.entries(contenu).map(([f, t]) => ({ f, o: t.length, h: h(t) })) } });
// changés, gardés tels quels, retirés, ajoutés : dans le code comme dans les modèles
const V1 = publie(1, { 'index.html': 'page un', 'js/a.js': 'a un', 'js/b.js': 'b un', 'js/vieux.js': 'vieux', 'modeles/m.glb': 'modèle', 'modeles/n.glb': 'n un' });
const V2 = publie(2, { 'index.html': 'page deux', 'js/a.js': 'a deux', 'js/b.js': 'b un', 'js/neuf.js': 'neuf', 'modeles/m.glb': 'modèle', 'modeles/n.glb': 'n deux', 'modeles/o.glb': 'o' });
const arrive = p => Promise.race([p.then(() => 'fini', e => e), new Promise(r => setTimeout(r, 20000, 'bloqué').unref())]);

function appareil() {
  const E = { publie: V1, reseau: true, n: 0, panne: null, morts: new Set() }, magasins = new Map(); let vie = 0;
  // un programme éteint n'écrit et ne lit plus rien ; le suivant (redémarrage) repart de ce qui est gardé
  const monde = () => {
    const moi = ++vie, vivant = () => { if (E.morts.has(moi)) throw new Error('éteint'); };
    const ecrit = put => {
      vivant(); const k = E.n++, P = E.panne; if (!P) return;
      if (P.genre === 'arret' && k >= P.k) { E.morts.add(moi); throw new Error('éteint'); }
      if (put && (P.genre === 'plein' ? k >= P.k : P.genre === 'une fois' && k === P.k)) throw Object.assign(new Error('Quota exceeded.'), { name: 'QuotaExceededError' });
    };
    const u = r => (typeof r === 'string' ? r : r.url), ouvre = n => { if (!magasins.has(n)) magasins.set(n, new Map()); const m = magasins.get(n); return {
      match: async r => { vivant(); return m.get(u(r))?.clone(); },
      put: async (r, rep) => { const corps = await rep.arrayBuffer(); ecrit(true); m.set(u(r), new Response(corps, { headers: rep.headers })); },
      delete: async r => { ecrit(false); return m.delete(u(r)); }, keys: async () => { vivant(); return [...m.keys()].map(url => ({ url })); } }; };
    return { caches: { open: async n => { vivant(); return ouvre(n); }, has: async n => { vivant(); return magasins.has(n); }, delete: async n => { ecrit(false); return magasins.delete(n); } },
      fetch: async c => { const f = String(c.url || c).slice(String(c.url || c).startsWith(BASE) ? BASE.length : 0).split('?')[0]; if (!E.reseau) throw new TypeError('Failed to fetch');
        if (f === 'hors-ligne.json') return new Response(JSON.stringify(E.publie.liste)); const t = E.publie.contenu[f]; return t === undefined ? new Response('', { status: 404 }) : new Response(t); } };
  };
  /** Démarre le service worker (texte de sw.js) sur ce qui est gardé. */
  const serviceWorker = () => {
    const ecoute = {}, M = monde(), S = { pret: false, message: d => ecoute.message({ data: d }) };
    const self = { location: BASE + 'sw.js', addEventListener: (n, f) => { ecoute[n] = f; }, skipWaiting: async () => { S.pret = true; }, clients: { claim: async () => { } } };
    new Function('self', 'caches', 'fetch', SW)(self, M.caches, M.fetch);
    const joue = n => { let p; ecoute[n]({ waitUntil(x) { p = x; } }); return p; };
    S.installe = () => joue('install'); S.active = () => joue('activate');
    /** Ouvre la page sans réseau et relit ces fichiers ; attend ensuite la fin du rangement. */
    S.demande = async (f, mode = 'cors') => { let r; const suites = []; ecoute.fetch({ request: { url: BASE + f, method: 'GET', mode }, respondWith(p) { r = p; }, waitUntil(p) { suites.push(p); } }); const x = await r.catch(() => null); return { texte: x && x.type !== 'error' ? await x.text() : null, fin: () => Promise.all(suites) }; };
    return S;
  };
  E.relit = async (S, fichiers = Object.keys({ ...V1.contenu, ...V2.contenu })) => {
    const avant = E.reseau; E.reseau = false; const o = {}, page = await S.demande('', 'navigate'); o['index.html'] = page.texte;
    for (const f of fichiers) if (f !== 'index.html') o[f] = (await S.demande(f)).texte;
    const liste = JSON.parse((await S.demande('hors-ligne.json')).texte); await page.fin();
    for (const { f } of liste.fichiers) assert.equal((await S.demande(f)).texte, o[f], f + ' : autre contenu une fois rangé');
    E.reseau = avant; return { o, liste };
  };
  E.brut = () => Object.fromEntries([...(magasins.get('cubex-site') || [])].map(([k, r]) => [k.slice(BASE.length), r]));
  E.garde = async f => { const r = magasins.get('cubex-site')?.get(BASE + f); return r ? r.clone().text() : null; };
  E.oublie = f => magasins.get('cubex-site').delete(BASE + f);
  E.caches = () => [...magasins.keys()].filter(n => magasins.get(n).size || n === 'cubex-site');
  E.etat = async () => JSON.parse(await E.garde('__etat-hors-ligne') || 'null');
  return Object.assign(E, { monde, serviceWorker });
}

/** La fenêtre « Hors ligne » (js/hors-ligne.js) sur cet appareil. */
function fenetre(E, S = null) {
  const el = {}, element = () => ({ hidden: true, textContent: '', className: '', disabled: false, style: {}, replaceChildren() { }, appendChild(x) { return x; } }), M = E.monde();
  Object.assign(globalThis, { window: globalThis, location: new URL(BASE + 'index.html'), addEventListener() { }, document: { querySelector: s => el[s] ||= element(), createElement: element }, caches: M.caches, fetch: M.fetch });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { get onLine() { return E.reseau; }, serviceWorker: { register: async () => { }, controller: S && { postMessage: S.message } }, storage: { persist: async () => true } } });
  const H = installeHorsLigne({}); H.texte = () => el['#hl-etat'].textContent; H.badge = () => el['#hl-badge'].textContent; return H;
}
fenetre0(); const { installeHorsLigne } = await import('../js/hors-ligne.js');
function fenetre0() { globalThis.location = new URL(BASE + 'index.html'); }

/** Ce qui est servi fait-il une seule version ? Rend son numéro ; entiere : rien ne doit manquer. */
function uneVersion({ o, liste }, entiere, ou) {
  const V = liste.version === 1 ? V1 : V2; assert.ok([1, 2].includes(liste.version), ou);
  for (const [f, t] of Object.entries(V.contenu)) if (entiere || o[f] !== null) assert.equal(o[f], t, `${ou} : ${f} n'est pas celui de la version ${liste.version}`);
  return liste.version;
}
const complet = async E => { await fenetre(E).telecharger(); assert.equal((await E.etat()).valide, 'e1'); };          // tout le jeu, validé
const enPartie = async E => { await complet(E); for (const f of ['modeles/m.glb', 'modeles/n.glb', 'js/b.js']) E.oublie(f); const s = E.brut()['__etat-hors-ligne']; assert.ok(s); E.oublie('__etat-hors-ligne'); };   // quelques visites

for (const [quoi, prepare, entiere] of [['jeu au complet', complet, true], ['jeu gardé en partie', enPartie, false]]) for (const genre of ['arret', 'une fois', 'plein']) {
  test(`mise à jour par le service worker, ${quoi}, ${genre === 'arret' ? 'appareil éteint' : genre === 'plein' ? 'appareil plein' : 'place qui manque une fois'} à chaque écriture`, async () => {
    const vues = new Set(); let k = 0, fini = false;
    for (; !fini; k++) {
      const E = appareil(); await prepare(E); const ancien = E.serviceWorker(), debut = { ...E.brut() }; E.publie = V2; E.n = 0; E.panne = { genre, k };
      const neuf = E.serviceWorker(), r = await arrive(neuf.installe()); assert.notEqual(r, 'bloqué'); const ou = `écriture ${k} (${genre})`;
      if (r === 'fini') { assert.equal(neuf.pret, true); await arrive(neuf.active()); }
      fini = E.n <= k; const S = r === 'fini' ? neuf : ancien;
      // l'installation n'a pas abouti : l'ancien service worker sert encore ; celui de la v81, qui ne connaît que les adresses simples, aussi
      if (r !== 'fini') for (const f in debut) if (!f.startsWith('__')) assert.equal(E.brut()[f], debut[f], `${ou} : ${f} touché pendant le téléchargement`);
      if (genre !== 'arret') vues.add(uneVersion(await E.relit(S), entiere, ou + ', sans redémarrer'));
      if (genre !== 'plein') E.panne = null;
      const v = uneVersion(await E.relit(E.serviceWorker()), entiere, ou + ', rouvert'); vues.add(v); E.panne = null;
      const e = await E.etat(); if (e?.valide) assert.ok(e.valide !== 'e' + v || entiere);
      // rouvert encore, puis réseau revenu : tout finit en version 2, rangé, une seule copie
      if (genre === 'arret' && r === 'fini') { assert.equal(v, 2, ou); assert.deepEqual(E.caches(), ['cubex-site'], ou); }
      const suite = E.serviceWorker(); assert.equal(await arrive(suite.installe()), 'fini', ou); await suite.active();
      assert.equal(uneVersion(await E.relit(suite), entiere, ou + ', reprise'), 2); assert.deepEqual(E.caches(), ['cubex-site'], ou);
      for (const [f, t] of Object.entries(V2.contenu)) if (entiere) assert.equal(await E.garde(f), t); assert.equal(await E.garde('js/vieux.js'), null);
      if (entiere) assert.equal((await E.etat()).valide, 'e2', ou);
    }
    assert.ok(k > 10, `seulement ${k} écritures essayées`); assert.deepEqual([...vues].sort(), [1, 2]);
  });
  test(`« Télécharger », ${quoi}, ${genre === 'arret' ? 'appareil éteint' : genre === 'plein' ? 'appareil plein' : 'place qui manque une fois'} à chaque écriture`, async () => {
    const vues = new Set(); let k = 0, fini = false;
    for (; !fini; k++) {
      const E = appareil(); await prepare(E); const S = E.serviceWorker(); await E.relit(S); E.publie = V2; E.n = 0; E.panne = { genre, k };
      const H = fenetre(E, S); await arrive(H.telecharger()); const ou = `écriture ${k} (${genre})`; fini = E.n <= k; const dit = H.texte();
      if (genre !== 'plein') E.panne = null;
      const v = uneVersion(await E.relit(S), entiere, ou + ', sans redémarrer'); vues.add(v);
      assert.equal(uneVersion(await E.relit(E.serviceWorker()), entiere, ou + ', rouvert'), v);
      if (/^✓/.test(dit)) assert.equal(v, 2, ou + ' : dit prêt'); else if (genre !== 'arret') assert.match(dit, /plus assez de place|Validation impossible/, ou);
      E.panne = null; const T = fenetre(E, S); await T.telecharger(); assert.match(T.texte(), /^✓ Validé/, ou); assert.match(T.badge(), /v2 validée/);
      assert.equal(uneVersion(await E.relit(S), true, ou + ', reprise'), 2); assert.deepEqual(E.caches(), ['cubex-site'], ou);
      for (const [f, t] of Object.entries(V2.contenu)) assert.equal(await E.garde(f), t); assert.equal(await E.garde('js/vieux.js'), null);
    }
    assert.ok(k > 10, `seulement ${k} écritures essayées`); assert.deepEqual([...vues].sort(), [1, 2]);
  });
}

test('première visite, arrêtée à chaque écriture, puis une version neuve : jamais deux versions mêlées', async () => {
  let k = 0, fini = false;
  for (; !fini; k++) for (const genre of ['arret', 'plein']) {
    const E = appareil(); E.panne = { genre, k }; const S = E.serviceWorker(), r = await arrive(S.installe()), ou = `écriture ${k} (${genre})`; if (r === 'fini') await arrive(S.active());
    fini = E.n <= k; E.panne = null; if (E.brut()['hors-ligne.json']) assert.equal(uneVersion(await E.relit(E.serviceWorker()), false, ou), 1);
    E.publie = V2; const T = E.serviceWorker(); assert.equal(await arrive(T.installe()), 'fini', ou); await T.active();
    const vu = await E.relit(T); assert.equal(uneVersion(vu, false, ou), 2); for (const f of ['index.html', 'js/a.js', 'js/b.js', 'js/neuf.js']) assert.equal(vu.o[f], V2.contenu[f], `${ou} : ${f}, page et code gardés`);
    assert.deepEqual(E.caches(), ['cubex-site'], ou);
  }
  assert.ok(k >= 5, `seulement ${k} écritures essayées`);
});

test('« Télécharger » passé avant la mise à jour du service worker, ou l\'inverse : la version publiée, une fois, sans retour en arrière', async () => {
  // la page finit la première : le service worker neuf n'a plus rien à échanger
  const E = appareil(); await complet(E); const S = E.serviceWorker(); E.publie = V2; const sw = E.serviceWorker();
  await sw.installe(); await fenetre(E, S).telecharger(); await sw.active();
  assert.equal(uneVersion(await E.relit(sw), true, 'page d\'abord'), 2); assert.equal((await E.etat()).valide, 'e2'); assert.deepEqual(E.caches(), ['cubex-site']);
  // un téléchargement de la version 2 prêt mais éteint avant son échange, puis la version 3 arrive : la 2 ne revient pas
  const F = appareil(); await complet(F); F.publie = V2; F.n = 0; F.panne = { genre: 'arret', k: 0 };
  const V3 = publie(3, { ...V2.contenu, 'js/a.js': 'a trois' });
  for (F.panne.k = 0; ; F.panne.k++) { F.n = 0; await arrive(fenetre(F).telecharger()); const M = F.monde(), p = F.panne; F.panne = null; const c = await M.caches.open('cubex-site-telechargement'), ordre = (await c.keys()).some(r => /__echange/.test(r.url)); F.panne = p; if (ordre) break; assert.ok(F.panne.k < 40); }
  F.panne = null; assert.equal(JSON.parse(await F.garde('hors-ligne.json')).version, 1, 'prête, pas encore en service');
  F.publie = V3; const T = F.serviceWorker(); await T.installe(); await T.active(); const vu = await F.relit(T);
  assert.equal(vu.liste.version, 3); for (const f in V3.contenu) assert.equal(vu.o[f], V3.contenu[f]); assert.deepEqual(F.caches(), ['cubex-site']); assert.equal((await F.etat()).valide, 'e3');
});
