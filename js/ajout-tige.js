// ajout-tige.js : « Ajouter une tige » en forant, jouée à la console (mode Piloter, départ « Ajouter une tige »).
// C'est le cycle de la remontée (pilotage.js, manoeuvre.js) pris dans l'autre sens : mêmes pièces, mêmes refus, mêmes règles.
//   1. Course finie : slips fermés sur la coche, la machine dévisse la tête du train (rotation inverse).
//   2. La tête remonte, puis tout est arrêté et au neutre (PRO-OP-ITH-004, point 22). L'aide-foreur prend une tige au rack
//      et l'engage À LA MAIN dans le saver sub (PRO-OP-ITH-016, page 2 : les petits marteaux s'installent « sur le gear box
//      manuellement de la même manière que les tiges de forage »), puis recule à plus de 1,5 m (point 15).
//   3. La tige est posée sur celle des slips : la machine serre le saver sub, puis le joint du bas (rotation avant).
//   4. Slips ouverts, le train pend à la tête : air, eau, rotation, avance, on refore.
// Simulation continue : la tige est une des tiges du rack ; elle quitte sa place (le rack en a une de moins) et reste au mât.
// À confirmer par François : l'endroit où l'aide engage la tige (ici le saver sub ; la page Simulation de pieces-3d la pose
// d'abord sur la tige du bas) et le nombre de tours faits à la main. Aucune procédure ne l'écrit pour une tige : 2 tours,
// le minimum écrit pour la bit (PRO-OP-ITH-001, point 11). Le jeu n'affiche donc aucun nombre.
import * as THREE from '../vendor/three.module.min.js';
import { MAST } from './p3d/models/cubex-mri-5200/mast.js';
import { hauteurSol } from './sol.js';
import { outils, L_TIGE, PAS, TOURS, X_JOINT } from './cycle.js';
import { trajet, gesteRack, milieuPieds, bottesFixes, penche, devantLeRack, PRES_RACK, QUART, SORT, V_VIDE, V_CHARGE, R_MAIN } from './manoeuvre.js';
import { chemin, recul } from './chemin.js';
import { creeConfirmation } from './demarrage.js';

const X_TABLE = X_JOINT, TOL = 0.035;   // coche à la table, à ± 3,5 cm (pilotage.js)
const BROCHE = 0.076;                   // la broche dépasse l'épaulement de la tige (modèle de la tige, m)
const TOURS_MAIN = 2;                   // tours faits à la main par l'aide (à confirmer, voir plus haut)
const BAS = 0.05;                       // la tige arrive sous la tête 5 cm plus bas, puis l'aide la monte dans la boîte (m)
const JEU = 0.02, LEVEE = 0.28;         // place libre sous la tige : au moins 2 cm ; au-delà de 28 cm de plus, l'aide devrait la lever trop haut
const FORE = 0.05;                      // m forés avec la tige ajoutée pour finir l'exercice
const f2 = x => Math.abs(x).toFixed(2).replace('.', ',');
const lisse = k => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const lin = k => Math.min(1, Math.max(0, k));
const Y = new THREE.Vector3(0, 1, 0);
const yawDe = d => Math.atan2(d.x, d.z);
const avantDe = y => new THREE.Vector3(Math.sin(y), 0, Math.cos(y));

export const ETAPES_AJOUT = [
  { titre: 'Aller au rack', texte: 'L\'aide-foreur va chercher une tige au rack. Rien ne bouge au mât (PRO-OP-ITH-004, point 22).' },
  { titre: 'Prendre la tige', texte: 'Il redresse la tige du bout du rack, fléchit les genoux, puis la soulève à deux mains.' },
  { titre: 'Porter au mât', texte: 'Il porte la tige debout contre lui, à pas lents, jusqu\'au mât.' },
  { titre: 'Placer la tige', texte: 'Il place la tige sous la tête, au-dessus de la tige prise par les slips.' },
  { titre: 'Engager à la main', texte: 'Il monte la tige dans la boîte du saver sub et la visse à la main, vers la droite, par quarts de tour. La machine la serrera.' },
  { titre: 'Se retirer', texte: 'La tige tient au saver sub. L\'aide-foreur la lâche et recule à plus de 1,5 m du mât (PRO-OP-ITH-004, point 15).' },
];

