// Mât mobile de la Cubex MRI 5200 pour l'animation « Dévisser une tige » (site et export Unreal) : mât F14, tables (F15),
// tête de rotation (F18) sur son chariot (F16), et le train de tiges de 3 1/2 po (train-forage-ith).
// La machine joue la séquence de dévissage d'un joint de tiges :
//   1. le train remonte, le joint arrive aux tables (tables ouvertes) ;
//   2. les tables se referment : les slip plates prennent les méplats de la tige du bas ;
//   3. rotation inverse : la tête et la tige du haut tournent, l'avance suit le pas du filet ;
//   4. le joint libéré, la tête soulève la tige du haut.
// Pièces et mouvements : manuel de la Cubex (tables à charnières et vérins F15, chariot et vérin d'avance
// F14 / F16, saver sub F18). Ordre des opérations : PRO-OP-ITH-004 et vidéos de chantier (tables qui
// s'ouvrent en deux, V1). Durées raccourcies pour la lecture.
// Dans le jeu (v43), la séquence jouée est celle de cycle.js (casser le saver sub en premier, remonter le train,
// dévisser le joint tige sur tige) puis manoeuvre.js (dévissage à la main et rangement au rack) ; ce fichier
// fournit le train de tiges, le fût du vérin d'avance et les constantes communes.
//
// Repère du mât (F14) : X le long du mât (0 au pied, vers la tête), axe des tiges en y = MAST.rodY, z = 0.
import * as THREE from 'three';
import * as S from '../viewer/shapes.js';
import { MAST } from '../models/cubex-mri-5200/mast.js';
import { pieces } from '../models/train-forage-ith/index.js';
import { TIGE } from '../models/train-forage-ith/forme.js';

export const OPEN = 0.7; // ouverture des tables sur leurs charnières (rad), comme dans le modèle F15
export const L_TIGE = TIGE.longueurs[5] / 1000; // tiges de 5 pi (m)
export const SAVER_BAS = 0.304; // bout du saver sub sous l'axe de la tête (F18, m)
// Filet des tiges de 3 1/2 po : 2 3/8 API REG, 5 filets au pouce, conique. Le filet se dégage quand le jeu
// radial dépasse sa hauteur (3,1 mm) : 2 × 3,1 / conicité 1/6 ≈ 37 mm de recul, soit environ 7 tours. C'est un calcul :
// aucun manuel fourni ne donne ce nombre, il règle l'animation et n'est jamais écrit à l'écran (JC-A29).
// La broche (76 mm) sort ensuite librement de la boîte.
export const PAS = 25.4 / 5 / 1000;
export const TOURS = 7;
// (jeu v43) Épaulement de la tige tenue dans les tables : juste au-dessus du flasque du dessus (x = 0,03),
// les méplats (coche) dans les mâchoires du haut, la broche hors de la table à portée du saver sub.
export const X_JOINT = 0.10;
const REMONTEE = 0.45; // course de remontée du train au début (m)
const DEGAGE = 0.2; // levée de la tige du haut après le dévissage (m)

/** Étapes de l'animation : début (s), durée (s), titre et texte. */
export const ETAPES = [
  { t: 0, d: 4, titre: 'Remonter le train', texte: 'Rotation arrêtée, tables ouvertes : l\'avance remonte le train jusqu\'à ce que le joint arrive aux tables.' },
  { t: 4, d: 3.5, titre: 'Fermer les tables', texte: 'Les vérins de tables referment les deux moitiés : les slip plates prennent les méplats de la tige du bas, les centreurs guident la tige du haut.' },
  { t: 7.5, d: 9, titre: 'Rotation inverse', texte: 'La tête tourne à gauche : la tige du haut se dévisse de la tige du bas, retenue par les tables. L\'avance suit le pas du filet, conique.' },
  { t: 16.5, d: 3, titre: 'Dégager le joint', texte: 'Le filet est libre : la tête soulève la tige du haut. La tige du bas reste prise dans les tables.' },
  { t: 19.5, d: 3, titre: 'Joint dévissé', texte: 'La tige du haut reste vissée au saver sub, la tige du bas reste prise dans les tables. Suite : sortir la tige.' },
];
export const DUREE = ETAPES.at(-1).t + ETAPES.at(-1).d;

const AXE_X = new THREE.Vector3(1, 0, 0);
const lisse = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const phase = (t, i) => lisse((t - ETAPES[i].t) / ETAPES[i].d);

/** État de la machine à l'instant t (s). */
export function etat(t) {
  const monte = phase(t, 0), ferme = phase(t, 1), devisse = Math.min(1, Math.max(0, (t - ETAPES[2].t) / ETAPES[2].d)), degage = phase(t, 3);
  return {
    joint: X_JOINT - REMONTEE * (1 - monte), // épaulement de la tige du bas (repère du mât)
    ouverture: 1 - ferme, // 1 : tables ouvertes, 0 : fermées
    angle: devisse * TOURS * Math.PI * 2, // rotation inverse de la tête (rad)
    ecart: devisse * TOURS * PAS + degage * DEGAGE, // la tige du haut s'écarte du joint (m)
    tourne: t > ETAPES[2].t && t < ETAPES[2].t + ETAPES[2].d,
  };
}

export function etapeA(t) {
  let i = 0;
  ETAPES.forEach((e, k) => { if (t >= e.t) i = k; });
  return i;
}

