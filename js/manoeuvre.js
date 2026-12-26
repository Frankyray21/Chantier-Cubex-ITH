// manoeuvre.js : « Sortir la tige » — la tige du haut pend au saver sub, joint déjà cassé par la machine (cycle.js).
// Ordre (François, 2026-11-29) : la machine casse le joint en premier, l'aide-foreur finit de dévisser À LA MAIN, puis il
// amène la tige au rack. Ici : le foreur arrête la rotation et met la foreuse au neutre (PRO-OP-ITH-004, point 22 : gear
// box relevé et arrêté avant de manipuler les tiges) ; l'aide, resté à plus de 1,5 m du mât (point 15), s'approche,
// dévisse la tige à deux mains par quarts de tour, la sort de la boîte du saver sub en la descendant tout droit, recule,
// la porte debout contre lui jusqu'au rack, pose son pied dans le bac et la bascule contre les traverses.
// Simulation continue : la tête reste en haut, la tige du bas reste dans les tables, la tige rangée devient une pièce du
// rack (elle suit le rack si on le déplace).
import * as THREE from '../vendor/three.module.min.js';
import { hauteurSol } from './sol.js';
import { outils, leviers, TOURS, CASSE, PAS } from './cycle.js';
import { chemin, recul, occupe, ligneArrondie } from './chemin.js';

export const QUART = 0.5;                      // une prise d'un quart de tour (s) : saisir, tourner, reprendre
export const SORT = 0.06;                      // la broche sort de la boîte : descente droite, le long de l'axe (m)
export const V_VIDE = 1.0, V_CHARGE = 0.6;     // marche (m/s) : à vide, avec la tige de 20 kg
const ACC = 0.8;                        // accélération et freinage de la marche (m/s²)
export const R_MAIN = 0.058;                   // de l'axe de la tige au point de prise de la main (rayon 44,5 mm + gant)

export const ETAPES_SORTIE = [
  { d: 1.5, titre: 'Neutre', texte: 'Le foreur arrête la rotation et met la foreuse au neutre (PRO-OP-ITH-004, point 22). Plus rien ne bouge au mât.' },
  { d: 0, titre: 'L\'aide approche', texte: 'L\'aide-foreur, resté à plus de 1,5 m du mât pendant les mouvements, s\'approche de la tige suspendue au saver sub.' },
  { d: 0, titre: 'Dévisser à la main', texte: 'Le joint du saver sub ne tient plus serré (cassé par la machine, ou vissé sans serrer) : l\'aide tourne la tige à gauche, à deux mains, par quarts de tour, jusqu\'à ce que le filet se libère. Il en retient le poids.' },
  { d: 3, titre: 'Sortir la tige', texte: 'Filet libre : l\'aide descend la tige tout droit pour sortir la broche de la boîte du saver sub, puis recule d\'un pas, la tige debout contre lui.' },
  { d: 0, titre: 'Porter au rack', texte: 'La tige (5 pi, environ 20 kg) est portée debout contre le corps, à deux mains, à pas lents jusqu\'au rack.' },
  { d: 3.5, titre: 'Ranger la tige', texte: 'L\'aide fléchit les genoux pour poser le pied de la tige dans le bac, puis la bascule contre les traverses du rack, dans un emplacement libre.' },
  { d: 2, titre: 'Tige rangée', texte: 'L\'aide lâche la tige, recule et se retourne vers le mât. La tige du bas reste prise dans les tables.' },
];

const lisse = k => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const lin = k => Math.min(1, Math.max(0, k));
const Y = new THREE.Vector3(0, 1, 0);
const yawDe = d => Math.atan2(d.x, d.z);
const avantDe = y => new THREE.Vector3(Math.sin(y), 0, Math.cos(y));
const ecartAngle = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

/**
 * n pas de longueur l, pieds joints au départ et à l'arrivée ; x : distance parcourue par le corps. Un pied avance (g : gauche,
 * d : droit, levés de 0 à 1) pendant que l'autre reste posé où il est. av : le pied gauche devant le corps, le droit d'autant
 * derrière (m) ; il croît comme x quand la jambe droite porte, décroît comme x quand c'est la gauche.
 */
