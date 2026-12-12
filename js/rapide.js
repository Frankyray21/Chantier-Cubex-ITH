// rapide.js (v72) : les calculs par sommet de three.js, sans un appel de méthode par sommet.
// Au lancement, le jeu fait calculer à three des boîtes et des sphères englobantes, des déplacements, des normales et
// des copies sur plus de dix millions de sommets, et three lit puis écrit chaque sommet par trois ou quatre appels de
// méthode (fromBufferAttribute, getX, setXYZ…). Ce module remplace ces boucles par les mêmes opérations, dans le même
// ordre, écrites sur les tableaux : les résultats sont les mêmes au bit près (essais/rapide.test.mjs compare chaque
// fonction à la méthode d'origine, valeurs spéciales comprises). Ce qu'il ne connaît pas (attributs entrelacés ou en
// demi-flottants, morphologie, méthodes redéfinies, tailles incohérentes) repasse par la méthode d'origine.
// Importé en premier par main.js ; les méthodes d'origine restent dans ORIGINE.
import * as THREE from '../vendor/three.module.min.js';

const BA = THREE.BufferAttribute.prototype, BG = THREE.BufferGeometry.prototype, B3 = THREE.Box3.prototype;

/** Méthodes d'origine de three. */
export const ORIGINE = {
  boite: B3.setFromBufferAttribute, sphere: BG.computeBoundingSphere, matrice4: BA.applyMatrix4, matriceNormale: BA.applyNormalMatrix,
  direction: BA.transformDirection, normales: BG.computeVertexNormals, sansIndex: BG.toNonIndexed,
};

const NOMBRES = new Set([Float32Array, Float64Array, Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array]);
// attribut ordinaire de three : ni entrelacé, ni en demi-flottants, aucune méthode de lecture ou d'écriture redéfinie
const ordinaire = a => !!a && a.isBufferAttribute === true && a.getX === BA.getX && a.getY === BA.getY && a.getZ === BA.getZ && a.setXYZ === BA.setXYZ
  && !!a.array && NOMBRES.has(a.array.constructor);
// nombre de sommets entier et tenu par le tableau
const entier = a => Number.isInteger(a.count) && a.count >= 0 && Number.isInteger(a.itemSize) && a.count * a.itemSize <= a.array.length;
// lu et écrit tel quel : flottants (three ne convertit rien pour un Float32Array, même « normalisé »)
const direct = a => ordinaire(a) && entier(a) && (a.array.constructor === Float32Array || (!a.normalized && a.array.constructor === Float64Array));
// Lecture seule : diviseur des entiers normalisés (denormalize de three). 0 : valeur lue telle quelle ; négatif : entier
// signé (résultat borné à -1) ; null : three refuserait ce tableau, on lui laisse la main.
export function diviseur(a) {
  if (!ordinaire(a) || !entier(a)) return null;
  const C = a.array.constructor;
  if (!a.normalized || C === Float32Array) return 0;
  return C === Uint16Array ? 65535 : C === Int16Array ? -32767 : C === Uint8Array ? 255 : C === Int8Array ? -127 : C === Uint32Array ? 4294967295 : C === Int32Array ? -2147483647 : null;
}
/** Valeur lue dans le tableau d'un attribut de diviseur d, comme getX la rend. */
export const lit = (v, d) => d === 0 ? v : d > 0 ? v / d : Math.max(v / -d, -1);

// ---------- Box3.setFromBufferAttribute : boîte englobante d'un attribut ----------
// Mêmes Math.min et Math.max, dans le même ordre. Entiers normalisés : la conversion est croissante, le plus petit
// converti est donc le converti du plus petit ; elle n'est faite que sur les six bornes.
B3.setFromBufferAttribute = function (attribute) {
  const d = diviseur(attribute);
  if (d === null || attribute.itemSize < 3) return ORIGINE.boite.call(this, attribute);
  const a = attribute.array, t = attribute.itemSize, n = attribute.count;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let e = 0, i = 0; e < n; e++, i += t) {
    const x = a[i], y = a[i + 1], z = a[i + 2];
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z);
    x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
  }
  if (d !== 0 && n > 0) { x0 = lit(x0, d); y0 = lit(y0, d); z0 = lit(z0, d); x1 = lit(x1, d); y1 = lit(y1, d); z1 = lit(z1, d); }
  this.min.x = x0; this.min.y = y0; this.min.z = z0; this.max.x = x1; this.max.y = y1; this.max.z = z1;
  return this;
};

