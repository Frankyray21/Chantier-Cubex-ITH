// Essais du pointage par blocs (js/pointage.js) : node --test essais/pointage.test.mjs
// Le lancer de rayon par blocs doit rendre exactement ce que rend three (objet, distance, face, ordre), sur des
// maillages avec ou sans index, posés de travers, à plage de dessin réduite, à plusieurs matériaux, et après un
// changement des sommets ; et, pour un maillage à os (travailleur), dans toutes les postures.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { accelerePointage, rayonParBlocs, rayonParBlocsOs, blocsDe, blocsOsDe, rangeTriangles, compte, BLOC } from '../js/pointage.js';

// générateur pseudo-aléatoire fixe : les essais sont répétables
function alea(graine) { let s = graine >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// « machine » : n pièces (petits amas de triangles) posées dans un volume de 6 × 3 × 4 m, triangles rangés pièce par pièce
function amas(n, parPiece, r, indexe) {
  const P = [], I = [];
  for (let p = 0; p < n; p++) {
    const cx = (r() - 0.5) * 6, cy = r() * 3, cz = (r() - 0.5) * 4, t = 0.05 + r() * 0.3;
    for (let k = 0; k < parPiece; k++) {
      const b = P.length / 3;
      for (let v = 0; v < 3; v++) P.push(cx + (r() - 0.5) * t, cy + (r() - 0.5) * t, cz + (r() - 0.5) * t);
      I.push(b, b + 1, b + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  if (indexe) { const J = []; for (let k = I.length - 3; k >= 0; k -= 3) J.push(I[k + 2], I[k], I[k + 1]); g.setIndex(J); }   // index dans un autre ordre que les sommets
  return g;
}

function rayons(r, n) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const o = new THREE.Vector3((r() - 0.5) * 16, r() * 5 - 1, (r() - 0.5) * 14), c = new THREE.Vector3((r() - 0.5) * 6, r() * 3, (r() - 0.5) * 4);
    out.push({ o, d: c.sub(o).normalize(), far: k % 3 === 0 ? 6 + r() * 6 : Infinity });
  }
  return out;
}

// compare three et les blocs sur les mêmes rayons ; renvoie le nombre de touches
function compare(objets, R) {
  const rc = new THREE.Raycaster(); let touches = 0;
  const lance = () => R.map(({ o, d, far }) => { rc.set(o, d); rc.far = far; return rc.intersectObjects(objets, true).map(h => [h.object.uuid, h.distance, h.faceIndex, h.face.materialIndex, h.point.x, h.point.y, h.point.z]); });
  const attendu = (() => { const garde = new Map(); for (const racine of objets) racine.traverse(m => { if (m.isMesh && Object.hasOwn(m, 'raycast')) { garde.set(m, m.raycast); delete m.raycast; } }); const a = lance(); for (const [m, f] of garde) m.raycast = f; return a; })();
  const obtenu = lance();
  assert.equal(obtenu.length, attendu.length);
  for (let k = 0; k < attendu.length; k++) { assert.deepEqual(obtenu[k], attendu[k], `rayon ${k}`); touches += attendu[k].length; }
  return touches;
}

test('blocs : une boîte par bloc de 256 triangles, qui contient tous ses sommets', () => {
  const g = amas(40, 100, alea(1), false), B = blocsDe(g), pos = g.attributes.position;
  assert.equal(B.nb, Math.ceil(4000 / BLOC)); assert.equal(B.n, 12000);
  for (let i = 0; i < pos.count; i++) {
    const o = Math.floor(i / (3 * BLOC)) * 6, x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    assert.ok(x >= B.bt[o] && x <= B.bt[o + 3] && y >= B.bt[o + 1] && y <= B.bt[o + 4] && z >= B.bt[o + 2] && z <= B.bt[o + 5]);
  }
  assert.equal(blocsDe(g), B);     // gardés avec la géométrie
});

test('mêmes touches que three : sans index, avec index, maillage posé de travers et agrandi', () => {
  const r = alea(7), R = rayons(r, 400);
  for (const indexe of [false, true]) {
    const m = new THREE.Mesh(amas(60, 90, r, indexe), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    m.position.set(0.4, -0.2, 0.7); m.rotation.set(0.3, 1.1, -0.5); m.scale.setScalar(1.3); m.updateMatrixWorld(true);
    assert.deepEqual(accelerePointage([m], { seuil: 1000 }).maillages, 1);
    assert.equal(m.raycast, rayonParBlocs);
    const touches = compare([m], R);
    assert.ok(touches > 100, `trop peu de touches pour que l'essai vaille : ${touches}`);
  }
});

test('mêmes touches que three : plage de dessin réduite, plusieurs matériaux, face avant seulement', () => {
  const r = alea(21), R = rayons(r, 300), g = amas(50, 80, r, true);
  g.addGroup(0, 6000, 0); g.addGroup(6000, 6000, 1);
  const m = new THREE.Mesh(g, [new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), new THREE.MeshBasicMaterial()]);
  m.updateMatrixWorld(true); accelerePointage([m], { seuil: 1000 });
  assert.ok(compare([m], R) > 50);
  g.setDrawRange(1500, 7001);
  assert.ok(compare([m], R) > 20);
  assert.equal(g.drawRange.start, 1500); assert.equal(g.drawRange.count, 7001);   // remise telle quelle
});

test('sommets changés : les blocs sont refaits', () => {
  const r = alea(5), g = amas(30, 100, r, false), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  m.updateMatrixWorld(true); accelerePointage([m], { seuil: 1000 });
  const B = blocsDe(g), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + 3);
  pos.needsUpdate = true; g.computeBoundingSphere();
  assert.notEqual(blocsDe(g), B);
  assert.ok(compare([m], rayons(r, 300).map(q => ({ ...q, o: q.o.clone().setX(q.o.x + 3) }))) > 30);
});

test('index remplacé par un autre de même taille : les blocs sont refaits', () => {
  const r = alea(15), g = amas(30, 100, r, true), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  m.updateMatrixWorld(true); accelerePointage([m], { seuil: 1000 });
  const R = rayons(r, 300), B = blocsDe(g);
  assert.ok(compare([m], R) > 30);
  const a = Array.from(g.index.array), nt = a.length / 3, autre = [];
  for (let k = 0; k < nt; k++) { const t = (k * 7919) % nt; autre.push(a[3 * t], a[3 * t + 1], a[3 * t + 2]); }   // mêmes triangles, autre ordre
  g.setIndex(autre);
  assert.notEqual(blocsDe(g), B);
  assert.ok(compare([m], R) > 30);
});

test('petits maillages et instanciés : laissés à three', () => {
  const petit = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  const inst = new THREE.InstancedMesh(amas(30, 100, alea(3), false), new THREE.MeshBasicMaterial(), 4);
  const g = new THREE.Group(); g.add(petit, inst);
  const s = accelerePointage([g]);
  assert.equal(s.maillages, 0); assert.equal(Object.hasOwn(petit, 'raycast'), false); assert.equal(Object.hasOwn(inst, 'raycast'), false);
});

test('scène : plusieurs gros maillages et des petits, ordre des touches conservé', () => {
  const r = alea(99), scene = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(amas(40, 60, r, k % 2 === 0), mat); m.position.set(k * 0.5 - 1, 0, k * 0.3); m.rotation.y = k; scene.add(m); }
  for (let k = 0; k < 6; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), mat); m.position.set(r() * 4 - 2, r() * 2, r() * 3 - 1.5); scene.add(m); }
  scene.updateMatrixWorld(true);
  const s = accelerePointage([scene], { seuil: 1000 });
  assert.equal(s.maillages, 4); assert.equal(s.triangles, 4 * 2400);
  assert.ok(compare([scene], rayons(r, 500)) > 200);
});

