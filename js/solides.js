// solides.js : obstacles du visiteur (collisions à pied).
// Chaque solide est l'emprise au sol d'une machine, dans le repère de la machine (boîte orientée) : elle tourne et se
// déplace avec elle (aménagement) au lieu d'être une boîte alignée sur la galerie qui grossit dès que la machine est
// tournée. Seules les parties entre la hauteur du genou et celle de la tête comptent : un timon, un pied de vérin ou
// une plaque au ras du sol ne ferment pas le passage, la carrosserie oui.
// Voie (plus bas) : ce qu'une machine qui roule rencontre (foreuse sur ses chenilles, pilotage.js).
import * as THREE from '../vendor/three.module.min.js';
import { diviseur, lit } from './rapide.js';

export const GENOU = 0.45, TETE = 1.9;
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();

export class Solide {
  constructor() { this.local = new THREE.Box3(); this.inv = new THREE.Matrix4(); this.actif = false; this.repere = null; }

  // emprise de l'objet o dans le repère de `repere` (par défaut o) ; marge en m autour de la carrosserie ; genou : ce qui est plus bas ne compte pas
  calcule(o, marge = 0.05, repere = o, genou = GENOU) {
    this.repere = repere; this.local.makeEmpty();
    o.updateWorldMatrix(true, true); repere.updateWorldMatrix(true, false);
    _inv.copy(repere.matrixWorld).invert();
    const visite = n => {
      if (n.userData.horsBoite || n.visible === false) return;
      const pos = n.isMesh && n.geometry?.attributes.position;
      if (pos) {
        _m.multiplyMatrices(_inv, n.matrixWorld);
        const e = n.matrixWorld.elements, d = diviseur(pos);
        if (d !== null && pos.itemSize >= 3) {
          // (v72) mêmes calculs que la boucle d'origine, juste dessous, lus et écrits sans un appel par sommet
          const a = pos.array, t = pos.itemSize, r = _m.elements, b0 = this.local.min, b1 = this.local.max;
          for (let i = 0, q = 0, nb = pos.count; i < nb; i++, q += t) {
            const x = lit(a[q], d), y0 = lit(a[q + 1], d), z = lit(a[q + 2], d);
            const y = e[1] * x + e[5] * y0 + e[9] * z + e[13];   // hauteur monde (plancher de la galerie à y = 0)
            if (y < genou || y > TETE) continue;
            const s = 1 / (r[3] * x + r[7] * y0 + r[11] * z + r[15]);
            const X = (r[0] * x + r[4] * y0 + r[8] * z + r[12]) * s, Y = (r[1] * x + r[5] * y0 + r[9] * z + r[13]) * s, Z = (r[2] * x + r[6] * y0 + r[10] * z + r[14]) * s;
            b0.x = Math.min(b0.x, X); b0.y = Math.min(b0.y, Y); b0.z = Math.min(b0.z, Z);
            b1.x = Math.max(b1.x, X); b1.y = Math.max(b1.y, Y); b1.z = Math.max(b1.z, Z);
          }
        } else for (let i = 0; i < pos.count; i++) {
          _v.fromBufferAttribute(pos, i);
          const y = e[1] * _v.x + e[5] * _v.y + e[9] * _v.z + e[13];   // hauteur monde (plancher de la galerie à y = 0)
          if (y < genou || y > TETE) continue;
          this.local.expandByPoint(_v.applyMatrix4(_m));
        }
      }
      for (const c of n.children) visite(c);
    };
    visite(o);
    if (!this.local.isEmpty()) this.local.expandByVector(_v.set(marge, 0, marge));
    this.actif = !this.local.isEmpty();
    this.suit();
    return this;
  }

  // la machine a bougé : l'emprise (dans son repère) la suit
  suit() { if (this.repere) { this.repere.updateWorldMatrix(true, false); this.inv.copy(this.repere.matrixWorld).invert(); } return this; }
  vide() { this.actif = false; return this; }
  remet() { this.actif = !this.local.isEmpty(); return this.suit(); }

  // le point (x, z) au sol, avec un rayon r (épaules du visiteur), touche-t-il l'emprise ?
  touche(x, z, r) {
    if (!this.actif) return false;
    _v.set(x, 0, z).applyMatrix4(this.inv);
    const b = this.local;
    return _v.x > b.min.x - r && _v.x < b.max.x + r && _v.z > b.min.z - r && _v.z < b.max.z + r;
  }

  // les 4 coins de l'emprise au sol, en coordonnées monde (vérification, aide visuelle)
  coins() {
    const b = this.local, m = this.repere.matrixWorld;
    return [[b.min.x, b.min.z], [b.max.x, b.min.z], [b.max.x, b.max.z], [b.min.x, b.max.z]].map(([x, z]) => new THREE.Vector3(x, 0, z).applyMatrix4(m));
  }
}

