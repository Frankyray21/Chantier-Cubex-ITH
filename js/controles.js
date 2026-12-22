// controles.js : visite à la 1re personne. Souris : glisser pour regarder, molette pour avancer ; flèches du clavier aussi.
// Tactile : un doigt glisse pour regarder, manette virtuelle en bas à gauche pour marcher. Un clic ou une tape sans glisser = choisir.
import * as THREE from '../vendor/three.module.min.js';
import { hauteurSol } from './sol.js';

// jusqu'où (m) le point (x, z) est entré dans l'emprise b d'une machine, élargie de r (épaules) : 0 ou moins, il est dehors
const _q = new THREE.Vector3();
export const enfonce = (b, x, z, r) => { if (!b.actif) return 0; _q.set(x, 0, z).applyMatrix4(b.inv); const l = b.local; return Math.min(_q.x - l.min.x, l.max.x - _q.x, _q.z - l.min.z, l.max.z - _q.z) + r; };

export class Controles {
  constructor(camera, dom, ch) {
    this.cam = camera; this.dom = dom; this.ch = ch;
    this.lacet = Math.PI / 2; this.tangage = -0.08;   // regarde vers -x (vers le front de taille)
    this.oeil = 1.65; this.vitesse = 2.2;
    this.touches = new Set(); this.actif = true; this.marche = true;   // marche : faux en vue fixe (console de la Cubex)
    this.onChoix = null; this.onSurvol = null;
    // aménagement : onSaisie(x, y) → true si l'éditeur prend le geste (glisser un équipement) ; puis onGlisse, onLache
    this.onSaisie = null; this.onGlisse = null; this.onLache = null;
    let saisi = null;
    this.mv = new THREE.Vector2();                // manette virtuelle (-1..1)
    this.bornes = { xmin: -0.05, xmax: 36.7, zmin: -2.45, zmax: 2.45 };   // treillis des parois à ±2,7 m
    const ptrs = new Map(); let depart = null, glisse = 0;
    dom.addEventListener('pointerdown', e => {
      if (!this.actif) return;
      // (v65) souris verrouillée : la capture du pointeur est refusée par le navigateur (InvalidStateError) et le clic
      // n'allait pas plus loin ; elle ne sert à rien dans ce cas (le pointeur ne quitte pas le canevas)
      if (!this.verrouille) try { dom.setPointerCapture(e.pointerId); } catch (_) { }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      // (v65) durée de l'appui d'après l'heure des événements eux-mêmes : sur un appareil lent, une image longue
      // retardait leur traitement et un toucher bref passait pour un appui long (rien ne se passait)
      depart = { x: e.clientX, y: e.clientY, t: e.timeStamp }; glisse = 0;
      if (ptrs.size === 1 && this.onSaisie?.(e.clientX, e.clientY)) saisi = e.pointerId;
    });
    dom.addEventListener('pointermove', e => {
      if (this.verrouille) {   // (v61) souris verrouillée : chaque mouvement tourne le regard ; l'objet visé est au centre
        if (!this.actif) return;
        this.lacet -= e.movementX * 0.0026; this.tangage = Math.max(-1.35, Math.min(1.2, this.tangage - e.movementY * 0.0026));
        this.onSurvol?.(innerWidth / 2, innerHeight / 2); return;
      }
      const p = ptrs.get(e.pointerId);
      if (!p) { if (e.pointerType === 'mouse') this.onSurvol?.(e.clientX, e.clientY); return; }
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      glisse += Math.abs(dx) + Math.abs(dy);
      if (saisi === e.pointerId) { this.onGlisse?.(e.clientX, e.clientY); return; }
      const k = e.pointerType === 'touch' ? 0.0055 : 0.0038;
      this.lacet -= dx * k; this.tangage = Math.max(-1.35, Math.min(1.2, this.tangage - dy * k));
    });
    const fin = e => {
      if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
      if (saisi === e.pointerId) { saisi = null; this.onLache?.(); }
      if (depart && glisse < 8 && e.timeStamp - depart.t < 600) {
        // (v61) souris verrouillée : on choisit ce que vise le point blanc au centre ; sinon, un clic dans le vide
        // (ordinateur, souris) verrouille la souris pour regarder sans tenir le bouton
        if (this.verrouille) this.onChoix?.(innerWidth / 2, innerHeight / 2);
        else if (!this.onChoix?.(e.clientX, e.clientY) && e.pointerType === 'mouse' && this.marche && this.peutVerrouiller?.()) this.verrouille_();
      }
      depart = null;
    };
    dom.addEventListener('pointerup', fin); dom.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); if (saisi === e.pointerId) { saisi = null; this.onLache?.(); } });
    dom.addEventListener('wheel', e => { if (!this.actif) return; e.preventDefault(); if (!this.marche) return; this.avance(-Math.sign(e.deltaY) * 0.45, 0); }, { passive: false });
    // (v61) souris verrouillée (Pointer Lock) : Échap la libère ; elle se libère aussi quand un panneau s'ouvre
    this.verrouille = false;
    document.addEventListener('pointerlockchange', () => { this.verrouille = document.pointerLockElement === dom; this.onVerrou?.(this.verrouille); });
    addEventListener('keydown', e => {
      if (e.target.closest?.('input,textarea,select') || this.occupe?.()) return; this.touches.add(e.code);   // aide ou plan ouverts : on ne marche pas derrière
      // E : agir sur l'objet visé au centre de l'écran (ordinateur) ; pas en vue fixe (console de la Cubex)
      if (e.code === 'KeyE' && this.actif && this.marche && !e.repeat) this.onChoix?.(innerWidth / 2, innerHeight / 2);
    });
    addEventListener('keyup', e => this.touches.delete(e.code));
    addEventListener('blur', () => this.touches.clear());
    this.manette();
  }

  verrouille_() { try { const r = this.dom.requestPointerLock?.({ unadjustedMovement: false }); r?.catch?.(() => { }); } catch (_) { } }
  libere() { if (document.pointerLockElement === this.dom) document.exitPointerLock?.(); }

  manette() {
    const zone = document.getElementById('manette'), bouton = zone?.querySelector('i');
    if (!zone) return;
    let id = null; const r = 46;
    const maj = e => {
      const b = zone.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
      let x = e.clientX - cx, y = e.clientY - cy; const l = Math.hypot(x, y); if (l > r) { x *= r / l; y *= r / l; }
      bouton.style.transform = `translate(${x}px,${y}px)`; this.mv.set(x / r, -y / r);
    };
    zone.addEventListener('pointerdown', e => { e.stopPropagation(); id = e.pointerId; zone.setPointerCapture(id); maj(e); });
    zone.addEventListener('pointermove', e => { if (e.pointerId === id) maj(e); });
    const lache = e => { if (e.pointerId !== id) return; id = null; this.mv.set(0, 0); bouton.style.transform = ''; };
    zone.addEventListener('pointerup', lache); zone.addEventListener('pointercancel', lache);
  }

  // (v64) manette de jeu branchée (API Gamepad) : lue à chaque image, zone morte de 15 %
  manetteJeu(dt) {
    const r = { av: 0, co: 0, vite: false };
    const pads = navigator.getGamepads?.(); if (!pads) return r;
    const g = [...pads].find(p => p && p.connected && p.axes.length >= 4); if (!g) return r;
    // A et B, une fois par appui, lus même quand une fiche arrête la visite : avec une fenêtre ouverte, ils la ferment
    // (onFenetre, interface.js) ; sinon A agit sur l'objet visé
    const a = !!g.buttons[0]?.pressed, b = !!g.buttons[1]?.pressed, A = a && !this._aPrec, B = b && !this._bPrec;
    this._aPrec = a; this._bPrec = b;
    if ((A || B) && this.onFenetre?.()) return r;
    if (!this.actif || !this.marche) return r;
    const mz = v => Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85;
    r.co = mz(g.axes[0]); r.av = -mz(g.axes[1]);
    this.lacet -= mz(g.axes[2]) * dt * 2.4; this.tangage = Math.max(-1.35, Math.min(1.2, this.tangage - mz(g.axes[3]) * dt * 1.8));
    r.vite = (g.buttons[7]?.value || 0) > 0.5 || !!g.buttons[10]?.pressed;
    if (A) this.onChoix?.(innerWidth / 2, innerHeight / 2);
    if (!this._padVu) { this._padVu = true; this.onManetteJeu?.(g.id); }
    return r;
  }

  place(x, z, lacet, tangage = -0.08) { this.solY = undefined; this.cam.position.set(x, this.oeil, z); this.lacet = lacet; this.tangage = tangage; }

  avance(av, cote) {
    const p = this.cam.position, f = new THREE.Vector3(-Math.sin(this.lacet), 0, -Math.cos(this.lacet)), d = new THREE.Vector3(-f.z, 0, f.x);
    const n = p.clone().addScaledVector(f, av).addScaledVector(d, cote);
    const B = this.bornes; n.x = Math.min(B.xmax, Math.max(B.xmin, n.x)); n.z = Math.min(B.zmax, Math.max(B.zmin, n.z));
    // glisse le long des machines : on refuse séparément chaque axe qui entre dans une boîte
    // emprises orientées des machines (solides.js) ; 0,2 m = demi-largeur d'épaules
    // Déjà dans une boîte (une machine posée sur le visiteur, aménagement) : on le laisse en sortir, jamais s'enfoncer
    // davantage. Avant, une fois dans une boîte, il traversait toutes les machines du chantier d'un bout à l'autre.
    const L = this.ch.obstacles?.() || this.ch.solides;   // machines, et console, rack, chariot, travailleurs
    const fond = (x, z) => { let m = 0; for (const b of L) m = Math.max(m, enfonce(b, x, z, 0.2)); return m; };
    if (fond(n.x, p.z) <= fond(p.x, p.z) + 1e-6) p.x = n.x;
    if (fond(p.x, n.z) <= fond(p.x, p.z) + 1e-6) p.z = n.z;
  }

  maj(dt) {
    const T = this.touches;
    // (v64) manette de jeu (Xbox, PlayStation…) : stick gauche marcher, stick droit regarder, A agir, gâchette droite vite
    const m = this.manetteJeu(dt);
    if (this.actif && this.marche) {
      let av = 0, co = 0, tour = 0;
      if (T.has('KeyW') || T.has('KeyZ') || T.has('ArrowUp')) av += 1;
      if (T.has('KeyS') || T.has('ArrowDown')) av -= 1;
      if (T.has('KeyA') || T.has('KeyQ')) co -= 1;
      if (T.has('KeyD')) co += 1;
      if (T.has('ArrowLeft')) tour += 1;
      if (T.has('ArrowRight')) tour -= 1;
      av += this.mv.y; co += this.mv.x;
      av += m.av; co += m.co; if (m.vite) T.add('_vite'); else T.delete('_vite');
      this.lacet += tour * dt * 1.6;
      // (v61) Maj : marcher vite (1,8 ×)
      const v = this.vitesse * (T.has('ShiftLeft') || T.has('ShiftRight') || T.has('_vite') ? 1.8 : 1);
      // en diagonale, ou clavier et manette ensemble : pas plus vite que tout droit
      const l = Math.max(1, Math.hypot(av, co));
      if (av || co) this.avance(av / l * v * dt, co / l * v * dt);
    }
    // (v37) le visiteur suit le dénivelé du sol : il monte sur les tas de déblais et descend dans les creux (lissé)
    const hs = hauteurSol(this.cam.position.x, this.cam.position.z);
    this.solY = this.solY === undefined ? hs : this.solY + (hs - this.solY) * Math.min(1, dt * 8);
    this.cam.position.y = this.oeil + this.solY;
    this.cam.rotation.set(this.tangage, this.lacet, 0, 'YXZ');
  }
}
