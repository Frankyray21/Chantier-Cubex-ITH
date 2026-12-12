// Essais du gestionnaire des formes allégées (js/allege.js) : ce qui pose une forme sur un maillage le temps de la passe
// d'ombres et l'en retire aussitôt. Un faux moteur de rendu tient lieu de three (il note ce que chaque passe d'ombres
// dessinerait) et un faux fil de calcul répond avec le vrai calcul (js/allege-calcul.js, vrai meshoptimizer).
//  1) la forme n'est sur le maillage que pendant la passe d'ombres, même si la passe échoue ;
//  2) ce qui ne s'allège pas est toujours dessiné en entier (os, découpe par texture, sommets changeants, petits objets…) ;
//  3) sommets ou triangles qui changent, géométrie rendue à la carte graphique : la forme est abandonnée et rendue,
//     sans toucher aux sommets qu'elle partage avec le maillage ;
//  4) échelle des maillages et des copies d'un maillage instancié : l'écart permis est tenu dans la scène ;
//  5) un calcul à la fois, le plus lourd d'abord ; fil de calcul en panne : les ombres sont calculées comme avant ;
//  6) sommets et triangles envoyés au calcul (positions compactées sur 16 bits, tranches d'un même tableau de sommets).
//   node --test essais/allege-gestion.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { MeshoptSimplifier as S } from '../vendor/meshopt_simplifier.module.js';
import { formeAllegee } from '../js/allege-calcul.js';
import { installeAllege, extrait, ECART, TRIANGLES_MIN, TRIANGLES_MAX } from '../js/allege.js';
await S.ready;
globalThis.Worker ??= class { };          // le gestionnaire regarde seulement si le navigateur a des fils de calcul

// ---------- maillages d'essai ----------
// cylindre d'axe y à sommets partagés, fermé par deux éventails : 2 × seg × (étages + 1) triangles
function cylindre({ r = 0.1, h = 0.5, seg = 64, etages = 8, Tableau = Uint16Array } = {}) {
  const P = [], I = [];
  for (let j = 0; j <= etages; j++) for (let i = 0; i < seg; i++) { const a = 2 * Math.PI * i / seg; P.push(r * Math.cos(a), h * j / etages, r * Math.sin(a)); }
  for (let j = 0; j < etages; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg, c = a + seg, d = b + seg; I.push(a, c, b, b, c, d); }
  const bas = P.length / 3; P.push(0, 0, 0); const haut = bas + 1; P.push(0, h, 0);
  for (let i = 0; i < seg; i++) { I.push(bas, i, (i + 1) % seg); I.push(haut, etages * seg + (i + 1) % seg, etages * seg + i); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  g.setIndex(new THREE.BufferAttribute(new Tableau(I), 1));
  return g;
}
const triangles = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
const maillage = (g = cylindre(), mat = new THREE.MeshStandardMaterial()) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; return m; };
const estForme = g => /^ombre_/.test(g.name);
// écart permis attendu pour une échelle : sur la grille (pas de 2^(1/16)), au plus l'écart demandé, à moins d'un pas
function surLaGrille(tol, ecart, echelle) {
  const k = Math.log2(tol) * 16;
  assert.ok(Math.abs(k - Math.round(k)) < 1e-6, `écart ${tol} hors de la grille`);
  assert.ok(tol <= ecart / echelle * (1 + 1e-9), `écart ${tol} plus grand que permis (${ecart / echelle})`);
  assert.ok(tol > ecart / echelle * 2 ** (-1 / 16) * (1 - 1e-9), `écart ${tol} plus d'un pas sous le permis (${ecart / echelle})`);
}

// ---------- faux fil de calcul ----------
const calcule = m => { const r = formeAllegee(S, { position: m.position, index: m.index }, m.ecart); return { id: m.id, index: r.index, triangles: r.triangles, composantes: r.composantes, renonces: r.renonces, reserve: false, ms: 1 }; };
function fauxFil({ delai = 0, manuel = false, repond = calcule } = {}) {
  const fil = {
    recus: [], attente: [], termine: false, onmessage: null, onerror: null,
    postMessage(m) {
      fil.recus.push(m);
      const va = () => { if (fil.termine) return; let rep; try { rep = repond(m); } catch (e) { rep = { id: m.id, erreur: e.message }; } fil.onmessage?.({ data: rep }); };
      if (manuel) fil.attente.push(va); else setTimeout(va, delai);
    },
    /** (fil manuel) répond au plus ancien calcul demandé */
    repond() { const va = fil.attente.shift(); if (va) va(); return !!va; },
    terminate() { fil.termine = true; },
  };
  setTimeout(() => { if (!fil.termine) fil.onmessage?.({ data: { pret: true, reserve: false } }); }, 0);
  return fil;
}

// ---------- faux moteur de rendu : la passe d'ombres de three, réduite à ce qu'elle parcourt ----------
function monde(t, options = {}) {
  const passes = [];
  const ombres = {
    enabled: true, autoUpdate: false, needsUpdate: false, piege: null,
    render(lights, scene, camera) {
      if (this.enabled === false) return;
      if (this.autoUpdate === false && this.needsUpdate === false) return;
      if (lights.length === 0) return;
      const vus = []; passes.push(vus);
      const va = o => {
        if (!o.visible) return;
        if (o.isMesh && o.castShadow && o.layers.test(camera.layers)) { vus.push({ o, g: o.geometry, tri: triangles(o.geometry) }); if (this.piege) this.piege(o); }
        for (const c of o.children) va(c);
      };
      va(scene); this.needsUpdate = false;
    },
  };
  const origine = ombres.render, fils = [];
  const creeFil = options.creeFil ?? (() => { const f = fauxFil(options.fil); fils.push(f); return f; });
  const A = installeAllege({ shadowMap: ombres }, { ecart: options.ecart, garde: options.garde ?? true, creeFil });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), lampes = [{}];
  const passe = () => { scene.updateMatrixWorld(true); ombres.needsUpdate = true; ombres.render(lampes, scene, camera); return passes[passes.length - 1]; };
  /** deux passes et le calcul entre les deux : rend ce que la seconde dessine */
  const pret = async () => { passe(); await A.repos(); return passe(); };
  const ajoute = (...l) => { for (const o of l) scene.add(o); return l[0]; };
  t.after(() => A.arrete());            // le fil de calcul garde une minuterie de mise au repos : on la retire
  if (options.demarre !== false) A.demarre();
  return { A, ombres, origine, scene, camera, lampes, passe, pret, passes, fils, ajoute, dessine: (vus, o) => vus.find(v => v.o === o) };
}
const avertissements = async f => {
  const vrai = console.warn, l = []; console.warn = (...a) => l.push(a.join(' '));
  try { await f(); } finally { console.warn = vrai; }
  return l;
};