// « galerie » : surface en voûte de 30 m générée anneau par anneau (comme le roc de la galerie du jeu)
function voute(nx = 301, ns = 80) {
  const P = [], I = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ns; j++) { const a = Math.PI * j / (ns - 1), r = 2.5 + 0.2 * Math.sin(i * 0.7 + j * 1.3); P.push(i * 30 / (nx - 1), r * Math.sin(a), r * Math.cos(a)); }
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ns - 1; j++) { const a = i * ns + j, b = a + ns, c = a + 1, e = b + 1; I.push(a, c, b, c, e, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I);
  return g;
}

test('triangles rangés par voisinage : mêmes triangles, même sens, mêmes touches, bien moins de triangles essayés', () => {
  const g = voute(), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.updateMatrixWorld(true);
  const tri = () => { const a = g.index.array, out = []; for (let q = 0; q < a.length; q += 3) out.push(`${a[q]},${a[q + 1]},${a[q + 2]}`); return out.sort(); };
  // regards d'une personne dans la galerie, comme dans le jeu : surtout le long de la galerie, portée de 14 m
  const rc = new THREE.Raycaster(), r = alea(17), R = [];
  for (let k = 0; k < 300; k++) { const o = new THREE.Vector3(r() * 30, 0.3 + r() * 1.5, (r() - 0.5) * 3); R.push({ o, d: new THREE.Vector3(r() - 0.5, (r() - 0.3) * 0.3, (r() - 0.5) * 0.4).normalize(), far: 14 }); }
  const touches = () => R.map(({ o, d, far }) => { rc.set(o, d); rc.far = far; return rc.intersectObject(m).map(h => [h.distance, h.face.a, h.face.b, h.face.c].join()).sort(); });
  const essayes = () => { compte.triangles = 0; touches(); return compte.triangles / R.length; };
  const avant = tri(), t0 = touches();                             // three seul
  accelerePointage([m], { seuil: 1000 });
  assert.deepEqual(touches(), t0);                                 // par blocs, anneau par anneau
  const n0 = essayes();
  assert.equal(rangeTriangles(g), true);
  assert.deepEqual(tri(), avant);                                  // mêmes triangles, sommets dans le même ordre
  assert.deepEqual(touches(), t0);                                 // par blocs, triangles rangés
  const n1 = essayes();
  assert.ok(n1 < n0 / 4, `triangles essayés par rayon : ${n0.toFixed(0)} puis ${n1.toFixed(0)}`);
  delete m.raycast; assert.deepEqual(touches(), t0);               // et three seul sur la géométrie rangée
  assert.ok(t0.flat().length > 250);
  // répétable : ranger une géométrie déjà rangée ne change plus rien
  const une = Array.from(g.index.array); rangeTriangles(g); assert.deepEqual(Array.from(g.index.array), une);
});

