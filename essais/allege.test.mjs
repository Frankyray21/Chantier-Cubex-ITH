// Essais des formes allégées de la passe d'ombres (js/allege-calcul.js), avec le vrai meshoptimizer
// (vendor/meshopt_simplifier.module.js). L'écart, le sens des faces et le volume sont mesurés ici par un autre chemin
// que celui du module (distance point-triangle écrite autrement, cases au lieu d'un arbre, points plus serrés,
// triangles d'origine mesurés en plus de leurs sommets, volume par la formule de la forme) :
//  1) sommets identiques réunis, recherche de proximité égale à la recherche exhaustive, morceaux d'un seul tenant,
//     volume d'un morceau fermé ou ouvert ;
//  2) cylindres, sphères et tores de 1 cm à 30 cm de rayon allégés sans jamais sortir de l'écart permis, faces du même côté ;
//  3) rien de mince n'est aminci : un câble garde sa section, un boyau sans bouts aussi, une tôle garde son épaisseur ;
//  4) la mesure ne croit pas l'outil d'allègement : un outil qui troue, déplace, retourne, aplatit ou en fait trop est refusé ;
//  5) ce qui ne s'allège pas ne donne pas de forme ; les entrées incohérentes sont refusées.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshoptSimplifier as S } from '../vendor/meshopt_simplifier.module.js';
import { soude, Arbre, composantes, volumeFerme, formeAllegee, PETITE_PIECE, GAIN, DEMANDE, ESSAIS, PASSES, REPRISE_MIN, MARGE, ANGLE, VOLUME, FEUILLE_MINCE, REVISION, SIGNATURE } from '../js/allege-calcul.js';

await S.ready;

// ---------- géométries d'essai ----------
class Soupe {
  constructor() { this.p = []; }
  // triangle orienté pour que sa face regarde du côté de ses normales
  tri(A, B, C) {
    const u = [B.p[0] - A.p[0], B.p[1] - A.p[1], B.p[2] - A.p[2]], v = [C.p[0] - A.p[0], C.p[1] - A.p[1], C.p[2] - A.p[2]];
    const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const s = [0, 1, 2].reduce((t, k) => t + c[k] * (A.n[k] + B.n[k] + C.n[k]), 0);
    for (const X of s >= 0 ? [A, B, C] : [A, C, B]) this.p.push(...X.p);
  }
  fin() { return { position: new Float32Array(this.p) }; }
}
// cylindre fermé d'axe y, de y0 à y0 + h, centré en x0 : côté et deux bouts
function cylindre(S_, r, h, seg, { y0 = 0, etages = 1, x0 = 0, bouts = true } = {}) {
  const cs = Array.from({ length: seg }, (_, i) => [Math.cos(2 * Math.PI * i / seg), Math.sin(2 * Math.PI * i / seg)]);
  const cote = (i, j) => { const [c, s] = cs[i % seg]; return { p: [x0 + r * c, y0 + h * j / etages, r * s], n: [c, 0, s] }; };
  for (let j = 0; j < etages; j++) for (let i = 0; i < seg; i++) {
    const a = cote(i, j), b = cote(i + 1, j), c = cote(i + 1, j + 1), d = cote(i, j + 1);
    S_.tri(a, b, c); S_.tri(a, c, d);
  }
  if (bouts) for (const [y, ny] of [[y0, -1], [y0 + h, 1]]) {
    const bout = i => { const [c, s] = cs[i % seg]; return { p: [x0 + r * c, y, r * s], n: [0, ny, 0] }; };
    const centre = { p: [x0, y, 0], n: [0, ny, 0] };
    for (let i = 0; i < seg; i++) S_.tri(centre, bout(i), bout(i + 1));
  }
}
const cyl = (r, h, seg, o) => { const s = new Soupe(); cylindre(s, r, h, seg, o); return s.fin(); };
function boite(S_, a, b, c) {
  for (const [axe, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
    const n = [0, 0, 0]; n[axe] = s; const u = (axe + 1) % 3, v = (axe + 2) % 3;
    const coin = (i, j) => { const q = [0, 0, 0]; q[axe] = s > 0 ? 1 : 0; q[u] = i; q[v] = j; return { p: [q[0] * a, q[1] * b, q[2] * c], n }; };
    S_.tri(coin(0, 0), coin(1, 0), coin(1, 1)); S_.tri(coin(0, 0), coin(1, 1), coin(0, 1));
  }
}
// boîte dont chaque face est quadrillée n × n (triangles séparés)
function boiteQuadrillee(S_, a, b, c, n) {
  for (const [axe, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
    const nrm = [0, 0, 0]; nrm[axe] = s; const u = (axe + 1) % 3, v = (axe + 2) % 3;
    const coin = (i, j) => { const q = [0, 0, 0]; q[axe] = s > 0 ? 1 : 0; q[u] = i / n; q[v] = j / n; return { p: [q[0] * a, q[1] * b, q[2] * c], n: nrm }; };
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { S_.tri(coin(i, j), coin(i + 1, j), coin(i + 1, j + 1)); S_.tri(coin(i, j), coin(i + 1, j + 1), coin(i, j + 1)); }
  }
}
// maillages à index (sommets partagés), faces vers l'extérieur
function sphere(r, nu, nv) {
  const P = [0, r, 0], I = [];
  for (let j = 1; j < nv; j++) for (let i = 0; i < nu; i++) { const t = Math.PI * j / nv, f = 2 * Math.PI * i / nu; P.push(r * Math.sin(t) * Math.cos(f), r * Math.cos(t), r * Math.sin(t) * Math.sin(f)); }
  P.push(0, -r, 0);
  const id = (j, i) => 1 + (j - 1) * nu + i % nu, bas = 1 + (nv - 1) * nu;
  for (let i = 0; i < nu; i++) { I.push(0, id(1, i + 1), id(1, i)); I.push(bas, id(nv - 1, i), id(nv - 1, i + 1)); }
  for (let j = 1; j < nv - 1; j++) for (let i = 0; i < nu; i++) { const a = id(j, i), b = id(j, i + 1), c = id(j + 1, i), d = id(j + 1, i + 1); I.push(a, b, c, b, d, c); }
  return { position: new Float32Array(P), index: new Uint32Array(I) };
}
function tore(R, r, nu, nv) {
  const P = [], I = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const u = 2 * Math.PI * i / nu, v = 2 * Math.PI * j / nv; P.push((R + r * Math.cos(v)) * Math.cos(u), r * Math.sin(v), (R + r * Math.cos(v)) * Math.sin(u)); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * nu + i, b = j * nu + (i + 1) % nu, c = ((j + 1) % nv) * nu + i, d = ((j + 1) % nv) * nu + (i + 1) % nu; I.push(a, c, b, b, c, d); }
  return { position: new Float32Array(P), index: new Uint32Array(I) };
}

// ---------- mesure indépendante de l'écart ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const pt = (P, i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
const dSeg = (px, py, pz, ax, ay, az, bx, by, bz) => {
  const ux = bx - ax, uy = by - ay, uz = bz - az, l = ux * ux + uy * uy + uz * uz;
  const s = l > 0 ? Math.min(1, Math.max(0, ((px - ax) * ux + (py - ay) * uy + (pz - az) * uz) / l)) : 0;
  return Math.hypot(ax + s * ux - px, ay + s * uy - py, az + s * uz - pz);
};
// distance d'un point au triangle numéro t de (P, I) : pied de la perpendiculaire s'il tombe dedans, sinon le plus
// proche des trois côtés
function dTriangle(px, py, pz, P, I, t) {
  const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
  const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
  const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nn = nx * nx + ny * ny + nz * nz;
  if (nn > 0) {
    const wx = px - ax, wy = py - ay, wz = pz - az;
    const s = ((wy * vz - wz * vy) * nx + (wz * vx - wx * vz) * ny + (wx * vy - wy * vx) * nz) / nn;
    const r = ((uy * wz - uz * wy) * nx + (uz * wx - ux * wz) * ny + (ux * wy - uy * wx) * nz) / nn;
    if (s >= 0 && r >= 0 && s + r <= 1) return Math.abs(wx * nx + wy * ny + wz * nz) / Math.sqrt(nn);
  }
  return Math.min(dSeg(px, py, pz, ax, ay, az, bx, by, bz), dSeg(px, py, pz, bx, by, bz, cx, cy, cz), dSeg(px, py, pz, cx, cy, cz, ax, ay, az));
}
const dMaillage = (p, P, I) => { let m = Infinity; for (let t = 0; t < I.length; t += 3) m = Math.min(m, dTriangle(p[0], p[1], p[2], P, I, t)); return m; };
const liste = m => m.index || Uint32Array.from({ length: m.position.length / 3 }, (_, i) => i);
// Triangles rangés par cases (une case = la plus grande de : 1/24 de l'étendue, 2 fois la portée) : distance d'un
// point au maillage, exacte tant qu'elle ne dépasse pas la portée, Infinity au-delà.
class Cases {
  constructor(P, I, portee) {
    this.P = P; this.I = I; this.portee = portee;
    let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const i of I) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], P[i * 3 + k]); max[k] = Math.max(max[k], P[i * 3 + k]); }
    this.min = min; this.c = Math.max(Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 24, 2 * portee);
    this.cases = new Map();
    for (let t = 0; t < I.length; t += 3) {
      const lo = [0, 1, 2].map(k => Math.floor((Math.min(P[I[t] * 3 + k], P[I[t + 1] * 3 + k], P[I[t + 2] * 3 + k]) - portee - min[k]) / this.c));
      const hi = [0, 1, 2].map(k => Math.floor((Math.max(P[I[t] * 3 + k], P[I[t + 1] * 3 + k], P[I[t + 2] * 3 + k]) + portee - min[k]) / this.c));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
        const cle = (x + 2) * 1e6 + (y + 2) * 1e3 + z + 2, l = this.cases.get(cle);
        if (l) l.push(t); else this.cases.set(cle, [t]);
      }
    }
  }
  // chaque triangle est inscrit dans toutes les cases que sa boîte, grossie de la portée, touche : la case du point suffit
  distance(px, py, pz) {
    const { min, c } = this, l = this.cases.get((Math.floor((px - min[0]) / c) + 2) * 1e6 + (Math.floor((py - min[1]) / c) + 2) * 1e3 + Math.floor((pz - min[2]) / c) + 2);
    let m = Infinity;
    if (l) for (const t of l) { const d = dTriangle(px, py, pz, this.P, this.I, t); if (d < m) m = d; }
    return m <= this.portee ? m : Infinity;
  }
  // la même, parmi les seuls triangles dont la normale fait moins de « angle » degrés avec n
  distanceOrientee(px, py, pz, n, angle) {
    const { min, c, P, I } = this, l = this.cases.get((Math.floor((px - min[0]) / c) + 2) * 1e6 + (Math.floor((py - min[1]) / c) + 2) * 1e3 + Math.floor((pz - min[2]) / c) + 2);
    let m = Infinity;
    if (l) for (const t of l) {
      const nt = cross(sub(pt(P, I[t + 1]), pt(P, I[t])), sub(pt(P, I[t + 2]), pt(P, I[t]))), lt = Math.hypot(...nt);
      if (!(lt > 0) || Math.acos(Math.max(-1, Math.min(1, dot(nt, n) / lt / Math.hypot(...n)))) * 180 / Math.PI >= angle) continue;
      const d = dTriangle(px, py, pz, P, I, t); if (d < m) m = d;
    }
    return m <= this.portee ? m : Infinity;
  }
}
/**
 * Plus grand écart entre la forme d'origine (I0) et la forme allégée (I1), dans les deux sens (Infinity au-delà de
 * 3 e) : points serrés de chaque triangle d'une forme (coins compris) → l'autre forme.
 */
