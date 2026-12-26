// Essais de la perte de la carte graphique (js/contexte.js) : node --test essais/contexte.test.mjs
// Une page simulée : document (caché ou non, « visibilitychange »), canevas (« webglcontextlost »), horloge et
// minuteries à la main. On vérifie ce que le jeu fait : reprendre à la même qualité, descendre d'un cran, ou s'arrêter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decidePerte, installePerteContexte, DELAI_RETOUR_MS, installeVeille, OUBLI_MS } from '../js/contexte.js';

function page({ mobile = false, legere = false, apk = false } = {}) {
  const ecoute = { doc: {}, canevas: {} };
  const cible = nom => ({ addEventListener: (type, f) => { (ecoute[nom][type] ||= []).push(f); } });
  const doc = { hidden: false, ...cible('doc') }, canevas = cible('canevas');
  const journal = [], minuteries = []; let t = 0, empeches = 0;
  const inst = installePerteContexte({
    canevas, doc, etat: () => ({ mobile, legere, apk }), affiche: (m, bouton) => journal.push(['affiche', m, !!bouton]),
    recharge: () => journal.push(['recharge']), descend: c => journal.push(['descend', c]),
    horloge: () => t, plusTard: (f, ms) => minuteries.push({ f, a: t + ms }),
  });
  return {
    inst, journal, doc,
    avance(ms) { t += ms; for (const m of minuteries.splice(0).sort((a, b) => a.a - b.a)) { if (m.a <= t) m.f(); else minuteries.push(m); } },
    cache() { doc.hidden = true; for (const f of ecoute.doc.visibilitychange || []) f(); },
    montre() { doc.hidden = false; for (const f of ecoute.doc.visibilitychange || []) f(); },
    perd() { for (const f of ecoute.canevas.webglcontextlost || []) f({ preventDefault: () => { empeches++; } }); },
    empeches: () => empeches, actions: () => journal.filter(x => x[0] !== 'affiche'),
  };
}

test('en plein jeu : la qualité descend d\'un cran, puis le dernier cran s\'arrête sur un message', () => {
  assert.deepEqual(decidePerte({}).action + ':' + decidePerte({}).cran, 'descendre:mobile');
  assert.deepEqual(decidePerte({ mobile: true }).action + ':' + decidePerte({ mobile: true }).cran, 'descendre:legere');
  const dernier = decidePerte({ mobile: true, legere: true });
  assert.equal(dernier.action, 'bloquer'); assert.equal(dernier.cran, null);
  assert.match(decidePerte({}).message, /qualité tablette/);
  assert.match(decidePerte({ mobile: true }).message, /qualité allégée/);
  assert.match(dernier.message, /pas assez de mémoire graphique/);
});

test('à l\'arrière-plan : même qualité, quelle que soit la qualité en cours, et sans parler de mémoire', () => {
  for (const q of [{}, { mobile: true }, { mobile: true, legere: true }, { legere: true }]) {
    const d = decidePerte({ cachee: true, ...q });
    assert.equal(d.action, 'reprendre'); assert.equal(d.cran, null);
    assert.doesNotMatch(d.message, /mémoire/i); assert.match(d.message, /même qualité/);
  }
});

test('juste après le retour devant l\'écran : la perte vient encore de la veille ; plus tard, non', () => {
  // quelques secondes : assez pour que le navigateur signale la perte au réveil, trop peu pour cacher un vrai manque
  assert.ok(DELAI_RETOUR_MS >= 2000 && DELAI_RETOUR_MS <= 10000);
  assert.equal(decidePerte({ depuisRetourMs: 0, mobile: true }).action, 'reprendre');
  assert.equal(decidePerte({ depuisRetourMs: DELAI_RETOUR_MS - 1, legere: true }).action, 'reprendre');
  assert.equal(decidePerte({ depuisRetourMs: DELAI_RETOUR_MS, mobile: true }).action, 'descendre');
  assert.equal(decidePerte({ depuisRetourMs: 60000, legere: true }).action, 'bloquer');
  // horloge douteuse (négatif, non numérique) : on ne suppose pas une veille
  assert.equal(decidePerte({ depuisRetourMs: -5 }).action, 'descendre');
  assert.equal(decidePerte({ depuisRetourMs: NaN }).action, 'descendre');
  assert.equal(decidePerte({ depuisRetourMs: Infinity }).action, 'descendre');
});

test('page : perte en plein jeu, la page recharge un cran plus bas après le message', () => {
  const p = page({ mobile: true });
  p.perd();
  assert.equal(p.empeches(), 1, 'le navigateur est prévenu que la page gère la perte');
  assert.match(p.journal[0][1], /qualité allégée/);
  assert.deepEqual(p.actions(), [], 'le message est d\'abord montré');
  p.avance(799); assert.deepEqual(p.actions(), []);
  p.avance(1); assert.deepEqual(p.actions(), [['descend', 'legere']]);
  assert.equal(p.inst.derniere().action, 'descendre');
});

test('page : perte à l\'arrière-plan, rien ne bouge avant le retour, puis rechargement à la même qualité', () => {
  for (const q of [{}, { mobile: true }, { mobile: true, legere: true }]) {
    const p = page(q);
    p.avance(120000); p.cache(); p.avance(30000); p.perd();
    assert.match(p.journal[0][1], /même qualité/);
    p.avance(600000); assert.deepEqual(p.actions(), [], 'aucun rechargement tant que la page est cachée');
    p.cache(); p.avance(1000); assert.deepEqual(p.actions(), [], 'un second signal « cachée » ne recharge pas non plus');
    p.montre(); p.avance(299); assert.deepEqual(p.actions(), []);
    p.avance(1); assert.deepEqual(p.actions(), [['recharge']]);
    p.avance(60000); assert.deepEqual(p.actions(), [['recharge']], 'une seule fois');
  }
});

