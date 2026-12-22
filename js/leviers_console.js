// leviers_console.js : ce que l'erreur D07 change à la console (« un levier en position engagée, un boyau en travers des
// leviers »). Avant, une poignée flottait à 16 cm de la console et un anneau rigide au-dessus d'elle ; les vrais leviers
// restaient droits (JC-G07). Le levier de gauche (pommeau en T) est détaché du dessus de la console pour pouvoir basculer, et le
// boyau est couché sur la façade, passé derrière un levier et devant l'autre, ses deux bouts au sol.
import * as THREE from '../vendor/three.module.min.js';
import { hauteurSol } from './sol.js';
import { sousGeometrie } from './decoupe.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), R = 0.018;   // rayon du boyau
// façade inclinée du pupitre (js/p3d/models/cubex-mri-5200/general.js, consoleIP67) : x le long de la face, y sa normale, z vers le bas
const KF = 0.000494, L = Math.hypot(0.32, 0.09), BAS = V(0.32 / L, -0.09 / L, 0), NORMALE = V(0.09 / L, 0.32 / L, 0);
const FACE = new THREE.Matrix4().makeBasis(V(0, 0, -1), NORMALE, BAS).setPosition(0, 0.109, 0);
const GAUCHE = [(215 - 495) * KF, (570 - 405) * KF], DROITE = [(795 - 495) * KF, (570 - 405) * KF];   // pied des deux leviers sur la face
export const BASCULE = -25 * Math.PI / 180;   // « pivoter un levier de 20 à 30° hors neutre » (fiche D07)

/** Rend { levier, boyau } : le levier (droit au départ) et le boyau (caché), dans la console `con`. */
export function leviersConsole(con) {
  con.updateWorldMatrix(true, true); const f = [con]; let p7 = null;
  while (f.length && !p7) { const o = f.shift(); if (o.userData.partRef === '7') p7 = o; else f.push(...o.children); }
  if (!p7) return null;
  const inv = p7.matrixWorld.clone().invert(), face = FACE.clone().invert(), M = new THREE.Matrix4(), pied = V(GAUCHE[0], 0.03, GAUCHE[1]).applyMatrix4(FACE);
  // ---- levier : triangles noirs au-dessus du soufflet de gauche, sortis du maillage de la façade
  const levier = new THREE.Group(); levier.name = 'Levier_Gauche'; levier.position.copy(pied); p7.add(levier);
  p7.traverse(m => {
    if (!m.isMesh || m.parent === levier || [].concat(m.material)[0].name !== 'black') return;
    const g = m.geometry, P = g.attributes.position, v = V(), c = V(); M.multiplyMatrices(inv, m.matrixWorld);
    const { geo, reste } = sousGeometrie(g, (...t) => { c.set(0, 0, 0); for (const i of t) c.add(v.fromBufferAttribute(P, i)); c.divideScalar(3).applyMatrix4(M).applyMatrix4(face); return c.y > 0.028 && Math.hypot(c.x - GAUCHE[0], c.z - GAUCHE[1]) < 0.045; });
    if (!geo.index.count) return;
    geo.applyMatrix4(M).translate(-pied.x, -pied.y, -pied.z); geo.computeBoundingBox(); geo.computeBoundingSphere(); g.setIndex(reste);   // repère du levier : son pied
    const l = new THREE.Mesh(geo, m.material); l.castShadow = m.castShadow; l.receiveShadow = m.receiveShadow; levier.add(l);
  });
  // ---- boyau : du sol, par-dessus le bord, derrière le levier de gauche (il le pousse), devant celui de droite, puis au sol
  const F = (x, y, z) => V(x, y, z).applyMatrix4(FACE), w = V(), auSol = (x, z) => { w.set(x, 0, z).applyMatrix4(p7.matrixWorld); w.y = hauteurSol(w.x, w.z) + R + 0.003; return w.applyMatrix4(inv).clone(); };
  const pts = [auSol(0.78, 0.36), auSol(0.45, 0.47), auSol(0.2, 0.42), V(0.07, -0.45, 0.335), V(0.05, -0.03, 0.296), V(0.03, 0.035, 0.262), F(-0.2275, 0.006, 0.012), F(-0.2, 0.0215, 0.022),
    F(GAUCHE[0], 0.0215, GAUCHE[1] - 0.043), F(-0.06, 0.0285, 0.055), F(0, 0.0315, 0.078), F(0.06, 0.0315, 0.1), F(DROITE[0], 0.0215, DROITE[1] + 0.045),
    F(0.2, 0.0215, 0.137), F(0.2275, 0.006, 0.143), V(0.155, 0.035, -0.262), V(0.165, -0.03, -0.296), V(0.2, -0.45, -0.335), auSol(0.33, -0.42), auSol(0.6, -0.52), auSol(0.95, -0.47)];
  const boyau = new THREE.Group(); boyau.name = 'Boyau_Sur_Leviers'; boyau.visible = false; p7.add(boyau);
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), tube = new THREE.Mesh(new THREE.TubeGeometry(c, 160, R, 10), new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8 })); boyau.add(tube);
  const embout = new THREE.MeshStandardMaterial({ color: 0x9a9a96, metalness: 0.9, roughness: 0.35 });
  for (const t of [0, 1]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.07, 12), embout); e.position.copy(c.getPointAt(t)); e.quaternion.setFromUnitVectors(V(0, 1, 0), c.getTangentAt(t)); boyau.add(e); }
  boyau.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return { levier, boyau };
}
