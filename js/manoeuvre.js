// manoeuvre.js : suite du dévissage — sortir la tige du haut du mât et la ranger au rack.
// Ordre (François, 2026-11-29) : la tige du haut redescend jusqu'à ce que sa coche (méplats du bas de la tige)
// se rende dans la table, qui la retient ; la tête tourne à gauche et se dévisse du saver sub ; la tête remonte,
// la foreuse est mise au neutre (PRO-OP-ITH-004, point 22 : gear box relevé et arrêté avant de manipuler les tiges) ;
// l'aide-foreur, resté à plus de 1,5 m du mât pendant les mouvements (point 15), sort la tige à la main et la range au rack.
// Simulation continue : la tige retirée reste au rack, la tige du bas reste prise dans les tables, la tête reste en haut.
import * as THREE from '../vendor/three.module.min.js';
import { MAST } from './p3d/models/cubex-mri-5200/mast.js';
import { TIGE } from './p3d/models/train-forage-ith/forme.js';

const L_TIGE = TIGE.longueurs[5] / 1000;
const SAVER_BAS = 0.304;               // bout du saver sub sous l'axe de la tête (comme cubex-mat.js)
const PAS = 25.4 / 5 / 1000;           // filet 5 au pouce
const TOURS = 8;                        // tours pour libérer le saver sub
const REPOS = 0.06;                     // la tige du haut repose sur la tige du bas, filet non vissé (m au-dessus du joint)
const DX_HAUT = 0.58;                   // course de la tête relevée : la tige sort sans toucher le saver sub
const VITESSE = 1.1;                    // marche (m/s)

export const ETAPES_SORTIE = [
  { d: 4, titre: 'Redescendre la tige', texte: 'La tête redescend la tige du haut : sa coche se rend dans la table, qui la retient. Le bout repose sur la tige du bas.' },
  { d: 6, titre: 'Dévisser du saver sub', texte: 'Rotation à gauche : la tête se dévisse de la tige retenue par la table et remonte avec le pas du filet.' },
  { d: 3, titre: 'Tête relevée, neutre', texte: 'Le foreur relève la tête, arrête la rotation et met la foreuse au neutre avant toute manipulation (PRO-OP-ITH-004, point 22).' },
  { d: 0, titre: 'L\'aide approche', texte: 'Plus rien ne bouge : l\'aide-foreur, resté à plus de 1,5 m du mât, s\'approche.' },
  { d: 4, titre: 'Sortir la tige', texte: 'L\'aide soulève la tige hors de la table à deux mains, puis la couche contre lui.' },
  { d: 0, titre: 'Porter au rack', texte: 'Tige portée à l\'horizontale, à deux mains, jusqu\'au rack.' },
  { d: 3, titre: 'Ranger la tige', texte: 'La tige est appuyée dans un emplacement libre du rack, le pied dans le bac.' },
  { d: 1.5, titre: 'Tige rangée', texte: 'La tige du bas reste prise dans les tables, prête pour la suite.' },
];

const lisse = k => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const lin = k => Math.min(1, Math.max(0, k));

/**
 * ch : le chantier (travailleurs, rack, scène) ; anim : rendu de animerMat ; fin : etat(DUREE) de cubex-mat.js.
 * Rend { ETAPES, DUREE, poser(t) } ; poser est déterministe (t en s depuis le début de la sortie).
 */
