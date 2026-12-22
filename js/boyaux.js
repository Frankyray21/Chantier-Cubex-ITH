// boyaux.js : boyaux souples simulés (dynamique par positions, comme un « cable component » mais avec raideur en flexion).
// Chaque boyau est une chaîne de particules à longueur constante :
//   - contraintes d'étirement (i, i+1) : le boyau ne s'allonge pas ;
//   - contraintes de flexion (i, i+2) et (i, i+4) : le boyau garde le pli de sa pose (caoutchouc armé, raide) ;
//   - les deux premières et les deux dernières particules sont tenues par leur raccord (position et direction) :
//     un bout suit la tête de rotation (objet mobile), l'autre est fixé à la machine ;
//   - mémoire de forme : le boyau a « pris son pli » (caoutchouc armé). Chaque particule est rappelée doucement vers
//     sa place dans la pose, déplacée avec la tête selon sa position le long du boyau (1 au raccord de la tête, 0 au
//     raccord fixe) ; la gravité, la longueur constante et la flexion font le reste (boucle qui pend, se tend) ;
//   - boucle pendante (boyau d'air du mât) : la forme gardée est celle d'un U de longueur constante, recalculée pour la
//     hauteur de la tête. Le pli roule le long du boyau, comme en vrai ; sinon le boyau en trop se tassait en zigzag ;
//   - gravité, amortissement, sol avec frottement, boîtes d'obstacle (mât) ;
//   - faisceaux : les boyaux d'un même faisceau restent serrés sous la spirale de protection et ne se traversent pas.
// Pas fixe (1/60 s), indépendant de la fréquence d'image : la simulation est continue et ne revient jamais en arrière.
// Le même module sert dans le navigateur (rendu en direct) et dans Node pour cuire l'animation destinée à Unreal.
import * as THREE from '../vendor/three.module.min.js';

const G = -9.81;
export const PAS = 1 / 60;

export class Boyau {
  /**
   * pts : tracé de pose (monde, m), du raccord A (mobile) au raccord B ; r : rayon extérieur (m)
   * A, B : Object3D portant chaque raccord (null = monde) ; n : nombre de particules
   * raideur : 0 à 1 (flexion) ; amorti : par sous-pas
   * boucle : longueur (m) de l'arche raide au départ de A ; le reste du boyau pend en U jusqu'à B (null = tracé de pose)
   */
  constructor(pts, { r, A = null, B = null, n = 0, raideur = 0.6, memoire = 0.004, pli = 0.3, amorti = 0.996, frottement = 0.6, nom = '', boucle = null }) {
    this.r = r; this.A = A; this.B = B; this.nom = nom; this.raideur = raideur; this.memoire = memoire; this.pli = pli; this.amorti = amorti; this.frottement = frottement;
    const courbe = pts.map(p => new THREE.Vector3(...p));
    // rééchantillonnage à pas égal le long du tracé
    let L = 0; const cum = [0];
    for (let i = 1; i < courbe.length; i++) { L += courbe[i].distanceTo(courbe[i - 1]); cum.push(L); }
    this.L = L;
    n = n || Math.max(12, Math.round(L / 0.035) + 1);
    this.n = n; this.h = L / (n - 1);
    this.x = new Float32Array(n * 3); this.xp = new Float32Array(n * 3);
    let k = 0;
    for (let i = 0; i < n; i++) {
      const s = i * this.h;
      while (k < cum.length - 2 && cum[k + 1] < s) k++;
      const f = Math.min(1, Math.max(0, (s - cum[k]) / Math.max(1e-9, cum[k + 1] - cum[k])));
      const p = courbe[k].clone().lerp(courbe[k + 1], f);
      this.x.set([p.x, p.y, p.z], i * 3);
    }
    this.xp.set(this.x);
    // longueurs de repos de la flexion : pli de la pose
    const d = (i, j) => Math.hypot(this.x[i * 3] - this.x[j * 3], this.x[i * 3 + 1] - this.x[j * 3 + 1], this.x[i * 3 + 2] - this.x[j * 3 + 2]);
    this.d2 = new Float32Array(n); this.d4 = new Float32Array(n);
    for (let i = 0; i < n - 2; i++) this.d2[i] = d(i, i + 2);
    for (let i = 0; i < n - 4; i++) this.d4[i] = d(i, i + 4);
    // raccords : 2 particules à chaque bout, mémorisées dans le repère de l'objet porteur
    this.ancres = [];
    for (const [obj, idx] of [[A, [0, 1]], [B, [n - 1, n - 2]]]) {
      for (const i of idx) {
        const p = new THREE.Vector3(this.x[i * 3], this.x[i * 3 + 1], this.x[i * 3 + 2]);
        if (obj) { obj.updateWorldMatrix(true, false); obj.worldToLocal(p); }
        this.ancres.push({ i, obj, local: p });
      }
    }
    this.fixe = new Uint8Array(n); for (const a of this.ancres) this.fixe[a.i] = 1;
    // pose de repos et part de chaque particule qui suit la tête (lissée le long du boyau)
    this.repos = this.x.slice();
    // pli de la pose (laplacien) : écart de chaque particule au milieu de ses voisines à 1 et 4 pas, en repère monde
    this.lap = [1, 4].map(k => { const L = new Float32Array(n * 3);
      for (let i = k; i < n - k; i++) for (let c = 0; c < 3; c++) L[i * 3 + c] = this.x[i * 3 + c] - 0.5 * (this.x[(i - k) * 3 + c] + this.x[(i + k) * 3 + c]);
      return { k, L }; });
    this.w = new Float32Array(n).map((_, i) => { const t = 1 - i / (n - 1); return t * t * (3 - 2 * t); });
    this.MA0 = A ? A.matrixWorld.clone() : null; this.MAinv0 = A ? A.matrixWorld.clone().invert() : null;
    this.dA = new THREE.Matrix4();
    // bout B porté par un objet mobile (ex. pied du mât replié) : la mémoire de forme suit aussi ce bout
    this.MBinv0 = B ? B.matrixWorld.clone().invert() : null; this.dB = new THREE.Matrix4(); this._u = new THREE.Vector3();
    this.cible = new Float32Array(n * 3);
    this._v = new THREE.Vector3();
    this.boucle = boucle === null ? null : Math.min(n - 4, Math.max(1, Math.round(boucle / this.h)));   // dernière particule de l'arche
  }

