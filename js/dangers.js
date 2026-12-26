// dangers.js : comment chaque erreur D01–D20 de dangers_ith004.json modifie le chantier conforme.
// modifie = acteurs touchés (deux erreurs qui touchent le même acteur ne sont pas tirées ensemble)
// cibles = acteurs dont le clic compte comme « erreur trouvée ».
// mat = la foreuse doit être là, mât debout ; possible(ch) = condition propre à l'erreur (équipements déplacés).
import * as THREE from '../vendor/three.module.min.js';
import { U } from './scene.js';
import { MAST } from './p3d/models/cubex-mri-5200/mast.js';
import { TOURS } from './cycle.js';
import { BASCULE } from './leviers_console.js';
import { cleAuRaccord, teteBasse } from './cle.js';
import { ecartMat, metres } from './amenagement.js';
import { ecartSol } from './solides.js';
import { hauteurSol } from './sol.js';

const RAD = Math.PI / 180;

// boîte invisible cliquable à la place d'un objet caché (on peut signaler ce qui manque)
function fantome(ch, objet, id, marge = 0.25) {
  ch.scene.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(objet).expandByScalar(marge), t = b.getSize(new THREE.Vector3());
  const m = new THREE.Mesh(new THREE.BoxGeometry(t.x, t.y, t.z), new THREE.MeshBasicMaterial({ visible: false }));
  b.getCenter(m.position); m.userData.acteur = id; ch.scene.add(m); ch.pickables.push(m);
  ch.nettoyages.push(() => { ch.scene.remove(m); ch.pickables.splice(ch.pickables.indexOf(m), 1); m.geometry.dispose(); m.material.dispose(); });   // rien ne reste en mémoire de la carte graphique d'une partie à l'autre
  return m;
}
const dep = (o, dx, dy, dz) => o.position.add(U(dx, dy, dz));
// Un équipement déplacé à l'aménagement (ou à la console) l'est par son enveloppe : la position de ses pièces reste locale.
// Les scénarios raisonnent en coordonnées monde.
const monde = o => o.getWorldPosition(new THREE.Vector3());
const pose = (o, p) => { o.parent.updateWorldMatrix(true, false); o.position.copy(o.parent.worldToLocal(p.clone())); };
// espace libre (m) entre le R-55 et le ruban (chantier d'origine : 21,53 à 24,62 m)
const bande = ch => { const r = ch.equipements?.find(e => e.id === 'r55')?.racine; return r?.visible ? { r55: new THREE.Box3().setFromObject(r).max.x, ruban: new THREE.Box3().setFromObject(ch.barricade).min.x } : null; };
// une machine, le coffre, les barils ou une personne en travers de la galerie entre x0 et x1 (m), d'une paroi à l'autre ou de z0 à z1
const occupe = (ch, x0, x1, z0 = -3, z1 = 3) => (ch.obstacles?.() || ch.solides || []).some(s => { if (!s.actif) return false; const C = s.coins(), X = C.map(c => c.x), Z = C.map(c => c.z); return Math.min(...X) < x1 && Math.max(...X) > x0 && Math.min(...Z) < z1 && Math.max(...Z) > z0; });

