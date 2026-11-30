// cycle.js : arrachement des tiges, tige après tige (suite de « Sortir la tige »).
// « Tige suivante » : la tête descend sur la tige restée dans les tables, visse le saver sub dans sa boîte,
// les tables s'ouvrent, la tête remonte le train d'une longueur de tige (la tige suivante sort du trou),
// puis les tables se referment sur la coche de la tige suivante. « Dévisser la tige » rejoue alors le dévissage
// du joint tige sur tige par la tête (comme la première fois), et « Sortir la tige » la range au rack.
// Simulation continue : chaque tige garde sa place ; celles du trou étaient déjà là, sous le plancher.
import * as THREE from '../vendor/three.module.min.js';
import { MAST } from './p3d/models/cubex-mri-5200/mast.js';
import { TIGE } from './p3d/models/train-forage-ith/forme.js';

export const L_TIGE = TIGE.longueurs[5] / 1000;
const SAVER_BAS = 0.304;
const PAS = 25.4 / 5 / 1000;
const TOURS = 15;                 // tours d'un joint de tiges (comme cubex-mat.js)
const DEGAGE = 0.2;               // levée de la tige du haut une fois le joint libre
const OPEN = 0.7;                 // ouverture des tables (rad)
const lisse = k => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const lin = k => Math.min(1, Math.max(0, k));
const AX = new THREE.Vector3(1, 0, 0);

// outils communs : tête (course dx, angle du saver sub), tables (ouverture 0 à 1), tige (pied x, rotation propre)
export function outils(anim) {
  const { cx } = { cx: MAST.carriageX };
  const { chariot, saver, fut, bascule, verins } = anim.corps;
  return {
    tete(dx, ang) {
      for (const { p, base } of chariot) p.position.copy(base).addScaledVector(AX, dx);
      fut.position.set(cx + dx, 0, 0);
      if (saver) saver.rotation.x = ang;
    },
    tables(f) {
      const a = OPEN * f;
      for (const { p, s } of bascule) p.rotation.x = s * a;
      for (const v of verins) { const d = v.bout(a).sub(v.A); v.p.rotation.x = Math.atan2(d.z, d.y); v.p.scale.set(1, d.length() / v.l0, 1); }
    },
    tige(r, x, spin) { r.g.position.set(x, MAST.rodY, 0); r.mesh.rotation.y = spin; },
    dxDe: xh => xh + L_TIGE + SAVER_BAS - cx,     // course de la tête quand le pied de la tige vissée est en xh
  };
}

// le foreur tient les leviers pendant les mouvements (fondu au début et à la fin)
function leviers(ch, t, D) {
  const w = lisse(t / 0.7) * (1 - lisse((t - D + 0.7) / 0.7));
  if (Math.abs(w - (ch.foreur.userData.wLeviers ?? -1)) > 1e-3) { ch.foreur.userData.wLeviers = w; ch.posture(ch.foreur, 'debout', null, 'mains', w); }
}

const etapes = (L) => { let t = 0; return L.map(e => { const r = { ...e, t }; t += e.d; return r; }); };

/**
 * cyc : { joint, bas: { g, mesh, spin } (tige prise dans les tables, épaulement au joint), dx, ang (tête au départ) }.
 * dessous : tige suivante, déjà dans le trou sous la tige du bas.
 */
