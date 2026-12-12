// Essais de la réparation des normales nulles (js/normales.js) : les triangles aplatis de la Cubex gardent leurs
// sommets (occlusion cuite, usure et formes d'ombre les suivent un à un) et reçoivent une normale valide.
//  1) triangle aplati : il prend la normale du sommet valide qui précède ; rien d'autre ne change ;
//  2) normale nulle sur un vrai triangle : celle de la face ;
//  3) pas de normale valide avant : la première qui suit ; aucune : +Y ;
//  4) tableaux compactés (entiers normalisés) et entrelacés ; géométrie à index ;
//  5) géométrie saine : pas touchée, rien n'est renvoyé à la carte graphique ; tableau partagé contrôlé une fois ;
//  6) toute une scène : bilan, maillages à os et instanciés compris ;
//  7) la vraie Cubex du jeu (code de pieces-3d, assemblage F04) : plus une normale nulle, pas un sommet de moins ;
//  8) la garde des effets d'image (js/effets.js) : la moyenne des voisins valides, les bornes.
//   node --test essais/normales.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { repareGeometrie, repareNormales, HAUTEUR_MIN } from '../js/normales.js';

const geo = (P, N, I) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3));
  if (I) g.setIndex(I);
  return g;
};
const normale = (g, i) => [g.attributes.normal.getX(i), g.attributes.normal.getY(i), g.attributes.normal.getZ(i)];
const proche = (a, b, tol = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
const longueurs = g => Array.from({ length: g.attributes.normal.count }, (_, i) => Math.hypot(...normale(g, i)));

// un vrai triangle dans le plan z = 0 (normale +Z), puis un triangle aplati (deux sommets confondus), puis un autre
// aplati (trois sommets alignés), puis un vrai triangle dans le plan x = 0 (normale +X)
const P0 = [
  0, 0, 0, 1, 0, 0, 0, 1, 0,
  1, 0, 0, 1, 0, 0, 0, 1, 0,
  0, 0, 0, 0.5, 0.5, 0, 1, 1, 0,
  0, 0, 0, 0, 1, 0, 0, 0, 1,
];
const N0 = [
  0, 0, 1, 0, 0, 1, 0, 0, 1,
  0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0,
  1, 0, 0, 1, 0, 0, 1, 0, 0,
];

test('triangle aplati : la normale du sommet valide qui précède, sans rien changer d’autre', () => {
  const g = geo(P0, N0), avant = g.attributes.position.array.slice(), version = g.attributes.normal.version;
  assert.equal(repareGeometrie(g), 6);
  for (let i = 3; i < 9; i++) assert.deepEqual(normale(g, i), [0, 0, 1], `sommet ${i}`);
  assert.deepEqual(normale(g, 0), [0, 0, 1]); assert.deepEqual(normale(g, 11), [1, 0, 0]);
  assert.equal(g.attributes.position.count, 12); assert.equal(g.attributes.normal.count, 12);
  assert.deepEqual(g.attributes.position.array, avant);
  assert.ok(g.attributes.normal.version > version, 'le tableau repart à la carte graphique');
  assert.ok(longueurs(g).every(l => Math.abs(l - 1) < 1e-6));
});

test('normale nulle ou non numérique sur un vrai triangle : la normale de la face', () => {
  const N = N0.slice(); N[27] = 0; N[30] = NaN; N[33] = 0;   // le dernier triangle (plan x = 0) perd ses normales
  const g = geo(P0, N);
  assert.equal(repareGeometrie(g), 9);
  for (let i = 9; i < 12; i++) assert.ok(proche(normale(g, i), [1, 0, 0]), `sommet ${i} : ${normale(g, i)}`);
  // sens de la face : sommets dans l'autre ordre, normale opposée
  const P = P0.slice(); [P[30], P[31], P[32], P[33], P[34], P[35]] = [P[33], P[34], P[35], P[30], P[31], P[32]];
  const g2 = geo(P, N);
  repareGeometrie(g2);
  assert.ok(proche(normale(g2, 9), [-1, 0, 0]));
});

test('un triangle presque aplati (hauteur sous 0,1 micron) ne donne pas sa face : elle n’a pas de direction fiable', () => {
  const h = HAUTEUR_MIN / 4;
  const g = geo([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0.5, 0, h], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  repareGeometrie(g);
  for (let i = 3; i < 6; i++) assert.deepEqual(normale(g, i), [0, 0, 1]);
  const g2 = geo([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0.5, 0, HAUTEUR_MIN * 4], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  repareGeometrie(g2);
  for (let i = 3; i < 6; i++) assert.ok(proche(normale(g2, i), [0, -1, 0]), `${normale(g2, i)}`);
});

test('pas de normale valide avant : la première qui suit ; aucune : +Y', () => {
  const g = geo([1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]);
  assert.equal(repareGeometrie(g), 3);
  for (let i = 0; i < 3; i++) assert.deepEqual(normale(g, i), [1, 0, 0]);
  const g2 = geo([1, 0, 0, 1, 0, 0, 0, 1, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(repareGeometrie(g2), 3);
  for (let i = 0; i < 3; i++) assert.deepEqual(normale(g2, i), [0, 1, 0]);
});

test('normales compactées sur 16 ou 8 bits, entrelacées, et géométrie à index', () => {
  for (const Tableau of [Int16Array, Int8Array]) {
    const max = Tableau === Int16Array ? 32767 : 127;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P0), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Tableau(N0.map(v => v * max)), 3, true));
    assert.equal(repareGeometrie(g), 6, Tableau.name);
    for (let i = 3; i < 9; i++) assert.deepEqual(normale(g, i), [0, 0, 1]);
    assert.equal(g.attributes.normal.array[11], max);   // sommet 3, composante z, dans le codage d'origine
  }
  // position et normale dans un même tableau entrelacé
  const t = new Float32Array(12 * 6);
  for (let i = 0; i < 12; i++) { t.set(P0.slice(i * 3, i * 3 + 3), i * 6); t.set(N0.slice(i * 3, i * 3 + 3), i * 6 + 3); }
  const ib = new THREE.InterleavedBuffer(t, 6), g = new THREE.BufferGeometry(), version = ib.version;
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3));
  assert.equal(repareGeometrie(g), 6);
  for (let i = 3; i < 9; i++) assert.deepEqual(normale(g, i), [0, 0, 1]);
  assert.deepEqual([...t.slice(18, 21)], [1, 0, 0], 'les positions entrelacées ne bougent pas');
  assert.ok(ib.version > version);
  // index : quatre sommets, un vrai triangle et un triangle aplati qui partagent deux sommets ; le sommet 3, à la
  // normale nulle, n'est porté que par le triangle aplati (0, 1, 3) où 3 est confondu avec 1
  const gi = geo([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0], [0, 1, 2, 0, 1, 3]);
  assert.equal(repareGeometrie(gi), 1);
  assert.deepEqual(normale(gi, 3), [0, 0, 1]);
  assert.deepEqual([...gi.index.array], [0, 1, 2, 0, 1, 3]);
  // index : un sommet à normale nulle partagé par un vrai triangle prend la face de ce triangle
  const gj = geo([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1], [0, 1, 1, 0, 3, 1]);
  assert.equal(repareGeometrie(gj), 1);
  assert.ok(proche(normale(gj, 1), [0, 1, 0]), `${normale(gj, 1)}`);
});