function ecart(P, I0, I1, e, serre = 6) {
  let pire = 0;
  const c1 = new Cases(P, I1, 3 * e), c0 = new Cases(P, I0, 3 * e);
  for (const [I, autre, n] of [[I0, c1, 3], [I1, c0, serre]]) {
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
        const k = n - i - j;
        pire = Math.max(pire, autre.distance((i * P[a] + j * P[b] + k * P[c]) / n, (i * P[a + 1] + j * P[b + 1] + k * P[c + 1]) / n, (i * P[a + 2] + j * P[b + 2] + k * P[c + 2]) / n));
      }
    }
  }
  return pire;
}
/**
 * Sens des faces, mesuré à part : nombre de triangles nouveaux (hors triangles effilés) qui n'ont pas, à moins de e
 * de leur centre, un triangle d'origine tourné du même côté à ANGLE près.
 */
function sensManquants(P, I0, I1, e) {
  const cle = (I, t) => { const a = I[t], b = I[t + 1], c = I[t + 2]; return a <= b && a <= c ? `${a},${b},${c}` : b <= a && b <= c ? `${b},${c},${a}` : `${c},${a},${b}`; };
  const s0 = new Set(); for (let t = 0; t < I0.length; t += 3) s0.add(cle(I0, t));
  const c0 = new Cases(P, I0, 3 * e);
  let manquants = 0;
  for (let t = 0; t < I1.length; t += 3) {
    if (s0.has(cle(I1, t))) continue;
    const A = pt(P, I1[t]), B = pt(P, I1[t + 1]), C = pt(P, I1[t + 2]), n = cross(sub(B, A), sub(C, A));
    const lmax = Math.max(Math.hypot(...sub(C, B)), Math.hypot(...sub(A, C)), Math.hypot(...sub(B, A)));
    if (!(Math.hypot(...n) > 2e-3 * lmax * lmax)) continue;   // effilé : le module ne contrôle pas son sens (seuil plus large ici)
    const G = [0, 1, 2].map(k => (A[k] + B[k] + C[k]) / 3);
    if (!(c0.distanceOrientee(G[0], G[1], G[2], n, ANGLE + 0.5) <= e)) manquants++;
  }
  return manquants;
}
// volume d'une forme fermée (somme des tétraèdres depuis l'origine), écrit sans table d'arêtes
const volume = (P, I) => { let V = 0; for (let t = 0; t < I.length; t += 3) V += dot(pt(P, I[t]), cross(pt(P, I[t + 1]), pt(P, I[t + 2]))) / 6; return V; };
const normaleFace = (P, I, t) => { const n = cross(sub(pt(P, I[t + 1]), pt(P, I[t])), sub(pt(P, I[t + 2]), pt(P, I[t]))), l = Math.hypot(...n); return n.map(x => x / l); };
const centreFace = (P, I, t) => [0, 1, 2].map(q => (P[I[t] * 3 + q] + P[I[t + 1] * 3 + q] + P[I[t + 2] * 3 + q]) / 3);

// ---------- 1) outils ----------
test('soude : mêmes nombres, même numéro ; −0 vaut 0 ; ordre de première rencontre ; champs en plus', () => {
  const P = new Float32Array([1, 2, 3, 0, 5, 6, 1, 2, 3, -0, 5, 6, 1, 2, 3.0000002, 7, 8, 9]);
  const r = soude(6, [{ a: P, t: 3 }]);
  assert.deepEqual([...r.ids], [0, 1, 0, 1, 2, 3]);
  assert.equal(r.nb, 4);
  assert.deepEqual([...r.rep], [0, 1, 4, 5]);
  // même endroit mais un autre champ différent : deux numéros
  const P2 = new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]), UV = new Float32Array([0, 0, 0.5, 0, 1, 0, 0, 0]);
  assert.deepEqual([...soude(4, [{ a: P2, t: 3 }]).ids], [0, 1, 0, 0]);
  assert.deepEqual([...soude(4, [{ a: P2, t: 3 }, { a: UV, t: 2 }]).ids], [0, 1, 2, 0]);
  assert.throws(() => soude(5, [{ a: P2, t: 3 }]), /plus court/);
});

test('soude : une boîte de 36 sommets séparés a 8 positions ; les nombres ronds restent distincts', () => {
  const s = new Soupe(); boite(s, 0.4, 0.3, 0.2); const m = s.fin();
  const r = soude(36, [{ a: m.position, t: 3 }]);
  assert.equal(r.nb, 8);
  for (let i = 0; i < 36; i++) for (let j = 0; j < 36; j++) assert.equal(r.ids[i] === r.ids[j], [0, 1, 2].every(k => m.position[i * 3 + k] === m.position[j * 3 + k]));
  // treillis de nombres ronds (ils ne diffèrent que par leurs bits de poids fort) : chaque point reste distinct
  const G = []; for (let x = 0; x < 20; x++) for (let y = 0; y < 20; y++) for (let z = 0; z < 20; z++) G.push(x * 0.5, y * 2, z * 64);
  const g = soude(16000, [{ a: new Float32Array([...G, ...G]), t: 3 }]);
  assert.equal(g.nb, 8000);
  for (let i = 0; i < 8000; i++) assert.equal(g.ids[i + 8000], g.ids[i]);
});

