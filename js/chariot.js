// chariot.js : déplacer le chariot à marteau dans la scène (v35).
// Une icône flotte au-dessus du chariot en visite libre. En la touchant, on peut glisser le chariot au sol et
// une fiche de sécurité rappelle qu'on ne déplace jamais le marteau 6 po à bras, à cause de son poids.
// Simulation continue : le marteau, le driver sub et la chaîne restent sur le chariot (même enveloppe) et gardent
// leur état. Pendant qu'on le roule, le chariot bascule sur ses roues comme un vrai diable, et les roues tournent ;
// lâché, il se repose doucement sur sa plaque. La nouvelle place est gardée (aménagement, amenagement.js).
//
// Poids (PRO-OP-ITH-016, mise en contexte ; pieces-3d, train-forage-ith/pieces.json) :
//   marteau 6 po 211 lb (95,7 kg) sans bit ni driver sub ; driver sub 6 po 13 lb (5,9 kg).
import * as THREE from '../vendor/three.module.min.js';
import { fr } from './typo.js';

const RAD = Math.PI / 180;
const BASCULE = 24 * RAD;     // inclinaison du diable quand on le roule (plaque soulevée du sol)
const RAYON_ROUE = 0.127;     // roue de 10 po (SM_Chariot_Marteau.glb, axe à 0,127 m)
const VISIBLE_M = 9;          // l'icône n'apparaît qu'à moins de 9 m du chariot

export const POIDS = { marteauLb: 211, marteauKg: 95.7, driverLb: 13, driverKg: 5.9 };

export class ChariotMarteau {
  constructor(ch, am, { camera, majOmbres, toast }) {
    this.ch = ch; this.am = am; this.cam = camera; this.majOmbres = majOmbres; this.toast = toast;
    this.e = am.liste.find(x => x.id === 'chariot');
    this.bascule = ch.chariotBascule;
    this.ouvert = false; this.angle = 0; this.ombreT = 0;
    if (!this.e || !this.bascule || !ch.chariot) return;
    // axe des roues et sens « vers la poignée », dans le repère de l'enveloppe (le chariot y est enfant direct de la bascule)
    const c = ch.chariot; c.updateMatrix();
    this.axe = new THREE.Vector3(0, RAYON_ROUE, -0.205).applyMatrix4(c.matrix);
    this.dirAxe = new THREE.Vector3(1, 0, 0).applyQuaternion(c.quaternion).normalize();
    this.arriere = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion).normalize();
    // signe de la rotation qui amène le haut du chariot vers la poignée (diable incliné vers celui qui le roule)
    const haut = new THREE.Vector3(0, 1, 0).applyAxisAngle(this.dirAxe, 0.1);
    this.signe = haut.dot(this.arriere) > 0 ? 1 : -1;
    // roues et essieu (laissés à part par la fusion du décor, scene.js)
    this.roues = ['Chariot_Roue_G_pneu', 'Chariot_Cadre_acier-chariot'].map(n => c.getObjectByName(n)).filter(Boolean)
      .map(o => ({ o, q0: o.quaternion.clone() }));
    this.ui();
    // l'éditeur d'aménagement prévient à chaque glissement : les roues tournent selon la distance roulée
    am.onBouge = (e, d) => { if (e === this.e) this.roule(d); };
  }

  get present() { const r = this.e?.racine; return !!(r && r.visible && r.parent); }

  // ---------- interface ----------
  ui() {
    const $ = s => document.querySelector(s);
    this.icone = $('#btn-chariot'); this.fiche = $('#info-chariot');
    $('#ch-poids').textContent = fr(`${POIDS.marteauLb} lb (${String(POIDS.marteauKg).replace('.', ',')} kg)`);
    this.icone.onclick = () => (this.ouvert ? this.ferme() : this.ouvre());
    $('#ch-fermer').onclick = () => this.ferme();
    $('#ch-gauche').onclick = () => this.tourne(15);
    $('#ch-droite').onclick = () => this.tourne(-15);
  }

  ouvre() {
    if (!this.present) return;
    this.ouvert = true; this.fiche.hidden = false; this.icone.classList.add('actif');
    this.icone.setAttribute('aria-pressed', 'true');
    this.am.seul = this.e; this.am.choisit(this.e);
  }
  ferme() {
    if (!this.ouvert) return;
    this.ouvert = false; this.fiche.hidden = true; this.icone.classList.remove('actif');
    this.icone.setAttribute('aria-pressed', 'false');
    if (this.am.seul === this.e) { this.am.seul = null; if (!this.am.actif) this.am.choisit(null); }
  }
  tourne(deg) { if (this.am.sel !== this.e) this.am.choisit(this.e); this.am.tourne(deg); }

  // ---------- roues et bascule ----------
  roule(d) {
    // distance roulée le long du sens de marche du chariot (perpendiculaire à l'essieu)
    const q = this.e.racine.quaternion, av = this.arriere.clone().applyQuaternion(q); av.y = 0;
    this.angle += d.dot(av.normalize()) / RAYON_ROUE;
    for (const { o, q0 } of this.roues) o.quaternion.copy(q0).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), this.angle));
  }

  // à chaque image : icône au-dessus du chariot ; bascule vers la cible (incliné tant qu'on le tient)
  maj(dt, modeVisite) {
    if (!this.icone) return;
    if (this.ouvert && (!modeVisite || !this.present)) this.ferme();
    this.majIcone(modeVisite);
    const tenu = this.am.prise?.e === this.e;
    const cible = tenu ? BASCULE : 0, b = this.bascule;
    const t = b.userData.t || 0;
    if (t === cible) return;
    // monte vite quand on lève les poignées, se repose plus doucement
    let n = t + (cible - t) * Math.min(1, dt * (tenu ? 9 : 6));
    if (Math.abs(cible - n) < 0.002) n = cible;
    b.userData.t = n;
    const q = new THREE.Quaternion().setFromAxisAngle(this.dirAxe, this.signe * n);
    b.quaternion.copy(q);
    b.position.copy(this.axe).sub(this.axe.clone().applyQuaternion(q));   // rotation autour de l'essieu, au sol
    b.updateMatrixWorld(true);
    if ((this.ombreT += dt) > 0.2 || n === cible) { this.ombreT = 0; this.majOmbres(); }
    if (n === 0 && !tenu) this.am.majCadre();   // reposé : cadre de sélection à sa vraie place
  }

  majIcone(modeVisite) {
    const f = this.icone;
    if (!modeVisite || !this.present) { f.hidden = true; return; }
    const b = new THREE.Box3().setFromObject(this.e.racine);
    const p = new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y + 0.18, (b.min.z + b.max.z) / 2);
    if (p.distanceTo(this.cam.position) > VISIBLE_M) { f.hidden = true; return; }
    p.project(this.cam);
    if (p.z > 1 || p.z < -1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) { f.hidden = true; return; }
    f.hidden = false;
    const w = f.offsetWidth, h = f.offsetHeight;
    const x = Math.max(8, Math.min(innerWidth - w - 8, (p.x + 1) / 2 * innerWidth - w / 2));
    const y = Math.max(56, Math.min(innerHeight - h - 8, (1 - p.y) / 2 * innerHeight - h));
    f.style.transform = `translate(${x}px, ${y}px)`;
  }
}
