// pointage.js : (v68) pointage (survol, clic, toucher) sans parcourir tous les triangles des gros maillages.
// Depuis que le décor et les pièces de la Cubex sont réunis en gros maillages (v61, v68), pointer un objet demandait à
// three d'essayer le rayon sur chaque triangle de chaque gros maillage que le rayon frôle : plusieurs centaines de
// milliers de triangles par pointage, à chaque mouvement de la souris sur ordinateur et à chaque toucher. Pour un
// travailleur c'était pire : chaque sommet de chaque triangle était d'abord déplacé par ses os (jusqu'à 180 ms).
// Ici les triangles d'un maillage sont pris par blocs de 256, dans leur ordre (pièce après pièce dans un maillage
// réuni : des voisins dans l'espace). La boîte englobante de chaque bloc est connue d'avance ; le rayon n'essaie que
// les triangles des blocs dont il traverse la boîte, à sa portée. Les triangles sont essayés par three lui-même, plage
// par plage : mêmes résultats (objet, distance, face), dans le même ordre.
// Maillage à os (travailleur) : pour chaque bloc et chaque os qui tire un de ses sommets, la boîte de ces sommets est
// gardée dans le repère de l'os. Un sommet déplacé par ses os est une moyenne pondérée de ses positions rigides : il
// reste dans la boîte qui réunit les boîtes de ses os, quelle que soit la posture. Ces boîtes ne sont refaites que
// lorsqu'un os a bougé (quelques additions par bloc), jamais sommet par sommet.
import * as THREE from '../vendor/three.module.min.js';

export const BLOC = 256;      // triangles par bloc
export const SEUIL = 2048;    // triangles : en dessous, le lancer de rayon de three suffit (maillages ordinaires)
const MARGE = 1e-4;           // m : les boîtes débordent d'un dixième de millimètre (arrondis du calcul)
const rayonDeThree = THREE.Mesh.prototype.raycast, rayonDeThreeOs = THREE.SkinnedMesh.prototype.raycast;
/** Compteurs (mesures et essais) : plages de triangles confiées à three et triangles qu'elles contiennent. */
export const compte = { plages: 0, triangles: 0 };
const BLOCS = new WeakMap();      // géométrie → blocs (maillages ordinaires)
const BLOCS_OS = new WeakMap();   // maillage à os → blocs par os
const _inv = new THREE.Matrix4(), _ray = new THREE.Ray(), _sphere = new THREE.Sphere();
// three avance de trois en trois depuis le début de la plage (ou du groupe) : un début qui n'est pas multiple de 3
// décalerait les triangles par rapport aux blocs. Jamais vu, mais dans ce cas le maillage est laissé à three.
const groupesAlignes = geo => geo.groups.every(g => g.start % 3 === 0);
// numéro de version d'un attribut (celui de son tampon s'il est entrelacé) : il monte quand son contenu est changé
const versionDe = a => (a ? (a.isInterleavedBufferAttribute ? a.data.version : a.version) : -1);

/** Boîtes englobantes des blocs de triangles d'une géométrie, gardées à part ; refaites si ses sommets ont changé. */
export function blocsDe(geo) {
  const pos = geo.attributes.position, idx = geo.index, n = idx ? idx.count : pos.count, vp = versionDe(pos), vi = versionDe(idx);
  const B = BLOCS.get(geo);
  if (B && B.pos === pos && B.idx === idx && B.version === vp && B.vIndex === vi && B.n === n) return B;
  const pas = 3 * BLOC, nb = Math.ceil(n / pas), bt = new Float64Array(nb * 6);
  // lecture directe des tableaux quand c'est possible (positions en flottants, non entrelacées) : dix fois plus rapide
  const direct = !pos.isInterleavedBufferAttribute && !pos.normalized ? pos.array : null, it = pos.itemSize;
  const ia = idx && !idx.isInterleavedBufferAttribute ? idx.array : null;
  for (let b = 0, o = 0; b < nb; b++, o += 6) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let k = b * pas, fin = Math.min(n, k + pas); k < fin; k++) {
      const i = ia ? ia[k] : idx ? idx.getX(k) : k;
      let x, y, z;
      if (direct) { const q = i * it; x = direct[q]; y = direct[q + 1]; z = direct[q + 2]; } else { x = pos.getX(i); y = pos.getY(i); z = pos.getZ(i); }
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    bt[o] = x0 - MARGE; bt[o + 1] = y0 - MARGE; bt[o + 2] = z0 - MARGE; bt[o + 3] = x1 + MARGE; bt[o + 4] = y1 + MARGE; bt[o + 5] = z1 + MARGE;
  }
  const N = { bt, nb, pas, n, pos, idx, version: vp, vIndex: vi, refus: !groupesAlignes(geo) };
  BLOCS.set(geo, N);
  return N;
}