test('triangles rangés : refusé sans index, avec des groupes de matériaux ou une plage de dessin réduite', () => {
  const a = voute(20, 20).toNonIndexed(), b = voute(20, 20), c = voute(20, 20);
  b.addGroup(0, 300, 0); b.addGroup(300, 1866, 1); c.setDrawRange(0, 600);
  for (const g of [a, b, c]) { const avant = g.index ? Array.from(g.index.array) : null; assert.equal(rangeTriangles(g), false); if (avant) assert.deepEqual(Array.from(g.index.array), avant); }
});

// ---------- maillages à os ----------
// « membre » : tube de 1,8 m tiré par une chaîne d'os ; chaque sommet suit les deux os voisins (et parfois deux autres).
// melange : triangles rangés au hasard (blocs tirés par beaucoup d'os) ; poids : 'flottants', 'entiers' (comme un glTF) ou 'faux'
// (sommes de 0,97 à 1,03).
function membre(r, { melange = false, poids = 'flottants', os = 7, segments = 48, tours = 24 } = {}) {
  const g = new THREE.CylinderGeometry(0.12, 0.1, 1.8, tours, segments), pos = g.attributes.position, n = pos.count;
  const I = new Uint16Array(4 * n), W = new Float32Array(4 * n), pas = 1.8 / (os - 1);
  for (let i = 0; i < n; i++) {
    const t = Math.min(os - 1.001, Math.max(0, (pos.getY(i) + 0.9) / pas)), a = Math.floor(t), f = t - a;
    I[4 * i] = a; I[4 * i + 1] = a + 1; W[4 * i] = 1 - f; W[4 * i + 1] = f;
    if (i % 5 === 0) { I[4 * i + 2] = (a + 3) % os; W[4 * i + 2] = 0.08; W[4 * i] *= 0.92; W[4 * i + 1] *= 0.92; }
    if (i % 11 === 0) { I[4 * i + 3] = 0; W[4 * i + 3] = 0.05; W[4 * i] *= 0.95; W[4 * i + 1] *= 0.95; W[4 * i + 2] *= 0.95; }
    if (poids === 'faux') { const k = 0.97 + 0.06 * r(); for (let c = 0; c < 4; c++) W[4 * i + c] *= k; }
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4));
  if (poids === 'entiers') {
    const E = new Uint16Array(4 * n);
    for (let i = 0; i < n; i++) { let reste = 65535; for (let c = 3; c > 0; c--) { E[4 * i + c] = Math.round(W[4 * i + c] * 65535); reste -= E[4 * i + c]; } E[4 * i] = reste; }
    g.setAttribute('skinWeight', new THREE.BufferAttribute(E, 4, true));
  } else g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
  if (melange) {
    const a = g.index.array, nt = a.length / 3;
    for (let k = nt - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); for (let c = 0; c < 3; c++) { const x = a[3 * k + c]; a[3 * k + c] = a[3 * j + c]; a[3 * j + c] = x; } }
  }
  const m = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), chaine = [];
  for (let k = 0; k < os; k++) { const b = new THREE.Bone(); b.position.y = k ? pas : -0.9; if (k) chaine[k - 1].add(b); chaine.push(b); }
  const corps = new THREE.Group(); corps.add(m, chaine[0]);
  corps.updateMatrixWorld(true); m.bind(new THREE.Skeleton(chaine));
  return { corps, m, chaine };
}
function posture(r, { corps, chaine }, ampleur) {
  for (const b of chaine) b.rotation.set((r() - 0.5) * ampleur, (r() - 0.5) * ampleur, (r() - 0.5) * ampleur);
  corps.position.set((r() - 0.5) * 2, r() * 0.8, (r() - 0.5) * 2); corps.rotation.y = r() * 6;
  corps.updateMatrixWorld(true);
}
// rayons qui visent le corps dans sa posture du moment : vers un sommet pris au hasard, à 25 cm près
function rayonsVers(r, T, n) {
  const out = [], c = new THREE.Vector3().setFromMatrixPosition(T.corps.matrixWorld), v = new THREE.Vector3(), nS = T.m.geometry.attributes.position.count;
  for (let k = 0; k < n; k++) {
    T.m.getVertexPosition(Math.floor(r() * nS), v).applyMatrix4(T.m.matrixWorld);
    v.x += (r() - 0.5) * 0.5; v.y += (r() - 0.5) * 0.5; v.z += (r() - 0.5) * 0.5;
    const o = new THREE.Vector3(c.x + (r() - 0.5) * 9, r() * 3, c.z + (r() - 0.5) * 9);
    out.push({ o, d: v.clone().sub(o).normalize(), far: k % 4 === 0 ? 2 + r() * 4 : Infinity });
  }
  return out;
}
// tous les sommets déplacés par leurs os (calcul de three) sont-ils dans la boîte de chacun de leurs blocs ?
function sommetsDansLesBlocs(m) {
  const B = blocsOsDe(m), v = new THREE.Vector3(), idx = m.geometry.index, n = B.n;
  m.raycast(Object.assign(new THREE.Raycaster(new THREE.Vector3(0, 50, 0), new THREE.Vector3(0, 1, 0)), {}), []);   // met les boîtes à la posture du moment
  let pire = Infinity;
  for (let k = 0; k < n; k++) {
    const i = idx ? idx.getX(k) : k, q = 6 * Math.floor(k / (3 * BLOC));
    m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
    pire = Math.min(pire, v.x - B.bt[q], v.y - B.bt[q + 1], v.z - B.bt[q + 2], B.bt[q + 3] - v.x, B.bt[q + 4] - v.y, B.bt[q + 5] - v.z);
  }
  return pire;   // marge la plus mince (m) : négative si un sommet sort
}

