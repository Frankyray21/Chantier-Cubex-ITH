// Essais de la marche et de la manette de jeu (js/controles.js), sans navigateur : node --test essais/controles.test.mjs
//  - collisions à pied : on longe une machine, on n'y entre pas ; machine posée sur le visiteur : il en sort, mais il ne
//    traverse ni elle ni les autres ;
//  - même vitesse en diagonale que tout droit ;
//  - manette de jeu : A agit une fois par appui ; une fenêtre ouverte, A ou B la ferme et rien d'autre.
import test from 'node:test';
import assert from 'node:assert/strict';

const ecoute = {}; let boutons = [], axes = [0, 0, 0, 0], branchee = false;
globalThis.document = { getElementById: () => null, addEventListener() { }, pointerLockElement: null };
globalThis.addEventListener = (n, f) => { ecoute[n] = f; };
globalThis.innerWidth = 480; globalThis.innerHeight = 300;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => branchee ? [{ id: 'essai', connected: true, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: boutons.includes(i), value: boutons.includes(i) ? 1 : 0 })) }] : [] } });

const THREE = await import('../vendor/three.module.min.js');
const { Controles } = await import('../js/controles.js');
const { Solide } = await import('../js/solides.js');

// machine de 6 m × 2 m, à hauteur d'homme, centrée en (x, z)
const machine = (x, z, tourne = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(6, 1, 2)); m.position.set(x, 1, z); m.rotation.y = tourne; m.updateMatrixWorld(true); return new Solide().calcule(m, 0); };
function visiteur(solides, x, z) {
  const ctl = new Controles(new THREE.PerspectiveCamera(), { addEventListener() { } }, { solides });
  ctl.bornes = { xmin: -50, xmax: 50, zmin: -50, zmax: 50 }; ctl.place(x, z, 0); return ctl;
}
// regarde vers (dx, dz) : lacet tel que l'avant soit cette direction
const vers = (ctl, dx, dz) => { ctl.lacet = Math.atan2(-dx, -dz); };
const marche = (ctl, dx, dz, m) => { vers(ctl, dx, dz); for (let i = 0; i < Math.round(m / 0.05); i++) ctl.avance(0.05, 0); return [ctl.cam.position.x, ctl.cam.position.z]; };
const dedans = (ctl, r = 0.199) => ctl.ch.solides.some(s => s.touche(ctl.cam.position.x, ctl.cam.position.z, r));

test('dehors : la machine arrête, on glisse le long', () => {
  const ctl = visiteur([machine(0, 0)], 0, 3);
  marche(ctl, 0, -1, 5); assert.ok(ctl.cam.position.z >= 1.2 - 1e-6 && ctl.cam.position.z < 1.26, `arrêté à ${ctl.cam.position.z}`);
  marche(ctl, 1, -1, 3); assert.ok(ctl.cam.position.x > 2 && !dedans(ctl), 'glisse vers +x sans entrer');
});

test('machine posée sur le visiteur : il en sort, il ne la traverse pas, ni les autres', () => {
  // debout à 0,3 m du bord d'une machine : il ne peut pas la traverser d'un bout à l'autre
  let ctl = visiteur([machine(0, 0), machine(0, 4)], 0, 0.7);
  marche(ctl, 0, -1, 8); assert.ok(ctl.cam.position.z > 0.6, `il a traversé la machine : z = ${ctl.cam.position.z}`);
  // il sort du côté où il est entré, et la machine d'en face l'arrête (elle commence à z = 3, moins les épaules)
  marche(ctl, 0, 1, 8); assert.ok(!dedans(ctl) && ctl.cam.position.z > 1.19 && ctl.cam.position.z <= 2.8 + 1e-6, `z = ${ctl.cam.position.z}`);
  // une fois dehors, il ne rentre plus
  marche(ctl, 0, -1, 8); assert.ok(ctl.cam.position.z >= 1.2 - 1e-6);
});