export function remonteTrain(ch, anim, cyc, dessous) {
  const O = outils(anim), xb = cyc.joint;
  const ET = etapes([
    { d: 4, titre: 'Descendre la tête', texte: 'Le foreur descend la tête jusqu\'à ce que le saver sub touche la boîte de la tige restée dans les tables.' },
    { d: 6, titre: 'Visser le saver sub', texte: 'Rotation à droite, lente : le saver sub se visse dans la tige, retenue par les tables, jusqu\'à ce que les filets soient accotés.' },
    { d: 3.5, titre: 'Ouvrir les tables', texte: 'Les vérins ouvrent les deux moitiés de table : le train pend maintenant à la tête.' },
    { d: 6, titre: 'Remonter le train', texte: 'L\'avance remonte le train d\'une longueur de tige (5 pi) : la tige suivante sort du trou.' },
    { d: 3.5, titre: 'Fermer les tables', texte: 'Les tables se referment sur la coche de la tige suivante. Le joint est prêt à dévisser.' },
  ]);
  const D = ET.at(-1).t + ET.at(-1).d, k = (t, i) => (t - ET[i].t) / ET[i].d;
  const dxC = O.dxDe(xb - L_TIGE) + TOURS * PAS;          // saver sub au contact de la boîte (filet pas encore engagé)
  const dxV = dxC - TOURS * PAS, angV = cyc.ang - TOURS * Math.PI * 2;
  const fin = { dx: dxV + L_TIGE, ang: angV };
  function poser(t, seulMachine = false) {
    let dx = cyc.dx, ang = cyc.ang, ouv = 0, monte = 0;
    if (t < ET[1].t) dx = cyc.dx + (dxC - cyc.dx) * lisse(k(t, 0));
    else if (t < ET[2].t) { const v = lin(k(t, 1)); dx = dxC - TOURS * PAS * v; ang = cyc.ang - TOURS * Math.PI * 2 * lisse(v); }
    else {
      dx = dxV; ang = angV;
      if (t < ET[3].t) ouv = lisse(k(t, 2));
      else if (t < ET[4].t) { ouv = 1; monte = lisse(k(t, 3)); }
      else { monte = 1; ouv = 1 - lisse(k(t, 4)); }
      dx += monte * L_TIGE;
    }
    O.tete(dx, ang); O.tables(ouv);
    O.tige(cyc.bas, xb - L_TIGE + monte * L_TIGE, cyc.bas.spin);
    O.tige(dessous, xb - 2 * L_TIGE + monte * L_TIGE, dessous.spin);
    if (!seulMachine) leviers(ch, t, D);
  }
  return { ETAPES: ET, DUREE: D, poser, fin };
}

/** Dévissage du joint tige sur tige par la tête (tables fermées sur la tige du bas), comme la première fois. */
export function devisseJoint(ch, anim, cyc, haut, bas) {
  const O = outils(anim), xb = cyc.joint;
  const ET = etapes([
    { d: 9, titre: 'Rotation inverse', texte: 'La tête tourne à gauche : la tige du haut se dévisse de la tige du bas, retenue par les tables. L\'avance suit le pas du filet.' },
    { d: 3, titre: 'Dégager le joint', texte: 'Le filet est libre : la tête soulève la tige du haut. La tige du bas reste prise dans les tables.' },
    { d: 1.5, titre: 'Joint dévissé', texte: 'La tige du haut reste vissée au saver sub, la tige du bas reste prise dans les tables. Suite : sortir la tige.' },
  ]);
  const D = ET.at(-1).t + ET.at(-1).d, k = (t, i) => (t - ET[i].t) / ET[i].d;
  const fin = { dx: cyc.dx + TOURS * PAS + DEGAGE, ang: cyc.ang + TOURS * Math.PI * 2, spin: haut.spin + TOURS * Math.PI * 2, xh: xb + TOURS * PAS + DEGAGE };
  function poser(t, seulMachine = false) {
    const v = lin(k(t, 0)), lev = lisse(k(t, 1));
    const ecart = v * TOURS * PAS + lev * DEGAGE, rot = v * TOURS * Math.PI * 2;
    O.tete(cyc.dx + ecart, cyc.ang + rot); O.tables(0);
    O.tige(haut, xb + ecart, haut.spin + rot);
    O.tige(bas, xb - L_TIGE, bas.spin);
    if (!seulMachine) leviers(ch, t, D);
  }
  return { ETAPES: ET, DUREE: D, poser, fin };
}
