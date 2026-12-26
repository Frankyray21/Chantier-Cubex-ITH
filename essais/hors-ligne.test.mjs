// Essais de la fenêtre « Hors ligne » (js/hors-ligne.js) dans un faux navigateur : node --test essais/hors-ligne.test.mjs
//  1) nouvelle version publiée, réseau coupé pendant « Télécharger » : l'ancienne version reste entière dans l'appareil
//     (jamais un mélange des deux), la fenêtre ne la dit pas complète, et l'essai suivant ne redemande que le reste ;
//  2) « Valider » pendant qu'une nouvelle version est publiée : rien n'est retiré de l'appareil ;
//  3) appareil plein : le message parle de place, pas de réseau ;
//  4) fichier abîmé : retiré et signalé, comme avant ;
//  5) recharger la page (« chantier neuf ») : jamais sans réseau si le jeu n'est pas au complet dans l'appareil.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const BASE = 'http://localhost/jeu/', h = t => crypto.createHash('sha256').update(t).digest('hex').slice(0, 24);
const publie = (version, contenu) => ({ contenu, liste: { version, empreinte: 'e' + version, nombre: Object.keys(contenu).length, octets: Object.values(contenu).join('').length,
  fichiers: Object.entries(contenu).map(([f, t]) => ({ f, o: t.length, h: h(t) })) } });
const V1 = publie(1, { 'index.html': 'page un', 'js/a.js': 'code a un', 'js/b.js': 'code b un', 'modeles/m.glb': 'modèle' });
const V2 = publie(2, { 'index.html': 'page deux', 'js/a.js': 'code a deux', 'js/b.js': 'code b deux', 'modeles/m.glb': 'modèle' });

function appareil() {
  const E = { site: V1, coupe: () => false, plein: () => false, demandes: [] }, magasins = new Map();
  const ouvre = n => { if (!magasins.has(n)) magasins.set(n, new Map()); const m = magasins.get(n); return {
    match: async u => { const r = m.get(typeof u === 'string' ? u : u.url); return r ? r.clone() : undefined; },
    put: async (u, r) => { if (E.plein(n, u)) { const e = new Error('Quota exceeded.'); e.name = 'QuotaExceededError'; throw e; } m.set(u, new Response(await r.arrayBuffer(), { headers: r.headers })); },
    delete: async u => m.delete(typeof u === 'string' ? u : u.url), keys: async () => [...m.keys()].map(url => ({ url })) }; };
  const el = {}, element = () => ({ hidden: true, textContent: '', className: '', disabled: false, style: {}, enfants: [], replaceChildren() { this.enfants = []; }, appendChild(x) { this.enfants.push(x); return x; } });
  Object.assign(globalThis, { window: globalThis, location: new URL(BASE + 'index.html'), addEventListener() { }, document: { querySelector: s => el[s] ||= element(), createElement: element },
    caches: { open: async n => ouvre(n), has: async n => magasins.has(n), delete: async n => magasins.delete(n) },
    fetch: async u => { const f = String(u).split('?')[0]; E.demandes.push(f); if (E.coupe(f)) throw new TypeError('Failed to fetch');
      if (f === 'hors-ligne.json') return new Response(JSON.stringify(E.site.liste)); const t = E.site.contenu[f]; return t === undefined ? new Response('', { status: 404 }) : new Response(t); } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true, serviceWorker: { register: async () => { }, controller: null }, storage: { persist: async () => true } } });
  E.garde = async f => { const r = await (await caches.open('cubex-site')).match(BASE + f); return r ? r.text() : null; };
  E.dedans = async () => Object.fromEntries(await Promise.all(Object.keys(V1.contenu).map(async f => [f, await E.garde(f)])));
  E.caches = () => [...magasins.keys()]; E.etat = () => el['#hl-etat'].textContent; E.bouton = () => el['#hl-telecharger'].textContent; E.badge = () => el['#hl-badge'].textContent;
  return E;
}
appareil();   // le module lit l'adresse de la page dès son chargement
const { installeHorsLigne } = await import('../js/hors-ligne.js');
const pret = async () => { const E = appareil(), H = installeHorsLigne({}); await H.telecharger(); assert.deepEqual(await E.dedans(), V1.contenu); assert.match(E.etat(), /^✓/); return { E, H }; };

test('premier téléchargement : tout est là, validé', async () => {
  const { E } = await pret(); assert.match(E.badge(), /v1 validée/);
});