  // place les particules tenues par les raccords (après déplacement des objets porteurs)
  // (v67) Les objets porteurs ne bougent pas pendant un pas : la place des raccords dans le monde est calculée une fois
  // par pas (ancre), puis recopiée après chaque itération (tient). Avant, chaque recopie refaisait le calcul, avec la
  // mise à jour des matrices de toute la lignée de l'objet porteur (36 raccords, 9 fois par pas).
  ancre() {
    for (const a of this.ancres) {
      const v = this._v.copy(a.local); if (a.obj) a.obj.localToWorld(v);
      a.x = v.x; a.y = v.y; a.z = v.z;
    }
  }
  tient() {
    const x = this.x;
    for (const a of this.ancres) { const o = a.i * 3; x[o] = a.x; x[o + 1] = a.y; x[o + 2] = a.z; }
  }

  // intégration de Verlet (vitesse implicite x - xp), gravité, amortissement
  integre(dt) {
    const { x, xp, n, amorti } = this, g = G * dt * dt;
    for (let i = 0; i < n; i++) {
      if (this.fixe[i]) continue;
      const o = i * 3;
      for (let c = 0; c < 3; c++) {
        const v = (x[o + c] - xp[o + c]) * amorti;
        xp[o + c] = x[o + c]; x[o + c] += v + (c === 1 ? g : 0);
      }
    }
  }

