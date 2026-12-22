// Essais du cœur de simulation : node --test essais/lavage.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { SimLavage } from '../js/lavage.js';
import { Cailloux } from '../js/cailloux.js';
import { GerbeCuttings } from '../js/rendu-lavage.js';
import { epaisseurCouronne, COURONNE } from './couronne-v7.js';

const C = { x: -0.35, z: 0.25 }, BAS = { x: -1.0, z: -1.25 }, DT = 1 / 60;
const sol = (x, z) => { const d = Math.hypot(x - BAS.x, z - BAS.z); return 0.018 * d - 0.02 * Math.exp(-d * d / 0.5); };
function scene(nx = 160) {
  const S = new SimLavage({ nx, nz: nx, pas: 4 / nx, x0: -2, z0: -2 });
  S.definisSol(sol); S.definisObstacles((x, z) => Math.hypot(x - C.x, z - C.z) < 0.133);
  S.definisCuttings((x, z) => epaisseurCouronne(x - C.x, z - C.z), 3); return S;
}
const vise = (S, x, z, buse = [0.95, 2.15]) => { const J = S.jet, dx = x - buse[0], dz = z - buse[1], n = Math.hypot(dx, dz); Object.assign(J, { actif: true, x, z, dx: dx / n, dz: dz / n, pousse: 0.9, debit: 0.001 }); };
const balaie = (S, sec) => { for (let n = Math.round(sec / DT); n > 0; n--) { const t = S.t, a = -0.6 + 1.3 * Math.min(1, t / sec), b = 0.5 * Math.sin(t * 2.6), ux = -0.565, uz = -0.826; vise(S, C.x + ux * a - uz * b, C.z + uz * a + ux * b); S.avance(DT); } S.jet.actif = false; };
const valide = S => [S.s, S.w, S.c, S.mouille].every(a => a.every(x => Number.isFinite(x) && x >= 0));

test('la couronne v7 cuite garde son volume et sa crête', () => {
  const S = scene(), B = S.bilan();
  assert.ok(Math.abs(B.total - COURONNE.volume * 1000) < 0.15, `volume ${B.total} L contre ${COURONNE.volume * 1000} L`);
  const max = Math.max(...S.s); assert.ok(max > 0.02 && max < 0.04, `crête ${max} m`);
});

test('rien ne disparaît : le volume de cuttings ne change pas pendant un lavage complet', () => {
  const S = scene(), v0 = S.bilan().total;
  balaie(S, 30); for (let n = 0; n < 1800; n++) S.avance(DT);
  const B = S.bilan(); assert.ok(valide(S), 'valeurs finies et positives');
  assert.ok(Math.abs(B.total - v0) < 1e-3, `écart ${B.total - v0} L`); assert.ok(Math.abs(B.ecart) < 1e-3);
  assert.ok(B.suspension < 0.01, 'tout le gravier s\'est redéposé après une minute de repos');
});

test('le lavage dégage le tour du trou et pousse le gravier dans le sens du jet', () => {
  const S = scene(), pres = { collet: (x, z) => Math.hypot(x - C.x, z - C.z) < 0.45 }, avant = S.bilan(pres).collet;
  balaie(S, 30); for (let n = 0; n < 600; n++) S.avance(DT);
  const apres = S.bilan(pres).collet; assert.ok(apres < 0.35 * avant, `reste ${apres.toFixed(2)} L sur ${avant.toFixed(2)} L`);
  // centre de gravité du gravier : déplacé vers −x, −z (le jet vient de +x, +z)
  let gx = 0, gz = 0, m = 0; for (let j = 0; j < S.nz; j++) for (let i = 0; i < S.nx; i++) { const v = S.s[j * S.nx + i]; gx += v * S.x(i); gz += v * S.z(j); m += v; }
  assert.ok(gx / m < C.x - 0.2 && gz / m < C.z - 0.3, `centre de gravité (${(gx / m).toFixed(2)} ; ${(gz / m).toFixed(2)})`);
});