// ====================== 1) la forme n'est là que le temps de la passe d'ombres ======================
test('une forme allégée est posée sur le maillage pendant la passe d\'ombres, et retirée aussitôt', async t => {
  const M = monde(t), g = cylindre(), m = M.ajoute(maillage(g));
  assert.equal(triangles(g), 1152);
  // première passe : le maillage est vu, dessiné en entier ; rien n'est prêt
  let vus = M.passe();
  assert.equal(M.dessine(vus, m).g, g); assert.equal(m.geometry, g);
  assert.equal(M.A.fiche(g).etat, 'attente');
  const e = await M.A.repos();
  assert.equal(e.pretes, 1); assert.equal(e.erreurs, 0); assert.equal(M.fils.length, 1); assert.equal(M.fils[0].recus.length, 1);
  assert.equal(m.geometry, g, 'hors de la passe, le maillage porte sa géométrie');
  // passe suivante : la forme est dessinée à la place
  vus = M.passe();
  const F = M.dessine(vus, m).g, f = M.A.fiche(g);
  assert.ok(estForme(F)); assert.equal(F, f.forme); assert.equal(f.etat, 'pret');
  assert.equal(m.geometry, g, 'après la passe, le maillage a retrouvé sa géométrie');
  // mêmes sommets (le même tableau, rien de recopié), d'autres triangles, moins nombreux, pris dans ces sommets
  assert.deepEqual(Object.keys(F.attributes), ['position']);
  assert.equal(F.attributes.position, g.attributes.position);
  assert.ok(F.index.array instanceof Uint16Array);
  assert.equal(triangles(F), f.triForme); assert.equal(f.tri, 1152);
  assert.ok(f.triForme <= 1152 * 0.7 && f.triForme >= 12, `${f.triForme} triangles`);
  assert.ok(F.index.array.every(v => v < g.attributes.position.count));
  // c'est bien la forme que donne le calcul pour l'écart envoyé, et cet écart est celui de la scène
  const env = M.fils[0].recus[0];
  surLaGrille(env.ecart, ECART, 1);
  assert.deepEqual([...F.index.array], [...formeAllegee(S, { position: g.attributes.position.array, index: g.index.array }, env.ecart).index]);
  // les comptes
  const s = M.A.etat();
  assert.equal(s.passes, 2); assert.equal(s.poses, 1); assert.equal(s.examinees, 1);
  assert.equal(s.triOrigine, 1152); assert.equal(s.triForme, f.triForme); assert.equal(s.attente, 0); assert.equal(s.calcul, false);
  // autant de passes qu'on veut : toujours la forme pendant, toujours l'origine après
  for (let i = 0; i < 3; i++) { assert.equal(M.dessine(M.passe(), m).g, F); assert.equal(m.geometry, g); }
  assert.equal(M.fils[0].recus.length, 1, 'un seul calcul pour ce maillage');
});

test('la passe d\'ombres échoue en cours de route : chaque maillage retrouve quand même sa géométrie', async t => {
  const M = monde(t), g1 = cylindre(), g2 = cylindre({ r: 0.2 }), a = M.ajoute(maillage(g1)), b = M.ajoute(maillage(g2));
  await M.pret();
  let n = 0;
  M.ombres.piege = () => { if (++n === 2) throw new Error('carte graphique perdue'); };
  assert.throws(() => M.passe(), /carte graphique perdue/);
  assert.equal(a.geometry, g1); assert.equal(b.geometry, g2);
  // et la passe suivante se fait normalement, avec les formes
  M.ombres.piege = null;
  const vus = M.passe();
  assert.ok(estForme(M.dessine(vus, a).g) && estForme(M.dessine(vus, b).g));
  assert.equal(a.geometry, g1); assert.equal(b.geometry, g2);
});

test('une passe d\'ombres demandée pendant une autre ne mélange rien', async t => {
  const M = monde(t), g = cylindre(), m = M.ajoute(maillage(g));
  await M.pret();
  // pendant la passe, quelqu'un redemande une passe (rendu imbriqué) : elle est laissée à three telle quelle
  let dedans = null;
  M.ombres.piege = () => { if (dedans === null) { dedans = 0; M.ombres.needsUpdate = true; M.ombres.render(M.lampes, M.scene, M.camera); dedans = M.passes.length; } };
  const vus = M.passe();
  assert.ok(dedans > 0);
  assert.equal(m.geometry, g);
  assert.ok(estForme(M.dessine(vus, m).g), 'la passe du dehors a bien dessiné la forme');
  M.ombres.piege = null;
  await M.A.repos();
  assert.equal(M.A.etat().examinees, 1, 'la forme posée n\'a pas été prise pour la géométrie d\'un maillage');
  assert.equal(M.fils[0].recus.length, 1);
  assert.ok(estForme(M.dessine(M.passe(), m).g)); assert.equal(m.geometry, g);
});

test('rien avant le démarrage ; rien non plus quand three ne fera pas de passe', async t => {
  const M = monde(t, { demarre: false }), g = cylindre(), m = M.ajoute(maillage(g));
  M.passe(); M.passe();
  assert.equal(M.A.etat().examinees, 0); assert.equal(M.A.etat().actif, false);
  M.A.demarre();
  // ombres à jour, ombres coupées, aucune lampe : three ne dessine rien, la scène n'est pas parcourue
  M.scene.updateMatrixWorld(true);
  M.ombres.needsUpdate = false; M.ombres.render(M.lampes, M.scene, M.camera);
  M.ombres.enabled = false; M.ombres.needsUpdate = true; M.ombres.render(M.lampes, M.scene, M.camera); M.ombres.enabled = true;
  M.ombres.needsUpdate = true; M.ombres.render([], M.scene, M.camera);
  assert.equal(M.A.etat().examinees, 0); assert.equal(M.A.etat().passes, 0); assert.equal(M.passes.length, 2);
  // mise à jour automatique des ombres (réglage de three) : la passe a lieu à chaque image
  M.ombres.autoUpdate = true; M.ombres.needsUpdate = false; M.ombres.render(M.lampes, M.scene, M.camera);
  assert.equal(M.A.etat().examinees, 1);
  await M.A.repos();
  M.ombres.render(M.lampes, M.scene, M.camera);
  assert.ok(estForme(M.passes[M.passes.length - 1][0].g)); assert.equal(m.geometry, g);
});

test('les formes peuvent être mises de côté, toutes ou une à une (essais), puis reprises', async t => {
  const M = monde(t), g1 = cylindre(), g2 = cylindre({ r: 0.2 }), a = M.ajoute(maillage(g1)), b = M.ajoute(maillage(g2));
  await M.pret();
  M.A.emploie(false);
  let vus = M.passe(); assert.equal(M.dessine(vus, a).g, g1); assert.equal(M.dessine(vus, b).g, g2); assert.equal(M.A.etat().emploi, false);
  M.A.emploie((o, g) => o === b && g === g2);
  vus = M.passe(); assert.equal(M.dessine(vus, a).g, g1); assert.ok(estForme(M.dessine(vus, b).g));
  M.A.emploie(true);
  vus = M.passe(); assert.ok(estForme(M.dessine(vus, a).g) && estForme(M.dessine(vus, b).g));
  assert.equal(a.geometry, g1); assert.equal(b.geometry, g2);
});

test('arrete() rend à three sa passe d\'ombres et arrête le fil de calcul', async t => {
  const M = monde(t, { fil: { manuel: true } }), g = cylindre(), m = M.ajoute(maillage(g));
  M.passe(); await new Promise(r => setTimeout(r, 5));
  assert.equal(M.fils[0].recus.length, 1);
  const repos = M.A.repos();
  M.A.arrete();
  assert.equal((await repos).actif, false, 'ceux qui attendaient le repos sont prévenus');
  assert.equal(M.ombres.render, M.origine); assert.equal(M.fils[0].termine, true);
  assert.equal(M.dessine(M.passe(), m).g, g); assert.equal(M.A.fiche(g).etat, 'non');
});

