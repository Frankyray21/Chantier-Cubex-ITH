// chemin.js : par où passe un travailleur à pied pour aller de P à Q. Tout droit quand rien n'est entre les deux ; sinon il
// contourne la foreuse, les compresseurs, la console, les gens (JC-B14 : rack rangé le long de la foreuse, l'aide-foreur la
// traversait, la tige dans les bras).
import * as THREE from '../vendor/three.module.min.js';

const PAS = 0.2, X0 = 0, X1 = 36.6, Z = 2.3;    // cases du sol (m) et bornes de la marche entre les parois
const MARGE = 0.3;                               // du milieu du corps au bord d'une emprise
const _q = new THREE.Vector3();
// jusqu'où le point est entré dans l'emprise (négatif : il est dehors, à cette distance)
const entre = (b, x, z) => { _q.set(x, 0, z).applyMatrix4(b.inv); const l = b.local; return Math.min(_q.x - l.min.x, l.max.x - _q.x, _q.z - l.min.z, l.max.z - _q.z); };

/**
 * De combien on peut reculer depuis P dans la direction u (unitaire) : max (m), ou moins si quelqu'un ou une machine est juste
 * derrière (l'aide-foreur, au rack, reculait dedans sans regarder). Jamais moins de 40 cm.
 */
export function recul(obstacles, P, u, max, sauf = []) {
  const L = obstacles.filter(b => b.actif && !sauf.includes(b.repere)).map(b => ({ b, e: Math.max(-MARGE, entre(b, P.x, P.z)) }));
  for (let d = max; d > 0.4; d -= 0.02) if (L.every(({ b, e }) => entre(b, P.x + u.x * d, P.z + u.z * d) <= e)) return d;
  return Math.min(0.4, max);
}

/** Ce qui occupe la place P (moins de 15 cm du milieu du corps) : une emprise, ou null. */
export const occupe = (obstacles, P) => obstacles.find(b => b.actif && entre(b, P.x, P.z) > -0.15) || null;

/** Points de passage entre P et Q (sans P ni Q) ; aucun si la voie est libre, ou s'il n'y a pas de passage. sauf : emprises du marcheur. */
export function chemin(obstacles, P, Q, sauf = []) {
  // un obstacle tout près du départ ou de l'arrivée (le rack où l'on range la tige, le mât) garde seulement cet écart-là
  const L = obstacles.filter(b => b.actif && !sauf.includes(b.repere)).map(b => ({ b, m: Math.min(MARGE, -entre(b, P.x, P.z) - 0.01, -entre(b, Q.x, Q.z) - 0.01) }));
  const libre = (x, z) => L.every(({ b, m }) => entre(b, x, z) <= -m);
  const voit = (a, b) => { const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.05)); for (let i = 0; i <= n; i++) if (!libre(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) return false; return true; };
  if (voit(P, Q)) return [];
  const NX = Math.round((X1 - X0) / PAS) + 1, NZ = Math.round(2 * Z / PAS) + 1, x = k => X0 + (k % NX) * PAS, z = k => -Z + Math.floor(k / NX) * PAS;
  const N = NX * NZ, ouvert = new Int8Array(N), d = new Float32Array(N).fill(Infinity), de = new Int32Array(N).fill(-1), vu = new Uint8Array(N);
  const ok = k => (ouvert[k] ||= libre(x(k), z(k)) ? 1 : -1) > 0;
  // départ et arrivée : les cases libres qu'ils voient tout droit
  const proches = p => { const R = []; for (let k = 0; k < N; k++) if (Math.hypot(x(k) - p.x, z(k) - p.z) < 0.6 && ok(k) && voit(p, { x: x(k), z: z(k) })) R.push(k); return R; };
  const but = new Set(proches(Q)), file = []; if (!but.size) return [];
  const reste = k => Math.hypot(x(k) - Q.x, z(k) - Q.z), pousse = (k, c, p) => { if (c >= d[k]) return; d[k] = c; de[k] = p; file.push([c + reste(k), k]); };
  for (const k of proches(P)) pousse(k, Math.hypot(x(k) - P.x, z(k) - P.z), -1);
  let fin = -1;
  while (file.length) {
    let m = 0; for (let i = 1; i < file.length; i++) if (file[i][0] < file[m][0]) m = i;
    const k = file[m][1]; file[m] = file.at(-1); file.pop(); if (vu[k]) continue; vu[k] = 1; if (but.has(k)) { fin = k; break; }
    const i = k % NX, j = Math.floor(k / NX);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      if ((!a && !b) || i + a < 0 || i + a >= NX || j + b < 0 || j + b >= NZ) continue; const n = k + a + b * NX;
      if (ok(n) && (!a || !b || (ok(k + a) && ok(k + b * NX)))) pousse(n, d[k] + PAS * Math.hypot(a, b), k);
    }
  }
  if (fin < 0) return [];
  const T = [{ x: Q.x, z: Q.z }]; for (let k = fin; k >= 0; k = de[k]) T.push({ x: x(k), z: z(k) }); T.push({ x: P.x, z: P.z }); T.reverse();
  // ligne tendue : on garde seulement les coins
  const R = []; let a = 0; while (a < T.length - 1) { let b = T.length - 1; while (b > a + 1 && !voit(T[a], T[b])) b--; if (b < T.length - 1) R.push(new THREE.Vector3(T[b].x, 0, T[b].z)); a = b; }
  return R;
}

/** Ligne brisée [P, …, Q] aux coins arrondis : { L, pos(s, v), cap(s) } ; s en m depuis P, cap : direction de la marche (rad). */
export function ligneArrondie(pts) {
  const A = pts.map(p => new THREE.Vector3(p.x, 0, p.z)), S = [A[0]];
  for (let i = 1; i < A.length - 1; i++) {
    const r = Math.min(0.45, A[i].distanceTo(A[i - 1]) / 2, A[i].distanceTo(A[i + 1]) / 2), a = A[i].clone().add(A[i - 1].clone().sub(A[i]).setLength(r)), b = A[i].clone().add(A[i + 1].clone().sub(A[i]).setLength(r));
    const c = new THREE.QuadraticBezierCurve3(a, A[i], b); S.push(...c.getPoints(8));
  }
  S.push(A.at(-1)); const D = [0]; for (let i = 1; i < S.length; i++) D.push(D[i - 1] + S[i].distanceTo(S[i - 1])); const L = D.at(-1);
  const pos = (s, v = new THREE.Vector3()) => { s = Math.min(L, Math.max(0, s)); let i = 1; while (i < S.length - 1 && D[i] < s) i++; const l = D[i] - D[i - 1]; return v.lerpVectors(S[i - 1], S[i], l > 1e-9 ? (s - D[i - 1]) / l : 0); };
  const u = new THREE.Vector3(), w = new THREE.Vector3(), cap = s => { const a = Math.min(Math.max(0, s - 0.15), Math.max(0, L - 0.3)); pos(a + 0.3, u).sub(pos(a, w)); return Math.atan2(u.x, u.z); };   // regard porté sur 30 cm de marche : il tourne en marchant
  return { L, pos, cap };
}
