// Essais des raccourcis de la galerie générée (js/galerie.js, v72) : chacun rend exactement ce que rendait le calcul
// d'origine, recopié ici comme référence.
//  1) bruit() avec mémoire des hachages : la même valeur que le calcul direct, cellule après cellule, y compris quand
//     deux cellules se disputent la même case de la mémoire, hors des entiers 32 bits et pour des valeurs non numériques ;
//  2) facettes() avec mémoire : la même paire [valeur, identifiant], pour chaque graine ;
//  3) la mémoire rendue puis recréée ne change rien ;
//  4) minimumCarre() : le minimum d'une fenêtre carrée pris en deux passes, contre les (2R + 1)² lectures par point ;
//  5) serrageBoulons() : boulons rangés par anneau, contre l'essai de tous les boulons à chaque point.
//   node --test essais/galerie-rapide.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { INTERNE, libereMemoires, minimumCarre, serrageBoulons } from '../js/galerie.js';

// ---------- référence : le code de la version 71 ----------
const fr = x => x - Math.floor(x);
const h3 = (x, y, z) => fr(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
const lisse = t => t * t * (3 - 2 * t);
function bruitRef(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = lisse(x - ix), fy = lisse(y - iy), fz = lisse(z - iz);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => h3(ix + dx, iy + dy, iz + dz);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), fx), L(c(0, 1, 0), c(1, 1, 0), fx), fy),
           L(L(c(0, 0, 1), c(1, 0, 1), fx), L(c(0, 1, 1), c(1, 1, 1), fx), fy), fz) * 2 - 1;
}
function facettesRef(x, y, z, sel = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let best = 9, v = 0, id = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
    const cx = ix + a, cy = iy + b, cz = iz + c;
    const px = cx + h3(cx, cy, cz + sel), py = cy + h3(cx + 7.3, cy, cz + sel), pz = cz + h3(cx, cy + 3.1, cz + sel);
    const dx = x - px, dy = y - py, dz = z - pz, d = dx * dx + dy * dy + dz * dz;
    if (d < best) {
      best = d; id = h3(cx + 1.7, cy + 9.2, cz + sel);
      const gx = h3(cx + 2.1, cy, cz + sel) * 2 - 1, gy = h3(cx, cy + 4.4, cz + sel) * 2 - 1, gz = h3(cx + 5.5, cy + 1.1, cz + sel) * 2 - 1;
      v = (id * 2 - 1) * 0.55 + (dx * gx + dy * gy + dz * gz) * 0.9;
    }
  }
  return [v, id];
}

const alea = (() => { let s = 72; return () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296; })();
const { bruit, facettes } = INTERNE;
const memeBruit = (x, y, z) => { const a = bruitRef(x, y, z), b = bruit(x, y, z); if (!Object.is(a, b)) assert.fail(`bruit(${x}, ${y}, ${z}) : ${b} au lieu de ${a}`); };
const memesFacettes = (x, y, z, sel) => {
  const a = sel === undefined ? facettesRef(x, y, z) : facettesRef(x, y, z, sel), b = sel === undefined ? facettes(x, y, z) : facettes(x, y, z, sel);
  if (!(b.length === 2 && Object.is(a[0], b[0]) && Object.is(a[1], b[1]))) assert.fail(`facettes(${x}, ${y}, ${z}, ${sel}) : ${b} au lieu de ${a}`);
};
// points : marche serrée (on reste dans la cellule), sauts, retours sur des cellules déjà vues
function* points(n, etendue) {
  let x = 0, y = 0, z = 0; const vus = [];
  for (let i = 0; i < n; i++) {
    const r = alea();
    if (r < 0.7) { x += (alea() - 0.5) * 0.3; y += (alea() - 0.5) * 0.3; z += (alea() - 0.5) * 0.3; }
    else if (r < 0.9 || !vus.length) { x = (alea() - 0.5) * etendue; y = (alea() - 0.5) * etendue; z = (alea() - 0.5) * etendue; }
    else [x, y, z] = vus[Math.floor(alea() * vus.length)];
    if (i % 17 === 0) vus.push([x, y, z]);
    yield [x, y, z];
  }
}
const SPECIAUX = [0, -0, 1, -1, 0.5, -0.5, 2147483646.5, 2147483647, 2147483648.25, -2147483648, -2147483649.5, 4294967296.5, 1e15, -1e15, NaN, Infinity, -Infinity, 5e-324, -5e-324];

test('bruit avec mémoire : la valeur du calcul direct', () => {
  libereMemoires();
  for (const [x, y, z] of points(150000, 30)) memeBruit(x, y, z);
  // bien plus de cellules que de cases de mémoire (32 768) : les cases sont reprises, puis les cellules revisitées
  for (const [x, y, z] of points(120000, 4000)) memeBruit(x, y, z);
  for (const [x, y, z] of points(40000, 30)) memeBruit(Math.round(x), y, Math.round(z));   // coordonnées entières
  for (const x of SPECIAUX) for (const y of SPECIAUX) for (const z of [0.3, -7.25, 2147483647.5, NaN]) { memeBruit(x, y, z); memeBruit(z, x, y); }
});