// ---------- BufferGeometry.computeBoundingSphere ----------
const _boite = new THREE.Box3();
BG.computeBoundingSphere = function () {
  const P = this.attributes.position, d = P && !this.morphAttributes.position ? diviseur(P) : null;
  if (d === null || P.itemSize < 3) return ORIGINE.sphere.call(this);
  if (this.boundingSphere === null) this.boundingSphere = new THREE.Sphere();
  const c = this.boundingSphere.center;
  _boite.setFromBufferAttribute(P); _boite.getCenter(c);
  const a = P.array, t = P.itemSize, n = P.count, cx = c.x, cy = c.y, cz = c.z;
  let r2 = 0;
  if (d === 0) for (let e = 0, i = 0; e < n; e++, i += t) { const dx = cx - a[i], dy = cy - a[i + 1], dz = cz - a[i + 2]; r2 = Math.max(r2, dx * dx + dy * dy + dz * dz); }
  else if (d > 0) for (let e = 0, i = 0; e < n; e++, i += t) { const dx = cx - a[i] / d, dy = cy - a[i + 1] / d, dz = cz - a[i + 2] / d; r2 = Math.max(r2, dx * dx + dy * dy + dz * dz); }
  else for (let e = 0, i = 0, q = -d; e < n; e++, i += t) { const dx = cx - Math.max(a[i] / q, -1), dy = cy - Math.max(a[i + 1] / q, -1), dz = cz - Math.max(a[i + 2] / q, -1); r2 = Math.max(r2, dx * dx + dy * dy + dz * dz); }
  this.boundingSphere.radius = Math.sqrt(r2);
  if (isNaN(this.boundingSphere.radius)) console.error('THREE.BufferGeometry.computeBoundingSphere(): Computed radius is NaN. The "position" attribute is likely to have NaN values.', this);
};

// ---------- BufferAttribute.applyMatrix4, applyNormalMatrix, transformDirection ----------
BA.applyMatrix4 = function (m) {
  if (!direct(this) || this.itemSize < 3) return ORIGINE.matrice4.call(this, m);
  const a = this.array, t = this.itemSize, r = m.elements;
  for (let e = 0, i = 0, n = this.count; e < n; e++, i += t) {
    const x = a[i], y = a[i + 1], z = a[i + 2], s = 1 / (r[3] * x + r[7] * y + r[11] * z + r[15]);
    a[i] = (r[0] * x + r[4] * y + r[8] * z + r[12]) * s; a[i + 1] = (r[1] * x + r[5] * y + r[9] * z + r[13]) * s; a[i + 2] = (r[2] * x + r[6] * y + r[10] * z + r[14]) * s;
  }
  return this;
};
BA.applyNormalMatrix = function (m) {
  if (!direct(this) || this.itemSize < 3) return ORIGINE.matriceNormale.call(this, m);
  const a = this.array, t = this.itemSize, r = m.elements;
  for (let e = 0, i = 0, n = this.count; e < n; e++, i += t) {
    const x = a[i], y = a[i + 1], z = a[i + 2];
    const u = r[0] * x + r[3] * y + r[6] * z, v = r[1] * x + r[4] * y + r[7] * z, w = r[2] * x + r[5] * y + r[8] * z;
    const s = 1 / (Math.sqrt(u * u + v * v + w * w) || 1);
    a[i] = u * s; a[i + 1] = v * s; a[i + 2] = w * s;
  }
  return this;
};
BA.transformDirection = function (m) {
  if (!direct(this) || this.itemSize < 3) return ORIGINE.direction.call(this, m);
  const a = this.array, t = this.itemSize, r = m.elements;
  for (let e = 0, i = 0, n = this.count; e < n; e++, i += t) {
    const x = a[i], y = a[i + 1], z = a[i + 2];
    const u = r[0] * x + r[4] * y + r[8] * z, v = r[1] * x + r[5] * y + r[9] * z, w = r[2] * x + r[6] * y + r[10] * z;
    const s = 1 / (Math.sqrt(u * u + v * v + w * w) || 1);
    a[i] = u * s; a[i + 1] = v * s; a[i + 2] = w * s;
  }
  return this;
};