/** Dernière tige rangée au rack que l'aide peut prendre (rack.js garde celles du bout à part) : objet, ou null. */
export function tigeDuRack(ch) {
  const r = ch.rackTiges, d = r?.userData; if (!d?.emplacement || !(d.prochain > 0)) return null;
  const P = d.emplacement(d.prochain - 1).position;
  const prenable = o => { let k = false; o.traverse(m => { if (m.isMesh && m.userData.anime) k = true; }); return k; };
  return r.children.find(o => !o.isMesh && o.position.distanceTo(P) < 0.02 && prenable(o)) || null;
}

// on en voit encore au rack, mais l'aide ne prend que celles du bout (rack.js) : les autres sont fondues dans le décor. On le dit.
const resteAuRack = ch => ch.rackTiges?.userData.prochain > 0;

// la pose de départ gardée par la scène (etatInitial) suit ce qui a changé de place : le retour au menu ne le ramène pas ailleurs
const garde = (ch, racine) => racine.traverse(o => { const e = ch.etatInitial?.get(o); if (e) { e.p.copy(o.position); e.q.copy(o.quaternion); } });

/**
 * L'aide-foreur prend une tige au rack et l'engage à la main dans le saver sub.
 * ch : le chantier ; anim : le mât animé ; o : { mat (nœud du mât qui porte les tiges), pose (orientation d'une tige du mât),
 * x (pied de la tige quand son filet commence à prendre, repère du mât), dx, ang (tête), tours (à la main) }.
 * Rend { ETAPES, DUREE, poser(t), tige: { g, mesh }, fin: { dx, ang, x } } ; poser est déterministe.
 */