test('arbre de recherche : même distance que la recherche exhaustive, triangles sans aire compris ; sens des faces', () => {
  let graine = 12345; const alea = () => (graine = (Math.imul(graine, 1103515245) + 12345) >>> 0) / 4294967296;
  const nS = 300, P = new Float32Array(nS * 3).map(() => alea() * 2 - 1), I = new Uint32Array(900).map(() => (alea() * nS) | 0);
  // quelques triangles sans aire : deux coins confondus, trois coins alignés
  I[3] = I[4]; P.set([0, 0, 0, 0.5, 0.5, 0.5, 1, 1, 1], 0); I.set([0, 1, 2], 6);
  const a = new Arbre(P, I);
  for (let k = 0; k < 400; k++) {
    const p = [alea() * 3 - 1.5, alea() * 3 - 1.5, alea() * 3 - 1.5];
    const vrai = dMaillage(p, P, I), lu = Math.sqrt(a.proche(...p));
    assert.ok(Math.abs(lu - vrai) <= 1e-9 * (1 + vrai), `distance ${lu} au lieu de ${vrai}`);
    assert.equal(a.pres(...p, (vrai * 1.001) ** 2), true);
    assert.equal(a.pres(...p, (vrai * 0.999) ** 2), false);
    // avec le sens : le plus proche des triangles tournés du côté de n (à ANGLE près), cherché ici un à un
    const n = [alea() - 0.5, alea() - 0.5, alea() - 0.5];
    let vraiSens = Infinity;
    for (let t = 0; t < I.length; t += 3) {
      const nt = cross(sub(pt(P, I[t + 1]), pt(P, I[t])), sub(pt(P, I[t + 2]), pt(P, I[t]))), l = Math.hypot(...nt);
      if (l > 0 && Math.acos(dot(nt, n) / l / Math.hypot(...n)) * 180 / Math.PI < ANGLE) vraiSens = Math.min(vraiSens, dTriangle(p[0], p[1], p[2], P, I, t));
    }
    assert.ok(vraiSens >= vrai && vraiSens < Infinity);
    assert.equal(a.presOriente(...p, (vraiSens * 1.001) ** 2, ...n), true);
    assert.equal(a.presOriente(...p, (vraiSens * 0.999) ** 2, ...n), false);
  }
  const vide = new Arbre(P, new Uint32Array(0));
  assert.equal(vide.pres(0, 0, 0, 1e9), false); assert.equal(vide.presOriente(0, 0, 0, 1e9, 0, 1, 0), false); assert.equal(vide.proche(0, 0, 0), Infinity);
  // un seul triangle (face vers +z), et beaucoup de triangles au même endroit (aucune coupe possible)
  const un = new Arbre(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), new Uint32Array([0, 1, 2]));
  assert.ok(Math.abs(Math.sqrt(un.proche(0.2, 0.2, 3)) - 3) < 1e-12);
  assert.equal(un.presOriente(0.2, 0.2, 0.001, 1e-4, 0, 0, 1), true);
  assert.equal(un.presOriente(0.2, 0.2, 0.001, 1e-4, 0, 0, -1), false);
  assert.equal(un.presOriente(0.2, 0.2, 0.001, 1e-4, 1, 0, 0), false, 'à angle droit : pas du même côté');
  const incline = a => [Math.sin(a * Math.PI / 180), 0, Math.cos(a * Math.PI / 180)];
  assert.equal(un.presOriente(0.2, 0.2, 0.001, 1e-4, ...incline(ANGLE - 1)), true);
  assert.equal(un.presOriente(0.2, 0.2, 0.001, 1e-4, ...incline(ANGLE + 1)), false);
  const tas = new Arbre(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), new Uint32Array(300).map((_, i) => i % 3));
  assert.ok(Math.abs(Math.sqrt(tas.proche(2, 0, 0)) - 1) < 1e-12);
});

test('composantes : morceaux d\'un seul tenant, numérotés dans l\'ordre de leurs triangles', () => {
  const tri = new Uint32Array([5, 6, 7, 0, 1, 2, 2, 3, 4, 7, 8, 9, 10, 11, 12]);
  const { comp, nc } = composantes(14, tri);
  assert.equal(nc, 3);
  assert.deepEqual([...comp], [1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 2, 2, 2, -1]);
});

test('volume d\'un morceau : fermé, ouvert (bouché pour la mesure), feuille ; loin de l\'origine', () => {
  const pres = (a, b, tol = 1e-5) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${a} au lieu de ${b}`);
  // boîte : volume et aire exacts
  const b = new Soupe(); boite(b, 0.4, 0.3, 0.2); const mb = b.fin(), sb = soude(36, [{ a: mb.position, t: 3 }]);
  const Ib = Uint32Array.from(sb.ids), vb = volumeFerme(mb.position.filter((_, i) => true), Uint32Array.from({ length: 36 }, (_, i) => sb.rep[sb.ids[i]]));
  pres(vb.volume, 0.4 * 0.3 * 0.2); pres(vb.aire, 2 * (0.12 + 0.08 + 0.06));
  assert.ok(Ib.length === 36);
  // cylindre à 24 côtés : fermé, puis sans ses bouts (le bouchon rend le même volume), puis un seul bout ôté
  const r = 0.02, h = 0.5, seg = 24, aireBase = seg * r * r * Math.sin(2 * Math.PI / seg) / 2;
  const soudee = m => { const s = soude(m.position.length / 3, [{ a: m.position, t: 3 }]); return Uint32Array.from({ length: m.position.length / 3 }, (_, i) => s.rep[s.ids[i]]); };
  const plein = cyl(r, h, seg, { etages: 5 }), ouvert = cyl(r, h, seg, { etages: 5, bouts: false });
  pres(volumeFerme(plein.position, soudee(plein)).volume, aireBase * h);
  const vo = volumeFerme(ouvert.position, soudee(ouvert));
  pres(vo.volume, aireBase * h); pres(vo.aire, seg * 2 * r * Math.sin(Math.PI / seg) * h);
  const unBout = soudee(plein).subarray(0, plein.position.length / 3 - seg * 3);   // les derniers triangles sont le bout du haut
  pres(volumeFerme(plein.position, unBout).volume, aireBase * h);
  // chaque triangle deux fois (deux tuyaux l'un sur l'autre) : chaque bord compte deux fois, le volume double
  const double = soudee(ouvert); pres(volumeFerme(ouvert.position, Uint32Array.from([...double, ...double])).volume, 2 * aireBase * h);
  // sans la soudure, chaque triangle est un morceau à part : tout est bord, rien n'a de volume
  assert.ok(Math.abs(volumeFerme(plein.position, liste(plein)).volume) < 1e-12);
  // retourné : volume négatif ; feuille plane quadrillée : volume nul ; tore : 2 π² R r² à la précision des facettes
  const retourne = soudee(plein); for (let t = 0; t < retourne.length; t += 3) { const q = retourne[t + 1]; retourne[t + 1] = retourne[t + 2]; retourne[t + 2] = q; }
  pres(volumeFerme(plein.position, retourne).volume, -aireBase * h);
  const F = [], IF = []; for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) F.push(i * 0.1, 0.05, j * 0.1);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const a = j * 5 + i; IF.push(a, a + 5, a + 1, a + 1, a + 5, a + 6); }
  const vf = volumeFerme(new Float32Array(F), new Uint32Array(IF)); assert.ok(Math.abs(vf.volume) < 1e-12); pres(vf.aire, 0.16);
  const t = tore(0.15, 0.02, 96, 48); pres(volumeFerme(t.position, t.index).volume, 2 * Math.PI ** 2 * 0.15 * 0.02 ** 2, 5e-3);
  pres(volumeFerme(t.position, t.index).volume, volume(t.position, t.index), 1e-4);
  // le même cylindre à 30 m de l'origine : même volume (repère local)
  const loin = cyl(r, h, seg, { etages: 5, x0: 30, y0: -12, bouts: false });
  pres(volumeFerme(loin.position, soudee(loin)).volume, aireBase * h, 2e-3);
  assert.deepEqual(volumeFerme(new Float32Array(0), new Uint32Array(0)), { volume: 0, aire: 0 });
});

// ---------- 2) formes allégées ----------
test('cylindre en triangles séparés : allégé, dans l\'écart permis, faces du même côté', () => {
  const r = 0.05, h = 0.3, seg = 64, m = cyl(r, h, seg);
  let avant = Infinity;
  for (const e of [0.001, 0.003, 0.009]) {
    const res = formeAllegee(S, m, e), I = res.index;
    assert.ok(I instanceof Uint16Array, 'moins de 65 536 sommets : numéros sur 16 bits');
    assert.deepEqual(res.triangles, { origine: 4 * seg, forme: I.length / 3 });
    assert.equal(res.composantes, 1); assert.equal(res.renonces, 0);
    // il faut au moins n côtés pour rester dans l'écart : r (1 − cos(π / n)) ≤ écart ; l'allègement doit s'en approcher
    const nMin = Math.ceil(Math.PI / Math.acos(1 - e / r)), nt = res.triangles.forme;
    assert.ok(nt >= 4 * nMin - 4, `${nt} triangles, il en faut ${4 * nMin - 4}`);
    assert.ok(nt <= 4 * nMin * 2.2, `écart ${e} : ${nt} triangles pour ${4 * nMin} possibles`);
    assert.ok(nt < avant, 'plus l\'écart permis est grand, moins il reste de triangles'); avant = nt;
    const d = ecart(m.position, liste(m), I, e, 8);
    assert.ok(d <= e, `écart ${(d * 1000).toFixed(3)} mm pour ${e * 1000} mm permis`);
    assert.ok(d >= e * 0.2, 'l\'écart permis est utilisé');
    assert.equal(sensManquants(m.position, liste(m), I, e), 0);
    for (const i of I) assert.ok(i < m.position.length / 3);
    for (let t = 0; t < I.length; t += 3) {
      const n = normaleFace(m.position, I, t), G = centreFace(m.position, I, t);
      assert.ok(Math.abs(n[1]) > 0.5 ? n[1] * (G[1] - h / 2) > 0 : n[0] * G[0] + n[2] * G[2] > 0, 'triangle retourné');
    }
  }
});

test('cylindres, sphères et tores de 1 à 30 cm de rayon : l\'écart mesuré ne dépasse jamais l\'écart permis', () => {
  const formes = [['cylindre r 10 mm', cyl(0.01, 0.1, 24)], ['cylindre r 25 mm', cyl(0.025, 0.3, 32)], ['cylindre r 50 mm à étages', cyl(0.05, 0.3, 48, { etages: 6 })],
    ['cylindre r 120 mm', cyl(0.12, 1, 96, { etages: 2 })], ['cylindre r 300 mm', cyl(0.3, 1, 128)],
    ['sphère r 30 mm', sphere(0.03, 32, 16)], ['sphère r 80 mm', sphere(0.08, 48, 24)], ['sphère r 200 mm', sphere(0.2, 64, 32)],
    ['tore 60 / 8 mm', tore(0.06, 0.008, 48, 12)], ['tore 150 / 20 mm', tore(0.15, 0.02, 64, 16)], ['tore 400 / 30 mm', tore(0.4, 0.03, 96, 16)]];
  let allegees = 0;
  for (const [nom, m] of formes) for (const e of [0.001, 0.003, 0.005, 0.009]) {
    const res = formeAllegee(S, m, e), n = m.position.length / 3;
    assert.equal(res.triangles.origine, liste(m).length / 3);
    if (!res.index) { assert.ok(res.triangles.forme > res.triangles.origine * GAIN, nom); continue; }
    allegees++;
    assert.equal(res.index.length, res.triangles.forme * 3);
    assert.ok(res.triangles.forme <= res.triangles.origine * GAIN);
    for (const i of res.index) assert.ok(i < n);
    const d = ecart(m.position, liste(m), res.index, e);
    assert.ok(d <= e, `${nom}, écart permis ${e * 1000} mm : mesuré ${(d * 1000).toFixed(3)} mm (${res.triangles.forme} triangles sur ${res.triangles.origine})`);
    assert.equal(sensManquants(m.position, liste(m), res.index, e), 0, `${nom}, écart permis ${e * 1000} mm : sens des faces`);
    // faces vers l'extérieur comme à l'origine, tant que l'écart permis est petit devant la forme : la normale
    // s'éloigne du centre de la sphère, ou du cercle de l'âme du tore
    const sph = nom.match(/sphère r (\d+)/), tor = nom.match(/tore (\d+) \/ (\d+)/);
    if (!(sph && e <= sph[1] / 2000) && !(tor && e <= tor[2] / 2000)) continue;
    for (let t = 0; t < res.index.length; t += 3) {
      const nf = normaleFace(m.position, res.index, t), G = centreFace(m.position, res.index, t);
      if (!nf.every(Number.isFinite)) continue;
      if (sph) assert.ok(dot(nf, G) > 0, `${nom} : triangle retourné`);
      else { const R = tor[1] / 1000, l = Math.hypot(G[0], G[2]); assert.ok(dot(nf, [G[0] - R * G[0] / l, G[1], G[2] - R * G[2] / l]) > 0, `${nom} : triangle retourné`); }
    }
  }
  assert.ok(allegees >= 36, `${allegees} formes allégées sur 44`);
});

test('deux morceaux séparés : chacun est allégé comme s\'il était seul ; plus de 65 535 sommets : numéros sur 32 bits', () => {
  const r = 0.05, h = 0.3, seg = 48;
  const A = cyl(r, h, seg), B = cyl(r * 2, h, seg, { x0: 1 });
  const s = new Soupe(); cylindre(s, r, h, seg); cylindre(s, r * 2, h, seg, { x0: 1 }); const M = s.fin();
  const nA = A.position.length / 3;
  const rA = formeAllegee(S, A, 0.002), rB = formeAllegee(S, B, 0.002), rM = formeAllegee(S, M, 0.002);
  assert.equal(rM.composantes, 2);
  assert.deepEqual([...rM.index], [...rA.index, ...[...rB.index].map(i => i + nA)]);
  assert.deepEqual(rM.triangles, { origine: rA.triangles.origine + rB.triangles.origine, forme: rA.triangles.forme + rB.triangles.forme });
  // gros maillage
  const G = cyl(0.12, 2, 128, { etages: 90 });
  assert.ok(G.position.length / 3 > 65535);
  const rG = formeAllegee(S, G, 0.003);
  assert.ok(rG.index instanceof Uint32Array);
  assert.ok(rG.triangles.forme <= rG.triangles.origine / 20, `un cylindre droit n'a pas besoin de ses 90 étages : ${rG.triangles.forme}`);
  assert.ok(ecart(G.position, liste(G), rG.index, 0.003) <= 0.003);
});