test('géométrie saine : pas touchée ; un tableau partagé est contrôlé une seule fois', () => {
  const g = geo(P0.slice(0, 9), N0.slice(0, 9)), version = g.attributes.normal.version;
  assert.equal(repareGeometrie(g), 0);
  assert.equal(g.attributes.normal.version, version, 'rien ne repart à la carte graphique');
  const a = geo(P0, N0), b = new THREE.BufferGeometry();
  b.setAttribute('position', a.attributes.position); b.setAttribute('normal', a.attributes.normal);
  assert.equal(repareGeometrie(a), 6);
  const v = a.attributes.normal.version;
  assert.equal(repareGeometrie(b), 0); assert.equal(repareGeometrie(a), 0);
  assert.equal(a.attributes.normal.version, v);
  // normales récrites à chaque image (boyaux simulés, jet d'eau) : laissées telles quelles
  const jet = geo(P0, new Array(36).fill(0)); jet.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  assert.equal(repareGeometrie(jet), 0); assert.equal(normale(jet, 0).join(), '0,0,0');
  // sans normales ou sans positions : ignorée
  const nue = new THREE.BufferGeometry(); nue.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  assert.equal(repareGeometrie(nue), 0); assert.equal(repareGeometrie(null), 0);
});

test('toute une scène : chaque maillage, y compris à os et instancié ; les lignes et les points sont ignorés', () => {
  const racine = new THREE.Group(), mat = new THREE.MeshStandardMaterial();
  const sain = new THREE.Mesh(geo(P0.slice(0, 9), N0.slice(0, 9)), mat); sain.name = 'Sain';
  const cubex = new THREE.Mesh(geo(P0, N0), mat); cubex.name = 'Corps_Cubex';
  const copies = new THREE.InstancedMesh(geo(P0, N0), mat, 3); copies.name = 'Boulons';
  const os = new THREE.SkinnedMesh(geo(P0, N0), mat); os.name = 'Travailleur';
  const ligne = new THREE.Line(geo(P0, N0), new THREE.LineBasicMaterial()); ligne.name = 'Ligne';
  const groupe = new THREE.Group(); groupe.add(os, ligne); racine.add(sain, cubex, copies, groupe);
  const { ms, ...bilan } = repareNormales(racine);
  assert.deepEqual(bilan, { sommets: 18, maillages: 3, noms: ['Corps_Cubex', 'Boulons', 'Travailleur'] });
  assert.ok(ms >= 0 && ms < 1000);
  for (const m of [cubex, copies, os]) assert.ok(longueurs(m.geometry).every(l => Math.abs(l - 1) < 1e-6), m.name);
  assert.equal(normale(ligne.geometry, 4).join(), '0,0,0');
  assert.deepEqual({ ...repareNormales(racine), ms: 0 }, { sommets: 0, maillages: 0, noms: [], ms: 0 });
});

