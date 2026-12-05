// Essais de la saleté lavable de la foreuse (js/salete.js) : node --test essais/salete.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Salete } from '../js/salete.js';

// une plaque verticale de 1 m × 1 m dans le plan x = 1, de y = 0 à 1 et z = -0,5 à 0,5 (deux grands triangles)
const plaque = () => { const S = new Salete({ boite: [0, -0.1, -1, 2, 1.5, 1], pas: 0.05 }); S.occupe(Float32Array.from([1, 0, -0.5, 1, 0, 0.5, 1, 1, 0.5, 1, 0, -0.5, 1, 1, 0.5, 1, 1, -0.5])); return S; };
const pres = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

test('les cases traversées par un grand triangle sont toutes marquées', () => {
  const S = plaque();
  // la plaque coupe 20 × 20 cases (1 m / 5 cm), à cheval sur deux couches en x au plus
  assert.ok(S.occupees >= 400 && S.occupees <= 900, `cases occupées : ${S.occupees}`);
  for (let y = 0.025; y < 1; y += 0.05) for (let z = -0.475; z < 0.5; z += 0.05) { const a = S.indice(0.975, y, z), b = S.indice(1.025, y, z); assert.ok(S.d[a * 4 + 3] || S.d[b * 4 + 3], `trou dans la plaque en y ${y}, z ${z}`); }
  assert.equal(S.d[S.indice(0.5, 0.5, 0) * 4 + 3], 0);
});

test('au départ : fond intact partout, rien de frais, rien de mouillé', () => {
  const S = plaque(), v = S.volume();
  for (let q = 0; q < S.d.length; q += 4) { assert.equal(S.d[q], 255); assert.equal(S.d[q + 1], 0); assert.equal(S.d[q + 2], 0); }
  assert.ok(v.fond > 0 && v.frais === 0);
});

test('le jet arrache exactement ce que l\'inventaire perd, et mouille', () => {
  const S = plaque(), avant = S.volume().total; let arrache = 0;
  for (let n = 0; n < 60; n++) arrache += S.lave(1, 0.6, 0, 1 / 60);
  const apres = S.volume().total;
  assert.ok(arrache > 0);
  pres(avant - apres, arrache, 1e-12);
  const c = S.indice(1.01, 0.6, 0) * 4;
  assert.equal(S.d[c], 0, 'le centre de l\'impact est lavé en une seconde');
  assert.ok(S.d[c + 2] > 200, 'le centre est mouillé');
  assert.equal(S.d[S.indice(1.01, 0.6, 0.4) * 4], 255, 'à 40 cm, rien n\'est lavé');
  // sous l'impact, l'eau dégouline : mouillé jusqu'en bas
  assert.ok(S.d[S.indice(1.01, 0.1, 0) * 4 + 2] > 100);
  assert.equal(S.d[S.indice(1.01, 0.95, 0) * 4 + 2], 0, 'au-dessus de l\'impact, sec');
});

test('le bord du volume n\'est jamais modifié', () => {
  const S = new Salete({ boite: [0, 0, 0, 1, 1, 1], pas: 0.05 });
  for (const [x, y, z] of [[0, 0.5, 0.5], [1, 0.5, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5], [0.5, 0.5, 0], [0.5, 0.5, 1], [0.01, 0.01, 0.01]]) for (let n = 0; n < 30; n++) S.lave(x, y, z, 1 / 30);
  S.depose(0.5, 0.5, 0, 5);
  const { nx, ny, nz, d } = S;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (i > 0 && j > 0 && k > 0 && i < nx - 1 && j < ny - 1 && k < nz - 1) continue;
    const q = ((k * ny + j) * nx + i) * 4; assert.deepEqual([d[q], d[q + 1], d[q + 2]], [255, 0, 0], `bord modifié en ${i}, ${j}, ${k}`);
  }
});

