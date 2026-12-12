// Copie pour le jeu de src/anim/cubex-transport.js (pieces-3d), sans les boyaux de raccordement F04 ni la
// scène du site (le jeu a ses propres boyaux simulés et ses détails Unreal, qui suivent le mât dans scene.js).
// Animation « Replier et déplier le mât » de la Cubex MRI 5200 :
// passage de la position de transport (mât couché vers l'arrière sur le toit) à la position de
// forage (mât debout, pied au sol), puis le retour en position de transport.
//
// Cinématique (manuel de la Cubex : F03, F04, F08, F14, F17 ; photos de terrain du mât replié) :
//   - le mât est boulonné sur la plaque d'extension F17, elle-même sur la bride (23) de
//     l'actionneur rotatif (15) ; l'actionneur tourne autour du tourillon transversal (axe Z),
//     au sommet des joues noires du support coulissant (25) ;
//   - les deux vérins de bascule (24, « dump cylinders ») poussent les leviers (17) calés sur le
//     tourillon : ils couchent le mât de 90° vers l'arrière, sur le toit, ou le relèvent ;
//   - le vérin d'avance d'extension (F14 rep. 6) fait glisser le mât sur la plaque F17 : il
//     pose le pied au sol pour forer et le remonte d'environ 60 cm avant de coucher le mât
//     (sinon le pied toucherait le sol en pivotant).
// L'actionneur rotatif (inclinaison de côté) et la glissière latérale ne servent pas au repli.
//
// Simulation continue, sans boucle : la séquence part du transport et y revient ; rien
// n'apparaît ni ne disparaît. Les boyaux qui vont de la machine au mât suivent le mouvement.
import * as THREE from 'three';
import * as S from '../viewer/shapes.js';
import { FRAME } from '../models/cubex-mri-5200/frame.js';
import { EXT_FORAGE, EXT_TRANSPORT } from '../models/cubex-mri-5200/general.js';

/** Bascule du mât en position de transport (rad, vers l'arrière). */
export const BASCULE_TRANSPORT = Math.PI / 2;

/** Étapes : début (s), durée (s), titre, texte, et l'état visé à la fin (bascule 0..1, extension 0..1). */
export const ETAPES = [
  { t: 0, d: 3, titre: 'Position de transport', texte: 'Mât couché vers l\'arrière sur le toit, pied remonté. La tête de rotation est sur le dessus, du côté avant.' },
  { t: 3, d: 9, titre: 'Relever le mât', texte: 'Les deux vérins de bascule sortent et poussent les leviers calés sur le tourillon : l\'actionneur rotatif et le mât pivotent de 90° jusqu\'à la verticale.' },
  { t: 12, d: 6, titre: 'Descendre le pied au sol', texte: 'Le vérin d\'avance d\'extension fait glisser le mât sur la plaque F17 : le pied descend d\'environ 60 cm et s\'appuie au sol.' },
  { t: 18, d: 3, titre: 'Prêt à forer', texte: 'Mât debout, pied au sol. L\'actionneur rotatif peut maintenant incliner le mât pour l\'angle du trou.' },
  { t: 21, d: 6, titre: 'Remonter le pied', texte: 'Pour le transport, le vérin d\'extension remonte d\'abord le mât sur sa plaque : le pied quitte le sol pour ne pas le toucher en pivotant.' },
  { t: 27, d: 9, titre: 'Coucher le mât sur le toit', texte: 'Les vérins de bascule rentrent : le mât pivote vers l\'arrière et se couche au-dessus du toit, pied vers l\'avant.' },
  { t: 36, d: 2, titre: 'Prêt pour le transport', texte: 'Mât replié : la machine peut se déplacer.' },
];
export const DUREE = ETAPES.at(-1).t + ETAPES.at(-1).d;

const lisse = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const phase = (t, i) => lisse((t - ETAPES[i].t) / ETAPES[i].d);

/** État de la machine à l'instant t : bascule (rad) et position de la plaque F17 sur le mât (m). */
export function etat(t) {
  const releve = phase(t, 1), descend = phase(t, 2), remonte = phase(t, 4), couche = phase(t, 5);
  const b = (1 - releve) + couche; // 1 : transport, 0 : debout
  const e = descend * (1 - remonte); // 1 : pied au sol
  return {
    bascule: b * BASCULE_TRANSPORT,
    extension: EXT_TRANSPORT + e * (EXT_FORAGE - EXT_TRANSPORT),
    bouge: (t > ETAPES[1].t && t < ETAPES[2].t + ETAPES[2].d) || (t > ETAPES[4].t && t < ETAPES[5].t + ETAPES[5].d),
  };
}

export function etapeA(t) {
  let i = 0;
  ETAPES.forEach((e, k) => { if (t >= e.t) i = k; });
  return i;
}