test('l\'eau se conserve (apport du jet moins l\'infiltration) et rejoint le point bas', () => {
  const S = new SimLavage(); S.definisSol(sol);
  vise(S, 0.5, 0.5); for (let n = 0; n < 600; n++) S.avance(DT); S.jet.actif = false;   // 10 s à 1 L/s
  const eau = S.bilan().eau; assert.ok(eau > 8.5 && eau <= 10.001, `eau ${eau} L (10 L versés, le sol boit les pellicules minces)`);
  for (let n = 0; n < 3600; n++) S.avance(DT);
  let pres = 0, tout = 0; for (let j = 0; j < S.nz; j++) for (let i = 0; i < S.nx; i++) { const w = S.w[j * S.nx + i]; tout += w; if (Math.hypot(S.x(i) - BAS.x, S.z(j) - BAS.z) < 0.9) pres += w; }
  assert.ok(pres / tout > 0.9, `part de l'eau au point bas ${(pres / tout).toFixed(2)}`); assert.ok(valide(S));
});

test('stable : un jet immobile pendant une minute ne fait ni oscillation ni valeur aberrante', () => {
  const S = scene(); vise(S, C.x + 0.3, C.z);
  for (let n = 0; n < 3600; n++) S.avance(DT);
  assert.ok(valide(S)); const wmax = Math.max(...S.w), vmax = Math.max(...S.u.map(Math.abs), ...S.v.map(Math.abs));
  assert.ok(wmax < 0.08, `eau max ${wmax} m`); assert.ok(vmax <= 6, `vitesse max ${vmax} m/s`);
  // pas de damier : dans la flaque, deux cases voisines ont presque le même niveau
  let pire = 0; for (let j = 2; j < S.nz - 2; j++) for (let i = 2; i < S.nx - 2; i++) { const k = j * S.nx + i; if (S.w[k] > 0.01 && S.w[k + 1] > 0.01 && !S.force[k]) pire = Math.max(pire, Math.abs((S.b[k] + S.s[k] + S.w[k]) - (S.b[k + 1] + S.s[k + 1] + S.w[k + 1]))); }
  assert.ok(pire < 0.004, `écart de niveau entre voisins ${pire} m`);
});

test('les obstacles ne reçoivent ni eau ni gravier', () => {
  const S = scene(); balaie(S, 20);
  for (let k = 0; k < S.solide.length; k++) if (S.solide[k]) assert.ok(S.s[k] === 0 && S.w[k] === 0 && S.c[k] === 0);
});

test('le forage ajoute des cuttings, comptés dans les apports', () => {
  const S = scene(), v0 = S.bilan().total; let aj = 0;
  for (let n = 0; n < 600; n++) { aj += S.ajouteCuttings(C.x, C.z, 0.0007 * DT, 0.135, 0.42); S.avance(DT); }
  const B = S.bilan(); assert.ok(Math.abs(B.total - v0 - aj * 1000) < 1e-3); assert.ok(Math.abs(B.ecart) < 1e-3);
  const max = Math.max(...S.s); assert.ok(max < 0.12, `le tas s'éboule (crête ${max} m)`);
});

test('budget de calcul : moins de 2 ms par pas sur ordinateur (160²), moins de 1 ms sur la grille téléphone (112²)', () => {
  for (const [nx, budget] of [[160, 2], [112, 1]]) {
    const S = scene(nx); let ms = 0, n = 0;
    for (let k = 0; k < 1800; k++) { const t = S.t, a = -0.6 + 1.3 * t / 30, b = 0.5 * Math.sin(t * 2.6); vise(S, C.x - 0.565 * a + 0.826 * b, C.z - 0.826 * a - 0.565 * b); const t0 = performance.now(); S.avance(DT); ms += performance.now() - t0; n++; }
    console.log(`  grille ${nx}² : ${(ms / n).toFixed(2)} ms par pas`); assert.ok(ms / n < budget);
  }
});

