// longe.js : la longe antichute pend de l'anneau dorsal du harnais. Elle tenait debout toute seule à côté de lui, son crochet en
// l'air à 1,46 m du sol, et restait là quand l'aide mettait le harnais (erreur D19) : c'est l'endroit même que la fiche fait
// regarder (JC-G06). Le crochet du haut et l'absorbeur montent d'un bloc jusqu'à l'anneau ; la sangle pend droit ; le grand
// crochet du bout, qui était couché sous le gravier, pend au bout de la sangle. Le tout suit le harnais.
import * as THREE from '../vendor/three.module.min.js';
import { sousGeometrie } from './decoupe.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const BAS = 0.64, PLI = 1.2;   // bout de la sangle et endroit où elle plie sur les reins (m du sol, harnais au mur)

const chaque = (m, f) => { const P = m.geometry.attributes.position, v = V(); for (let i = 0; i < P.count; i++) f(v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld)); };
const boite = (m, garde = () => true) => { const b = new THREE.Box3(); chaque(m, v => { if (garde(v)) b.expandByPoint(v); }); return b; };
const borne = g => { g.computeBoundingBox(); g.computeBoundingSphere(); return g; };

/** Pend la longe au harnais. Rend sa moitié du bas (sangle et grand crochet), un groupe articulé au pli : D19 la remet d'aplomb. */
export function accrocheLonge(harnais, longe) {
  harnais.updateWorldMatrix(true, true); longe.updateWorldMatrix(true, true);
  const L = k => longe.getObjectByName('SM_SEC_P09_Longe_1_' + k), metal = L(1), sangle = L(10), boucles = harnais.getObjectByName('SM_SEC_P09_Harnais_1_11');
  if (!metal || !sangle || !boucles) return null;
  // anneau dorsal : la plus haute des pièces de métal du harnais ; crochet du haut : ce que la longe a de plus haut
  const hA = boite(boucles).max.y, A = boite(boucles, v => v.y > hA - 0.03).getCenter(V()), hC = boite(metal).max.y, C = boite(metal, v => v.y > hC - 0.03).getCenter(V());
  const T = V(A.x - C.x, hA + 0.01 - hC, A.z - C.z);   // le haut du crochet passe par-dessus la barre de l'anneau
  const hS = boite(sangle).max.y, S = boite(sangle, v => v.y > hS - 0.02).getCenter(V()).add(T);
  // crochet du bout, couché au sol : son œil (côté sangle) et l'autre extrémité donnent son axe ; on le met debout, tête en bas
  const oeil = boite(metal, v => v.y < 0.2 && v.z < -2.851 && v.x > 1.955).getCenter(V()), a = V(), d = V(); chaque(metal, v => { if (v.y < 0.2 && d.subVectors(v, oeil).setY(0).length() > a.length()) a.copy(d); }); a.normalize();
  const n = V(0, 1, 0), tourne = new THREE.Matrix4().makeBasis(a, n, a.clone().cross(n)).invert().premultiply(new THREE.Matrix4().makeBasis(V(0, -1, 0), V(0, 0, 1), V(-1, 0, 0)));
  // ---- moitié du bas : repère au pli, axes du monde
  const bas = new THREE.Group(); bas.name = 'Longe_Bas'; bas.position.set(S.x, PLI, S.z);
  const P = metal.geometry.attributes.position, sol = i => V().fromBufferAttribute(P, i).applyMatrix4(metal.matrixWorld).y < 0.2, { geo, reste } = sousGeometrie(metal.geometry, sol);
  geo.applyMatrix4(metal.matrixWorld).translate(-oeil.x, -oeil.y, -oeil.z).applyMatrix4(tourne).translate(0, BAS - 0.012 - PLI, 0);
  const haut = sousGeometrie(metal.geometry, i => !sol(i)).geo; metal.geometry = borne(haut.applyMatrix4(metal.matrixWorld).translate(T.x, T.y, T.z).applyMatrix4(metal.matrixWorld.clone().invert()));
  for (const k of [8, 9]) if (L(k)) { const m = L(k), g = sousGeometrie(m.geometry, () => true).geo; m.geometry = borne(g.applyMatrix4(m.matrixWorld).translate(T.x, T.y, T.z).applyMatrix4(m.matrixWorld.clone().invert())); }
  // sangle de 26 mm en deux longueurs ; le motif garde sa grandeur (20 par mètre)
  const ruban = (y0, y1) => { const h = y1 - y0, g = new THREE.BoxGeometry(0.026, h, 0.004), uv = g.attributes.uv, Q = g.attributes.position; for (let i = 0; i < Q.count; i++) uv.setXY(i, (h / 2 - Q.getY(i)) * 20, Q.getX(i) / 0.026 + 0.5); return g.translate(0, (y0 + y1) / 2, 0); };
  sangle.geometry = borne(ruban(PLI - 0.003, hS + T.y).translate(S.x, 0, S.z).applyMatrix4(sangle.matrixWorld.clone().invert()));
  for (const [g, m] of [[geo, metal], [ruban(BAS - PLI, 0.003), sangle]]) { const x = new THREE.Mesh(borne(g), m.material); x.castShadow = m.castShadow; x.receiveShadow = m.receiveShadow; bas.add(x); }
  harnais.attach(longe); harnais.parent.add(bas); harnais.attach(bas); return reste.length ? bas : null;
}