export function apporteTige(ch, anim, o) {
  const O = outils(anim), { mat } = o, aide = ch.aide, rack = ch.rackTiges;
  // la tige du rack, dans un groupe qui se place comme les autres tiges du mât (son enfant tourne sur l'axe)
  const mesh = tigeDuRack(ch), G = new THREE.Group(); G.name = 'Tige_ajoutee';
  const ang0 = mesh.rotation.y;                                   // rangée : tournée sur son axe, puis inclinée vers la paroi
  G.position.copy(mesh.position); G.rotation.set(mesh.rotation.x, 0, 0); rack.add(G);
  mesh.position.set(0, 0, 0); mesh.rotation.set(0, ang0, 0); G.add(mesh);
  const slot = { p: G.position.clone(), q: G.quaternion.clone() };
  rack.userData.prochain--;                                       // une tige de moins au rack

  // repères au sol (monde), les mêmes que pour la sortie d'une tige (manoeuvre.js)
  mat.updateWorldMatrix(true, false); rack.updateMatrixWorld(true);
  const enMat = x => mat.localToWorld(new THREE.Vector3(x, MAST.rodY, 0)), bas = enMat(o.x - SORT - BAS), axe = bas.clone().setY(0);
  const centre = (ch.cubex || mat).getWorldPosition(new THREE.Vector3()).setY(0);
  const libre = axe.clone().sub(centre).setY(0); if (libre.lengthSq() < 1e-6) libre.set(1, 0, 0); libre.normalize();
  const yMat = yawDe(libre.clone().negate()), S = aide.position.clone(), yS = aide.rotation.y;
  const mesure = (nom) => {                                       // où tombent les mains dans une posture (repère de l'aide)
    const p0 = aide.position.clone(), y0 = aide.rotation.y, n0 = aide.userData.posture;
    aide.position.set(0, 0, 0); aide.rotation.set(0, 0, 0); ch.posture(aide, nom);
    const m = ch.prise(aide), h = m.y - aide.position.y, pieds = milieuPieds(aide);
    aide.position.copy(p0); aide.rotation.set(0, y0, 0); ch.posture(aide, n0 || 'debout');
    return { av: m.z, cote: m.x, h, pieds };
  };
  const mPorte = mesure('porte');
  const devant = (cible, yaw, recul = 0) => { const f = avantDe(yaw), r = new THREE.Vector3(f.z, 0, -f.x);
    const p = cible.clone().setY(0).addScaledVector(f, -mPorte.av - recul).addScaledVector(r, -mPorte.cote); p.y = hauteurSol(p.x, p.z); return p; };
  const recule = (P, yaw, d) => { const p = P.clone().addScaledVector(avantDe(yaw), -d); p.y = hauteurSol(p.x, p.z); return p; };
  const A = devant(axe, yMat, 0.04), A2 = recule(A, yMat, 0.5);   // devant le mât
  const qRack = rack.getWorldQuaternion(new THREE.Quaternion()), pSlot = slot.p.clone().applyMatrix4(rack.matrixWorld), qSlot = qRack.clone().multiply(slot.q);
  const yRack = yawDe(new THREE.Vector3(0, 0, 1).applyQuaternion(qRack).setY(0));
  const obstacles = ch.obstacles?.() || ch.solides || [];
  const R = devant(pSlot, yRack, PRES_RACK), R2 = recule(R, yRack, recul(obstacles, R, avantDe(yRack).negate(), 0.94, [aide]));   // devant le rack, assez près pour saisir la tige
  const aLui = P => Math.hypot(P.x - axe.x, P.z - axe.z);
  const F = aLui(R2) >= 1.6 || aLui(S) < aLui(R2) ? R2 : S, yF = yawDe(axe.clone().sub(F).setY(0));   // il attend là, à plus de 1,5 m, face au mât

  // trajets et durées
  const via = (a, b) => chemin(obstacles, a, b, [aide]);   // il contourne ce qui est entre les deux
  const T1 = trajet(S, R2, yS, yRack, V_VIDE, false, via(S, R2)), T1b = trajet(R2, R, yRack, yRack, 0.5);
  const T2 = trajet(R, R2, yRack, yRack, 0.5, true), T3 = trajet(R2, A2, yRack, yMat, V_CHARGE, false, via(R2, A2)), T4 = trajet(A2, A, yMat, yMat, 0.5);
  const T5 = trajet(A, A2, yMat, yMat, 0.5, true), T6 = trajet(A2, F, yMat, yF, V_VIDE, false, via(A2, F));
  const n4 = Math.max(1, Math.round(o.tours * 4)), PRISE = 0.8, MONTE = 0.8, LACHE = 0.6;
  const D = [T1.D + T1b.D, PRISE + 3.5, T2.D + T3.D, T4.D + 1, MONTE + n4 * QUART, LACHE + T5.D + T6.D + 0.3];
  const ET = ETAPES_AJOUT.map((e, i) => ({ ...e, d: D[i], t: D.slice(0, i).reduce((a, b) => a + b, 0) }));
  const DUREE = ET.at(-1).t + ET.at(-1).d;

  // la tige tenue debout : sa prise est à prisH de son pied ; elle passe un peu plus bas que la boîte du saver sub.
  // Au rack, il la saisit plus haut, puis descend sa prise en fléchissant et en la soulevant (gesteRack, manoeuvre.js).
  const prisH = Math.min(1.1, Math.max(0.25, mPorte.h + hauteurSol(A.x, A.z) - bas.y));
  let pris = prisH;
  const Q0 = new THREE.Quaternion(), qa = new THREE.Quaternion(), pa = new THREE.Vector3(), v = new THREE.Vector3();
  // orientation au mât : l'inclinaison du mât (qDroit), et le tour sur l'axe (psi), rendu à la tige pour qu'elle ne vrille pas
  const qMat = mat.getWorldQuaternion(new THREE.Quaternion()).multiply(o.pose), psi = 2 * Math.atan2(qMat.y, qMat.w);
  const qDroit = qMat.multiply(new THREE.Quaternion().setFromAxisAngle(Y, -psi));
  const tenue = () => {                                           // contre lui, le haut un peu penché vers l'avant (≈ 6°)
    qa.setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyAxisAngle(Y, aide.rotation.y), 0.1);
    pa.copy(ch.prise(aide)).addScaledVector(v.copy(Y).applyQuaternion(qa), -prisH);
  };
  const mains = (poids = 1, phi = 0, auRack = false) => {         // la gauche au-dessus, la droite en dessous, de part et d'autre de l'axe
    G.updateWorldMatrix(true, false);
    const ax = Y.clone().applyQuaternion(G.getWorldQuaternion(new THREE.Quaternion())), pied = G.getWorldPosition(new THREE.Vector3());
    const cote = ch.coteGauche(aide), vers = aide.position.clone().sub(pied).setY(0).normalize();
    const main = (c, h) => pied.clone().addScaledVector(ax, pris + h).add(c.applyAxisAngle(ax, phi).multiplyScalar(R_MAIN).addScaledVector(vers, 0.012));
    const cG = main(cote.clone(), 0.11), cD = main(cote.clone().negate(), -0.09); if (auRack) penche(aide, cG, cD, poids);
    ch.mainsSur(aide, cG, cD, poids);
  };
  const chez = (parent) => { if (G.parent !== parent) parent.attach(G); };
  const auMat = (x, tours) => { chez(mat); G.position.set(x + tours * PAS, MAST.rodY, 0); G.quaternion.copy(o.pose); mesh.rotation.y = ang0 - psi - tours * Math.PI * 2; };   // vissée à droite, vue d'en haut
  const marche = (tr, t, nom) => { const e = tr.en(Math.min(Math.max(0, t), tr.D)); aide.position.copy(e.pos); aide.rotation.set(0, e.yaw, 0); ch.posture(aide, nom, e.pas, null, 0, e.amp); };
  const fixe = (P, yaw) => { aide.position.copy(P); aide.rotation.set(0, yaw, 0); };
  // quarts de tour : tourner 70 % du temps, reprendre la prise 30 % (comme au dévissage)
  const spin = (u) => { const x = lin(u) * n4, i = Math.min(n4 - 1, Math.floor(x)), f = Math.min(1, x - i), k = lisse(Math.min(1, f / 0.7));
    return [(i + k) / n4 * o.tours, -(f < 0.7 ? k : 1 - lisse((f - 0.7) / 0.3)) * Math.PI / 2]; };
  const auRack = () => { chez(rack); G.position.copy(slot.p); G.quaternion.copy(slot.q); };
  const enMain = () => { chez(ch.scene); mesh.rotation.y = ang0; };
  const contreLui = () => { enMain(); tenue(); G.quaternion.copy(qa); G.position.copy(pa); mains(); };

  function poser(t) {
    O.tete(o.dx, o.ang);                                          // la tête ne bouge pas : foreuse au neutre
    aide.userData.enMarche = true; pris = prisH;
    if (t < ET[1].t) {                                            // il va au rack
      auRack(); if (t < T1.D) marche(T1, t, 'debout'); else marche(T1b, t - T1.D, 'debout');
      return;
    }
    if (t < ET[2].t) {                                            // saisit la tige, la redresse sur son pied, fléchit, la soulève
      const tt = t - ET[1].t, u = lin((tt - PRISE) / 3.5), w = lisse(tt / PRISE), g = gesteRack(u, prisH); fixe(R, yRack); pris = g.pris;
      if (g.l > 0) { ch.posture(aide, 'porte'); tenue(); }        // là où il la portera
      ch.posture(aide, { debout: 1 - w, pousse: w * g.pose.pousse, porte: w * g.pose.porte, accroupi: w * g.pose.accroupi }); bottesFixes(aide, mPorte.pieds);
      if (u > 0) enMain(); else auRack();
      if (g.l > 0) { G.quaternion.slerpQuaternions(Q0, qa, g.l); G.position.lerpVectors(pSlot, pa, g.l); } else if (u > 0) { G.position.copy(pSlot); G.quaternion.slerpQuaternions(qSlot, Q0, g.k); }
      mains(w, 0, true); return;
    }
    if (t < ET[3].t) {                                            // recule d'un pas, se tourne et porte la tige au mât
      const tt = t - ET[2].t; if (tt < T2.D) marche(T2, tt, 'porte'); else marche(T3, tt - T2.D, 'porte');
      contreLui(); return;
    }
    if (t < ET[4].t) {                                            // s'avance, puis redresse la tige sous la boîte du saver sub
      const tt = t - ET[3].t; if (tt < T4.D) { marche(T4, tt, 'porte'); contreLui(); return; }
      fixe(A, yMat); ch.posture(aide, 'porte'); enMain(); tenue();
      const k = lisse(tt - T4.D); G.quaternion.slerpQuaternions(qa, qDroit, k); G.position.lerpVectors(pa, bas, k); mains(); return;
    }
    if (t < ET[5].t) {                                            // la monte dans la boîte, puis la visse par quarts de tour
      const tt = t - ET[4].t; fixe(A, yMat); ch.posture(aide, 'porte');
      const k = lisse(tt / MONTE), [tours, phi] = tt < MONTE ? [0, 0] : spin((tt - MONTE) / (n4 * QUART));
      auMat(o.x - (SORT + BAS) * (1 - k), tours); mains(1, phi); return;
    }
    // la tige tient au saver sub : il la lâche, recule et attend à plus de 1,5 m, tourné vers le mât
    const tt = t - ET[5].t, w = lisse(tt / LACHE), tr = tt - LACHE; auMat(o.x, o.tours);
    if (tr <= 0) { fixe(A, yMat); ch.posture(aide, { porte: 1 - w, debout: w }); if (w < 1) mains(1 - w); return; }
    if (tr < T5.D) marche(T5, tr, 'debout'); else marche(T6, tr - T5.D, 'debout');
    if (tr >= T5.D + T6.D) aide.userData.enMarche = false;
  }
  return { ETAPES: ET, DUREE, poser, tige: { g: G, mesh }, fin: { dx: o.dx, ang: o.ang, x: o.x + o.tours * PAS } };
}