test('maillage à index : la forme reprend les numéros de sommets d\'origine ; sommets en double réunis', () => {
  const m = sphere(0.08, 48, 24), n = m.position.length / 3;
  const res = formeAllegee(S, m, 0.003);
  assert.ok(res.index instanceof Uint16Array && res.triangles.forme < res.triangles.origine / 2);
  assert.ok(ecart(m.position, m.index, res.index, 0.003) <= 0.003);
  // la même sphère avec tous ses sommets en double, le second jeu numéroté après le premier, et des triangles qui
  // piochent dans les deux jeux : mêmes triangles qu'avec un seul jeu, chaque coin porte le sommet de plus petit
  // numéro posé à cet endroit
  const P2 = new Float32Array([...m.position, ...m.position]), I2 = m.index.map((i, k) => (k % 2 ? i + n : i));
  const res2 = formeAllegee(S, { position: P2, index: I2 }, 0.003);
  assert.deepEqual([...res2.index], [...res.index]);
  assert.deepEqual(res2.triangles, res.triangles); assert.equal(res2.composantes, 1);
  assert.ok(ecart(P2, I2, res2.index, 0.003) <= 0.003);
});

test('reprises : chacune part de la forme acceptée, mesurée contre l\'origine ; jamais plus de triangles', () => {
  const m = tore(0.15, 0.02, 64, 16), e = 0.005;
  const une = formeAllegee(S, m, e, { passes: 1 }), trois = formeAllegee(S, m, e);
  assert.ok(trois.triangles.forme <= une.triangles.forme);
  assert.ok(ecart(m.position, m.index, une.index, e) <= e); assert.ok(ecart(m.position, m.index, trois.index, e) <= e);
  // les appels à l'outil : la première demande vaut DEMANDE × écart, une reprise repart des triangles acceptés
  const appels = [];
  const espion = { simplify: (I, pos, pas, cible, demande, opts) => { const r = S.simplify(I, pos, pas, cible, demande, opts); appels.push({ entree: I.length, sortie: r[0].length, demande }); return r; } };
  const res = formeAllegee(espion, m, e);
  assert.deepEqual([...res.index], [...trois.index]);
  assert.ok(Math.abs(appels[0].demande - e * DEMANDE) < 1e-12); assert.equal(appels[0].entree, m.index.length);
  assert.ok(appels.length >= 2 && appels.length <= ESSAIS * PASSES);
  for (let k = 1; k < appels.length; k++) assert.ok(appels[k].entree <= appels[k - 1].entree && appels[k].demande <= appels[k - 1].demande);
  assert.ok(appels.some((a, k) => k && a.entree < m.index.length), 'aucune reprise n\'est partie d\'une forme allégée');
  // une reprise qui ne retire presque rien (ici un triangle sur 208) n'est pas mesurée : on s'arrête là
  let n1 = 0;
  const peu = { simplify: (I, pos, pas, cible, demande, opts) => (I.length === m.index.length ? S.simplify(I, pos, pas, cible, demande, opts) : (n1++, [I.slice(3), 0])) };
  const rp = formeAllegee(peu, m, e, { passes: 3 });
  assert.equal(n1, 1); assert.deepEqual([...rp.index], [...une.index]);
  // réglages : une seule demande, une seule passe
  const n = []; formeAllegee({ simplify: (...a) => { n.push(a[4]); return S.simplify(...a); } }, m, e, { demande: 1, essais: 1, passes: 1 });
  assert.deepEqual(n, [e]);
});