  // contrainte de distance entre i et j (masses égales, particule tenue = masse infinie)
  distance(i, j, L0, k) {
    const x = this.x, a = i * 3, b = j * 3;
    const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2];
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l < 1e-9) return;
    const wa = this.fixe[i] ? 0 : 1, wb = this.fixe[j] ? 0 : 1, w = wa + wb; if (!w) return;
    const c = k * (l - L0) / (l * w);
    x[a] += dx * c * wa; x[a + 1] += dy * c * wa; x[a + 2] += dz * c * wa;
    x[b] -= dx * c * wb; x[b + 1] -= dy * c * wb; x[b + 2] -= dz * c * wb;
  }

  // cibles de la mémoire de forme pour la position actuelle de la tête
  cibles() {
    const { n, repos, w, cible } = this, v = this._v;
    if (this.A) this.dA.multiplyMatrices(this.A.matrixWorld, this.MAinv0);
    if (this.B) this.dB.multiplyMatrices(this.B.matrixWorld, this.MBinv0);
    if (this.boucle !== null) return this.ciblesBoucle();
    const u = this._u;
    for (let i = 0; i < n; i++) {
      const o = i * 3; v.set(repos[o], repos[o + 1], repos[o + 2]);
      if (this.A) v.applyMatrix4(this.dA);
      cible[o] = repos[o] + (v.x - repos[o]) * w[i]; cible[o + 1] = repos[o + 1] + (v.y - repos[o + 1]) * w[i]; cible[o + 2] = repos[o + 2] + (v.z - repos[o + 2]) * w[i];
      if (this.B) {
        u.set(repos[o], repos[o + 1], repos[o + 2]).applyMatrix4(this.dB);
        const k = 1 - w[i];
        cible[o] += (u.x - repos[o]) * k; cible[o + 1] += (u.y - repos[o + 1]) * k; cible[o + 2] += (u.z - repos[o + 2]) * k;
      }
    }
  }

  // Boucle pendante : l'arche suit la tête d'un bloc, puis le boyau descend, tourne en demi-cercle et remonte au raccord B.
  // La longueur est constante : quand la tête monte de 1 m, le bas du U monte de 50 cm. Le pli change donc de place le long
  // du boyau : ses distances et son écart de repos (d2, d4, lap) sont relus sur la forme du moment.
  ciblesBoucle() {
    const { n, h, repos, cible, d2, d4 } = this, v = this._v, u = this._u, ia = this.boucle, ib = n - 2;
    for (let i = 0; i < n; i++) {
      if (i > ia && i < ib) continue;
      const o = i * 3; v.set(repos[o], repos[o + 1], repos[o + 2]);
      if (i <= ia ? this.A : this.B) v.applyMatrix4(i <= ia ? this.dA : this.dB);
      cible[o] = v.x; cible[o + 1] = v.y; cible[o + 2] = v.z;
    }
    const a = ia * 3, b = ib * 3, L = (ib - ia) * h;
    u.set(0, 1, 0); if (this.B) u.transformDirection(this.dB);          // le haut du mât (il se couche pour le transport)
    const H = (cible[a] - cible[b]) * u.x + (cible[a + 1] - cible[b + 1]) * u.y + (cible[a + 2] - cible[b + 2]) * u.z;   // hauteur du départ sur l'arrivée
    v.set(cible[b] - cible[a] + H * u.x, cible[b + 1] - cible[a + 1] + H * u.y, cible[b + 2] - cible[a + 2] + H * u.z);
    const R = v.length() / 2, reste = L - Math.PI * R, desc = (reste + H) / 2, monte = (reste - H) / 2;
    if (R > 1e-6) v.multiplyScalar(0.5 / R);
    for (let i = ia + 1; i < ib; i++) {
      const o = i * 3, t = (i - ia) * h; let bas, cote;                 // plus bas que le départ de bas, écarté de cote
      if (desc < 0 || monte < 0) { const f = t / L; bas = H * f; cote = 2 * R * f; }   // trop court pour un U : tendu entre ses deux bouts
      else if (t <= desc) { bas = t; cote = 0; }
      else if (t < desc + Math.PI * R) { const g = (t - desc) / R; bas = desc + R * Math.sin(g); cote = R * (1 - Math.cos(g)); }
      else { bas = H + L - t; cote = 2 * R; }
      cible[o] = cible[a] - u.x * bas + v.x * cote; cible[o + 1] = cible[a + 1] - u.y * bas + v.y * cote; cible[o + 2] = cible[a + 2] - u.z * bas + v.z * cote;
    }
    const d = (i, j) => { const x = cible[i * 3] - cible[j * 3], y = cible[i * 3 + 1] - cible[j * 3 + 1], z = cible[i * 3 + 2] - cible[j * 3 + 2]; return Math.sqrt(x * x + y * y + z * z); };
    for (let i = 0; i < n - 2; i++) d2[i] = d(i, i + 2);
    for (let i = 0; i < n - 4; i++) d4[i] = d(i, i + 4);
    for (const { k, L: E } of this.lap) for (let i = k; i < n - k; i++) for (let c = 0; c < 3; c++) E[i * 3 + c] = cible[i * 3 + c] - 0.5 * (cible[(i - k) * 3 + c] + cible[(i + k) * 3 + c]);
  }

  contraintes() {
    const { n, h, raideur, memoire, x, cible, fixe, d2, d4 } = this;
    if (memoire > 0) for (let i = 0; i < n; i++) {
      if (fixe[i]) continue;
      const o = i * 3; x[o] += (cible[o] - x[o]) * memoire; x[o + 1] += (cible[o + 1] - x[o + 1]) * memoire; x[o + 2] += (cible[o + 2] - x[o + 2]) * memoire;
    }
    // (v67) les trois familles de distances (voisines à 1, 2 et 4 pas), écrites sur place : mêmes opérations que
    // distance(), dans le même ordre, sans l'appel (9 boyaux × 360 contraintes × 8 à 12 itérations par pas)
    for (let pas = 1; pas <= 4; pas = pas === 1 ? 2 : pas === 2 ? 4 : 5) {
      const k = pas === 1 ? 1 : pas === 2 ? raideur : raideur * 0.7, fin = n - pas;
      for (let i = 0; i < fin; i++) {
        const j = i + pas, a = i * 3, b = j * 3, L0 = pas === 1 ? h : pas === 2 ? d2[i] : d4[i];
        const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2];
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l < 1e-9) continue;
        const wa = fixe[i] ? 0 : 1, wb = fixe[j] ? 0 : 1, w = wa + wb; if (!w) continue;
        const c = k * (l - L0) / (l * w);
        if (wa) { x[a] += dx * c * wa; x[a + 1] += dy * c * wa; x[a + 2] += dz * c * wa; }
        if (wb) { x[b] -= dx * c * wb; x[b + 1] -= dy * c * wb; x[b + 2] -= dz * c * wb; }
      }
    }
    // pli : chaque particule revient vers « milieu de ses voisines + écart de la pose » (forme gardée, longueur libre)
    for (const { k, L } of this.lap) {
      const f = this.pli * (k === 1 ? 1 : 0.5);
      for (let i = k; i < n - k; i++) {
        if (fixe[i]) continue;
        const o = i * 3, a = (i - k) * 3, b = (i + k) * 3;
        x[o] += (0.5 * (x[a] + x[b]) + L[o] - x[o]) * f;
        x[o + 1] += (0.5 * (x[a + 1] + x[b + 1]) + L[o + 1] - x[o + 1]) * f;
        x[o + 2] += (0.5 * (x[a + 2] + x[b + 2]) + L[o + 2] - x[o + 2]) * f;
      }
    }
  }

  // sol (y = 0 → hauteur du chantier) et boîtes d'obstacle { min, max } (monde, m)
  collisions(boites) {
    const { x, xp, n, r, frottement } = this;
    for (let i = 0; i < n; i++) {
      if (this.fixe[i]) continue;
      const o = i * 3;
      if (x[o + 1] < r) {   // sol : remonte et freine le glissement (boue, roche concassée)
        x[o + 1] = r;
        x[o] -= (x[o] - xp[o]) * frottement; x[o + 2] -= (x[o + 2] - xp[o + 2]) * frottement;
      }
      for (const bx of boites) {
        const px = x[o], py = x[o + 1], pz = x[o + 2];
        if (px < bx.min.x - r || px > bx.max.x + r || py < bx.min.y - r || py > bx.max.y + r || pz < bx.min.z - r || pz > bx.max.z + r) continue;
        // sortie par la face la plus proche
        const f = [px - (bx.min.x - r), (bx.max.x + r) - px, py - (bx.min.y - r), (bx.max.y + r) - py, pz - (bx.min.z - r), (bx.max.z + r) - pz];
        let m = 0; for (let k = 1; k < 6; k++) if (f[k] < f[m]) m = k;
        const axe = m >> 1, sgn = m & 1 ? 1 : -1;
        x[o + axe] += sgn * f[m];
      }
    }
  }

  position(i, v) { return v.set(this.x[i * 3], this.x[i * 3 + 1], this.x[i * 3 + 2]); }
}