// ====================== 2) ce qui ne s'allège pas ======================
test('toujours dessinés en entier : os, découpe par texture, matériaux multiples, sommets changeants, petits objets', async t => {
  const M = monde(t), temoin = M.ajoute(maillage());
  const cas = {};
  const mat = p => Object.assign(new THREE.MeshStandardMaterial(), p);
  cas['maillage à os'] = (() => { const m = new THREE.SkinnedMesh(cylindre(), mat({})); m.castShadow = true; return m; })();
  cas['découpe par texture (alphaTest)'] = maillage(cylindre(), mat({ alphaTest: 0.5 }));
  cas['alphaToCoverage'] = maillage(cylindre(), mat({ alphaToCoverage: true }));
  cas['relief déplacé par texture'] = maillage(cylindre(), mat({ displacementMap: new THREE.Texture() }));
  cas['fil de fer'] = maillage(cylindre(), mat({ wireframe: true }));
  cas['plans de coupe des ombres'] = maillage(cylindre(), mat({ clipShadows: true, clippingPlanes: [new THREE.Plane()] }));
  cas['plusieurs matériaux'] = maillage(cylindre(), [mat({}), mat({})]);
  cas['maillage par lots'] = (() => { const m = maillage(); m.isBatchedMesh = true; return m; })();
  cas['matériau d\'ombre à part'] = (() => { const m = maillage(); m.customDepthMaterial = new THREE.MeshDepthMaterial(); return m; })();
  cas['matériau de distance à part'] = (() => { const m = maillage(); m.customDistanceMaterial = new THREE.MeshDistanceMaterial(); return m; })();
  cas['formes clés'] = (() => { const m = maillage(); m.morphTargetInfluences = [0]; return m; })();
  cas['géométrie à formes clés'] = (() => { const g = cylindre(), m = maillage(g); g.morphAttributes.position = [g.attributes.position.clone()]; return m; })();   // ajoutées après coup : le maillage n'en sait rien
  assert.equal(cas['géométrie à formes clés'].morphTargetInfluences, undefined);
  cas['sommets déclarés changeants (boyau simulé)'] = (() => { const g = cylindre(); g.attributes.position.setUsage(THREE.DynamicDrawUsage); return maillage(g); })();
  cas['dessin partiel (drawRange)'] = (() => { const g = cylindre(); g.setDrawRange(0, 900); return maillage(g); })();
  cas['dessin partiel depuis un autre début'] = (() => { const g = cylindre(); g.setDrawRange(3, Infinity); return maillage(g); })();
  cas['nombre de coins non multiple de 3'] = (() => { const g = cylindre(); g.setIndex(new THREE.BufferAttribute(Uint16Array.from([...g.index.array, 0]), 1)); return maillage(g); })();
  cas['petit objet'] = maillage(cylindre({ seg: 16, etages: 8 }));             // 288 triangles
  cas['sommets à 2 coordonnées'] = (() => { const g = cylindre(); const p = g.attributes.position; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2)); return maillage(g); })();
  cas['géométrie instanciée'] = (() => { const g = new THREE.InstancedBufferGeometry().copy(cylindre()); return maillage(g); })();
  assert.equal(triangles(cas['petit objet'].geometry), 288); assert.ok(288 < TRIANGLES_MIN);
  for (const m of Object.values(cas)) M.ajoute(m);
  const vus = await M.pret(), vus2 = M.passe();
  assert.ok(estForme(M.dessine(vus, temoin).g), 'le témoin, lui, est allégé');
  for (const [nom, m] of Object.entries(cas)) {
    assert.equal(M.dessine(vus, m).g, m.geometry, nom); assert.equal(M.dessine(vus2, m).g, m.geometry, nom);
    assert.ok(!estForme(m.geometry), nom);
  }
  assert.equal(M.fils[0].recus.length, 1, 'un seul calcul : celui du témoin');
  assert.equal(M.A.etat().pretes, 1); assert.equal(M.A.etat().attente, 0);
});

test('seuils : 300 triangles tout juste s\'allègent, au-delà d\'un million non', async t => {
  const M = monde(t, { fil: { repond: m => ({ id: m.id, index: null, triangles: { origine: 0, forme: 0 }, composantes: 0, renonces: 0, reserve: false, ms: 0 }) } });
  assert.equal(TRIANGLES_MIN, 300); assert.equal(TRIANGLES_MAX, 1000000);
  const juste = M.ajoute(maillage(cylindre({ seg: 30, etages: 4 }))), sous = M.ajoute(maillage(cylindre({ seg: 13, etages: 10 })));
  assert.equal(triangles(juste.geometry), 300); assert.equal(triangles(sous.geometry), 286);
  // un million de triangles : seule la taille compte ici, les sommets peuvent être quelconques
  const mk = n => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(n * 3), 1)); return maillage(g); };
  const max = M.ajoute(mk(TRIANGLES_MAX)), trop = M.ajoute(mk(TRIANGLES_MAX + 1));
  M.passe(); await M.A.repos();
  assert.deepEqual(M.fils[0].recus.map(m => m.index.length / 3).sort((a, b) => a - b), [300, TRIANGLES_MAX]);
  assert.equal(M.A.fiche(sous.geometry).etat, 'non'); assert.equal(M.A.fiche(trop.geometry).etat, 'non');
  assert.equal(M.A.fiche(juste.geometry).etat, 'non'); assert.equal(M.A.etat().sansGain, 2, 'rien à gagner : dit par le calcul, pas par le seuil');
  assert.equal(M.A.fiche(max.geometry).tri, TRIANGLES_MAX);
});

test('ne portent pas ombre, cachés, ou sur une autre couche : pas même examinés', async t => {
  const M = monde(t);
  const sans = M.ajoute(maillage()); sans.castShadow = false;
  const cache = M.ajoute(maillage()); cache.visible = false;
  const groupe = new THREE.Group(); groupe.visible = false; const dedans = maillage(); groupe.add(dedans); M.ajoute(groupe);
  const couche = M.ajoute(maillage()); couche.layers.set(1);
  const ligne = new THREE.Line(cylindre()); ligne.castShadow = true; M.ajoute(ligne);
  M.passe(); await M.A.repos(); M.passe();
  assert.equal(M.A.etat().examinees, 0); assert.equal(M.fils.length, 0, 'aucun fil de calcul lancé pour rien');
  // ils reviennent : ils sont pris à ce moment-là
  cache.visible = true; groupe.visible = true; couche.layers.set(0); sans.castShadow = true;
  const vus = await M.pret();
  for (const m of [sans, cache, dedans, couche]) assert.ok(estForme(M.dessine(vus, m).g));
  assert.equal(M.A.etat().examinees, 4);
});

test('une géométrie partagée : allégée sur le maillage qui s\'y prête, entière sur l\'autre', async t => {
  const M = monde(t), g = cylindre();
  const plein = M.ajoute(maillage(g)), decoupe = M.ajoute(maillage(g, Object.assign(new THREE.MeshStandardMaterial(), { alphaTest: 0.5 })));
  const vus = await M.pret();
  assert.ok(estForme(M.dessine(vus, plein).g)); assert.equal(M.dessine(vus, decoupe).g, g);
  assert.equal(M.fils[0].recus.length, 1); assert.equal(M.A.etat().examinees, 1);
  // une géométrie vue d'abord sur un maillage qui ne s'y prête pas, puis sur un autre : calculée à ce moment-là
  const g2 = cylindre({ r: 0.3 }), os = new THREE.SkinnedMesh(g2, new THREE.MeshStandardMaterial()); os.castShadow = true; M.ajoute(os);
  M.passe(); await M.A.repos();
  assert.equal(M.fils[0].recus.length, 1); assert.equal(M.A.fiche(g2).etat, 'attente');
  const rigide = M.ajoute(maillage(g2));
  const v2 = await M.pret();
  assert.ok(estForme(M.dessine(v2, rigide).g)); assert.equal(M.dessine(v2, os).g, g2);
});