test('maillage à os : mêmes touches que three dans toutes les postures, triangles rangés ou mélangés', () => {
  const r = alea(31);
  for (const melange of [false, true]) {
    const T = membre(r, { melange });
    const s = accelerePointage([T.corps]);
    assert.equal(s.os, 1); assert.equal(T.m.raycast, rayonParBlocsOs);
    let touches = 0;
    for (const ampleur of [0, 0.4, 1.2, 2.5]) {
      posture(r, T, ampleur);
      T.m.computeBoundingSphere(); T.m.boundingSphere.radius *= 1.6;      // comme les travailleurs du jeu
      assert.ok(sommetsDansLesBlocs(T.m) > 0, 'un sommet sort de la boîte de son bloc');
      touches += compare([T.corps], rayonsVers(r, T, 150));
    }
    assert.ok(touches > 300, `trop peu de touches pour que l'essai vaille : ${touches}`);
  }
});

test('maillage à os : boîtes des blocs serrées quand les triangles sont rangés', () => {
  const r = alea(8), T = membre(r, { segments: 80, tours: 32 }), B = blocsOsDe(T.m);
  posture(r, T, 0); T.m.raycast(new THREE.Raycaster(new THREE.Vector3(0, 50, 0), new THREE.Vector3(0, 1, 0)), []);
  // tube droit de 1,8 m en 80 segments de 64 triangles : un bloc de 256 triangles couvre 4 segments (9 cm de haut)
  let haut = 0; for (let b = 0; b < B.nb - 2; b++) haut = Math.max(haut, B.bt[6 * b + 4] - B.bt[6 * b + 1]);
  assert.ok(haut < 0.12, `bloc trop haut : ${haut.toFixed(3)} m`);
});

