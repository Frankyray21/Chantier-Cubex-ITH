// manoeuvre.js : suite du dévissage — sortir la tige du haut du mât et la ranger au rack.
// Ordre (François, 2026-11-29) : la tige du haut redescend jusqu'à ce que sa coche (méplats du bas de la tige)
// se rende dans la table, qui la retient ; la tête « casse » le joint du saver sub (coup de rotation inverse, le filet
// se décolle, moins d'un tour) ; la tête relève la tige, encore vissée, hors de la table ; la foreuse est mise au neutre
// (PRO-OP-ITH-004, point 22 : gear box relevé et arrêté avant de manipuler les tiges). L'aide-foreur, resté à plus de
// 1,5 m du mât pendant les mouvements (point 15), s'approche, finit de dévisser la tige À LA MAIN sous la tête,
// puis la porte au rack à tiges.
// Simulation continue : la tige retirée reste au rack, la tige du bas reste prise dans les tables, la tête reste en haut.
import * as THREE from '../vendor/three.module.min.js';
import { MAST } from './p3d/models/cubex-mri-5200/mast.js';
import { TIGE } from './p3d/models/train-forage-ith/forme.js';

const L_TIGE = TIGE.longueurs[5] / 1000;
const SAVER_BAS = 0.304;               // bout du saver sub sous l'axe de la tête (comme cubex-mat.js)
const PAS = 25.4 / 5 / 1000;           // filet 5 au pouce
const CASSE = 0.4;                      // coup de rotation qui casse le joint du saver sub (tours)
const TOURS_MAIN = 6;                   // tours faits à la main par l'aide pour libérer la tige
const REPOS = 0.06;                     // la tige du haut repose sur la tige du bas, filet non vissé (m au-dessus du joint)
const DEGAGE = 0.22;                    // la tête relève la tige : sa coche sort de la table
const VITESSE = 1.0;                    // marche (m/s)

export const ETAPES_SORTIE = [
  { d: 4, titre: 'Redescendre la tige', texte: 'La tête redescend la tige du haut : sa coche se rend dans la table, qui la retient. Le bout repose sur la tige du bas.' },
  { d: 2.5, titre: 'Casser la tige', texte: 'Coup de rotation à gauche : la table retient la tige par sa coche, le joint du saver sub se décolle. La tige reste vissée.' },
  { d: 3, titre: 'Dégager la coche, neutre', texte: 'La tête relève la tige, encore vissée, hors de la table. Le foreur arrête la rotation et met la foreuse au neutre (PRO-OP-ITH-004, point 22).' },
  { d: 0, titre: 'L\'aide approche', texte: 'Plus rien ne bouge : l\'aide-foreur, resté à plus de 1,5 m du mât, s\'approche de la tige suspendue.' },
  { d: 6, titre: 'Dévisser à la main', texte: 'Le joint cassé, l\'aide tourne la tige à deux mains sous la tête jusqu\'à ce que le filet se libère ; il en retient le poids.' },
  { d: 2.5, titre: 'Sortir la tige', texte: 'Filet libre : l\'aide abaisse un peu la tige pour dégager le saver sub et recule d\'un pas, la tige debout contre lui.' },
  { d: 0, titre: 'Porter au rack', texte: 'La tige (5 pi, environ 20 kg) est portée debout contre le corps, à deux mains, à pas lents jusqu\'au rack.' },
  { d: 3, titre: 'Ranger la tige', texte: 'L\'aide pose le pied de la tige dans le bac, puis la pousse contre la paroi dans un emplacement libre.' },
  { d: 1.5, titre: 'Tige rangée', texte: 'La tige du bas reste prise dans les tables, prête pour la suite.' },
];

const lisse = k => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const lin = k => Math.min(1, Math.max(0, k));

/**
 * ch : le chantier (travailleurs, rack, scène) ; anim : rendu de animerMat ; fin : etat(DUREE) de cubex-mat.js.
 * Rend { ETAPES, DUREE, poser(t) } ; poser est déterministe (t en s depuis le début de la sortie).
 */