// ---------- place libre (JC-C21) ----------
// « Aménager » déplace tout et ajoute des machines (le RodBot, entre le rack et le mât) : ce qu'une erreur pose va à la place libre
// la plus proche de la sienne, sinon l'erreur n'est pas tirée. L'aide-foreur, le chariot ou le casing se retrouvaient dans la machine.
// Rectangle au sol : a le long du cap, b de côté (demi-mesures, m).
const rect = (x, z, a, b = a, cap = 0) => { const c = Math.cos(cap), s = Math.sin(cap); return [[a, b], [a, -b], [-a, -b], [-a, b]].map(([u, v]) => ({ x: x + u * s + v * c, z: z + u * c - v * s })); };
const deBoite = (b, v = { x: 0, z: 0 }) => [[b.min.x, b.min.z], [b.max.x, b.min.z], [b.max.x, b.max.z], [b.min.x, b.max.z]].map(([x, z]) => ({ x: x + v.x, z: z + v.z }));
const homme = (x, z) => rect(x, z, 0.24);
// P : ce qu'on pose (coins au sol) ; sauf : ce qui bouge avec l'erreur, ou la machine où elle se passe. Entre les parois aussi.
const libre = (ch, P, sauf = [], marge = 0.05) => P.every(p => Math.abs(p.z) < 2.62) && (ch.obstacles?.() || ch.solides || []).every(s => !s.actif || sauf.includes(s.repere) || ecartSol(P, s.coins()) > marge);
/** Place libre la plus proche de P0 (à 25 cm près, rayon au plus) pour ce que coins(x, z) dessine au sol, là où ok(x, z) est vrai ; null : aucune. */
function placeLibre(ch, P0, coins, { sauf, rayon = 4.5, ok = () => true } = {}) {
  const L = [], n = Math.ceil(rayon / 0.25);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const d = Math.hypot(i, j) * 0.25; if (d <= rayon) L.push([d, P0.x + i * 0.25, P0.z + j * 0.25]); }
  const t = L.sort((a, b) => a[0] - b[0]).find(([, x, z]) => x > 0.6 && ok(x, z) && libre(ch, coins(x, z), sauf)); return t ? new THREE.Vector3(t[1], P0.y, t[2]) : null;
}
// D03 : l'aide au mur, les mains sur le câble, à plus de 3 m des crochets de plastique jaunes (x 8,72) : sa place, puis plus loin vers
// l'entrée. Rend le milieu entre ses mains, null s'il n'y a pas de place.
const auCable = ch => { for (let x = 12; x < 23; x += 0.25) if (libre(ch, homme(x, -2), [ch.aide]) && (x === 12 || ch.axeCable(x - 0.17) && ch.axeCable(x + 0.17))) return x; return null; };
// D13 : l'aide face au mât, le marteau en travers des bras (68 cm d'un côté, 86 cm de l'autre avec le driver sub), à plus de 1,5 m du
// mât : plus près, ce serait une deuxième erreur
const porteur = ch => !ch.mat ? U(820, 60) : placeLibre(ch, U(820, 60), (x, z) => { const c = Math.atan2(ch.mat.x - x, ch.mat.z - z); return rect(x - 0.09 * Math.cos(c), z + 0.09 * Math.sin(c), 0.55, 0.77, c); }, { sauf: [ch.aide], ok: (x, z) => ecartMat(ch, { x, z }) > 1.6 });
// D17 : le tube est sur le trajet de la console au chariot, là où l'on marche : 1 m libre autour, et non dans le trou entre une machine
// et la paroi ; 70 cm s'il n'y a rien de mieux
const tube = ch => [0.5, 0.35].reduce((P, r) => P || placeLibre(ch, U(985, 140, -12), (x, z) => rect(x, z, r), { rayon: 3.5 }), null);
// D14 : de combien (m, dans son repère) le chariot a avancé vers le mât : 1 m, ou moins s'il bute, sa chaîne au sol à côté. null : pas de place
function avanceChariot(ch) {
  const env = ch.equipements?.find(e => e.id === 'chariot')?.racine; if (!env) return -1;
  const q = env.getWorldQuaternion(new THREE.Quaternion()), B = new THREE.Box3().setFromObject(ch.chariot);
  const auSol = d => [[11.68, 1.57], [11.97, 1.57], [11.97, 1.83], [11.68, 1.83]].map(([x, z]) => env.localToWorld(new THREE.Vector3(x + d, 0, z)));
  for (let k = 10; k >= 0; k--) { const d = -k / 10; if (libre(ch, deBoite(B, new THREE.Vector3(d, 0, 0).applyQuaternion(q)), [env]) && libre(ch, auSol(d), [env], 0)) return d; }
  return null;
}
// D04, D05 : le raccord des boyaux au sol ne se voit plus sous une machine garée dessus (il est au pied de celles qu'il relie)
const aDecouvert = (ch, id) => {
  const o = ch.acteurs[id]?.objet, b = new THREE.Box3(); if (o) b.setFromObject(o);
  return b.isEmpty() || libre(ch, deBoite(b), (ch.equipements || []).filter(e => ['cubex', 'surcompresseur', 'r55'].includes(e.id)).map(e => e.solide?.repere), 0);
};
// Une personne au mât ou à la monterie : la foreuse, la console et les deux travailleurs y sont ; aucune autre machine ne doit s'y trouver
const seuls = (ch, place) => { if (!ch.animCubex) return true; const p = place(ch); return libre(ch, homme(p.x, p.z), [ch.cubex, ch.console, ch.foreur, ch.aide], 0); };