/** Pièces (objets 3D) d'un sous-assemblage, par repère. */
const pieceDe = (noeud, ref) => (noeud?.userData.parts || []).filter((p) => p.userData.partRef === ref);

/**
 * Rend mobile le mât d'un modèle (nœud du sous-assemblage F14, dans le site ou dans la vue générale F04) :
 * ajoute le train de tiges et le fût mobile du vérin d'avance, et rend { poser(t), corps, extra }.
 * corps : objets qui bougent ensemble (tables, vérins de tables, chariot, saver sub, tiges), pour l'export.
 */
export function animerMat(root) {
  const { rodY, carriageX: cx } = MAST;
  // ---------------------------------------------------------------- pièces mobiles

  const f15 = pieceDe(root, '4')[0];
  // Tables, mâchoires, centreurs, vérins de mâchoires et leurs axes : groupes qui pivotent sur la charnière.
  const bascule = (f15?.userData.parts || [])
    .filter((p) => Math.abs(Math.abs(p.rotation.x) - OPEN) < 1e-6 && p.userData.partRef !== '20')
    .map((p) => ({ p, s: Math.sign(p.rotation.x) }));
  // Vérins de tables : de la patte du bloc de pied (A) à l'oreille de la table (B), qui tourne avec elle.
  const verins = pieceDe(f15, '20').map((p) => {
    const s = Math.sign(p.position.z);
    const A = p.position.clone();
    const bout = (a) => new THREE.Vector3(-0.16, 0.26, s * 0.33).sub(new THREE.Vector3(0, 0.13, s * 0.2))
      .applyAxisAngle(new THREE.Vector3(1, 0, 0), s * a).add(new THREE.Vector3(0, 0.13, s * 0.2));
    return { p, s, A, l0: bout(OPEN).sub(A).length(), bout };
  });

  // Chariot : plaque (F16), tête (F18, repère 1), support du joint tournant (2).
  const chariot = ['F16', '1', '2'].flatMap((r) => pieceDe(root, r)).map((p) => ({ p, base: p.position.clone() }));
  const saver = pieceDe(pieceDe(root, '1')[0], '1')[0];
  // Vérin d'avance (3) : fût et tiges fusionnés dans le modèle ; remplacé ici par un fût qui suit le
  // chariot et des tiges fixes (mêmes cotes que F14).
  for (const p of pieceDe(root, '3')) p.visible = false;
  const extra = new THREE.Group();
  extra.name = 'animation';
  root.add(extra);
  // (jeu v43) tiges du vérin ancrées au bloc de pied (F14 : « tiges fixées au bloc de pied et à la cloison haute ») :
  // la course laisse le saver sub descendre jusqu'à la tige tenue dans les tables.
  extra.add(S.at(S.cyl(0.03, 3.21, 'chrome', { axis: 'x' }), [1.255, 0, 0]));
  for (const x of [-0.34, 2.845]) extra.add(S.at(S.cyl(0.04, 0.028, 'steel', { axis: 'x', seg: 6 }), [x, 0, 0]));
  const fut = new THREE.Group();
  fut.add(S.at(S.cyl(0.06, 1.1, 'red', { axis: 'x' }), [0, 0, 0]));
  fut.add(S.at(S.cyl(0.065, 0.06, 'red', { axis: 'x' }), [-0.52, 0, 0]));
  fut.add(S.at(S.cyl(0.065, 0.06, 'red', { axis: 'x' }), [0.52, 0, 0]));
  fut.add(S.at(S.cyl(0.074, 0.07, 'red', { axis: 'x' }), [0, 0, 0]));
  extra.add(fut);

  // Tiges : groupe posé sur l'axe (Y de la tige → X du mât), tige tournée autour de son axe.
  const tige = (couleur) => {
    const g = new THREE.Group();
    g.rotation.z = -Math.PI / 2;
    const t = pieces.tige(5, couleur);
    g.add(t);
    extra.add(g);
    return { g, t };
  };
  const haut = tige('jaune');
  const bas = tige('jaune');   // (jeu v43) toutes les tiges du train sont les mêmes tiges jaunes que celles du rack
  function poser(t) {
    const e = etat(t);
    const a = OPEN * e.ouverture;
    for (const { p, s } of bascule) p.rotation.x = s * a;
    for (const v of verins) {
      const d = v.bout(a).sub(v.A);
      v.p.rotation.x = Math.atan2(d.z, d.y);
      v.p.scale.set(1, d.length() / v.l0, 1);
    }
    // Train : tige du bas (épaulement au joint), tige du haut au-dessus du joint.
    const xb = e.joint;
    bas.g.position.set(xb - L_TIGE, rodY, 0);
    const xh = xb + e.ecart;
    haut.g.position.set(xh, rodY, 0);
    haut.t.rotation.y = e.angle;
    // Le chariot porte le saver sub juste au-dessus de la tige du haut.
    const dx = xh + L_TIGE + SAVER_BAS - cx;
    for (const { p, base } of chariot) p.position.copy(base).addScaledVector(AXE_X, dx);
    fut.position.set(cx + dx, 0, 0);
    if (saver) saver.rotation.x = e.angle;
  }

  return {
    poser,
    extra,
    corps: { bascule, verins, chariot, saver, fut, haut: haut.t, bas: bas.g },
  };
}