// ====================== 3) sommets qui changent, géométries rendues ======================
test('sommets changés avant le calcul : la géométrie n\'est pas calculée', async t => {
  const M = monde(t), g = cylindre(), m = M.ajoute(maillage(g));
  M.passe();
  g.attributes.position.needsUpdate = true;              // le boyau s'est posé entre la passe et le calcul
  const e = await M.A.repos();
  assert.equal(e.mouvantes, 1); assert.equal(e.pretes, 0); assert.equal(M.A.fiche(g).etat, 'non');
  assert.equal(M.fils.length, 0, 'rien n\'a été envoyé au fil de calcul');
  for (let i = 0; i < 3; i++) assert.equal(M.dessine(M.passe(), m).g, g);
  await M.A.repos(); assert.equal(M.fils.length, 0, 'et elle ne sera plus proposée');
});

test('sommets changés pendant le calcul : le résultat est jeté', async t => {
  const M = monde(t, { fil: { manuel: true } }), g = cylindre(), m = M.ajoute(maillage(g)), autre = M.ajoute(maillage(cylindre({ r: 0.05, seg: 32 })));   // le plus lourd (g) part le premier
  M.passe(); await new Promise(r => setTimeout(r, 5));
  const f = M.fils[0]; assert.equal(f.recus.length, 1);
  assert.equal(M.A.fiche(g).etat, 'calcul');
  g.computeBoundingSphere(); g.computeBoundingBox();
  assert.equal(M.dessine(M.passe(), m).g, g, 'pendant le calcul, le maillage est dessiné en entier');
  // une réponse qui n'est pas celle du calcul en cours est ignorée
  f.onmessage({ data: { id: 77, index: Uint16Array.of(0, 1, 2), triangles: { origine: 1152, forme: 1 }, composantes: 1, renonces: 0, reserve: false, ms: 0 } });
  assert.equal(M.A.fiche(g).etat, 'calcul'); assert.equal(M.A.etat().pretes, 0); assert.equal(f.recus.length, 1);
  g.attributes.position.needsUpdate = true;
  f.repond(); await new Promise(r => setTimeout(r, 5));
  assert.equal(M.A.fiche(g).etat, 'non'); assert.equal(M.A.etat().mouvantes, 1); assert.equal(M.A.etat().pretes, 0);
  // le suivant est parti quand même
  assert.equal(f.recus.length, 2); f.repond(); await M.A.repos();
  const vus = M.passe();
  assert.equal(M.dessine(vus, m).g, g); assert.ok(estForme(M.dessine(vus, autre).g));
});

test('sommets ou triangles changés après coup : la forme est abandonnée pour de bon et rendue sans toucher aux sommets', async t => {
  for (const [nom, change] of [
    ['sommets déplacés', g => { g.attributes.position.setY(0, 0.01); g.attributes.position.needsUpdate = true; }],
    ['tableau de sommets remplacé', g => { g.setAttribute('position', g.attributes.position.clone()); }],
    ['liste de triangles modifiée', g => { g.index.needsUpdate = true; }],
    ['liste de triangles remplacée', g => { g.setIndex(g.index.clone()); }],
    ['liste de triangles retirée', g => { g.setIndex(null); }],
    ['dessin devenu partiel', g => { g.setDrawRange(0, 300); }],
  ]) {
    const M = monde(t), g = cylindre(), m = M.ajoute(maillage(g));
    const vus = await M.pret(), F = M.dessine(vus, m).g, sommets = g.attributes.position;
    assert.ok(estForme(F), nom);
    let rendue = null;
    F.addEventListener('dispose', () => { rendue = Object.keys(F.attributes); });
    change(g);
    assert.equal(M.dessine(M.passe(), m).g, g, nom);
    // three, en rendant une géométrie, rend tous ses tableaux de sommets : la forme n'en a plus à ce moment-là
    assert.deepEqual(rendue, [], nom + ' : la forme est rendue à la carte graphique, sans les sommets du maillage');
    assert.ok(sommets.array.length > 0);
    const e = M.A.etat();
    assert.equal(e.pretes, 0, nom); assert.equal(e.mouvantes, 1, nom); assert.equal(e.triOrigine, 0, nom); assert.equal(e.triForme, 0, nom);
    assert.equal(M.A.fiche(g).etat, 'non', nom); assert.equal(M.A.fiche(g).forme, null, nom);
    // plus jamais calculée, même si elle ne bouge plus
    for (let i = 0; i < 3; i++) { assert.equal(M.dessine(M.passe(), m).g, g, nom); await M.A.repos(); }
    assert.equal(M.fils[0].recus.length, 1, nom);
    assert.equal(g._listeners?.dispose?.length || 0, 0, nom + ' : plus rien n\'écoute cette géométrie');
    M.A.arrete();
  }
});

test('géométrie rendue à la carte graphique (dispose) : en attente, pendant le calcul, ou prête', async t => {
  // en attente : elle sort de la file, rien n'est envoyé
  {
    const M = monde(t), g = cylindre(), m = M.ajoute(maillage(g));
    M.passe(); g.dispose();
    await M.A.repos();
    assert.equal(M.fils.length, 0); assert.equal(M.A.fiche(g).etat, 'non'); assert.equal(g._listeners?.dispose?.length || 0, 0);
    assert.equal(M.dessine(M.passe(), m).g, g);
    M.A.arrete();
  }
  // pendant le calcul : le résultat est ignoré, le calcul suivant part
  {
    const M = monde(t, { fil: { manuel: true } }), g = cylindre(), m = M.ajoute(maillage(g)), autre = M.ajoute(maillage(cylindre({ r: 0.05, seg: 32 })));   // le plus lourd (g) part le premier
    M.passe(); await new Promise(r => setTimeout(r, 5));
    g.dispose();
    assert.equal(M.A.fiche(g).etat, 'non');
    M.fils[0].repond(); await new Promise(r => setTimeout(r, 5));
    assert.equal(M.A.etat().pretes, 0); assert.equal(M.A.etat().mouvantes, 0); assert.equal(M.fils[0].recus.length, 2);
    M.fils[0].repond(); await M.A.repos();
    const vus = M.passe();
    assert.equal(M.dessine(vus, m).g, g); assert.ok(estForme(M.dessine(vus, autre).g));
    assert.equal(M.A.etat().pretes, 1);
    M.A.arrete();
  }
  // prête : la forme est rendue avec elle, sans ses sommets (three les rend lui-même avec la géométrie d'origine)
  {
    const M = monde(t), g = cylindre(), m = M.ajoute(maillage(g));
    const F = M.dessine(await M.pret(), m).g;
    let rendue = null; F.addEventListener('dispose', () => { rendue = Object.keys(F.attributes); });
    g.dispose();
    assert.deepEqual(rendue, []); assert.equal(M.A.etat().pretes, 0); assert.equal(M.A.fiche(g).etat, 'non');
    assert.equal(g._listeners?.dispose?.length || 0, 0);
    // la géométrie resservie ensuite (three la renvoie à la carte graphique) est dessinée en entier
    assert.equal(M.dessine(M.passe(), m).g, g); await M.A.repos(); assert.equal(M.fils[0].recus.length, 1);
    M.A.arrete();
  }
});

test('le volume englobant de la forme est celui du maillage, même calculé plus tard', async t => {
  const M = monde(t), g = cylindre(), m = M.ajoute(maillage(g));
  assert.equal(g.boundingSphere, null);
  let F = M.dessine(await M.pret(), m).g;
  assert.equal(F.boundingSphere, null); assert.equal(F.boundingBox, null);
  g.computeBoundingSphere(); g.computeBoundingBox();
  F = M.dessine(M.passe(), m).g;
  assert.equal(F.boundingSphere, g.boundingSphere); assert.equal(F.boundingBox, g.boundingBox);
  // recalculé (objet remplacé) : suivi aussi
  g.boundingSphere = g.boundingSphere.clone(); M.passe();
  assert.equal(F.boundingSphere, g.boundingSphere);
  // déjà calculé avant la forme : partagé dès le départ
  const g2 = cylindre({ r: 0.2 }); g2.computeBoundingSphere(); const m2 = M.ajoute(maillage(g2));
  const F2 = M.dessine(await M.pret(), m2).g;
  assert.equal(F2.boundingSphere, g2.boundingSphere);
});