export function petitPas(x, l, n, recule = false) {
  const u = Math.min(n, Math.max(0, x / l)), i = Math.floor(u + 0.5), av = (i % 2 ? -1 : 1) * (u - i) * l;   // i : combien de fois l'appui a changé de pied
  const a = Math.max(0, i - 0.5), z = Math.min(n, i + 0.5), leve = z > a ? Math.sin(Math.PI * (u - a) / (z - a)) ** 0.7 : 0;
  return { av: recule ? -av : av, g: i % 2 ? 0 : leve, d: i % 2 ? leve : 0 };
}

/**
 * Trajet à pied de P à Q : pivot sur place en piétinant (un pas par 45°), marche à vitesse v avec accélération et
 * freinage, pivot final vers y1. recule : marche à reculons (le regard reste y0). via : points de passage (chemin.js), quand
 * quelque chose est entre P et Q ; il tourne alors en marchant. Rend { D, en(t) }.
 */
export function trajet(P, Q, y0, y1, v, recule = false, via = []) {
  const ligne = via.length ? ligneArrondie([P, ...via, Q]) : null;
  const d = Q.clone().sub(P).setY(0), L = ligne ? ligne.L : d.length(), cap = recule || L < 0.05 ? y0 : ligne ? ligne.cap(0) : yawDe(d), capQ = ligne ? ligne.cap(L) : cap;
  const w = v < 0.8 ? 1.2 : 1.8;                                 // vitesse de pivot (rad/s), plus lente chargé
  const a1 = ecartAngle(y0, cap), a2 = ecartAngle(capQ, y1);
  const t1 = Math.abs(a1) > 0.02 ? Math.max(0.35, Math.abs(a1) / w) : 0, t3 = Math.abs(a2) > 0.02 ? Math.max(0.35, Math.abs(a2) / w) : 0;
  const ta = Math.min(v / ACC, Math.sqrt(L / ACC)), vm = ACC * ta, t2 = L < 1e-3 ? 0 : 2 * ta + Math.max(0, L - vm * ta) / vm;
  const D = t1 + t2 + t3;
  const lpas = v < 0.8 ? 0.5 : 0.62;                             // longueur d'un pas (m)
  // trajet court, tout droit (approcher du rack, reculer d'un pas) : un nombre entier de pas, réglés sur la distance. L'élan
  // d'une marche ne s'y prend pas : la jambe balançait sans arriver au bout de son pas et le pied traînait au sol.
  const court = !ligne && L < 1.2 && L > 0.02, n = court ? Math.max(1, Math.round(L / lpas)) : 0;
  const pas1 = Math.abs(a1) / (Math.PI / 4) * Math.PI, pas2 = (court ? n : L / lpas) * Math.PI;
  const s = (t) => {                                             // distance parcourue à t dans la phase de marche
    if (t <= 0) return 0; if (t >= t2) return L;
    if (t < ta) return 0.5 * ACC * t * t;
    if (t > t2 - ta) { const r = t2 - t; return L - 0.5 * ACC * r * r; }
    return 0.5 * ACC * ta * ta + vm * (t - ta);
  };
  function en(t) {
    const pos = new THREE.Vector3(), out = { pos, yaw: y0, pas: null, amp: 0 };
    if (t < t1) {                                                // pivot de départ : petits pas sur place
      const u = lisse(t / t1); out.yaw = y0 + a1 * u; pos.copy(P);
      out.pas = pas1 * u; out.amp = 0.45 * Math.sin(Math.PI * Math.min(1, t / t1));
    } else if (t < t1 + t2) {
      const tt = t - t1, x = s(tt); if (ligne) ligne.pos(x, pos); else pos.copy(P).addScaledVector(d, L > 0 ? x / L : 0); out.yaw = ligne ? ligne.cap(x) : cap;
      out.pas = pas1 + (recule ? -1 : 1) * x / lpas * Math.PI;
      const vit = tt < ta ? ACC * tt : tt > t2 - ta ? ACC * (t2 - tt) : vm;
      out.amp = Math.min(1, vit / 0.6 + 0.15) * Math.min(1, tt / 0.25, (t2 - tt) / 0.25 + 0.2);
      if (court) { out.pas = petitPas(x, L / n, n, recule); out.amp = 1; }
    } else {
      const u = t3 ? lisse((t - t1 - t2) / t3) : 1; pos.copy(Q); out.yaw = capQ + a2 * u;
      out.pas = pas1 + pas2 + Math.abs(a2) / (Math.PI / 4) * Math.PI * u;
      out.amp = t3 ? 0.45 * Math.sin(Math.PI * Math.min(1, (t - t1 - t2) / t3)) : 0;
    }
    pos.y = hauteurSol(pos.x, pos.z);
    return out;
  }
  return { D, en };
}