// ---------- 3) rien de mince n'est aminci ----------
// sommets (numéros locaux de l'outil) posés à un endroit donné
const trouve = (pos, x, y, z) => { for (let i = 0; i < pos.length / 3; i++) if (Math.abs(pos[i * 3] - x) < 1e-7 && Math.abs(pos[i * 3 + 1] - y) < 1e-7 && Math.abs(pos[i * 3 + 2] - z) < 1e-7) return i; throw new Error('sommet introuvable'); };
// prisme fermé bâti sur les sommets numéros « cotes » des deux bouts d'un cylindre(r, h, seg) : outil d'allègement factice
const sommetAnneau = (pos, r, seg, i, y) => trouve(pos, Math.fround(r * Math.cos(2 * Math.PI * i / seg)), Math.fround(y), Math.fround(r * Math.sin(2 * Math.PI * i / seg)));
function prismeSur(pos, r, seg, h, cotes) {
  const b = cotes.map(i => sommetAnneau(pos, r, seg, i, 0)), t = cotes.map(i => sommetAnneau(pos, r, seg, i, h)), n = cotes.length, out = [];
  for (let k = 1; k < n - 1; k++) out.push(b[0], b[k], b[k + 1], t[0], t[k + 1], t[k]);
  for (let k = 0; k < n; k++) { const k1 = (k + 1) % n; out.push(b[k], t[k], t[k1], b[k], t[k1], b[k1]); }
  return new Uint32Array(out);
}
// largeur de la forme vue de 12 directions en travers de l'axe y : la plus petite
function largeurMin(P, I) {
  let pire = Infinity;
  for (let k = 0; k < 12; k++) {
    const d = [Math.cos(Math.PI * k / 12), Math.sin(Math.PI * k / 12)]; let lo = Infinity, hi = -Infinity;
    for (const i of I) { const q = P[i * 3] * d[0] + P[i * 3 + 2] * d[1]; lo = Math.min(lo, q); hi = Math.max(hi, q); }
    pire = Math.min(pire, hi - lo);
  }
  return pire;
}

test('câble plus mince que deux fois l\'écart permis : il garde sa section, jamais un ruban ni un prisme trop maigre', () => {
  const r = 0.003, h = 0.3, seg = 12, e = 0.005, m = cyl(r, h, seg, { etages: 6 }), P = m.position, I0 = liste(m);
  const res = formeAllegee(S, m, e), I = res.index;
  assert.ok(I && res.renonces === 0, `forme : ${res.triangles.forme} triangles`);
  assert.ok(res.triangles.forme < res.triangles.origine / 2, 'les étages d\'un câble droit s\'allègent');
  assert.ok(ecart(P, I0, I, e) <= e); assert.equal(sensManquants(P, I0, I, e), 0);
  const q = volume(P, I) / volume(P, I0);
  assert.ok(q >= VOLUME[0] && q <= VOLUME[1], `volume gardé : ${q.toFixed(3)}`);
  // un morceau qui garde les trois quarts de son volume garde au moins 60 % de sa largeur, de quelque côté qu'on le voie
  assert.ok(largeurMin(P, I) >= 1.2 * r, `largeur ${(largeurMin(P, I) * 1000).toFixed(2)} mm pour un câble de 6 mm`);
  // des outils qui amincissent le câble sans sortir de l'écart permis (chaque sommet reste à moins de 3 mm) :
  const anneau = (pos, i, y) => sommetAnneau(pos, r, seg, i, y);
  const prisme = cotes => (I_, pos) => (I_.length <= cotes.length * 12 ? I_ : prismeSur(pos, r, seg, h, cotes));
  const ruban = (I_, pos) => { const a0 = anneau(pos, 0, 0), b0 = anneau(pos, 6, 0), a1 = anneau(pos, 0, h), b1 = anneau(pos, 6, h); return new Uint32Array([a0, b0, b1, a0, b1, a1, a0, b1, b0, a0, a1, b1]); };
  for (const [nom, outil, attendu] of [['ruban (deux faces dos à dos)', ruban, null], ['prisme à 3 faces (41 % de la section)', prisme([0, 4, 8]), null],
    ['prisme à 4 faces (64 %)', prisme([0, 3, 6, 9]), null], ['prisme à 6 faces (83 %)', prisme([0, 2, 4, 6, 8, 10]), 20]]) {
    let appels = 0;
    const x = formeAllegee({ simplify: (I_, pos) => { appels++; return [outil(I_, pos), 0]; } }, m, e);
    if (attendu === null) { assert.equal(appels, ESSAIS, nom); assert.equal(x.index, null, nom); assert.equal(x.renonces, 1, nom); continue; }
    assert.equal(x.triangles.forme, attendu, nom); assert.equal(x.renonces, 0, nom);
    // le volume est mesuré à la reprise aussi : après ce prisme accepté, un prisme à 3 faces est refusé
    let n2 = 0;
    const puis = formeAllegee({ simplify: (I_, pos) => [++n2 === 1 ? outil(I_, pos) : prismeSur(pos, r, seg, h, [0, 4, 8]), 0] }, m, e);
    assert.equal(n2, 1 + ESSAIS); assert.equal(puis.triangles.forme, attendu);
    assert.ok(ecart(P, I0, x.index, e) <= e); assert.equal(sensManquants(P, I0, x.index, e), 0);
    // le prisme accepté tourne ses faces vers l'extérieur, comme le cylindre
    for (let t = 0; t < x.index.length; t += 3) {
      const n = normaleFace(P, x.index, t), G = centreFace(P, x.index, t);
      assert.ok(Math.abs(n[1]) > 0.5 ? n[1] * (G[1] - h / 2) > 0 : n[0] * G[0] + n[2] * G[2] > 0, 'prisme : triangle retourné');
    }
  }
});

test('boyau sans bouts (morceau ouvert) : il garde sa section lui aussi ; feuille simple : allégée sans mesure de volume', () => {
  const r = 0.004, h = 0.4, seg = 16, e = 0.005, m = cyl(r, h, seg, { etages: 8, bouts: false }), P = m.position, I0 = liste(m);
  const res = formeAllegee(S, m, e), I = res.index;
  assert.ok(I && res.renonces === 0 && res.triangles.forme < res.triangles.origine / 2, `forme : ${res.triangles.forme} triangles`);
  assert.ok(ecart(P, I0, I, e) <= e); assert.equal(sensManquants(P, I0, I, e), 0);
  // volume du boyau bouché à ses deux bouts, compté ici par l'aire des deux bords restants (prismatoïde)
  const soudee = J => { const s = soude(P.length / 3, [{ a: P, t: 3 }]); return Uint32Array.from(J, i => s.rep[s.ids[i]]); };
  const q = volumeFerme(P, soudee(I)).volume / volumeFerme(P, soudee(I0)).volume;
  assert.ok(q >= VOLUME[0] && q <= VOLUME[1], `volume gardé : ${q.toFixed(3)}`);
  assert.ok(largeurMin(P, I) >= 1.2 * r, `largeur ${(largeurMin(P, I) * 1000).toFixed(2)} mm pour un boyau de 8 mm`);
  // un outil qui aplatit le boyau en ruban : refusé (sans les bouchons, un morceau ouvert n'aurait pas de volume à garder)
  const anneau = (pos, i, y) => trouve(pos, Math.fround(r * Math.cos(2 * Math.PI * i / seg)), Math.fround(y), Math.fround(r * Math.sin(2 * Math.PI * i / seg)));
  const ruban = (I_, pos) => { const a0 = anneau(pos, 0, 0), b0 = anneau(pos, 8, 0), a1 = anneau(pos, 0, h), b1 = anneau(pos, 8, h); return new Uint32Array([a0, b0, b1, a0, b1, a1, a0, b1, b0, a0, a1, b1]); };
  const plat = formeAllegee({ simplify: (I_, pos) => [ruban(I_, pos), 0] }, m, e);
  assert.equal(plat.index, null); assert.equal(plat.renonces, 1);
  // feuille simple (un seul côté, plane, quadrillée) : pas de volume à garder, 2 triangles suffisent
  const F = [], IF = []; for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) F.push(i * 0.05, 0.02, j * 0.05);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const a = j * 9 + i; IF.push(a, a + 9, a + 1, a + 1, a + 9, a + 10); }
  const f = formeAllegee(S, { position: new Float32Array(F), index: new Uint32Array(IF) }, e);
  assert.equal(f.triangles.forme, 2); assert.ok(FEUILLE_MINCE > 0 && FEUILLE_MINCE < 1);
  // tôle cintrée d'un seul côté (quart de cylindre de 30 cm de rayon) : allégée, dans l'écart permis
  const C = [], IC = [], nu = 32, nv = 6, R = 0.3;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const a = Math.PI / 2 * i / nu; C.push(R * Math.cos(a), 0.2 * j / nv, R * Math.sin(a)); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; IC.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); }
  const mc = { position: new Float32Array(C), index: new Uint32Array(IC) }, c = formeAllegee(S, mc, e);
  assert.ok(c.index && c.triangles.forme <= c.triangles.origine / 4, `tôle cintrée : ${c.triangles.forme} triangles sur ${c.triangles.origine}`);
  assert.ok(ecart(mc.position, mc.index, c.index, e) <= e); assert.equal(sensManquants(mc.position, mc.index, c.index, e), 0);
});