// ---------- règles de la partie ----------
const GESTES = {
  saverLibre: () => 'Tête dévissée du train, tenu par les slips',
  tigeEngagee: n => n > 1 ? `${n} tiges prises au rack et engagées à la main par l'aide-foreur` : 'Tige prise au rack et engagée à la main par l\'aide-foreur',
  jointsSerres: () => 'Saver sub et joint du bas serrés par la machine',
  foreReprise: () => 'Foration reprise avec la tige ajoutée',
};
export const MESSAGES_AJOUT = {
  saverCasse: 'Joint cassé. Gardez la rotation inverse : la tête se dévisse de la tige.',
  saverLibre: 'Tête libre. Lâchez la rotation, puis montez la tête.',
  tigeEngagee: 'La tige tient au saver sub et l\'aide-foreur s\'est retiré. À vous.',
  jointsSerres: 'Les deux joints sont serrés. Lâchez la rotation.',
  foreReprise: 'La foration a repris avec la tige ajoutée.',
};

// pied de la tige quand son filet commence à prendre dans le saver sub, et place libre au-dessus de la broche des slips
const xEngage = p => p.bout() - TOURS * PAS - L_TIGE;
const place = p => xEngage(p) - SORT - BAS - (p.haut(p.tiges.length - 1) + BROCHE) - JEU;

