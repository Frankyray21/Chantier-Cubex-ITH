// dangers.js : comment chaque erreur D01–D20 de dangers_ith004.json modifie le chantier conforme.
// modifie = acteurs touchés (deux erreurs qui touchent le même acteur ne sont pas tirées ensemble)
// cibles = acteurs dont le clic compte comme « erreur trouvée ».
// mat = la foreuse doit être là, mât debout ; possible(ch) = condition propre à l'erreur (équipements déplacés).
import * as THREE from '../vendor/three.module.min.js';
import { U } from './scene.js';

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
// espace libre (m) entre le R-55 et le ruban (chantier d'origine : 16,57 à 21,54 m)
const bande = ch => { const r = ch.equipements?.find(e => e.id === 'r55')?.racine; return r?.visible ? { r55: new THREE.Box3().setFromObject(r).max.x, ruban: new THREE.Box3().setFromObject(ch.barricade).min.x } : null; };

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

export const SCENARIOS = {
  D01: {
    modifie: ['barricade', 'bidon'], cibles: ['barricade'],
    // le ruban avance de 2 m : il doit rester devant le R-55, et à moins de 3 m de lui (l'un ou l'autre a pu être déplacé)
    possible(ch) { const b = bande(ch); return !!b && b.ruban - b.r55 > 2.2 && b.ruban - b.r55 < 5; },
    applique(ch) {
      const b = bande(ch), place = b && b.r55 < 20.3 && b.ruban > 20.7;   // le bidon (x = 20,5 m) tient entre les deux
      if (Math.random() < 0.6 || !place) dep(ch.barricade, -200, 0, 0);
      else {   // variante : bidon d'huile posé entre le R-55 et le ruban
        ch.bidonEntree.visible = true; return ['barricade', 'bidon_entree'];
      }
    },
  },
  D02: {
    modifie: ['cable_600v', 'flaque'], cibles: ['cable_600v', 'cable_sol', 'flaque'],
    applique(ch) {   // segment du câble décroché, au sol, dans une flaque
      ch.acteurs.cable_600v.objet.visible = false; ch.cableSol.visible = true;
      ch.flaque.visible = true;
    },
  },
  D03: {
    modifie: ['aide_foreur', 'cable_600v'], cibles: ['aide_foreur', 'cable_600v'],
    applique(ch) {
      ch.posture(ch.aide, 'mains'); ch.placeTravailleur(ch.aide, 960, -205, U(960, -270, 120));
    },
  },
  D04: { modifie: ['whip_bp'], cibles: ['whip_bp', 'joint_bp'], applique(ch) { const w = ch.acteurs.whip_bp.objet; fantome(ch, w, 'whip_bp'); w.visible = false; } },
  D05: { modifie: ['whip_hp'], cibles: ['whip_hp', 'joint_hp'], applique(ch) { const w = ch.acteurs.whip_hp.objet; fantome(ch, w, 'whip_hp'); w.visible = false; } },
  D06: {
    modifie: ['boyau_tresse'], cibles: ['boyau_tresse'],
    applique(ch) {
      const caoutchouc = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.85, metalness: 0 });
      ch.acteurs.boyau_tresse.objet.traverse(o => { if (o.isMesh) o.material = caoutchouc; });
    },
  },
  D07: {
    modifie: ['console'], cibles: ['console'],
    applique(ch) { ch.levierHorsNeutre.visible = true; ch.boucleBoyau.visible = true; },
  },
  D08: {
    mat: true, modifie: ['console', 'foreur'], cibles: ['console', 'foreur'],
    applique(ch) {
      const m = ch.mat, c = monde(ch.console), d = c.clone().sub(m); d.y = 0; d.setLength(1.0);
      const n = m.clone().add(d); n.y = c.y; const off = n.clone().sub(c); pose(ch.console, n);
      ch.foreur.position.add(off);
    },
  },
  D09: {
    mat: true, modifie: ['aide_foreur', 'tige_rotation'], cibles: ['aide_foreur'],
    applique(ch) {
      const m = ch.mat, c = monde(ch.console), p = m.clone().lerp(c, 0.5);
      ch.aide.position.set(p.x, 0, p.z); const d = m.clone().sub(p); ch.aide.rotation.set(0, Math.atan2(d.x, d.z), 0);
      ch.tigeRotation.visible = true;
    },
  },
  D10: {
    mat: true, modifie: ['aide_foreur', 'tige_rotation'], cibles: ['aide_foreur'],
    applique(ch) {
      const m = ch.mat, c = monde(ch.console), d = m.clone().sub(c); d.y = 0; d.setLength(0.8);
      const p = m.clone().add(d); ch.aide.position.set(p.x, 0, p.z); ch.aide.rotation.set(0, Math.atan2(-d.x, -d.z), 0);
      ch.tigeRotation.visible = true;
    },
  },
  D11: {
    mat: true, modifie: ['foreur', 'aide_foreur', 'bit6', 'console'], cibles: ['foreur', 'aide_foreur', 'bit6'],
    applique(ch) {
      const c = monde(ch.console), m = ch.mat;
      const d = m.clone().sub(c); d.y = 0; const f = c.clone().addScaledVector(d.clone().normalize(), -0.38);
      ch.foreur.position.set(f.x, 0, f.z); ch.foreur.rotation.set(0, Math.atan2(d.x, d.z), 0); ch.posture(ch.foreur, 'mains');
      const a = m.clone().addScaledVector(d.clone().normalize(), -0.55); ch.aide.position.set(a.x, 0, a.z);
      ch.aide.rotation.set(0, Math.atan2(d.x, d.z), 0); ch.posture(ch.aide, 'porte');
      pose(ch.bit6, new THREE.Vector3(m.x, 0.95, m.z));
    },
  },
  D12: {
    mat: true, modifie: ['aide_foreur', 'marteau_tete'], cibles: ['aide_foreur', 'marteau_tete'],
    applique(ch) {
      const m = ch.mat, c = monde(ch.console), d = m.clone().sub(c); d.y = 0; d.normalize();
      const a = m.clone().addScaledVector(d, -0.5); ch.aide.position.set(a.x, 0, a.z); ch.aide.rotation.set(0, Math.atan2(d.x, d.z), 0);
      ch.posture(ch.aide, 'accroupi');
      ch.marteauTete.position.x = m.x; ch.marteauTete.position.z = m.z;   // la foreuse a pu être déplacée
      ch.marteauTete.visible = true;
    },
  },
  D13: {
    modifie: ['aide_foreur', 'marteau6', 'driver_sub', 'chariot'], cibles: ['aide_foreur', 'marteau6'],
    applique(ch) {
      const a = U(820, 60); ch.aide.position.copy(a); const d = ch.mat.clone().sub(a); ch.aide.rotation.set(0, Math.atan2(d.x, d.z), 0);
      ch.posture(ch.aide, 'porte'); ch.aide.updateMatrixWorld(true);
      // le marteau repose dans les mains de l'aide-foreur (prise entre les deux paumes)
      const mart = ch.marteau, avant = new THREE.Vector3(Math.sin(ch.aide.rotation.y), 0, Math.cos(ch.aide.rotation.y));
      const pr = ch.prise(ch.aide);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ch.aide.rotation.y, Math.PI / 2, 'YXZ'));
      pose(mart, pr); mart.quaternion.copy(mart.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q)); mart.updateMatrixWorld(true);
      // milieu du marteau entre les mains, le dessus du corps à hauteur des paumes
      const bx = new THREE.Box3().setFromObject(mart), cx = bx.getCenter(new THREE.Vector3());
      pose(mart, monde(mart).add(new THREE.Vector3(pr.x - cx.x, pr.y - 0.02 - bx.max.y, pr.z - cx.z)));
      ch.driverSub.visible = false;
    },
  },
  D14: {
    modifie: ['chaine', 'chariot', 'marteau6', 'driver_sub'], cibles: ['chaine', 'chariot', 'marteau6'],
    applique(ch) {
      const v = U(-100, 0, 0);
      for (const o of [ch.chariot, ch.marteau, ch.driverSub]) o.position.add(v);
      const c = ch.chaine; c.position.copy(U(1080, 150, -45)); c.rotation.set(0.3, 0.4, 0);
    },
  },
  D15: {
    modifie: ['driver_sub'], cibles: ['driver_sub', 'marteau6'],
    applique(ch) { const s = ch.driverSub; s.position.copy(U(1150, 175, 7)); s.rotation.set(0, 0, Math.PI / 2); },
  },
  D16: { modifie: ['cone'], cibles: ['cone', 'trou_descendant'], applique(ch) { const c = ch.acteurs.cone.objet; fantome(ch, c, 'cone', 0.15); c.visible = false; } },
  D17: {
    modifie: ['casing'], cibles: ['casing'],
    applique(ch) { const c = ch.acteurs.casing.objet; c.position.copy(U(985, 140, 17)); },
  },
  D18: { modifie: ['extincteur'], cibles: ['extincteur'], applique(ch) { const e = ch.extincteur; fantome(ch, e, 'extincteur', 0.3); e.visible = false; } },
  D19: {
    modifie: ['couvercle_monterie', 'aide_foreur', 'harnais'], cibles: ['couvercle_monterie', 'trou_monterie', 'aide_foreur', 'harnais', 'bloc'],
    applique(ch) {
      dep(ch.couvercleMonterie, 160, -20, 0);
      const t = ch.trouMonterie.position; ch.aide.position.set(t.x + 0.85, 0, t.z + 0.1); ch.aide.rotation.set(0, -Math.PI / 2, 0);
      ch.posture(ch.aide, 'mains');
      // harnais porté (posé sur les épaules), longe non reliée au bloc
      const h = ch.harnais; h.position.set(ch.aide.position.x, 0.62, ch.aide.position.z); h.rotation.set(0, -Math.PI / 2, 0);
    },
  },
  D20: {
    mat: true, modifie: ['cadenassage', 'foreur', 'aide_foreur'], cibles: ['cadenassage', 'foreur', 'aide_foreur'],
    applique(ch) {
      for (const o of ch.cadenas) o.visible = false; for (const o of ch.etiquettes) o.visible = false;
      const m = ch.mat;
      ch.foreur.position.set(m.x + 0.75, 0, m.z - 0.45); ch.foreur.rotation.set(0, Math.atan2(m.x - ch.foreur.position.x, m.z - ch.foreur.position.z), 0);
      ch.posture(ch.foreur, 'mains');
      ch.aide.position.set(m.x + 1.2, 0, m.z + 0.7); ch.aide.rotation.set(0, Math.atan2(m.x - ch.aide.position.x, m.z - ch.aide.position.z), 0);
    },
  },
};
