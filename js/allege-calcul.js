// allege-calcul.js (v70) : forme allégée d'un maillage pour la passe d'ombres, à écart MESURÉ, sans toucher à ses sommets.
//
// La foreuse, le rack à tiges, le coffre et les compresseurs sont modélisés pour être regardés à 30 cm : cylindres à
// 48 facettes, filets, congés. Dans une carte d'ombre, un texel couvre 1 à 3 cm : la plus grande part de ces triangles
// n'y change rien. Ce module calcule, pour un maillage, une liste de triangles plus courte qui réutilise LES MÊMES
// sommets (rien n'est recopié ni déplacé) et dont l'écart à la forme d'origine est vérifié. Seules les positions
// comptent : la passe d'ombres ne lit rien d'autre. La vue, elle, n'utilise jamais cette forme (normales, occlusion
// cuite et usure sont notées pour les triangles d'origine).
//
// L'allègement est fait par meshoptimizer (vendor/meshopt_simplifier.module.js, licence MIT). Son écart « demandé »
// n'est qu'une estimation (moyenne quadratique) : sur un gros cylindre l'écart réel la dépasse jusqu'à 3,6 fois. Ici
// rien n'est cru sur parole. Chaque morceau d'un seul tenant (composante) est allégé à part, puis MESURÉ dans les deux
// sens :
//   1) chaque sommet d'origine disparu, et le centre du cercle inscrit de chaque triangle d'origine disparu (son point
//      le plus éloigné de ses côtés), doit se trouver à moins de l'écart permis de la forme allégée : un trou est
//      refusé dès qu'un de ces points se retrouve trop loin de ce qui reste ;
//   2) des points pris sur chaque triangle nouveau (12 sur une grille, plus le centre) doivent se trouver à moins de
//      l'écart permis de la forme d'origine.
// Deux autres mesures, parce que l'écart seul ne suffit pas pour une ombre :
//   3) le sens des faces : près du centre de chaque triangle nouveau il doit y avoir un triangle d'origine tourné du
//      même côté (à ANGLE près). La passe d'ombres ne dessine que les faces qui tournent le dos à la lampe : une face
//      retournée percerait l'ombre ;
//   4) le volume : l'écart seul laisse amincir tout ce qui est plus mince que deux fois l'écart permis (une barre de
//      7 mm réduite à la moitié de sa section, un petit boyau aplati en ruban), et l'ombre d'une pièce mince se voit
//      quand elle est près d'un projecteur. Chaque morceau doit donc garder son volume, à VOLUME près. Un morceau
//      ouvert (boyau sans bouts) est fermé pour la mesure par un bouchon sur chacun de ses bords ; une simple feuille
//      n'a pas de volume à garder (épaisseur moyenne sous FEUILLE fois l'écart permis) et n'est pas mesurée.
// Si la mesure échoue, la demande est divisée par deux et le morceau est refait ; s'il échoue encore après ESSAIS
// demandes, il garde sa forme. Un morceau accepté est repris (PASSES fois au plus) : meshoptimizer repart alors de la
// forme allégée, trouve d'autres triangles à retirer, et la mesure se fait toujours contre la forme d'ORIGINE (les
// écarts ne s'additionnent pas).
//
// Module sans three.js ni DOM : il sert au fil de calcul (allege-travail.js) et aux essais (essais/allege.test.mjs).

/** Composantes de moins de triangles que cela : laissées telles quelles. */
export const PETITE_PIECE = 8;
/** La forme allégée n'est gardée que si elle compte au plus cette part des triangles d'origine. */
export const GAIN = 0.7;
/** Part de l'écart permis demandée d'abord à meshoptimizer. */
export const DEMANDE = 0.5;
/** Demandes successives, chacune de moitié, avant de renoncer. */
export const ESSAIS = 5;
/** Reprises d'un morceau accepté. */
export const PASSES = 3;
/** Une reprise n'est gardée que si elle retire encore au moins cette part des triangles. */
export const REPRISE_MIN = 0.05;
/** L'écart est mesuré par points : il doit tenir dans cette part de l'écart permis. */
export const MARGE = 0.97;
/** Angle au plus, en degrés, entre un triangle nouveau et un triangle d'origine proche (sens des faces). */
export const ANGLE = 75;
/** Volume d'un morceau allégé, rapporté à son volume d'origine : bornes permises. */
export const VOLUME = [0.75, 1.25];
/** Épaisseur moyenne (4 × volume ÷ aire), en parts de l'écart permis, sous laquelle un morceau est une feuille. */
export const FEUILLE_MINCE = 0.2;
/**
 * Révision du calcul. À AUGMENTER dès qu'un même maillage peut donner une autre forme (règle, mesure ou version de
 * meshoptimizer changée) : les formes gardées dans le navigateur (allege-reserve.js) sont alors recalculées.
 * essais/allege.test.mjs retient l'empreinte d'une forme de référence et échoue si elle change sans cela.
 */
