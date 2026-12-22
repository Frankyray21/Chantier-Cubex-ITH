// arrosage.js — (v46) arrosage du chantier au boyau ; (v47) la foreuse se lave aussi.
// Les foreurs arrosent entre chaque tige : ils nettoient la foreuse et chassent les cuttings du collet. Le bourrelet de
// cuttings du trou en cours de forage, qui faisait partie du sol fixe, devient une couche lavable (lavage.js) : eau peu
// profonde qui coule sur le relief du sol, gravier arraché, charrié puis redéposé là où l'eau ralentit, talus.
// La saleté de la foreuse est un volume (salete.js) lu par son shader d'usure : le jet arrache la boue séchée, la
// poussière et les cuttings frais là où il frappe, l'eau dégouline dessous et emporte la saleté jusqu'au sol ; le
// forage, lui, en recolle autour du collet.
// Simulation continue : rien n'apparaît ni ne disparaît (bilanTotal() : cuttings au sol + saleté de la foreuse =
// départ + roche forée) ; le gravier chassé reste où l'eau le laisse, le sol et la foreuse sèchent lentement, le boyau
// reste où on le pose.
//
//   degageCollet(racines)        au chargement du sol (scene.js) : met le collet du trou en cours sous la tige, sort
//                                son bourrelet du sol fixe et en garde la forme pour la couche lavable ;
//   new Arrosage(ch, ctl, o)     puis await prepare() ; maj(dt, visite) à chaque image ; solChange() quand le relief
//                                ou un objet posé a changé.
import * as THREE from '../vendor/three.module.min.js';
import { SimLavage } from './lavage.js';
import { CoucheLavage, GerbeCuttings, MICRO } from './rendu-lavage.js';
import { JetLance } from './rendu-jet.js';
import { Cailloux } from './cailloux.js';
import { RELIEF, hauteurSol, materiauReliefFin } from './sol.js';
import { Salete } from './salete.js';
import { SALETE_UNIFORMS } from './p3d/viewer/usure-shader.js';
import { positionsPar } from './rapide.js';

// Trou en cours de forage : sur l'axe du mât de la Cubex à sa place d'origine (train de tiges, F14 : x 6,8548 ; z −0,40).
export const TROU = { x: 6.8548, z: -0.4, r: 0.085 };
// Dans les maillages du sol générés pour Unreal, ce collet était 17 cm à côté de la tige.
const COLLET_GLB = { x: 7.0221, z: -0.4101 };
const Y_BASE = 0.0069;      // niveau moyen du sol dur autour du collet (maillage Sol_Chantier, m)
const Y_RABAT = 0.0012;     // le bourrelet fixe est rabattu juste sous le sol dur
const ZONE = { x0: 0.5, x1: 9.7, z0: -2.6, z1: 2.6 };   // zone simulée : toute la Cubex et le front de taille devant elle
const DT = 1 / 60;
const DEBIT = 0.002;        // m³/s : boyau de 1 po sur le réseau d'eau de la mine, vanne ouverte (2 L/s)
const R_JET = 0.1;          // m : demi-largeur de la nappe du jet à l'impact
const PORTEE = 9;           // m : au-delà, le jet retombe
const L_BOYAU = 15, PAS_BOYAU = 0.1, R_BOYAU = 0.0165;   // boyau d'arrosage de 50 pi, 1 po
const PRISE = [5.5, 0.9, -2.33];                         // piquage du boyau d'arrosage sur le réseau d'eau, à la paroi
export const LOVE = { x: PRISE[0] + 0.66, z: PRISE[2] + 0.27, r: 0.5 };   // le boyau est lové là, au pied de la paroi
// Forage : la roche du trou (taillant de 6 ½ po) sort au collet, foisonnée. Une part retombe en couronne au bord du
// trou ; le reste est soufflé plus loin par l'air du marteau, du côté ouvert des tables.
const R_FORE = 0.083, FOISONNE = 1.5, PART_COLLET = 0.55;
const IRREG = a => 0.55 + 0.45 * Math.sin(a * 2 + 0.6) * Math.sin(a * 3 + 1.9);
const SEUIL_OBSTACLE = 0.075;   // un objet à moins de 7,5 cm du sol dur (patins des chenilles, pieds) barre le passage de l'eau
// Saleté lavable de la foreuse : le volume couvre toute la Cubex (console comprise), dans le repère de la machine
// (celui du monde tant qu'elle est à sa place d'origine ; il la suit quand on la déplace en aménageant le chantier).
const BOITE_SALETE = [1.0, -0.1, -1.6, 7.5, 3.5, 1.9];
const PART_MACHINE = 0.05;      // au plus 5 % de la roche forée colle sur la foreuse (le reste : couronne et gravier soufflé)
const DEPART_FORE = 0.5;        // m : au départ, la foreuse porte les éclaboussures du trou en cours (comme sa couronne)

const liss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Cases d'une grille (x0, z0, pas, nx, nz) dont le centre tombe dans le triangle vu de dessus : f(case, w0, w1, w2).
function casesDuTriangle(G, ax, az, bx, bz, cx, cz, f) {
  const { x0, z0, pas, nx, nz } = G;
  let i0 = Math.ceil((Math.min(ax, bx, cx) - x0) / pas - 0.5), i1 = Math.floor((Math.max(ax, bx, cx) - x0) / pas - 0.5);
  let j0 = Math.ceil((Math.min(az, bz, cz) - z0) / pas - 0.5), j1 = Math.floor((Math.max(az, bz, cz) - z0) / pas - 0.5);
  if (i0 < 0) i0 = 0; if (j0 < 0) j0 = 0; if (i1 > nx - 1) i1 = nx - 1; if (j1 > nz - 1) j1 = nz - 1;
  if (i0 > i1 || j0 > j1) return;
  const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-12) return;
  const inv = 1 / d;
  for (let j = j0; j <= j1; j++) { const pz = z0 + (j + 0.5) * pas;
    for (let i = i0; i <= i1; i++) { const px = x0 + (i + 0.5) * pas;
      const w0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) * inv, w1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) * inv, w2 = 1 - w0 - w1;
      if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
      f(j * nx + i, w0, w1, w2);
    } }
}

/**
 * Collet du trou en cours de forage, au chargement du sol. racines : { Sol_Chantier, Sol_Collets, Sol_Eclats }.
 * 1) Le collet (ouverture du sol, tubage, bourrelet, éclats) glisse de 17 cm pour venir sous la tige.
 * 2) Le bourrelet de cuttings sort du sol fixe : sa forme est renvoyée pour la couche lavable ; son maillage est rabattu
 *    juste sous le sol dur (il reste dans la scène, caché : rien n'est supprimé du modèle).
 * 3) Les éclats posés sur le bourrelet descendent sur le sol dur : ils restent sur place quand le gravier est chassé.
 */