// ====================== 4) échelle ======================
test('l\'écart permis est tenu dans la scène : il est divisé par l\'échelle du maillage', async t => {
  for (const ech of [1, 2, 0.01, 0.37, 25.4]) {
    const M = monde(t), g = cylindre(), m = M.ajoute(maillage(g));
    m.scale.setScalar(ech); m.rotation.set(0.3, 1.1, -0.7);
    const vus = await M.pret();
    surLaGrille(M.fils[0].recus[0].ecart, ECART, ech);
    // 5 mm à l'échelle 0,01 font 0,5 unité du maillage : bien plus que son rayon, il ne reste presque rien, ou rien
    if (ech >= 0.3) assert.ok(estForme(M.dessine(vus, m).g), 'échelle ' + ech);
    // la même pose redonne toujours la forme, aussi après d'autres rotations (l'échelle lue varie au dernier chiffre)
    if (M.A.fiche(g).etat === 'pret') for (let i = 0; i < 20; i++) { m.rotation.set(i * 0.37, i * 1.3, i * 0.11); assert.ok(estForme(M.dessine(M.passe(), m).g), `échelle ${ech}, rotation ${i}`); }
    M.A.arrete();
  }
  // échelle non uniforme et parent agrandi : c'est le plus grand agrandissement qui compte
  const M = monde(t), g = cylindre(), parent = new THREE.Group(), m = maillage(g);
  parent.scale.set(2, 2, 2); m.scale.set(1, 3, 0.5); parent.add(m); M.ajoute(parent);
  await M.pret();
  surLaGrille(M.fils[0].recus[0].ecart, ECART, 6);
  // écart choisi à l'installation
  const M2 = monde(t, { ecart: 0.02 }), m2 = M2.ajoute(maillage());
  await M2.pret(); surLaGrille(M2.fils[0].recus[0].ecart, 0.02, 1); assert.ok(M2.fils[0].recus[0].ecart > ECART * 3);
});

test('une géométrie portée à plusieurs échelles : la plus grande décide ; un maillage agrandi après coup est dessiné en entier', async t => {
  const M = monde(t), g = cylindre(), petit = M.ajoute(maillage(g)), grand = M.ajoute(maillage(g));
  grand.scale.setScalar(3);
  let vus = await M.pret();
  assert.equal(M.fils[0].recus.length, 1); surLaGrille(M.fils[0].recus[0].ecart, ECART, 3);
  assert.ok(estForme(M.dessine(vus, petit).g) && estForme(M.dessine(vus, grand).g));
  // dans la marge de la grille (moins de 4 %) : la forme sert encore ; au-delà, l'écart serait dépassé
  const marge = M.A.fiche(g).echelleMax; assert.ok(marge >= 3 && marge < 3 * 1.045, 'échelle admise ' + marge);
  grand.scale.setScalar(marge * 0.999); vus = M.passe(); assert.ok(estForme(M.dessine(vus, grand).g));
  grand.scale.setScalar(marge * 1.001); vus = M.passe();
  assert.equal(M.dessine(vus, grand).g, g); assert.ok(estForme(M.dessine(vus, petit).g));
  grand.scale.setScalar(10); petit.scale.setScalar(0.2); vus = M.passe();
  assert.equal(M.dessine(vus, grand).g, g); assert.ok(estForme(M.dessine(vus, petit).g));
  // revenu à sa taille : la forme sert de nouveau (elle n'a pas été abandonnée)
  grand.scale.setScalar(3); assert.ok(estForme(M.dessine(M.passe(), grand).g));
  assert.equal(M.fils[0].recus.length, 1);
});

test('un maillage d\'échelle nulle n\'entre pas dans la file ; il y entre quand il reprend sa taille', async t => {
  const M = monde(t), g = cylindre(), m = M.ajoute(maillage(g));
  m.scale.setScalar(0);
  M.passe(); await M.A.repos(); M.passe(); await M.A.repos();
  assert.equal(M.fils.length, 0); assert.equal(M.A.fiche(g).etat, 'attente'); assert.equal(M.A.etat().attente, 0);
  m.scale.setScalar(1);
  assert.ok(estForme(M.dessine(await M.pret(), m).g));
  assert.ok(Number.isFinite(M.fils[0].recus[0].ecart)); surLaGrille(M.fils[0].recus[0].ecart, ECART, 1);
});

test('maillage instancié (patins de chenille) : allégé, l\'échelle de ses copies comprise', async t => {
  const M = monde(t), g = cylindre();
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial(), 5); m.castShadow = true;
  const T = new THREE.Matrix4();
  for (let i = 0; i < 5; i++) { T.compose(new THREE.Vector3(i, 0, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(i, 2 * i, 0.5)), new THREE.Vector3(1, i === 3 ? 2 : 1, 0.5)); m.setMatrixAt(i, T); }
  m.scale.setScalar(1.5); M.ajoute(m);
  let vus = await M.pret();
  assert.ok(estForme(M.dessine(vus, m).g)); assert.equal(m.geometry, g);
  surLaGrille(M.fils[0].recus[0].ecart, ECART, 3);                       // 1,5 pour le maillage × 2 pour sa plus grande copie
  // une copie agrandie après coup : le maillage est redessiné en entier, puis de nouveau allégé quand elle revient
  for (const axes of [[4, 1, 1], [1, 4, 1], [1, 1, 4]]) {
    T.makeScale(...axes); m.setMatrixAt(4, T); m.instanceMatrix.needsUpdate = true;
    assert.equal(M.dessine(M.passe(), m).g, g, 'copie agrandie ' + axes);
    T.makeScale(1, 1, 1); m.setMatrixAt(4, T); m.instanceMatrix.needsUpdate = true;
    assert.ok(estForme(M.dessine(M.passe(), m).g));
  }
  // moins de copies dessinées : seules celles-là comptent
  T.makeScale(9, 9, 9); m.setMatrixAt(4, T); m.instanceMatrix.needsUpdate = true; m.count = 4;
  assert.ok(estForme(M.dessine(M.passe(), m).g));
  m.count = 5; assert.equal(M.dessine(M.passe(), m).g, g);
  // aucune copie : rien à calculer pour lui
  const g2 = cylindre({ r: 0.3 }), vide = new THREE.InstancedMesh(g2, new THREE.MeshStandardMaterial(), 3); vide.castShadow = true; vide.count = 0; M.ajoute(vide);
  M.passe(); await M.A.repos();
  assert.equal(M.fils[0].recus.length, 1); assert.equal(M.A.fiche(g2).etat, 'attente');
});

