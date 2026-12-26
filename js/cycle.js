// cycle.js : manœuvres de la machine pour sortir le train de tiges, tige après tige (v43, après la révision complète).
// Ordre retenu (François, 2026-11-29 : « il casse la tige en premier, ce qui permet de dévisser à la main ») :
//   1. « Dévisser la tige » (premierDevissage) : fin du forage, le joint du saver sub est juste au-dessus des tables.
//      Les tables se ferment sur la coche de la tige du haut et la tête CASSE le joint du saver sub (coup de rotation
//      à gauche, moins d'un tour) ; les tables s'ouvrent, l'avance remonte le train d'une tige ; les tables se ferment
//      sur la coche de la tige suivante et la tête dévisse le joint tige sur tige (filet conique : environ 7 tours).
//   2. « Sortir la tige » (manoeuvre.js) : foreuse au neutre, l'aide finit de dévisser la tige du saver sub À LA MAIN
//      et la porte au rack.
//   3. « Tige suivante » (remonteTrain) : la tête descend sur la broche de la tige restée dans les tables, visse le saver
//      sub au contact (sans serrer : l'aide pourra le dévisser à la main), les tables s'ouvrent, l'avance remonte le
//      train d'une tige et les tables se referment sur la coche de la tige suivante.
//   4. « Dévisser la tige » (devisseJoint) : la tête dévisse le joint tige sur tige, puis 2, 3, 4… jusqu'au rack plein.
// Géométrie (repère du mât F14, x le long du mât) : la tige tenue a son épaulement en X_JOINT, juste au-dessus du
// flasque du dessus des tables ; ses méplats (coche) sont dans les mâchoires du haut ; sa broche dépasse de la table.
// Simulation continue : chaque tige garde sa place ; celles du trou étaient déjà là, sous la table.
import * as THREE from '../vendor/three.module.min.js';
import { MAST } from './p3d/models/cubex-mri-5200/mast.js';
import { L_TIGE, SAVER_BAS, PAS, TOURS, OPEN, X_JOINT } from './p3d/anim/cubex-mat.js';

export { L_TIGE, PAS, TOURS, X_JOINT };
/** Où en est un filet engagé de e tours, à l'écran : « vissé à 40 % ». Pas de nombre de tours : aucun manuel fourni ne le donne (JC-A29). */
export const visseA = e => `vissé à ${Math.floor(100 * Math.min(1, Math.max(0, e / TOURS)) + 1e-6)} %`;
export const CASSE = 0.4;         // coup de rotation qui casse le joint du saver sub (tours)
export const DEGAGE = 0.2;        // levée de la tige du haut une fois le joint libre (la broche sort de la boîte)
// tête garée en position de transport (même pose qu'avant la v43, mât couché sur le toit)
export const DX_PARC = -0.277;
const lisse = k => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const lin = k => Math.min(1, Math.max(0, k));
const AX = new THREE.Vector3(1, 0, 0);