// ---------- geste au rack (prendre une tige, ajout-tige.js ; la ranger, ici : le même, à l'envers) ----------
export const PRES_RACK = -0.07;         // debout devant le rack, le bout des bottes à 4 ou 5 cm des tiges (recul de devant(), m)
/**
 * Rack rangé dans le dos du foreur, tout contre une machine, ou tourné vers la paroi : l'aide n'a pas où se tenir devant
 * l'emplacement rang (il se tenait dans le foreur, dans la console, dans le roc). Rend [ce qui gêne, quoi faire], ou null.
 */
export function devantLeRack(ch, rang) {
  const rack = ch.rackTiges, duRack = b => { for (let o = rack; o; o = o.parent) if (o === b.repere) return true; return b.repere === ch.aide; }; rack.updateWorldMatrix(true, false);
  const P = rack.userData.emplacement(rang).position.clone().applyMatrix4(rack.matrixWorld).addScaledVector(new THREE.Vector3(0, 0, 1).transformDirection(rack.matrixWorld).setY(0).normalize(), -0.33);   // son milieu, debout devant la tige
  const b = occupe((ch.obstacles?.() || ch.solides || []).filter(b => !duRack(b)), P), mur = Math.abs(P.z) > 2.45;   // comme le visiteur (controles.js, bornes)
  return b || mur ? [`Pas de place devant le rack pour l'aide-foreur : ${mur ? 'la paroi est trop près' : b.repere === ch.foreur ? 'le foreur y est' : 'un autre équipement y est'}. Déplacez ou tournez le rack.`, '« Menu », puis « Aménager la place de travail ».'] : null;
}
/**
 * u de 0 (tige penchée dans le rack, bras tendus) à 1 (tige tenue contre lui). D'abord la tige se redresse sur son pied (k), les
 * genoux presque droits ; puis il fléchit et la reprend plus bas ; puis il la soulève (l). pris : hauteur de prise sur la tige.
 */
export function gesteRack(u, prisH) {
  const k = lisse(u / 0.4), f = lisse((u - 0.4) / 0.2), l = lisse((u - 0.6) / 0.4), c = (0.15 + 0.27 * f) * (1 - l);
  return { k, l, pris: 1.05 - 0.2 * f + (prisH - 0.85) * l, pose: { pousse: (1 - c) * (1 - k), porte: (1 - c) * k, accroupi: c } };
}
/** Milieu des deux pieds, dans le repère du travailleur ; null sans squelette. */
export function milieuPieds(o) {
  const os = o.userData.os; if (!os?.foot_l) return null;
  o.updateMatrixWorld(true); const m = new THREE.Vector3(), v = new THREE.Vector3(); for (const n of ['foot_l', 'foot_r', 'ball_l', 'ball_r']) m.add(os[n].getWorldPosition(v));
  return o.worldToLocal(m.multiplyScalar(0.25));
}
/**
 * Genoux fléchis, la posture envoie les pieds jusqu'à 24 cm devant le bassin : au rack, les bottes glissaient au sol et
 * entraient dans les tiges. Le corps recule d'autant, comme dans une vraie flexion, et les bottes restent où elles se sont
 * posées (pieds : milieuPieds debout). À appeler après ch.posture(), qui remet le corps à sa place.
 */