// ---------- la vraie Cubex ----------
// Triangles aplatis (hauteur sous 0,1 micron), normales nulles, normales nulles portées par un vrai triangle.
function mesure(racine) {
  const r = { sommets: 0, triangles: 0, aplatis: 0, nulles: 0, nullesSurVrai: 0, longues: 0, somme: 0 }, vues = new Set();
  racine.traverse(o => {
    if (!o.isMesh || vues.has(o.geometry)) return; vues.add(o.geometry);
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, idx = g.index; if (!N) return;
    const nt = (idx ? idx.count : P.count) / 3; r.sommets += P.count; r.triangles += nt;
    for (let i = 0; i < P.array.length; i += 97) r.somme += P.array[i];   // empreinte des positions
    for (let t = 0; t < nt; t++) {
      const s = [0, 1, 2].map(k => (idx ? idx.getX(3 * t + k) : 3 * t + k));
      const [a, b, c] = s.map(i => [P.getX(i), P.getY(i), P.getZ(i)]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = [v[0] - u[0], v[1] - u[1], v[2] - u[2]];
      const aire2 = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
      const cote = Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(...w)), plat = !(cote > 0) || !(aire2 / cote >= HAUTEUR_MIN);
      if (plat) r.aplatis++;
      for (const i of s) {
        const l = Math.hypot(N.getX(i), N.getY(i), N.getZ(i));
        if (!(l > 1e-6)) { r.nulles++; if (!plat) r.nullesSurVrai++; } else if (Math.abs(l - 1) > 1e-3) r.longues++;
      }
    }
  });
  return r;
}