test('nouvelle version, réseau coupé en route : l\'ancienne reste entière, puis la suite se fait', async () => {
  const { E, H } = await pret();
  E.site = V2; await H.resume();
  assert.match(E.etat(), /Nouvelle version 2 : 3 fichiers à prendre/, 'la fenêtre dit tout présent alors que trois fichiers sont de l\'ancienne version'); assert.match(E.bouton(), /^Télécharger/);
  E.coupe = f => f === 'js/b.js';
  await H.telecharger();
  assert.match(E.etat(), /interrompu/); assert.match(E.etat(), /Reconnectez-vous/);
  assert.deepEqual(await E.dedans(), V1.contenu, 'mélange de deux versions dans l\'appareil');
  // la page et a.js, déjà pris et vérifiés, attendent la suite à part : il reste un fichier, au singulier
  await H.resume(); assert.match(E.etat(), /Nouvelle version 2 : 1 fichier à prendre/); assert.match(E.badge(), /à télécharger/);
  E.coupe = () => false; E.demandes.length = 0;
  await H.telecharger();
  assert.deepEqual(await E.dedans(), V2.contenu); assert.match(E.etat(), /^✓ Validé/); assert.match(E.badge(), /v2 validée/);
  assert.deepEqual(E.demandes.filter(f => f !== 'hors-ligne.json'), ['js/b.js'], 'seul le fichier qui manque est redemandé');
  assert.deepEqual(E.caches(), ['cubex-site'], 'les fichiers en attente ne prennent plus de place');
});

// serveur muet, sans que l'appareil se dise hors ligne : le bouton disait encore « 73,5 Mo » quand il en restait 15,4
test('téléchargement coupé en route : le bouton dit ce qu\'il reste à prendre, sans effacer le message', async () => {
  const gros = Object.fromEntries(Object.entries(V1.contenu).map(([f, t], i) => [f, t.padEnd(1e5 * (i + 1), '.')])), E = appareil(), H = installeHorsLigne({}); E.site = publie(1, gros);
  await H.resume(); assert.match(E.bouton(), /^Télécharger le jeu \(1\s?Mo\)$/);
  E.coupe = f => f === 'modeles/m.glb'; await H.telecharger();
  assert.match(E.etat(), /interrompu : 1 fichier non téléchargé/); assert.match(E.bouton(), /^Télécharger le jeu \(0,4\s?Mo\)$/);
  E.coupe = () => true; await H.telecharger(); assert.match(E.etat(), /interrompu/); assert.match(E.bouton(), /\(0,4\s?Mo\)$/, 'plus aucune réponse du serveur');
  E.coupe = () => false; await H.telecharger(); assert.match(E.etat(), /^✓ Validé/);
});

test('nouvelle version coupée en route, puis une autre publiée : rien de la version sautée n\'entre dans l\'appareil', async () => {
  const { E, H } = await pret(), V3 = publie(3, { ...V2.contenu, 'index.html': 'page trois' });
  E.site = V2; E.coupe = f => f === 'js/b.js'; await H.telecharger();
  E.site = V3; E.coupe = () => false; E.demandes.length = 0; await H.telecharger();
  assert.deepEqual(await E.dedans(), V3.contenu); assert.match(E.badge(), /v3 validée/); assert.deepEqual(E.caches(), ['cubex-site']);
  assert.deepEqual(E.demandes.filter(f => f !== 'hors-ligne.json').sort(), ['index.html', 'js/b.js']);   // a.js n'a pas changé de la 2 à la 3
});

test('« Valider » alors qu\'une nouvelle version est publiée : rien n\'est retiré', async () => {
  const { E, H } = await pret();
  E.site = V2; await H.valider();
  assert.deepEqual(await E.dedans(), V1.contenu); assert.match(E.etat(), /Nouvelle version 2 publiée : 3 fichiers ont changé/);
});

