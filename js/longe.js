// longe.js : le harnais pendu au mur (pendHarnais) et sa longe (accrocheLonge).
// La longe antichute pend de l'anneau dorsal du harnais. Elle tenait debout toute seule à côté de lui, son crochet en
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

// ---------- harnais pendu au mur ----------
// Le modèle est un harnais porté. Au mur, sans personne dedans, son devant restait à 30 cm du dos et ses deux cuissardes tenaient à
// plat dans le vide, ouvertes comme des cerceaux (JC-G15). Accroché par son anneau dorsal, il pend : le devant se rabat contre le
// dos, et chaque cuissarde tombe droit sous sa boucle, au bout de la sangle de devant. Repère du harnais, en m : x le long du mur,
// y vers le haut, z vers la galerie ; l'anneau dorsal, la plaque et les sangles du dos (z < DOS) ne bougent pas.
const DOS = -0.085, REPLI = 0.2;            // devant de la plaque dorsale ; part de l'épaisseur qui reste au-delà
// cuissarde qui pend, vue par la tranche : (écart au mur, hauteur) depuis la boucle, jusqu'au pli du bas et retour
const GOUTTE = [[0, 0.003], [-0.008, -0.04], [-0.012, -0.1], [-0.012, -0.17], [-0.018, -0.225], [-0.036, -0.25], [-0.054, -0.225], [-0.06, -0.17], [-0.05, -0.1], [-0.024, -0.04]];
const BIAIS = 0.45;                         // chacune se tourne un peu de son côté (rad), comme une sangle raide

// numéros des sommets de chaque morceau d'un seul tenant (sommets au même endroit : soudés)
function morceaux(g) {
  const P = g.attributes.position, n = P.count, I = g.index, pere = Int32Array.from({ length: n }, (_, i) => i), la = new Map(), M = new Map();
  const tete = i => { while (pere[i] !== i) i = pere[i] = pere[pere[i]]; return i; }, soude = (i, j) => { pere[tete(i)] = tete(j); };
  for (let i = 0; i < n; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map(x => Math.round(x * 1e4)).join(); if (la.has(k)) soude(i, la.get(k)); else la.set(k, i); }
  for (let k = 0; k + 2 < I.count; k += 3) { soude(I.getX(k), I.getX(k + 1)); soude(I.getX(k + 1), I.getX(k + 2)); }
  for (let i = 0; i < n; i++) { const t = tete(i); if (!M.has(t)) M.set(t, []); M.get(t).push(i); }
  return [...M.values()];
}

/**
 * Déroule un anneau de sangle à plat (sommets S, milieu c) en une goutte qui pend de F, sa boucle étant à l'angle a0 : mêmes
 * sommets, même longueur de sangle, même épaisseur, même motif ; seule la ligne que la sangle suit change.
 */
function pendAnneau(g, S, c, a0, F, biais, goutte) {
  const P = g.attributes.position, N = g.attributes.normal, v = V(), n = V(), Q = S.map(i => { v.fromBufferAttribute(P, i).sub(c); return { i, a: Math.atan2(v.z, v.x), r: Math.hypot(v.x, v.z), y: v.y }; });
  // l'anneau est un peu ovale, et penché : rayon et hauteur du milieu de la sangle, à chaque angle
  const moy = f => Q.reduce((s, q) => s + f(q), 0) / Q.length, r0 = moy(q => q.r), y0 = moy(q => q.y), rc = 2 * moy(q => q.r * Math.cos(2 * q.a)), rs = 2 * moy(q => q.r * Math.sin(2 * q.a)), yc = 2 * moy(q => q.y * Math.cos(q.a)), ys = 2 * moy(q => q.y * Math.sin(q.a));
  const k = goutte.length - 1, L = goutte.reduce((s, p, i) => s + (i ? p.distanceTo(goutte[i - 1]) : 0), 0), ech = 2 * Math.PI * r0 / L, p = V(), t = V();
  const A = V(Math.sin(biais), 0, Math.cos(biais)), W = V(-A.z, 0, A.x), T = V(), D = V();   // A : écart au mur ; W : largeur de la sangle
  for (const { i, a, r, y } of Q) {
    const u = (((a - a0) / (2 * Math.PI)) % 1 + 1) % 1 * k, j = Math.min(k - 1, Math.floor(u)), va = m => goutte[(m + k) % k];
    p.lerpVectors(goutte[j], goutte[j + 1], u - j); t.subVectors(va(j + 1), va(j - 1)).lerp(v.subVectors(va(j + 2), va(j)), u - j).normalize();
    T.copy(A).multiplyScalar(t.x).setY(t.y); D.copy(A).multiplyScalar(-t.y).setY(t.x);      // le long de la sangle ; vers le dehors de la goutte
    v.copy(F).addScaledVector(A, p.x * ech).addScaledVector(D, r - r0 - rc * Math.cos(2 * a) - rs * Math.sin(2 * a)).addScaledVector(W, y - y0 - yc * Math.cos(a) - ys * Math.sin(a)); v.y += p.y * ech;
    P.setXYZ(i, v.x, v.y, v.z); n.fromBufferAttribute(N, i);
    v.copy(T).multiplyScalar(n.z * Math.cos(a) - n.x * Math.sin(a)).addScaledVector(D, n.x * Math.cos(a) + n.z * Math.sin(a)).addScaledVector(W, n.y).normalize(); N.setXYZ(i, v.x, v.y, v.z);
  }
}