// ====================== 5) le fil de calcul ======================
test('un calcul à la fois, le plus lourd d\'abord (triangles × copies × passes où il a été vu)', async t => {
  const M = monde(t, { fil: { manuel: true } });
  const leger = M.ajoute(maillage(cylindre({ seg: 32, etages: 8 })));           // 576 triangles
  const moyen = M.ajoute(maillage(cylindre({ seg: 64, etages: 8 })));           // 1 152
  const lourd = M.ajoute(maillage(cylindre({ seg: 96, etages: 12 })));          // 2 496
  const copies = new THREE.InstancedMesh(cylindre({ seg: 40, etages: 8 }), new THREE.MeshStandardMaterial(), 6); copies.castShadow = true; M.ajoute(copies);   // 720 × 6 = 4 320
  const T = new THREE.Matrix4(); for (let i = 0; i < 6; i++) copies.setMatrixAt(i, T.makeTranslation(i, 0, 0));
  M.passe(); await new Promise(r => setTimeout(r, 5));
  const f = M.fils[0], tri = m => m.index.length / 3;
  assert.equal(f.recus.length, 1, 'un seul calcul en cours'); assert.equal(tri(f.recus[0]), 720);
  // un nouveau venu, vu dans trois passes pendant ce calcul, passe devant ceux qui n'ont été vus qu'une fois de plus
  const tardif = M.ajoute(maillage(cylindre({ seg: 48, etages: 8 })));          // 864 × 3 passes = 2 592 ; le lourd : 2 496 × 4
  M.passe(); M.passe(); M.passe();
  assert.equal(f.recus.length, 1);
  const ordre = [];
  while (f.repond()) { await new Promise(r => setTimeout(r, 2)); assert.ok(f.attente.length <= 1, 'jamais deux calculs à la fois'); if (f.recus.length > ordre.length + 1) ordre.push(tri(f.recus[f.recus.length - 1])); }
  assert.deepEqual(ordre, [2496, 1152, 864, 576]);
  await M.A.repos();
  assert.equal(M.A.etat().pretes, 5); assert.equal(M.fils.length, 1);
  const vus = M.passe();
  for (const m of [leger, moyen, lourd, copies, tardif]) assert.ok(estForme(M.dessine(vus, m).g));
});

test('rien à gagner : la géométrie reste entière et n\'est plus proposée', async t => {
  // un cube subdivisé n'a rien à perdre à 5 mm ? si : ses faces planes se réduisent. Un nuage de triangles épars, non.
  const g = new THREE.BufferGeometry(), P = [];
  let s = 7; const alea = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 400; i++) { const x = alea() * 4, y = alea() * 4, z = alea() * 4; P.push(x, y, z, x + 0.2, y, z, x, y + 0.2, z + 0.1); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  const M = monde(t), m = M.ajoute(maillage(g));
  const vus = await M.pret();
  assert.equal(M.dessine(vus, m).g, g); assert.equal(M.A.etat().sansGain, 1); assert.equal(M.A.fiche(g).etat, 'non');
  assert.equal(M.fils[0].recus[0].index, null, 'géométrie sans liste de triangles : envoyée telle quelle');
  M.passe(); await M.A.repos(); assert.equal(M.fils[0].recus.length, 1);
  assert.equal(g._listeners?.dispose?.length || 0, 0);
});

test('le fil de calcul ne démarre pas : un avertissement, les ombres sont calculées comme avant', async t => {
  let essais = 0;
  const M = monde(t, { creeFil: () => { essais++; throw new Error('modules refusés'); } }), g = cylindre(), m = M.ajoute(maillage(g)), m2 = M.ajoute(maillage(cylindre({ r: 0.3 })));
  const dits = await avertissements(async () => { M.passe(); await M.A.repos(); });
  assert.equal(dits.length, 1); assert.match(dits[0], /modules refusés/); assert.match(dits[0], /comme avant/);
  const e = M.A.etat();
  assert.equal(e.calcule, false); assert.equal(e.panne, 'modules refusés'); assert.equal(e.attente, 0);
  const tus = await avertissements(async () => { for (let i = 0; i < 3; i++) { const vus = M.passe(); assert.equal(M.dessine(vus, m).g, g); await M.A.repos(); } });
  assert.equal(tus.length, 0, 'dit une seule fois'); assert.equal(essais, 1, 'pas de nouvel essai');
  assert.equal(M.A.fiche(g).etat, 'non'); assert.equal(g._listeners?.dispose?.length || 0, 0); assert.equal(m2.geometry._listeners?.dispose?.length || 0, 0);
  // et la scène n'est même plus parcourue (rien de prêt, rien à calculer)
  const n = M.A.etat().examinees; M.ajoute(maillage(cylindre({ r: 0.4 }))); M.passe();
  assert.equal(M.A.etat().examinees, n); assert.equal(M.A.etat().passes, e.passes);
});

test('navigateur sans fil de calcul : dit au démarrage, la scène n\'est jamais parcourue', async t => {
  const vrai = globalThis.Worker; delete globalThis.Worker;
  try {
    const M = monde(t, { demarre: false }), g = cylindre(), m = M.ajoute(maillage(g));
    const dits = await avertissements(async () => { M.A.demarre(); });
    assert.equal(dits.length, 1); assert.match(dits[0], /pas de fil de calcul/);
    assert.equal(M.dessine(M.passe(), m).g, g);
    assert.equal(M.A.etat().examinees, 0); assert.equal(M.fils.length, 0); assert.equal((await M.A.repos()).calcule, false);
  } finally { globalThis.Worker = vrai; }
});

test('le fil de calcul tombe en route : les formes déjà prêtes continuent de servir, le reste est dessiné en entier', async t => {
  const M = monde(t, { fil: { manuel: true } });
  const a = M.ajoute(maillage(cylindre({ seg: 96, etages: 12 }))), b = M.ajoute(maillage(cylindre({ seg: 64, etages: 8 }))), c = M.ajoute(maillage(cylindre({ seg: 32, etages: 8 })));
  M.passe(); await new Promise(r => setTimeout(r, 5));
  const f = M.fils[0]; f.repond(); await new Promise(r => setTimeout(r, 5));
  assert.equal(M.A.etat().pretes, 1); assert.equal(M.A.fiche(b.geometry).etat, 'calcul');
  let empeche = false;
  const dits = await avertissements(async () => { f.onerror({ message: 'mémoire épuisée', preventDefault() { empeche = true; } }); });
  assert.equal(dits.length, 1); assert.match(dits[0], /mémoire épuisée/); assert.ok(empeche);
  assert.equal(f.termine, true);
  const e = await M.A.repos();
  assert.equal(e.calcule, false); assert.equal(e.pretes, 1); assert.equal(e.attente, 0); assert.equal(e.calcul, false);
  for (let i = 0; i < 2; i++) {
    const vus = M.passe();
    assert.ok(estForme(M.dessine(vus, a).g)); assert.equal(M.dessine(vus, b).g, b.geometry); assert.equal(M.dessine(vus, c).g, c.geometry);
  }
  assert.equal(M.A.fiche(b.geometry).etat, 'non'); assert.equal(M.A.fiche(c.geometry).etat, 'non');
  assert.equal(M.fils.length, 1, 'le fil n\'est pas relancé');
  // un nouvel objet n'entre plus dans la file (rien n'est retenu de lui)
  const neuf = M.ajoute(maillage(cylindre({ r: 0.3 })));
  assert.equal(M.dessine(M.passe(), neuf).g, neuf.geometry); await M.A.repos();
  assert.equal(M.A.etat().attente, 0); assert.equal(neuf.geometry._listeners?.dispose?.length || 0, 0); assert.equal(M.fils.length, 1);
  // une réponse arrivée trop tard est ignorée
  f.termine = false; f.repond(); await new Promise(r => setTimeout(r, 5));
  assert.equal(M.A.etat().pretes, 1); assert.equal(M.dessine(M.passe(), b).g, b.geometry);
});