// Faisceau : boyaux tenus ensemble sous une spirale de protection, de i0 à i1 (particules du premier boyau).
// Les boyaux n'ont pas tout à fait la même longueur : on apparie les particules à même distance de la tête.
export class Faisceau {
  constructor(boyaux, i0, i1, serre = 0.05) {
    this.boyaux = boyaux; this.i0 = i0; this.i1 = i1; this.serre = serre;
    // appariement : pour chaque particule du premier boyau, la particule la plus proche de chaque autre boyau dans la pose
    const r0 = boyaux[0].repos;
    this.idx = boyaux.map((b, q) => {
      const t = new Int32Array(i1 - i0 + 1);
      for (let k = 0; k <= i1 - i0; k++) {
        const o = (i0 + k) * 3; let best = 0, bd = Infinity;
        for (let j = 0; j < b.n; j++) { const d = (b.repos[j * 3] - r0[o]) ** 2 + (b.repos[j * 3 + 1] - r0[o + 1]) ** 2 + (b.repos[j * 3 + 2] - r0[o + 2]) ** 2; if (d < bd) { bd = d; best = j; } }
        t[k] = q === 0 ? i0 + k : best;
      }
      return t;
    });
  }
  contraintes() {
    const B = this.boyaux, m = B.length, nk = this.i1 - this.i0 + 1;
    for (let k = 0; k < nk; k++) {
      let cx = 0, cy = 0, cz = 0;
      for (let q = 0; q < m; q++) { const o = this.idx[q][k] * 3, x = B[q].x; cx += x[o]; cy += x[o + 1]; cz += x[o + 2]; }
      cx /= m; cy /= m; cz /= m;
      for (let q = 0; q < m; q++) {   // serrage : chaque boyau reste à moins de « serre » du centre
        const b = B[q], i = this.idx[q][k]; if (b.fixe[i]) continue;
        const o = i * 3, dx = b.x[o] - cx, dy = b.x[o + 1] - cy, dz = b.x[o + 2] - cz, l = Math.sqrt(dx * dx + dy * dy + dz * dz);   // (v67) plus rapide que Math.hypot, même résultat
        if (l > this.serre) { const f = (l - this.serre) / l; b.x[o] -= dx * f; b.x[o + 1] -= dy * f; b.x[o + 2] -= dz * f; }
      }
    }
    // non-interpénétration entre boyaux du faisceau (zone serrée et 30 cm de part et d'autre, voisins appariés ±2)
    const marge = 8;
    for (let a = 0; a < m; a++) for (let c = a + 1; c < m; c++) {
      const A = B[a], C = B[c], dmin = A.r + C.r;
      const ia = this.idx[a], ic = this.idx[c], nk = ia.length;
      for (let k = -marge; k < nk + marge; k++) {
        const kk = Math.min(nk - 1, Math.max(0, k)), i = Math.min(A.n - 2, Math.max(1, ia[kk] + (k - kk))), jc = ic[kk] + (k - kk);
        for (let j = Math.max(0, jc - 2); j <= Math.min(C.n - 1, jc + 2); j++) {
          const oa = i * 3, ob = j * 3;
          const dx = C.x[ob] - A.x[oa], dy = C.x[ob + 1] - A.x[oa + 1], dz = C.x[ob + 2] - A.x[oa + 2];
          const l2 = dx * dx + dy * dy + dz * dz; if (l2 >= dmin * dmin || l2 < 1e-12) continue;
          const l = Math.sqrt(l2), wa = A.fixe[i] ? 0 : 1, wb = C.fixe[j] ? 0 : 1, w = wa + wb; if (!w) continue;
          const f = (dmin - l) / (l * w);
          A.x[oa] -= dx * f * wa; A.x[oa + 1] -= dy * f * wa; A.x[oa + 2] -= dz * f * wa;
          C.x[ob] += dx * f * wb; C.x[ob + 1] += dy * f * wb; C.x[ob + 2] += dz * f * wb;
        }
      }
    }
  }
}