// Axe du trou au sol (monde). ch.mat est le corps du mât, 0,6 m derrière cet axe, du côté de la machine : la bit de D11 et le
// marteau de D12 y étaient posés, dans le mât, à côté du trou.
const axeTrou = ch => ch.animCubex.axe().setY(0);
// L'aide-foreur au mât, là où il travaille quand il dévisse une tige (manoeuvre.js) : côté libre, face à la machine, les mains
// (de la posture demandée) sur l'axe du trou, ou à recul mètres devant. Rend le point de prise entre ses deux paumes.
function aideAuTrou(ch, posture, recul = 0) {
  const A = axeTrou(ch), d = A.clone().sub(monde(ch.cubex)).setY(0).normalize(), a = ch.aide;
  a.position.set(A.x, 0, A.z); a.rotation.set(0, Math.atan2(-d.x, -d.z), 0); ch.posture(a, posture);
  const p = ch.prise(a);
  a.position.set(2 * A.x - p.x + recul * d.x, 0, 2 * A.z - p.z + recul * d.z); ch.posture(a, posture);
  return ch.prise(a);
}
// Un travailleur tourné vers « vers », les deux mains posées en g (gauche) et d (droite) : il se place à longueur de bras.
function mainsA(ch, o, g, d, vers) {
  const m = g.clone().add(d).multiplyScalar(0.5);
  o.position.set(m.x, 0, m.z).addScaledVector(vers, -0.5); o.rotation.set(0, Math.atan2(vers.x, vers.z), 0); ch.posture(o, 'mains');
  const p = ch.prise(o); o.position.x += m.x - p.x; o.position.z += m.z - p.z; ch.posture(o, 'mains');
  ch.tient(o, g, d);
}
// Point au sol à côté du mât, du côté de p : à ecart mètres du plan du mât (axe des tiges et corps), recul mètres derrière
// son corps, vers la machine. Mesure de la règle des 1,5 m : ecartMat (amenagement.js).
function aCote(ch, p, ecart, recul) {
  const m = ch.mat.clone().setY(0), a = axeTrou(ch).sub(m).normalize(), d = p.clone().sub(m).setY(0);
  return m.addScaledVector(d.addScaledVector(a, -d.dot(a)).normalize(), ecart).addScaledVector(a, -recul);
}
// Changement de bit (D11) : le train est sorti du trou, la tête est levée avec le marteau, la bit est tenue juste dessous.
// main : hauteur de la bit (monde), sur l'axe du mât. La foreuse reprend son état à la fin de la partie.
function changeBit(ch, main) {
  const P = ch.pilote, mat = P.mat14, m = ch.marteauTete, bit = ch.bit6;
  mat.updateWorldMatrix(true, false);
  const O = mat.localToWorld(new THREE.Vector3(0, MAST.rodY, 0)), ax = new THREE.Vector3(1, 0, 0).transformDirection(mat.matrixWorld);
  const droit = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax), sur = x => O.clone().addScaledVector(ax, x);
  // étendue d'une pièce debout le long de son axe, depuis son origine
  const debout = o => { o.quaternion.copy(o.parent.getWorldQuaternion(new THREE.Quaternion()).invert()); o.updateWorldMatrix(true, true); const b = new THREE.Box3().setFromObject(o), y = monde(o).y; return [b.min.y - y, b.max.y - y]; };
  const met = (o, x) => { pose(o, sur(x)); o.quaternion.copy(o.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(droit)); };
  const b = debout(bit), h = debout(m), x0 = (main.y - O.y) / ax.y - (b[0] + b[1]) / 2;
  met(bit, x0);
  const x1 = x0 + b[1] + 0.02 - h[0]; met(m, x1); m.visible = true;
  const dx = P.dxDe(x1 + h[1], TOURS), nom = ch.acteurs.marteau_tete.nom;
  ch.acteurs.marteau_tete.nom = 'Marteau 6 po';
  const tiges = ch.animCubex.anim.extra.children.filter(o => o.isGroup && o !== ch.animCubex.anim.corps.fut).map(o => [o, o.visible]);
  for (const [o] of tiges) o.visible = false;
  ch.miseEnScene = O => { O.tete(dx, 0); O.tables(1); };   // appelée à chaque image par la pose de la foreuse (scene.js)
  ch.nettoyages.push(() => { ch.miseEnScene = null; ch.acteurs.marteau_tete.nom = nom; for (const [o, v] of tiges) o.visible = v; });
}