export function sortieTige(ch, anim, fin) {
  const { rodY, carriageX: cx } = MAST;
  const { chariot, saver, fut, haut } = anim.corps;
  const G = haut.parent;                                  // groupe de la tige du haut (origine au pied, axe Y)
  const xb = fin.joint, xh0 = xb + fin.ecart, xhR = xb + REPOS;
  const dxDe = xh => xh + L_TIGE + SAVER_BAS - cx;
  const dx0 = dxDe(xh0), dxR = dxDe(xhR), dxD = dxR + TOURS * PAS + 0.03;
  const a0 = fin.angle, AX = new THREE.Vector3(1, 0, 0);
  const tete = (dx, ang) => {
    for (const { p, base } of chariot) p.position.copy(base).addScaledVector(AX, dx);
    fut.position.set(cx + dx, 0, 0);
    if (saver) saver.rotation.x = ang;
  };

  // repères au sol (monde), calculés avec la tige en place au repos (puis remise où elle est)
  const avant = G.position.clone();
  G.position.set(xhR, rodY, 0); G.parent.updateMatrixWorld(true);
  const pied = G.getWorldPosition(new THREE.Vector3());   // pied de la tige posée sur la tige du bas
  G.position.copy(avant); G.parent.updateMatrixWorld(true);
  const axe = pied.clone().setY(0);
  const aide = ch.aide, S = aide.position.clone();       // l'aide attend à sa place (loin du mât)
  const A = axe.clone().add(new THREE.Vector3(0.5, 0, 0));          // devant la tige, côté libre du mât
  const A2 = axe.clone().add(new THREE.Vector3(1.05, 0, 0.1));      // un pas en arrière, tige couchée
  const rack = ch.rackTiges; rack.updateMatrixWorld(true);
  const slot = rack.userData.emplacement(rack.userData.prochain++);   // emplacement réservé pour cette tige
  const qSlot = new THREE.Quaternion().setFromEuler(slot.rotation).premultiply(rack.getWorldQuaternion(new THREE.Quaternion()));
  const pSlot = slot.position.clone().applyMatrix4(rack.matrixWorld);
  const R = new THREE.Vector3(pSlot.x, 0, pSlot.z - 0.95);           // devant l'emplacement, face à la paroi
  const R2 = R.clone().add(new THREE.Vector3(0, 0, -0.7));

  // durées des marches selon les distances
  const ET = ETAPES_SORTIE.map(e => ({ ...e }));
  ET[3].d = S.distanceTo(A) / VITESSE + 0.4;
  ET[5].d = A2.distanceTo(R) / VITESSE + 0.6;
  let t0 = 0; for (const e of ET) { e.t = t0; t0 += e.d; }
  const DUREE = t0;
  const k = (t, i) => (t - ET[i].t) / ET[i].d;

  const vers = (o, cible) => { const d = cible.clone().sub(o.position); if (d.lengthSq() > 1e-6) o.rotation.set(0, Math.atan2(d.x, d.z), 0); };
  // pose un travailleur sur un trajet P→Q (fraction u), regard vers « regard » (ou dans le sens de la marche)
  const marche = (o, P, Q, u, nom, regard = null) => {
    o.position.lerpVectors(P, Q, u);
    vers(o, regard || Q.clone().add(Q.clone().sub(P)));
    const dist = P.distanceTo(Q) * u;
    ch.posture(o, nom, u > 0 && u < 1 ? dist / 0.62 * Math.PI : null);
  };

  // tige portée : couchée à l'horizontale entre les mains, axe le long des épaules de l'aide
  const Y = new THREE.Vector3(0, 1, 0), qVert = new THREE.Quaternion();
  const porte = (q, p) => {
    const lat = new THREE.Vector3(1, 0, 0).applyAxisAngle(Y, aide.rotation.y);
    q.setFromUnitVectors(Y, lat);
    p.copy(ch.prise(aide)).addScaledVector(lat, -L_TIGE / 2).add(new THREE.Vector3(0, 0.02, 0));
  };
  let detachee = false;
  const detache = () => {
    if (detachee) return; detachee = true;
    G.parent.updateMatrixWorld(true); ch.scene.attach(G);   // la tige quitte le mât : elle vit désormais dans la scène
    G.getWorldQuaternion(qVert);
  };
  const qa = new THREE.Quaternion(), pa = new THREE.Vector3();

  // seulMachine : séquence terminée, on ne repose que la tête et la tige (les travailleurs restent libres pour les autres modes)
  function poser(t, seulMachine = false) {
    // ---- machine ----
    let xh = xh0, dx = dx0, ang = a0;
    if (t < ET[1].t) { const u = lisse(k(t, 0)); xh = xh0 + (xhR - xh0) * u; dx = dxDe(xh); }
    else if (t < ET[2].t) { const u = lin(k(t, 1)); xh = xhR; dx = dxR + (dxD - dxR) * u; ang = a0 + u * TOURS * Math.PI * 2; }
    else { const u = lisse(k(t, 2)); xh = xhR; dx = dxD + (DX_HAUT - dxD) * u; ang = a0 + TOURS * Math.PI * 2; }
    tete(dx, ang);
    if (!detachee) G.position.set(xh, rodY, 0);
    if (seulMachine) { detache(); G.quaternion.copy(qSlot); G.position.copy(pSlot); return; }
    // ---- foreur : mains sur les leviers pendant les mouvements de la machine ----
    const opere = t < ET[3].t;
    if ((ch.foreur.userData.posture === 'mains') !== opere) ch.posture(ch.foreur, opere ? 'mains' : 'debout');
    // ---- aide-foreur ----
    if (t < ET[3].t) { if (aide.userData.posture !== 'debout' || aide.userData.enMarche) { aide.userData.enMarche = false; ch.posture(aide, 'debout'); } return; }
    aide.userData.enMarche = true;
    if (t < ET[4].t) { marche(aide, S, A, lisse(Math.min(1, k(t, 3) * ET[3].d / (ET[3].d - 0.4))), 'debout', axe); return; }
    if (t < ET[5].t) {
      const u = k(t, 4);
      if (u < 0.25) { aide.position.copy(A); vers(aide, axe); ch.posture(aide, 'mains'); return; }   // se penche, prend la tige
      detache();
      if (u < 0.55) {   // soulève la tige droite hors de la table (sa coche quitte la table)
        aide.position.copy(A); vers(aide, axe); ch.posture(aide, 'porte');
        G.position.copy(pied).add(new THREE.Vector3(0, 0.25 * lisse((u - 0.25) / 0.3), 0)); G.quaternion.copy(qVert);
        return;
      }
      // recule d'un pas en couchant la tige contre lui
      const v = lisse((u - 0.55) / 0.45);
      marche(aide, A, A2, v, 'porte', axe);
      porte(qa, pa);
      G.quaternion.slerpQuaternions(qVert, qa, v);
      const pv = pied.clone().add(new THREE.Vector3(0, 0.25, 0));
      G.position.lerpVectors(pv, pa, v);
      return;
    }
    if (t < ET[6].t) {   // porte la tige au rack
      const u = lisse(k(t, 5));
      marche(aide, A2, R, u, 'porte', u > 0.85 ? R.clone().add(new THREE.Vector3(0, 0, 1)) : null);
      porte(qa, pa); G.quaternion.copy(qa); G.position.copy(pa);
      return;
    }
    if (t < ET[7].t) {   // appuie la tige dans l'emplacement libre
      const u = k(t, 6);
      aide.position.copy(R); aide.rotation.set(0, 0, 0); ch.posture(aide, u < 0.5 ? 'porte' : 'mains');
      porte(qa, pa); const v = lisse(u);
      G.quaternion.slerpQuaternions(qa, qSlot, v); G.position.lerpVectors(pa, pSlot, v);
      return;
    }
    // recule d'un pas : la tige reste au rack
    G.quaternion.copy(qSlot); G.position.copy(pSlot);
    const u = lisse(k(t, 7));
    marche(aide, R, R2, u, 'debout', R.clone().add(new THREE.Vector3(0, 0, 1)));
    if (u >= 1) aide.userData.enMarche = false;
  }

  return { ETAPES: ET, DUREE, poser };
}