export function bottesFixes(o, pieds) {
  const m = pieds && milieuPieds(o); if (!m) return;
  const p = o.userData.modele.position; p.x += pieds.x - m.x; p.z += pieds.z - m.z; o.updateMatrixWorld(true);
}
/** Le dos se penche juste assez pour que les mains atteignent cG et cD (monde) ; rien si elles y arrivent déjà. poids : comme ch.mainsSur. */
export function penche(o, cG, cD, poids = 1) {
  const os = o.userData.os, b = os?.spine_01; if (!b) return;
  o.updateMatrixWorld(true); const v = new THREE.Vector3(), ou = n => os[n].getWorldPosition(new THREE.Vector3());
  const B = [['l', cG], ['r', cD]].map(([s, c]) => { const e = ou('lowerarm_' + s); return { b: os['upperarm_' + s], c, l: 0.985 * (e.distanceTo(ou('upperarm_' + s)) + e.distanceTo(ou(os['middle_01_' + s] ? 'middle_01_' + s : 'hand_' + s))) }; });
  const loin = () => B.some(x => x.b.getWorldPosition(v).distanceTo(x.c) > x.l); if (!loin()) return;
  const q0 = b.quaternion.clone(), P = b.parent.getWorldQuaternion(new THREE.Quaternion()), Pi = P.clone().invert(), lat = new THREE.Vector3(1, 0, 0).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()));
  const met = a => { b.quaternion.copy(Pi).multiply(new THREE.Quaternion().setFromAxisAngle(lat, a)).multiply(P).multiply(q0); b.updateMatrixWorld(true); };
  let lo = 0, hi = 0.8; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; met(m); if (loin()) lo = m; else hi = m; }
  met(hi * poids);
}

/**
 * ch : le chantier (travailleurs, rack, scène) ; anim : rendu de animerMat.
 * o : { G (groupe de la tige du haut, origine au pied, axe Y), mesh (la tige, tourne sur son axe Y), xh0 (pied de la tige,
 * repère du mât), dx, ang (tête : course et angle du saver sub), spin0 (angle propre de la tige), tours (filet qui reste
 * vissé au saver sub, à dévisser à la main ; par défaut TOURS - CASSE) }.
 * Rend { ETAPES, DUREE, poser(t, seulMachine), fin } ; poser est déterministe (t en s depuis le début de la sortie).
 */
