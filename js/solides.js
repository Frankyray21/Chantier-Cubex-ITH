// solides.js : obstacles du visiteur (collisions à pied).
// Chaque solide est l'emprise au sol d'une machine, dans le repère de la machine (boîte orientée) : elle tourne et se
// déplace avec elle (aménagement) au lieu d'être une boîte alignée sur la galerie qui grossit dès que la machine est
// tournée. Seules les parties entre la hauteur du genou et celle de la tête comptent : un timon, un pied de vérin ou
// une plaque au ras du sol ne ferment pas le passage, la carrosserie oui.
import * as THREE from '../vendor/three.module.min.js';
import { diviseur, lit } from './rapide.js';

export const GENOU = 0.45, TETE = 1.9;
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();

export class Solide {
  constructor() { this.local = new THREE.Box3(); this.inv = new THREE.Matrix4(); this.actif = false; this.repere = null; }

  // emprise de l'objet o dans le repère de `repere` (par défaut o) ; marge en m autour de la carrosserie
  calcule(o, marge = 0.05, repere = o) {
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
            if (y < GENOU || y > TETE) continue;
            const s = 1 / (r[3] * x + r[7] * y0 + r[11] * z + r[15]);
            const X = (r[0] * x + r[4] * y0 + r[8] * z + r[12]) * s, Y = (r[1] * x + r[5] * y0 + r[9] * z + r[13]) * s, Z = (r[2] * x + r[6] * y0 + r[10] * z + r[14]) * s;
            b0.x = Math.min(b0.x, X); b0.y = Math.min(b0.y, Y); b0.z = Math.min(b0.z, Z);
            b1.x = Math.max(b1.x, X); b1.y = Math.max(b1.y, Y); b1.z = Math.max(b1.z, Z);
          }
        } else for (let i = 0; i < pos.count; i++) {
          _v.fromBufferAttribute(pos, i);
          const y = e[1] * _v.x + e[5] * _v.y + e[9] * _v.z + e[13];   // hauteur monde (plancher de la galerie à y = 0)
          if (y < GENOU || y > TETE) continue;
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