test('le forage dépose ce que l\'inventaire gagne, sans dépasser le volume offert', () => {
  const S = plaque(), avant = S.volume().total;
  const d1 = S.depose(1.3, 0, 0, 0.3);
  pres(S.volume().total - avant, d1, 1e-12);
  assert.ok(d1 > 0);
  const d2 = S.depose(1.3, 0, 0, 0.3, d1 / 10);
  assert.ok(d2 <= d1 / 10 * 1.25 && d2 > 0, `dépôt limité : ${d2} pour ${d1 / 10} offert`);
  // plus près du trou = plus de dépôt ; au-dessus de 1,7 m rien
  const pres1 = S.d[S.indice(1.01, 0.3, 0) * 4 + 1], loin = S.d[S.indice(1.01, 0.3, 0.45) * 4 + 1];
  assert.ok(pres1 > loin, `${pres1} > ${loin}`);
});

test('une croûte saturée ne prend plus rien', () => {
  const S = plaque(); let total = 0;
  for (let n = 0; n < 200; n++) total += S.depose(1.1, 0, 0, 1.5);
  const fin = S.depose(1.1, 0, 0, 1.5);
  assert.ok(fin < total / 2000, `encore ${fin} déposé`);
  assert.equal(S.d[S.indice(1.01, 0.2, 0) * 4 + 1], 255);
  pres(S.volume().frais, total + fin, 1e-9);
});

test('ce qui est mouillé sèche, puis plus rien ne change', () => {
  const S = plaque();
  for (let n = 0; n < 30; n++) S.lave(1, 0.5, 0, 1 / 60);
  assert.ok(S.mouillees);
  let n = 0; while (S.mouillees && n < 2000) { S.seche(1); n++; }
  assert.ok(n > 120 && n < 500, `sec en ${n} s`);
  for (let q = 2; q < S.d.length; q += 4) assert.equal(S.d[q], 0);
  S.sale = null; assert.equal(S.seche(1), false); assert.equal(S.sale, null);
});

test('lavage puis dépôt puis lavage : le total machine + sol ne bouge pas', () => {
  const S = plaque(); const depart = S.volume().total; let sol = 0, fore = 0;
  for (let t = 0; t < 600; t++) {
    if (t < 200) { const v = S.depose(1.25, 0.1, 0, 0.012 / 60 * 15, 2e-6); fore += v; }
    else sol += S.lave(1, 0.2 + 0.6 * ((t % 100) / 100), -0.3 + 0.6 * ((t % 37) / 37), 1 / 60);
  }
  pres(S.volume().total + sol, depart + fore, 1e-10);
  assert.ok(sol > 0 && fore > 0);
});

test('boue tenace des chenilles : le jet n\'en enlève que 15 %, et le bilan reste exact', () => {
  const P = Float32Array.from([1, 0, -0.5, 1, 0, 0.5, 1, 1, 0.5, 1, 0, -0.5, 1, 1, 0.5, 1, 1, -0.5]);
  const T = new Salete({ boite: [0, -0.1, -1, 2, 1.5, 1], pas: 0.05 }), N = plaque();
  T.occupe(P, null, true);
  assert.equal(T.occupees, N.occupees);
  pres(T.volume().total, N.volume().total, 1e-12);          // même inventaire au départ
  let aT = 0, aN = 0; const v0 = T.volume().total;
  for (let n = 0; n < 120; n++) { aT += T.lave(1, 0.6, 0, 1 / 60); aN += N.lave(1, 0.6, 0, 1 / 60); }
  pres(v0 - T.volume().total, aT, 1e-12);
  pres(aT, aN * 0.15, aN * 1e-9);                           // mêmes cases lavées, 15 % du volume seulement
  assert.equal(T.d[T.indice(1.01, 0.6, 0) * 4], 0, 'le champ lu par le shader est lavé comme ailleurs (surfaces voisines)');
  // une surface ordinaire dans les mêmes cases l'emporte, quel que soit l'ordre
  const A = new Salete({ boite: [0, -0.1, -1, 2, 1.5, 1], pas: 0.05 }); A.occupe(P, null, true); A.occupe(P);
  const B = plaque(); B.occupe(P, null, true);
  assert.equal(A.occupees, N.occupees); assert.equal(B.occupees, N.occupees);
  for (let q = 3; q < A.d.length; q += 4) { assert.ok(A.d[q] === 0 || A.d[q] === 255); assert.equal(A.d[q], B.d[q]); }
});