export const REVISION = 1;
/** Ce dont dépend une forme, en dehors du maillage et de l'écart permis : entre dans la clé de la réserve. */
export const SIGNATURE = ['r' + REVISION, PETITE_PIECE, GAIN, DEMANDE, ESSAIS, PASSES, REPRISE_MIN, MARGE, ANGLE, VOLUME.join('-'), FEUILLE_MINCE].join(',');
const COS2 = Math.cos(ANGLE * Math.PI / 180) ** 2;
/** Triangles par feuille de l'arbre de recherche. */
const FEUILLE = 4;

// ---------------------------------------------------------------------------------------------------------------------
// Sommets identiques

/**
 * Réunit les sommets identiques : mêmes nombres dans tous les champs donnés (−0 compte pour 0).
 *   n       nombre de sommets
 *   champs  [{ a: tableau, t: nombres par sommet }, …] ; avec la seule position, réunit les sommets posés au même endroit
 * Renvoie ids (numéro de chaque sommet, dans l'ordre de première rencontre), rep (premier sommet de chaque numéro), nb.
 */
export function soude(n, champs) {
  let c = 0; for (const f of champs) c += f.t;
  const f32 = new Float32Array(n * c), mots = new Uint32Array(f32.buffer);
  let o = 0;
  for (const { a, t } of champs) {
    if (a.length < n * t) throw new Error('champ plus court que le nombre de sommets');
    for (let i = 0; i < n; i++) for (let k = 0; k < t; k++) f32[i * c + o + k] = a[i * t + k] + 0;   // + 0 : −0 devient 0
    o += t;
  }
  const ids = new Uint32Array(n), rep = new Uint32Array(n);
  let taille = 16; while (taille < n * 2) taille *= 2;
  const table = new Int32Array(taille).fill(-1), masque = taille - 1;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    const s = i * c; let h = 0x2545f491;
    // brassage complet de chaque mot : les nombres « ronds » ne diffèrent que par leurs bits de poids fort
    for (let k = 0; k < c; k++) { h ^= mots[s + k]; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); h ^= h >>> 16; }
    for (h &= masque; ; h = (h + 1) & masque) {
      const j = table[h];
      if (j < 0) { table[h] = nb; rep[nb] = i; ids[i] = nb++; break; }
      const r = rep[j] * c; let pareil = true;
      for (let k = 0; k < c; k++) if (mots[r + k] !== mots[s + k]) { pareil = false; break; }
      if (pareil) { ids[i] = j; break; }
    }
  }
  return { ids, rep: rep.subarray(0, nb), nb };
}

// ---------------------------------------------------------------------------------------------------------------------
// Distance d'un point à un triangle, arbre de recherche