test('le tour de la zone est un mur : ni eau ni gravier ne sortent d\'une petite cuve inondée', () => {
  const S = new SimLavage({ nx: 60, nz: 60, pas: 0.025, x0: 0, z0: 0 });
  S.definisSol((x, z) => 0.01 * x); S.definisObstacles(() => false); S.definisCuttings(() => 0.004, 0);
  const v0 = S.bilan().total;
  for (let n = 0; n < 1200; n++) { Object.assign(S.jet, { actif: n < 600, x: 0.3 + 0.9 * (n % 300) / 300, z: 0.75, dx: 1, dz: 0, pousse: 0.9, debit: 0.001 }); S.avance(DT); }
  const B = S.bilan(); assert.ok(valide(S));
  assert.ok(Math.abs(B.total - v0) < 1e-3, `gravier : écart ${B.total - v0} L`);
  assert.ok(B.eau > 9.0, `eau gardée dans la cuve : ${B.eau} L sur 10 L versés (le reste est bu par le sol : infiltration)`);
  for (let i = 0; i < 60; i++) for (const k of [i, 59 * 60 + i, i * 60, i * 60 + 59]) assert.equal(S.w[k] + S.s[k] + S.c[k], 0, 'rien dans le mur');
});

test('bord ouvert : l\'eau quitte la zone, le gravier qu\'elle portait reste', () => {
  const S = new SimLavage({ nx: 60, nz: 60, pas: 0.025, x0: 0, z0: 0, puitsX: true });
  S.definisSol((x, z) => 0.03 * (1.5 - x)); S.definisObstacles(() => false); S.definisCuttings((x, z) => x > 1.0 ? 0.01 : 0, 0);   // pente vers +x, gravier près du bord
  const v0 = S.bilan().total;
  for (let n = 0; n < 2400; n++) { Object.assign(S.jet, { actif: n < 900, x: 0.9 + 0.4 * (n % 200) / 200, z: 0.5 + 0.5 * ((n / 200) % 1), dx: 1, dz: 0, pousse: 1, debit: 0.001 }); S.avance(DT); }
  const B = S.bilan(); assert.ok(valide(S));
  assert.ok(Math.abs(B.total - v0) < 1e-3, `gravier : écart ${B.total - v0} L`);
  assert.ok(B.eau < 3, `l'eau est partie par le bord : il en reste ${B.eau} L sur 15 L`);
});

test('l\'eau tombée sur un obstacle ruisselle jusqu\'à la case libre la plus proche', () => {
  const S = new SimLavage({ nx: 80, nz: 80, pas: 0.025, x0: 0, z0: 0 });
  S.definisSol(() => 0); S.definisObstacles((x, z) => Math.abs(x - 1) < 0.2 && Math.abs(z - 1) < 0.4);   // une chenille de 40 cm sur 80 cm
  assert.equal(S.ajoute(1.15, 1.0, 0.001, 0.0002), true);
  const B = S.bilan(); assert.ok(Math.abs(B.eau - 1) < 1e-4 && Math.abs(B.suspension - 0.2) < 1e-4, `${B.eau} L d'eau, ${B.suspension} L de saleté`);
  let xm = 0, n = 0; for (let k = 0; k < S.w.length; k++) if (S.w[k] > 0) { assert.equal(S.solide[k], 0); xm += S.x(k % 80); n++; }
  assert.ok(xm / n > 1.2 && xm / n < 1.3, `déposée du côté le plus proche (x moyen ${xm / n})`);
  assert.equal(S.ajoute(-3, -3, 0.001), false, 'hors zone : rien');
  assert.equal(S.bilan().ecart < 1e-6, true);
});