test('la vraie Cubex du jeu : plus une normale nulle, et pas un sommet ni un triangle de moins', async () => {
  const { register } = await import('node:module');
  register('./carte-import.mjs', import.meta.url);
  const { buildProcedural } = await import('../js/p3d/viewer/assembly.js');
  const { default: plans } = await import('../js/p3d/models/cubex-mri-5200/index.js');
  const m = buildProcedural(plans, 'F04');
  const avant = mesure(m.root);
  // le défaut est bien là au départ : des dizaines de milliers de triangles aplatis, aux normales nulles, et aucune
  // normale nulle sur un vrai triangle (sinon la pièce serait noire à l'écran)
  assert.ok(avant.aplatis > 10000 && avant.nulles > 10000, JSON.stringify(avant));
  assert.equal(avant.nullesSurVrai, 0);
  const bilan = repareNormales(m.root);
  const apres = mesure(m.root);
  assert.equal(bilan.sommets, avant.nulles);
  assert.equal(apres.nulles, 0);
  assert.equal(apres.longues, avant.longues, 'les normales réparées sont de longueur 1, les autres ne changent pas');
  // l'occlusion cuite, l'usure et les formes d'ombre suivent les sommets un à un : rien ne doit bouger
  assert.equal(apres.sommets, avant.sommets); assert.equal(apres.triangles, avant.triangles);
  assert.equal(apres.aplatis, avant.aplatis); assert.equal(apres.somme, avant.somme);
});

// ---------- la garde des effets d'image, traduite mot à mot du GLSL de js/effets.js ----------
// invalide(c) : une composante infinie ou non numérique, ou une couleur franchement négative ; un point invalide prend
// la moyenne de ses voisins valides ; sans voisin valide, l'infini devient le plafond et le reste devient noir ; les
// couleurs sortent entre 0 et le plafond, le quatrième nombre est gardé.
const invalide = c => c.some(v => !Number.isFinite(v)) || Math.min(c[0], c[1], c[2]) < -1;
const borne = (x, plafond) => (Number.isNaN(x) ? 0 : Math.min(Math.max(x, 0), plafond));
function garde(image, l, h, plafond) {
  const lit = (x, y) => image[Math.min(h - 1, Math.max(0, y)) * l + Math.min(l - 1, Math.max(0, x))];
  return image.map((c0, k) => {
    const x = k % l, y = Math.floor(k / l); let c = c0;
    if (invalide(c)) {
      const s = [0, 0, 0, 0]; let n = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = lit(x + i, y + j); if (!invalide(v)) { v.forEach((w, q) => { s[q] += w; }); n++; } }
      c = n > 0 ? s.map(w => w / n) : [borne(c[0], plafond), borne(c[1], plafond), borne(c[2], plafond), 1];
    }
    return [...c.slice(0, 3).map(v => Math.min(Math.max(v, 0), plafond)), c[3]];
  });
}

test('garde des effets : le GLSL de effets.js est bien celui qui est traduit ici', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../js/effets.js', import.meta.url), 'utf8');
  for (const morceau of [
    'ivec4 e = floatBitsToInt(c) & 0x7f800000;',
    'return e.r == 0x7f800000 || e.g == 0x7f800000 || e.b == 0x7f800000 || e.a == 0x7f800000 || min(c.r, min(c.g, c.b)) < -1.0;',
    'bool nonNumerique = (b & 0x7f800000) == 0x7f800000 && (b & 0x007fffff) != 0;',
    'return nonNumerique ? 0.0 : clamp(x, 0.0, plafond);',
    'for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {',
    'vec4 v = texelFetch(tDiffuse, clamp(p + ivec2(i, j), ivec2(0), fin), 0);',
    'if (!invalide(v)) { s += v; n += 1.0; }',
    'c = n > 0.0 ? s / n : vec4(borne(c.r), borne(c.g), borne(c.b), 1.0);',
    'gl_FragColor = vec4(clamp(c.rgb, 0.0, plafond), c.a);',
  ]) assert.ok(src.includes(morceau), morceau);
  // la garde est posée entre l'occlusion et le halo
  const ao = src.indexOf('composer.addPass(ao);'), g = src.indexOf('composer.addPass(garde);'), halo = src.indexOf('composer.addPass(halo);');
  assert.ok(ao > 0 && g > ao && halo > g, 'ordre : occlusion, garde, halo');
});