test('tôle de 3 mm : ses faces quadrillées s\'allègent, son épaisseur et ses chants restent', () => {
  const a = 0.3, b = 0.003, c = 0.2, e = 0.005, s = new Soupe(); boiteQuadrillee(s, a, b, c, 6); const m = s.fin(), P = m.position;
  const res = formeAllegee(S, m, e), I = res.index;
  assert.equal(res.triangles.origine, 432); assert.equal(res.triangles.forme, 12);
  assert.ok(ecart(P, liste(m), I, e) <= 1e-7, 'une boîte allégée reste exactement la boîte');
  const vues = new Set(); for (let t = 0; t < I.length; t += 3) vues.add(normaleFace(P, I, t).map(x => Math.round(x)).join(','));
  assert.equal(vues.size, 6, 'les six faces de la tôle, chants compris');
  // un outil qui écrase l'épaisseur (dessus et dessous seulement, dos à dos) : refusé ; de même celui qui écrase deux
  // coins opposés (la tôle devient un coin de 8 triangles, moitié moins de volume : ce que l'écart seul acceptait)
  const q = pos => (x, y, z) => trouve(pos, Math.fround(x), Math.fround(y), Math.fround(z));
  const feuille = (I_, pos) => { const f = q(pos), A = f(0, 0, 0), B = f(a, 0, 0), C = f(a, 0, c), D = f(0, 0, c); return new Uint32Array([A, C, B, A, D, C, A, B, C, A, C, D]); };
  const coin = (I_, pos) => {
    const f = q(pos), A = f(0, 0, 0), D = f(0, 0, c), C = f(a, 0, c), E = f(0, b, 0), F = f(a, b, 0), G = f(a, b, c);
    return new Uint32Array([C, F, G, A, D, E, E, D, G, E, G, F, A, F, C, A, C, D, C, G, D, A, E, F]);
  };
  for (const outil of [feuille, coin]) {
    const plat = formeAllegee({ simplify: (I_, pos) => [outil(I_, pos), 0] }, m, e);
    assert.equal(plat.index, null); assert.equal(plat.renonces, 1);
  }
});

// ---------- 4) la mesure ne croit pas l'outil ----------
test('un outil d\'allègement qui triche est refusé : la forme garde ses triangles', () => {
  const m = cyl(0.05, 0.3, 64), e = 0.002;
  const vrai = formeAllegee(S, m, e);
  assert.ok(vrai.index && vrai.renonces === 0);
  const tricheurs = {
    'il retire un triangle sur deux (des trous)': I => I.filter((_, i) => ((i / 3) | 0) % 2 === 0),
    'il retire un seul triangle (un trou)': I => I.slice(3),
    'il ramène tout sur trois sommets': I => new Uint32Array([I[0], I[1], I[2]]),
    'il ne rend rien': () => new Uint32Array(0),
    'il en fait 40 fois trop': (I, pos, demande) => S.simplify(I, pos, 3, 0, demande * 40, ['ErrorAbsolute'])[0],
    'il retourne les faces': (I, pos, demande) => { const r = S.simplify(I, pos, 3, 0, demande, ['ErrorAbsolute'])[0]; for (let t = 0; t < r.length; t += 3) { const q = r[t + 1]; r[t + 1] = r[t + 2]; r[t + 2] = q; } return r; },
    'il retourne une seule face': (I, pos, demande) => { const r = S.simplify(I, pos, 3, 0, demande, ['ErrorAbsolute'])[0]; const q = r[1]; r[1] = r[2]; r[2] = q; return r; },
  };
  for (const [nom, f] of Object.entries(tricheurs)) {
    let appels = 0;
    const faux = { simplify: (I, pos, pas, cible, demande, opts) => { appels++; assert.deepEqual(opts, ['ErrorAbsolute']); assert.equal(pas, 3); assert.equal(cible, 0); return [f(I, pos, demande), 0]; } };
    const res = formeAllegee(faux, m, e);
    assert.equal(appels, ESSAIS, nom); assert.equal(res.renonces, 1, nom);
    assert.equal(res.index, null, nom); assert.equal(res.triangles.forme, res.triangles.origine, nom);
  }
  // un outil trop gourmand d'abord, honnête quand on lui demande moins : accepté à la deuxième demande
  const demandes = [];
  const gourmand = { simplify: (I, pos, pas, cible, demande, opts) => { demandes.push(demande); return S.simplify(I, pos, pas, cible, demandes.length === 1 ? demande * 40 : demande, opts); } };
  const res = formeAllegee(gourmand, m, e, { passes: 1 });
  assert.deepEqual(demandes, [e * DEMANDE, e * DEMANDE / 2]);
  assert.equal(res.renonces, 0); assert.ok(res.index && res.triangles.forme < res.triangles.origine);
  assert.ok(ecart(m.position, liste(m), res.index, e) <= e);
  assert.ok(vrai.triangles.forme <= res.triangles.forme);
  assert.ok(MARGE > 0.9 && MARGE < 1 && DEMANDE > 0 && DEMANDE <= 1 && ESSAIS >= 2 && PASSES >= 1);
});

test('chaque point d\'un triangle nouveau est mesuré, pas seulement son centre', () => {
  // feuille en L (bras de 40 cm, quadrillée) : un outil rend le L en 6 triangles… plus un triangle qui ferme l'angle du
  // L. Son centre tombe sur la feuille, tourné du bon côté ; le milieu de son grand côté est à 10 cm dans le vide.
  const P = [], I = [], num = new Map(), som = (i, j) => { const k = i + ',' + j; if (!num.has(k)) { num.set(k, P.length / 3); P.push(i * 0.1, 0, j * 0.1); } return num.get(k); };
  for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) if (i < 4 || j < 4) I.push(som(i, j), som(i, j + 1), som(i + 1, j), som(i + 1, j), som(i, j + 1), som(i + 1, j + 1));
  const m = { position: new Float32Array(P), index: new Uint32Array(I) }, e = 0.005;
  const q = pos => (i, j) => trouve(pos, Math.fround(i * 0.1), 0, Math.fround(j * 0.1));
  const enL = (I_, pos) => { const f = q(pos), A = f(0, 0), B = f(10, 0), B4 = f(10, 4), M = f(4, 4), C4 = f(4, 10), C = f(0, 10), A4 = f(0, 4), M0 = f(4, 0); return [A, A4, M0, M0, A4, M, M0, M, B, B, M, B4, A4, C, M, M, C, C4]; };
  const honnete = formeAllegee({ simplify: (I_, pos) => [new Uint32Array(I_.length > 18 ? enL(I_, pos) : I_), 0] }, m, e);
  assert.equal(honnete.triangles.forme, 6); assert.equal(honnete.renonces, 0);
  const tricheur = formeAllegee({ simplify: (I_, pos) => { const f = q(pos); return [new Uint32Array([...enL(I_, pos), f(0, 0), f(0, 10), f(10, 0)]), 0]; } }, m, e);
  assert.equal(tricheur.index, null); assert.equal(tricheur.renonces, 1);
});

test('une reprise refusée laisse la forme de la passe précédente, sans compter comme un renoncement', () => {
  // cylindre à 96 côtés de 10 cm de rayon, écart permis 7,4 mm. Première passe : prisme à 24 côtés (à 0,9 mm).
  // Reprise : prisme à 8 côtés, à 6,8 mm du prisme à 24 côtés mais à 7,6 mm du cylindre d'origine : refusé.
  const r = 0.1, h = 0.3, seg = 96, e = 0.0074, m = cyl(r, h, seg), cotes = n => Array.from({ length: n }, (_, k) => k * seg / n);
  const entrees = [];
  const outil = { simplify: (I_, pos) => { entrees.push(I_.length / 3); return [entrees.length === 1 ? prismeSur(pos, r, seg, h, cotes(24)) : prismeSur(pos, r, seg, h, cotes(8)), 0]; } };
  const res = formeAllegee(outil, m, e);
  assert.equal(res.triangles.forme, 4 * 24 - 4, 'la forme reste le prisme à 24 côtés');
  assert.deepEqual(entrees, [4 * seg, ...Array(ESSAIS).fill(4 * 24 - 4)]);
  assert.equal(res.renonces, 0, 'une reprise refusée n\'est pas un renoncement');
  assert.ok(ecart(m.position, liste(m), res.index, e) <= e);
  // le prisme à 8 côtés, lui, dépasse bien l'écart permis (mesure à part) et garde assez de volume : seul l'écart le refuse
  const s = soude(m.position.length / 3, [{ a: m.position, t: 3 }]), pos = new Float32Array(s.nb * 3); s.rep.forEach((v, k) => pos.set(m.position.subarray(v * 3, v * 3 + 3), k * 3));
  const huit = prismeSur(pos, r, seg, h, cotes(8)), I0 = Uint32Array.from(liste(m), i => s.ids[i]);
  const d8 = ecart(pos, I0, huit, e); assert.ok(d8 > e * MARGE && d8 < e * 1.1, `prisme à 8 côtés : ${(d8 * 1000).toFixed(2)} mm`);
  const q8 = volume(pos, huit) / volume(pos, I0); assert.ok(q8 > VOLUME[0] && q8 < VOLUME[1]);
});