test('nappe au repos : le calcul s\'arrête, le sol boit les flaques, le gravier ne change pas', () => {
  const S = new SimLavage({ nx: 60, nz: 60, pas: 0.025, x0: 0, z0: 0 });
  S.definisSol((x, z) => 0.02 * Math.hypot(x - 0.75, z - 0.75)); S.definisObstacles(() => false); S.definisCuttings(() => 0.004, 0);   // cuvette
  const v0 = S.bilan().total;
  for (let n = 0; n < 1500; n++) { Object.assign(S.jet, { actif: n < 300, x: 0.5, z: 0.75, dx: 1, dz: 0, pousse: 0.8, debit: 0.001 }); S.avance(DT); }
  assert.ok(S.agite < 6, `l'eau ne coule plus : ${S.agite} cases agitées`);
  const eau0 = S.bilan().eau;
  for (let n = 0; n < 60; n++) S.repos(1);   // une minute de repos, par pas d'une seconde
  const B = S.bilan(); assert.ok(valide(S));
  assert.ok(Math.abs(B.total - v0) < 1e-3, `gravier : écart ${B.total - v0} L`);
  assert.equal(B.suspension, 0, 'plus rien en suspension');
  assert.ok(B.eau < eau0 && B.eau > 0, `le sol boit la flaque : ${eau0.toFixed(2)} L puis ${B.eau.toFixed(2)} L`);
  let mouilles = 0; for (let k = 0; k < S.mouille.length; k++) if (S.mouille[k] > 0.5) mouilles++;
  assert.ok(mouilles > 100, 'le sol reste mouillé là où l\'eau est passée');
});

test('chargeCuttings : le bourrelet donné case par case entre dans le bilan', () => {
  const S = new SimLavage({ nx: 40, nz: 40, pas: 0.025, x0: 0, z0: 0 });
  S.definisObstacles((x, z) => x < 0.3); const tab = new Float32Array(1600).fill(0.01);
  const v = S.chargeCuttings(tab), B = S.bilan();
  assert.ok(Math.abs(B.total - v * 1000) < 1e-6 && Math.abs(B.ecart) < 1e-6, `${B.total} L au sol, ${v * 1000} L annoncés`);
  for (let k = 0; k < 1600; k++) if (S.solide[k]) assert.equal(S.s[k], 0, 'rien sous un obstacle');
});

test('seme : le gravier soufflé par le forage entre dans le bilan, mouillé s\'il sort avec de l\'eau, jamais sur un obstacle', () => {
  const S = new SimLavage({ nx: 80, nz: 80, pas: 0.025, x0: 0, z0: 0 });
  S.definisSol(() => 0); S.definisObstacles((x, z) => Math.abs(x - 1) < 0.2 && Math.abs(z - 1) < 0.4);
  assert.equal(S.seme(0.5, 0.5, 0.0004, 0.06), true);                 // 0,4 L à sec, en terrain libre
  assert.equal(S.seme(1.15, 1.0, 0.0002, 0.06, 0.8, 0.7), true);      // 0,2 L mouillé, tombé sur la chenille
  assert.equal(S.seme(-3, -3, 0.001), false, 'hors zone : rien');
  const B = S.bilan(); assert.ok(valide(S));
  assert.ok(Math.abs(B.total - 0.6) < 1e-5 && Math.abs(B.ecart) < 1e-6, `${B.total} L au sol pour 0,6 L semés`);
  let secs = 0, mouilles = 0; for (let k = 0; k < S.s.length; k++) if (S.s[k] > 0) { assert.equal(S.solide[k], 0); if (S.mouille[k] > 0.5) mouilles++; else secs++; }
  assert.ok(secs > 5 && mouilles > 5, `${secs} cases sèches, ${mouilles} mouillées`);
});