/** Carré de la distance du point p au segment ab. */
function distSeg2(px, py, pz, ax, ay, az, bx, by, bz) {
  const ux = bx - ax, uy = by - ay, uz = bz - az, l2 = ux * ux + uy * uy + uz * uz;
  let s = l2 > 0 ? ((px - ax) * ux + (py - ay) * uy + (pz - az) * uz) / l2 : 0;
  s = s < 0 ? 0 : s > 1 ? 1 : s;
  const dx = ax + s * ux - px, dy = ay + s * uy - py, dz = az + s * uz - pz;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Carré de la distance du point p au triangle abc (Ericson, Real-Time Collision Detection, 5.1.5). Un triangle sans
 * aire est traité comme ses trois côtés.
 */
function distTri2(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  const va = d3 * d6 - d5 * d4, vb = d5 * d2 - d1 * d6, vc = d1 * d4 - d3 * d2, somme = va + vb + vc;
  // aire nulle (à l'arrondi près) : le plus proche des trois côtés
  const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx, aire2 = nx * nx + ny * ny + nz * nz;
  const l2 = Math.max(abx * abx + aby * aby + abz * abz, acx * acx + acy * acy + acz * acz);
  if (!(aire2 > 1e-24 * l2 * l2) || !(somme > 0)) {
    return Math.min(distSeg2(px, py, pz, ax, ay, az, bx, by, bz), distSeg2(px, py, pz, bx, by, bz, cx, cy, cz), distSeg2(px, py, pz, cx, cy, cz, ax, ay, az));
  }
  let u, v, w;
  if (d1 <= 0 && d2 <= 0) { u = 1; v = 0; w = 0; }
  else if (d3 >= 0 && d4 <= d3) { u = 0; v = 1; w = 0; }
  else if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3); u = 1 - v; w = 0; }
  else if (d6 >= 0 && d5 <= d6) { u = 0; v = 0; w = 1; }
  else if (vb <= 0 && d2 >= 0 && d6 <= 0) { w = d2 / (d2 - d6); u = 1 - w; v = 0; }
  else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); u = 0; v = 1 - w; }
  else { v = vb / somme; w = vc / somme; u = 1 - v - w; }
  const dx = u * ax + v * bx + w * cx - px, dy = u * ay + v * by + w * cy - py, dz = u * az + v * bz + w * cz - pz;
  return dx * dx + dy * dy + dz * dz;
}