test('calculs en erreur : la géométrie reste entière ; à la troisième erreur de suite, plus de calcul', async t => {
  const refuse = new Set();
  const M = monde(t, { fil: { repond: m => { if (refuse.has(m.index.length / 3)) throw new Error('maillage illisible'); return calcule(m); } } });
  const mk = (seg, etages) => M.ajoute(maillage(cylindre({ seg, etages })));
  // deux erreurs, un succès, deux erreurs, un succès (du plus lourd au plus léger) : jamais trois erreurs de suite
  const E1 = mk(100, 12), E2 = mk(96, 12), bon = mk(64, 8), E3 = mk(40, 8), E4 = mk(32, 8), bon2 = mk(36, 5);
  for (const m of [E1, E2, E3, E4]) refuse.add(triangles(m.geometry));
  let dits = await avertissements(async () => { M.passe(); await M.A.repos(); });
  let e = M.A.etat();
  assert.deepEqual(M.fils[0].recus.map(m => m.index.length / 3), [2600, 2496, 1152, 720, 576, 432]);
  assert.equal(dits.length, 0); assert.equal(e.erreurs, 4); assert.equal(e.pretes, 2); assert.equal(e.calcule, true); assert.equal(e.erreur, 'maillage illisible');
  let vus = M.passe();
  assert.ok(estForme(M.dessine(vus, bon).g) && estForme(M.dessine(vus, bon2).g));
  for (const m of [E1, E2, E3, E4]) { assert.equal(M.dessine(vus, m).g, m.geometry); assert.equal(M.A.fiche(m.geometry).etat, 'non'); assert.equal(m.geometry._listeners?.dispose?.length || 0, 0); }
  // trois erreurs de suite : panne, le quatrième n'est pas tenté
  const B = [mk(90, 12), mk(80, 12), mk(70, 12), mk(60, 12)]; for (const m of B) refuse.add(triangles(m.geometry));
  dits = await avertissements(async () => { M.passe(); await M.A.repos(); });
  e = M.A.etat();
  assert.equal(dits.length, 1); assert.match(dits[0], /maillage illisible/);
  assert.equal(e.calcule, false); assert.equal(e.erreurs, 7); assert.equal(M.fils[0].recus.length, 9); assert.equal(M.fils[0].termine, true); assert.equal(e.attente, 0);
  vus = M.passe();
  assert.ok(estForme(M.dessine(vus, bon).g), 'les formes déjà prêtes servent toujours');
  for (const m of B) { assert.equal(M.dessine(vus, m).g, m.geometry); assert.equal(M.A.fiche(m.geometry).etat, 'non'); }
});

test('sommets illisibles au moment de l\'envoi : cette géométrie est écartée, les autres sont calculées', async t => {
  const M = monde(t), g = cylindre(), m = M.ajoute(maillage(g)), autre = M.ajoute(maillage(cylindre({ seg: 32, etages: 8 })));
  M.passe();
  const p = g.attributes.position; p.array = null;       // tableau rendu à la mémoire après l'envoi à la carte graphique
  const e = await M.A.repos();
  assert.equal(e.erreurs, 1); assert.equal(e.pretes, 1); assert.equal(e.calcule, true); assert.equal(M.A.fiche(g).etat, 'non');
  const vus = M.passe();
  assert.equal(M.dessine(vus, m).g, g); assert.ok(estForme(M.dessine(vus, autre).g));
});

test('après 30 s sans travail, le fil de calcul est arrêté ; il repart pour un nouvel objet', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pas = async ms => { t.mock.timers.tick(ms); await Promise.resolve(); };
  const M = monde(t), g = cylindre(), m = M.ajoute(maillage(g));
  M.passe();
  for (let i = 0; i < 6; i++) await pas(1);
  assert.equal(M.A.etat().pretes, 1); assert.equal(M.fils.length, 1); assert.equal(M.fils[0].termine, false); assert.equal(M.A.etat().filPret, true);
  await pas(29000); assert.equal(M.fils[0].termine, false, 'encore là avant 30 s');
  await pas(1100); assert.equal(M.fils[0].termine, true, 'arrêté après 30 s'); assert.equal(M.A.etat().filPret, false);
  assert.ok(estForme(M.dessine(M.passe(), m).g), 'les formes prêtes servent sans le fil');
  // un nouvel objet : un nouveau fil
  const m2 = M.ajoute(maillage(cylindre({ r: 0.3 })));
  M.passe(); for (let i = 0; i < 6; i++) await pas(1);
  assert.equal(M.fils.length, 2); assert.equal(M.fils[1].termine, false);
  assert.ok(estForme(M.dessine(M.passe(), m2).g));
  // du travail arrivé avant les 30 s : le fil n'est pas arrêté sous lui
  await pas(20000);
  M.ajoute(maillage(cylindre({ r: 0.4 }))); M.passe(); for (let i = 0; i < 6; i++) await pas(1);
  await pas(15000); assert.equal(M.fils[1].termine, false, 'les 30 s repartent du dernier travail');
  await pas(16000); assert.equal(M.fils[1].termine, true);
  assert.equal(M.fils.length, 2);
});

test('la liste de triangles quitte la mémoire vive une fois sur la carte graphique (sauf pour les essais)', async t => {
  for (const garde of [false, true]) {
    const M = monde(t, { garde }), g = cylindre(), m = M.ajoute(maillage(g));
    const F = M.dessine(await M.pret(), m).g, n = F.index.count;
    assert.ok(F.index.array.length === n);
    F.index.onUploadCallback();                           // ce que three appelle après l'envoi à la carte graphique
    assert.equal(F.index.array === null, !garde); assert.equal(F.index.count, n);
    assert.ok(g.index.array.length > 0 && g.attributes.position.array.length > 0, 'les tableaux du maillage ne sont pas touchés');
    assert.ok(estForme(M.dessine(M.passe(), m).g));
    M.A.arrete();
  }
});

// ====================== 6) sommets et triangles envoyés au calcul ======================
test('extrait : copie des sommets et des triangles, quelle que soit leur forme en mémoire', () => {
  const g = cylindre(), P = g.attributes.position, n = P.count;
  // liste de triangles sur 16 bits : envoyée sur 32 bits, copie indépendante
  let x = extrait(g);
  assert.ok(x.position instanceof Float32Array && x.position.buffer !== P.array.buffer); assert.deepEqual([...x.position], [...P.array]);
  assert.ok(x.index instanceof Uint32Array); assert.deepEqual([...x.index], [...g.index.array]); assert.equal(x.glob, null);
  // sans liste de triangles
  const nu = g.toNonIndexed(); x = extrait(nu);
  assert.equal(x.index, null); assert.equal(x.glob, null); assert.deepEqual([...x.position], [...nu.attributes.position.array]); assert.notEqual(x.position.buffer, nu.attributes.position.array.buffer);
  // positions compactées sur 16 bits (GLB quantifié), normalisées ou non : lues comme three les lit
  for (const norme of [true, false]) {
    const q = new Int16Array(n * 3); for (let i = 0; i < q.length; i++) q[i] = Math.round(P.array[i] * 30000);
    const gq = new THREE.BufferGeometry(); gq.setAttribute('position', new THREE.BufferAttribute(q, 3, norme)); gq.setIndex(g.index.clone());
    x = extrait(gq);
    assert.ok(x.position instanceof Float32Array); assert.equal(x.position.length, n * 3);
    const A = gq.attributes.position;
    for (let i = 0; i < n; i += 17) { assert.equal(x.position[i * 3], Math.fround(A.getX(i))); assert.equal(x.position[i * 3 + 1], Math.fround(A.getY(i))); assert.equal(x.position[i * 3 + 2], Math.fround(A.getZ(i))); }
    if (norme) assert.ok(Math.abs(x.position[0] - P.array[0] * 30000 / 32767) < 1e-6); else assert.equal(x.position[0], q[0]);
  }
  // sommets entrelacés avec d'autres données
  const brut = new Float32Array(n * 5); for (let i = 0; i < n; i++) { brut[i * 5 + 1] = P.getX(i); brut[i * 5 + 2] = P.getY(i); brut[i * 5 + 3] = P.getZ(i); brut[i * 5] = 99; brut[i * 5 + 4] = -99; }
  const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(brut, 5), 3, 1)); ge.setIndex(g.index.clone());
  x = extrait(ge); assert.deepEqual([...x.position], [...P.array]);
  // sommets en double précision
  const gd = new THREE.BufferGeometry(); gd.setAttribute('position', new THREE.BufferAttribute(Float64Array.from(P.array), 3)); gd.setIndex(g.index.clone());
  x = extrait(gd); assert.ok(x.position instanceof Float32Array); assert.deepEqual([...x.position], [...P.array]);
});