export function sortieTige(ch, anim, o) {
  const O = outils(anim);
  const { G, mesh: haut } = o;
  const xh0 = o.xh0, s0 = o.spin0, mast = G.parent, TOURS_MAIN = o.tours ?? TOURS - CASSE;

  // repères au sol (monde) : axe de la tige suspendue, sens de la foreuse et du rack (suivent leur orientation)
  mast.updateMatrixWorld(true);
  const pied = mast.localToWorld(new THREE.Vector3(xh0, G.position.y, G.position.z));
  const axe = pied.clone().setY(0);
  // côté libre du mât : à l'opposé de la machine (origine de la foreuse), comme à la pose d'origine (aide vers +x)
  const centreCubex = (ch.cubex || mast).getWorldPosition(new THREE.Vector3()).setY(0);
  const libre = axe.clone().sub(centreCubex).setY(0); if (libre.lengthSq() < 1e-6) libre.set(1, 0, 0); libre.normalize();
  const yMat = yawDe(libre.clone().negate());                    // face au mât, dos au côté libre
  const aide = ch.aide, S = aide.position.clone(), yS = aide.rotation.y;
  // où tombent les mains (prise) dans une posture, dans le repère de l'aide (avant, côté, hauteur)
  const mesure = (nom) => {
    const p0 = aide.position.clone(), y0 = aide.rotation.y, n0 = aide.userData.posture;
    aide.position.set(0, 0, 0); aide.rotation.set(0, 0, 0); ch.posture(aide, nom);
    const m = ch.prise(aide), pieds = milieuPieds(aide);
    aide.position.copy(p0); aide.rotation.set(0, y0, 0); ch.posture(aide, n0 || 'debout');
    return { av: m.z, cote: m.x, h: m.y, pieds };
  };
  const mPorte = mesure('porte');
  // place l'aide pour que ses mains (posture m) tombent sur un axe vertical, regard selon yaw
  const devant = (cible, yaw, m, recul = 0) => { const f = avantDe(yaw), r = new THREE.Vector3(f.z, 0, -f.x);
    const p = cible.clone().setY(0).addScaledVector(f, -m.av - recul).addScaledVector(r, -m.cote); p.y = hauteurSol(p.x, p.z); return p; };
  const A = devant(axe, yMat, mPorte, 0.04);                      // devant la tige suspendue, mains dessus
  const A2 = A.clone().addScaledVector(avantDe(yMat), -0.5); A2.y = hauteurSol(A2.x, A2.z);
  const rack = ch.rackTiges; rack.updateMatrixWorld(true);
  const iSlot = rack.userData.prochain++;                        // emplacement réservé pour cette tige
  const slot = rack.userData.emplacement(iSlot);                 // pose locale (repère du rack)
  const qSlot = new THREE.Quaternion(), pSlot = new THREE.Vector3();
  const majSlot = () => { rack.updateMatrixWorld(true); qSlot.setFromEuler(slot.rotation).premultiply(rack.getWorldQuaternion(new THREE.Quaternion())); pSlot.copy(slot.position).applyMatrix4(rack.matrixWorld); };
  majSlot();
  const fR = new THREE.Vector3(0, 0, 1).applyQuaternion(rack.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
  const yRack = yawDe(fR);                                       // face au dossier du rack (côté paroi)
  const R1 = devant(pSlot, yRack, mPorte, 0.1);                  // là, il se tourne face au rack : la tige passe devant les autres
  const R = devant(pSlot, yRack, mPorte, PRES_RACK);             // un petit pas : tige tenue juste au-dessus du bac
  const obstacles = ch.obstacles?.() || ch.solides || [];
  const R2 = R1.clone().addScaledVector(avantDe(yRack), -recul(obstacles, R1, avantDe(yRack).negate(), 0.8, [aide])); R2.y = hauteurSol(R2.x, R2.z);
  const yFin = yawDe(axe.clone().sub(R2).setY(0));               // il finit tourné vers le mât

  // trajets et durées
  const via = (a, b) => chemin(obstacles, a, b, [aide]);   // il contourne ce qui est entre les deux
  const T1 = trajet(S, A, yS, yMat, V_VIDE, false, via(S, A)), T2 = trajet(A, A2, yMat, yMat, 0.5, true);
  const T3 = trajet(A2, R1, yMat, yRack, V_CHARGE, false, via(A2, R1)), T3b = trajet(R1, R, yRack, yRack, 0.5), T4 = trajet(R, R2, yRack, yFin, 0.5, true);
  const ET = ETAPES_SORTIE.map(e => ({ ...e }));
  ET[1].d = T1.D + 0.3;
  ET[2].d = Math.max(1, Math.round(TOURS_MAIN * 4)) * QUART;
  ET[4].d = T3.D + T3b.D + 0.2;
  ET[6].d = Math.max(2, T4.D + 0.8);
  let t0 = 0; for (const e of ET) { e.t = t0; t0 += e.d; }
  const DUREE = t0;
  const k = (t, i) => (t - ET[i].t) / ET[i].d;

  // rotation à la main : quarts de tour (tourner 70 % du temps, reprendre 30 %) ; rend [tours faits, angle des mains]
  const n4 = Math.max(1, Math.round(TOURS_MAIN * 4));
  const spin = (u) => {
    const x = u * n4, i = Math.min(n4 - 1, Math.floor(x)), f = Math.min(1, x - i);
    const tourne = lisse(Math.min(1, f / 0.7)), main = f < 0.7 ? tourne : 1 - lisse((f - 0.7) / 0.3);
    return [Math.min(TOURS_MAIN, (i + tourne) / n4 * TOURS_MAIN), main * Math.PI / 2];
  };

  // tige tenue debout contre l'aide : l'axe passe par la prise, le haut un peu penché vers l'avant (≈ 6°)
  let prisH = 0;                                                 // hauteur de la prise le long de la tige (depuis son pied)
  const qVert = new THREE.Quaternion(), qa = new THREE.Quaternion(), pa = new THREE.Vector3(), pPend = new THREE.Vector3();
  const qR = new THREE.Quaternion(), pR = new THREE.Vector3();
  const tenue = (q, p) => {
    const lat = new THREE.Vector3(1, 0, 0).applyAxisAngle(Y, aide.rotation.y);
    q.setFromAxisAngle(lat, 0.1);
    const ax = Y.clone().applyQuaternion(q), m = ch.prise(aide);
    p.copy(m).addScaledVector(ax, -prisH);
  };
  // mains sur la tige : la gauche au-dessus, la droite en dessous, de part et d'autre de l'axe (angle phi autour de l'axe)
  const vT = new THREE.Vector3(), cG = new THREE.Vector3(), cD = new THREE.Vector3();
  const mainsSurTige = (poids = 1, phi = 0, pris = prisH, auRack = false) => {
    G.updateMatrixWorld(true);
    const ax = Y.clone().applyQuaternion(G.getWorldQuaternion(qa.clone())), base = G.getWorldPosition(vT.clone());
    const cote = ch.coteGauche(aide);                            // de l'épaule droite vers l'épaule gauche (horizontal)
    const vers = aide.position.clone().sub(base).setY(0).normalize();   // de la tige vers l'aide
    const off = (c, a) => c.clone().applyAxisAngle(ax, a).multiplyScalar(R_MAIN).addScaledVector(vers, 0.012);
    cG.copy(base).addScaledVector(ax, pris + 0.11).add(off(cote, phi));
    cD.copy(base).addScaledVector(ax, pris - 0.09).add(off(cote.clone().negate(), phi));
    if (auRack) penche(aide, cG, cD, poids);
    ch.mainsSur(aide, cG, cD, poids);
  };
  let detachee = false;
  const detache = () => {
    if (detachee) return; detachee = true;
    mast.updateMatrixWorld(true); ch.scene.attach(G);            // la tige quitte le mât : elle vit désormais dans la scène
    G.getWorldQuaternion(qVert); G.getWorldPosition(pPend);
  };
  // la tige devient une pièce du rack : elle suit le rack (déplacé, tourné ou retiré à l'aménagement)
  const range = () => {
    detache();
    if (G.parent !== rack) rack.attach(G);
    G.position.copy(slot.position); G.quaternion.setFromEuler(slot.rotation);
  };
  const poseAide = (tr, t, nom, vers = null, w = 0) => {
    const e = tr.en(t); aide.position.copy(e.pos); aide.rotation.set(0, e.yaw, 0);
    ch.posture(aide, nom, e.pas, vers, w, e.amp);
  };
  const fixe = (P, yaw) => { aide.position.copy(P); aide.rotation.set(0, yaw, 0); };

  function poser(t, seulMachine = false) {
    // ---- machine : la tête ne bouge plus ; la tige pend au saver sub et descend du pas du filet quand on la dévisse
    O.tete(o.dx, o.ang);
    const [tours, phi] = t < ET[2].t ? [0, 0] : t < ET[3].t ? spin(lin(k(t, 2))) : [TOURS_MAIN, 0];
    haut.rotation.y = s0 + tours * Math.PI * 2;                  // à gauche, comme la tête au dévissage
    if (seulMachine) { range(); return; }
    if (!detachee) G.position.set(xh0 - tours * PAS, G.position.y, G.position.z);
    // ---- foreur : il met la foreuse au neutre (mains aux commandes), puis les lâche
    leviers(ch, Math.min(t, ET[0].d), ET[0].d);
    // ---- aide-foreur
    if (t < ET[1].t) { if (aide.userData.enMarche !== false) { aide.userData.enMarche = false; ch.posture(aide, 'debout'); } return; }
    aide.userData.enMarche = true;
    if (t < ET[2].t) {                                            // approche, puis les mains se posent sur la tige
      const tt = t - ET[1].t, u = lin((tt - T1.D + 0.7) / 0.9);
      poseAide(T1, Math.min(tt, T1.D), 'debout', 'porte', lisse(u));
      if (prisH === 0) { G.updateMatrixWorld(true); }
      prisH = Math.max(0.25, ch.prise(aide).y - G.getWorldPosition(vT).y);
      if (u > 0) mainsSurTige(lisse(u));
      return;
    }
    if (t < ET[3].t) {                                            // tourne la tige à deux mains, par quarts de tour
      fixe(A, yMat); ch.posture(aide, 'porte');
      mainsSurTige(1, phi);
      return;
    }
    if (t < ET[4].t) {                                            // descend la tige tout droit (broche hors de la boîte), puis recule
      const u = k(t, 3);
      if (u < 0.35) {
        fixe(A, yMat); ch.posture(aide, 'porte', null, 'mains', 0.15 * lisse(u / 0.35));
        G.position.set(xh0 - TOURS_MAIN * PAS - SORT * lisse(u / 0.35), G.position.y, G.position.z);
        mainsSurTige(1);
        return;
      }
      detache();
      if (u < 0.55) {                                             // la tige se redresse contre lui
        const w = lisse((u - 0.35) / 0.2);
        fixe(A, yMat); ch.posture(aide, 'porte', null, 'mains', 0.15 * (1 - w));
        tenue(qa, pa); G.quaternion.slerpQuaternions(qVert, qa, w); G.position.lerpVectors(pPend, pa, w);
        mainsSurTige(1);
        return;
      }
      poseAide(T2, (u - 0.55) / 0.45 * T2.D, 'porte');
      tenue(qa, pa); G.quaternion.copy(qa); G.position.copy(pa);
      mainsSurTige(1);
      return;
    }
    if (t < ET[5].t) {                                            // porte la tige debout jusqu'au rack
      const tt = t - ET[4].t; if (tt < T3.D) poseAide(T3, tt, 'porte'); else poseAide(T3b, Math.min(tt - T3.D, T3b.D), 'porte');
      tenue(qa, pa); G.quaternion.copy(qa); G.position.copy(pa);
      mainsSurTige(1);
      return;
    }
    majSlot();
    if (t < ET[6].t) {                                            // fléchit, pose le pied dans le bac, puis bascule la tige
      const { k: droite, l, pris, pose } = gesteRack(1 - k(t, 5), prisH);
      fixe(R, yRack); ch.posture(aide, 'porte'); tenue(qR, pR);   // la tige telle qu'il l'a portée jusqu'ici
      ch.posture(aide, pose); bottesFixes(aide, mPorte.pieds);
      G.position.lerpVectors(pSlot, pR, l);
      if (l > 0) G.quaternion.slerpQuaternions(qVert, qR, l); else G.quaternion.slerpQuaternions(qSlot, qVert, droite);   // pivote sur son pied jusqu'aux traverses
      mainsSurTige(1, 0, pris, true);
      return;
    }
    // lâche la tige, recule et se tourne vers le mât : la tige est au rack
    range();
    const tt = t - ET[6].t, w = lisse(tt / 0.6), e = T4.en(Math.min(Math.max(0, tt - 0.6), T4.D));
    aide.position.copy(e.pos); aide.rotation.set(0, e.yaw, 0);
    const { pris, pose } = gesteRack(0, prisH);
    ch.posture(aide, { pousse: pose.pousse * (1 - w), accroupi: pose.accroupi * (1 - w), debout: w }, e.pas, null, 0, e.amp);
    if (w < 1) { bottesFixes(aide, mPorte.pieds); mainsSurTige(1 - w, 0, pris, true); }
    if (tt >= T4.D + 0.6) aide.userData.enMarche = false;
  }

  return { ETAPES: ET, DUREE, poser, fin: { dx: o.dx, ang: o.ang } };
}