const enfant = (noeud, ref) => (noeud?.children || []).filter((c) => c.userData.partRef === ref);

// ---------------------------------------------------------------------------- vérins

/**
 * Vérin télescopique entre deux axes : fût (avec œil de fond) posé sur l'axe A, tige (avec œil)
 * posée sur l'axe B ; la tige coulisse dans le fût. axe : direction des axes d'articulation.
 */
function verinTelescopique({ rFut, rTige, lFut, lTige, axe, matFut = 'red' }) {
  const fut = new THREE.Group(), tige = new THREE.Group();
  fut.add(S.at(S.shell(rFut, rFut * 0.8, lFut - rFut, matFut, { axis: 'x' }), [lFut / 2 + rFut * 0.3, 0, 0]));
  fut.add(S.at(S.cyl(rFut * 1.1, rFut * 0.5, matFut, { axis: 'x' }), [rFut * 0.55, 0, 0]));
  fut.add(S.at(S.ring(rFut * 1.1, rTige * 1.05, rFut * 0.45, matFut, { axis: 'x' }), [lFut + rFut * 0.1, 0, 0]));
  fut.add(S.at(S.ring(rFut * 0.78, rFut * 0.32, rFut * 0.7, matFut, { axis: 'z' }), [0, 0, 0]));
  // Orifices d'alimentation côté fond et côté tige.
  for (const x of [rFut * 1.4, lFut - rFut * 0.9]) fut.add(S.at(S.cyl(rFut * 0.22, rFut * 0.5, 'steel'), [x, rFut * 1.15, 0]));
  tige.add(S.at(S.cyl(rTige, lTige, 'chrome', { axis: 'x' }), [-lTige / 2, 0, 0]));
  tige.add(S.at(S.ring(rTige * 1.55, rTige * 0.62, rTige * 1.3, 'darkSteel', { axis: 'z' }), [0, 0, 0]));
  tige.add(S.at(S.cyl(rTige * 1.25, rTige * 0.5, 'darkSteel', { axis: 'x', seg: 6 }), [-rTige * 1.7, 0, 0]));
  const ax = new THREE.Vector3(...axe).normalize();
  const m = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  return {
    fut,
    tige,
    /** Place le vérin entre les axes A (fût) et B (tige), vecteurs du repère parent. */
    poser(A, B) {
      x.subVectors(B, A).normalize();
      z.copy(ax).addScaledVector(x, -ax.dot(x)).normalize();
      y.crossVectors(z, x);
      m.makeBasis(x, y, z);
      fut.quaternion.setFromRotationMatrix(m);
      tige.quaternion.copy(fut.quaternion);
      fut.position.copy(A);
      tige.position.copy(B);
    },
  };
}

// ---------------------------------------------------------------------------- machine

/**
 * Rend mobile le repli du mât d'un modèle F04 de la Cubex 5200 (racine de buildProcedural).
 * Rend { poser(etat), extra } ; extra : objets ajoutés (vérins, boyaux), pour l'export.
 * La pose de repos des pièces (positions du modèle) doit être celle du forage.
 */