// ---------- BufferGeometry.computeVertexNormals ----------
// Les sommes passent par le tableau de normales (Float32) à chaque triangle, comme dans three : mêmes arrondis.
BG.computeVertexNormals = function () {
  const index = this.index, P = this.attributes.position;
  if (P === undefined) return;
  let N = this.attributes.normal;
  const indexOk = !index || (ordinaire(index) && entier(index) && index.itemSize === 1 && !index.normalized);
  if (!indexOk || !direct(P) || P.itemSize !== 3 || (N !== undefined && (!direct(N) || N.itemSize !== 3))) return ORIGINE.normales.call(this);
  if (N === undefined) { N = new THREE.BufferAttribute(new Float32Array(3 * P.count), 3); this.setAttribute('normal', N); }
  else N.array.fill(0, 0, N.count * 3);
  const p = P.array, nn = N.array;
  if (index) {
    const I = index.array;
    for (let u = 0, m = index.count; u < m; u += 3) {
      const A = I[u] * 3, B = I[u + 1] * 3, C = I[u + 2] * 3;
      const cx = p[C] - p[B], cy = p[C + 1] - p[B + 1], cz = p[C + 2] - p[B + 2];
      const hx = p[A] - p[B], hy = p[A + 1] - p[B + 1], hz = p[A + 2] - p[B + 2];
      const x = cy * hz - cz * hy, y = cz * hx - cx * hz, z = cx * hy - cy * hx;
      // les trois normales sont lues avant d'être écrites (un triangle peut citer deux fois le même sommet)
      const ax = nn[A] + x, ay = nn[A + 1] + y, az = nn[A + 2] + z, bx = nn[B] + x, by = nn[B + 1] + y, bz = nn[B + 2] + z, gx = nn[C] + x, gy = nn[C + 1] + y, gz = nn[C + 2] + z;
      nn[A] = ax; nn[A + 1] = ay; nn[A + 2] = az; nn[B] = bx; nn[B + 1] = by; nn[B + 2] = bz; nn[C] = gx; nn[C + 1] = gy; nn[C + 2] = gz;
    }
  } else {
    for (let s = 0, m = P.count; s < m; s += 3) {
      const A = s * 3, B = A + 3, C = A + 6;
      const cx = p[C] - p[B], cy = p[C + 1] - p[B + 1], cz = p[C + 2] - p[B + 2];
      const hx = p[A] - p[B], hy = p[A + 1] - p[B + 1], hz = p[A + 2] - p[B + 2];
      const x = cy * hz - cz * hy, y = cz * hx - cx * hz, z = cx * hy - cy * hx;
      nn[A] = x; nn[A + 1] = y; nn[A + 2] = z; nn[B] = x; nn[B + 1] = y; nn[B + 2] = z; nn[C] = x; nn[C + 1] = y; nn[C + 2] = z;
    }
  }
  // normalizeNormals
  for (let e = 0, i = 0, n = N.count; e < n; e++, i += 3) {
    const x = nn[i], y = nn[i + 1], z = nn[i + 2], s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    nn[i] = x * s; nn[i + 1] = y * s; nn[i + 2] = z * s;
  }
  N.needsUpdate = true;
};