test('une reprise est mesurée contre la forme d\'origine : les écarts de deux passes ne s\'additionnent pas', () => {
  // feuille carrée percée d'un trou à 12 côtés de rayon 1,9 fois l'écart permis. Première passe : l'outil rogne le
  // trou en triangle (trois coins bouchés, chacun à moins de 0,95 écart du bord d'origine) : accepté. Reprise : il
  // bouche le triangle restant. Le milieu du bouchon est à 0,95 écart de la première passe, mais à 1,8 écart du bord
  // d'origine : refusé. Aucun sommet d'origine ne disparaît près du trou : seule la mesure des points nouveaux le voit.
  const e = 0.005, R = 1.9 * e, Q = 8 * R, P = [], I = [];
  const tri = (a, b, c) => { const u = [P[b * 3] - P[a * 3], P[b * 3 + 2] - P[a * 3 + 2]], v = [P[c * 3] - P[a * 3], P[c * 3 + 2] - P[a * 3 + 2]]; return u[1] * v[0] - u[0] * v[1] > 0 ? [a, b, c] : [a, c, b]; };   // face vers +y
  const carre = [[Q, Q / 3], [Q, Q], [Q / 3, Q], [-Q / 3, Q], [-Q, Q], [-Q, Q / 3], [-Q, -Q / 3], [-Q, -Q], [-Q / 3, -Q], [Q / 3, -Q], [Q, -Q], [Q, -Q / 3]];
  const rond = (rayon, k) => [rayon * Math.cos(Math.PI * k / 6), rayon * Math.sin(Math.PI * k / 6)];
  const anneaux = [0, 1, 2].map(j => Array.from({ length: 12 }, (_, k) => (j ? [2 * j * R * Math.cos(Math.PI * k / 6), 2 * j * R * Math.sin(Math.PI * k / 6)] : rond(R, k)))).concat([carre]);
  for (const A of anneaux) for (const [x, z] of A) P.push(x, 0, z);
  for (let j = 0; j < 3; j++) for (let k = 0; k < 12; k++) { const a = j * 12 + k, b = j * 12 + (k + 1) % 12; I.push(...tri(a, b, b + 12), ...tri(a, b + 12, a + 12)); }
  const m = { position: new Float32Array(P), index: new Uint32Array(I) };
  assert.equal(I.length / 3, 72);
  const f = pos => ([x, z]) => trouve(pos, Math.fround(x), 0, Math.fround(z));
  // les formes de l'outil, en numéros de sommets rendus par g
  const coins = g => { const out = []; for (const a of [0, 4, 8]) for (let k = 1; k < 4; k++) out.push(g(rond(R, a)), g(rond(R, a + k)), g(rond(R, a + k + 1))); return out; };
  const passe1 = g => { const out = coins(g); for (let k = 0; k < 12; k++) out.push(g(rond(R, k)), g(rond(R, k + 1)), g(carre[(k + 1) % 12]), g(rond(R, k)), g(carre[(k + 1) % 12]), g(carre[k])); return out; };
  const passe2 = (g, bouchon) => {
    const out = coins(g);
    for (let c = 0; c < 4; c++) { const C = g(carre[1 + 3 * c]); for (let k = 3 * c; k < 3 * c + 3; k++) out.push(C, g(rond(R, k)), g(rond(R, k + 1))); out.push(C, g(rond(R, 3 * c + 3)), g(carre[(4 + 3 * c) % 12])); }
    if (bouchon) out.push(g(rond(R, 0)), g(rond(R, 4)), g(rond(R, 8)));
    return out;
  };
  // remet chaque triangle face vers +y (les listes ci-dessus sont écrites sans se soucier du sens)
  const oriente = (pos, L) => { const out = []; for (let t = 0; t < L.length; t += 3) { const [a, b, c] = [L[t], L[t + 1], L[t + 2]], u = [pos[b * 3] - pos[a * 3], pos[b * 3 + 2] - pos[a * 3 + 2]], v = [pos[c * 3] - pos[a * 3], pos[c * 3 + 2] - pos[a * 3 + 2]]; out.push(...(u[1] * v[0] - u[0] * v[1] > 0 ? [a, b, c] : [a, c, b])); } return new Uint32Array(out); };
  const outil = bouchon => { let n = 0; return { simplify: (I_, pos) => [oriente(pos, ++n === 1 ? passe1(f(pos)) : passe2(f(pos), bouchon)), 0] }; };
  const sans = formeAllegee(outil(false), m, e);
  assert.equal(sans.triangles.forme, 25, 'sans le bouchon, la reprise est acceptée'); assert.equal(sans.renonces, 0);
  const avec = formeAllegee(outil(true), m, e);
  assert.equal(avec.triangles.forme, 33, 'avec le bouchon, la reprise est refusée : la forme reste celle de la première passe');
  assert.ok(ecart(m.position, m.index, avec.index, e) <= e); assert.ok(ecart(m.position, m.index, sans.index, e) <= e);
  // les distances annoncées, mesurées à part : milieu du trou → première passe, et → feuille d'origine
  const g0 = ([x, z]) => trouve(m.position, Math.fround(x), 0, Math.fround(z)), S1 = oriente(m.position, passe1(g0));
  const d1 = dMaillage([0, 0, 0], m.position, S1), d0 = dMaillage([0, 0, 0], m.position, m.index);
  assert.ok(d1 < e * MARGE && d1 > 0.9 * e, `milieu du trou à ${(d1 * 1000).toFixed(2)} mm de la première passe`);
  assert.ok(d0 > 1.8 * e, `milieu du trou à ${(d0 * 1000).toFixed(2)} mm de la feuille d'origine`);
  assert.ok(ecart(m.position, m.index, S1, e) <= e * MARGE);
});

test('un volume qui grossit est refusé aussi : les fentes d\'un peigne ne sont pas bouchées', () => {
  // peigne de 4 mm d'épaisseur : dents de 6 mm séparées par des fentes de 6 mm, profondes de 30 mm. Boucher les
  // fentes ne déplace rien de plus de 3 mm, mais le volume passe à 1,6 fois : la lumière ne passerait plus.
  const ep = 0.004, H = 0.04, prof = 0.03, pas = 0.006, dents = 6, L = (2 * dents - 1) * pas, e = 0.005, s = new Soupe();
  const face = (pts, n) => { for (let k = 1; k < pts.length - 1; k++) s.tri({ p: pts[0], n }, { p: pts[k], n }, { p: pts[k + 1], n }); };
  const rect = (x0, x1, y0, y1, z, n) => face([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], n);
  for (const [z, nz] of [[0, -1], [ep, 1]]) {
    rect(0, L, 0, H - prof, z, [0, 0, nz]);                                           // dos du peigne
    for (let d = 0; d < dents; d++) rect(2 * d * pas, (2 * d + 1) * pas, H - prof, H, z, [0, 0, nz]);   // dents
  }
  const mur = (x0, y0, x1, y1, n) => face([[x0, y0, 0], [x1, y1, 0], [x1, y1, ep], [x0, y0, ep]], n);
  mur(0, 0, L, 0, [0, -1, 0]); mur(0, 0, 0, H, [-1, 0, 0]); mur(L, 0, L, H, [1, 0, 0]);
  for (let d = 0; d < dents; d++) {
    const x0 = 2 * d * pas, x1 = x0 + pas;
    mur(x0, H, x1, H, [0, 1, 0]);                                                      // bout de la dent
    if (d) mur(x0, H - prof, x0, H, [-1, 0, 0]);                                      // flancs de la fente
    if (d < dents - 1) { mur(x1, H - prof, x1, H, [1, 0, 0]); mur(x1, H - prof, x1 + pas, H - prof, [0, 1, 0]); }   // et son fond
  }
  const m = s.fin(), I0 = liste(m);
  const sd = soude(m.position.length / 3, [{ a: m.position, t: 3 }]), Is = Uint32Array.from(I0, i => sd.rep[sd.ids[i]]);
  const v0 = volumeFerme(m.position, Is).volume, attendu = ep * (L * (H - prof) + dents * pas * prof);
  assert.ok(Math.abs(v0 - attendu) < 1e-3 * attendu, `peigne fermé : volume ${v0} pour ${attendu}`);
  const q = pos => (x, y, z) => trouve(pos, Math.fround(x), Math.fround(y), Math.fround(z));
  const bouche = (I_, pos) => {
    const f = q(pos), c = [[0, 0], [L, 0], [L, H], [0, H]].flatMap(([x, y]) => [f(x, y, 0), f(x, y, ep)]), [a0, a1, b0, b1, c0, c1, d0, d1] = c;
    return new Uint32Array([a0, c0, b0, a0, d0, c0, a1, b1, c1, a1, c1, d1, a0, b0, b1, a0, b1, a1, b0, c0, c1, b0, c1, b1, c0, d0, d1, c0, d1, c1, d0, a0, a1, d0, a1, d1]);
  };
  const plein = formeAllegee({ simplify: (I_, pos) => [bouche(I_, pos), 0] }, m, e);
  assert.equal(plein.index, null); assert.equal(plein.renonces, 1);
  // la boîte pleine ne s'écarte pourtant pas de plus de 3 mm du peigne : c'est bien le volume qui la refuse
  const pos = new Float32Array(sd.nb * 3); sd.rep.forEach((v, k) => pos.set(m.position.subarray(v * 3, v * 3 + 3), k * 3));
  const boiteI = bouche(null, pos), I0s = Uint32Array.from(I0, i => sd.ids[i]);
  assert.ok(ecart(pos, I0s, boiteI, e) <= 0.0031);
  assert.ok(volume(pos, boiteI) / v0 > VOLUME[1]);
  // le vrai outil, lui, garde les fentes
  const vrai = formeAllegee(S, m, e), Iv = vrai.index || I0;
  const qv = volumeFerme(m.position, Uint32Array.from(Iv, i => sd.rep[sd.ids[i]])).volume / v0;
  assert.ok(qv >= VOLUME[0] && qv <= VOLUME[1], `volume gardé : ${qv.toFixed(3)}`);
});