test('maillage à os : les boîtes ne sont refaites que si un os ou le maillage a bougé', () => {
  const r = alea(12), T = membre(r); accelerePointage([T.corps]); posture(r, T, 0.5);
  const B = blocsOsDe(T.m), rc = new THREE.Raycaster(new THREE.Vector3(3, 1, 3), new THREE.Vector3(-1, 0, -1).normalize());
  rc.intersectObject(T.corps, true); const n0 = B.poses;
  rc.intersectObject(T.corps, true); rc.intersectObject(T.corps, true);
  assert.equal(B.poses, n0);
  T.chaine[3].rotation.x += 0.2; T.corps.updateMatrixWorld(true);
  rc.intersectObject(T.corps, true); assert.equal(B.poses, n0 + 1);
  T.corps.position.x += 1; T.corps.updateMatrixWorld(true);
  rc.intersectObject(T.corps, true); rc.intersectObject(T.corps, true); assert.equal(B.poses, n0 + 2);
  assert.equal(blocsOsDe(T.m), B);
});

test('maillage à os : poids entiers (glTF), poids de somme inexacte, corps élargi, maillage détaché', () => {
  const r = alea(77);
  for (const cas of ['entiers', 'faux', 'elargi', 'detache']) {
    const T = membre(r, { poids: cas === 'entiers' || cas === 'faux' ? cas : 'flottants', melange: cas === 'faux' });
    if (cas === 'elargi') T.corps.scale.set(1.25, 1, 0.8);
    if (cas === 'detache') { T.m.bindMode = THREE.DetachedBindMode; T.m.position.set(0.3, 0.1, -0.2); T.m.rotation.z = 0.4; }
    assert.equal(accelerePointage([T.corps]).os, 1, cas);
    let touches = 0;
    for (const ampleur of [0.3, 1.5]) {
      posture(r, T, ampleur); T.m.computeBoundingSphere(); T.m.boundingSphere.radius *= 1.6;
      assert.ok(sommetsDansLesBlocs(T.m) > 0, `${cas} : un sommet sort de la boîte de son bloc`);
      touches += compare([T.corps], rayonsVers(r, T, 150));
    }
    assert.ok(touches > 100, `${cas} : trop peu de touches (${touches})`);
  }
});

test('maillage à os : enveloppe de three périmée, plage de dessin réduite : toujours les mêmes touches', () => {
  const r = alea(41), T = membre(r); accelerePointage([T.corps]);
  posture(r, T, 0); T.m.computeBoundingSphere();                 // enveloppe de la posture droite
  posture(r, T, 2.2);                                            // puis le corps se plie : three garde l'ancienne
  assert.ok(compare([T.corps], rayonsVers(r, T, 200)) > 20);
  T.m.geometry.setDrawRange(1500, 3001);
  T.m.computeBoundingSphere(); T.m.boundingSphere.radius *= 1.6;
  assert.ok(compare([T.corps], rayonsVers(r, T, 200)) > 20);
  assert.equal(T.m.geometry.drawRange.start, 1500); assert.equal(T.m.geometry.drawRange.count, 3001);
});

test('maillage à os : poids négatif, sommet sans os, déformations : laissés à three', () => {
  const r = alea(3);
  const A = membre(r); A.m.geometry.attributes.skinWeight.setX(10, -0.2);
  const Bz = membre(r); for (let c = 0; c < 4; c++) Bz.m.geometry.attributes.skinWeight.setComponent(7, c, 0);
  const C = membre(r); C.m.geometry.morphAttributes.position = [C.m.geometry.attributes.position.clone()];
  for (const T of [A, Bz, C]) { assert.equal(accelerePointage([T.corps]).maillages, 0); assert.equal(Object.hasOwn(T.m, 'raycast'), false); }
});