test('appareil neuf : la fenêtre ne parle pas d\'un « reste » à télécharger', async () => {
  const E = appareil(), H = installeHorsLigne({}); await H.resume();
  assert.match(E.etat(), /^La version 1 n'est pas encore dans cet appareil \(4 fichiers, .*\)\. Téléchargez-la avant de descendre sous terre\.$/); assert.doesNotMatch(E.etat(), /reste|0 fichier/); assert.match(E.badge(), /à télécharger/);
  // commencé : là, il y a un reste
  E.coupe = f => f === 'modeles/m.glb'; await H.telecharger(); await H.resume(); assert.match(E.etat(), /^Version 1 : 3 fichiers sur 4 dans l'appareil .* Téléchargez le reste/);
});

// des fichiers changés, un ajouté (js/neuf.js), un retiré (js/b.js)
const V2B = publie(2, { 'index.html': 'page deux', 'js/a.js': 'code a deux', 'js/neuf.js': 'neuf', 'modeles/m.glb': 'modèle' });
test('nouvelle version avec un fichier ajouté : la fenêtre dit que celle de l\'appareil marche encore, seulement si c\'est vrai', async () => {
  const marche = /la version déjà dans l'appareil marche/;
  const { E, H } = await pret(); E.site = V2B; await H.resume(); assert.match(E.etat(), /^Nouvelle version 2 : 3 fichiers à prendre .* marche encore\.$/);
  await H.valider(); assert.match(E.etat(), /^Nouvelle version 2 publiée : 2 fichiers ont changé, 1 fichier est nouveau\. Touchez « Télécharger » pour la prendre\. D'ici là, la version déjà dans l'appareil marche sans réseau\.$/);
  assert.deepEqual(await E.dedans(), V1.contenu); await H.telecharger(); assert.match(E.badge(), /v2 validée/);
  // un fichier manque ou est abîmé dans la version de l'appareil, même un fichier que la neuve n'a plus : on ne le dit pas
  for (const f of ['js/a.js', 'js/b.js']) for (const quoi of ['manque', 'abîmé']) {
    const { E, H } = await pret(), c = await caches.open('cubex-site'); if (quoi === 'manque') await c.delete(BASE + f); else await c.put(BASE + f, new Response('abîmé'));
    E.site = V2B; await H.resume(); if (quoi === 'manque') assert.doesNotMatch(E.etat(), marche, f); await H.valider(); assert.match(E.etat(), /^✗ Validation : 1 fichier bon sur 4/, `${f} ${quoi}`); assert.doesNotMatch(E.etat(), marche);
  }
  // jamais téléchargé au complet (aucun état gardé) : on ne promet rien
  { const { E, H } = await pret(); await (await caches.open('cubex-site')).delete(BASE + '__etat-hors-ligne'); E.site = V2B; await H.resume(); assert.doesNotMatch(E.etat(), marche); }
});

test('appareil plein : le message parle de place, pas de réseau', async () => {
  const E = appareil(), H = installeHorsLigne({}); E.plein = (n, u) => /m\.glb/.test(u);
  await H.telecharger();
  assert.match(E.etat(), /plus assez de place/); assert.doesNotMatch(E.etat(), /Reconnectez/);
  assert.deepEqual(E.caches(), ['cubex-site'], 'la place des fichiers en attente est rendue');
});

test('fichier abîmé : retiré, signalé, puis repris', async () => {
  const { E, H } = await pret();
  await (await caches.open('cubex-site')).put(BASE + 'js/a.js', new Response('abîmé'));
  await H.valider(); assert.match(E.etat(), /✗ Validation : 3 fichiers bons sur 4/); assert.equal(await E.garde('js/a.js'), null);
  await H.telecharger(); assert.deepEqual(await E.dedans(), V1.contenu); assert.match(E.etat(), /^✓/);
});

test('recharger la page : avec le réseau, ou sans lui si tout ce qu\'elle a chargé est dans l\'appareil', async () => {
  const { E, H } = await pret(), lus = ['js/a.js?v=3', 'modeles/m.glb', 'hors-ligne.json', 'sw.js'];
  Object.defineProperty(performance, 'getEntriesByType', { configurable: true, value: () => lus.map(f => ({ name: BASE + f })) });   // fichiers lus par la page
  try {
    E.site = publie(1, { ...V1.contenu, 'sw.js': 'service worker' });
    assert.equal(await H.rechargeable(), true, 'le réseau répond');
    E.coupe = () => true;
    assert.equal(await H.rechargeable(), true, 'sans réseau, jeu au complet');
    lus.push('unreal/', 'unreal/index.html', 'js/essai-disparu.js');
    assert.equal(await H.rechargeable(), true, 'lien « Version Unreal » demandé sans réseau : ce n\'est pas un fichier du jeu');
    await (await caches.open('cubex-site')).delete(BASE + 'modeles/m.glb');
    assert.equal(await H.rechargeable(), false, 'sans réseau, un modèle manque : la page ne rouvrirait pas');
    assert.equal(await installeHorsLigne({ apk: true }).rechargeable(), true, 'appli Android : tout est dans l\'appli');
  } finally { delete performance.getEntriesByType; }
});