test('garde des effets : le plafond laisse passer les lampes et ne peut pas déborder après le halo', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../js/effets.js', import.meta.url), 'utf8');
  const plafond = +/export const PLAFOND = ([\d.]+);/.exec(src)[1];
  assert.ok(plafond >= 8 * 1541, `plafond ${plafond} : loin au-dessus de la lampe de casque vue à 35 cm (1 541)`);
  // halo de effets.js : force, rayon ; cinq niveaux de flou de poids 1, 0,8, 0,6, 0,4, 0,2 ramenés vers 1,2 − poids
  // selon le rayon (UnrealBloomPass) : la somme de ce que le halo ajoute à un point, au plus
  const [, force, rayon] = /new UnrealBloomPass\([^,]+,[^,]+\), ([\d.]+), ([\d.]+), ([\d.]+)\)/.exec(src).map(Number);
  const ajout = force * [1, 0.8, 0.6, 0.4, 0.2].reduce((s, f) => s + (f * (1 - rayon) + (1.2 - f) * rayon), 0);
  assert.ok(Math.abs(ajout - 0.66) < 1e-9, `le halo ajoute au plus ${ajout} fois la valeur d'un point`);
  assert.ok((1 + ajout) * plafond < 65504, 'scène + halo sous la plus grande valeur demi-flottante');
});

test('garde des effets : un point non numérique prend la moyenne de ses voisins valides, le reste ne change pas', () => {
  const l = 4, h = 3, image = Array.from({ length: l * h }, (_, k) => [k / 10, 0.5, 2, 1]);
  image[5] = [NaN, 0.5, 2, 1]; image[6] = [1, Infinity, 2, 1]; image[0] = [0.2, 0.5, 2, NaN];
  const r = garde(image, l, h, 16384);
  for (let k = 0; k < l * h; k++) if (![0, 5, 6].includes(k)) assert.deepEqual(r[k], image[k], `point ${k}`);
  assert.ok(r.every(c => c.every(Number.isFinite)));
  // point 5 (x = 1, y = 1) : voisins valides 1, 2, 4, 8, 9, 10 (0, 5 et 6 sont invalides)
  assert.ok(Math.abs(r[5][0] - (0.1 + 0.2 + 0.4 + 0.8 + 0.9 + 1.0) / 6) < 1e-12);
  assert.deepEqual(r[5].slice(1), [0.5, 2, 1]);
  // coin (x = 0, y = 0) : le bord est répété, les voisins valides sont comptés à chaque lecture
  assert.ok(Number.isFinite(r[0][3]) && r[0][3] === 1);
  // une lampe très claire (1 541, mesurée) et un noir exact passent tels quels
  assert.deepEqual(garde([[1541, 1200, 800, 0.9], [0, 0, 0, 1]], 2, 1, 16384), [[1541, 1200, 800, 0.9], [0, 0, 0, 1]]);
});

test('garde des effets : couleur négative, bornes, et points sans voisin valide', () => {
  // franchement négatif (valeur que SwiftShader donne à un triangle aplati) : moyenne des voisins
  const r = garde([[2, 2, 2, 1], [-32752, 3, 3, 1], [4, 4, 4, 1]], 3, 1, 16384);
  assert.deepEqual(r[1], [3, 3, 3, 1]);
  // à peine négatif (arrondi) : ramené à zéro, sans toucher au reste ; au-dessus du plafond : le plafond
  assert.deepEqual(garde([[-0.001, 500, 20000, 0.25]], 1, 1, 16384)[0], [0, 500, 16384, 0.25]);
  // cœur d'une lampe qui a débordé (infini partout autour) : il reste clair, au plafond ; non numérique : noir
  const coeur = garde(Array.from({ length: 9 }, () => [Infinity, Infinity, Infinity, 1]), 3, 3, 16384);
  assert.deepEqual(coeur[4], [16384, 16384, 16384, 1]);
  assert.deepEqual(garde([[NaN, NaN, NaN, NaN]], 1, 1, 16384)[0], [0, 0, 0, 1]);
  assert.deepEqual(garde([[-Infinity, NaN, Infinity, 1]], 1, 1, 16384)[0], [0, 0, 16384, 1]);
  // bord d'un tel cœur : la moyenne de ses voisins valides
  const bord = garde([[Infinity, Infinity, Infinity, 1], [100, 100, 100, 1]], 2, 1, 16384);
  assert.deepEqual(bord[0], [100, 100, 100, 1]);
});
