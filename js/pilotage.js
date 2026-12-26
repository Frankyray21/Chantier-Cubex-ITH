// pilotage.js : la Cubex MRI 5200 pilotée par ses vraies commandes (v43).
// Commandes relevées au manuel de la foreuse (ForceTech, projet P15125-MRI) :
//   F22 / F23 : console IP67 (télécommande) — joysticks gauche et droit, clavier 12 boutons, clavier 8 boutons,
//               potentiomètres Hold Back et Pull-Down, écran couleur Danfoss, arrêt d'urgence, sélecteur TRAM / SET-UP / Drilling ;
//   F19 / F20 : schéma hydraulique — banc de mise en place (UPPER STING, LOWER STING, MAST TABLE, FEED EXT, MAST DUMP,
//               SLIDE OVER, MAST SWING), banc de chenilles (LEFT TRAM, RIGHT TRAM), banc de forage (SLOW FEED, WATER PUMP,
//               AIR, CENTRALIZER, SLIPS, FAST FEED, ROTATION), soupapes proportionnelles PULL DOWN et HOLD BACK.
// Ce module ne fait que la machine : état, limites, verrouillages, train de tiges. La console (console.js) lui passe les
// commandes. Simulation continue : rien n'apparaît ni ne disparaît ; chaque tige garde sa place.
//
// Train de tiges (repère du mât, X le long du mât) : tiges de 5 pi du bas (0) vers le haut. Chaque joint vissé garde son
// engagement e (tours, 0 à TOURS = 7, filet conique ; 5 filets au pouce ; mêmes valeurs que cycle.js). Une tige reste à sa place tant que rien ne la porte :
// elle pend à la tête (saver sub vissé), elle est prise par les slips (coche à la table), ou elle repose sur ce qu'il y a dessous.
import * as THREE from '../vendor/three.module.min.js';
import { MAST } from './p3d/models/cubex-mri-5200/mast.js';
import { FRAME } from './p3d/models/cubex-mri-5200/frame.js';
import { EXT_FORAGE, EXT_TRANSPORT } from './p3d/models/cubex-mri-5200/general.js';
import { BASCULE_TRANSPORT } from './p3d/anim/cubex-transport.js';
import { outils, L_TIGE, PAS, TOURS, X_JOINT } from './cycle.js';
import { sortieTige, devantLeRack } from './manoeuvre.js';
import { PROFIL } from './galerie.js';
import { hauteurSol } from './sol.js';
import { ecartMat } from './amenagement.js';

const SAVER_BAS = 0.304;           // bout du saver sub sous l'axe de la tête (F18)
const X_TABLE = X_JOINT;           // haut de la tige quand les slips la prennent (coche dans les mâchoires du haut des tables, v43)
const TOL_COCHE = 0.035;           // les slips trouvent la coche à ± 3,5 cm
const DX_MIN = -1.36, DX_MAX = 1.42;   // course du chariot (tête) sur le mât, depuis sa pose du modèle
const V_LENTE = 0.12, V_RAPIDE = 0.4;  // avance (m/s) : SLOW FEED (joystick), FAST FEED (boutons)
const MONTEE = 0.61;               // montée au joystick : part fixe de V_LENTE (le Hold Back ne s'y oppose pas : ligne de bypass)
const W_MAX = 2 * Math.PI * 1.0;   // rotation : 60 tr/min au plus
const PENETRATION = 0.012;         // marteau ITH : 0,7 m/min au plus (air, rotation, pull-down à fond)
const CASSE = 0.3;                 // tours inverses qui cassent un joint serré
const BASCULES = ['air', 'eau', 'pompeEau'], NOMS = { air: 'l\'air', eau: 'l\'eau', pompeEau: 'la pompe à eau' };   // clavier 12, colonnes 1 à 3
const nomme = O => O.map(id => NOMS[id]).join(', ').replace(/, (?!.*, )/, ' et ');   // « l'air, l'eau et la pompe à eau »
const lisse = k => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/** Libellés des commandes, tels que sur les décalques de la console (F22). */
export const FONCTIONS = {
  // clavier 12 boutons : colonnes 1 à 6, rangée du haut (↑) et du bas (↓)
  forage: [
    { id: 'air', haut: 'Air ON', bas: 'Air OFF', bascule: true },
    { id: 'eau', haut: 'Eau ON', bas: 'Eau OFF', bascule: true },
    { id: 'pompeEau', haut: 'Pompe à eau ON', bas: 'Pompe à eau OFF', bascule: true },
    { id: 'rapide', haut: 'Avance rapide ↓', bas: 'Avance rapide ↑' },
    { id: 'centreur', haut: 'Centreur fermer', bas: 'Centreur ouvrir' },
    { id: 'slips', haut: 'Slips fermer', bas: 'Slips ouvrir' },
  ],
  miseEnPlace: [
    { id: 'stingHaut', haut: 'Stinger haut sortir', bas: 'Stinger haut rentrer' },
    { id: 'stingBas', haut: 'Stinger bas rentrer', bas: 'Stinger bas sortir' },
    { id: 'glissiere', haut: 'Glissière ←', bas: 'Glissière →' },
    { id: 'bascule', haut: 'Relever le mât', bas: 'Coucher le mât' },
    { id: 'pivot', haut: 'Pivot du mât ⟲', bas: 'Pivot du mât ⟳' },
    { id: 'extension', haut: 'Extension : remonter', bas: 'Extension : descendre' },
  ],
};