test('facettes avec mémoire : la même valeur et le même identifiant, pour chaque graine', () => {
  libereMemoires();
  for (const sel of [undefined, 0, 1, 2, 5, -3, 3.7, 2147483647, 4294967296, NaN]) {
    for (const [x, y, z] of points(12000, 12)) memesFacettes(x, y, z, sel);
  }
  // plus de voisinages que de cases de mémoire (1 024), graines alternées d'un appel à l'autre
  let k = 0; for (const [x, y, z] of points(60000, 300)) memesFacettes(x, y, z, k++ % 3);
  // deux graines qui tombent sur la même case de mémoire pour le même voisinage (elles diffèrent de 1 024)
  for (const [x, y, z] of points(4000, 12)) { memesFacettes(x, y, z, 0); memesFacettes(x, y, z, 1024); memesFacettes(x, y, z, 0); memesFacettes(x, y, z, 2049); memesFacettes(x, y, z, 1); }
  for (const x of SPECIAUX) for (const y of SPECIAUX) for (const sel of [0, 1, 3.7]) { memesFacettes(x, y, 0.4, sel); memesFacettes(0.4, x, y, sel); }
});

test('mémoire rendue puis recréée : mêmes valeurs', () => {
  const P = [...points(3000, 20)];
  for (const [x, y, z] of P) { memeBruit(x, y, z); memesFacettes(x, y, z, 1); }
  libereMemoires();
  for (const [x, y, z] of P) { memesFacettes(x, y, z, 1); memeBruit(x, y, z); }
  libereMemoires(); libereMemoires();
  for (const [x, y, z] of P.slice(0, 50)) memeBruit(x, y, z);
});

test('minimumCarre : le minimum de la fenêtre carrée, bords répétés', () => {
  const ref = (D, nx, ns, j0, mj, R) => {
    const T = new Float32Array(nx * mj);
    for (let i = 0; i < nx; i++) for (let j = 0; j < mj; j++) {
      let m = 9; for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { const ii = Math.min(nx - 1, Math.max(0, i + a)), jj = Math.min(ns - 1, Math.max(0, j0 + j + b)); m = Math.min(m, D[ii * ns + jj]); }
      T[i * mj + j] = m;
    }
    return T;
  };
  for (let essai = 0; essai < 300; essai++) {
    const nx = 1 + Math.floor(alea() * 14), ns = 1 + Math.floor(alea() * 16), j0 = Math.floor(alea() * ns), mj = 1 + Math.floor(alea() * (ns - j0)), R = Math.floor(alea() * 7);
    const D = new Float32Array(nx * ns).map(() => essai % 9 === 4 ? 9 + alea() * 4 : (alea() - 0.3) * 3);   // parfois tout au-dessus du plafond de départ (9)
    if (essai % 7 === 3) D[Math.floor(alea() * D.length)] = NaN;
    if (essai % 11 === 5) D[Math.floor(alea() * D.length)] = -0;
    if (essai % 13 === 6) D[Math.floor(alea() * D.length)] = -Infinity;
    const a = ref(D, nx, ns, j0, mj, R), b = minimumCarre(D, nx, ns, j0, mj, R);
    assert.equal(b.constructor, Float32Array); assert.equal(b.length, a.length);
    for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) assert.fail(`essai ${essai} (${nx} × ${ns}, j0 ${j0}, mj ${mj}, R ${R}) : case ${i} : ${b[i]} au lieu de ${a[i]}`);
  }
});

test('serrageBoulons : le poids du boulon le plus proche, comme en les essayant tous', () => {
  const ref = (boulons, dx, pas, j0, i, j) => {
    let w = 0; for (const b of boulons) { const ddx = (b.i - i) * dx, dds = (b.j - j0 - j) * pas; if (Math.abs(ddx) > 0.6 || Math.abs(dds) > 0.6) continue; w = Math.max(w, Math.exp(-(ddx * ddx + dds * dds) / (0.2 * 0.2))); }
    return w;
  };
  for (let essai = 0; essai < 120; essai++) {
    const nx = 1 + Math.floor(alea() * 90), ns = 20 + Math.floor(alea() * 60), j0 = Math.floor(alea() * 10), mj = ns - j0;
    const dx = [0.07, 0.09, 0.011, 0.6, 0.61, 1.3, 0.3][essai % 7], pas = [0.07, 0.09, 0.2, 0.013][essai % 4];
    const boulons = Array.from({ length: Math.floor(alea() * 60) }, () => ({ i: Math.floor(alea() * nx), j: Math.floor(alea() * ns) }));
    // boulons sans anneau valide : hors de la galerie, entre deux anneaux
    if (essai % 3 === 1) boulons.push({ i: -2, j: j0 + 3 }, { i: nx + 1, j: j0 + 1 }, { i: 1.5, j: j0 + 2 }, { i: nx, j: j0 });
    const serrage = serrageBoulons(boulons, nx, dx, pas, j0);
    for (let i = 0; i < nx; i++) for (let j = 0; j < mj; j++) {
      const a = ref(boulons, dx, pas, j0, i, j), b = serrage(i, j);
      if (!Object.is(a, b)) assert.fail(`essai ${essai} (dx ${dx}, pas ${pas}, ${boulons.length} boulons) : point ${i}, ${j} : ${b} au lieu de ${a}`);
    }
  }
  assert.equal(serrageBoulons([], 5, 0.07, 0.07, 0)(2, 3), 0);
});
