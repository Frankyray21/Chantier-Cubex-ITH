// cle.js : la clé du foreur en D20 (« Le foreur travaille au gear box avec une clé »). Il avait les mains vides, à 12 cm de tout
// (JC-A26). Clé plate posée sur un raccord des boyaux au-dessus du gear box, tenue à deux mains.
import * as THREE from '../vendor/three.module.min.js';

const OUVERTURE = 0.015, TETE = 0.032, MANCHE = 0.01, L = 0.38;   // demi-ouverture, rayon de la tête, demi-largeur du manche, longueur (m)
// raccord serré, dans le repère de ce qui suit la tête de rotation (Cubex_Suit_Chariot) : écrou de 28 mm sous le manchon
const RACCORD = [6.9395, 2.366, -0.5285], SENS = [0.7, 0, 0.7141];

/** Clé plate : origine au milieu de l'ouverture, manche vers +x, à plat (épaisseur selon y). */
export function clePlate() {
  const s = new THREE.Shape(), a = Math.asin(OUVERTURE / TETE), b = Math.asin(MANCHE / TETE);
  s.moveTo(-TETE * Math.cos(a), OUVERTURE); s.absarc(0, 0, TETE, Math.PI - a, b, true);
  s.lineTo(L - MANCHE, MANCHE); s.absarc(L - MANCHE, 0, MANCHE, Math.PI / 2, -Math.PI / 2, true); s.lineTo(TETE * Math.cos(b), -MANCHE);
  s.absarc(0, 0, TETE, -b, -(Math.PI - a), true); s.lineTo(0, -OUVERTURE); s.absarc(0, 0, OUVERTURE, -Math.PI / 2, Math.PI / 2, false); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.007, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.001, bevelSegments: 1, curveSegments: 12 }); g.translate(0, 0, -0.0035); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'Cle_Acier', color: 0xb9bec4, metalness: 0.85, roughness: 0.34 })); m.name = 'Cle_Plate'; m.castShadow = true;
  return m;
}

/** Pose la clé sur le raccord et rend { cle, prise(s) } : point du dessus du manche à s mètres du raccord (monde). */
export function cleAuRaccord(ch) {
  const S = ch.suitChariot, cle = clePlate(); S.updateWorldMatrix(true, false);
  const o = S.localToWorld(new THREE.Vector3(...RACCORD)), d = new THREE.Vector3(...SENS).transformDirection(S.matrixWorld);
  cle.position.copy(o); cle.rotation.y = Math.atan2(-d.z, d.x);
  return { cle, prise: s => o.clone().addScaledVector(d, s).setY(o.y + 0.012) };
}
/** Le gear box est à hauteur d'homme (tête en bas du mât) ; après « Sortir la tige » il est en haut, hors de portée. */
export const teteBasse = ch => { const f = ch.animCubex?.anim?.corps?.fut; return !f || f.getWorldPosition(new THREE.Vector3()).y < 1.3; };