// o : { G (groupe de la tige du haut, origine au pied, axe Y), mesh (la tige, tourne sur son axe Y), joint (épaulement
// de la tige du bas, repère du mât), xh0 (pied de la tige du haut au départ), ang0 (angle du saver sub), spin0 (angle de la tige) }
export function sortieTige(ch, anim, o) {
  const { rodY, carriageX: cx } = MAST;
  const { chariot, saver, fut } = anim.corps;
  const { G, mesh: haut } = o;
  const xb = o.joint, xh0 = o.xh0, xhR = xb + REPOS;
  const dxDe = xh => xh + L_TIGE + SAVER_BAS - cx;
  const dx0 = dxDe(xh0), dxR = dxDe(xhR), dxB = dxR + CASSE * PAS, dxH = dxB + DEGAGE;
  const a0 = o.ang0, s0 = o.spin0, AX = new THREE.Vector3(1, 0, 0);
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
  const aide = ch.aide, S = aide.position.clone(), yS = aide.rotation.y;   // l'aide attend à sa place (loin du mât)
  const Y = new THREE.Vector3(0, 1, 0);
  const yawDe = d => Math.atan2(d.x, d.z);
  const avantDe = y => new THREE.Vector3(Math.sin(y), 0, Math.cos(y));
  // où tombent les mains (prise) dans une posture, dans le repère de l'aide (avant, côté, hauteur)
  const mesure = (nom) => {
    const p0 = aide.position.clone(), y0 = aide.rotation.y, n0 = aide.userData.posture;
    aide.position.set(0, 0, 0); aide.rotation.set(0, 0, 0); ch.posture(aide, nom);
    const m = ch.prise(aide);
    aide.position.copy(p0); aide.rotation.set(0, y0, 0); ch.posture(aide, n0 || 'debout');
    return { av: m.z, cote: m.x, h: m.y };
  };
  const mMains = mesure('mains'), mPorte = mesure('porte');
  // place l'aide pour que ses mains (posture m) tombent sur un axe vertical, regard selon yaw
  const devant = (cible, yaw, m) => { const f = avantDe(yaw), r = new THREE.Vector3(f.z, 0, -f.x);
    return cible.clone().setY(0).addScaledVector(f, -m.av).addScaledVector(r, -m.cote); };
  const yTige = yawDe(axe.clone().sub(S).setY(0));        // face à la tige en arrivant
  const yMat = -Math.PI / 2;                              // face au mât (vers -x), côté libre
  const A = devant(axe, yMat, mPorte);                     // mains sur la tige suspendue
  const A2 = A.clone().addScaledVector(avantDe(yMat), -0.45);   // un pas en arrière, tige libérée
  const rack = ch.rackTiges; rack.updateMatrixWorld(true);
  const slot = rack.userData.emplacement(rack.userData.prochain++);   // emplacement réservé pour cette tige
  const qSlot = new THREE.Quaternion().setFromEuler(slot.rotation).premultiply(rack.getWorldQuaternion(new THREE.Quaternion()));
  const pSlot = slot.position.clone().applyMatrix4(rack.matrixWorld);
  const yRack = 0;                                         // face à la paroi (+z)
  const R = devant(pSlot, yRack, mPorte).addScaledVector(avantDe(yRack), -0.12);   // tige tenue juste au-dessus du bac
  const R2 = R.clone().addScaledVector(avantDe(yRack), -0.75);
  const BAISSE = 0.08;                                     // la tige libérée descend sous le saver sub

  // durées des marches selon les distances (avec la tige : plus lent)
  const ET = ETAPES_SORTIE.map(e => ({ ...e }));
  ET[3].d = S.distanceTo(A) / VITESSE + 1.0;
  ET[6].d = A2.distanceTo(R) / (VITESSE * 0.8) + 1.0;
  let t0 = 0; for (const e of ET) { e.t = t0; t0 += e.d; }
  const DUREE = t0;
  const k = (t, i) => (t - ET[i].t) / ET[i].d;

  const angle = (a, b, u) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * u; };
  // trajet P→Q (u de 0 à 1, déjà lissé) : l'aide pivote d'abord de y0 vers le sens de la marche, marche, puis pivote vers y1.
  // Les pas suivent la distance parcourue ; à l'arrêt les pieds se rejoignent.
  const marche = (o, P, Q, u, nom, y0, y1, recule = false, vers = null, w = 0) => {
    const d = Q.clone().sub(P), yp = recule ? y0 : yawDe(d);
    const tour = 0.18, yaw = u < tour ? angle(y0, yp, lisse(u / tour)) : u > 1 - tour ? angle(yp, y1, lisse((u - 1 + tour) / tour)) : yp;
    const v = lisse(Math.min(1, Math.max(0, (u - tour * 0.6) / (1 - tour * 1.2))));
    o.position.lerpVectors(P, Q, v); o.rotation.set(0, yaw, 0);
    const dist = d.length() * v, pas = v > 0 && v < 1 ? (recule ? -1 : 1) * dist / 0.6 * Math.PI : null;
    ch.posture(o, nom, pas, vers, w);
  };

  // tige tenue debout contre l'aide : l'axe passe par ses mains, le haut un peu écarté du visage
  const qVert = new THREE.Quaternion(), qa = new THREE.Quaternion(), pa = new THREE.Vector3();
  let prisH = 0;                                            // hauteur de la prise le long de la tige (depuis son pied)
  const tenue = (q, p) => {
    const lat = new THREE.Vector3(1, 0, 0).applyAxisAngle(Y, aide.rotation.y);
    q.setFromAxisAngle(lat, 0.1);                           // haut de la tige penché vers l'avant (≈ 6°)
    const ax = Y.clone().applyQuaternion(q), m = ch.prise(aide);
    p.copy(m).addScaledVector(ax, -prisH);
  };
  let detachee = false;
  const detache = () => {
    if (detachee) return; detachee = true;
    G.parent.updateMatrixWorld(true); ch.scene.attach(G);   // la tige quitte le mât : elle vit désormais dans la scène
    G.getWorldQuaternion(qVert); G.getWorldPosition(pPend);
  };
  const pPend = new THREE.Vector3();                       // tige suspendue au saver sub, au moment où l'aide la libère

  // seulMachine : séquence terminée, on ne repose que la tête et la tige (les travailleurs restent libres pour les autres modes)
  function poser(t, seulMachine = false) {
    // ---- machine ----
    let xh = xh0, dx = dx0, ang = a0, tourne = 0;
    if (t < ET[1].t) { const u = lisse(k(t, 0)); xh = xh0 + (xhR - xh0) * u; dx = dxDe(xh); }
    else if (t < ET[2].t) {   // coup sec : la tête force à gauche, le filet décolle d'un coup puis la rotation s'arrête
      const u = k(t, 1), v = u < 0.35 ? 0 : lisse((u - 0.35) / 0.3);
      xh = xhR; dx = dxR + (dxB - dxR) * v; ang = a0 + v * CASSE * Math.PI * 2;
    } else {
      ang = a0 + CASSE * Math.PI * 2;
      dx = dxB + DEGAGE * lisse(k(t, 2));
      // la tige, encore vissée, suit la tête ; à la main, elle descend du pas du filet à chaque tour
      tourne = t < ET[4].t ? 0 : TOURS_MAIN * spin(lin(k(t, 4)));
      xh = xhR + (dx - dxB) - tourne * PAS;
    }
    tete(dx, ang);
    haut.rotation.y = s0 - tourne * Math.PI * 2;        // la tige tourne sur elle-même (dévissage à la main)
    if (!detachee) G.position.set(xh, rodY, 0);
    if (seulMachine) { detache(); G.quaternion.copy(qSlot); G.position.copy(pSlot); return; }
    // ---- foreur : il prend les leviers au début, les lâche une fois la foreuse au neutre ----
    const wf = lisse(t / 0.7) * (1 - lisse((t - ET[3].t + 0.2) / 0.7));
    if (Math.abs(wf - (ch.foreur.userData.wLeviers ?? -1)) > 1e-3) { ch.foreur.userData.wLeviers = wf; ch.posture(ch.foreur, 'debout', null, 'mains', wf); }
    // ---- aide-foreur ----
    if (t < ET[3].t) { if (aide.userData.enMarche !== false) { aide.userData.enMarche = false; ch.posture(aide, 'debout'); } return; }
    aide.userData.enMarche = true;
    if (t < ET[4].t) { marche(aide, S, A, lin(k(t, 3)), 'debout', yS, yMat, false, 'porte', lisse((k(t, 3) - 0.8) / 0.2)); return; }
    if (t < ET[5].t) {   // tourne la tige à deux mains : petites prises successives (poignets), le corps reste en place
      const u = lin(k(t, 4)), prises = TOURS_MAIN * 3;
      aide.position.copy(A); aide.rotation.set(0, yMat, 0);
      ch.posture(aide, 'porte', null, 'mains', 0.12 + 0.1 * Math.abs(Math.sin(Math.PI * prises * u)));
      return;
    }
    if (t < ET[6].t) {   // filet libre : abaisse la tige sous le saver sub et recule d'un pas
      const u = lin(k(t, 5));
      detache();
      if (prisH === 0) {   // hauteur de la prise le long de la tige, au moment où il la prend en charge
        G.updateMatrixWorld(true); prisH = Math.max(0.2, ch.prise(aide).y - G.position.y + BAISSE);
      }
      marche(aide, A, A2, lisse((u - 0.3) / 0.7), 'porte', yMat, yMat, true);
      tenue(qa, pa);
      const w = lisse(u / 0.4);
      G.quaternion.slerpQuaternions(qVert, qa, w);
      G.position.lerpVectors(pPend, pa, w);
      return;
    }
    if (t < ET[7].t) {   // porte la tige debout jusqu'au rack
      marche(aide, A2, R, lin(k(t, 6)), 'porte', yMat, yRack);
      tenue(qa, pa); G.quaternion.copy(qa); G.position.copy(pa);
      return;
    }
    if (t < ET[8].t) {   // pose le pied de la tige dans le bac, puis l'appuie vers la paroi
      const u = k(t, 7);
      aide.position.copy(R); aide.rotation.set(0, yRack, 0);
      if (u < 0.4) {
        const v = lisse(u / 0.4);
        ch.posture(aide, 'porte', null, 'mains', v * 0.35);
        tenue(qa, pa);
        G.quaternion.slerpQuaternions(qa, qVert, v); G.position.lerpVectors(pa, pSlot, v);
      } else {
        const v = lisse((u - 0.4) / 0.6);
        ch.posture(aide, 'porte', null, 'pousse', 0.35 + 0.65 * v);
        G.position.copy(pSlot); G.quaternion.slerpQuaternions(qVert, qSlot, v);   // pivote sur son pied
      }
      return;
    }
    // recule d'un pas : la tige reste au rack
    G.quaternion.copy(qSlot); G.position.copy(pSlot);
    const u = lin(k(t, 8));
    marche(aide, R, R2, u, 'pousse', yRack, yRack, true, 'debout', lisse(u / 0.5));
    if (u >= 1) aide.userData.enMarche = false;
  }

  // rotation à la main : à-coups d'un quart de tour (prise, rotation, reprise), en accélérant quand le filet se libère
  function spin(u) {
    const n = TOURS_MAIN * 4, x = u * n, i = Math.floor(x), f = x - i;
    return Math.min(1, (i + lisse(Math.min(1, f / 0.7))) / n);
  }

  return { ETAPES: ET, DUREE, poser, fin: { dx: dxH, ang: a0 + CASSE * Math.PI * 2 } };
}