// ---------- BufferGeometry.toNonIndexed ----------
BG.toNonIndexed = function () {
  if (this.index === null) return ORIGINE.sansIndex.call(this);
  const attrs = this.attributes, I = this.index.array;
  for (const k in this.morphAttributes) return ORIGINE.sansIndex.call(this);
  for (const k in attrs) if (!ordinaire(attrs[k])) return ORIGINE.sansIndex.call(this);
  const g = new THREE.BufferGeometry(), n = I.length;
  for (const k in attrs) {
    const a = attrs[k], src = a.array, t = a.itemSize, out = new src.constructor(n * t);
    if (t === 3) for (let r = 0, o = 0; r < n; r++, o += 3) { const q = I[r] * 3; out[o] = src[q]; out[o + 1] = src[q + 1]; out[o + 2] = src[q + 2]; }
    else if (t === 2) for (let r = 0, o = 0; r < n; r++, o += 2) { const q = I[r] * 2; out[o] = src[q]; out[o + 1] = src[q + 1]; }
    else if (t === 4) for (let r = 0, o = 0; r < n; r++, o += 4) { const q = I[r] * 4; out[o] = src[q]; out[o + 1] = src[q + 1]; out[o + 2] = src[q + 2]; out[o + 3] = src[q + 3]; }
    else for (let r = 0, o = 0; r < n; r++) { let q = I[r] * t; for (let c = 0; c < t; c++) out[o++] = src[q++]; }
    g.setAttribute(k, new THREE.BufferAttribute(out, t, a.normalized));
  }
  g.morphTargetsRelative = this.morphTargetsRelative;
  const groupes = this.groups;
  for (let i = 0, l = groupes.length; i < l; i++) g.addGroup(groupes[i].start, groupes[i].count, groupes[i].materialIndex);
  return g;
};

// ---------- attribut en Float32, comme getComponent le rend valeur par valeur ----------
/** Valeurs d'un attribut (toutes ses composantes) en Float32Array : entiers normalisés convertis comme three le fait. */
export function enFloat32(a) {
  const t = a.itemSize, n = a.count, out = new Float32Array(n * t), d = a.isInterleavedBufferAttribute ? null : diviseur(a);
  if (d === null || a.getComponent !== BA.getComponent) { for (let i = 0; i < n; i++) for (let c = 0; c < t; c++) out[i * t + c] = a.getComponent(i, c); return out; }
  const src = a.array, m = n * t;
  if (d === 0) { if (src.constructor === Float32Array) out.set(m === src.length ? src : src.subarray(0, m)); else for (let i = 0; i < m; i++) out[i] = src[i]; }
  else if (d > 0) for (let i = 0; i < m; i++) out[i] = src[i] / d;
  else for (let i = 0, q = -d; i < m; i++) out[i] = Math.max(src[i] / q, -1);
  return out;
}

// ---------- sommets passés par une matrice, dans un Float32Array ----------
const _v = new THREE.Vector3();
/** Sommets d'un attribut passés par la matrice M, rangés (x, y, z) dans un Float32Array neuf : les nombres que donne
 *  v.fromBufferAttribute(P, i).applyMatrix4(M) sommet par sommet, écrits un à un dans le tableau. */
export function positionsPar(P, M) {
  const n = P.count, out = new Float32Array(n * 3), d = diviseur(P);
  if (d === null || P.itemSize < 3) {
    for (let i = 0; i < n; i++) { _v.fromBufferAttribute(P, i).applyMatrix4(M); out[i * 3] = _v.x; out[i * 3 + 1] = _v.y; out[i * 3 + 2] = _v.z; }
    return out;
  }
  const a = P.array, t = P.itemSize, r = M.elements;
  if (d === 0) for (let e = 0, i = 0, o = 0; e < n; e++, i += t, o += 3) {
    const x = a[i], y = a[i + 1], z = a[i + 2], s = 1 / (r[3] * x + r[7] * y + r[11] * z + r[15]);
    out[o] = (r[0] * x + r[4] * y + r[8] * z + r[12]) * s; out[o + 1] = (r[1] * x + r[5] * y + r[9] * z + r[13]) * s; out[o + 2] = (r[2] * x + r[6] * y + r[10] * z + r[14]) * s;
  }
  else for (let e = 0, i = 0, o = 0; e < n; e++, i += t, o += 3) {
    const x = lit(a[i], d), y = lit(a[i + 1], d), z = lit(a[i + 2], d), s = 1 / (r[3] * x + r[7] * y + r[11] * z + r[15]);
    out[o] = (r[0] * x + r[4] * y + r[8] * z + r[12]) * s; out[o + 1] = (r[1] * x + r[5] * y + r[9] * z + r[13]) * s; out[o + 2] = (r[2] * x + r[6] * y + r[10] * z + r[14]) * s;
  }
  return out;
}