/** Donne à la partie qui commence le but « ajouter une tige et reforer » ; p : la machine (pilotage.js), console déjà prise. */
export function commenceAjout(p) {
  const etapes = ['saverLibre', 'tigeEngagee', 'jointsSerres', 'foreReprise'];
  p.partie = { ajout: true, mat: false, etapes, sur: etapes.length, debut: p.temps, gestes: {}, fautes: new Map() };
  let prof = 0;                                                   // profondeur du trou quand les joints ont été serrés
  p.ajout = {
    gestes: GESTES,
    // la machine dévisse le saver sub : voulu quand elle quitte le train tenu par les slips, jamais sur la tige qu'on visse
    devisse: top => p.tenue === top ? null : 'Rotation inverse : la tige se dévisse de la tête. Relâchez, puis tournez dans l\'autre sens (rotation avant).',
    peut() {
      const top = p.tiges.length - 1;
      if (p.saver.e > 0) return p.tenue === top || p.grappes().at(-1).length > 1 ? 'La tête est vissée au train : fermez les slips sur la coche, puis dévissez-la (rotation inverse).' : 'Une tige est déjà au saver sub : posez-la sur celle des slips et vissez-la.';
      if (p.tenue >= 0 && p.tenue < top) return 'Une tige est déjà posée sur celle des slips : descendez la tête dessus et vissez-la.';
      if (p.tenue !== top) return 'Le train doit être pris par les slips : fermez-les sur sa coche.';
      const h = place(p);
      if (h < 0) return `La tige de 5 pi ne passe pas sous la tête : montez la tête de ${f2(h - 0.005)} m.`;
      if (h > LEVEE) return `Tête trop haute : l'aide-foreur ne peut pas y lever la tige. Descendez la tête de ${f2(h - LEVEE + 0.005)} m.`;
      if (!tigeDuRack(p.ch)) return `Plus de tige à prendre au rack${resteAuRack(p.ch) ? ' : celles qui restent font partie du décor' : ''}.`;
      return devantLeRack(p.ch, p.ch.rackTiges.userData.prochain - 1)?.join(' ') || null;
    },
    envoie() {
      const T = p.tiges.at(-1), M = apporteTige(p.ch, p.anim, { mat: T.g.parent, pose: T.g.quaternion.clone(), x: xEngage(p), dx: p.s.dx, ang: p.s.ang, tours: TOURS_MAIN });
      p.aideM = { M, t: 0, tige: null, finit() {
        p.tiges.push({ ...M.tige, spin: M.tige.mesh.rotation.y, x: M.fin.x }); p.joints.push({ e: 0 });
        p.saver = { e: TOURS_MAIN, casse: false, serre: false }; p.avant = null;
        garde(p.ch, p.ch.aide); garde(p.ch, M.tige.g);
        p.evenement('tigeEngagee');
      } };
      p.evenement('aide');
      return null;
    },
    suit() {
      const g = p.partie.gestes, top = p.tiges.length - 1;
      if (g.tigeEngagee > (g.jointsSerres || 0) && p.saver.e >= TOURS && p.joints[top - 1].e >= TOURS) { prof = p.bienFore(); p.evenement('jointsSerres'); }
      if (g.jointsSerres > (g.foreReprise || 0) && p.bienFore() - prof >= FORE) p.evenement('foreReprise');
    },
    reste: () => Math.max(0, FORE - (p.bienFore() - prof)),
  };
}