export function degageCollet(racines) {
  const dx = TROU.x - COLLET_GLB.x, dz = TROU.z - COLLET_GLB.z, v = new THREE.Vector3();
  const B = { sommets: [], triangles: [] };
  const G = { x0: TROU.x - 0.7, z0: TROU.z - 0.7, pas: 0.01, nx: 140, nz: 140 }; let ep = null;   // épaisseur du bourrelet, cases de 1 cm
  for (const nom of ['Sol_Chantier', 'Sol_Collets', 'Sol_Eclats']) {
    const racine = racines[nom]; if (!racine) continue;
    racine.updateMatrixWorld(true);
    racine.traverse(o => {
      if (!o.isMesh) return;
      const geo = o.geometry, p = geo.attributes.position, nrm = geo.attributes.normal, M = o.matrixWorld, inv = M.clone().invert();
      const bourrelet = nom === 'Sol_Collets' && o.material.customProgramCacheKey?.() === 'sol0', ids = bourrelet ? new Map() : null;
      let change = false;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(M);
        const r = Math.hypot(v.x - COLLET_GLB.x, v.z - COLLET_GLB.z); if (r > 1.05) continue;
        const k = 1 - liss(0.64, 1.05, r); v.x += dx * k; v.z += dz * k;                                  // 1) d'un bloc jusqu'à 64 cm
        if (bourrelet && r < 0.64) {                                                                      // 2)
          ids.set(i, B.sommets.length / 3); B.sommets.push(v.x, v.y, v.z);
          if (v.y > -0.004) { v.y = Y_RABAT; nrm?.setXYZ(i, 0, 1, 0); }                                   // la lèvre du tubage reste
        } else if (nom === 'Sol_Eclats' && ep) {                                                          // 3)
          const i2 = Math.floor((v.x - G.x0) / G.pas), j2 = Math.floor((v.z - G.z0) / G.pas);
          if (i2 >= 0 && j2 >= 0 && i2 < G.nx && j2 < G.nz) v.y -= ep[j2 * G.nx + i2];
        }
        v.applyMatrix4(inv); p.setXYZ(i, v.x, v.y, v.z); change = true;
      }
      if (bourrelet) {
        const idx = geo.index;
        for (let t = 0; t < idx.count; t += 3) { const a = ids.get(idx.getX(t)), b = ids.get(idx.getX(t + 1)), c = ids.get(idx.getX(t + 2)); if (a !== undefined && b !== undefined && c !== undefined) B.triangles.push(a, b, c); }
        ep = new Float32Array(G.nx * G.nz); const S = B.sommets;
        for (let t = 0; t < B.triangles.length; t += 3) { const a = B.triangles[t] * 3, b = B.triangles[t + 1] * 3, c = B.triangles[t + 2] * 3;
          casesDuTriangle(G, S[a], S[a + 2], S[b], S[b + 2], S[c], S[c + 2], (k, w0, w1, w2) => { const e = w0 * S[a + 1] + w1 * S[b + 1] + w2 * S[c + 1] - Y_BASE; if (e > ep[k]) ep[k] = e; }); }
      }
      if (change) { p.needsUpdate = true; if (nrm) nrm.needsUpdate = true; geo.computeBoundingBox(); geo.computeBoundingSphere(); }
    });
  }
  return { sommets: Float32Array.from(B.sommets), triangles: Uint32Array.from(B.triangles) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Boyau d'arrosage : corde de Verlet (longueur constante, gravité, frottement au sol, emprises des machines).
// Un bout est vissé au piquage de la paroi ; l'autre porte la lance : au sol, ou dans la main du visiteur.
class Boyau {
  constructor({ ancre, sol, solides, materiau }) {
    this.n = Math.round(L_BOYAU / PAS_BOYAU) + 1; this.sol = sol; this.solides = solides;
    this.p = new Float32Array(this.n * 3); this.q = new Float32Array(this.n * 3);   // positions, positions précédentes
    this.ancre = ancre.clone(); this.dort = true; this.calme = 0;
    this._lover();
    // tube : COT côtés par point, géométrie réécrite quand le boyau bouge
    this.COT = 7; this.na = 2 * this.n - 1; this.axe = new Float32Array(this.na * 3);   // axe lissé : un point de plus au milieu de chaque tronçon
    const g = new THREE.BufferGeometry(), nv = this.na * this.COT;
    this.pos = new Float32Array(nv * 3); this.nor = new Float32Array(nv * 3); const uv = new Float32Array(nv * 2), idx = [];
    for (let i = 0; i < this.na; i++) for (let k = 0; k < this.COT; k++) { uv[(i * this.COT + k) * 2] = i * PAS_BOYAU / 2; uv[(i * this.COT + k) * 2 + 1] = k / this.COT; }
    for (let i = 0; i < this.na - 1; i++) for (let k = 0; k < this.COT; k++) { const a = i * this.COT + k, b = i * this.COT + (k + 1) % this.COT, c = a + this.COT, d = b + this.COT; idx.push(a, b, c, b, d, c); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.maille = new THREE.Mesh(g, materiau); this.maille.name = 'Boyau_Arrosage'; this.maille.frustumCulled = false; this.maille.receiveShadow = true;
    this._tube();
  }

  // Au départ : le boyau descend du piquage, court au pied de la paroi et se love en deux couches.
  _lover() {
    const A = this.ancre, r = R_BOYAU, C = [LOVE.x, LOVE.z], trajet = [], sol = (x, z) => this.sol(x, z) + r;
    trajet.push([A.x, A.y, A.z], [A.x, A.y - 0.01, A.z + 0.07]);
    for (let k = 1; k <= 8; k++) { const t = k / 8; trajet.push([A.x + 0.02 * t, A.y - 0.01 - (A.y - 0.01 - sol(A.x, A.z + 0.2)) * liss(0, 1, t), A.z + 0.07 + 0.13 * Math.sqrt(t)]); }
    const R0 = 0.34, pasR = 0.036, a0 = Math.atan2(A.z + 0.2 - C[1], A.x - C[0]) - 0.9;
    // raccord jusqu'au bord de la spirale
    const P0 = [C[0] + R0 * Math.cos(a0), C[1] + R0 * Math.sin(a0)], D = trajet[trajet.length - 1];
    for (let k = 1; k <= 6; k++) { const t = k / 6, x = D[0] + (P0[0] - D[0]) * t, z = D[2] + (P0[1] - D[2]) * t + 0.05 * Math.sin(Math.PI * t); trajet.push([x, sol(x, z), z]); }
    for (let a = 0; a < 2 * Math.PI * 4; a += 0.12) { const R = R0 - pasR * a / (2 * Math.PI), x = C[0] + R * Math.cos(a0 + a), z = C[1] + R * Math.sin(a0 + a); trajet.push([x, sol(x, z), z]); }
    for (let a = 0; a < 2 * Math.PI * 9; a += 0.12) { const R = 0.215 + pasR * a / (2 * Math.PI), x = C[0] + R * Math.cos(a0 + a), z = C[1] + R * Math.sin(a0 + a); trajet.push([x, sol(x, z) + 2 * r * liss(0, 1.2, a), z]); }
    // rééchantillonnage à pas constant le long du trajet
    const p = this.p; let k = 0, reste = 0; p.set(trajet[0], 0); let n = 1;
    while (n < this.n && k < trajet.length - 1) {
      const a = trajet[k], b = trajet[k + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (reste + l < PAS_BOYAU) { reste += l; k++; continue; }
      const t = (PAS_BOYAU - reste) / l; trajet[k] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; p.set(trajet[k], n * 3); n++; reste = 0;
    }
    for (; n < this.n; n++) p.set([p[(n - 1) * 3] + PAS_BOYAU, p[(n - 1) * 3 + 1], p[(n - 1) * 3 + 2]], n * 3);
    this.q.set(p);
  }

  bout(o) { const k = (this.n - 1) * 3; return o.set(this.p[k], this.p[k + 1], this.p[k + 2]); }
  // direction du dernier tronçon (vers le bout)
  sens(o) { const k = (this.n - 1) * 3, j = (this.n - 4) * 3; return o.set(this.p[k] - this.p[j], this.p[k + 1] - this.p[j + 1], this.p[k + 2] - this.p[j + 2]).normalize(); }
  reveille() { this.dort = false; this.calme = 0; }

  /** main : Vector3 (le bout du boyau y est tenu) ou null (le bout repose au sol). */
  avance(dt, main) {
    if (this.dort && !main) return false;
    const { p, q, n } = this, g = -9.81 * dt * dt, r = R_BOYAU, A = this.ancre;
    let bouge = 0;
    for (let i = 1; i < n; i++) { const k = i * 3;
      const vx = (p[k] - q[k]) * 0.985, vy = (p[k + 1] - q[k + 1]) * 0.985, vz = (p[k + 2] - q[k + 2]) * 0.985;
      q[k] = p[k]; q[k + 1] = p[k + 1]; q[k + 2] = p[k + 2];
      p[k] += vx; p[k + 1] += vy + g; p[k + 2] += vz;
    }
    for (let it = 0; it < 14; it++) {
      p[0] = A.x; p[1] = A.y; p[2] = A.z; p[3] = A.x; p[4] = A.y - 0.005; p[5] = A.z + PAS_BOYAU;   // sortie du raccord : dans l'axe
      if (main) { const k = (n - 1) * 3; p[k] = main.x; p[k + 1] = main.y; p[k + 2] = main.z; }
      const sens = it & 1;
      for (let s = 0; s < n - 1; s++) { const i = sens ? n - 2 - s : s, a = i * 3, b = a + 3;
        let ex = p[b] - p[a], ey = p[b + 1] - p[a + 1], ez = p[b + 2] - p[a + 2]; const l = Math.hypot(ex, ey, ez) || 1e-6, e = (l - PAS_BOYAU) / l;
        const fa = i <= 1 ? 0 : (main && i + 1 === n - 1) || i + 1 <= 1 ? 1 : 0.5, fb = i + 1 <= 1 || (main && i + 1 === n - 1) ? 0 : i <= 1 ? 1 : 0.5;
        ex *= e; ey *= e; ez *= e;
        p[a] += ex * fa; p[a + 1] += ey * fa; p[a + 2] += ez * fa; p[b] -= ex * fb; p[b + 1] -= ey * fb; p[b + 2] -= ez * fb;
      }
      // raideur : le boyau ne se plie pas plus serré qu'un rayon de 15 cm (cordes sur 2 et 3 tronçons)
      for (let saut = 2; saut <= 3; saut++) { const m = (saut === 2 ? 1.85 : 2.52) * PAS_BOYAU, fin2 = main ? n - 1 - saut : n - saut;
        for (let i = 2; i < fin2; i++) { const a = i * 3, b = a + saut * 3; let ex = p[b] - p[a], ey = p[b + 1] - p[a + 1], ez = p[b + 2] - p[a + 2]; const l = Math.hypot(ex, ey, ez) || 1e-6;
          if (l < m) { const e = (l - m) / l * 0.4; p[a] += ex * e; p[a + 1] += ey * e; p[a + 2] += ez * e; p[b] -= ex * e; p[b + 1] -= ey * e; p[b + 2] -= ez * e; } } }
    }
    // sol, emprises des machines, parois
    const fin = main ? n - 1 : n;
    for (let i = 2; i < fin; i++) { const k = i * 3;
      if (p[k + 1] < 1.1) for (const S of this.solides) if (S.actif) this._sort(S, p, k);
      if (p[k + 2] < -2.5) p[k + 2] = -2.5; else if (p[k + 2] > 2.5) p[k + 2] = 2.5;
      const ys = this.sol(p[k], p[k + 2]) + r;
      if (p[k + 1] <= ys) { p[k + 1] = ys; q[k] += (p[k] - q[k]) * 0.55; q[k + 2] += (p[k + 2] - q[k + 2]) * 0.55; if (q[k + 1] < ys) q[k + 1] = ys; }   // frottement au sol
      const d = Math.abs(p[k] - q[k]) + Math.abs(p[k + 1] - q[k + 1]) + Math.abs(p[k + 2] - q[k + 2]); if (d > bouge) bouge = d;
    }
    if (!main && bouge < 0.0004) { if (++this.calme > 40) { this.dort = true; this.q.set(p); } } else this.calme = 0;
    return true;
  }

  // sort le point k de l'emprise S (boîte orientée) par sa face la plus proche
  _sort(S, p, k) {
    const e = S.inv.elements, x = p[k], z = p[k + 2], b = S.local, m = R_BOYAU + 0.01;
    const lx = e[0] * x + e[8] * z + e[12], lz = e[2] * x + e[10] * z + e[14];
    if (lx <= b.min.x - m || lx >= b.max.x + m || lz <= b.min.z - m || lz >= b.max.z + m) return;
    const d = [lx - (b.min.x - m), (b.max.x + m) - lx, lz - (b.min.z - m), (b.max.z + m) - lz]; let c = 0; for (let i = 1; i < 4; i++) if (d[i] < d[c]) c = i;
    const nx = c === 0 ? b.min.x - m : c === 1 ? b.max.x + m : lx, nz = c === 2 ? b.min.z - m : c === 3 ? b.max.z + m : lz;
    const w = S.repere.matrixWorld.elements;
    p[k] = w[0] * nx + w[8] * nz + w[12]; p[k + 2] = w[2] * nx + w[10] * nz + w[14];
  }

  _tube() {
    const P = this.p, np = this.n, p = this.axe, n = this.na, { COT, pos, nor } = this, r = R_BOYAU; let tx = 0, ty = 0, tz = 1, ux = 0, uy = 1, uz = 0;
    // axe lissé (Catmull-Rom au milieu de chaque tronçon) : le boyau s'arrondit au lieu de se plier en polygone
    for (let i = 0; i < np; i++) { const a = i * 3, o = i * 6; p[o] = P[a]; p[o + 1] = P[a + 1]; p[o + 2] = P[a + 2];
      if (i < np - 1) { const m = Math.max(0, i - 1) * 3, b = a + 3, c = Math.min(np - 1, i + 2) * 3; for (let q = 0; q < 3; q++) p[o + 3 + q] = (-P[m + q] + 9 * P[a + q] + 9 * P[b + q] - P[c + q]) / 16; } }
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3;
      tx = p[b] - p[a]; ty = p[b + 1] - p[a + 1]; tz = p[b + 2] - p[a + 2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      // repère transporté : u reste perpendiculaire à la tangente sans tourner brusquement
      let d = ux * tx + uy * ty + uz * tz; ux -= d * tx; uy -= d * ty; uz -= d * tz; let lu = Math.hypot(ux, uy, uz);
      if (lu < 1e-4) { ux = Math.abs(ty) < 0.9 ? 0 : 1; uy = Math.abs(ty) < 0.9 ? 1 : 0; uz = 0; d = ux * tx + uy * ty + uz * tz; ux -= d * tx; uy -= d * ty; uz -= d * tz; lu = Math.hypot(ux, uy, uz); }
      ux /= lu; uy /= lu; uz /= lu;
      const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux;
      for (let k = 0; k < COT; k++) { const an = k / COT * 6.283185, c = Math.cos(an), s = Math.sin(an), o = (i * COT + k) * 3, nx = ux * c + wx * s, ny = uy * c + wy * s, nz = uz * c + wz * s;
        nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz; pos[o] = p[i * 3] + nx * r; pos[o + 1] = p[i * 3 + 1] + ny * r; pos[o + 2] = p[i * 3 + 2] + nz * r; }
    }
    const A = this.maille.geometry.attributes; A.position.needsUpdate = true; A.normal.needsUpdate = true;
  }
}

// Ce que le jet ne doit pas toucher : le jeu le dit. Le câble a sa règle écrite ; pour une personne ou une machine
// électrique, aucune procédure du projet n'en parle, donc la remarque n'en cite pas.
const REMARQUES = {
  personne: 'Fermez l\'eau : on ne dirige jamais le jet vers une personne.',
  cable: 'Visez ailleurs : pas d\'eau sur le câble 600 V. Aucun contact avec l\'eau (PRO-OP-ITH-004, point 12).',
  machine: 'Visez ailleurs : ce compresseur est électrique, on ne l\'arrose pas.',
};

// ---------------------------------------------------------------------------------------------------------------------
export class Arrosage {
  constructor(ch, ctl, { camera, renderer, toast, mobile = false } = {}) {
    Object.assign(this, { ch, ctl, camera, renderer, toast, mobile });
    this.temps = 0; this.acc = 0; this.calme = 0; this.tenu = false; this.eau = false; this.pret = false;
    this.litres = 0;                      // eau versée depuis le début (L)
    this.impact = new THREE.Vector3(); this.buse = new THREE.Vector3(); this.main = new THREE.Vector3();
    this.tObjet = Infinity; this.sondeT = 0; this.enLecture = false; this.synchrone = false;
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._c = new THREE.Vector3(); this._d = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4();
  }

  async prepare() {
    const { ch, renderer, mobile } = this, S = ch.scene, t0 = performance.now();
    const tl = new THREE.TextureLoader(), ani = Math.min(mobile ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
    const tex = async (f, srgb) => { const t = await tl.loadAsync('textures/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = ani; return t; };
    const [cuttings, cuttingsN, cuttingsR, rocLave, rocLaveH] = await Promise.all([tex('cuttings_c.jpg', true), tex('cuttings_n.jpg'), tex('cuttings_r.jpg'), tex('roc_lave_c.jpg', true), tex('roc_lave_h.jpg')]);
    RELIEF.uRocLave.value = rocLave; RELIEF.uRocLaveH.value = rocLaveH;   // (v55) roc de fond mis à nu par le lavage (Poly Haven, CC0)
    // grille : cases de 2,5 cm (4 cm sur téléphone) ; l'eau quitte la zone par ses bouts en x, les parois ferment en z
    const pas = mobile ? 0.04 : 0.025, nx = Math.round((ZONE.x1 - ZONE.x0) / pas), nz = Math.round((ZONE.z1 - ZONE.z0) / pas);
    const sim = this.sim = new SimLavage({ nx, nz, pas, x0: ZONE.x0, z0: ZONE.z0, puitsX: true });
    S.updateMatrixWorld(true);
    this._rasteriseSol();
    this.empreintes = new Map(); this.fixes = new Uint8Array(nx * nz);
    const micro = this._cuitReliefFin();   // avant le sol dur : son relief moyen s'y ajoute
    this._majSol(); this._majObstacles();
    // le bourrelet du collet devient la couche de cuttings de départ
    const Bo = ch.bourrelet, ep = new Float32Array(nx * nz);
    if (Bo) { const V = Bo.sommets, T = Bo.triangles, b = sim.b, haut = new Float32Array(nx * nz).fill(-1);
      for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, bb = T[t + 1] * 3, c = T[t + 2] * 3;
        casesDuTriangle(sim, V[a], V[a + 2], V[bb], V[bb + 2], V[c], V[c + 2], (k, w0, w1, w2) => { const y = w0 * V[a + 1] + w1 * V[bb + 1] + w2 * V[c + 1]; if (y > haut[k]) haut[k] = y; }); }
      for (let k = 0; k < ep.length; k++) if (haut[k] > -1) ep[k] = Math.max(0, haut[k] - b[k]); }
    this.volumeDepart = sim.chargeCuttings(ep) * 1000;
    // affichage : couche par-dessus le sol du jeu, eau, jet
    this.couche = new CoucheLavage(THREE, sim, renderer, { textures: { cuttings, cuttingsN, cuttingsR }, recouvre: true, centres: true, tonCuttings: 0.95, decal: 0.0015, couvert: this.couvert,
      micro, microZone: true, simple: mobile, loin: mobile });
    this.groupe = new THREE.Group(); this.groupe.name = 'Arrosage'; this.groupe.userData.sansRelief = true;   // rien d'ici n'aplanit le sol
    this.groupe.add(this.couche.groupe);
    // (v67) tablette et téléphone : à plus de 9 m de la zone, la couche et l'eau sont dessinées avec un sommet sur deux
    // (scene.js, distance de rendu : paires près / loin)
    if (this.couche.solLoin) {
      const boite = new THREE.Box3(new THREE.Vector3(ZONE.x0, -0.3, ZONE.z0), new THREE.Vector3(ZONE.x1, 0.6, ZONE.z1)), C = this.couche;
      (ch.distFixes ||= []).push({ m: C.sol, boite, d: 9 }, { m: C.solLoin, boite, d: 9, loin: true }, { m: C.eau, boite, d: 9 }, { m: C.eauLoin, boite, d: 9, loin: true });
    }
    this.jet = new JetLance(THREE, { ondes: this.couche.uniforms.tOndes.value, sol: (x, z) => this.hauteur(x, z), gouttes: mobile ? 700 : 2600, brume: mobile ? 30 : 80, grains: mobile ? 200 : 500,
      debitGouttes: mobile ? 260 : 760, eclabousse: mobile ? 560 : 1300 });   // (v51) plus de gouttes
    this.groupe.add(this.jet.groupe);
    this.gerbe = new GerbeCuttings(THREE, { grains: mobile ? 300 : 700 }); this.groupe.add(this.gerbe.points);
    // (v53) éclats de roc rejetés par le forage, que le jet et le courant poussent ; ceux des tiges déjà forées sont au sol
    this.cailloux = new Cailloux(THREE, sim, { n: mobile ? 300 : 800, sol: (x, z) => this.hauteur(x, z), rayonJet: R_JET });
    this.groupe.add(this.cailloux.mesh);
    this.cailloux.ejecte(TROU.x, TROU.z, 2.0, TROU.r, 0, true);
    S.add(this.groupe);
    RELIEF.uLavEtat.value = this.couche.tEtat; RELIEF.uLavZone.value.set(sim.x0, sim.z0, 1 / (nx * pas), 1 / (nz * pas)); RELIEF.uLavTexel.value.set(1 / nx, 1 / nz);
    this._poseBoyau();
    this._sondeInit();
    this._prepareSalete();
    this._interface();
    this.pret = true; this.prepMs = Math.round(performance.now() - t0);
  }

  // ---------- sol dur : le maillage du sol du jeu, case par case ----------
  // Chaque case garde le triangle du sol qui passe sous son centre (3 sommets, 2 poids) : sa hauteur est celle du
  // maillage plus le dénivelé lu aux trois sommets, exactement comme le vertex shader de sol.js.
  _rasteriseSol() {
    const sim = this.sim, n = sim.nx * sim.nz;
    const yb = this.yb = new Float32Array(n).fill(-9), tri = this.tri = new Int32Array(n * 3).fill(-1), pw = this.pw = new Float32Array(n * 2);
    const sx = [], sz = []; this.mailleSol = [];
    this.ch.scene.traverse(o => {
      if (!o.isMesh || o.material?.customProgramCacheKey?.() !== 'sol0') return;
      this.mailleSol.push(o);
      const p = o.geometry.attributes.position, idx = o.geometry.index, M = o.matrixWorld, W = positionsPar(p, M), id = new Int32Array(p.count).fill(-1);
      const nt = idx ? idx.count : p.count;
      for (let t = 0; t < nt; t += 3) {
        const ia = idx ? idx.getX(t) : t, ib = idx ? idx.getX(t + 1) : t + 1, ic = idx ? idx.getX(t + 2) : t + 2, a = ia * 3, b = ib * 3, c = ic * 3;
        if (Math.max(W[a], W[b], W[c]) < ZONE.x0 || Math.min(W[a], W[b], W[c]) > ZONE.x1 || Math.max(W[a + 2], W[b + 2], W[c + 2]) < ZONE.z0 || Math.min(W[a + 2], W[b + 2], W[c + 2]) > ZONE.z1) continue;
        casesDuTriangle(sim, W[a], W[a + 2], W[b], W[b + 2], W[c], W[c + 2], (k, w0, w1, w2) => {
          const y = w0 * W[a + 1] + w1 * W[b + 1] + w2 * W[c + 1]; if (y <= yb[k]) return;
          for (const q of [ia, ib, ic]) if (id[q] < 0) { id[q] = sx.length; sx.push(W[q * 3]); sz.push(W[q * 3 + 2]); }
          yb[k] = y; tri[k * 3] = id[ia]; tri[k * 3 + 1] = id[ib]; tri[k * 3 + 2] = id[ic]; pw[k * 2] = w0; pw[k * 2 + 1] = w1;
        });
      }
    });
    this.sx = Float32Array.from(sx); this.sz = Float32Array.from(sz); this.rel = new Float32Array(sx.length);
    // cases sans sol (bouche des trous, hors du maillage) : fermées, à la hauteur du sol voisin
    this.sansSol = new Uint8Array(n);
    for (let k = 0; k < n; k++) if (tri[k * 3] < 0) { this.sansSol[k] = 1; yb[k] = Y_BASE; }
    for (let j = 0; j < sim.nz; j++) for (let i = 0; i < sim.nx; i++) if (Math.hypot(sim.x(i) - TROU.x, sim.z(j) - TROU.z) < TROU.r) this.sansSol[j * sim.nx + i] = 1;
  }

  // (v50) Relief fin du sol (éclats, grain, fissures peints par le shader de sol.js), cuit une fois vu de dessus dans une
  // texture qui couvre la zone : l'eau mince ne remplit que les creux et file entre les éclats que l'on voit.
  _cuitReliefFin() {
    const { renderer: r, mobile } = this, L = ZONE.x1 - ZONE.x0, P = ZONE.z1 - ZONE.z0, max = Math.min(4096, r.capabilities.maxTextureSize);
    const mpp = Math.max(mobile ? 0.008 : 0.004, L / max), W = Math.round(L / mpp), H = Math.round(P / mpp), t0 = performance.now();
    const cible = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, depthBuffer: true, colorSpace: THREE.NoColorSpace });
    const mat = materiauReliefFin(MICRO, mpp), sc = new THREE.Scene();
    for (const o of this.mailleSol) { const m = new THREE.Mesh(o.geometry, mat); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); m.matrixWorld.copy(o.matrixWorld); m.frustumCulled = false; sc.add(m); }
    const cam = new THREE.OrthographicCamera(-L / 2, L / 2, P / 2, -P / 2, 0.1, 20); cam.up.set(0, 0, -1); cam.position.set(ZONE.x0 + L / 2, 10, ZONE.z0 + P / 2); cam.lookAt(ZONE.x0 + L / 2, 0, ZONE.z0 + P / 2); cam.updateMatrixWorld(true);
    const rt = r.getRenderTarget(), coul = r.getClearColor(new THREE.Color()).getHex(), alpha = r.getClearAlpha(), auto = r.autoClear, tm = r.toneMapping;
    r.toneMapping = THREE.NoToneMapping; r.autoClear = true; r.setRenderTarget(cible); r.setClearColor(new THREE.Color(-MICRO.h0 / MICRO.etendue, 0.5, 0.5), 1); r.clear(); r.render(sc, cam);
    r.setRenderTarget(rt); r.setClearColor(coul, alpha); r.autoClear = auto; r.toneMapping = tm;
    for (const m of [...sc.children]) sc.remove(m); mat.dispose();
    this.cibleFin = cible; this.finTaille = [W, H];
    // (v55) le relief fin compte aussi pour l'écoulement : moyenne par case de la simulation, ajoutée au sol dur. L'eau
    // file alors dans les fissures et les creux du roc que l'on voit, au lieu de couler sur un sol lissé.
    const px = new Uint8Array(W * H * 4), sim = this.sim, nx = sim.nx, n = nx * sim.nz, som = new Float32Array(n), nb = new Uint16Array(n);
    r.readRenderTargetPixels(cible, 0, 0, W, H, px);
    for (let row = 0; row < H; row++) {
      const z = ZONE.z1 - (row + 0.5) * mpp, j = sim.j(z); if (j < 0 || j >= sim.nz) continue;
      for (let col = 0; col < W; col++) { const i = sim.i(ZONE.x0 + (col + 0.5) * mpp); if (i < 0 || i >= nx) continue; const k = j * nx + i; som[k] += px[(row * W + col) * 4]; nb[k]++; }
    }
    const fin = this.relFin = new Float32Array(n);
    for (let k = 0; k < n; k++) fin[k] = nb[k] ? som[k] / nb[k] / 255 * MICRO.etendue + MICRO.h0 : 0;
    this.finMs = Math.round(performance.now() - t0);
    return cible.texture;
  }

  // Dénivelé du sol (carte de sol.js, refaite quand un objet bouge) reporté sur le sol dur de la simulation.
  _majSol() {
    // (v67) rien à refaire tant que la carte du dénivelé n'a pas changé (scene.js, majReliefSol)
    const version = this.ch.reliefVersion;
    if (version !== undefined && version === this.vuRelief) return false;
    this.vuRelief = version;
    const { sim, yb, tri, pw, rel, sx, sz } = this, b = sim.b, n = b.length; let change = false;
    for (let i = 0; i < rel.length; i++) rel[i] = hauteurSol(sx[i], sz[i]);
    for (let k = 0; k < n; k++) {
      const a = tri[k * 3]; let h = yb[k];
      if (a >= 0) { const w0 = pw[k * 2], w1 = pw[k * 2 + 1]; h += w0 * rel[a] + w1 * rel[tri[k * 3 + 1]] + (1 - w0 - w1) * rel[tri[k * 3 + 2]] + (this.relFin ? this.relFin[k] : 0); }
      else h += hauteurSol(sim.x(k % sim.nx), sim.z((k / sim.nx) | 0));
      if (Math.abs(h - b[k]) > 0.0002) { b[k] = h; change = true; }
    }
    return change;
  }

  // Obstacles : tout ce qui est posé au sol (à moins de 7,5 cm du sol dur) barre le passage de l'eau et du gravier.
  // L'empreinte de chaque maillage est gardée tant qu'il n'a pas bougé. Boyaux et câbles ne comptent pas (l'eau passe
  // dessous) : on note seulement la hauteur de leur dessus, pour ne pas dessiner la couche qu'ils cachent.
  _majObstacles() {
    const { sim, ch } = this, b = sim.b, n = b.length, bb = new THREE.Box3(), v = new THREE.Vector3(), vus = new Set(), cache = this.empreintes;
    const souple = /boyau|cable|câble|whip|longe|chaine|chaîne/i, m4 = new THREE.Matrix4(), coins = new Float32Array(24);
    // (v67) pose comparée nombre à nombre (plus de clé en texte à chaque maillage) ; si aucune empreinte n'a été
    // refaite et que les mêmes objets sont là, les obstacles n'ont pas changé : rien à reporter dans la simulation
    const memePose = (e, o) => { const P = e.pose, E = o.matrixWorld.elements; if (!P) return false; for (let q = 0; q < 16; q++) if (P[q] !== E[q]) return false; return true; };
    let modifie = !this.obstaclesFaits;
    const parcours = (o, visible, mou) => {
      if (o.userData.sansRelief || o === this.groupe) return;
      visible = visible && o.visible; mou = mou || souple.test(o.name);
      if (visible && !mou && o.isInstancedMesh && o.geometry?.attributes?.position) {
        // patins des chenilles et autres pièces répétées : la face du dessous de chaque exemplaire posé au sol
        const geo = o.geometry; if (!geo.boundingBox) geo.computeBoundingBox(); const g = geo.boundingBox;
        vus.add(o); const cle = o.count + '|' + o.instanceMatrix.version; let e = cache.get(o);
        if (!e || e.cle !== cle || !memePose(e, o)) {
          const cases = new Set(); modifie = true;
          for (let n = 0; n < o.count; n++) {
            o.getMatrixAt(n, m4); m4.premultiply(o.matrixWorld);
            for (let q = 0; q < 8; q++) { v.set(q & 1 ? g.max.x : g.min.x, q & 2 ? g.max.y : g.min.y, q & 4 ? g.max.z : g.min.z).applyMatrix4(m4); coins[q * 3] = v.x; coins[q * 3 + 1] = v.y; coins[q * 3 + 2] = v.z; }
            const ordre = [0, 1, 2, 3, 4, 5, 6, 7].sort((a, b2) => coins[a * 3 + 1] - coins[b2 * 3 + 1]).slice(0, 4);   // les 4 coins du dessous
            if (coins[ordre[0] * 3 + 1] > 0.14) continue;
            const cx = ordre.reduce((s, q) => s + coins[q * 3], 0) / 4, cz = ordre.reduce((s, q) => s + coins[q * 3 + 2], 0) / 4;
            ordre.sort((a, b2) => Math.atan2(coins[a * 3 + 2] - cz, coins[a * 3] - cx) - Math.atan2(coins[b2 * 3 + 2] - cz, coins[b2 * 3] - cx));
            for (const [i0, i1, i2] of [[0, 1, 2], [0, 2, 3]]) { const a = ordre[i0] * 3, bq = ordre[i1] * 3, c = ordre[i2] * 3;
              casesDuTriangle(sim, coins[a], coins[a + 2], coins[bq], coins[bq + 2], coins[c], coins[c + 2], (k, w0, w1, w2) => { const y = w0 * coins[a + 1] + w1 * coins[bq + 1] + w2 * coins[c + 1] - b[k]; if (y < SEUIL_OBSTACLE && y > -0.04) cases.add(k); }); }
          }
          e = { cle, pose: Float64Array.from(o.matrixWorld.elements), cases: Int32Array.from(cases) }; cache.set(o, e);
        }
      } else if (visible && !mou && o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o.geometry?.attributes?.position && o.material?.customProgramCacheKey?.()?.startsWith?.('sol') !== true) {
        const geo = o.geometry; if (!geo.boundingBox) geo.computeBoundingBox(); bb.copy(geo.boundingBox).applyMatrix4(o.matrixWorld);
        if (bb.min.y < 0.14 && bb.max.y > -0.05 && bb.max.x > ZONE.x0 && bb.min.x < ZONE.x1 && bb.max.z > ZONE.z0 && bb.min.z < ZONE.z1) {
          vus.add(o); let e = cache.get(o);
          if (!e || !memePose(e, o)) {
            const p = geo.attributes.position, I = geo.index ? geo.index.array : null, W = ch.positionsMonde(o), cases = new Set(); modifie = true;
            const nt = I ? I.length : p.count;
            for (let t = 0; t < nt; t += 3) {
              const a = (I ? I[t] : t) * 3, bq = (I ? I[t + 1] : t + 1) * 3, c = (I ? I[t + 2] : t + 2) * 3;
              if (W[a + 1] > 0.14 && W[bq + 1] > 0.14 && W[c + 1] > 0.14) continue;
              casesDuTriangle(sim, W[a], W[a + 2], W[bq], W[bq + 2], W[c], W[c + 2], (k, w0, w1, w2) => { const y = w0 * W[a + 1] + w1 * W[bq + 1] + w2 * W[c + 1] - b[k]; if (y < SEUIL_OBSTACLE && y > -0.04) cases.add(k); });
            }
            e = { pose: Float64Array.from(o.matrixWorld.elements), cases: Int32Array.from(cases) }; cache.set(o, e);
          }
        }
      }
      else if (visible && mou && o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o.geometry?.attributes?.position) {
        // boyau ou câble posé au sol : l'eau et le gravier passent, mais ce qui est sous lui n'est pas dessiné
        // (on garde la hauteur de son dessus : une couche plus épaisse que lui le recouvre et se voit)
        const geo = o.geometry; if (!geo.boundingBox) geo.computeBoundingBox(); bb.copy(geo.boundingBox).applyMatrix4(o.matrixWorld);
        if (bb.min.y < 0.2 && bb.max.y > -0.05 && bb.max.x > ZONE.x0 && bb.min.x < ZONE.x1 && bb.max.z > ZONE.z0 && bb.min.z < ZONE.z1) {
          vus.add(o); const p = geo.attributes.position, cle = p.version + '|' + p.count; let e = cache.get(o);
          if (!e || e.cle !== cle || !memePose(e, o)) {
            const I = geo.index ? geo.index.array : null, W = ch.positionsMonde(o), dessus = new Map(); modifie = true;
            const nt = I ? I.length : p.count;
            for (let t = 0; t < nt; t += 3) {
              const a = (I ? I[t] : t) * 3, bq = (I ? I[t + 1] : t + 1) * 3, c = (I ? I[t + 2] : t + 2) * 3;
              if (W[a + 1] > 0.5 && W[bq + 1] > 0.5 && W[c + 1] > 0.5) continue;
              casesDuTriangle(sim, W[a], W[a + 2], W[bq], W[bq + 2], W[c], W[c + 2], (k, w0, w1, w2) => { const y = w0 * W[a + 1] + w1 * W[bq + 1] + w2 * W[c + 1] - b[k]; if (y > (dessus.get(k) ?? -1)) dessus.set(k, y); });
            }
            e = { cle, pose: Float64Array.from(o.matrixWorld.elements), cases: new Int32Array(0), dessus: [...dessus.entries()].filter(([, y]) => y < 0.13) }; cache.set(o, e);   // posé au sol seulement (un boyau qui monte ne cache rien)
          }
        }
      }
      for (const c of o.children) parcours(c, visible, mou);
    };
    parcours(ch.scene, true, false);
    for (const o of cache.keys()) if (!vus.has(o)) { cache.delete(o); modifie = true; }
    if (!modifie) return false;
    this.obstaclesFaits = true;
    const m = new Uint8Array(n); m.set(this.sansSol);
    const couv = new Float32Array(n);
    for (const o of vus) { const e = cache.get(o); for (const k of e.cases) m[k] = 1; if (e.dessus) for (const [k, y] of e.dessus) if (y > couv[k]) couv[k] = y; }
    let change = false; for (let k = 0; k < n; k++) if (m[k] !== this.fixes[k]) { change = true; break; }
    if (change) { this.fixes.set(m); sim.definisObstacles(m); }
    // un objet souple enfoncé dans un bas du relief : seul son dessus compte, jamais moins que quelques centimètres
    if (!this.couvert) this.couvert = new Float32Array(n);
    for (let k = 0; k < n; k++) { const c = couv[k] > 0 ? Math.max(couv[k], 0.02) : 0; if (Math.abs(c - this.couvert[k]) > 0.002) { change = true; } this.couvert[k] = c; }
    if (this.couche) this.couche.couvert = this.couvert;
    return change;
  }

  /** Un objet a bougé ou le dénivelé a été refait (main.js, avec les ombres) : sol dur et obstacles à jour. */
  solChange() {
    if (!this.pret) return;
    const t0 = performance.now();
    const a = this._majSol(), b = this._majObstacles();
    if (a || b) { this.couche.maj(this.temps, true); this._apport = true; }
    this.fantomes = null;
    this.solMs = Math.round(performance.now() - t0);
  }

  // hauteur du dessus du sol (cuttings compris) en (x, z)
  hauteur(x, z) {
    const s = this.sim;
    if (s && x > ZONE.x0 + s.pas && x < ZONE.x1 - s.pas && z > ZONE.z0 + s.pas && z < ZONE.z1 - s.pas) return s.hauteur(x, z);
    return hauteurSol(x, z) + Y_BASE;
  }

  // ---------- saleté lavable de la foreuse (v47) ----------
  // Tous les maillages au matériau usé (shader d'usure commun avec pieces-3d) lisent le volume de saleté à leur place
  // dans le repère de la machine ; les cases que traversent les pièces de la Cubex portent son volume de saleté (bilan).
  _prepareSalete() {
    const { ch, mobile } = this, t0 = performance.now();
    const S = this.salete = new Salete({ boite: BOITE_SALETE, pas: mobile ? 0.08 : 0.05 });
    const boite = new THREE.Box3(new THREE.Vector3(S.x0, S.y0, S.z0), new THREE.Vector3(S.x0 + S.nx * S.pas, S.y0 + S.ny * S.pas, S.z0 + S.nz * S.pas));
    // repère de la machine : l'enveloppe de la Cubex (amenagement.js), à l'identité tant qu'on ne l'a pas déplacée
    this.cubexRacine = ch.equipements?.find(e => e.id === 'cubex')?.racine || null;
    this._salInv = new THREE.Matrix4(); this._majRepereSalete();
    const m4 = new THREE.Matrix4(), bb = new THREE.Box3(); let maillages = 0;
    const surfaces = (o, M, tenace) => {
      const geo = o.geometry; if (!geo.boundingBox) geo.computeBoundingBox();
      M.premultiply(this._salInv);
      if (!bb.copy(geo.boundingBox).applyMatrix4(M).intersectsBox(boite)) return;
      const W = positionsPar(geo.attributes.position, M);   // (v72) mêmes nombres, sans un appel par sommet
      S.occupe(W, geo.index ? geo.index.array : null, tenace); maillages++;
    };
    const parcours = (o, visible, cubex) => {
      visible = visible && o.visible; cubex = cubex || o === this.cubexRacine || /^Cubex_/.test(o.name);
      if (o.isMesh && o.geometry?.attributes?.position) {
        const mats = [].concat(o.material).filter(m => m?.userData?.usee);
        for (const m of mats) if (!m.defines?.USURE_SALETE) { m.defines = { ...m.defines, USURE_SALETE: '' }; m.needsUpdate = true; }
        if (mats.length && visible && cubex && !o.isSkinnedMesh) {
          // chenilles et train de roulement (frottement = 1 dans usure.js) : boue tenace, le jet n'en enlève qu'une petite part
          const tenace = mats.every(m => (m.userData.fin?.usure?.v?.[2] ?? 0) > 0.5);
          if (o.isInstancedMesh) for (let n = 0; n < o.count; n++) { o.getMatrixAt(n, m4); surfaces(o, m4.premultiply(o.matrixWorld), tenace); }
          else surfaces(o, m4.copy(o.matrixWorld), tenace);
        }
      }
      for (const c of o.children) parcours(c, visible, cubex);
    };
    parcours(ch.scene, true, false);
    // le trou en cours a déjà donné sa couronne : la foreuse en porte les éclaboussures (sèches)
    S.depose(TROU.x, TROU.z, Y_BASE, DEPART_FORE, Infinity, false); S.sale = null;
    const tex = this.salTex = new THREE.Data3DTexture(S.d, S.nx, S.ny, S.nz);
    tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true;
    SALETE_UNIFORMS.uSalete.value = tex; SALETE_UNIFORMS.uSalMin.value.set(S.x0, S.y0, S.z0);
    SALETE_UNIFORMS.uSalInv.value.set(1 / (S.nx * S.pas), 1 / (S.ny * S.pas), 1 / (S.nz * S.pas)); SALETE_UNIFORMS.uSalTrou.value.set(TROU.x, Y_BASE + 0.05, TROU.z, 1);
    this.saleteDepart = S.volume().total * 1000;     // litres
    this.salPool = 0; this.salMetres = 0; this.salRince = 0; this.salT = 0; this.salN = 0;
    this._copieB = new THREE.Box3(); this._copieP = new THREE.Vector3();
    this.saleteMs = Math.round(performance.now() - t0); this.saleteMaillages = maillages;
  }
  // monde → repère de la machine : le volume de saleté suit la Cubex quand on la déplace (aménagement du chantier)
  _majRepereSalete() {
    const R = this.cubexRacine; this.cubexLa = !R || R.visible;
    if (R) this._salInv.copy(R.matrixWorld).invert(); else this._salInv.identity();
    SALETE_UNIFORMS.uSalMonde.value.copy(this._salInv);
  }
  // les cases modifiées partent seules à la carte graphique (une boîte du volume, pas toute la texture)
  _envoieSalete() {
    const S = this.salete, B = S.sale; if (!B) return;
    this._copieB.min.set(B[0], B[1], B[2]); this._copieB.max.set(B[3] + 1, B[4] + 1, B[5] + 1); this._copieP.set(B[0], B[1], B[2]);
    this.renderer.copyTextureToTexture3D(this.salTex, this.salTex, this._copieB, this._copieP);
    S.sale = null;
  }
  /** Inventaire complet (litres) : cuttings au sol + saleté portée par la foreuse. ecart doit rester nul. */
  bilanTotal() {
    const B = this.sim.bilan(), M = this.salete.volume(), machine = M.total * 1000, attente = (this.salPool + this.salRince) * 1000;
    const attendu = this.volumeDepart + this.saleteDepart + (this.litresFores || 0), total = B.total + machine + attente;
    return { sol: B.total, machine, fond: M.fond * 1000, frais: M.frais * 1000, attente, total, attendu, ecart: total - attendu };
  }

  // ---------- boyau d'arrosage et lance ----------
  _poseBoyau() {
    const ch = this.ch, g = this.groupe;
    const galva = new THREE.MeshStandardMaterial({ color: 0x9a9d98, metalness: 0.75, roughness: 0.45 }), laiton = new THREE.MeshStandardMaterial({ color: 0xa8873e, metalness: 0.85, roughness: 0.35 });
    const jaune = new THREE.MeshStandardMaterial({ color: 0xd9a51c, roughness: 0.55 });
    const cyl = (r, l, m, parent, z, r2 = r) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, l, 16), m); c.rotation.x = Math.PI / 2; c.position.z = z; c.castShadow = false; c.receiveShadow = true; parent.add(c); return c; };
    // piquage sur le réseau d'eau de la mine, à côté de celui de la foreuse : mamelon scellé dans le roc, vanne à bille 1 po
    const [x, y, z] = PRISE, prise = new THREE.Group(); prise.name = 'Piquage_Arrosage'; prise.position.set(x, y, 0);
    cyl(0.0167, 0.62, galva, prise, z - 0.05 - 0.31);
    const corps = new THREE.Mesh(new THREE.SphereGeometry(0.026, 18, 12), laiton); corps.scale.set(1, 1, 1.25); corps.position.z = z - 0.035; prise.add(corps);
    for (const d of [-0.065, -0.005]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 6), laiton); h.rotation.x = Math.PI / 2; h.position.z = z + d; prise.add(h); }
    const tige = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.03, 8), galva); tige.position.set(0, 0.035, z - 0.035); prise.add(tige);
    const poignee = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.11), jaune); poignee.position.set(0, 0.05, z - 0.035 + 0.045); prise.add(poignee);
    cyl(0.0135, 0.05, galva, prise, z + 0.025);   // embout cannelé où le boyau est serré
    g.add(prise);
    // boyau : même caoutchouc que le boyau d'eau de la foreuse
    let mat = null; ch.scene.traverse(o => { if (!mat && o.isMesh && /BOYAU_D_EAU/.test(o.name)) mat = o.material; });
    mat = mat ? mat.clone() : new THREE.MeshStandardMaterial({ color: 0x1a1b1c, roughness: 0.8 });
    this.boyau = new Boyau({ ancre: new THREE.Vector3(x, y, z + 0.03), sol: (px, pz) => this.hauteur(px, pz), solides: ch.solides, materiau: mat });
    g.add(this.boyau.maille);
    // lance : vanne à bille et tube galvanisé de 30 cm (axe −z, origine dans la main)
    const lance = this.lance = new THREE.Group(); lance.name = 'Lance_Arrosage';
    cyl(0.0135, 0.07, galva, lance, 0.035);
    const cv = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 10), laiton); cv.scale.set(1, 1, 1.3); cv.position.z = -0.03; lance.add(cv);
    const lev = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.1), jaune); lev.position.set(0, 0.034, -0.03); lance.add(lev); this.levier = lev;
    cyl(0.0105, 0.3, galva, lance, -0.21);
    cyl(0.013, 0.03, laiton, lance, -0.37, 0.008);   // buse
    lance.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
    g.add(lance);
    this._lanceAuSol();
  }

  // lance posée : au bout du boyau, dans son axe, couchée sur le sol
  _lanceAuSol() {
    const B = this.boyau, p = B.bout(this._a), d = B.sens(this._b); d.y = Math.min(d.y, 0); if (d.lengthSq() < 1e-6) d.set(1, 0, 0); d.normalize();
    this.lance.position.copy(p).addScaledVector(d, 0.07); this.lance.position.y = Math.max(this.lance.position.y, this.hauteur(this.lance.position.x, this.lance.position.z) + 0.026);
    this.lance.quaternion.setFromUnitVectors(this._c.set(0, 0, -1), d);
    this.levier.rotation.y = Math.PI / 2;   // vanne fermée : poignée en travers
  }

  prend() {
    if (!this.pret || this.tenu) return false;
    this.tenu = true; this._allait = null; this.boyau.reveille(); document.body.classList.add('arrosage'); this._majInterface();
    if (!this._dit) { this._dit = true; this.toast?.('Entre chaque tige, le foreur arrose : il nettoie la foreuse et chasse les cuttings du collet.', 5600); }
    return true;
  }
  pose() {
    if (!this.tenu) return;
    this.ouvreEau(false); this.tenu = false; this.boyau.reveille(); document.body.classList.remove('arrosage'); this._majInterface();
  }
  ouvreEau(oui) {
    oui = !!oui && this.tenu; if (oui === this.eau) return;
    this.eau = oui; this.levier.rotation.y = oui ? 0 : Math.PI / 2;
    this._majInterface();
  }

  // ---------- visée : premier obstacle sur le rayon du centre de l'écran ----------
  // Les objets sont lus dans une image d'un seul pixel rendue en profondeur (le sol, lui, est suivi par le calcul).
  _sondeInit() {
    this.cible = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, depthBuffer: true });
    this.matProf = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    this.octets = new Uint8Array(4); this._coul = new THREE.Color(); this._taille = new THREE.Vector2();
    this.caches = [this.groupe, ...this.mailleSol];
    this.ch.scene.traverse(o => { if (o.name === 'Eclats_3D' || o.name === 'Sol_Eclats' || o.name === 'Sol_Collets') this.caches.push(o); });
  }
  _sonde() {
    if (this.enLecture) return;
    const r = this.renderer, cam = this.camera, S = this.ch.scene, T = r.getSize(this._taille);
    if (!this.fantomes) { this.fantomes = []; S.traverse(o => { const m = o.material; if (o.isMesh && m && !Array.isArray(m) && (m.visible === false || (m.transparent && m.opacity < 0.05))) this.fantomes.push(o); }); }
    const caches = [...this.caches, ...this.fantomes], etat = caches.map(o => o.visible);
    for (const o of caches) o.visible = false;
    const om = S.overrideMaterial, fond = S.background, nu = r.shadowMap.needsUpdate, rt = r.getRenderTarget(), coul = r.getClearColor(this._coul).getHex(), alpha = r.getClearAlpha();
    cam.setViewOffset(T.x, T.y, T.x / 2 - 0.5, T.y / 2 - 0.5, 1, 1);
    S.overrideMaterial = this.matProf; S.background = null; r.shadowMap.needsUpdate = false;
    r.setRenderTarget(this.cible); r.setClearColor(0xffffff, 1); r.clear(); r.render(S, cam);
    r.setRenderTarget(rt); r.setClearColor(coul, alpha); S.overrideMaterial = om; S.background = fond; r.shadowMap.needsUpdate = nu;
    cam.clearViewOffset();
    caches.forEach((o, i) => { o.visible = etat[i]; });
    const lit = () => {
      const o = this.octets, d = o[0] / 256 + o[1] / 65536 + o[2] / 16777216 + o[3] / (255 * 16777216), n = cam.near, f = cam.far;
      this.tObjet = d >= 0.999999 ? Infinity : (n * f) / (f - (f - n) * d);
    };
    if (this.synchrone || !r.readRenderTargetPixelsAsync) { r.readRenderTargetPixels(this.cible, 0, 0, 1, 1, this.octets); lit(); }
    else { this.enLecture = true; r.readRenderTargetPixelsAsync(this.cible, 0, 0, 1, 1, this.octets).then(lit).catch(() => {}).finally(() => { this.enLecture = false; }); }
  }
  // distance au sol le long du rayon (origine o, direction d) : marche par pas de 6 cm puis dichotomie
  _touchSol(o, d, tmax) {
    let t0 = 0;
    for (let t = 0.06; t <= tmax; t += 0.06) {
      if (o.y + d.y * t - this.hauteur(o.x + d.x * t, o.z + d.z * t) <= 0) { let a = t0, b = t; for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (o.y + d.y * m - this.hauteur(o.x + d.x * m, o.z + d.z * m) <= 0) b = m; else a = m; } return (a + b) / 2; }
      t0 = t;
    }
    return Infinity;
  }

  // ---------- à chaque image ----------
  maj(dt, visite) { if (this.pret && !this.fige) this._maj(dt, visite); }
  _maj(dt, visite) {
    this.temps += dt;
    const { sim, camera: cam, boyau } = this;
    if (this.tenu && !visite) this.pose();   // on quitte la visite libre : le boyau reste là, vanne fermée
    let bouge = false;
    if (this.tenu) {
      // le boyau retient le visiteur au bout de sa longueur
      const A = boyau.ancre, ddx = cam.position.x - A.x, ddz = cam.position.z - A.z, dist = Math.hypot(ddx, ddz), max = L_BOYAU - 1.6;
      if (dist > max) {
        // ramené à bout de boyau, sauf si une machine s'y trouve (il se retrouvait dedans) : il revient où le boyau allait encore
        const x = A.x + ddx * max / dist, z = A.z + ddz * max / dist, libre = !this.ch.solides.some(b => b.touche(x, z, 0.2)), P = this._allait;
        if (libre || P) { cam.position.x = libre ? x : P.x; cam.position.z = libre ? z : P.z; }
        if (this.temps - (this._tendu || -9) > 6) { this._tendu = this.temps; this.toast?.('Le boyau d\'arrosage est tendu : il ne va pas plus loin.', 2600); }
      }
      (this._allait ||= new THREE.Vector3()).copy(cam.position);
      cam.updateMatrixWorld();
      const o = cam.getWorldPosition(this._a), d = cam.getWorldDirection(this._b);
      // premier obstacle sur le rayon : sol (calcul) ou objet (profondeur lue au centre de l'écran, une image plus tôt)
      if (this.eau && (this.synchrone ? (this._ns = (this._ns || 0) + 1) % 30 === 1 : (this.sondeT += dt) > (this.mobile ? 0.25 : 0.12))) { this.sondeT = 0; this._sonde(); }
      const tS = this._touchSol(o, d, PORTEE), tO = this.eau ? this.tObjet : Infinity, t = Math.min(tS, tO, PORTEE), surObjet = tO < tS && tO < PORTEE;
      this.impact.copy(o).addScaledVector(d, t);
      if (t >= PORTEE) this.impact.y = Math.max(this.hauteur(this.impact.x, this.impact.z), this.impact.y - 2.2);   // trop loin : le jet retombe
      // la main : en bas à droite du regard ; la lance pointe vers l'impact
      const droite = this._c.set(1, 0, 0).applyQuaternion(cam.quaternion);
      this.main.copy(o).addScaledVector(droite, 0.2).addScaledVector(d, 0.34); this.main.y -= 0.36;
      const visee = this._c.copy(this.impact).sub(this.main); const dh = Math.hypot(visee.x, visee.z), d3 = visee.length() || 1; visee.multiplyScalar(1 / d3);
      this.lance.position.copy(this.main); this.lance.quaternion.setFromUnitVectors(this._b.set(0, 0, -1), visee);
      this.buse.copy(this.main).addScaledVector(visee, 0.385);
      this._surObjet = surObjet; this._portee = t < PORTEE;
      if (this.eau) this.litres += DEBIT * dt * 1000;
      // le bout du boyau suit la main
      const bout = this._a.copy(this.main).addScaledVector(visee, -0.07);
      let n = 0; this.accB = (this.accB || 0) + dt; while (this.accB >= DT && n < 3) { boyau.avance(DT, bout); this.accB -= DT; n++; } if (this.accB > DT) this.accB = 0;
      bouge = true;
    } else if (!boyau.dort) {
      let n = 0; this.accB = (this.accB || 0) + dt; while (this.accB >= DT && n < 3) { boyau.avance(DT, null); this.accB -= DT; n++; } if (this.accB > DT) this.accB = 0;
      this._lanceAuSol(); bouge = true;
    }
    if (bouge) boyau._tube();
    // (v50) le jet : l'eau quitte la buse vers le point visé et n'arrive qu'après son temps de vol (rendu-jet.js). C'est
    // là où elle arrive, et quand elle arrive, que le sol reçoit l'eau et que la foreuse se lave.
    const J = sim.jet; J.actif = false;
    const C = this.jet.maj(dt, this.temps, this.buse, this.impact, this.tenu && this.eau, !!this._surObjet, this._portee !== false);
    if (C.actif) {
      const dansZone = C.x > ZONE.x0 && C.x < ZONE.x1 && C.z > ZONE.z0 && C.z < ZONE.z1;
      // la foreuse se lave là où le jet frappe (et un peu au ras du sol, par les éclaboussures) : la saleté arrachée
      // attend dans salRince de tomber au sol avec l'eau
      if (C.portee && this.cubexLa) { const q = this._d.set(C.x, C.y, C.z).applyMatrix4(this._salInv); this.salRince += this.salete.lave(q.x, q.y, q.z, dt, C.objet ? 1 : 0.6, C.objet); }
      if (!C.objet && dansZone && C.portee) { J.actif = true; J.x = C.x; J.z = C.z; J.dx = C.dx; J.dz = C.dz; J.pousse = C.pousse; J.debit = DEBIT; J.rayon = R_JET;
        if (this.salRince > 0 && sim.ajoute(J.x, J.z, 0, this.salRince, R_JET, 0.6)) this.salRince = 0; }
      else if (dansZone) { if (sim.ajoute(C.x, C.z, DEBIT * dt, this.salRince, 0.06, 1.2)) this.salRince = 0; this._apport = true; }   // l'eau ruisselle de l'objet jusqu'au sol, au plus près, avec la saleté
    }
    this.couche.jet(C.x, C.z, J.actif ? 1 : 0);
    if (C.actif && C.objet && C.portee) this._surveille(C.x, C.y, C.z);
    this._egoutte(dt, C);
    // point frappé sur la foreuse, pour le shader (eau blanche en étoile, rideau qui tombe) : il s'éteint vite après le jet
    { const UJ = SALETE_UNIFORMS.uSalJet.value;
      if (C.actif && C.objet && C.portee && this.cubexLa) { const q = this._d.set(C.x, C.y, C.z).applyMatrix4(this._salInv); UJ.set(q.x, q.y, q.z, Math.min(1, UJ.w + dt * 8)); }
      else UJ.w = Math.max(0, UJ.w - dt * 5); }
    // simulation à pas fixe (au plus 3 pas par image). Quand plus rien ne coule (nappe au repos), le calcul s'arrête :
    // le sol boit seulement les flaques et sèche, deux fois par seconde, jusqu'au prochain jet ou apport.
    this.cailloux.pas(Math.min(dt, 1 / 30), sim.jet);   // (v53) éclats poussés par le jet et le courant
    if (sim.jet.actif || this._apport) { this.calme = 0; this._apport = false; }
    const mouille = sim.boite[2] >= sim.boite[0];
    if (!sim.jet.actif && (this.calme > 90 || !mouille)) {
      this.accR = (this.accR || 0) + dt; this.acc = 0;
      if (this.accR >= 0.5) { sim.repos(this.accR); this.accR = 0; if (mouille || this.temps - (this._majT || 0) > 4) this._sale = true; }
      if (this._sale) { this.couche.maj(this.temps); this._majT = this.temps; }
    } else {
      this.acc += dt; let n = 0; const arr0 = sim.arrache + 0.3 * sim.charrie;
      while (this.acc >= DT && n < 3) { sim.avance(DT); this.acc -= DT; n++; this.calme = sim.agite < 6 ? this.calme + 1 : 0; }
      if (this.acc > DT) this.acc = 0;
      this.jet.grains(sim.arrache + 0.3 * sim.charrie - arr0, dt);   // le gravier arraché par le jet gicle en grains
      this.couche.maj(this.temps); this._majT = this.temps;
    }
    this._sale = false;
    // saleté de la foreuse : séchage une fois par seconde, puis envoi des cases modifiées ; le volume suit la machine
    // (tant que de l'eau ruisselle sur la machine, cinq fois par seconde : les filets s'éteignent en douceur)
    if ((this.salT += dt) >= (this.salete.coulantes ? 0.2 : 1)) { this.salete.seche(this.salT); this.salT = 0; }
    SALETE_UNIFORMS.uSalTemps.value = this.temps % 3600;
    this._envoieSalete(); this._majRepereSalete();
    this._majIcone(visite);
  }

  // le jet frappe (x, y, z) : regardé trois fois par seconde, dit une fois toutes les 8 s au plus
  _surveille(x, y, z) {
    if (this.temps < (this._surv || 0)) return;
    const quoi = this._interdit(x, y, z); this._surv = this.temps + (quoi ? 8 : 0.33);
    if (quoi) this.toast?.(REMARQUES[quoi], 4600);
  }
  // personne (à 35 cm de son axe), câble 600 V accroché au mur, compresseur électrique ; null : on peut arroser
  _interdit(x, y, z) {
    const { ch } = this, B = this._bte ||= new THREE.Box3(), p = (this._pt ||= new THREE.Vector3()).set(x, y, z);
    for (const o of [ch.foreur, ch.aide]) if (o?.visible && Math.hypot(x - o.position.x, z - o.position.z) < 0.35 && y > o.position.y + 0.05 && y < o.position.y + 1.95) return 'personne';
    const cable = ch.acteurs?.cable_600v?.objet;
    if (cable?.visible && B.setFromObject(cable).expandByScalar(0.08).containsPoint(p)) return 'cable';
    for (const e of ch.equipements || []) if ((e.type === 'r55' || e.type === 'surcompresseur') && e.racine.visible && B.setFromObject(e.racine).containsPoint(p)) return 'machine';
    return null;
  }

  /**
   * (v50) L'eau s'égoutte de la foreuse : là où le jet vient de laver, des gouttes se détachent du dessous des pièces
   * et tombent, nombreuses pendant le jet, puis de plus en plus rares pendant quelques secondes. Les points sont gardés
   * dans le repère de la machine. L'eau elle-même est déjà au sol (voir plus haut) : les gouttes ne font que la montrer.
   */
  _egoutte(dt, C) {
    const E = this._egouts || (this._egouts = []), T = 4.5, t = this.temps;
    if (C.actif && C.objet && C.portee && this.cubexLa && t - (this._egT ?? -9) > 0.2) {
      this._egT = t;
      const q = this._d.set(C.x, C.y, C.z).applyMatrix4(this._salInv), pts = this.salete.egouts(q.x, q.y, q.z, 6);
      for (let i = 0; i < pts.length; i += 4) {
        let libre = null;
        for (const e of E) if (Math.abs(e.x - pts[i]) < 0.06 && Math.abs(e.z - pts[i + 2]) < 0.06 && Math.abs(e.y - pts[i + 1]) < 0.06) { libre = e; break; }
        if (!libre) { if (E.length < 28) E.push(libre = {}); else { libre = E[0]; for (const e of E) if (e.t < libre.t) libre = e; } libre.x = pts[i]; libre.y = pts[i + 1]; libre.z = pts[i + 2]; libre.h = pts[i + 3]; libre.acc = this.jet.rnd(); }
        libre.t = t;
      }
    }
    if (!E.length) return;
    const M = this.cubexRacine ? this.cubexRacine.matrixWorld : null, p = this._d;
    for (let i = E.length - 1; i >= 0; i--) {
      const e = E[i], age = t - e.t; if (age > T) { E.splice(i, 1); continue; }
      // un filet presque continu sous le jet, puis des gouttes de plus en plus espacées
      const f = 1 - age / T; e.acc += dt * (age < 0.3 ? 9 : 0.4 + 6 * f * f * f);
      while (e.acc >= 1) { e.acc -= 1; p.set(e.x + (this.jet.rnd() - 0.5) * 0.02, e.y, e.z + (this.jet.rnd() - 0.5) * 0.02); if (M) p.applyMatrix4(M); this.jet.goutte(p.x, p.y, p.z, e.h); }
    }
  }

  /**
   * Le marteau fore (pilotage). metres : avance du taillant depuis l'image précédente (0 : il ne fore pas) ;
   * (x, z) : pied du train de tiges ; eau : injection d'eau ouverte (les cuttings sortent mouillés, sans poussière) ;
   * force 0..1 : part de la pénétration maximale.
   * Toute la roche forée ressort, foisonnée : 55 % en couronne au bord du trou, 45 % soufflés jusqu'à 2,8 m ; une
   * petite part (5 % au plus) colle sur la foreuse autour du collet, et ce qui n'y tient pas retombe en couronne.
   */
  forage(metres, x = TROU.x, z = TROU.z, eau = true, force = 1, dt = DT) {
    if (!this.pret) return;
    const fore = metres > 0;
    if (fore) {
      const sim = this.sim, tout = Math.PI * R_FORE * R_FORE * metres * FOISONNE, vol = tout * (1 - PART_MACHINE);
      this.salPool += tout - vol; this.salMetres += metres;
      const hum = eau ? 0.85 : 0, part = vol * (1 - PART_COLLET) / 3; let couronne = vol * PART_COLLET;
      for (let n = 0; n < 3; n++) {   // soufflé en cloche autour du côté ouvert (+x), de plus en plus clairsemé en s'éloignant
        const a = (this._alea() + this._alea() + this._alea() - 1.5) * 2.2, r = 0.4 + 2.4 * Math.pow(this._alea(), 2.2) * (0.75 + 0.25 * IRREG(a));
        // ce qui frappe la machine ou une paroi retombe au pied du trou, avec la couronne
        if (!sim.seme(x + r * Math.cos(a), z + r * Math.sin(a), part, 0.04 + 0.07 * this._alea(), 0, hum * (0.35 + 0.5 * this._alea()))) couronne += part;
      }
      sim.ajouteCuttings(x, z, couronne, TROU.r + 0.03, 0.5, IRREG, hum);
      this.cailloux.ejecte(x, z, metres, TROU.r, 0);
      // le gravier soufflé s'entasse au pied des obstacles : talus refait autour du trou, 6 fois par seconde
      if ((this._nf = (this._nf || 0) + 1) % 10 === 0) { const i0 = Math.max(1, sim.i(x - 2.6)), i1 = Math.min(sim.nx - 2, sim.i(x + 2.6)); sim._eboule({ i0, j0: 1, i1, j1: sim.nz - 2 }, 1, false); }
      this.litresFores = (this.litresFores || 0) + tout * 1000;
      this._apport = true; this._sale = true;
    }
    // ce qui colle sur la foreuse : une fois par seconde, et à l'arrêt du forage ; le reste de la part réservée retombe
    if (this.salMetres > 0 && (!fore || ++this.salN % 60 === 0)) {
      if (this.cubexLa) this.salPool -= this.salete.depose(TROU.x, TROU.z, Y_BASE, this.salMetres, Math.max(0, this.salPool), eau);   // dans le repère de la machine, le collet est toujours sous le mât
      this.salMetres = 0;
      if (this.salPool > 1e-9) { this.sim.ajouteCuttings(x, z, this.salPool, TROU.r + 0.03, 0.5, IRREG, eau ? 0.85 : 0); this.salPool = 0; this._apport = true; this._sale = true; }
    }
    if (fore || this.gerbe.points.visible) this.gerbe.maj(this.temps, x, this.hauteur(x, z) + 0.03, z, fore, force, eau, 0);
  }
  // tirage au sort reproductible (mulberry32)
  _alea() { let t = (this._graine = ((this._graine ?? 0x2f6e2b1) + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

  // ---------- interface ----------
  _interface() {
    const $ = s => document.querySelector(s);
    this.icone = $('#btn-boyau'); this.panneau = $('#commande-arrosage'); this.btnEau = $('#btn-eau'); this.btnPoser = $('#btn-poser');
    if (!this.icone) return;
    this.icone.onclick = () => {
      const p = this.lance.getWorldPosition(this._a), c = this.camera.position;
      if (Math.hypot(p.x - c.x, p.z - c.z) > 3.2) { this.toast?.('Approchez-vous du boyau d\'arrosage pour le prendre.', 2600); return; }
      this.prend();
    };
    this.btnEau.onclick = () => this.ouvreEau(!this.eau);
    this.btnPoser.onclick = () => this.pose();
    addEventListener('keydown', e => { if (e.code === 'Space' && this.tenu && !e.repeat && !e.target.closest?.('input,textarea,button')) { e.preventDefault(); this.ouvreEau(!this.eau); } });
    this._majInterface();
  }
  _majInterface() {
    if (!this.panneau) return;
    this.panneau.hidden = !this.tenu;
    this.btnEau.textContent = this.eau ? 'Fermer l\'eau' : 'Ouvrir l\'eau';
    this.btnEau.classList.toggle('ouverte', this.eau);
  }
  // pastille « prendre le boyau » au-dessus de la lance posée, en visite libre
  _majIcone(visite) {
    const ic = this.icone; if (!ic) return;
    let montre = false;
    if (visite && !this.tenu) {
      const p = this.lance.getWorldPosition(this._a); p.y += 0.28; const d = p.distanceTo(this.camera.position);
      if (d < 9) { p.project(this.camera); if (p.z < 1 && Math.abs(p.x) < 0.96 && Math.abs(p.y) < 0.92) { montre = true; ic.style.transform = `translate(${((p.x + 1) / 2 * innerWidth - 24).toFixed(1)}px, ${((1 - p.y) / 2 * innerHeight - 24).toFixed(1)}px)`; } }
    }
    if (ic.hidden === montre) ic.hidden = !montre;
    // le panneau du boyau se range au-dessus de la commande de la foreuse
    if (this.tenu && this.panneau) { const c = document.querySelector('#commande-cubex'), bas = c && !c.hidden && getComputedStyle(c).display !== 'none' ? innerHeight - c.getBoundingClientRect().top + 8 : null; const s = bas === null ? '' : bas.toFixed(0) + 'px'; if (this.panneau.style.bottom !== s) this.panneau.style.bottom = s; }
  }

  // ---------- essais (captures sans écran) : avance la simulation de `secondes`, visée synchrone ----------
  essai(secondes) { this.fige = true; this.synchrone = true; const n = Math.round(secondes / DT); for (let i = 0; i < n; i++) { this.ctl.maj(DT); this._maj(DT, true); } this.synchrone = false; return this.sim.bilan({ collet: (x, z) => Math.hypot(x - TROU.x, z - TROU.z) < 0.7 }); }
}