// Le rayon (origine o, direction d, paramètre de 0 à portee) traverse-t-il la boîte rangée en bt[q..q+5] ?
function touche(bt, q, ox, oy, oz, dx, dy, dz, portee) {
  let t0 = 0, t1 = portee, a, b, c;
  if (dx !== 0) { a = (bt[q] - ox) / dx; b = (bt[q + 3] - ox) / dx; if (a > b) { c = a; a = b; b = c; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return false; }
  else if (ox < bt[q] || ox > bt[q + 3]) return false;
  if (dy !== 0) { a = (bt[q + 1] - oy) / dy; b = (bt[q + 4] - oy) / dy; if (a > b) { c = a; a = b; b = c; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return false; }
  else if (oy < bt[q + 1] || oy > bt[q + 4]) return false;
  if (dz !== 0) { a = (bt[q + 2] - oz) / dz; b = (bt[q + 5] - oz) / dz; if (a > b) { c = a; a = b; b = c; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return false; }
  else if (oz < bt[q + 2] || oz > bt[q + 5]) return false;
  return true;
}
// Portée du rayon dans l'unité de son paramètre (k : longueur dans le monde d'un pas de 1), un rien plus loin pour les arrondis.
const porteeDe = (raycaster, k) => (k > 0 && raycaster.far < Infinity ? raycaster.far / k * (1 + 1e-9) + 1e-9 : Infinity);

// Essaie, par three, les triangles des blocs traversés ; les blocs voisins sont essayés d'un seul tenant et la plage de
// dessin de la géométrie est remise telle quelle à la fin.
function lance(m, raycaster, intersects, B, bt, ox, oy, oz, dx, dy, dz, portee, deThree) {
  const dr = m.geometry.drawRange, s0 = dr.start, c0 = dr.count;
  const d0 = Math.max(0, s0), d1 = Math.min(B.n, s0 + c0);     // la plage de dessin borne aussi le pointage, comme dans three
  let debut = -1;
  try {
    for (let b = 0, q = 0; b <= B.nb; b++, q += 6) {
      if (b < B.nb && touche(bt, q, ox, oy, oz, dx, dy, dz, portee)) { if (debut < 0) debut = b; continue; }
      if (debut < 0) continue;
      const a = Math.max(d0, debut * B.pas), z = Math.min(d1, b * B.pas);
      debut = -1;
      if (z <= a) continue;
      dr.start = a; dr.count = z - a; compte.plages++; compte.triangles += (z - a) / 3;
      deThree.call(m, raycaster, intersects);
    }
  } finally { dr.start = s0; dr.count = c0; }
}

/** Lancer de rayon par blocs, à la place de Mesh.raycast (this : le maillage). */
export function rayonParBlocs(raycaster, intersects) {
  const geo = this.geometry;
  if (this.material === undefined || !geo.attributes.position) return;
  const B = blocsDe(geo);
  if (B.refus || Math.max(0, geo.drawRange.start) % 3) return rayonDeThree.call(this, raycaster, intersects);
  if (geo.boundingSphere === null) geo.computeBoundingSphere();
  _sphere.copy(geo.boundingSphere).applyMatrix4(this.matrixWorld);
  if (!raycaster.ray.intersectsSphere(_sphere)) return;
  _inv.copy(this.matrixWorld).invert(); _ray.copy(raycaster.ray).applyMatrix4(_inv);
  // longueur, dans le monde, d'un pas de 1 le long du rayon ramené dans le repère du maillage
  const o = _ray.origin, d = _ray.direction, e = this.matrixWorld.elements;
  const k = Math.hypot(e[0] * d.x + e[4] * d.y + e[8] * d.z, e[1] * d.x + e[5] * d.y + e[9] * d.z, e[2] * d.x + e[6] * d.y + e[10] * d.z);
  lance(this, raycaster, intersects, B, B.bt, o.x, o.y, o.z, d.x, d.y, d.z, porteeDe(raycaster, k), rayonDeThree);
}

const etale = v => { v &= 1023; v = (v | (v << 16)) & 0x030000FF; v = (v | (v << 8)) & 0x0300F00F; v = (v | (v << 4)) & 0x030C30C3; return (v | (v << 2)) & 0x09249249; };
/**
 * Range les triangles d'une géométrie indexée par voisinage (courbe de Morton de leurs centres) : des triangles qui se
 * suivent dans l'index sont alors voisins dans l'espace et les blocs du pointage sont de petites boîtes. Sert aux
 * surfaces générées rangée par rangée (le roc de la galerie, anneau par anneau : chaque bloc traversait la galerie de
 * part en part). Mêmes triangles, même sens : seul leur ordre change, ce qui ne se voit pas sur un maillage opaque.
 * Refusé (false) sans index, avec des groupes de matériaux ou une plage de dessin réduite.
 */
export function rangeTriangles(geo) {
  const idx = geo.index, pos = geo.attributes.position, dr = geo.drawRange;
  if (!idx || !pos || idx.isInterleavedBufferAttribute || geo.groups.length || dr.start !== 0 || dr.count !== Infinity) return false;
  const a = idx.array, nt = Math.floor(idx.count / 3);
  if (nt < 2 || nt >= 4194304) return false;
  const C = new Float64Array(3 * nt);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let t = 0, q = 0; t < nt; t++, q += 3) {
    const i = a[q], j = a[q + 1], k = a[q + 2];
    const x = C[q] = pos.getX(i) + pos.getX(j) + pos.getX(k), y = C[q + 1] = pos.getY(i) + pos.getY(j) + pos.getY(k), z = C[q + 2] = pos.getZ(i) + pos.getZ(j) + pos.getZ(k);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  // même pas sur les trois axes (1024 cases sur le plus long) : des paquets aussi larges que hauts
  const ech = 1023.999 / Math.max(x1 - x0, y1 - y0, z1 - z0, 1e-9), cles = new Float64Array(nt);
  for (let t = 0, q = 0; t < nt; t++, q += 3) {
    const m = etale((C[q] - x0) * ech) | (etale((C[q + 1] - y0) * ech) << 1) | (etale((C[q + 2] - z0) * ech) << 2);
    cles[t] = m * 4194304 + t;          // clé de Morton (30 bits), puis le rang d'origine : tri répétable
  }
  cles.sort();
  const b = a.slice();
  for (let r = 0, q = 0; r < nt; r++, q += 3) { const t = 3 * (cles[r] % 4194304); a[q] = b[t]; a[q + 1] = b[t + 1]; a[q + 2] = b[t + 2]; }
  idx.needsUpdate = true;
  return true;
}

const composante = (a, i, c) => (c === 0 ? a.getX(i) : c === 1 ? a.getY(i) : c === 2 ? a.getZ(i) : a.getW(i));

/**
 * Blocs d'un maillage à os : pour chaque bloc de triangles, la liste des os qui tirent ses sommets et, pour chacun, la
 * boîte de ces sommets dans le repère de l'os (centre et demi-côtés). Ne dépend pas de la posture. refus : le maillage
 * est laissé à three (pas de poids, poids négatif, groupes décalés).
 */
export function blocsOsDe(m) {
  const g = m.geometry, pos = g.attributes.position, idx = g.index, sI = g.attributes.skinIndex, sW = g.attributes.skinWeight, sq = m.skeleton;
  const n = idx ? idx.count : pos.count, vp = versionDe(pos), vi = versionDe(idx), vs = versionDe(sI) + versionDe(sW);
  let B = BLOCS_OS.get(m);
  if (B && B.geo === g && B.pos === pos && B.idx === idx && B.version === vp && B.vIndex === vi && B.vPoids === vs && B.n === n && B.sq === sq) return B;
  const pas = 3 * BLOC, nb = Math.ceil(n / pas), nOs = sq ? sq.bones.length : 0;
  B = { geo: g, pos, idx, version: vp, vIndex: vi, vPoids: vs, n, sq, nb, pas, refus: true };
  BLOCS_OS.set(m, B);
  if (!sI || !sW || !nOs || !groupesAlignes(g)) return B;
  const bm = m.bindMatrix.elements;
  const rang = new Int32Array(nOs).fill(-1), utiles = [];     // os qui tirent ce maillage, dans l'ordre de rencontre
  const entree = new Int32Array(nOs).fill(-1);                // os → son entrée dans le bloc en cours
  const vu = new Int32Array(pos.count).fill(-1);              // sommet déjà compté dans le bloc en cours
  const dep = new Uint32Array(nb + 1), eOs = [], eBt = [];
  let sMin = Infinity, sMax = -Infinity;
  for (let b = 0; b < nb; b++) {
    const e0 = dep[b] = eOs.length;
    for (let k = b * pas, fin = Math.min(n, k + pas); k < fin; k++) {
      const i = idx ? idx.getX(k) : k;
      if (vu[i] === b) continue;
      vu[i] = b;
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      // comme three (applyBoneTransform) : le sommet passe par la matrice de liaison, puis par l'inverse de chaque os
      const X = bm[0] * x + bm[4] * y + bm[8] * z + bm[12], Y = bm[1] * x + bm[5] * y + bm[9] * z + bm[13], Z = bm[2] * x + bm[6] * y + bm[10] * z + bm[14];
      let s = 0;
      for (let c = 0; c < 4; c++) {
        const w = composante(sW, i, c);
        if (w === 0) continue;
        const os = composante(sI, i, c);
        if (!(w > 0) || !(os >= 0 && os < nOs) || !sq.boneInverses[os]) return B;
        s += w;
        const e = sq.boneInverses[os].elements;
        const qx = e[0] * X + e[4] * Y + e[8] * Z + e[12], qy = e[1] * X + e[5] * Y + e[9] * Z + e[13], qz = e[2] * X + e[6] * Y + e[10] * Z + e[14];
        let j = entree[os];
        if (j < e0) {
          j = entree[os] = eOs.length;
          if (rang[os] < 0) { rang[os] = utiles.length; utiles.push(os); }
          eOs.push(rang[os]); eBt.push(qx, qy, qz, qx, qy, qz);
        } else {
          const q = 6 * j;
          if (qx < eBt[q]) eBt[q] = qx; if (qy < eBt[q + 1]) eBt[q + 1] = qy; if (qz < eBt[q + 2]) eBt[q + 2] = qz;
          if (qx > eBt[q + 3]) eBt[q + 3] = qx; if (qy > eBt[q + 4]) eBt[q + 4] = qy; if (qz > eBt[q + 5]) eBt[q + 5] = qz;
        }
      }
      if (s < sMin) sMin = s; if (s > sMax) sMax = s;
    }
  }
  dep[nb] = eOs.length;
  if (!(sMin > 0) || !(sMax < Infinity)) return B;            // sommet sans os ou poids illisibles
  const ne = eOs.length, loc = new Float64Array(6 * ne);      // centre et demi-côtés de chaque boîte, dans le repère de l'os
  for (let j = 0, q = 0; j < ne; j++, q += 6) for (let c = 0; c < 3; c++) { loc[q + c] = (eBt[q + c] + eBt[q + 3 + c]) / 2; loc[q + 3 + c] = (eBt[q + 3 + c] - eBt[q + c]) / 2; }
  Object.assign(B, { refus: false, dep, eOs: Uint16Array.from(eOs), loc, os: Int32Array.from(utiles), sMin, sMax,
    mem: new Float64Array(12 * utiles.length + 24).fill(NaN), bt: new Float64Array(6 * nb), tout: new Float64Array(6) });
  return B;
}

// Boîte, dans le monde, de chaque bloc d'un maillage à os pour la posture du moment ; refaite seulement si un os, le
// maillage ou sa matrice de liaison a bougé depuis la dernière fois.
const E12 = [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14];
function poseBlocsOs(m, B) {
  const os = m.skeleton.bones, mem = B.mem, L = B.os, nL = L.length;
  let change = false, k = 0;
  for (let j = 0; j < nL; j++) { const e = os[L[j]].matrixWorld.elements; for (let c = 0; c < 12; c++, k++) { const v = e[E12[c]]; if (mem[k] !== v) { mem[k] = v; change = true; } } }
  const w = m.matrixWorld.elements, bi = m.bindMatrixInverse.elements;
  for (let c = 0; c < 12; c++, k++) { const v = w[E12[c]]; if (mem[k] !== v) { mem[k] = v; change = true; } }
  for (let c = 0; c < 12; c++, k++) { const v = bi[E12[c]]; if (mem[k] !== v) { mem[k] = v; change = true; } }
  if (!change) return;
  B.poses = (B.poses || 0) + 1;
  // D = matrice du maillage × inverse de liaison : three y fait passer la somme pondérée (l'identité, aux arrondis près,
  // quand le maillage est attaché à son squelette)
  const D = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) D[3 * c + r] = w[r] * bi[4 * c] + w[4 + r] * bi[4 * c + 1] + w[8 + r] * bi[4 * c + 2] + (c === 3 ? w[12 + r] : 0);
  const { dep, eOs, loc, bt, tout, sMin, sMax } = B, lo = [0, 0, 0], hi = [0, 0, 0];
  tout[0] = tout[1] = tout[2] = Infinity; tout[3] = tout[4] = tout[5] = -Infinity;
  for (let b = 0, q = 0; b < B.nb; b++, q += 6) {
    lo[0] = lo[1] = lo[2] = Infinity; hi[0] = hi[1] = hi[2] = -Infinity;
    for (let j = dep[b], fin = dep[b + 1]; j < fin; j++) {
      const p = 12 * eOs[j], s = 6 * j, cx = loc[s], cy = loc[s + 1], cz = loc[s + 2], hx = loc[s + 3], hy = loc[s + 4], hz = loc[s + 5];
      for (let r = 0; r < 3; r++) {
        const c = mem[p + r] * cx + mem[p + 3 + r] * cy + mem[p + 6 + r] * cz + mem[p + 9 + r];
        const h = Math.abs(mem[p + r]) * hx + Math.abs(mem[p + 3 + r]) * hy + Math.abs(mem[p + 6 + r]) * hz;
        if (c - h < lo[r]) lo[r] = c - h; if (c + h > hi[r]) hi[r] = c + h;
      }
    }
    // somme des poids d'un sommet : 1 aux arrondis près (sMin à sMax), ce qui rapproche ou éloigne un rien de l'origine
    for (let r = 0; r < 3; r++) { const a = lo[r], z = hi[r]; lo[r] = Math.min(a * sMin, a * sMax); hi[r] = Math.max(z * sMin, z * sMax); }
    const cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, cz = (lo[2] + hi[2]) / 2, hx = (hi[0] - lo[0]) / 2, hy = (hi[1] - lo[1]) / 2, hz = (hi[2] - lo[2]) / 2;
    for (let r = 0; r < 3; r++) {
      const c = D[r] * cx + D[3 + r] * cy + D[6 + r] * cz + D[9 + r];
      const h = Math.abs(D[r]) * hx + Math.abs(D[3 + r]) * hy + Math.abs(D[6 + r]) * hz + MARGE;
      bt[q + r] = c - h; bt[q + 3 + r] = c + h;
      if (c - h < tout[r]) tout[r] = c - h; if (c + h > tout[3 + r]) tout[3 + r] = c + h;
    }
  }
}

/** Lancer de rayon par blocs pour un maillage à os, à la place de SkinnedMesh.raycast (this : le maillage). */
export function rayonParBlocsOs(raycaster, intersects) {
  const B = blocsOsDe(this);
  if (B.refus || this.material === undefined || Math.max(0, this.geometry.drawRange.start) % 3) return rayonDeThreeOs.call(this, raycaster, intersects);
  poseBlocsOs(this, B);
  const o = raycaster.ray.origin, d = raycaster.ray.direction, portee = porteeDe(raycaster, Math.hypot(d.x, d.y, d.z));
  if (!touche(B.tout, 0, o.x, o.y, o.z, d.x, d.y, d.z, portee)) return;
  lance(this, raycaster, intersects, B, B.bt, o.x, o.y, o.z, d.x, d.y, d.z, portee, rayonDeThreeOs);
}

/**
 * Pose le pointage par blocs sur les maillages sous les racines données : les gros maillages ordinaires et tous les
 * maillages à os. Instanciés et maillages à déformations (morph) : laissés à three. Les blocs sont calculés tout de
 * suite, pendant le chargement. Renvoie { maillages, triangles, blocs, os, ms } (os : maillages à os pris en charge).
 */
export function accelerePointage(racines, { seuil = SEUIL, prepare = true } = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0, vus = new Set();
  let maillages = 0, triangles = 0, blocs = 0, os = 0;
  for (const r of racines) r.traverse(m => {
    if (!m.isMesh || vus.has(m)) return;
    vus.add(m);
    const g = m.geometry, pos = g?.attributes?.position;
    if (!pos || (g.morphAttributes && Object.keys(g.morphAttributes).length)) return;
    const n = (g.index ? g.index.count : pos.count) / 3;
    if (m.isSkinnedMesh) {
      if (m.raycast !== rayonDeThreeOs || !m.skeleton) return;
      const B = blocsOsDe(m);
      if (B.refus) return;
      if (m.boundingSphere === null) m.computeBoundingSphere();   // three la calculerait au premier pointage
      m.raycast = rayonParBlocsOs; maillages++; os++; triangles += n; blocs += B.nb;
      return;
    }
    if (m.raycast !== rayonDeThree || n < seuil) return;
    m.raycast = rayonParBlocs; maillages++; triangles += n;
    if (prepare) blocs += blocsDe(g).nb;
  });
  return { maillages, triangles, blocs, os, ms: typeof performance !== 'undefined' ? Math.round(performance.now() - t0) : 0 };
}