// ---------- départ au menu ----------
/**
 * Bouton « Ajouter une tige » de la tuile « Piloter ». La foreuse garde son état (simulation continue) : quand un autre exercice
 * ou un cycle de tiges est commencé, le premier toucher le dit, le second (après 1 s, dans les 10 s) repart d'un chantier neuf sur le
 * départ demandé. L'inverse aussi : « Train dans le trou » ou « Mât couché » touché pendant qu'on ajoute une tige. Le reste
 * de la tuile garde ses propres règles (main.js).
 */
export function installeDepartAjout({ tuile, pilote, empeche, commence, repart, entre, toast, horloge = () => performance.now() }) {
  const confirme = creeConfirmation({ horloge });
  tuile.addEventListener('click', e => {
    const b = e.target.closest('button') || tuile.querySelector('#btn-piloter-forage'), ajout = b.id === 'btn-piloter-ajout', p = pilote();
    if (!ajout && !(p.prend && p.ajout)) return;
    e.stopImmediatePropagation();
    const non = empeche(); if (non) { toast(non, 3600); return; }
    if (p.prend ? ajout !== !!p.ajout : commence()) {
      const c = confirme(b.id);
      if (c === 'avertir') toast(`${p.prend ? 'Un autre exercice est commencé à la console' : 'Le cycle de tiges est commencé'} : la foreuse garde son état. Touchez encore ce bouton pour repartir d'un chantier neuf.`, 8000);
      if (c === 'oui') repart(b.id);
      return;
    }
    entre();
  }, true);
}