test('machine posée en plein sur lui : quelle que soit la direction, il finit dehors', () => {
  for (const tourne of [0, 0.4, 1.2]) for (let k = 0; k < 16; k++) {
    const ctl = visiteur([machine(0, 0, tourne)], 0, 0), a = k * Math.PI / 8;
    marche(ctl, Math.cos(a), Math.sin(a), 9); assert.ok(!dedans(ctl), `coincé (machine tournée de ${tourne}, direction ${k})`);
  }
});

test('emprise vide (machine retirée) : elle n\'arrête personne', () => {
  const m = machine(0, 0); m.vide(); const ctl = visiteur([m], 0, 3);
  marche(ctl, 0, -1, 6); assert.ok(ctl.cam.position.z < -2.9);
});

test('en diagonale, ou au clavier et à la manette ensemble : pas plus vite que tout droit', () => {
  const pas = (...t) => { const ctl = visiteur([], 0, 0); for (const c of t) ctl.touches.add(c); for (let i = 0; i < 60; i++) ctl.maj(1 / 60); return Math.hypot(ctl.cam.position.x, ctl.cam.position.z); };
  assert.ok(Math.abs(pas('KeyW') - 2.2) < 1e-6); assert.ok(Math.abs(pas('KeyW', 'KeyD') - 2.2) < 1e-6);
  assert.ok(Math.abs(pas('KeyW', 'KeyD', 'ShiftLeft') - 2.2 * 1.8) < 1e-6);
  const ctl = visiteur([], 0, 0); ctl.touches.add('KeyW'); ctl.mv.set(0, 1); for (let i = 0; i < 60; i++) ctl.maj(1 / 60);
  assert.ok(Math.abs(ctl.cam.position.z + 2.2) < 1e-6);
  ctl.touches.clear(); ctl.mv.set(0, 0.5); const z = ctl.cam.position.z; for (let i = 0; i < 60; i++) ctl.maj(1 / 60);
  assert.ok(Math.abs(ctl.cam.position.z - z + 1.1) < 1e-6, 'manette poussée à moitié : moitié moins vite');
});

test('manette de jeu : A agit une fois ; fiche ouverte, A ou B la ferme sans rien choisir derrière', () => {
  const ctl = visiteur([], 0, 0); let choix = 0, fiche = false, fermetures = 0; branchee = true; boutons = [];
  ctl.onChoix = () => { choix++; fiche = true; ctl.actif = false; return true; };   // une erreur signalée ouvre sa fiche, qui arrête la visite
  ctl.onFenetre = () => { if (!fiche) return false; fiche = false; ctl.actif = true; fermetures++; return true; };
  const images = (n = 3) => { for (let i = 0; i < n; i++) ctl.maj(1 / 60); };
  images(); boutons = [0]; images(20); assert.deepEqual([choix, fermetures, fiche], [1, 0, true], 'A tenu : un seul choix, la fiche reste');
  boutons = []; images(); boutons = [0]; images(20); assert.deepEqual([choix, fermetures, fiche], [1, 1, false], 'A de nouveau : la fiche se ferme, rien n\'est choisi');
  boutons = []; images(); boutons = [0]; images(); assert.deepEqual([choix, fiche], [2, true]);
  boutons = []; images(); boutons = [1]; images(5); assert.deepEqual([choix, fermetures, fiche], [2, 2, false], 'B ferme aussi');
  boutons = []; images(); boutons = [1]; images(); assert.equal(choix, 2, 'B seul ne choisit rien');
  // visite arrêtée sans fenêtre (menu) : la manette ne fait rien
  boutons = []; images(); ctl.actif = false; boutons = [0]; axes = [1, -1, 1, 0]; images(); assert.deepEqual([choix, ctl.cam.position.x, ctl.cam.position.z, ctl.lacet], [2, 0, 0, 0]);
  axes = [0, 0, 0, 0]; boutons = []; branchee = false;
});