// Places au mât. D08 : de combien la console avance, à 1 m du mât, au sol, à côté de lui (elle était dans la chenille, et le foreur
// aussi). D09 : au milieu, entre la console et les tiges. D10 : à 80 cm des tiges, dos à l'entrée. devant : à d mètres devant le trou.
const versMat = ch => { const c = monde(ch.console), n = aCote(ch, c, 0.99, 0.15); n.y = c.y; return n.sub(c); };
const entreDeux = ch => axeTrou(ch).lerp(monde(ch.console), 0.5).setY(0);
const oppose = ch => { const m = axeTrou(ch), d = m.clone().sub(monde(ch.console)).setY(0).setLength(0.8); return m.add(d); };
const devant = (ch, d) => { const A = axeTrou(ch); return A.clone().sub(monde(ch.cubex)).setY(0).normalize().multiplyScalar(d).add(A); };
// D20 : l'aide à côté du foreur, à 1,2 m des tiges, côté console ; de l'autre côté du foreur si une machine y est
const aCoteDuForeur = (ch, sens = 1) => {
  const A = axeTrou(ch), v = A.clone().sub(ch.mat).setY(0).normalize(), c = new THREE.Vector3(v.z, 0, -v.x); if (c.dot(monde(ch.console).sub(A)) < 0) c.negate();
  return A.addScaledVector(v, 0.8).addScaledVector(c, 0.9 * sens);
};

// L'erreur peut-elle être mise en scène et trouvée ? Non si une de ses pièces est rangée : un équipement retiré, ou une pièce
// cachée avec lui (les whip checks et le boyau tressé partent avec la ligne d'air de la machine retirée). Un acteur caché
// par lui-même (flaque, marteau au collet) est normal : c'est l'erreur qui le montre.
export function jouable(ch, id) {
  const sc = SCENARIOS[id]; if (!sc) return false;
  const range = a => { const o0 = ch.acteurs[a]?.objet; for (let o = o0; o; o = o.parent) if (!o.visible && (o !== o0 || o.userData.equipement)) return true; return false; };
  if (sc.modifie.some(range)) return false;
  if (sc.mat && (range('cubex') || ch.matDebout?.() === false)) return false;
  return sc.possible ? sc.possible(ch) : true;
}

// Ce que « Aménager » ou le pilotage a laissé trop près, quand le jeu sait le mesurer (une personne et le mât, le ruban et le
// R-55) : ce qui ne va pas, avec sa règle ; null sinon. « Repérer » répondait « Rien d'anormal ici » et enlevait un point.
export function malPlace(ch, id) {
  const E = ch.equipements?.find(e => e.id === 'cubex'), qui = id === 'aide_foreur' ? ch.aide : id === 'foreur' ? ch.foreur : null;
  if (qui) { const d = ch.mat && E?.racine.visible !== false ? ecartMat(ch, monde(qui)) : 9; return d < 1.5 ? `${id === 'foreur' ? 'le foreur' : 'l\'aide-foreur'} est à ${metres(d)} m du mât, il faut 1,5 m quand une pièce bouge (PRO-OP-ITH-004, point 15).` : null; }
  if (id !== 'barricade') return null;
  const b = bande(ch), d = b ? b.ruban - b.r55 : 9;
  return d < 3 ? `la barricade est ${d > 0.05 ? `à ${metres(d, 3)} m du` : 'contre le'} compresseur R-55, il faut 3 m (PRO-OP-ITH-004, point 2).` : null;
}