// ---------- « Que faire ? » (piloter.js l'appelle quand le groupe tourne, sans l'aide au mât ni train échappé) ----------
/** Rend [consigne, précision] selon l'état de la machine, quel que soit le chemin pris pour y arriver. */
export function conseilAjout(p) {
  const s = p.s, top = p.tiges.length - 1, ten = p.tenue, visse = p.saver.e > 0, gT = visse ? p.grappes().at(-1) : null, g = p.partie.gestes;
  const mode = p.cmd.mode !== 'forage' ? ' Passez d\'abord en mode Drilling (touche M).' : '';
  const FERME = 'fermez les slips (clavier 12, colonne 6 en haut, touche 6).' + mode, OUVRE = 'ouvrez les slips (clavier 12, colonne 6 en bas, Maj+6)' + mode;
  const tours = e => `${e.toFixed(1).replace('.', ',')} tours sur ${TOURS}.`;
  const coupe = () => { const o = p.ouverts()[0], k = { air: ['Fermez l\'air du marteau', 1], eau: ['Fermez l\'eau', 2], pompeEau: ['Arrêtez la pompe à eau', 3] }[o];
    return k ? [`${k[0]} avant de travailler au joint : clavier 12, colonne ${k[1]} en bas (Maj+${k[1]}).` + mode, 'Un joint va s\'ouvrir, et l\'aide-foreur manipule la tige à la main.'] : null; };

  if (ten === top) {
    const c = coupe(); if (c) return c;
    if (visse) return ['Slips fermés sur la coche. Rotation inverse (joystick droit vers le bas, ↓) : la tête se dévisse de la tige.' + mode, `Gardez-la jusqu'à ce que la tête soit libre. Encore ${tours(p.saver.e).replace(` sur ${TOURS}`, '')}`];
    const h = place(p);
    if (h < 0) return ['Tête libre. Montez-la : joystick gauche vers le haut (W), ou avance rapide (colonne 4 en bas, Maj+4).' + mode, `Encore ${f2(h - 0.1)} m : il faut la place d'une tige de 5 pi.`];
    if (h > LEVEE) return ['Tête trop haute pour l\'aide-foreur. Descendez-la : joystick gauche vers le bas (S).' + mode, `De ${f2(h - LEVEE + 0.05)} m : il doit pouvoir y engager la tige à la main.`];
    if (Math.abs(s.w) > 0.02 || Math.abs(s.v) > 0.002) return ['Mettez rotation et avance au neutre (point 22) : lâchez les joysticks.', ''];
    if (!tigeDuRack(p.ch)) return [`Plus de tige à prendre au rack${resteAuRack(p.ch) ? ' : celles qui restent font partie du décor' : ''}. L'exercice s'arrête ici.`, '« Menu » montre le bilan.'];
    const non = devantLeRack(p.ch, p.ch.rackTiges.userData.prochain - 1); if (non) return [non[0], `${non[1]} La foreuse garde son état.`];
    return ['Tête relevée, foreuse au neutre. Faites signe à l\'aide-foreur (bouton jaune de cette consigne, ou touche G).', 'Il prend une tige au rack et l\'engage à la main dans le saver sub.'];
  }
  if (ten >= 0 && ten === top - 1 && !(p.joints[ten].e > 0)) {   // tige ajoutée, pas encore vissée à celle des slips
    const c = coupe(); if (c) return c;
    const appui = p.haut(ten) + TOURS * PAS;
    if (!visse) {
      const e = p.bout() - (p.haut(top) + TOURS * PAS);
      return e > 0.003 ? ['La tête a lâché la tige, posée sur celle des slips. Descendez la tête dessus : joystick gauche vers le bas (S).' + mode, `Encore ${f2(e)} m.`]
        : ['Tête posée sur la tige. Rotation avant lente (joystick droit vers le haut, ↑) : elle se revisse.' + mode, ''];
    }
    const h = p.tiges[top].x - appui;
    if (h > 0.004) return ['La tige pend au saver sub. Descendez-la doucement : joystick gauche vers le bas (S), jusqu\'à la tige des slips.' + mode, `Encore ${f2(h)} m. Personne à moins de 1,5 m du mât.`];
    return ['Tige posée sur celle des slips. Rotation avant (joystick droit vers le haut, ↑) : la machine serre le saver sub, puis le joint du bas.' + mode, `Saver sub : ${tours(p.saver.e)}`];
  }
  if (ten >= 0) {
    if (visse && ten === top - 1 && (p.joints[ten].e < TOURS || p.saver.e < TOURS)) return ['Continuez la rotation avant : le joint du bas se visse.' + mode, `Joint du bas : ${tours(p.joints[ten].e)}`];
    if (ten === top - 1 && g.jointsSerres) return [`Joints serrés, lâchez la rotation. Puis ${OUVRE} : le train pend à la tête.`, 'Ensuite, on refore.'];
    return [`Les slips tiennent une tige plus basse. Lâchez les joysticks, puis ${OUVRE} : le train pend à la tête.`, 'On ajoute une tige quand la tige du haut est à la table, marteau au fond.'];
  }
  if (!visse) return ['Rien ne retient le train : ' + FERME, ''];
  // le train pend à la tête, slips ouverts
  if (gT[0] > 0) return ['La tige du bas n\'est plus tenue. Avant de visser, ' + FERME, 'Les slips doivent tenir le train pendant que la tige se visse.'];
  const bouge = d => `${d > 0 ? 'Montez' : 'Descendez'} le train de ${f2(d)} m : joystick gauche ${d > 0 ? 'vers le haut (W)' : 'vers le bas (S)'}, jusqu'à ce que la coche arrive à la table.` + mode;
  const j = p.joints.findIndex(J => J.e < TOURS);
  if (j >= 0) { const e = X_TABLE - p.haut(j), POURQUOI = 'Un joint n\'est pas serré à fond : les slips reprennent la tige du bas, puis on finit de visser.';
    return Math.abs(e) > TOL ? ['Ne forez pas. ' + bouge(e), POURQUOI] : ['Ne forez pas. Lâchez les joysticks et ' + FERME, POURQUOI]; }
  const leve = p.tiges[0].x - s.fond, d = X_TABLE - p.haut(top);
  if (-d - leve <= TOL) {                                         // marteau au fond, la tige du haut est à la table : course finie
    if (Math.abs(s.w) > 0.3) return ['Course finie. Arrêtez la rotation et l\'avance : lâchez les joysticks.', 'Les slips ne se ferment jamais sur une tige qui tourne.'];
    if (Math.abs(d) > TOL) return [bouge(d), 'Rotation arrêtée, slips ouverts.'];
    return ['Course finie : la coche de la tige est à la table. Maintenant, ' + FERME, 'Les slips vont tenir le train pendant que la tête s\'en va.'];
  }
  if (s.tables < 0.95) return [`Finissez d'ouvrir : ${OUVRE}.`, ''];
  const fini = g.foreReprise >= g.jointsSerres ? `But atteint. Vous pouvez forer jusqu\'à la fin de la course${tigeDuRack(p.ch) ? ', puis ajouter une autre tige' : '. C\'était la dernière tige à prendre au rack'}.` : '';
  if (!s.air) return ['On refore. Ouvrez l\'air : clavier 12, colonne 1 en haut (touche 1).' + mode, fini || 'Ici, l\'air haute pression est fourni.'];
  if (!s.eau) return ['Ouvrez l\'eau : clavier 12, colonne 2 en haut (touche 2).' + mode, fini || 'Jamais de forage sans eau : poussière de silice.'];
  if (s.w < 0.5) return ['Rotation avant : joystick droit vers le haut (↑).' + mode, fini];
  if (!p.fore) return ['Avance, sans lâcher la rotation : joystick gauche vers le bas (S), jusqu\'au fond du trou.' + mode, fini || (leve > 0.004 ? `Marteau à ${f2(leve)} m du fond.` : '')];
  return ['Le marteau fore. Gardez la rotation (joystick droit vers le haut, ↑) et l\'avance (joystick gauche vers le bas, S).', fini || `Encore ${Math.ceil(p.ajout.reste() * 100)} cm à forer avec la tige ajoutée.`];
}