test('page : perte signalée au retour (dans le délai) = veille ; passé le délai = manque de mémoire', () => {
  const a = page({ mobile: true });
  a.cache(); a.avance(40000); a.montre(); a.avance(DELAI_RETOUR_MS - 1); a.perd(); a.avance(800);
  assert.deepEqual(a.actions(), [['recharge']]);
  const b = page({ mobile: true });
  b.cache(); b.avance(40000); b.montre(); b.avance(DELAI_RETOUR_MS); b.perd(); b.avance(800);
  assert.deepEqual(b.actions(), [['descend', 'legere']]);
  // une page jamais passée à l'arrière-plan n'a pas de « retour »
  const c = page(); c.avance(1000); c.perd(); c.avance(800);
  assert.deepEqual(c.actions(), [['descend', 'mobile']]);
});

test('page : une seule suite par perte, même si l\'événement arrive deux fois ou si la page est cachée ensuite', () => {
  const p = page();
  p.perd(); p.perd(); p.cache(); p.perd(); p.montre(); p.avance(5000);
  assert.deepEqual(p.actions(), [['descend', 'mobile']]);
  assert.equal(p.journal.filter(x => x[0] === 'affiche').length, 1);
  // retour devant l'écran sans perte : rien
  const q = page({ mobile: true }); q.cache(); q.avance(1000); q.montre(); q.avance(10000);
  assert.deepEqual(q.journal, []);
});

test('page : dernier cran en plein jeu, message seulement ; une veille ensuite fait quand même reprendre', () => {
  const p = page({ mobile: true, legere: true });
  p.avance(1000); p.perd(); p.avance(10000);
  assert.deepEqual(p.actions(), []); assert.match(p.journal[0][1], /pas assez de mémoire graphique/);
  p.cache(); p.perd(); p.montre(); p.avance(300);
  assert.deepEqual(p.actions(), [['recharge']]);
});

// ---------- écran gardé allumé (installeVeille) ----------
function ecran({ refuse = false } = {}) {
  let t = 0, regle; const ecoutes = {}, E = { actif: false, demandes: 0, tenus: 0, refuse }, doc = { hidden: false, addEventListener(n, f) { ecoutes[n] = f; } }, laches = [];
  const verrou = { async request(quoi) { assert.equal(quoi, 'screen'); E.demandes++; if (E.refuse || doc.hidden) throw new Error('NotAllowedError'); E.tenus++; let tenu = true, f = () => { };
    const lache = () => { if (tenu) { tenu = false; E.tenus--; f(); } }; laches.push(lache); return { addEventListener(_, g) { f = g; }, async release() { lache(); } }; } };
  const V = installeVeille({ verrou, doc, occupe: () => E.actif, horloge: () => t, chaque: f => { regle = f; } });
  const suite = async () => { regle(); await new Promise(r => setImmediate(r)); };
  return Object.assign(E, { V, suite, async avance(ms) { t += ms; await suite(); }, touche() { ecoutes.pointerdown(); }, async cache() { doc.hidden = true; laches.forEach(l => l()); ecoutes.visibilitychange(); await suite(); }, async montre() { doc.hidden = false; ecoutes.visibilitychange(); await new Promise(r => setImmediate(r)); } });
}

test('écran gardé allumé pendant une activité, rendu au menu, redemandé au retour devant l\'écran', async () => {
  const E = ecran(); await E.suite(); assert.equal(E.demandes, 0, 'au menu, rien n\'est demandé');
  E.actif = true; await E.suite(); assert.equal(E.tenus, 1); await E.avance(3000); assert.equal(E.demandes, 1, 'demandé une seule fois');
  await E.cache(); assert.equal(E.tenus, 0); assert.equal(E.V.garde(), false); await E.montre(); assert.equal(E.tenus, 1);
  E.actif = false; await E.suite(); assert.equal(E.tenus, 0); assert.equal(E.V.garde(), false);
});

test('écran gardé allumé : une tablette oubliée s\'éteint, un toucher la garde de nouveau ; un refus ne gêne rien', async () => {
  const E = ecran(); E.actif = true; await E.suite();
  await E.avance(OUBLI_MS - 1); assert.equal(E.tenus, 1); await E.avance(1); assert.equal(E.tenus, 0);
  E.touche(); await E.suite(); assert.equal(E.tenus, 1);
  const R = ecran({ refuse: true }); R.actif = true; await R.suite(); assert.equal(R.V.garde(), false); R.refuse = false; await R.suite(); assert.equal(R.V.garde(), true);
  assert.equal(installeVeille({ verrou: undefined, doc: {}, occupe: () => true }), null);
});

test('dernier cran : le message offre « Recharger le jeu », et dans l\'appli Android il ne parle ni de page ni d\'onglets', () => {
  for (const apk of [false, true]) {
    const p = page({ mobile: true, legere: true, apk }); p.perd(); p.avance(5000);
    const [, texte, bouton] = p.journal[0]; assert.equal(p.journal.length, 1, 'rien ne se relance tout seul'); assert.equal(bouton, true);
    assert.match(texte, /puis touchez « Recharger le jeu »\.$/); assert.doesNotMatch(texte, /rechargez la page/);
    assert.equal(/onglets/.test(texte), !apk); assert.equal(/applis/.test(texte), apk);
  }
  // une suite est lancée (cran plus bas, reprise) : pas de bouton à côté
  for (const p of [page({ mobile: true }), page()]) { p.perd(); assert.equal(p.journal[0][2], false); }
  const v = page({ legere: true }); v.cache(); v.perd(); assert.equal(v.journal[0][2], false);
});