export const SCENARIOS = {
  D01: {
    modifie: ['barricade', 'bidon'], cibles: ['barricade'],
    // le ruban avance jusqu'à 1 m du R-55, comme le dit la fiche (il avançait de 2 m et s'arrêtait à 3 m). Il doit avoir ce chemin
    // à faire, sans rien en travers : le R-55, le ruban et le reste ont pu être déplacés, et rien ne doit se retrouver hors du ruban.
    possible(ch) { const b = bande(ch); return !!b && b.ruban - b.r55 > 2.2 && !occupe(ch, b.r55 + 0.9, b.ruban); },
    applique(ch) {
      const b = bande(ch), x = b.ruban - 1.5;   // variante : bidon d'huile posé entre le R-55 et le ruban, à 1,5 m du ruban
      if (Math.random() < 0.6 || occupe(ch, x - 0.3, x + 0.3, -0.8, -0.4)) pose(ch.barricade, monde(ch.barricade).add(new THREE.Vector3(b.r55 + 1 - b.ruban, 0, 0)));
      else {
        ch.bidonEntree.position.x = x; ch.bidonEntree.visible = true; return ['barricade', 'bidon_entree'];
      }
    },
  },
  D02: {
    modifie: ['cable_600v', 'flaque'], cibles: ['cable_600v', 'cable_sol', 'flaque'],
    possible: ch => libre(ch, rect(10.9, -2.03, 0.57, 1.55), [], 0),   // la flaque et le tronçon tombé, le long du mur
    applique(ch) {   // segment du câble décroché, au sol, dans une flaque
      (ch.cableTroncon || ch.acteurs.cable_600v.objet).visible = false; ch.cableSol.visible = true;
      ch.flaque.visible = true;
    },
  },
  D03: {
    modifie: ['aide_foreur', 'cable_600v'], cibles: ['aide_foreur', 'cable_600v', 'crochets_plastique'],
    possible: ch => auCable(ch) !== null,
    // face au mur, les deux mains sur le câble, à plus de 3 m des crochets de plastique jaunes
    applique(ch) {
      const x = auCable(ch) ?? 12; mainsA(ch, ch.aide, ch.axeCable(x - 0.17), ch.axeCable(x + 0.17), new THREE.Vector3(0, 0, -1));
    },
  },
  D04: { modifie: ['whip_bp'], cibles: ['whip_bp', 'joint_bp'], possible: ch => aDecouvert(ch, 'joint_bp'), applique(ch) { const w = ch.acteurs.whip_bp.objet; fantome(ch, w, 'whip_bp'); w.visible = false; } },
  D05: { modifie: ['whip_hp'], cibles: ['whip_hp', 'joint_hp'], possible: ch => aDecouvert(ch, 'joint_hp'), applique(ch) { const w = ch.acteurs.whip_hp.objet; fantome(ch, w, 'whip_hp'); w.visible = false; } },
  D06: {
    modifie: ['boyau_tresse'], cibles: ['boyau_tresse'],
    applique(ch) {
      const caoutchouc = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.85, metalness: 0 });
      ch.acteurs.boyau_tresse.objet.traverse(o => { if (o.isMesh) o.material = caoutchouc; });
    },
  },
  D07: {
    modifie: ['console'], cibles: ['console'],
    applique(ch) { ch.levierHorsNeutre.rotation.z = BASCULE; ch.boucleBoyau.visible = true; },   // un vrai levier de la console, et le boyau qui l'accroche
  },
  D08: {
    mat: true, modifie: ['console', 'foreur'], cibles: ['console', 'foreur'],
    possible: ch => seuls(ch, () => monde(ch.foreur).add(versMat(ch))) && (!ch.console || libre(ch, deBoite(new THREE.Box3().setFromObject(ch.console), versMat(ch)), [ch.cubex, ch.console, ch.foreur], 0)),
    applique(ch) { const v = versMat(ch); pose(ch.console, monde(ch.console).add(v)); ch.foreur.position.add(v); },
  },
  D09: {
    mat: true, modifie: ['aide_foreur', 'tige_rotation'], cibles: ['aide_foreur'],
    possible: ch => seuls(ch, entreDeux),
    applique(ch) {
      const p = entreDeux(ch), d = axeTrou(ch).sub(p); ch.aide.position.copy(p); ch.aide.rotation.set(0, Math.atan2(d.x, d.z), 0);
      ch.tigeRotation.visible = true;
    },
  },
  D10: {
    mat: true, modifie: ['aide_foreur', 'tige_rotation'], cibles: ['aide_foreur'],
    possible: ch => seuls(ch, oppose),
    applique(ch) {
      const p = oppose(ch), d = axeTrou(ch).sub(p); ch.aide.position.copy(p); ch.aide.rotation.set(0, Math.atan2(d.x, d.z), 0);
      ch.tigeRotation.visible = true;
    },
  },
  D11: {
    mat: true, modifie: ['foreur', 'aide_foreur', 'bit6', 'console', 'marteau_tete'], cibles: ['foreur', 'aide_foreur', 'bit6', 'marteau_tete', 'console'],
    possible: ch => seuls(ch, () => devant(ch, 0.4)),
    applique(ch) {
      ch.placeForeur(); ch.posture(ch.foreur, 'mains');   // derrière la console, les mains sur les commandes
      changeBit(ch, aideAuTrou(ch, 'porte'));
    },
  },
  D12: {
    mat: true, modifie: ['aide_foreur', 'marteau_tete'], cibles: ['aide_foreur', 'marteau_tete'],
    possible: ch => seuls(ch, () => devant(ch, 0.67)),
    applique(ch) {
      aideAuTrou(ch, 'collet', 0.1);   // les mains au collet, sous les tables, la tête devant le gearbox et non dedans
      const A = axeTrou(ch), m = ch.marteauTete;   // la foreuse a pu être déplacée
      m.position.set(A.x, -0.55, A.z); m.quaternion.identity(); m.visible = true;
    },
  },
  D13: {
    modifie: ['aide_foreur', 'marteau6', 'driver_sub', 'chariot'], cibles: ['aide_foreur', 'marteau6', 'driver_sub', 'chariot'],
    possible: ch => !!porteur(ch),
    applique(ch) {
      const a = porteur(ch) || U(820, 60); ch.aide.position.copy(a); const d = ch.mat.clone().sub(a); ch.aide.rotation.set(0, Math.atan2(d.x, d.z), 0);
      ch.posture(ch.aide, 'porte'); ch.aide.updateMatrixWorld(true);
      // le marteau repose dans les mains de l'aide-foreur (prise entre les deux paumes)
      const mart = ch.marteau, sub = ch.driverSub, pr = ch.prise(ch.aide);
      mart.updateWorldMatrix(true, false); sub.updateWorldMatrix(true, false);
      const visse = mart.matrixWorld.clone().invert().multiply(sub.matrixWorld);   // place du driver sub au bout du marteau
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ch.aide.rotation.y, Math.PI / 2, 'YXZ'));
      pose(mart, pr); mart.quaternion.copy(mart.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q)); mart.updateMatrixWorld(true);
      // milieu du marteau entre les mains, le dessus du corps à hauteur des paumes
      const bx = new THREE.Box3().setFromObject(mart), cx = bx.getCenter(new THREE.Vector3());
      pose(mart, monde(mart).add(new THREE.Vector3(pr.x - cx.x, pr.y - 0.02 - bx.max.y, pr.z - cx.z)));
      // le driver sub reste vissé au bout du marteau (il disparaissait avec lui du chariot)
      mart.updateWorldMatrix(true, false);
      sub.parent.matrixWorld.clone().invert().multiply(mart.matrixWorld).multiply(visse).decompose(sub.position, sub.quaternion, sub.scale);
    },
  },
  D14: {
    modifie: ['chaine', 'chariot', 'marteau6', 'driver_sub'], cibles: ['chaine', 'chariot', 'marteau6', 'driver_sub'],
    possible: ch => avanceChariot(ch) !== null,
    applique(ch) {
      const v = new THREE.Vector3(avanceChariot(ch) ?? -1, 0, 0);
      for (const o of [ch.chariot, ch.marteau, ch.driverSub]) o.position.add(v);
      const c = ch.chaine; c.position.copy(U(1180, 150, -45)).add(v); c.rotation.set(0.3, 0.4, 0);
    },
  },
  D15: {
    modifie: ['driver_sub'], cibles: ['driver_sub', 'marteau6', 'chariot'],
    applique(ch) { const s = ch.driverSub; s.position.copy(U(1150, 175, 7)); s.rotation.set(0, 0, Math.PI / 2); },
  },
  D16: { modifie: ['cone'], cibles: ['cone', 'trou_descendant'], applique(ch) { const c = ch.acteurs.cone.objet; fantome(ch, c, 'cone', 0.15); c.visible = false; } },
  D17: {
    modifie: ['casing'], cibles: ['casing'],
    // le tube sort du sol et dépasse de 30 cm (il flottait à 17 cm du plancher) : modèle de 28 cm, étiré à 42 cm
    possible: ch => !!tube(ch),
    applique(ch) {
      const c = ch.acteurs.casing.objet, P0 = U(985, 140, -12), P = tube(ch) || P0; P.y += hauteurSol(P.x, P.z) - hauteurSol(P0.x, P0.z);   // il dépasse autant partout
      c.position.copy(P); c.scale.y *= 0.42 / 0.276;
    },
  },
  D18: { modifie: ['extincteur'], cibles: ['extincteur'], applique(ch) { const e = ch.extincteur; fantome(ch, e, 'extincteur', 0.3); e.visible = false; } },
  D19: {
    modifie: ['couvercle_monterie', 'aide_foreur', 'harnais'], cibles: ['couvercle_monterie', 'trou_monterie', 'aide_foreur', 'harnais', 'bloc'],
    applique(ch) {
      dep(ch.couvercleMonterie, 160, -20, 0);
      const t = ch.trouMonterie.position; ch.aide.position.set(t.x + 0.85, 0, t.z + 0.1); ch.aide.rotation.set(0, -Math.PI / 2, 0);
      ch.posture(ch.aide, 'mains');
      // harnais porté, l'anneau dorsal au milieu du dos, penché comme lui (il était 12 cm derrière le dos, de travers) ; il est
      // élargi au torse. La longe pend de l'anneau, son bout libre : elle n'est reliée ni au bloc ni à un ancrage.
      const h = ch.harnais, dos = 18 * RAD; h.position.set(ch.aide.position.x + 0.10, 0.65, ch.aide.position.z); h.scale.set(1.22, 1, 1.22);
      h.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), dos).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -72.6 * RAD));
      const f = ch.formesHarnais; if (f) { f.pendu.visible = false; f.porte.visible = true; }   // porté : la forme d'un harnais sur quelqu'un, pas celle qui pend au mur
      const b = ch.longeBas; if (b) { h.updateWorldMatrix(true, false); b.quaternion.copy(h.getWorldQuaternion(new THREE.Quaternion()).invert()).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)); }
    },
  },
  D20: {
    mat: true, modifie: ['cadenassage', 'foreur', 'aide_foreur'], cibles: ['cadenassage', 'foreur', 'aide_foreur'],
    possible: ch => teteBasse(ch) && seuls(ch, () => devant(ch, 0.88)) && (seuls(ch, aCoteDuForeur) || seuls(ch, () => aCoteDuForeur(ch, -1))),
    applique(ch) {
      for (const o of ch.cadenas) o.visible = false; for (const o of ch.etiquettes) o.visible = false;
      // le foreur devant le mât, une clé dans les mains, sur un raccord du gear box ; l'aide à côté de lui
      const A = axeTrou(ch), v = A.clone().sub(ch.mat).setY(0).normalize(), places = [1, -1].map(k => aCoteDuForeur(ch, k));
      const { cle, prise } = cleAuRaccord(ch); cle.userData.acteur = 'foreur'; ch.scene.add(cle); ch.pickables.push(cle);
      ch.nettoyages.push(() => { ch.scene.remove(cle); ch.pickables.splice(ch.pickables.indexOf(cle), 1); cle.geometry.dispose(); cle.material.dispose(); });
      mainsA(ch, ch.foreur, prise(0.31), prise(0.17), v.clone().negate());
      const a = ch.aide.position; a.copy(places.find(p => seuls(ch, () => p)) || places[0]); ch.aide.rotation.set(0, Math.atan2(A.x - a.x, A.z - a.z), 0);
    },
  },
};