// outils communs : tête (course dx, angle du saver sub), tables (ouverture 0 à 1), tige (pied x, rotation propre)
export function outils(anim) {
  const cx = MAST.carriageX;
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
export function leviers(ch, t, D) {
  const w = lisse(t / 0.7) * (1 - lisse((t - D + 0.7) / 0.7));
  if (Math.abs(w - (ch.foreur.userData.wLeviers ?? -1)) > 1e-3) { ch.foreur.userData.wLeviers = w; ch.poseForeur?.(w); }
}

const etapes = (L) => { let t = 0; return L.map(e => { const r = { ...e, t }; t += e.d; return r; }); };
const duree = ET => ET.at(-1).t + ET.at(-1).d;

/**
 * Premier « Dévisser la tige » : r1 (tige vissée au saver sub, épaulement du haut au joint des tables, fin du forage),
 * r2 (tige suivante, dessous). Rend { ETAPES, DUREE, poser(t, seulMachine), fin } ; fin : état de la tête et de r1.
 */
export function premierDevissage(ch, anim, r1, r2) {
  const O = outils(anim), J = X_JOINT;
  const ET = etapes([
    { d: 3.5, titre: 'Fermer les tables', texte: 'Fin du forage : le joint du saver sub est juste au-dessus des tables. Les vérins referment les tables, les mâchoires prennent la coche de la tige du haut.' },
    { d: 2.5, titre: 'Casser le saver sub', texte: 'Coup de rotation à gauche : la table retient la tige par sa coche, le joint du saver sub se décolle (moins d\'un tour). La tige reste vissée, assez lâche pour être dévissée à la main plus tard.' },
    { d: 3, titre: 'Ouvrir les tables', texte: 'Les tables s\'ouvrent : le train pend de nouveau à la tête.' },
    { d: 6, titre: 'Remonter le train', texte: 'L\'avance remonte le train d\'une longueur de tige (5 pi) : le joint tige sur tige arrive juste au-dessus des tables.' },
    { d: 3.5, titre: 'Fermer les tables', texte: 'Les tables se referment : les mâchoires prennent la coche de la tige du bas.' },
    { d: 7, titre: 'Rotation inverse', texte: 'La tête tourne à gauche, lentement : la tige du haut se dévisse de la tige du bas, retenue par les tables. L\'avance suit le pas du filet, conique.' },
    { d: 3, titre: 'Dégager le joint', texte: 'Le filet est libre : la tête soulève la tige du haut, la broche de la tige du bas sort de la boîte.' },
    { d: 1.5, titre: 'Joint dévissé', texte: 'La tige du haut pend au saver sub, joint cassé ; la tige du bas reste prise dans les tables. Suite : sortir la tige.' },
  ]);
  const D = duree(ET), k = (t, i) => (t - ET[i].t) / ET[i].d;
  const xh0 = J - L_TIGE, dx0 = O.dxDe(xh0);                       // saver sub sur la tige du haut, joint au ras des tables
  const dxC = dx0 + CASSE * PAS, angC = CASSE * Math.PI * 2;        // joint cassé : la tête recule du pas du filet
  const spin1 = r1.spin, spin2 = r2.spin;
  const fin = { dx: dxC + L_TIGE + TOURS * PAS + DEGAGE, ang: angC + TOURS * Math.PI * 2, xh: J + TOURS * PAS + DEGAGE, spin: spin1 + TOURS * Math.PI * 2 };
  function poser(t, seulMachine = false) {
    let dx = dx0, ang = 0, ouv = 1, monte = 0, rot = 0, ecart = 0;
    if (t < ET[1].t) ouv = 1 - lisse(k(t, 0));
    else if (t < ET[2].t) { const u = k(t, 1), v = u < 0.35 ? 0 : lisse((u - 0.35) / 0.3); ouv = 0; dx = dx0 + CASSE * PAS * v; ang = angC * v; }
    else {
      dx = dxC; ang = angC;
      if (t < ET[3].t) ouv = lisse(k(t, 2));
      else if (t < ET[4].t) monte = lisse(k(t, 3));
      else {
        monte = 1;
        if (t < ET[5].t) ouv = 1 - lisse(k(t, 4));
        else { ouv = 0; const v = lin(k(t, 5)); rot = TOURS * Math.PI * 2 * v; ecart = TOURS * PAS * v + DEGAGE * lisse(k(t, 6)); }
      }
    }
    O.tete(dx + monte * L_TIGE + ecart, ang + rot); O.tables(ouv);
    // r1 suit la tête (sauf pendant le coup qui casse le joint : la table la retient) ; r2 suit le train jusqu'au dévissage
    O.tige(r1, xh0 + monte * L_TIGE + ecart, spin1 + rot);
    O.tige(r2, xh0 - L_TIGE + monte * L_TIGE, spin2);
    if (!seulMachine) leviers(ch, t, D);
  }
  return { ETAPES: ET, DUREE: D, poser, fin };
}

/**
 * « Tige suivante ». cyc : { bas: { g, mesh, spin } (tige prise dans les tables, épaulement en X_JOINT), dx, ang (tête au départ) }.
 * dessous : tige suivante, déjà dans le trou, vissée sous la tige du bas.
 */
export function remonteTrain(ch, anim, cyc, dessous) {
  const O = outils(anim), J = X_JOINT;
  const ET = etapes([
    { d: 4, titre: 'Descendre la tête', texte: 'Le foreur descend la tête : la boîte du saver sub vient coiffer la broche de la tige restée dans les tables.' },
    { d: 6, titre: 'Visser le saver sub', texte: 'Rotation à droite, lente : le saver sub se visse sur la broche, la tige retenue par les tables. Vissé au contact, sans serrer : l\'aide pourra le dévisser à la main.' },
    { d: 3, titre: 'Ouvrir les tables', texte: 'Les vérins ouvrent les deux moitiés de table : le train pend maintenant à la tête.' },
    { d: 6, titre: 'Remonter le train', texte: 'L\'avance remonte le train d\'une longueur de tige (5 pi) : la tige suivante sort du trou.' },
    { d: 3.5, titre: 'Fermer les tables', texte: 'Les tables se referment sur la coche de la tige suivante. Le joint tige sur tige est prêt à dévisser.' },
  ]);
  const D = duree(ET), k = (t, i) => (t - ET[i].t) / ET[i].d;
  const dxV = O.dxDe(J - L_TIGE), dxC = dxV + TOURS * PAS;          // filet au premier contact, puis vissé au contact
  const angV = cyc.ang - TOURS * Math.PI * 2;
  const fin = { dx: dxV + L_TIGE, ang: angV };
  function poser(t, seulMachine = false) {
    let dx = cyc.dx, ang = cyc.ang, ouv = 0, monte = 0;
    if (t < ET[1].t) dx = cyc.dx + (dxC - cyc.dx) * lisse(k(t, 0));
    else if (t < ET[2].t) { const w = lisse(k(t, 1)); dx = dxC - TOURS * PAS * w; ang = cyc.ang - TOURS * Math.PI * 2 * w; }   // l'avance suit le filet
    else {
      dx = dxV; ang = angV;
      if (t < ET[3].t) ouv = lisse(k(t, 2));
      else if (t < ET[4].t) { ouv = 1; monte = lisse(k(t, 3)); }
      else { monte = 1; ouv = 1 - lisse(k(t, 4)); }
      dx += monte * L_TIGE;
    }
    O.tete(dx, ang); O.tables(ouv);
    O.tige(cyc.bas, J - L_TIGE + monte * L_TIGE, cyc.bas.spin);
    O.tige(dessous, J - 2 * L_TIGE + monte * L_TIGE, dessous.spin);
    if (!seulMachine) leviers(ch, t, D);
  }
  return { ETAPES: ET, DUREE: D, poser, fin };
}

/** Dévissage du joint tige sur tige par la tête (tables fermées sur la tige du bas), comme la première fois. */
export function devisseJoint(ch, anim, cyc, haut, bas) {
  const O = outils(anim), J = X_JOINT;
  const ET = etapes([
    { d: 7, titre: 'Rotation inverse', texte: 'La tête tourne à gauche, lentement : la tige du haut se dévisse de la tige du bas, retenue par les tables. L\'avance suit le pas du filet, conique.' },
    { d: 3, titre: 'Dégager le joint', texte: 'Le filet est libre : la tête soulève la tige du haut, la broche de la tige du bas sort de la boîte. La tige du bas reste prise dans les tables.' },
    { d: 1.5, titre: 'Joint dévissé', texte: 'La tige du haut pend au saver sub, vissé sans serrer ; la tige du bas reste prise dans les tables. Suite : sortir la tige.' },
  ]);
  const D = duree(ET), k = (t, i) => (t - ET[i].t) / ET[i].d;
  const fin = { dx: cyc.dx + TOURS * PAS + DEGAGE, ang: cyc.ang + TOURS * Math.PI * 2, spin: haut.spin + TOURS * Math.PI * 2, xh: J + TOURS * PAS + DEGAGE };
  function poser(t, seulMachine = false) {
    const v = lin(k(t, 0)), lev = lisse(k(t, 1));
    const ecart = v * TOURS * PAS + lev * DEGAGE, rot = v * TOURS * Math.PI * 2;
    O.tete(cyc.dx + ecart, cyc.ang + rot); O.tables(0);
    O.tige(haut, J + ecart, haut.spin + rot);
    O.tige(bas, J - L_TIGE, bas.spin);
    if (!seulMachine) leviers(ch, t, D);
  }
  return { ETAPES: ET, DUREE: D, poser, fin };
}