// Système : tous les boyaux, pas fixe, sous-pas et itérations
export class SystemeBoyaux {
  constructor({ iterations = 10, boites = [] } = {}) {
    this.boyaux = []; this.faisceaux = []; this.boites = boites; this.iterations = iterations; this.reste = 0;
  }
  ajoute(b) { this.boyaux.push(b); return b; }
  pas(dt = PAS) {
    for (const b of this.boyaux) { b.ancre(); b.tient(); b.cibles(); b.integre(dt); }
    for (let k = 0; k < this.iterations; k++) {
      for (const b of this.boyaux) b.contraintes();
      for (const f of this.faisceaux) f.contraintes();
      for (const b of this.boyaux) { b.collisions(this.boites); b.tient(); }
    }
  }
  // avance du temps réel dt (au plus 6 pas par image : un onglet en arrière-plan ne fait pas exploser le calcul)
  avance(dt) {
    this.reste = Math.min(this.reste + dt, 6 * PAS);
    while (this.reste >= PAS) { this.pas(PAS); this.reste -= PAS; }
  }
  // les porteurs ont changé de place d'un coup (mât debout ou couché, choisi au menu) : chaque boyau repart de sa forme
  // gardée, à la nouvelle place et sans vitesse, au lieu de traverser la scène pour rejoindre ses raccords
  replace() { for (const b of this.boyaux) { b.ancre(); b.cibles(); b.x.set(b.cible); b.tient(); b.xp.set(b.x); } }
  // mise en place : laisse les boyaux prendre leur pose sous leur poids (s secondes simulées, sans vitesse résiduelle)
  stabilise(s = 2) {
    const n = Math.round(s / PAS);
    for (let i = 0; i < n; i++) { this.pas(PAS); if (i % 20 === 0) for (const b of this.boyaux) b.xp.set(b.x); }
    for (const b of this.boyaux) b.xp.set(b.x);
  }
  // (v77) La mise en place est gardée d'une visite à l'autre (js/calculs-gardes.js, js/reserve.js).
  /**
   * Tout ce dont dépend le résultat de stabilise(s) : la durée, les réglages, l'état de chaque boyau et la place dans le
   * monde des objets qui portent ses raccords. Une donnée lue par pas() qui manquerait ici ferait relire une pose
   * calculée pour autre chose : TOUTE donnée ajoutée à la simulation doit y figurer.
   */
  entrees(s = 2) {
    const monde = o => { if (!o) return null; o.updateWorldMatrix(true, false); return Array.from(o.matrixWorld.elements); };
    const fixe = m => (m ? Array.from(m.elements) : null);
    const E = [PAS, G, s, this.iterations, this.boites.map(bx => [bx.min.x, bx.min.y, bx.min.z, bx.max.x, bx.max.y, bx.max.z])];
    for (const b of this.boyaux) E.push([b.n, b.h, b.r, b.raideur, b.memoire, b.pli, b.amorti, b.frottement, b.x, b.xp, b.d2, b.d4, b.fixe, b.repos, b.w,
      b.lap.map(l => [l.k, l.L]), b.boucle, b.ancres.map(a => [a.i, a.local.x, a.local.y, a.local.z, monde(a.obj)]), monde(b.A), fixe(b.MAinv0), monde(b.B), fixe(b.MBinv0)]);
    for (const f of this.faisceaux) E.push([f.i0, f.i1, f.serre, f.boyaux.map(b => this.boyaux.indexOf(b)), f.idx]);
    return E;
  }
  /** La pose des boyaux après stabilise : la place de chaque particule (recopiée). */
  pose() { return this.boyaux.map(b => b.x.slice()); }
  /**
   * Remet les boyaux dans une pose rendue par pose(), comme si stabilise venait de la calculer : sans vitesse, raccords
   * et cibles de la mémoire de forme recalculés d'après les objets porteurs. false (et rien de changé) si la pose n'est
   * pas celle de ces boyaux.
   */
  reprend(p) {
    if (!Array.isArray(p) || p.length !== this.boyaux.length) return false;
    for (let i = 0; i < p.length; i++) if (!(p[i] instanceof Float32Array) || p[i].length !== this.boyaux[i].x.length) return false;
    this.boyaux.forEach((b, i) => { b.x.set(p[i]); b.xp.set(p[i]); b.ancre(); b.cibles(); });
    return true;
  }
}