/** Arbre de boîtes englobantes sur les triangles tri (numéros de sommets dans pos) : recherche de proximité. */
export class Arbre {
  constructor(pos, tri) {
    const n = (tri.length / 3) | 0;
    this.pos = pos; this.tri = tri; this.n = n;
    const ordre = this.ordre = new Uint32Array(n); for (let i = 0; i < n; i++) ordre[i] = i;
    const max = Math.max(1, 2 * n);
    this.b = new Float32Array(max * 6); this.g = new Int32Array(max); this.d = new Int32Array(max); this.nn = 0;
    this.haut = 0;
    if (n) {
      const c = new Float32Array(n * 3);
      for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) c[t * 3 + k] = (pos[tri[t * 3] * 3 + k] + pos[tri[t * 3 + 1] * 3 + k] + pos[tri[t * 3 + 2] * 3 + k]) / 3;
      this._noeud(0, n, c, 1);
    }
    this.pile = new Int32Array(this.haut + 2);
  }

  _noeud(deb, fin, c, prof) {
    const { pos, tri, ordre, b } = this, moi = this.nn++, o = moi * 6;
    if (prof > this.haut) this.haut = prof;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    let cx0 = Infinity, cy0 = Infinity, cz0 = Infinity, cx1 = -Infinity, cy1 = -Infinity, cz1 = -Infinity;
    for (let i = deb; i < fin; i++) {
      const t = ordre[i] * 3;
      for (let k = 0; k < 3; k++) {
        const s = tri[t + k] * 3, x = pos[s], y = pos[s + 1], z = pos[s + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const x = c[t], y = c[t + 1], z = c[t + 2];
      if (x < cx0) cx0 = x; if (x > cx1) cx1 = x; if (y < cy0) cy0 = y; if (y > cy1) cy1 = y; if (z < cz0) cz0 = z; if (z > cz1) cz1 = z;
    }
    b[o] = x0; b[o + 1] = y0; b[o + 2] = z0; b[o + 3] = x1; b[o + 4] = y1; b[o + 5] = z1;
    if (fin - deb <= FEUILLE) { this.g[moi] = -1 - deb; this.d[moi] = fin - deb; return moi; }
    // coupe au milieu de l'axe le plus long des centres ; si tout tombe du même côté, coupe au milieu de la liste
    const ex = cx1 - cx0, ey = cy1 - cy0, ez = cz1 - cz0, axe = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2;
    const pivot = axe === 0 ? (cx0 + cx1) / 2 : axe === 1 ? (cy0 + cy1) / 2 : (cz0 + cz1) / 2;
    let i = deb, j = fin - 1;
    while (i <= j) {
      if (c[ordre[i] * 3 + axe] < pivot) i++;
      else { const q = ordre[i]; ordre[i] = ordre[j]; ordre[j] = q; j--; }
    }
    if (i === deb || i === fin) i = (deb + fin) >> 1;
    this.g[moi] = this._noeud(deb, i, c, prof + 1);
    this.d[moi] = this._noeud(i, fin, c, prof + 1);
    return moi;
  }

  /** Carré de la distance du point au triangle numéro t. */
  distTriangle2(t, x, y, z) {
    const { pos, tri } = this, a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, c = tri[t * 3 + 2] * 3;
    return distTri2(x, y, z, pos[a], pos[a + 1], pos[a + 2], pos[b], pos[b + 1], pos[b + 2], pos[c], pos[c + 1], pos[c + 2]);
  }

  /** Vrai s'il existe un triangle à moins de √r2 du point. S'arrête au premier trouvé. */
  pres(x, y, z, r2) {
    if (!this.n) return false;
    const { b, g, d, ordre, pile } = this;
    let h = 0; pile[h++] = 0;
    while (h) {
      const n = pile[--h], o = n * 6;
      let dx = b[o] - x; if (dx < 0) { dx = x - b[o + 3]; if (dx < 0) dx = 0; }
      let dy = b[o + 1] - y; if (dy < 0) { dy = y - b[o + 4]; if (dy < 0) dy = 0; }
      let dz = b[o + 2] - z; if (dz < 0) { dz = z - b[o + 5]; if (dz < 0) dz = 0; }
      if (dx * dx + dy * dy + dz * dz > r2) continue;
      const gn = g[n];
      if (gn < 0) {
        for (let i = -1 - gn, f = i + d[n]; i < f; i++) if (this.distTriangle2(ordre[i], x, y, z) <= r2) return true;
      } else { pile[h++] = gn; pile[h++] = d[n]; }
    }
    return false;
  }

  /**
   * Vrai s'il existe, à moins de √r2 du point, un triangle tourné du même côté que le vecteur (nx, ny, nz) : sa
   * normale (sens des coins a, b, c) fait avec lui un angle de moins de ANGLE. Un triangle sans aire ne compte pas.
   */
  presOriente(x, y, z, r2, nx, ny, nz) {
    if (!this.n) return false;
    const { b, g, d, ordre, pile, pos, tri } = this, seuil = COS2 * (nx * nx + ny * ny + nz * nz);
    let h = 0; pile[h++] = 0;
    while (h) {
      const n = pile[--h], o = n * 6;
      let dx = b[o] - x; if (dx < 0) { dx = x - b[o + 3]; if (dx < 0) dx = 0; }
      let dy = b[o + 1] - y; if (dy < 0) { dy = y - b[o + 4]; if (dy < 0) dy = 0; }
      let dz = b[o + 2] - z; if (dz < 0) { dz = z - b[o + 5]; if (dz < 0) dz = 0; }
      if (dx * dx + dy * dy + dz * dz > r2) continue;
      const gn = g[n];
      if (gn < 0) {
        for (let i = -1 - gn, f = i + d[n]; i < f; i++) {
          const t = ordre[i];
          if (this.distTriangle2(t, x, y, z) > r2) continue;
          const A = tri[t * 3] * 3, B = tri[t * 3 + 1] * 3, C = tri[t * 3 + 2] * 3;
          const ux = pos[B] - pos[A], uy = pos[B + 1] - pos[A + 1], uz = pos[B + 2] - pos[A + 2];
          const vx = pos[C] - pos[A], vy = pos[C + 1] - pos[A + 1], vz = pos[C + 2] - pos[A + 2];
          const mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx, s = mx * nx + my * ny + mz * nz;
          if (s > 0 && s * s > seuil * (mx * mx + my * my + mz * mz)) return true;
        }
      } else { pile[h++] = gn; pile[h++] = d[n]; }
    }
    return false;
  }

  /** Carré de la distance du point au triangle le plus proche (Infinity sans triangle). */
  proche(x, y, z) {
    let mieux = Infinity;
    if (!this.n) return mieux;
    const { b, g, d, ordre, pile } = this;
    let h = 0; pile[h++] = 0;
    while (h) {
      const n = pile[--h], o = n * 6;
      let dx = b[o] - x; if (dx < 0) { dx = x - b[o + 3]; if (dx < 0) dx = 0; }
      let dy = b[o + 1] - y; if (dy < 0) { dy = y - b[o + 4]; if (dy < 0) dy = 0; }
      let dz = b[o + 2] - z; if (dz < 0) { dz = z - b[o + 5]; if (dz < 0) dz = 0; }
      if (dx * dx + dy * dy + dz * dz >= mieux) continue;
      const gn = g[n];
      if (gn < 0) {
        for (let i = -1 - gn, f = i + d[n]; i < f; i++) { const q = this.distTriangle2(ordre[i], x, y, z); if (q < mieux) mieux = q; }
      } else { pile[h++] = gn; pile[h++] = d[n]; }
    }
    return mieux;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Composantes, ensemble de triangles

/** Morceaux d'un seul tenant : comp[sommet] = numéro du morceau (dans l'ordre de première rencontre des triangles). */
export function composantes(nb, tri) {
  const parent = new Int32Array(nb); for (let i = 0; i < nb; i++) parent[i] = i;
  const racine = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let t = 0; t < tri.length; t += 3) {
    const a = racine(tri[t]), b = racine(tri[t + 1]);
    if (b !== a) parent[b] = a;
    const c = racine(tri[t + 2]); if (c !== a) parent[c] = a;
  }
  const num = new Int32Array(nb).fill(-1), comp = new Int32Array(nb).fill(-1);
  let nc = 0;
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
    const v = tri[t + k], r = racine(v);
    if (num[r] < 0) num[r] = nc++;
    comp[v] = num[r];
  }
  return { comp, nc };
}

/** Ensemble de triangles orientés (a, b, c) : (b, c, a) est le même triangle, (a, c, b) non. */
class Ensemble {
  constructor(tri) {
    const n = tri.length / 3; let taille = 16; while (taille < n * 2) taille *= 2;
    this.table = new Int32Array(taille).fill(-1); this.masque = taille - 1; this.tri = tri;
    this.a = 0; this.b = 0; this.c = 0;
    for (let t = 0; t < n; t++) {
      let h = this._cle(tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]);
      while (this.table[h] >= 0) h = (h + 1) & this.masque;
      this.table[h] = t;
    }
  }
  _cle(a, b, c) {
    // le plus petit numéro d'abord, sans changer le sens
    if (b < a && b <= c) { const q = a; a = b; b = c; c = q; } else if (c < a && c < b) { const q = a; a = c; c = b; b = q; }
    this.a = a; this.b = b; this.c = c;
    let h = Math.imul(a, 0x85ebca6b) ^ Math.imul(b, 0xc2b2ae35) ^ Math.imul(c, 0x27d4eb2f);
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
    return h & this.masque;
  }
  contient(a, b, c) {
    let h = this._cle(a, b, c); const { table, tri, masque } = this; a = this.a; b = this.b; c = this.c;
    for (let t = table[h]; t >= 0; h = (h + 1) & masque, t = table[h]) {
      const x = tri[t * 3], y = tri[t * 3 + 1], z = tri[t * 3 + 2];
      if ((x === a && y === b && z === c) || (y === a && z === b && x === c) || (z === a && x === b && y === c)) return true;
    }
    return false;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Volume d'un morceau

/**
 * Volume et aire des triangles tri (numéros de sommets dans pos). Un bord libre (arête qui n'a pas sa jumelle en sens
 * inverse) est fermé pour la mesure par un bouchon : des triangles en éventail entre le bord et le centre de ses
 * sommets. Un tuyau sans bouts a ainsi le volume du tuyau plein ; une feuille plane, un volume nul.
 */
export function volumeFerme(pos, tri) {
  const n = tri.length / 3;
  if (!n) return { volume: 0, aire: 0 };
  // repère local : le premier sommet (les morceaux sont à des mètres de l'origine du maillage)
  const ox = pos[tri[0] * 3], oy = pos[tri[0] * 3 + 1], oz = pos[tri[0] * 3 + 2];
  let V = 0, A = 0;
  // arêtes orientées : table (a, b) → nombre de passages, adressage ouvert
  let taille = 16; while (taille < n * 6) taille *= 2;
  const ka = new Int32Array(taille).fill(-1), kb = new Int32Array(taille), kn = new Int32Array(taille), masque = taille - 1;
  const case_ = (a, b) => {
    let h = Math.imul(a, 0x85ebca6b) ^ Math.imul(b, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
    for (h &= masque; ka[h] >= 0 && (ka[h] !== a || kb[h] !== b); h = (h + 1) & masque);
    return h;
  };
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t], b = tri[t + 1], c = tri[t + 2];
    const ax = pos[a * 3] - ox, ay = pos[a * 3 + 1] - oy, az = pos[a * 3 + 2] - oz, bx = pos[b * 3] - ox, by = pos[b * 3 + 1] - oy, bz = pos[b * 3 + 2] - oz, cx = pos[c * 3] - ox, cy = pos[c * 3 + 1] - oy, cz = pos[c * 3 + 2] - oz;
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    A += Math.sqrt(nx * nx + ny * ny + nz * nz) / 2; V += (ax * nx + ay * ny + az * nz) / 6;
    for (let k = 0; k < 3; k++) { const u = tri[t + k], v = tri[t + (k + 1) % 3], h = case_(u, v); if (ka[h] < 0) { ka[h] = u; kb[h] = v; } kn[h]++; }
  }
  // arêtes de bord (plus de passages que la jumelle), regroupées en bords d'un seul tenant
  const bord = [];
  for (let h = 0; h < taille; h++) {
    if (ka[h] < 0) continue;
    const j = case_(kb[h], ka[h]), libres = kn[h] - (ka[j] < 0 ? 0 : kn[j]);
    for (let q = 0; q < libres; q++) bord.push(ka[h], kb[h]);
  }
  if (bord.length) {
    const parent = new Map(), racine = i => { let r = i; while (parent.get(r) !== r) r = parent.get(r); while (parent.get(i) !== r) { const s = parent.get(i); parent.set(i, r); i = s; } return r; };
    for (const v of bord) if (!parent.has(v)) parent.set(v, v);
    for (let i = 0; i < bord.length; i += 2) { const a = racine(bord[i]), b = racine(bord[i + 1]); if (a !== b) parent.set(b, a); }
    const centres = new Map();
    for (let i = 0; i < bord.length; i += 2) {
      const r = racine(bord[i]); let c = centres.get(r); if (!c) centres.set(r, c = [0, 0, 0, 0]);
      const v = bord[i] * 3; c[0] += pos[v] - ox; c[1] += pos[v + 1] - oy; c[2] += pos[v + 2] - oz; c[3]++;
    }
    for (let i = 0; i < bord.length; i += 2) {
      // bouchon : triangle (b, a, centre), en sens inverse de l'arête de bord a → b
      const c = centres.get(racine(bord[i])), a = bord[i] * 3, b = bord[i + 1] * 3;
      const ax = pos[a] - ox, ay = pos[a + 1] - oy, az = pos[a + 2] - oz, bx = pos[b] - ox, by = pos[b + 1] - oy, bz = pos[b + 2] - oz, cx = c[0] / c[3], cy = c[1] / c[3], cz = c[2] / c[3];
      V += (bx * (ay * cz - az * cy) + by * (az * cx - ax * cz) + bz * (ax * cy - ay * cx)) / 6;
    }
  }
  return { volume: V, aire: A };
}

// ---------------------------------------------------------------------------------------------------------------------
// Mesure de l'écart

// Points mesurés sur un triangle nouveau : grille au quart (sans les coins, qui sont des sommets d'origine) ; le centre
// est mesuré à part, avec le sens de la face.
const POINTS = [];
for (let i = 0; i <= 4; i++) for (let j = 0; i + j <= 4; j++) { const k = 4 - i - j; if (i !== 4 && j !== 4 && k !== 4) POINTS.push(i / 4, j / 4, k / 4); }
/** Triangle trop effilé pour que sa normale ait un sens (sinus du plus petit angle sous 1 ‰) : sens non contrôlé. */
const EFFILE = 1e-6;

/**
 * Vrai si la forme W ne s'écarte pas de plus de √r2 de la forme d'origine W0 (arbre a0, ensemble ens0), dans les deux
 * sens, garde le sens de ses faces et son volume. marque : tableau de travail, un octet par sommet ; volume0 : volume
 * d'origine du morceau, ou 0 pour une feuille (volume non mesuré).
 */
function tient(pos, W0, a0, ens0, W, r2, marque, volume0) {
  // volume gardé (mesure la moins chère : d'abord)
  if (volume0) { const q = volumeFerme(pos, W).volume / volume0; if (!(q >= VOLUME[0] && q <= VOLUME[1])) return false; }
  const a1 = new Arbre(pos, W), ens1 = new Ensemble(W), nl = marque.length;
  // sens 1 : sommets d'origine disparus
  marque.fill(0);
  for (let i = 0; i < W.length; i++) marque[W[i]] = 1;
  for (let v = 0; v < nl; v++) if (!marque[v] && !a1.pres(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], r2)) return false;
  // sens 1, suite : centre du cercle inscrit des triangles d'origine disparus (coins pondérés par le côté opposé)
  for (let t = 0; t < W0.length; t += 3) {
    const a = W0[t], b = W0[t + 1], c = W0[t + 2];
    if (ens1.contient(a, b, c)) continue;
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2], bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2], cx = pos[c * 3], cy = pos[c * 3 + 1], cz = pos[c * 3 + 2];
    const la = Math.hypot(cx - bx, cy - by, cz - bz), lb = Math.hypot(ax - cx, ay - cy, az - cz), lc = Math.hypot(bx - ax, by - ay, bz - az), l = la + lb + lc;
    if (!(l > 0)) continue;
    if (!a1.pres((la * ax + lb * bx + lc * cx) / l, (la * ay + lb * by + lc * cy) / l, (la * az + lb * bz + lc * cz) / l, r2)) return false;
  }
  // sens 2 : points des triangles nouveaux
  for (let t = 0; t < W.length; t += 3) {
    const a = W[t], b = W[t + 1], c = W[t + 2];
    if (ens0.contient(a, b, c)) continue;
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2], bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2], cx = pos[c * 3], cy = pos[c * 3 + 1], cz = pos[c * 3 + 2];
    for (let p = 0; p < POINTS.length; p += 3) {
      const u = POINTS[p], v = POINTS[p + 1], w = POINTS[p + 2];
      if (!a0.pres(u * ax + v * bx + w * cx, u * ay + v * by + w * cy, u * az + v * bz + w * cz, r2)) return false;
    }
    // centre : à moins de l'écart permis d'un triangle d'origine tourné du même côté
    const gx = (ax + bx + cx) / 3, gy = (ay + by + cy) / 3, gz = (az + bz + cz) / 3;
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l2 = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (cx - bx) ** 2 + (cy - by) ** 2 + (cz - bz) ** 2);
    if (nx * nx + ny * ny + nz * nz > EFFILE * l2 * l2 ? !a0.presOriente(gx, gy, gz, r2, nx, ny, nz) : !a0.pres(gx, gy, gz, r2)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------
// Forme allégée d'un maillage

/**
 * Forme allégée d'un maillage, pour la passe d'ombres.
 *   S         MeshoptSimplifier prêt (await S.ready)
 *   m         { position: Float32Array, index?: Uint16Array | Uint32Array } : maillage rigide (pas d'os : un
 *             triangle allégé qui enjamberait une articulation couperait le coude plié)
 *   ecart     écart permis, dans l'unité des positions
 *   reglages  { demande, essais, passes } (par défaut DEMANDE, ESSAIS, PASSES)
 * Renvoie { index, triangles: { origine, forme }, composantes, renonces } : index est la liste de triangles allégée
 * (Uint16Array ou Uint32Array selon le nombre de sommets), ou null quand elle n'apporte pas assez (GAIN) ; renonces
 * compte les morceaux gardés tels quels faute de tenir la mesure.
 */
export function formeAllegee(S, m, ecart, reglages = {}) {
  const P = m.position, n = P.length / 3;
  if (!Number.isInteger(n)) throw new Error('positions : nombre non multiple de 3');
  const I = m.index || null, nI = I ? I.length : n;
  if (nI % 3) throw new Error('nombre de sommets à dessiner non multiple de 3');
  if (!(ecart > 0)) throw new Error('écart permis nul ou négatif');
  if (I) for (let i = 0; i < nI; i++) if (!(I[i] < n)) throw new Error('index hors des sommets');
  const demande0 = ecart * (reglages.demande ?? DEMANDE), essais = reglages.essais ?? ESSAIS, passes = reglages.passes ?? PASSES;
  const r2 = (ecart * MARGE) ** 2;

  // sommets réunis ; triangles sans deux coins confondus
  const s = soude(n, [{ a: P, t: 3 }]);
  const T = new Uint32Array(nI);
  let nT = 0;
  for (let t = 0; t < nI; t += 3) {
    const a = s.ids[I ? I[t] : t], b = s.ids[I ? I[t + 1] : t + 1], c = s.ids[I ? I[t + 2] : t + 2];
    if (a === b || b === c || a === c) continue;
    T[nT * 3] = a; T[nT * 3 + 1] = b; T[nT * 3 + 2] = c; nT++;
  }
  const { comp, nc } = composantes(s.nb, T.subarray(0, nT * 3));
  // triangles rangés par composante (ordre d'origine gardé dans chacune)
  const debC = new Uint32Array(nc + 1);
  for (let t = 0; t < nT; t++) debC[comp[T[t * 3]] + 1]++;
  for (let c = 0; c < nc; c++) debC[c + 1] += debC[c];
  const rang = debC.slice(0, nc), parC = new Uint32Array(nT);
  for (let t = 0; t < nT; t++) parC[rang[comp[T[t * 3]]]++] = t;

  const loc = new Int32Array(s.nb).fill(-1), sortie = [];
  let renonces = 0, total = 0;
  for (let c = 0; c < nc; c++) {
    const t0 = debC[c], nt = debC[c + 1] - t0;
    // sommets de la composante : numéros locaux, positions
    const W0 = new Uint32Array(nt * 3), glob = [];
    for (let i = 0; i < nt; i++) for (let k = 0; k < 3; k++) {
      const g = T[parC[t0 + i] * 3 + k];
      if (loc[g] < 0) { loc[g] = glob.length; glob.push(g); }
      W0[i * 3 + k] = loc[g];
    }
    const nl = glob.length;
    let W = W0;
    if (nt >= PETITE_PIECE) {
      const pos = new Float32Array(nl * 3);
      for (let v = 0; v < nl; v++) { const o = s.rep[glob[v]] * 3; pos[v * 3] = P[o]; pos[v * 3 + 1] = P[o + 1]; pos[v * 3 + 2] = P[o + 2]; }
      let a0 = null, ens0 = null, marque = null, volume0 = 0, demande = demande0;
      for (let passe = 0; passe < passes && W.length >= 12; passe++) {
        let accepte = false;
        for (let essai = 0; essai < essais; essai++) {
          const cand = S.simplify(W, pos, 3, 0, demande, ['ErrorAbsolute'])[0];
          // rien à retirer (ou, à la reprise, presque rien) : on s'arrête là
          if (cand.length > (passe ? W.length * (1 - REPRISE_MIN) : W.length - 1)) break;
          if (!a0) {
            a0 = new Arbre(pos, W0); ens0 = new Ensemble(W0); marque = new Uint8Array(nl);
            const v = volumeFerme(pos, W0);
            if (4 * Math.abs(v.volume) >= FEUILLE_MINCE * ecart * v.aire) volume0 = v.volume;
          }
          if (tient(pos, W0, a0, ens0, cand, r2, marque, volume0)) { W = cand; accepte = true; break; }
          demande /= 2;
          if (essai === essais - 1 && passe === 0) renonces++;
        }
        if (!accepte) break;
      }
    }
    const out = new Uint32Array(W.length);
    for (let i = 0; i < W.length; i++) out[i] = s.rep[glob[W[i]]];
    sortie.push(out); total += out.length;
    for (let v = 0; v < nl; v++) loc[glob[v]] = -1;
  }

  const triangles = { origine: nI / 3, forme: total / 3 };
  let index = null;
  if (total && triangles.forme <= triangles.origine * GAIN) {
    index = new (n > 65535 ? Uint32Array : Uint16Array)(total);
    let o = 0; for (const a of sortie) { index.set(a, o); o += a.length; }
  }
  return { index, triangles, composantes: nc, renonces };
}