// ---------- (v50) eau qui coule encore sur la machine ----------
test('sous le jet l\'eau coule (plus de 200), puis elle s\'arrête en 5 s sans que la surface sèche pour autant', () => {
  const S = plaque();
  for (let n = 0; n < 30; n++) S.lave(1, 0.7, 0, 1 / 60);
  const c = S.indice(1.01, 0.4, 0) * 4 + 2;                    // 30 cm sous l'impact, dans la colonne
  assert.equal(S.d[c], 255, 'la colonne sous l\'impact ruisselle');
  assert.ok(S.coulantes, 'des cases ruisselantes sont suivies');
  // le ruissellement s'étale en descendant : plus large en bas qu'en haut
  const large = y => { let n = 0; for (let z = -0.475; z < 0.5; z += 0.05) if (S.d[S.indice(1.01, y, z) * 4 + 2] > 200) n++; return n; };
  assert.ok(large(0.1) >= large(0.5), `étalement : ${large(0.1)} cases en bas, ${large(0.5)} en haut`);
  for (let n = 0; n < 12; n++) S.seche(0.2);                   // 2,4 s plus tard : elle coule encore
  assert.ok(S.d[c] > 200 && S.d[c] < 255, `après 2,4 s : ${S.d[c]}`);
  for (let n = 0; n < 20; n++) S.seche(0.2);                   // 6,4 s : elle ne coule plus, mais c'est mouillé
  assert.ok(S.d[c] <= 200 && S.d[c] > 190, `après 6,4 s : ${S.d[c]}`);
  assert.equal(S.coulantes, null, 'plus aucune case ruisselante à suivre');
});

test('l\'eau s\'égoutte du dessous des pièces mouillées, avec la hauteur libre sous elles', () => {
  // un auvent : plaque horizontale à y = 1 (de x = 0,5 à 1,5), au-dessus d'une seconde plaque à y = 0,4 sur la moitié x < 1
  const S = new Salete({ boite: [0, -0.1, -1, 2, 1.5, 1], pas: 0.05 });
  S.occupe(Float32Array.from([0.5, 1.01, -0.5, 1.5, 1.01, -0.5, 1.5, 1.01, 0.5, 0.5, 1.01, -0.5, 1.5, 1.01, 0.5, 0.5, 1.01, 0.5]));
  S.occupe(Float32Array.from([0.5, 0.41, -0.5, 1.0, 0.41, -0.5, 1.0, 0.41, 0.5, 0.5, 0.41, -0.5, 1.0, 0.41, 0.5, 0.5, 0.41, 0.5]));
  assert.equal(S.egouts(1.2, 1.0, 0).length, 0, 'rien ne goutte d\'une pièce sèche');
  for (let n = 0; n < 20; n++) S.lave(1.2, 1.0, 0, 1 / 60);    // jet sur l'auvent, côté sans rien dessous
  const libres = S.egouts(1.2, 1.0, 0, 50);
  assert.ok(libres.length >= 4 && libres.length % 4 === 0, `points : ${libres.length / 4}`);
  for (let i = 0; i < libres.length; i += 4) { pres(libres[i + 1], 1.0, 1e-9); assert.equal(libres[i + 3], 9, 'rien dessous : la goutte tombe jusqu\'au sol'); assert.ok(Math.hypot(libres[i] - 1.2, libres[i + 2]) < 0.2); }
  for (let n = 0; n < 20; n++) S.lave(0.8, 1.0, 0, 1 / 60);    // jet de l'autre côté, au-dessus de la seconde plaque
  const pts = S.egouts(0.8, 1.0, 0, 50);
  assert.ok(pts.length >= 4);
  let duHaut = 0, duBas = 0;
  for (let i = 0; i < pts.length; i += 4) if (pts[i] < 0.95) {
    if (pts[i + 1] > 0.9) { duHaut++; assert.ok(pts[i + 3] > 0.45 && pts[i + 3] < 0.65, `chute libre jusqu'à la plaque du dessous : ${pts[i + 3]}`); }
    else { duBas++; pres(pts[i + 1], 0.4, 1e-9); assert.equal(pts[i + 3], 9, 'sous la plaque du bas, plus rien jusqu\'au sol'); }
  }
  assert.ok(duHaut > 0 && duBas > 0, `l'eau goutte de l'auvent (${duHaut}) puis de la plaque du dessous (${duBas})`);
  assert.ok(S.egouts(0.8, 1.0, 0, 3).length <= 12, 'jamais plus de points que demandé');
});