test('extrait : une tranche qui ne dessine qu\'une part d\'un grand tableau de sommets n\'envoie que les siens', () => {
  const g = cylindre(), P = g.attributes.position, n = P.count, I = g.index.array;
  // tranche : les triangles des deux premiers anneaux du cylindre (moins de coins dessinés que de sommets au tableau)
  const part = []; for (let t = 0; t < I.length; t += 3) if (I[t] < 128 && I[t + 1] < 128 && I[t + 2] < 128) part.push(I[t], I[t + 1], I[t + 2]);
  assert.ok(part.length >= 300 && part.length < n, `${part.length / 3} triangles pour ${n} sommets`);
  const tr = new THREE.BufferGeometry(); tr.setAttribute('position', P); tr.setIndex(new THREE.BufferAttribute(Uint16Array.from(part), 1));
  for (let passe = 0; passe < 2; passe++) {                     // deux fois : le tableau de renumérotation est remis à neuf
    const x = extrait(tr), utilises = new Set(part);
    assert.equal(x.position.length / 3, utilises.size); assert.equal(x.glob.length, utilises.size);
    assert.deepEqual(new Set(x.glob), utilises);
    assert.equal(x.index.length, part.length);
    for (let i = 0; i < part.length; i++) {
      const l = x.index[i]; assert.ok(l < utilises.size); assert.equal(x.glob[l], part[i]);
      if (i % 7 === 0) for (let k = 0; k < 3; k++) assert.equal(x.position[l * 3 + k], P.array[part[i] * 3 + k]);
    }
  }
  // puis une géométrie entière : rien ne traîne de la tranche
  const y = extrait(g); assert.equal(y.glob, null); assert.deepEqual([...y.index], [...I]);
});

test('la forme d\'une tranche parle des sommets du grand tableau, avec leurs numéros d\'origine', async t => {
  // deux cylindres dans un même tableau de sommets, chacun dessiné par sa propre géométrie (comme les tranches du sol) ;
  // « reste » sommets de plus au tableau : avec eux, chaque tranche dessine moins de coins que le tableau n'a de sommets
  for (const reste of [3000, 0]) {
    const a = cylindre(), b = cylindre({ r: 0.2 }), na = a.attributes.position.count, nb = b.attributes.position.count;
    const pb = b.attributes.position.array.map((v, i) => (i % 3 === 0 ? v + 1 : v));
    const P = new Float32Array((reste + na + nb) * 3); P.set(a.attributes.position.array, reste * 3); P.set(pb, (reste + na) * 3);
    const sommets = new THREE.BufferAttribute(P, 3);
    const tranche = I => { const g = new THREE.BufferGeometry(); g.setAttribute('position', sommets); g.setIndex(new THREE.BufferAttribute(I, 1)); return g; };
    const gA = tranche(Uint16Array.from(a.index.array, v => v + reste)), gB = tranche(Uint16Array.from(b.index.array, v => v + reste + na));
    const M = monde(t), mA = M.ajoute(maillage(gA)), mB = M.ajoute(maillage(gB));
    const vus = await M.pret(), FA = M.dessine(vus, mA).g, FB = M.dessine(vus, mB).g;
    assert.ok(estForme(FA) && estForme(FB));
    assert.equal(FA.attributes.position, sommets); assert.equal(FB.attributes.position, sommets);
    // le calcul n'a reçu que les sommets de chaque tranche (ou tout le tableau quand la tranche en dessine l'essentiel)
    assert.deepEqual(M.fils[0].recus.map(m => m.position.length / 3), reste ? [na, nb] : [na + nb, na + nb]);
    // chaque forme ne cite que des sommets de sa tranche, par leur numéro dans le grand tableau
    assert.ok(FA.index.array instanceof Uint16Array && FB.index.array instanceof Uint16Array);
    assert.ok(FA.index.array.every(v => v >= reste && v < reste + na)); assert.ok(FB.index.array.every(v => v >= reste + na && v < reste + na + nb));
    // et c'est la forme du cylindre seul, numéros décalés
    const ecart = M.fils[0].recus[0].ecart;
    const seulA = formeAllegee(S, { position: a.attributes.position.array, index: Uint32Array.from(a.index.array) }, ecart).index;
    const seulB = formeAllegee(S, { position: pb, index: Uint32Array.from(b.index.array) }, ecart).index;
    assert.deepEqual([...FA.index.array], [...seulA].map(v => v + reste)); assert.deepEqual([...FB.index.array], [...seulB].map(v => v + reste + na));
    // une tranche change ses sommets : les deux formes tombent (mêmes sommets), les maillages sont dessinés en entier
    sommets.needsUpdate = true;
    const v2 = M.passe(); assert.equal(M.dessine(v2, mA).g, gA); assert.equal(M.dessine(v2, mB).g, gB); assert.equal(M.A.etat().mouvantes, 2);
    M.A.arrete();
  }
});

test('liste de triangles de la forme : sur 16 bits tant que le tableau de sommets le permet, sur 32 au-delà', async t => {
  // le fil de calcul rend ici le premier tiers des triangles, dans l'un ou l'autre format : seul le rangement est essayé
  for (const Rendu of [Uint16Array, Uint32Array]) {
    const rep = m => { const k = Math.floor(m.index.length / 9) * 3; return { id: m.id, index: Rendu.from(m.index.subarray(0, k)), triangles: { origine: m.index.length / 3, forme: k / 3 }, composantes: 1, renonces: 0, reserve: true, ms: 0 }; };
    const M = monde(t, { fil: { repond: rep } });
    const petit = M.ajoute(maillage(cylindre()));
    // 65 535 sommets : encore 16 bits ; 65 536 : 32 bits
    const grand = n => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); const I = new Uint32Array(999); for (let i = 0; i < 999; i++) I[i] = (i * 7919) % n; I[0] = n - 1; g.setIndex(new THREE.BufferAttribute(I, 1)); return g; };
    const limite = M.ajoute(maillage(grand(65535))), audela = M.ajoute(maillage(grand(65536)));
    const vus = await M.pret();
    const F1 = M.dessine(vus, petit).g, F2 = M.dessine(vus, limite).g, F3 = M.dessine(vus, audela).g;
    assert.ok(F1.index.array instanceof Uint16Array); assert.ok(F2.index.array instanceof Uint16Array); assert.ok(F3.index.array instanceof Uint32Array);
    assert.deepEqual([...F1.index.array], [...petit.geometry.index.array.subarray(0, F1.index.count)]);
    assert.equal(F2.index.array[0], 65534); assert.equal(F3.index.array[0], 65535);
    assert.deepEqual([...F3.index.array], [...audela.geometry.index.array.subarray(0, 333)]);
    assert.equal(M.A.etat().relues, 3, 'formes relues de la réserve : comptées');
    M.A.arrete();
  }
});