// Boyaux du mât de la Cubex (tracés de donnees/boyaux_mat.json) : 8 hydrauliques en 2 faisceaux sous spirale + air 2 po.
// tete : objet qui porte les raccords de la tête (placé tête au repos au moment de l'appel). Rend { sys, groupes }.
export function creeBoyauxMat(routes, sc, { iterations = 12, ancresB = {} } = {}) {
  const sys = new SystemeBoyaux({ iterations });
  const groupes = {};
  for (const r of routes) {
    const b = sys.ajoute(new Boyau(r.pts, { r: r.r, A: sc, B: ancresB[r.groupe] || null, n: r.groupe === 'air' ? 0 : 120,
      raideur: r.groupe === 'air' ? 0.8 : 0.9, memoire: 0.004, pli: r.groupe === 'air' ? 0.25 : 0.35, nom: r.groupe, boucle: r.boucle ?? null }));
    (groupes[r.groupe] ||= []).push(b);
  }
  // faisceaux : sous la spirale, là où les 4 boyaux de la pose sont serrés (à moins de 6,5 cm de leur centre) et au-dessus de 1,89 m
  for (const g of ['A', 'B']) {
    const B0 = groupes[g]; if (!B0) continue;
    const b = B0[0], tout = new Faisceau(B0, 0, b.n - 1), serres = []; let emax = 0;
    for (let k = 0; k < b.n; k++) {
      const c = [0, 1, 2].map(j => B0.reduce((s, q, iq) => s + q.repos[tout.idx[iq][k] * 3 + j], 0) / B0.length);
      const ecart = Math.max(...B0.map((q, iq) => { const o = tout.idx[iq][k] * 3; return Math.hypot(q.repos[o] - c[0], q.repos[o + 1] - c[1], q.repos[o + 2] - c[2]); }));
      if (ecart < 0.065 && c[1] >= 1.89 && k * b.h >= 0.25) { serres.push(k); emax = Math.max(emax, ecart); }
    }
    if (serres.length < 4) continue;
    const f = new Faisceau(B0, serres[0], serres.at(-1), emax + 0.005); f.groupe = g; sys.faisceaux.push(f);
  }
  return { sys, groupes };
}

