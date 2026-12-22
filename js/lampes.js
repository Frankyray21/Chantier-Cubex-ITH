// lampes.js : ce qui porte les lampes. Quatre ampoules nues brillaient en plein vide au milieu de la galerie, trois
// projecteurs flottaient sous la voûte et la lampe DEL de la foreuse à 30 cm de la pièce la plus proche (JC-G11).
import * as THREE from '../vendor/three.module.min.js';

const ROC = 5.0;   // le treillis de la voûte est entre 4,6 et 4,8 m : le haut des fils et des tiges finit dans le roc
const Y = new THREE.Vector3(0, 1, 0);
const pose = (parent, geo, mat, p, q) => { const m = new THREE.Mesh(geo, mat); m.position.copy(p); if (q) m.quaternion.copy(q); parent.add(m); return m; };
// barre ronde de a à b
function barre(parent, a, b, r, mat, n = 8) {
  const d = b.clone().sub(a), L = d.length();
  return pose(parent, new THREE.CylinderGeometry(r, r, L, n), mat, a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(Y, d.divideScalar(L)));
}

/** Ampoule nue (centre p) : sa douille, et le fil qui la pend à la voûte. */
export function pendAmpoule(parent, p, mat) {
  const a = y => new THREE.Vector3(p.x, y, p.z);
  barre(parent, a(p.y + 0.036), a(p.y + 0.115), 0.024, mat, 12); barre(parent, a(p.y + 0.11), a(ROC), 0.006, mat, 6);
}

/** Projecteur (boîtier de 28 × 20 × 34 cm, orienté comme son faisceau) : l'étrier où il bascule, et la tige qui le pend à la voûte. */
export function pendProjecteur(parent, boite, mat) {
  boite.updateMatrix(); const u = new THREE.Vector3(1, 0, 0).applyQuaternion(boite.quaternion).setY(0).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), u), c = boite.position, haut = 0.225;
  for (const s of [-1, 1]) pose(parent, new THREE.BoxGeometry(0.008, haut + 0.03, 0.04), mat, c.clone().addScaledVector(u, s * 0.144).add(new THREE.Vector3(0, haut / 2 - 0.011, 0)), q);
  pose(parent, new THREE.BoxGeometry(0.296, 0.008, 0.04), mat, c.clone().add(new THREE.Vector3(0, haut, 0)), q);
  barre(parent, c.clone().setY(c.y + haut), c.clone().setY(ROC), 0.012, mat);
}

/**
 * Lampe DEL de la foreuse : elle suit la tête de rotation (Cubex_Suit_Chariot), sur le bout de tube de son dos. Un mât d'acier la
 * porte, debout sur la plaque de la tête (F16, repère 7), à l'écart des boyaux. Coordonnées du modèle, tête à sa place d'origine.
 */
export function porteLampeTete(suitChariot, mat) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), g = new THREE.Group(); g.name = 'Lampe_DEL_Support'; suitChariot.add(g);
  const pied = V(6.547, 2.298, -0.633), haut = V(6.547, 2.992, -0.633);
  barre(g, pied, haut.clone().setY(3.0), 0.014, mat, 10); barre(g, haut, V(6.637, 2.992, -0.699), 0.012, mat);
  pose(g, new THREE.BoxGeometry(0.07, 0.008, 0.05), mat, pied.clone().setY(2.305));
  g.traverse(o => { if (o.isMesh) { o.userData.anime = true; o.castShadow = o.receiveShadow = true; } });
  return g;
}