// ---------- obstacles du visiteur et de l'aide-foreur seulement : console, rack, chariot, chevalet, personnes ----------
/** Emprise relue à chaque pas : le chariot roule, la console suit la foreuse, un travailleur marche. Rien quand l'objet est caché ou rangé. */
export class SolidePieton extends Solide {
  // une personne debout : 48 × 40 cm autour de son axe (ses sommets sont dans la pose de départ du squelette, bras ouverts)
  personne(o) { this.repere = o; this.local.min.set(-0.24, 0, -0.2); this.local.max.set(0.24, 1.8, 0.2); return this.suit(); }
  suit() {
    if (!this.repere) return this;
    let v = this.repere; while (v && v.visible) v = v.parent;   // parent caché : l'objet n'est pas là
    this.actif = !v && !!this.repere.parent && !this.local.isEmpty(); return this.actif ? super.suit() : this;
  }
}

// ---------- machine qui roule ----------
const _b = new THREE.Box3();
const boiteMaillage = m => {
  const o = m.isInstancedMesh ? m : m.geometry;   // un maillage instancié compte pour toutes ses copies
  if (!o.boundingBox) o.computeBoundingBox();
  return o.boundingBox;
};
/**
 * Emprise au sol des pièces de o, dans le repère de `repere` : rectangle { x0, x1, z0, z1 } et hauteur du dessus (monde).
 * D'après la boîte de chaque maillage ; garde(bas, haut) choisit les pièces selon leur hauteur. null si rien n'est gardé.
 */
export function empriseSol(o, repere = o, garde = () => true, marge = 0) {
  o.updateWorldMatrix(true, true); repere.updateWorldMatrix(true, false);
  _inv.copy(repere.matrixWorld).invert();
  const E = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, haut: -Infinity };
  const visite = n => {
    if (n.userData.horsBoite || n.visible === false) return;
    if (n.isMesh && n.geometry?.attributes.position) {
      const b = boiteMaillage(n);
      if (!b.isEmpty()) {
        _b.copy(b).applyMatrix4(n.matrixWorld);
        if (garde(_b.min.y, _b.max.y)) {
          E.haut = Math.max(E.haut, _b.max.y);
          _m.multiplyMatrices(_inv, n.matrixWorld); _b.copy(b).applyMatrix4(_m);
          E.x0 = Math.min(E.x0, _b.min.x); E.x1 = Math.max(E.x1, _b.max.x); E.z0 = Math.min(E.z0, _b.min.z); E.z1 = Math.max(E.z1, _b.max.z);
        }
      }
    }
    for (const c of n.children) visite(c);
  };
  visite(o);
  if (E.x0 > E.x1) return null;
  E.x0 -= marge; E.z0 -= marge; E.x1 += marge; E.z1 += marge;
  return E;
}
/** Les 4 coins d'une emprise { x0, x1, z0, z1 }, en coordonnées monde. */
export const coinsSol = (E, M) => [[E.x0, E.z0], [E.x1, E.z0], [E.x1, E.z1], [E.x0, E.z1]].map(([x, z]) => new THREE.Vector3(x, 0, z).applyMatrix4(M));

/** Écart entre deux rectangles au sol donnés par leurs coins : positif s'ils sont séparés, négatif s'ils se recouvrent. */
export function ecartSol(A, B) {
  let e = -Infinity;
  for (const [P, Q] of [[A, B], [B, A]]) for (let i = 0; i < 2; i++) {   // deux directions de côté suffisent pour un rectangle
    const dx = P[i + 1].x - P[i].x, dz = P[i + 1].z - P[i].z, l = Math.hypot(dx, dz); if (l < 1e-9) continue;
    let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
    for (const c of P) { const t = (c.x * dx + c.z * dz) / l; p0 = Math.min(p0, t); p1 = Math.max(p1, t); }
    for (const c of Q) { const t = (c.x * dx + c.z * dz) / l; q0 = Math.min(q0, t); q1 = Math.max(q1, t); }
    e = Math.max(e, q0 - p1, p0 - q1);
  }
  return e;
}

/**
 * Ce que la machine rencontre en roulant. parties : ses emprises { x0, x1, z0, z1, bas } dans le repère de racine (bas : hauteur
 * du dessous) ; obstacles : { nom, coins (monde), haut } ; une partie qui passe au-dessus d'un obstacle ne le touche pas.
 * Relevé au départ des chenilles : rien d'autre ne bouge pendant que la machine roule.
 */
export class Voie {
  constructor(racine, parties, obstacles) {
    this.racine = racine; this.parties = parties; this.obstacles = obstacles;
    this.ecarts = this.mesure();
  }
  mesure() {
    this.racine.updateWorldMatrix(true, false);
    const P = this.parties.map(p => ({ bas: p.bas || 0, coins: coinsSol(p, this.racine.matrixWorld) }));
    return this.obstacles.map(o => Math.min(Infinity, ...P.filter(p => o.haut > p.bas).map(p => ecartSol(p.coins, o.coins))));
  }
  // L'obstacle touché dans la pose actuelle, null si la voie est libre. Une machine déjà contre un obstacle au départ
  // (aménagement) n'est arrêtée que si elle s'y enfonce davantage : elle peut toujours s'en éloigner.
  bute() {
    const E = this.mesure(), i = E.findIndex((e, k) => e < 0 && e < this.ecarts[k] - 1e-6);
    if (i >= 0) return this.obstacles[i];
    this.ecarts = E;
    return null;
  }
}