// Bilan de la partie : le message de l'alarme, la faute, le bon geste et, quand le jeu la cite, la règle. Les autres
// messages (groupe arrêté, joint serré, bout de course, air coupé…) renseignent : ce ne sont pas des fautes.
export const FAUTES = [
  [/^Aide-foreur au mât/, 'Commande touchée pendant que l\'aide-foreur manipulait la tige', 'Aucune main sur la console tant qu\'il est au mât.', 'PRO-OP-ITH-001, encadré du début'],
  [/à moins de 1,5 m du mât/, 'Mouvement demandé avec quelqu\'un à moins de 1,5 m du mât', 'Faites reculer tout le monde avant de bouger une pièce.', 'PRO-OP-ITH-004, point 15'],
  [/^Train échappé/, 'Train échappé dans le trou', 'Ouvrez les slips seulement quand le train pend à la tête.'],
  [/^Slips ouverts : plus rien ne tient/, 'Slips ouverts sur un train que rien ne tient', 'Ouvrez les slips seulement quand le train pend à la tête.'],
  [/^Joint cassé, air ou eau ouverts/, 'Joint cassé avec l\'air ou l\'eau ouverts', 'Fermez l\'air, l\'eau et la pompe à eau avant de casser un joint.'],
  [/^Un joint n'est pas serré à fond/, 'Foration avec un joint pas serré', 'Serrez tous les joints à fond avant de forer.'],
  [/^Forage sans eau/, 'Forage sans eau : poussière de silice', 'Ouvrez l\'eau avant de forer.'],
  [/^Les slips frappent la tige qui tourne/, 'Slips fermés sur une tige qui tourne', 'Arrêtez la rotation, puis fermez les slips.'],
  [/^Les slips frappent la tige : la coche/, 'Slips fermés à côté de la coche', 'Amenez la coche à la table, puis fermez les slips.'],
  [/^Rotation inverse : la tige se dévisse/, 'Rotation inverse au lieu de visser la tige', 'Pour serrer une tige : rotation avant, joystick droit vers le haut.'],
  [/^Slips fermés sur le train vissé/, 'Avance forcée, slips fermés', 'Ouvrez les slips avant de monter ou de descendre le train.'],
  [/^Le joint du saver sub est cassé/, 'Rotation gardée après la casse du joint', 'Relâchez dès que le joint casse : l\'aide-foreur finit de dévisser à la main.'],
  [/^Train de tiges dans le/, 'Mât commandé avec le train de tiges dans le trou', 'Réglez le mât avant de forer, ou sortez d\'abord toutes les tiges.'],
  [/^Pied du mât au sol/, 'Mât couché avec le pied au sol', 'Remontez l\'extension avant de coucher le mât.'],
  [/^Mât levé : couchez/, 'Chenilles commandées avec le mât levé', 'Couchez le mât sur le toit avant de rouler.'],
  [/la foreuse s'arrête/, 'Passage occupé devant la foreuse', 'Dégagez le passage avant de rouler : personne ne reste devant.'],
].map(([motif, titre, geste, regle]) => ({ motif, titre, geste, regle }));
// gestes réussis, dans l'ordre du bilan (événements de la machine)
const GESTES = {
  matLeve: () => 'Mât relevé', piedPose: () => 'Pied du mât posé au sol',
  rangee: n => n > 1 ? `${n} tiges sorties et rangées au rack` : 'Une tige sortie et rangée au rack',
  coche: n => `Slips fermés sur la coche : ${n} fois`, saverCasse: n => `Joint du saver sub cassé à la machine : ${n} fois`,
  jointLibre: n => `Joint tige sur tige dévissé à la machine : ${n} fois`, saverEngage: n => `Saver sub revissé sur la tige : ${n} fois`,
};

export class Pilotage {
  /**
   * ch : le chantier ; anim : mât animé (cubex-mat.js) ; repli : animerTransport ; cubex : groupe de la foreuse ;
   * mat14 : nœud du mât ; depart : { bascule, extension, transport } (pose de la scène au moment où l'on prend la console).
   */
  constructor(ch, { anim, repli, cubex, mat14 }) {
    this.ch = ch; this.anim = anim; this.repli = repli; this.cubex = cubex; this.mat14 = mat14;
    this.O = outils(anim);
    this.prend = false;            // vrai dès que la console a été prise : la machine n'est plus jouée par les boutons de manœuvre
    this.alarmes = [];             // { t, texte, grave } : journal affiché à l'écran Danfoss
    this.actives = new Map();      // alarmes en cours (clé → texte), effacées quand la cause disparaît
    this.temps = 0;
    // commandes (écrites par la console)
    this.cmd = { mode: 'forage', joyG: 0, joyD: 0, holdBack: 0.4, pullDown: 0.3, boutons: new Set() };
    // état de la machine
    this.s = {
      estop: false, pompe: false, air: false, eau: false, pompeEau: false,
      centreur: 1, tables: 1,      // 1 : ouverts, 0 : fermés
      dx: 0, ang: 0,               // course de la tête (m) et angle du saver sub (rad)
      w: 0, v: 0,                  // rotation (rad/s) et avance (m/s) réelles
      bascule: 0, extension: EXT_FORAGE, pivot: 0, glissiere: 0, stingHaut: 0, stingBas: 0,
      pRot: 0, pAvance: 0,         // pressions affichées (bar)
      fond: 0, profondeur: 0, malFore: 0, transport: false,   // malFore : mètres forés avec un joint pas serré
    };
    this.tiges = [];               // { g, mesh, spin, x (pied) }, du bas vers le haut
    this.joints = [];              // joints[i] : entre tiges[i] et tiges[i+1] : { e }
    this.saver = { e: 0, casse: false };
    this.tenue = -1;               // tige prise par les slips
    this.aideM = null;             // séquence de l'aide-foreur en cours (manoeuvre.js)
    this.ajout = null;             // règles de la partie « Ajouter une tige » (ajout-tige.js), sinon null
    this.prepareMobiles();
  }

  // ---------- pièces de la mise en place (pivot, glissière, stingers) ----------
  prepareMobiles() {
    const f08 = this.cubex.children.find(c => c.userData.partRef === '5');
    const de = (n, ref) => (n?.children || []).filter(c => c.userData.partRef === ref);
    // support coulissant (25) et tout ce qui est dessus suivent la glissière latérale
    this.support = de(f08, '25').map(p => ({ p, z: p.position.z }));
    this.brides = de(f08, '23');                 // bride de l'actionneur rotatif : tourne avec le mât (pivot)
    this.mobilesRepli = this.repli.mobiles.filter(o => o !== this.mat14);
    // milieu des deux chenilles (F05), dans le repère de la foreuse : c'est autour de lui qu'elle tourne (mode TRAM)
    const b = new THREE.Box3(); this.cubex.updateWorldMatrix(true, true);
    for (const c of this.cubex.children) if (c.userData.partRef === 'F05') b.expandByObject(c);
    this.milieu = b.isEmpty() ? new THREE.Vector3() : this.cubex.worldToLocal(b.getCenter(new THREE.Vector3())).setY(0);
    // axe du trou mât debout (le modèle est monté dans cette pose), dans le repère de la foreuse
    this.axe0 = this.cubex.worldToLocal(this.mat14.localToWorld(new THREE.Vector3(X_JOINT, MAST.rodY, 0)));
    // stingers (F15 rep. 38, F19 UPPER / LOWER STING) : tige chromée et patin, dans le repère du mât, côté -Z
    const chrome = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 1, roughness: 0.18 });
    const acier = new THREE.MeshStandardMaterial({ color: 0x3a3b3d, metalness: 0.7, roughness: 0.55 });
    const stinger = (x0, sens) => {
      const g = new THREE.Group(); g.position.set(x0, 0, -0.27);
      const tige = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1, 18), chrome);
      tige.rotation.z = -Math.PI / 2 * sens;  // axe X du mât
      const patin = new THREE.Group();
      const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.2, 0.2), acier);
      const chape = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 16), acier); chape.rotation.z = Math.PI / 2;
      chape.position.x = -0.03 * sens; patin.add(plaque, chape);
      g.add(tige, patin);
      for (const m of [tige, plaque, chape]) { m.castShadow = m.receiveShadow = true; m.userData.anime = true; }
      this.mat14.add(g);
      return { g, tige, patin, sens };
    };
    this.stHaut = stinger(2.96, 1);
    this.stBas = stinger(0.1, -1);
    this.majStingers();
  }
  majStingers() {
    for (const [st, l] of [[this.stHaut, this.s.stingHaut], [this.stBas, this.s.stingBas]]) {
      const v = Math.max(0.002, l + 0.03);
      st.tige.scale.y = v; st.tige.position.x = st.sens * v / 2;
      st.patin.position.x = st.sens * (v + 0.012);
    }
  }

  // ---------- prise de la console ----------
  /** Reprend l'état laissé par les manœuvres de la scène (repos : train dans le trou ou transport). */
  prendDepuis({ bascule, extension, transport }) {
    if (this.prend) return;
    this.prend = true;
    const s = this.s, A = this.anim.corps;
    s.bascule = bascule; s.extension = extension; s.transport = transport;
    const rod = g => ({ g, mesh: g.children[0], spin: g.children[0].rotation.y, x: g.position.x });
    if (!transport) {
      // départ (fin du forage, cycle.js) : tige du haut vissée au saver sub, joint du saver sub juste au-dessus des tables
      const bas = rod(A.bas), haut = rod(A.haut.parent);
      // la suite du train est déjà dans le trou, vissée sous la tige noire
      const dessous = [];
      for (let i = 0; i < 3; i++) {
        const g = A.bas.clone(); A.bas.parent.add(g);
        g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.anime = true; } });
        dessous.unshift(rod(g));
      }
      this.tiges = [...dessous, bas, haut];
      for (let i = dessous.length - 1; i >= 0; i--) this.tiges[i].x = this.tiges[i + 1].x - L_TIGE;
      this.joints = this.tiges.slice(1).map(() => ({ e: TOURS }));
      this.saver = { e: TOURS, casse: false, serre: true };   // serre : serré à fond, pas encore cassé (même un peu entamé)
      s.dx = this.dxDe(haut.x + L_TIGE, TOURS);
      s.ang = A.saver ? A.saver.rotation.x : 0;
      s.fond = this.tiges[0].x;
    } else {
      s.dx = this.O.dxDe(X_TABLE) - 0.6; s.ang = 0; s.fond = -40;
    }
    s.tables = 1; s.centreur = 1;
    this.profondeur0 = s.fond;
    // but selon le départ : relever le mât et poser son pied, ou sortir trois tiges (moins si le rack ou le trou n'en ont plus tant)
    const r = this.ch.rackTiges?.userData;
    this.partie = { mat: !!transport, sur: transport ? 2 : Math.max(0, Math.min(3, this.tiges.length - 1, r ? r.capacite - r.prochain : 0)), debut: this.temps, gestes: {}, fautes: new Map() };
    this.applique();
  }

  // ---------- but et bilan de la partie ----------
  evenement(e) { const P = this.partie; if (P) P.gestes[e] = (P.gestes[e] || 0) + 1; this.onEvenement?.(e); }
  avancement() {
    const P = this.partie; if (!P) return null;
    const fait = P.etapes ? P.etapes.filter(e => P.gestes[e]).length : P.mat ? (P.gestes.matLeve ? 1 : 0) + (P.gestes.piedPose ? 1 : 0) : P.gestes.rangee || 0;
    return { ...(this.ajout ? { ajout: true } : {}), mat: P.mat, sur: P.sur, fait: Math.min(P.sur, fait), atteint: P.sur > 0 && fait >= P.sur, fautes: [...P.fautes.values()].reduce((a, n) => a + n, 0) };
  }
  /** Ce que la personne a fait : gestes réussis, fautes (les plus fréquentes d'abord), règles à revoir et minutes. */
  bilan() {
    const P = this.partie; if (!P) return null;
    const fautes = [...P.fautes].map(([f, n]) => ({ ...f, n })).sort((a, b) => b.n - a.n), fore = this.bienFore();
    const D = this.ajout?.gestes || GESTES, gestes = Object.keys(D).filter(e => P.gestes[e]).map(e => D[e](P.gestes[e]));
    if (fore >= 0.05) gestes.push(`${fore.toFixed(2).replace('.', ',')} m forés`);
    return { ...this.avancement(), gestes, liste: fautes, regles: [...new Set(fautes.map(f => f.regle).filter(Boolean))], minutes: Math.max(1, Math.round((this.temps - P.debut) / 60)) };
  }

  // Poussée de l'avance lente vers le bas, de 0 à 1 : le PULL DOWN pousse, le HOLD BACK retient. Schéma F19 : la valve de
  // séquence et la cartouche HOLD BACK (rep. 44 et 45) sont sur la ligne SLOW FEED seulement ; l'avance rapide ne passe pas
  // par elles. Les parts sont estimées : le manuel ne donne pas de courbe.
  poussee() { return Math.min(1, Math.max(0, this.cmd.pullDown + 0.2 - 0.5 * this.cmd.holdBack)); }
  // course de la tête quand le haut de la tige vissée au saver sub est en x, engagement e
  dxDe(xHaut, e) { return xHaut + (TOURS - e) * PAS + SAVER_BAS - MAST.carriageX; }
  bout() { return MAST.carriageX + this.s.dx - SAVER_BAS; }   // bout du saver sub (repère du mât)
  // train tombé trop bas dans le trou : la tête, même au bas de sa course, n'atteint plus la tige du haut
  perdu() { const n = this.tiges.length; return n > 0 && !this.s.transport && this.saver.e <= 0 && this.dxDe(this.haut(n - 1), 0) < DX_MIN; }
  // rien ne tient le train et sa coche n'est pas à la table : ni la tête ni les slips ne peuvent le reprendre. La tige du haut,
  // dévissée du train, peut encore pendre seule à la tête (la consigne disait alors « Train suspendu à la tête »)
  echappe() {
    const n = this.tiges.length, k = (n && this.saver.e > 0 ? this.grappes().at(-1)[0] : n) - 1;   // haut du train que la tête ne tient pas
    return k >= 0 && !this.s.transport && this.tenue < 0 && Math.abs(this.haut(k) - X_TABLE) > TOL_COCHE;
  }
  haut(i) { return this.tiges[i].x + L_TIGE; }
  // mètres forés, tous les joints serrés à fond (à 0,05 tour près, comme la consigne) : les autres ne sont pas un geste réussi
  bienFore() { return this.s.profondeur - this.s.malFore; }
  malSerre() { return [...this.joints, this.saver].some(J => J.e < TOURS - 0.05); }
  // slips qui s'ouvrent sans que le train pende à la tête : il va tomber. L'état d'avant est gardé, pour le reprendre là.
  gardeAvant() {
    const G = this.grappes(), b = G.find(g => g.includes(this.tenue))[0];
    if (this.saver.e > 0 && G.at(-1).includes(this.tenue)) { this.avant = null; return; }
    // marteau au fond, rien ne tombe : le geste passait sans un mot (une chute a déjà son message, « Train échappé »)
    if (this.tiges[b].x - (b > 0 ? this.haut(b - 1) + TOURS * PAS : this.s.fond) <= 0.05) this.alarme('lache', 'Slips ouverts : plus rien ne tient le train. Refermez-les sur sa coche.', true);
    this.avant = { s: { ...this.s, tables: 0, v: 0, w: 0 }, tiges: this.tiges.map(t => ({ t, x: t.x, spin: t.spin })), joints: this.joints.map(j => ({ ...j })), saver: { ...this.saver }, tenue: this.tenue };
  }
  /** Train échappé : remet la foreuse et le train où ils étaient juste avant d'ouvrir les slips. Faux si rien n'est gardé. */
  reprendAvant() {
    const A = this.avant; if (!A || this.aideM) return false;
    const { pompe, estop } = this.s;
    Object.assign(this.s, A.s, { pompe, estop });
    this.tiges = A.tiges.map(({ t, x, spin }) => Object.assign(t, { x, spin })); this.joints = A.joints; this.saver = A.saver; this.tenue = A.tenue;
    for (const k of [...this.actives.keys()]) if (k.startsWith('chute')) this.efface(k);
    this.avant = null; this.applique(); return true;
  }

  // ---------- alarmes ----------
  alarme(cle, texte, grave = false) {
    if (cle === 'main' && this.ajout && !(texte = this.ajout.devisse(this.tiges.length - 1))) return;   // ici, la machine dévisse la tête jusqu'au bout
    if (this.actives.has(cle)) return;
    this.actives.set(cle, texte);
    this.alarmes.unshift({ t: this.temps, texte, grave });
    if (this.alarmes.length > 40) this.alarmes.pop();
    const f = this.partie && FAUTES.find(f => f.motif.test(texte)); if (f) this.partie.fautes.set(f, (this.partie.fautes.get(f) || 0) + 1);
    this.onAlarme?.(texte, grave);
  }
  efface(cle) { this.actives.delete(cle); }

  // ---------- une image ----------
  pas(dtReel) {
    if (!this.prend) return;
    const dt = dtReel;
    this.temps += dt;
    const s = this.s, c = this.cmd, B = c.boutons;
    const mode = c.mode, hyd = s.pompe && !s.estop;
    const on = id => B.has(id + ':haut'), off = id => B.has(id + ':bas');
    const dir = id => (on(id) ? 1 : 0) - (off(id) ? 1 : 0);
    // l'aide-foreur travaille sous la tête : aucune commande ne doit bouger (PRO-OP-ITH-004, point 15)
    const aidePres = !!this.aideM;
    const veut = Math.abs(c.joyG) > 0.08 || Math.abs(c.joyD) > 0.08 || [...B].some(b => !/^(air|eau|pompeEau|pompe):/.test(b));
    const ouvre = mode === 'forage' && BASCULES.some(on);   // Air ON, Eau ON, Pompe à eau ON : refusés aussi, groupe arrêté ou non
    if (aidePres && (veut && hyd || ouvre)) this.alarme('aide', 'Aide-foreur au mât : commande refusée. Rien ne bouge et rien ne s\'ouvre pendant qu\'il manipule la tige.', true);
    else if (!aidePres) this.efface('aide');
    // même règle que les boutons de manœuvre (main.js, empechement) : rien ne bouge au mât si quelqu'un est à moins de 1,5 m
    const pres = hyd && veut && !aidePres && mode !== 'chenilles' ? this.tropPres() : null;
    if (pres) this.alarme('pres', `${pres} à moins de 1,5 m du mât : commande refusée. ${pres === 'Vous êtes' ? 'Reculez d\'abord.' : 'Déplacez-le (Menu, « Aménager la place de travail »).'}`, true);
    else if (!veut) this.efface('pres');
    const bloque = !hyd || aidePres || !!pres;

    // bascules ON / OFF (air, eau, pompe à eau) : seulement en mode forage ; l'aide au mât, fermer reste permis
    if (mode === 'forage') {
      for (const id of BASCULES) { if (on(id) && !aidePres) s[id] = true; if (off(id)) s[id] = false; }
      if (s.eau) this.efface('eau');
      if (s.air && !this.partie.air) { this.partie.air = true; this.onEvenement?.('air'); }   // première ouverture : js/piloter.js dit d'où vient l'air (pas un geste)
    }
    if (!hyd) s.air = s.air && !s.estop;   // l'arrêt d'urgence ferme l'air
    if (!this.ouverts().length) for (const k of [...this.actives.keys()]) if (k.startsWith('fuite')) this.efface(k);

    // ---- mise en place ----
    if (mode === 'miseEnPlace' && !bloque) this.miseEnPlace(dir, dt);
    // ---- chenilles ----
    if (mode === 'chenilles' && !bloque) this.chenilles(c.joyG, c.joyD, dt);
    else { this.efface('mat'); this.arreteChenilles(); }   // groupe arrêté, arrêt d'urgence ou autre mode : la foreuse s'immobilise

    // ---- forage : slips, centreur ----
    if (mode === 'forage' && !bloque) {
      const d = dir('centreur'); if (d) s.centreur = Math.min(1, Math.max(0, s.centreur - d * dt / 1.2));
      const ds = dir('slips'); if (ds) this.slips(-ds, dt);
    }
    if (this.tenue >= 0 && s.tables > 0.05) { this.gardeAvant(); this.tenue = -1; }

    // ---- avance et rotation ----
    let v = 0, w = 0;
    if (!bloque && (mode === 'forage' || mode === 'miseEnPlace')) {
      v = c.joyG * V_LENTE * (c.joyG < 0 ? 0.35 + 0.65 * this.poussee() : MONTEE);   // décalque F22 : joystick vers le haut = tête qui monte
      if (mode === 'forage') { const r = dir('rapide'); if (r) v = -r * V_RAPIDE; }
      w = c.joyD * W_MAX;
    }
    this.avanceVoulue = v;
    s.v += (v - s.v) * Math.min(1, dt * 6);
    s.w += (w - s.w) * Math.min(1, dt * 5);
    if (Math.abs(s.v) < 1e-4 && v === 0) s.v = 0;
    if (Math.abs(s.w) < 1e-3 && w === 0) s.w = 0;
    this.train(dt); this.ajout?.suit();
    // posture du foreur : mains aux commandes quand il manipule
    this.mains = Math.min(1, Math.max(0, (this.mains || 0) + (veut && !aidePres ? dt : -dt) * 2));
    // séquence de l'aide-foreur (la tige quitte le mât et va au rack)
    if (this.aideM) this.avanceAide(dt);
    this.applique();
  }

  // première personne à moins de 1,5 m du mât (PRO-OP-ITH-004, point 15), mesuré comme en visite et dans « Aménager »
  // (ecartMat, du trou à l'arrière du mât) ; mât couché ou en train de se lever : aussi de tout l'arc que fait son pied,
  // jusqu'à l'axe du trou (il se relevait au-dessus de quelqu'un). Le joueur à pied compte (visiteur, js/piloter.js). null : personne
  tropPres() {
    const ch = this.ch, A = ch.animCubex?.axe(); if (!A) return null;
    const B = this.s.bascule > 0.05 ? this.cubex.localToWorld(this.axe0.clone()) : A;
    const la = q => Math.min(ecartMat({ mat: B }, q, A), ecartMat(ch, q, A), ecartMat(ch, q, B)) < 1.5, moi = this.visiteur?.();
    return moi && la(moi) ? 'Vous êtes' : ch.aide?.visible && la(ch.aide.position) ? 'L\'aide-foreur est' : ch.foreur?.visible && la(ch.foreur.position) ? 'Le foreur est' : null;
  }

  // ---------- groupe hydraulique et arrêt d'urgence (clavier 8, bouton vert / rouge ; E-STOP) ----------
  demarre() {
    for (const k of ['estopD', 'neutre']) this.efface(k);   // un refus se redit à chaque appui
    if (this.s.estop) { this.alarme('estopD', 'Arrêt d\'urgence enfoncé : trouvez d\'abord la cause, puis tirez le bouton rouge avant de redémarrer.', true); return false; }
    if (Math.abs(this.cmd.joyG) > 0.1 || Math.abs(this.cmd.joyD) > 0.1) { this.alarme('neutre', 'Joysticks hors du neutre : le groupe ne démarre pas.'); return false; }
    this.efface('eau'); this.s.pompe = true; this.evenement('pompe'); return true;
  }
  arrete() { this.s.pompe = false; }
  // arrêt automatique sur manque d'eau : transmetteur LOW WATER PRESSURE « shut off » (F21, rep. 1), le même que l'entretien
  // fait vérifier (P20 : « Eau coupée : la foreuse s'arrête et l'alarme s'affiche »)
  manqueEau() {
    this.arrete();
    this.alarme('eau', 'Forage sans eau : la foreuse s\'arrête toute seule. Poussière de silice : ouvrez l\'eau (colonne 2), puis redémarrez le groupe.', true);
  }
  urgence(enfonce) {
    this.s.estop = enfonce;
    if (enfonce) { this.s.pompe = false; this.s.air = false; this.alarme('estop', 'Arrêt d\'urgence : groupe arrêté, air fermé. Trouvez la cause avant de tirer le bouton.', true); }
    else { this.efface('estop'); this.efface('estopD'); }
  }

  // ---------- mise en place : mât, glissière, pivot, stingers ----------
  miseEnPlace(dir, dt) {
    const s = this.s, vide = this.tiges.length === 0 || s.transport;
    // le train de tiges est dans le roc : le mât ne bouge plus tant qu'il n'est pas sorti (il balayait la roche avec lui)
    const TRAIN = 'Train de tiges dans le trou : le mât ne bouge plus. Pivot, glissière et extension se règlent avant de forer.';
    const d = dir('bascule');
    if (d) {
      const vers = s.bascule - d * 0.175 * dt;
      if (d < 0 && !vide) this.alarme('basc', 'Train de tiges dans le mât : on ne couche pas le mât.', true);
      else if (d < 0 && s.extension > EXT_TRANSPORT + 0.04 && s.bascule < 0.05) this.alarme('basc', 'Pied du mât au sol : remontez d\'abord l\'extension d\'avance (sinon le pied frappe le sol en pivotant).', true);
      else if (d < 0 && Math.abs(s.pivot) > 0.02) this.alarme('basc', 'Mât incliné de côté : ramenez le pivot au centre avant de le coucher.');
      else if (d < 0 && (s.stingHaut > 0.01 || s.stingBas > 0.01)) this.alarme('basc', 'Stingers sortis : rentrez-les avant de coucher le mât.');
      else { const b = s.bascule; s.bascule = Math.min(BASCULE_TRANSPORT, Math.max(0, vers)); this.efface('basc'); if (b > 0.02 && s.bascule <= 0.02) this.evenement('matLeve'); }
    } else this.efface('basc');
    const e = dir('extension');
    if (e) {
      if (!vide) this.alarme('ext', TRAIN, true);
      else if (e < 0 && s.bascule > 0.03) this.alarme('ext', 'Mât couché : le pied ne peut pas descendre. Relevez d\'abord le mât.');
      else {
        // stinger sorti : le mât s'arrête quand son patin touche le toit ou le sol (le patin entrait dans le roc).
        // Le schéma F19 ne montre aucun verrouillage entre l'extension et les stingers : seul le contact arrête le mât.
        const st = e > 0 ? s.stingHaut : s.stingBas, pas = 0.1 * dt;
        const jeu = st > 0.01 ? Math.max(0, (e > 0 ? this.jeuToit() : this.jeuSol()) - st) : Infinity;
        const x = s.extension;
        s.extension = Math.min(EXT_FORAGE, Math.max(EXT_TRANSPORT, s.extension - e * Math.min(pas, jeu)));
        if (x < EXT_FORAGE - 0.01 && s.extension >= EXT_FORAGE - 0.01) this.evenement('piedPose');
        if (jeu < pas) this.alarme('ext', e > 0 ? 'Stinger haut appuyé au toit : rentrez-le avant de remonter l\'extension.' : 'Stinger bas appuyé au sol : rentrez-le avant de descendre l\'extension.');
        else this.efface('ext');
      }
    } else this.efface('ext');
    const appuye = s.stingHaut > 0.01 || s.stingBas > 0.01;
    const p = dir('pivot');
    if (p) {
      if (!vide) this.alarme('piv', TRAIN, true);
      else if (appuye) this.alarme('piv', 'Stingers appuyés : rentrez-les avant de pivoter le mât.');
      else if (s.bascule > 0.03) this.alarme('piv', 'Le pivot du mât sert mât debout seulement.');
      else { s.pivot = Math.min(0.52, Math.max(-0.52, s.pivot + p * 0.1 * dt)); this.efface('piv'); }
    } else this.efface('piv');
    const g = dir('glissiere');
    if (!g) this.efface('gl');
    else if (!vide) this.alarme('gl', TRAIN, true);
    else if (appuye) this.alarme('gl', 'Stingers appuyés : rentrez-les avant de déplacer la glissière.');
    else { s.glissiere = Math.min(0.2, Math.max(-0.2, s.glissiere - g * 0.08 * dt)); this.efface('gl'); }
    // stingers : le haut s'appuie au toit, le bas au sol (patins)
    const h = dir('stingHaut'), b = dir('stingBas');
    if ((h > 0 || b < 0) && s.bascule > 0.05) this.alarme('sting', 'Mât couché : relevez-le avant de sortir les stingers.');
    else this.efface('sting');
    if (h) s.stingHaut = Math.min(this.courseToit(), Math.max(0, s.stingHaut + h * 0.15 * dt));
    if (b) s.stingBas = Math.min(this.courseSol(), Math.max(0, s.stingBas - b * 0.12 * dt));
  }
  // distance libre devant le stinger haut jusqu'au roc du toit (profil de la galerie, galerie.js), et devant le stinger bas
  // jusqu'au sol, le long du mât ; course : la même, dans la longueur du vérin (rien à appuyer mât couché)
  jeuToit() {
    this.mat14.updateWorldMatrix(true, false);
    const p = new THREE.Vector3(2.96, 0, -0.27).applyMatrix4(this.mat14.matrixWorld);
    const ax = new THREE.Vector3(1, 0, 0).transformDirection(this.mat14.matrixWorld);
    const { W, Yepaule, Yclef } = PROFIL, e = 2.6, z = Math.min(W * 0.99, Math.abs(p.z));
    const toit = Yepaule + (Yclef - Yepaule) * Math.pow(1 - Math.pow(z / W, e), 1 / e) - 0.3;   // relief du roc
    return (toit - p.y) / Math.max(0.3, ax.y) - 0.012;
  }
  jeuSol() {
    this.mat14.updateWorldMatrix(true, false);
    const p = new THREE.Vector3(0.1, 0, -0.27).applyMatrix4(this.mat14.matrixWorld);
    const ax = new THREE.Vector3(1, 0, 0).transformDirection(this.mat14.matrixWorld);
    return (p.y - hauteurSol(p.x, p.z)) / Math.max(0.3, ax.y) - 0.012;
  }
  courseToit() { return this.s.bascule > 0.05 ? 0 : Math.max(0, Math.min(1.5, this.jeuToit())); }
  courseSol() { return this.s.bascule > 0.05 ? 0 : Math.max(0, Math.min(0.6, this.jeuSol())); }

  // ---------- chenilles (mode TRAM) ----------
  matCouche() { return this.s.bascule >= BASCULE_TRANSPORT - 0.05; }   // le même mot dans la consigne et dans le refus
  chenilles(g, d, dt) {
    const s = this.s;
    if (!(Math.abs(g) > 0.08 || Math.abs(d) > 0.08)) { this.arreteChenilles(); return; }
    if (!this.matCouche()) { this.alarme('mat', 'Mât levé : couchez le mât sur le toit avant de déplacer la foreuse.', true); return; }
    this.efface('mat');
    const r = this.racine; if (!r) return;
    if (!this.roule) { this.roule = true; this.voie = this.releveVoie?.() || null; }   // ce qui est autour d'elle au départ
    const vg = g * 0.45, vd = d * 0.45, v = (vg + vd) / 2, om = (vd - vg) / 1.5;   // voie des chenilles ≈ 1,5 m
    r.updateMatrixWorld(true);
    const p0 = r.position.clone(), q0 = r.quaternion.clone(), M0 = r.matrixWorld.clone().invert();
    // elle avance dans son axe et tourne autour du milieu de ses chenilles (elle tournait autour de l'origine de la
    // galerie : 4 m plus loin, elle glissait de côté de plus de 2 m par seconde)
    const av = new THREE.Vector3(1, 0, 0).applyQuaternion(r.quaternion), C = this.cubex.localToWorld(this.milieu.clone());
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), om * dt);
    r.position.sub(C).applyQuaternion(q).add(C).addScaledVector(av, v * dt);
    r.quaternion.premultiply(q);
    this.borne?.();   // elle reste entre les parois
    const o = this.voie?.bute();
    if (o) {   // arrêt net : elle reste où elle était, l'obstacle aussi
      r.position.copy(p0); r.quaternion.copy(q0); r.updateMatrixWorld(true);
      // le geste qui dégage dépend du sens où elle roulait : en marche arrière, il faut avancer
      const degage = v < -0.02 ? 'Avancez' : v > 0.02 ? 'Reculez' : 'Tournez dans l\'autre sens';
      this.alarme('voie', (o.texte || `${o.nom} : la foreuse s'arrête. Reculez.`).replace('Reculez', degage), true);
      return;
    }
    this.efface('voie');
    r.updateMatrixWorld(true);
    this.onDeplace?.(false, M0.premultiply(r.matrixWorld));   // déplacement de cette image (monde → monde)
  }
  arreteChenilles() {
    this.efface('voie');
    if (!this.roule) return;
    this.roule = false; this.voie = null; this.onDeplace?.(true);
  }

  // ---------- slips (tables) ----------
  slips(sens, dt) {   // sens -1 : fermer, +1 : ouvrir
    const s = this.s;
    if (sens > 0) { s.tables = Math.min(1, s.tables + dt / 1.2); this.efface('coche'); return; }
    // une tige traverse-t-elle la table ? les slips ne se ferment que sur sa coche ; la coche à la table d'abord, au-dessus
    // ou au-dessous (à 2,1 cm sous la table, ils prenaient la tige du dessus et refusaient la coche que la consigne montrait)
    const coche = this.tiges.findIndex((t, i) => Math.abs(this.haut(i) - X_TABLE) <= TOL_COCHE);
    const travers = coche >= 0 ? coche : this.tiges.findIndex((t, i) => t.x < X_TABLE - 0.02 && this.haut(i) > X_TABLE - 0.02 && t.g.visible !== false);
    if (travers < 0) { s.tables = Math.max(0, s.tables - dt / 1.2); return; }
    const ecart = this.haut(travers) - X_TABLE;
    // tige qui tourne avec la tête : ses méplats ne se présentent pas aux mâchoires
    if (this.tenue < 0 && Math.abs(s.w) > 0.3 && this.saver.e > 0 && this.grappes().at(-1).includes(travers)) {
      s.tables = Math.max(0.3, s.tables - dt / 1.2);
      if (s.tables <= 0.3) this.alarme('coche', 'Les slips frappent la tige qui tourne : arrêtez la rotation avant de les fermer.', true);
      return;
    }
    if (Math.abs(ecart) <= TOL_COCHE || this.tenue === travers) {
      s.tables = Math.max(0, s.tables - dt / 1.2);
      if (s.tables <= 0.02 && this.tenue < 0) { this.tenue = travers; this.recaleTenue = -ecart; this.evenement('coche'); }
      this.efface('coche');
    } else {
      s.tables = Math.max(0.3, s.tables - dt / 1.2);
      if (s.tables <= 0.3) this.alarme('coche', 'Les slips frappent la tige : la coche n\'est pas à la table. Montez ou descendez le train pour l\'aligner.');
    }
  }

  // ---------- train de tiges ----------
  // grappes : tiges reliées par des joints vissés (e > 0), du bas vers le haut
  grappes() {
    const G = []; let cur = [];
    this.tiges.forEach((t, i) => { cur.push(i); if (i === this.tiges.length - 1 || !(this.joints[i].e > 0)) { G.push(cur); cur = []; } });
    return G;
  }
  // place une grappe à partir de la position de sa tige k (pieds des autres tiges selon l'engagement de leurs joints)
  placeGrappe(gr, k, xk) {
    const i0 = gr.indexOf(k); this.tiges[k].x = xk;
    for (let j = i0 + 1; j < gr.length; j++) { const a = gr[j - 1]; this.tiges[gr[j]].x = this.haut(a) + (TOURS - this.joints[a].e) * PAS; }
    for (let j = i0 - 1; j >= 0; j--) { const a = gr[j]; this.tiges[a].x = this.tiges[gr[j + 1]].x - (TOURS - this.joints[a].e) * PAS - L_TIGE; }
  }

  train(dt) {
    const s = this.s, n = this.tiges.length, T = this.tiges;
    const top = n - 1;
    let G = this.grappes();
    const gTete = this.saver.e > 0 && n ? G[G.length - 1] : null;
    const gTenue = this.tenue >= 0 ? G.find(g => g.includes(this.tenue)) : null;
    // une grappe repose « dans la table » (coche du bas) sur la tige prise par les slips : la table la retient en rotation
    const repose = gTete && gTenue && gTete !== gTenue && gTete[0] === gTenue.at(-1) + 1
      && Math.abs(T[gTete[0]].x - (this.haut(gTenue.at(-1)) + TOURS * PAS)) < 0.004 && s.tables < 0.05;
    // un joint qui vient de se libérer laisse la tige du haut tourner librement jusqu'à ce que le joystick revienne au neutre
    // ou passe en rotation avant (tenu d'un sens à l'autre, le saver sub ne se revissait jamais)
    if (Math.abs(this.cmd.joyD) < 0.05 && Math.abs(this.s.w) < 0.05 || this.s.w > 0.05) this.libre = false;
    const retenue = gTete && (gTete === gTenue || (repose && !this.libre));
    let tours = s.w * dt / (2 * Math.PI);
    s.pRot = Math.abs(s.w) > 0.05 ? 25 + 60 * Math.abs(s.w) / W_MAX : 0;
    s.pAvance = 0;
    let serre = false, main = false;   // joint serré à fond, joint du saver sub trop dévissé : vrais tant que la rotation y est

    // ---- rotation ----
    if (tours !== 0) {
      if (gTete && retenue) {
        // la table retient le train : le couple de la tête travaille au premier joint vissé au-dessus de la table
        const bas = gTete === gTenue ? this.tenue : gTete[0] - 1;
        let j = null;   // index de joint (dans joints) ou 'saver'
        for (let i = bas; i < top; i++) if (gTete.includes(i + 1) && this.joints[i].e > 0) { j = i; break; }
        if (j === null) j = 'saver';
        // tige ajoutée, posée sur celle des slips, rotation avant : le saver sub se serre d'abord, puis le joint du bas s'engage
        if (this.ajout && repose && tours > 0) {
          const suite = () => gTete.slice(0, -1).find(i => this.joints[i].e < TOURS) ?? (this.saver.e < TOURS ? 'saver' : bas);
          j = suite(); const K = j === 'saver' ? this.saver : this.joints[j];
          if (j !== bas && K.e + tours >= TOURS) {   // celui-ci est serré à fond : le couple passe au joint suivant
            tours -= TOURS - K.e; K.e = TOURS; K.serre = true; K.casse = false; if (j === 'saver') s.dx = this.dxDe(this.haut(top), TOURS);
            j = suite();
          }
        }
        const J = j === 'saver' ? this.saver : this.joints[j];
        if (tours < 0) {   // rotation inverse : le joint casse puis se dévisse
          const avant = J.e;
          J.e = Math.max(0, J.e + tours);
          if (TOURS - J.e >= CASSE && !J.casse) {
            J.casse = true; J.serre = false; this.evenement(j === 'saver' ? 'saverCasse' : 'jointCasse');
            const O = this.ouverts(); if (O.length) this.alarme('fuite' + j, `Joint cassé, air ou eau ouverts : relâchez la rotation, puis fermez ${nomme(O)}.`, true);
          }
          if (j === 'saver' && TOURS - J.e > 1.5) { main = true; this.alarme('main', 'Le joint du saver sub est cassé : relâchez la rotation. L\'aide finit de dévisser la tige à la main.'); }
          if (J.e <= 0 && avant > 0) { J.e = 0; this.libre = true; this.evenement(j === 'saver' ? 'saverLibre' : 'jointLibre'); }
          s.pRot = 60 + 80 * Math.min(1, Math.abs(s.w) / W_MAX);
        } else {           // rotation avant : le joint se resserre, puis la tête cale
          J.e = Math.min(TOURS, J.e + tours);
          if (repose && j === 'saver') s.dx = this.dxDe(this.haut(top), J.e);   // l'avance suit le filet : la tige reste posée
          if (J.e >= TOURS) { J.serre = serre = true; s.pRot = 170; this.alarme('serre', 'Joint serré à fond : la rotation cale. Relâchez le joystick de rotation.'); }
          J.casse = J.casse && J.e < TOURS;
        }
        // les tiges au-dessus du joint tournent avec la tête
        const dessus = j === 'saver' ? [] : gTete.filter(i => i > j);
        for (const i of dessus) T[i].spin -= s.w * dt;
      } else if (gTete) {
        // train suspendu à la tête : tout le train tourne (forage)
        for (const i of gTete) T[i].spin -= s.w * dt;
        if (gTete[0] === 0 && Math.abs(T[0].x - s.fond) < 0.002 && Math.abs(s.w) > 0.05) s.pRot = Math.max(s.pRot, 45 + 50 * Math.abs(s.w) / W_MAX);
      } else if (n && Math.abs(this.bout() - (this.haut(top) + TOURS * PAS)) < 0.003 && tours > 0) {
        // boîte du saver sub posée sur la broche de la tige du haut : elle se visse si la tige ne peut pas tourner
        const fixe = this.tenue === top || (this.tenue === top - 1 && s.tables < 0.05 && Math.abs(T[top].x - (this.haut(top - 1) + TOURS * PAS)) < 0.004) || (top === 0 && Math.abs(T[0].x - s.fond) < 0.003);
        if (fixe) { this.saver = { e: Math.min(TOURS, tours), casse: false, serre: false }; s.dx = this.dxDe(this.haut(top), this.saver.e); this.evenement('saverEngage'); }
      }
      s.ang -= s.w * dt;   // rotation avant : à droite, vue d'en haut (angle positif : à gauche, comme au dévissage de cycle.js et de l'aide)
    }
    // rotation relâchée : l'alarme s'en va, et revient au prochain essai (« serré à fond » revenait à chaque image et vidait
    // le journal ; « le joint est cassé » restait à l'écran jusqu'à la fin de la partie et ne se redisait plus)
    if (!serre) this.efface('serre');
    if (!main) this.efface('main');

    // ---- avance ----
    G = this.grappes();
    const gT = this.saver.e > 0 && n ? G[G.length - 1] : null;
    const gH = this.tenue >= 0 ? G.find(g => g.includes(this.tenue)) : null;
    if (gH) {   // la grappe prise par les slips ne bouge pas (recalée sur la coche à la fermeture)
      const k = this.tenue; this.placeGrappe(gH, k, (this.recaleTenue ? T[k].x + this.recaleTenue : T[k].x));
      this.recaleTenue = 0;
    }
    if (gT && gT === gH) {
      // tête liée au train tenu : elle suit le filet (avance flottante)
      // (avance lâchée, la tête finit de s'arrêter : visser aussitôt, comme la consigne le demande, comptait une faute)
      if (Math.abs(s.v) > 0.03 && this.avanceVoulue) { s.pAvance = 140; this.alarme('bloque', 'Slips fermés sur le train vissé à la tête : l\'avance force. Relâchez l\'avance (joystick gauche).'); }
      else this.efface('bloque');
      s.dx = this.dxDe(this.haut(top), this.saver.e);
    } else {
      this.efface('bloque');
      let dx = s.dx + s.v * dt, mini = DX_MIN, fore = false;
      if (gT) {
        // la grappe pend à la tête : son pied suit la course ; il s'arrête sur la grappe de dessous ou au fond du trou
        this.placeGrappe(gT, top, this.bout() - (TOURS - this.saver.e) * PAS - L_TIGE);
        const b = gT[0], appui = b > 0 ? this.haut(b - 1) + TOURS * PAS : s.fond;
        let lim = appui - (T[b].x - s.dx);
        if (b === 0) {   // au fond du trou : le marteau fore si l'air, la rotation et la poussée y sont
          const auFond = dx <= lim + 0.002, pousse = s.v < -0.005 || this.poussee() > 0.05;
          if (auFond && s.air && s.w > 0.5 && pousse && !s.eau) this.manqueEau();
          else if (auFond && s.air && s.w > 0.5 && pousse) {
            const r = PENETRATION * (0.3 + 0.7 * this.poussee()) * Math.min(1, s.w / (0.5 * W_MAX));
            s.fond -= r * dt; lim -= r * dt; fore = true;
            if (this.malSerre()) { s.malFore += r * dt; this.alarme('visse', 'Un joint n\'est pas serré à fond : ne forez pas. Reprenez le train dans les slips, puis finissez de visser.', true); }
            if (s.v > -r) dx = Math.min(dx, s.dx - r * dt);   // la poussée garde le marteau au fond
          }
          if (auFond && s.air && s.w > 0.5 && !pousse) this.alarme('poussee', 'Marteau au fond, mais rien ne le pousse : pas de foration. Montez Pull-Down ou baissez Hold Back.');
          else this.efface('poussee');
          if (auFond && s.v < -0.01 && !s.air && s.pompe) this.alarme('air', 'Marteau au fond, air coupé : pas de foration. Ouvrez l\'air (clavier 12, colonne 1).');
          else this.efface('air');
        }
        mini = Math.max(mini, lim);
      } else if (n) {
        mini = Math.max(mini, this.dxDe(this.haut(top), 0));   // boîte du saver sub posée sur la broche de la tige du haut
      }
      if (dx < mini) { dx = mini; if (s.v < -0.01) s.pAvance = 90; }
      s.dx = Math.min(DX_MAX, Math.max(DX_MIN, dx));
      // bout de course du chariot : la tête s'arrêtait sans rien dire (en forant, la foration aussi)
      if (s.v < -0.01 && s.dx <= DX_MIN + 1e-6) this.alarme('course', 'Tête au bas de sa course : elle ne descend plus. Relâchez l\'avance (joystick gauche).');
      else if (s.v > 0.01 && s.dx >= DX_MAX - 1e-6) this.alarme('course', 'Tête en haut de sa course : elle ne monte plus. Relâchez l\'avance (joystick gauche).');
      else this.efface('course');
      if (fore) s.pAvance = 30 + 70 * this.poussee();
      this.fore = fore;
      if (gT) this.placeGrappe(gT, top, this.bout() - (TOURS - this.saver.e) * PAS - L_TIGE);
    }
    if (!s.air || s.w <= 0.5 || !this.malSerre()) this.efface('visse');   // redit à chaque nouvel essai
    // grappes libres : posées sur ce qu'il y a dessous (ou au fond du trou)
    if (G.every(g => g === gT || g === gH)) this.efface('lache');
    for (const g of G) {
      if (g === gT || g === gH) continue;
      const b = g[0], appui = b > 0 ? this.haut(b - 1) + TOURS * PAS : s.fond;
      if (T[b].x > appui + 0.002) {
        const chute = T[b].x - appui;
        this.placeGrappe(g, b, appui);
        if (chute > 0.05) this.alarme('chute' + b, `Train échappé : ${chute.toFixed(2).replace('.', ',')} m de chute dans le trou. Les slips ne doivent s'ouvrir que si le train pend à la tête.`, true);
      } else if (T[b].x < appui) this.placeGrappe(g, b, appui);
    }
    s.profondeur = Math.max(0, this.profondeur0 - s.fond);
  }

  // air, eau ou pompe à eau encore ouverts (ils passent dans les tiges jusqu'au marteau)
  ouverts() { return BASCULES.filter(id => this.s[id]); }

  // ---------- aide-foreur : dévisse la tige cassée à la main et la range au rack (manoeuvre.js) ----------
  /** null si l'aide peut y aller, sinon la raison. */
  aidePeut() {
    const s = this.s, n = this.tiges.length, top = n - 1;
    if (this.aideM) return 'L\'aide-foreur est déjà à la tige.';
    const la = o => { for (let x = o; x; x = x.parent) if (x.visible === false) return false; return !!o; };
    if (!la(this.ch.aide) || !la(this.ch.rackTiges)) return 'Il faut l\'aide-foreur et le rack à tiges : remettez-les avec « Aménager la place de travail ».';
    if (!n || s.transport) return 'Aucune tige dans le mât.';
    if (this.ajout) return this.ajout.peut() || this.auNeutre();
    const G = this.grappes(), gT = this.saver.e > 0 ? G.at(-1) : null;
    if (!gT) return 'Le saver sub n\'est vissé à aucune tige : descendez la tête sur la tige du haut, puis rotation avant pour le visser.';
    if (gT.length !== 1) return 'La tige du haut doit pendre seule au saver sub : dévissez d\'abord le joint tige sur tige (slips fermés, rotation inverse).';
    if (!this.saver.casse) return 'Le joint du saver sub n\'est pas cassé : reposez la tige dans la table (slips fermés), puis un coup de rotation inverse.';
    if (top < 1) return 'C\'est la dernière tige du trou.';
    if (this.tenue !== top - 1) return 'La tige du dessous doit rester prise par les slips.';
    if (this.tiges[top].x < this.haut(top - 1) + TOURS * PAS + 0.08) return 'Relevez un peu la tête : la coche de la tige doit sortir de la table.';
    const N = this.auNeutre(); if (N) return N;
    const r = this.ch.rackTiges?.userData; if (r && r.prochain >= r.capacite) return 'Le rack est plein.';
    return this.placeAuRack()?.join(' ') || null;
  }
  /** Là où l'aide range la tige, devant le rack : null si la place est libre, sinon [ce qui gêne, quoi faire] (manoeuvre.js). */
  placeAuRack() { const r = this.ch.rackTiges; return r?.userData.emplacement ? devantLeRack(this.ch, r.userData.prochain) : null; }
  /** Avant que l'aide mette les mains à une tige : rien d'ouvert, rien qui bouge (null), sinon la raison. */
  auNeutre() {
    const O = this.ouverts();
    if (O.length) return `Fermez d'abord ${nomme(O)} (clavier 12, rangée du bas) : personne ne manipule la tige avec l'air ou l'eau ouverts.`;
    return Math.abs(this.s.w) > 0.02 || Math.abs(this.s.v) > 0.002 ? 'Rotation et avance au neutre d\'abord (point 22).' : null;
  }
  envoieAide() {
    const pourquoi = this.aidePeut(); if (pourquoi) return pourquoi;
    if (this.ajout) return this.ajout.envoie();
    const n = this.tiges.length, t = this.tiges[n - 1];
    // la tête reste où le foreur l'a laissée ; l'aide dévisse à la main les tours qui restent au saver sub
    const o = { G: t.g, mesh: t.mesh, xh0: t.x, dx: this.s.dx, ang: this.s.ang, spin0: t.spin, tours: this.saver.e };
    const M = sortieTige(this.ch, this.anim, o);
    this.aideM = { M, t: M.ETAPES[1].t, tige: t };   // la foreuse est déjà au neutre : l'aide s'approche
    this.evenement('aide');
    return null;
  }
  avanceAide(dt) {
    const A = this.aideM, M = A.M;
    A.t = Math.min(M.DUREE, A.t + dt);
    M.poser(A.t);
    this.s.dx = M.fin.dx; this.s.ang = M.fin.ang;
    if (A.t >= M.DUREE && A.finit) { this.aideM = null; A.finit(); }
    else if (A.t >= M.DUREE) {
      // l'aide garde sa nouvelle place ; la tige reste au rack ; le saver sub est libre
      const ch = this.ch;
      ch.aide.traverse(o => { const e = ch.etatInitial?.get(o); if (e) { e.p.copy(o.position); e.q.copy(o.quaternion); } });
      // la tige rangée aussi : sans cela, le retour au menu (restaure) la remettait à sa place du mât, dans le repère du rack
      A.tige.g.traverse(o => { const e = ch.etatInitial?.get(o); if (e) { e.p.copy(o.position); e.q.copy(o.quaternion); } });
      this.tiges.pop(); this.joints.pop();
      this.saver = { e: 0, casse: false }; this.avant = null;
      this.aideM = null;
      this.evenement('rangee');
    }
  }
  // fin immédiate (retour au menu, mode Repérer), comme pour les manœuvres jouées par les boutons : la tige est au rack et
  // l'aide à sa place ; sinon il continuait sa marche dans l'autre mode et effaçait l'erreur mise en scène
  termineAide() { if (this.aideM) { this.avanceAide(this.aideM.M.DUREE); this.applique(); } }
  etapeAide() { if (!this.aideM) return null; const M = this.aideM.M; let k = 0; M.ETAPES.forEach((e, i) => { if (this.aideM.t >= e.t) k = i; }); return M.ETAPES[k]; }

  // ---------- pose des pièces ----------
  applique() {
    const s = this.s, O = this.O;
    if (!this.aideM) O.tete(s.dx, s.ang);
    O.tables(s.tables);
    for (let i = 0; i < this.tiges.length; i++) {
      if (this.aideM && this.tiges[i] === this.aideM.tige) continue;
      O.tige(this.tiges[i], this.tiges[i].x, this.tiges[i].spin);
    }
    this.majStingers();
    // mât : bascule et extension (cubex-transport.js), puis glissière latérale et pivot de l'actionneur rotatif
    this.repli.poser({ bascule: s.bascule, extension: s.extension });
    const dz = s.glissiere;
    for (const { p, z } of this.support) p.position.z = z + dz;
    if (dz) for (const o of [...this.mobilesRepli, this.mat14]) o.position.z += dz;
    if (s.pivot) {
      const C = new THREE.Vector3(FRAME.actuator.x, FRAME.actuator.y, dz);
      const axe = new THREE.Vector3(Math.cos(s.bascule), Math.sin(s.bascule), 0);
      const q = new THREE.Quaternion().setFromAxisAngle(axe, s.pivot);
      for (const o of [this.mat14, ...this.brides]) {
        o.position.sub(C).applyQuaternion(q).add(C);
        o.quaternion.premultiply(q);
      }
    }
    // foreur : mains aux commandes
    const f = this.ch.foreur, w = lisse(this.mains || 0);
    if (f && Math.abs(w - (f.userData.wLeviers ?? -1)) > 0.02) { f.userData.wLeviers = w; this.ch.poseForeur(w); }
  }

  bouge() { return this.prend && (Math.abs(this.s.v) > 1e-4 || Math.abs(this.s.w) > 1e-3 || !!this.aideM || this.cmd.boutons.size > 0 || Math.abs(this.cmd.joyG) + Math.abs(this.cmd.joyD) > 0.05); }
}