/** Pend le harnais au mur. Rend { pendu, porte } : cette forme, et celle du modèle, cachée, que l'aide-foreur met sur son dos (D19). */
export function pendHarnais(harnais) {
  harnais.updateWorldMatrix(true, true); const porte = harnais.getObjectByName('SM_SEC_P09_Harnais_1'); if (!porte) return null;
  const inv = harnais.matrixWorld.clone().invert(), pendu = new THREE.Group(), v = V(), n = V(), M = []; pendu.name = 'Harnais_Pendu';
  porte.traverse(m => { if (m.isMesh) M.push({ m, g: sousGeometrie(m.geometry, () => true).geo.applyMatrix4(inv.clone().multiply(m.matrixWorld)) }); });
  const boiteDe = (g, S, garde = () => true) => { const b = new THREE.Box3(); for (const i of S) if (garde(v.fromBufferAttribute(g.attributes.position, i))) b.expandByPoint(v); return b; };
  const L = M.flatMap(({ g }) => morceaux(g).map(S => { const b = boiteDe(g, S); return { g, S, b, c: b.getCenter(V()), t: b.getSize(V()) }; }));
  const plat = z => (z > DOS ? DOS + (z - DOS) * REPLI : z), proche = (T, c, ou = x => x) => T.reduce((a, b) => (ou(b).distanceTo(c) < ou(a).distanceTo(c) ? b : a));
  // une cuissarde : l'anneau, puis tout près de lui sa boucle (cadre et barrette de métal) et le bout de sangle qui en pend
  const anneaux = L.filter(x => x.t.x > 0.12 && x.t.z > 0.12 && x.t.y < 0.12), petits = L.filter(x => !anneaux.includes(x) && x.b.max.y < 0.2 && x.c.z > DOS), estBoucle = x => x.t.y < 0.08;
  for (const x of petits) { x.de = proche(anneaux, x.c, a => a.c); if (estBoucle(x)) (x.de.boucle ||= new THREE.Box3()).union(x.b); }
  if (anneaux.length !== 2 || anneaux.some(a => !a.boucle)) return null;   // un autre modèle : il reste comme il est
  // la boucle remonte au bout de la sangle de devant, et tout ce qui en pend avec elle
  const bouts = L.filter(x => x.t.y > 0.3).map(x => { const b = boiteDe(x.g, x.S, p => p.y < x.b.min.y + 0.012); return b.getCenter(V()).setY(b.min.y); });
  for (const a of anneaux) { a.m = a.boucle.getCenter(V()); a.d = proche(bouts, a.m).clone().sub(a.m).setZ(0); a.d.y -= 0.0135; }
  const goutte = new THREE.CatmullRomCurve3(GOUTTE.map(([e, h]) => V(e, h, 0)), true, 'centripetal').getSpacedPoints(80);
  for (const x of L) {
    const P = x.g.attributes.position, N = x.g.attributes.normal, { m, d } = x.de || x;
    if (x.m) { pendAnneau(x.g, x.S, x.c, Math.atan2(m.z - x.c.z, m.x - x.c.x), V(m.x, m.y, plat(m.z)).add(d), x === anneaux[0] ? BIAIS : -BIAIS, goutte); continue; }
    for (const i of x.S) {
      v.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i); if (v.z > DOS) n.z /= REPLI; v.z = plat(v.z);
      // la cuissarde passe de haut en bas dans sa boucle, et non plus de côté : la boucle a tourné d'un quart de tour avec elle
      if (m && estBoucle(x)) { v.set(m.x - (v.y - m.y), m.y + (v.x - m.x), v.z); n.set(-n.y, n.x, n.z); } else if (m) v.z += 0.006;   // le bout de sangle passe par-dessus
      if (d) v.add(d); n.normalize(); P.setXYZ(i, v.x, v.y, v.z); N.setXYZ(i, n.x, n.y, n.z);
    }
  }
  for (const { m, g } of M) { const x = new THREE.Mesh(borne(g), m.material); x.name = m.name + '_Pendu'; x.castShadow = m.castShadow; x.receiveShadow = m.receiveShadow; pendu.add(x); }
  harnais.add(pendu); porte.visible = false; return { pendu, porte };
}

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