test('forage d\'une tige : couronne au bord du trou et gravier soufflé, tout le volume foré est au sol', () => {
  const S = new SimLavage({ nx: 160, nz: 160, pas: 0.025, x0: -2, z0: -2 });
  S.definisSol(() => 0); S.definisObstacles((x, z) => Math.hypot(x, z) < 0.085);   // la bouche du trou
  let g = 12345; const alea = () => (g = (g * 16807) % 2147483647) / 2147483647;
  const metres = 1.524, pasM = 0.012 / 60, vol = Math.PI * 0.083 * 0.083 * pasM * 1.5; let n = 0;
  for (let m = 0; m < metres; m += pasM, n++) {
    S.ajouteCuttings(0, 0, vol * 0.55, 0.115, 0.5, null, 0.85);
    for (let q = 0; q < 3; q++) { const a = (alea() + alea() + alea() - 1.5) * 2.2, r = 0.4 + 2.4 * Math.pow(alea(), 2.2); S.seme(r * Math.cos(a), r * Math.sin(a), vol * 0.45 / 3, 0.04 + 0.07 * alea(), 1.2); }
  }
  const B = S.bilan({ couronne: (x, z) => Math.hypot(x, z) < 0.7 }); assert.ok(valide(S));
  assert.ok(Math.abs(B.total - n * vol * 1000) < 0.01 && Math.abs(B.ecart) < 1e-3, `${B.total.toFixed(2)} L au sol pour ${(n * vol * 1000).toFixed(2)} L forés`);
  assert.ok(B.total > 45 && B.total < 55, `une tige de 5 pi dans un trou de 6 ½ po : ${B.total.toFixed(1)} L foisonnés`);
  assert.ok(B.couronne > 0.5 * B.total, `la couronne garde plus de la moitié : ${B.couronne.toFixed(1)} L`);
  let hmax = 0, pente = 0; for (let j = 1; j < 159; j++) for (let i = 1; i < 159; i++) { const k = j * 160 + i; hmax = Math.max(hmax, S.s[k]); if (!S.solide[k] && !S.solide[k + 1]) pente = Math.max(pente, Math.abs(S.s[k] - S.s[k + 1]) / 0.025); }
  assert.ok(hmax > 0.08 && hmax < 0.3, `couronne de ${(hmax * 100).toFixed(0)} cm de haut`);
  assert.ok(pente < 0.95, `talus tenu (pente max ${pente.toFixed(2)})`);
});

// François, 2026-12-04 : le marteau ITH donne « surtout du petit gravier (roches de moins de 0,5 cm) »
test('gravier rejeté par le forage : moins de 5 mm, posé au sol, et le jet le pousse', () => {
  const S = new SimLavage({ nx: 160, nz: 160, pas: 0.025, x0: -2, z0: -2 }); S.definisSol(() => 0); S.definisObstacles(() => false);
  const C = new Cailloux(THREE, S, { n: 400, sol: () => 0 }); C.ejecte(0, 0, 1.524, 0.083, 0, true);
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), P = C.mesh.geometry.attributes.position; let gros = 0, petit = 1;
  assert.ok(C.sortis > 300, `${C.sortis} éclats sortis`);
  for (let i = 0; i < C.sortis; i++) {
    C.mesh.getMatrixAt(i, m); const pts = []; for (let k = 0; k < P.count; k++) pts.push(v.fromBufferAttribute(P, k).applyMatrix4(m).clone());
    let d = 0; for (const a of pts) for (const b of pts) d = Math.max(d, a.distanceTo(b)); gros = Math.max(gros, d); petit = Math.min(petit, d);
    const e = C.lis(i); assert.equal(e.etat, 2, 'au sol et immobile'); assert.ok(e.y > 0 && e.y < 0.005, `éclat à ${(e.y * 1000).toFixed(1)} mm du sol`);
  }
  assert.ok(gros < 0.005 && petit > 0.0015, `éclats de ${(petit * 1000).toFixed(1)} à ${(gros * 1000).toFixed(1)} mm`);
  C.place(0, 0.5, 0); for (let k = 0; k < 30; k++) C.pas(1 / 60, { actif: true, x: 0.48, z: 0, dx: 1, dz: 0, pousse: 1 });
  const e = C.lis(0); assert.ok(e.x > 0.56 && e.x < 2, `poussé à x ${e.x.toFixed(2)} m`);
  const g = new GerbeCuttings(THREE, { grains: 300 }); g.maj(1, 0, 0, 0, true);
  for (let i = 0; i < g.nG; i++) assert.ok(g.taille[i] <= 0.00501, `grain en vol de ${(g.taille[i] * 1000).toFixed(1)} mm`);
});