export function animerTransport(root) {
  const C = new THREE.Vector3(FRAME.actuator.x, FRAME.actuator.y, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const f08 = enfant(root, '5')[0];
  const mast = enfant(root, 'F14')[0];
  if (!f08 || !mast) throw new Error('Cubex 5200 : châssis F08 ou mât F14 introuvable');
  const f17 = enfant(mast, '5')[0];
  const extra = new THREE.Group();
  extra.name = 'animation-transport';
  root.add(extra);

  // Pièces qui tournent avec le mât autour du tourillon : actionneur, leviers, brides, axes des leviers.
  const tournent = f08.children.filter((c) => ['15', '17', '22', '23'].includes(c.userData.partRef)
    || (c.userData.partRef === '16' && c.userData.oeil === 'levier'));
  const q0 = new Map([...tournent, mast].map((p) => [p, p.quaternion.clone()]));
  // Positions de repos (pose de forage), prises une fois : la visionneuse les remet (basePos), le jeu non.
  const p0 = new Map();
  const base = (p) => {
    if (!p0.has(p)) p0.set(p, (p.userData.basePos || p.position).clone());
    return p0.get(p);
  };

  // Vérins de bascule (24) remplacés par des vérins télescopiques ; valves (14) sur le fût.
  const Lp = new THREE.Vector3(C.x + FRAME.dumpBase.x, C.y + FRAME.dumpBase.y, 0);
  const lev = new THREE.Vector3(FRAME.dumpLever.x, FRAME.dumpLever.y, 0);
  const dLong = lev.clone().sub(new THREE.Vector3(FRAME.dumpBase.x, FRAME.dumpBase.y, 0)).length();
  const dCourt = lev.clone().applyAxisAngle(Z, BASCULE_TRANSPORT).sub(new THREE.Vector3(FRAME.dumpBase.x, FRAME.dumpBase.y, 0)).length();
  const lFutB = 0.44;
  const bascule = f08.children.filter((c) => c.userData.partRef === '24').map((c) => {
    c.visible = false;
    const z = (c.userData.cote || Math.sign(c.position.z) || 1) * 0.31;
    const v = verinTelescopique({ rFut: 0.035, rTige: 0.0193, lFut: lFutB, lTige: Math.min(dCourt - 0.03, dLong - lFutB + 0.07), axe: [0, 0, 1] });
    f08.add(v.fut, v.tige);
    return { v, z };
  });
  const valves = f08.children.filter((c) => c.userData.partRef === '14').map((p) => ({ p, q: p.quaternion.clone() }));
  for (const p of [...tournent, ...valves.map((v) => v.p), mast]) base(p);
  const f17x = f17 ? base(f17).x : 0;
  const ang0 = Math.atan2(C.y + lev.y - Lp.y, C.x + lev.x - Lp.x);

  // Vérin d'avance d'extension (F14 rep. 6) : fût sous la patte de F17, tige vers le pied du mât.
  const e6 = enfant(mast, '6')[0];
  if (e6) e6.visible = false;
  const lFutE = 0.7;
  const ram = verinTelescopique({ rFut: 0.04, rTige: 0.022, lFut: lFutE, lTige: EXT_TRANSPORT + 0.15 - 0.03, axe: [0, 1, 0] });
  mast.add(ram.fut, ram.tige);
  const PIED = new THREE.Vector3(0.02, -0.185, -0.36);

  // Repère du mât en position de forage, et sa matrice courante.
  const mastPos0 = base(mast).clone(), mastQ0 = q0.get(mast);
  const M0 = new THREE.Matrix4().compose(mastPos0, mastQ0, new THREE.Vector3(1, 1, 1));
  const M0i = M0.clone().invert();
  const R = new THREE.Quaternion(), D = new THREE.Matrix4(), v = new THREE.Vector3();
  const axeMat = new THREE.Vector3(1, 0, 0).applyQuaternion(mastQ0);

  function poser({ bascule: th, extension: ext }) {
    R.setFromAxisAngle(Z, th);
    // Actionneur, leviers, brides : rotation autour du tourillon.
    for (const p of tournent) {
      p.position.copy(base(p)).sub(C).applyQuaternion(R).add(C);
      p.quaternion.copy(R).multiply(q0.get(p));
    }
    // Mât : glisse sur F17 (qui reste sur la bride), puis tourne avec l'actionneur.
    const glisse = EXT_FORAGE - ext;
    mast.position.copy(mastPos0).addScaledVector(axeMat, glisse).sub(C).applyQuaternion(R).add(C);
    mast.quaternion.copy(R).multiply(mastQ0);
    if (f17) f17.position.x = f17x - glisse;
    // Vérin d'extension : fût sur la patte de F17, tige au bloc de pied.
    ram.poser(new THREE.Vector3(ext + 0.17, -0.185, -0.36), PIED);
    // Vérins de bascule : fût sur l'œil bas (fixe), tige au bout du levier.
    const bout = lev.clone().applyQuaternion(R).add(C);
    for (const { v: vb, z } of bascule) vb.poser(new THREE.Vector3(Lp.x, Lp.y, z), new THREE.Vector3(bout.x, bout.y, z));
    const da = Math.atan2(bout.y - Lp.y, bout.x - Lp.x) - ang0;
    const Rv = new THREE.Quaternion().setFromAxisAngle(Z, da);
    for (const { p, q } of valves) {
      p.position.copy(base(p)).sub(Lp).applyQuaternion(Rv).add(Lp);
      p.quaternion.copy(Rv).multiply(q);
    }
  }

  // Objets que l'animation déplace (le jeu ne doit pas les fusionner avec le décor fixe).
  const mobiles = [...tournent, ...valves.map((x) => x.p), mast, extra, ...bascule.flatMap(({ v: vb }) => [vb.fut, vb.tige])];
  // (jeu v68) Tous les nœuds que poser() déplace, rangés par corps rigide (nœuds qui bougent toujours du même
  // mouvement), y compris ce qui bouge à l'intérieur du mât : F17 qui reste sur la bride, vérin d'extension.
  // Le jeu regroupe les pièces de chaque corps en un maillage par matériau.
  const corps = [tournent, valves.map((x) => x.p), [mast], [extra], bascule.map(({ v: vb }) => vb.fut), bascule.map(({ v: vb }) => vb.tige),
    f17 ? [f17] : [], [ram.fut], [ram.tige]].filter((E) => E.length);
  return { poser, extra, mobiles, corps };
}
