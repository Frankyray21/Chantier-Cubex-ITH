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
const VITESSE = 1.0;                    // marche (m/s)

export const ETAPES_SORTIE = [
  { d: 4, titre: 'Redescendre la tige', texte: 'La tête redescend la tige du haut : sa coche se rend dans la table, qui la retient. Le bout repose sur la tige du bas.' },
  { d: 6, titre: 'Dévisser du saver sub', texte: 'Rotation à gauche : la tête se dévisse de la tige retenue par la table et remonte avec le pas du filet.' },
  { d: 3, titre: 'Tête relevée, neutre', texte: 'Le foreur relève la tête, arrête la rotation et met la foreuse au neutre avant toute manipulation (PRO-OP-ITH-004, point 22).' },
  { d: 0, titre: 'L\'aide approche', texte: 'Plus rien ne bouge : l\'aide-foreur, resté à plus de 1,5 m du mât, s\'approche.' },
  { d: 4, titre: 'Sortir la tige', texte: 'L\'aide se penche, prend la tige à deux mains et se redresse : la coche sort de la table, la tige reste debout contre lui.' },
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
  const A = devant(axe, yMat, mMains);                     // penché, mains sur la tige
  const rack = ch.rackTiges; rack.updateMatrixWorld(true);
  const slot = rack.userData.emplacement(rack.userData.prochain++);   // emplacement réservé pour cette tige
  const qSlot = new THREE.Quaternion().setFromEuler(slot.rotation).premultiply(rack.getWorldQuaternion(new THREE.Quaternion()));
  const pSlot = slot.position.clone().applyMatrix4(rack.matrixWorld);
  const yRack = 0;                                         // face à la paroi (+z)
  const R = devant(pSlot, yRack, mPorte).addScaledVector(avantDe(yRack), -0.12);   // tige tenue juste au-dessus du bac
  const R2 = R.clone().addScaledVector(avantDe(yRack), -0.75);
  const LEVE = 0.25;                                       // la tige sort de la table : sa coche quitte la table

  // durées des marches selon les distances (avec la tige : plus lent)
  const ET = ETAPES_SORTIE.map(e => ({ ...e }));
  ET[3].d = S.distanceTo(A) / VITESSE + 1.0;
  ET[5].d = A.distanceTo(R) / (VITESSE * 0.8) + 1.0;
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
    G.getWorldQuaternion(qVert);
  };

  // seulMachine : séquence terminée, on ne repose que la tête et la tige (les travailleurs restent libres pour les autres modes)
  function poser(t, seulMachine = false) {
    // ---- machine ----
    let xh = xh0, dx = dx0, ang = a0;
    if (t < ET[1].t) { const u = lisse(k(t, 0)); xh = xh0 + (xhR - xh0) * u; dx = dxDe(xh); }
    else if (t < ET[2].t) {   // rotation : démarrage et arrêt progressifs
      const u = k(t, 1), r = 0.12, f = u < r ? u * u / (2 * r) : u > 1 - r ? 1 - r - (1 - u) ** 2 / (2 * r) + r / 2 : u - r / 2;
      const v = Math.min(1, Math.max(0, f / (1 - r)));
      xh = xhR; dx = dxR + (dxD - dxR) * v; ang = a0 + v * TOURS * Math.PI * 2;
    }
    else { const u = lisse(k(t, 2)); xh = xhR; dx = dxD + (DX_HAUT - dxD) * u; ang = a0 + TOURS * Math.PI * 2; }
    tete(dx, ang);
    if (!detachee) G.position.set(xh, rodY, 0);
    if (seulMachine) { detache(); G.quaternion.copy(qSlot); G.position.copy(pSlot); return; }
    // ---- foreur : il prend les leviers au début, les lâche une fois la foreuse au neutre ----
    const wf = lisse(t / 0.7) * (1 - lisse((t - ET[3].t + 0.2) / 0.7));
    if (Math.abs(wf - (ch.foreur.userData.wLeviers ?? -1)) > 1e-3) { ch.foreur.userData.wLeviers = wf; ch.posture(ch.foreur, 'debout', null, 'mains', wf); }
    // ---- aide-foreur ----
    if (t < ET[3].t) { if (aide.userData.enMarche !== false) { aide.userData.enMarche = false; ch.posture(aide, 'debout'); } return; }
    aide.userData.enMarche = true;
    if (t < ET[4].t) { marche(aide, S, A, lin(k(t, 3)), 'debout', yS, yMat, false, 'mains', lisse((k(t, 3) - 0.85) / 0.15)); return; }
    if (t < ET[5].t) {
      const u = k(t, 4);
      aide.position.copy(A); aide.rotation.set(0, yMat, 0);
      if (u < 0.2) { ch.posture(aide, 'mains'); return; }                 // mains sur la tige
      detache();
      // se redresse en soulevant la tige droite : la coche quitte la table, puis la tige vient contre lui
      const v = lisse((u - 0.2) / 0.8);
      ch.posture(aide, 'mains', null, 'porte', v);
      const m = ch.prise(aide);
      G.quaternion.slerpQuaternions(qVert, qa.setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyAxisAngle(Y, yMat), 0.1), lisse((u - 0.6) / 0.4));
      const ax = Y.clone().applyQuaternion(G.quaternion);
      G.position.copy(m).addScaledVector(ax, -prisH0());
      // tant que les mains sont basses, la tige reste posée ; tant que sa coche est dans la table, elle reste sur l'axe
      const lev = Math.min(1, Math.max(0, (G.position.y - pied.y) / LEVE));
      if (G.position.y < pied.y) G.position.y = pied.y;
      G.position.x = pied.x + (G.position.x - pied.x) * lev; G.position.z = pied.z + (G.position.z - pied.z) * lev;
      return;
    }
    if (t < ET[6].t) {   // porte la tige debout jusqu'au rack
      marche(aide, A, R, lin(k(t, 5)), 'porte', yMat, yRack);
      prisH = prisH0(); tenue(qa, pa); G.quaternion.copy(qa); G.position.copy(pa);
      return;
    }
    if (t < ET[7].t) {   // pose le pied de la tige dans le bac, puis l'appuie vers la paroi
      const u = k(t, 6);
      aide.position.copy(R); aide.rotation.set(0, yRack, 0);
      if (u < 0.4) {
        const v = lisse(u / 0.4);
        ch.posture(aide, 'porte', null, 'mains', v * 0.35);
        prisH = prisH0(); tenue(qa, pa);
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
    const u = lin(k(t, 7));
    marche(aide, R, R2, u, 'pousse', yRack, yRack, true, 'debout', lisse(u / 0.5));
    if (u >= 1) aide.userData.enMarche = false;
  }

  // hauteur de prise le long de la tige : mains en posture « porte » quand la tige est levée de LEVE
  let _ph = null;
  function prisH0() {
    if (_ph === null) _ph = mPorte.h - (pied.y + LEVE);   // l'aide a les pieds au sol (y = 0)
    return _ph;
  }


  return { ETAPES: ET, DUREE, poser };
}