// ---------------------------------------------------------------- rendu

// Courbe lissée (Catmull-Rom) passant par les particules : sub points par intervalle
function lisse(src, n, sub, dst) {
  const P = (i, c) => src[Math.min(n - 1, Math.max(0, i)) * 3 + c];
  let k = 0;
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < sub; s++) {
    const t = s / sub, t2 = t * t, t3 = t2 * t;
    for (let c = 0; c < 3; c++) {
      const p0 = P(i - 1, c), p1 = P(i, c), p2 = P(i + 1, c), p3 = P(i + 2, c);
      dst[k++] = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    }
  }
  for (let c = 0; c < 3; c++) dst[k++] = P(n - 1, c);
  return k / 3;
}

// Tube dont le tracé change à chaque image : anneaux recalculés (repères à transport parallèle), normales et UV.
export class TubeAnime extends THREE.Mesh {
  constructor(nPts, rayon, materiau, { radial = 12, repetV = 1 } = {}) {
    const geo = new THREE.BufferGeometry();
    const nv = nPts * (radial + 1);
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const uv = new Float32Array(nv * 2), idx = [];
    for (let i = 0; i < nPts; i++) for (let j = 0; j <= radial; j++) {
      const v = i * (radial + 1) + j; uv[v * 2] = j / radial;
      if (i < nPts - 1 && j < radial) { const a = v, b = v + radial + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(idx);
    super(geo, materiau);
    this.nPts = nPts; this.rayon = rayon; this.radial = radial; this.repetV = repetV;
    this.frustumCulled = false; this.castShadow = true; this.receiveShadow = true; this.userData.anime = true;
    this._t = new THREE.Vector3(); this._n = new THREE.Vector3(); this._b = new THREE.Vector3(); this._q = new THREE.Vector3();
    // (v67) cosinus et sinus du tour de l'anneau : les mêmes à chaque anneau et à chaque image
    this._cos = new Float64Array(radial + 1); this._sin = new Float64Array(radial + 1);
    for (let j = 0; j <= radial; j++) { const ang = j / radial * Math.PI * 2; this._cos[j] = Math.cos(ang); this._sin[j] = Math.sin(ang); }
  }
  // pts : Float32Array (x, y, z) de nPts points ; rayons : nombre ou fonction(i) ; n0 : normale de départ (option)
  maj(pts, n0) {
    const { nPts, radial } = this, pos = this.geometry.attributes.position.array, nor = this.geometry.attributes.normal.array, uv = this.geometry.attributes.uv.array;
    const T = this._t, N = this._n, B = this._b, cosT = this._cos, sinT = this._sin, fonction = typeof this.rayon === 'function';
    let s = 0;
    for (let i = 0; i < nPts; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(nPts - 1, i + 1) * 3;
      T.set(pts[b] - pts[a], pts[b + 1] - pts[a + 1], pts[b + 2] - pts[a + 2]).normalize();
      if (i === 0) {   // normale de départ perpendiculaire à la tangente
        if (n0) N.copy(n0); else N.set(0, 1, 0);
        if (Math.abs(N.dot(T)) > 0.9) N.set(1, 0, 0);
        N.addScaledVector(T, -N.dot(T)).normalize();
      } else {         // transport parallèle : pas de vrille parasite
        N.addScaledVector(T, -N.dot(T)).normalize();
        s += Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 1] - pts[i * 3 - 2], pts[i * 3 + 2] - pts[i * 3 - 1]);
      }
      B.crossVectors(T, N);
      const r = fonction ? this.rayon(i) : this.rayon;
      const nx = N.x, ny = N.y, nz = N.z, bx = B.x, by = B.y, bz = B.z, px = pts[i * 3], py = pts[i * 3 + 1], pz = pts[i * 3 + 2];
      const vTex = s / (2 * Math.PI * Math.max(r, 1e-3)) * this.repetV / 8;
      for (let j = 0, v = i * (radial + 1); j <= radial; j++, v++) {
        const c = cosT[j], sn = sinT[j], qx = nx * c + bx * sn, qy = ny * c + by * sn, qz = nz * c + bz * sn, o = v * 3;
        pos[o] = px + qx * r; pos[o + 1] = py + qy * r; pos[o + 2] = pz + qz * r;
        nor[o] = qx; nor[o + 1] = qy; nor[o + 2] = qz;
        uv[v * 2 + 1] = vTex;
      }
    }
    this.geometry.attributes.position.needsUpdate = true; this.geometry.attributes.normal.needsUpdate = true; this.geometry.attributes.uv.needsUpdate = true;
  }
}