test('un triangle d\'origine gardé mais retourné est refusé comme une face retournée', () => {
  // feuille carrée : une moitié est un seul triangle (A, B, C), l'autre est découpée en 7. L'outil garde la première
  // moitié en la retournant et allège l'autre honnêtement.
  const A = [0, 0, 0], B = [1, 0, 0], C = [1, 0, 1], D = [0, 0, 1], Pm = [0.3, 0, 0.6];
  const tour = [A, C, [0.67, 0, 1], [0.33, 0, 1], D, [0, 0, 0.67], [0, 0, 0.33]], P = [...A, ...B, ...C], I = [0, 2, 1];
  const n = p => { P.push(...p); return P.length / 3 - 1; };
  for (let k = 0; k < tour.length; k++) I.push(n(Pm), n(tour[(k + 1) % tour.length]), n(tour[k]));
  const m = { position: new Float32Array(P), index: new Uint32Array(I) };
  assert.equal(I.length / 3, 8); assert.ok(PETITE_PIECE <= 8);
  const f = pos => p => trouve(pos, Math.fround(p[0]), 0, Math.fround(p[2]));
  const honnete = formeAllegee({ simplify: (I_, pos) => { const g = f(pos); return [new Uint32Array([g(A), g(C), g(B), g(A), g(D), g(C)]), 0]; } }, m, 0.005);
  assert.equal(honnete.triangles.forme, 2); assert.equal(honnete.renonces, 0);
  const retourne = formeAllegee({ simplify: (I_, pos) => { const g = f(pos); return [new Uint32Array([g(A), g(B), g(C), g(A), g(D), g(C)]), 0]; } }, m, 0.005);
  assert.equal(retourne.index, null); assert.equal(retourne.renonces, 1);
});

// ---------- 5) rien à gagner, entrées incohérentes ----------
test('rien à gagner : pas de forme (boîte, petite pièce, gain trop faible) ; triangles sans aire', () => {
  const s = new Soupe(); boite(s, 0.4, 0.3, 0.2); const m = s.fin();
  const r = formeAllegee(S, m, 0.003);
  assert.deepEqual(r, { index: null, triangles: { origine: 12, forme: 12 }, composantes: 1, renonces: 0 });
  // petite pièce : laissée telle quelle, sans appel à l'outil
  assert.ok(2 < PETITE_PIECE);
  const interdit = { simplify: () => { throw new Error('outil appelé pour une petite pièce'); } };
  const p = formeAllegee(interdit, { position: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]) }, 0.003);
  assert.deepEqual(p, { index: null, triangles: { origine: 2, forme: 2 }, composantes: 1, renonces: 0 });
  // cylindre de 6 côtés et 30 étages : les étages partent ; à 6 côtés et 1 étage, plus rien à gagner
  const c = formeAllegee(S, cyl(0.2, 1, 6, { etages: 30 }), 0.001);
  assert.ok(c.index && c.triangles.forme < c.triangles.origine / 4);
  assert.equal(formeAllegee(S, cyl(0.2, 1, 6), 0.001).index, null);
  assert.ok(GAIN > 0.3 && GAIN < 1);
  // un gros morceau qui s'allège et beaucoup de petits qui ne s'allègent pas : le total décide (ici, pas assez)
  const mixte = new Soupe(); cylindre(mixte, 0.05, 0.3, 16);
  for (let k = 0; k < 40; k++) { const b = new Soupe(); boite(b, 0.01, 0.01, 0.01); for (let i = 0; i < b.p.length; i += 3) mixte.p.push(b.p[i] + 1 + k * 0.1, b.p[i + 1], b.p[i + 2]); }
  const rm = formeAllegee(S, mixte.fin(), 0.002);
  assert.equal(rm.composantes, 41); assert.equal(rm.index, null);
  assert.ok(rm.triangles.forme < rm.triangles.origine && rm.triangles.forme > rm.triangles.origine * GAIN);
  // triangles sans aire (deux coins au même endroit) : retirés de la forme, comptés à l'origine
  const d = cyl(0.05, 0.3, 32), Pd = new Float32Array([...d.position, 0, 0, 0, 0, 0, 0, 1, 1, 1]);
  const rd = formeAllegee(S, { position: Pd }, 0.002);
  assert.equal(rd.triangles.origine, 129);
  assert.equal(rd.triangles.forme, formeAllegee(S, d, 0.002).triangles.forme);
});

test('entrées incohérentes refusées', () => {
  const m = cyl(0.05, 0.3, 16), n = m.position.length / 3;
  assert.throws(() => formeAllegee(S, m, -1), /négatif/);
  assert.throws(() => formeAllegee(S, m, 0), /négatif/);
  assert.throws(() => formeAllegee(S, m, NaN), /négatif/);
  assert.throws(() => formeAllegee(S, { position: m.position.subarray(0, 12) }, 0.001), /multiple de 3/);
  assert.throws(() => formeAllegee(S, { position: m.position.subarray(0, 10) }, 0.001), /multiple de 3/);
  assert.throws(() => formeAllegee(S, { position: m.position, index: new Uint32Array([0, 1]) }, 0.001), /multiple de 3/);
  assert.throws(() => formeAllegee(S, { position: m.position, index: new Uint32Array([0, 1, n]) }, 0.001), /hors des sommets/);
  // maillage vide : rien à faire
  assert.deepEqual(formeAllegee(S, { position: new Float32Array(0) }, 0.001), { index: null, triangles: { origine: 0, forme: 0 }, composantes: 0, renonces: 0 });
});

// ---------- révision du calcul ----------
// Les formes calculées sont gardées dans le navigateur des joueurs (js/allege-reserve.js) sous une clé qui porte la
// révision du calcul. Si le calcul change sans que la révision change, les appareils gardent les anciennes formes.
// Cet essai retient donc l'empreinte de la forme d'un maillage de référence.
test('révision du calcul : la forme du maillage de référence ne change pas sans que REVISION change', () => {
  // sphère taillée dans un cube (sommets = points d'une grille ramenés sur la sphère : division et racine carrée
  // seulement, donc les mêmes nombres sur toute machine), en triangles séparés
  const n = 20, r = 0.08, P = [];
  const coin = (axe, s, i, j) => {
    const v = [0, 0, 0]; v[axe] = s * n; v[(axe + 1) % 3] = 2 * i - n; v[(axe + 2) % 3] = 2 * j - n;
    const l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]); return v.map(x => x * r / l);
  };
  for (let axe = 0; axe < 3; axe++) for (const s of [-1, 1]) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const a = coin(axe, s, i, j), b = coin(axe, s, i + 1, j), c = coin(axe, s, i + 1, j + 1), d = coin(axe, s, i, j + 1);
    P.push(...(s > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]).flat());
  }
  const m = { position: new Float32Array(P) };
  const resume = e => {
    const f = formeAllegee(S, m, e);
    let h = 0x811C9DC5; for (const v of f.index) h = Math.imul(h ^ v, 0x01000193);
    return `${f.triangles.origine}>${f.triangles.forme}:${(h >>> 0).toString(16)}`;
  };
  const trouve = [resume(0.001), resume(0.003)].join(' ');
  const RETENU = { 1: '4800>1446:d2552961 4800>400:a1873a78' };
  assert.ok(Number.isInteger(REVISION) && REVISION >= 1);
  assert.equal(trouve, RETENU[REVISION],
    `la forme de référence a changé (ou REVISION a changé). Si le calcul a changé : augmenter REVISION dans js/allege-calcul.js, puis retenir ici, pour cette révision : '${trouve}'`);
  // tout ce dont une forme dépend entre dans la signature (donc dans la clé de la réserve)
  assert.equal(SIGNATURE, ['r' + REVISION, PETITE_PIECE, GAIN, DEMANDE, ESSAIS, PASSES, REPRISE_MIN, MARGE, ANGLE, VOLUME.join('-'), FEUILLE_MINCE].join(','));
});