// Rendu d'un boyau simulé : courbe lissée → tube
export class RenduBoyau {
  constructor(boyau, materiau, { sub = 2, radial = 12 } = {}) {
    this.b = boyau; this.sub = sub;
    this.nPts = (boyau.n - 1) * sub + 1;
    this.pts = new Float32Array(this.nPts * 3);
    this.mesh = new TubeAnime(this.nPts, boyau.r, materiau, { radial });
    this.mesh.name = 'Boyau_' + boyau.nom;
  }
  maj() { lisse(this.b.x, this.b.n, this.sub, this.pts); this.mesh.maj(this.pts); }
}

// Spirale de protection autour d'un faisceau, de la particule i0 à i1 : hélice qui suit le centre du faisceau.
export class RenduSpirale {
  constructor(faisceau, materiau, { rayon = 0.05, fil = 0.0045, pasHelice = 0.028, ptsTour = 12, radial = 6 } = {}) {
    this.f = faisceau; this.rayon = rayon; this.pasHelice = pasHelice; this.ptsTour = ptsTour;
    const b0 = faisceau.boyaux[0], L = (faisceau.i1 - faisceau.i0) * b0.h;
    this.nPts = Math.max(8, Math.round(L / pasHelice * ptsTour));
    this.c = new Float32Array((faisceau.i1 - faisceau.i0 + 1) * 3);
    this.cl = new Float32Array(((faisceau.i1 - faisceau.i0) * 4 + 1) * 3);
    this.pts = new Float32Array(this.nPts * 3);
    this.mesh = new TubeAnime(this.nPts, fil, materiau, { radial });
    this.mesh.name = 'Spirale_faisceau';
    this._t = new THREE.Vector3(); this._n = new THREE.Vector3(); this._b = new THREE.Vector3();
  }
  maj() {
    const F = this.f, m = F.boyaux.length, nc = F.i1 - F.i0 + 1;
    for (let k = 0; k < nc; k++) for (let c = 0; c < 3; c++) {
      let s = 0; F.boyaux.forEach((b, q) => { s += b.x[F.idx[q][k] * 3 + c]; }); this.c[k * 3 + c] = s / m;
    }
    const ncl = lisse(this.c, nc, 4, this.cl);
    // longueur cumulée du centre lissé
    const cum = new Float32Array(ncl); for (let i = 1; i < ncl; i++) cum[i] = cum[i - 1] + Math.hypot(this.cl[i * 3] - this.cl[i * 3 - 3], this.cl[i * 3 + 1] - this.cl[i * 3 - 2], this.cl[i * 3 + 2] - this.cl[i * 3 - 1]);
    const L = cum[ncl - 1], T = this._t, N = this._n, B = this._b;
    let k = 0; N.set(0, 1, 0);
    for (let i = 0; i < this.nPts; i++) {
      const s = i / (this.nPts - 1) * L;
      while (k < ncl - 2 && cum[k + 1] < s) k++;
      const f = (s - cum[k]) / Math.max(1e-9, cum[k + 1] - cum[k]);
      T.set(this.cl[k * 3 + 3] - this.cl[k * 3], this.cl[k * 3 + 4] - this.cl[k * 3 + 1], this.cl[k * 3 + 5] - this.cl[k * 3 + 2]).normalize();
      if (Math.abs(N.dot(T)) > 0.95) N.set(1, 0, 0);
      N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(T, N);
      const a = s / this.pasHelice * Math.PI * 2, c = Math.cos(a) * this.rayon, sn = Math.sin(a) * this.rayon;
      for (let q = 0; q < 3; q++) this.pts[i * 3 + q] = this.cl[k * 3 + q] * (1 - f) + this.cl[k * 3 + 3 + q] * f + N.getComponent(q) * c + B.getComponent(q) * sn;
    }
    this.mesh.maj(this.pts);
  }
}
