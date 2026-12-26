// Essais de ce qui arrête quelqu'un à pied, et du chemin de l'aide-foreur (js/solides.js, js/chemin.js, js/manoeuvre.js) :
//  1) l'emprise d'une personne, de la console ou du chariot suit l'objet, et disparaît avec lui quand il est rangé ;
//  2) on bute sur une personne et on glisse le long ; si elle marche jusque sur nous, on sort : jamais coincé ;
//  3) la barre d'attelage du compresseur, à 52 cm du sol, ne ferme plus le passage le long de la galerie ;
//  4) l'aide-foreur contourne la foreuse quand elle est entre lui et le rack ; il va tout droit quand la voie est libre.
//   node --test essais/chemin.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('./carte-import.mjs', import.meta.url);

globalThis.document ??= { getElementById: () => null, addEventListener() { }, pointerLockElement: null };
globalThis.addEventListener ??= () => { };
globalThis.innerWidth ??= 480; globalThis.innerHeight ??= 300;

const THREE = await import('../vendor/three.module.min.js');
const { Solide, SolidePieton } = await import('../js/solides.js');
const { Controles } = await import('../js/controles.js');
const { chemin, recul, ligneArrondie } = await import('../js/chemin.js');
const { trajet } = await import('../js/manoeuvre.js');

const V = (x, z) => new THREE.Vector3(x, 0, z);
const boite = (lx, ly, lz, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(lx, ly, lz)); m.position.set(x, y, z); m.updateMatrixWorld(true); return m; };
const machine = (x, z, lx = 6, lz = 2) => new Solide().calcule(boite(lx, 1, lz, x, 1, z), 0);
const groupe = (x, z) => { const s = new THREE.Scene(), g = new THREE.Group(); g.position.set(x, 0, z); s.add(g); s.updateMatrixWorld(true); return g; };
function visiteur(ch, x, z) {
  const ctl = new Controles(new THREE.PerspectiveCamera(), { addEventListener() { } }, ch);
  ctl.bornes = { xmin: -50, xmax: 50, zmin: -50, zmax: 50 }; ctl.place(x, z, 0); return ctl;
}
const marche = (ctl, dx, dz, m) => { ctl.lacet = Math.atan2(-dx, -dz); for (let i = 0; i < Math.round(m / 0.05); i++) ctl.avance(0.05, 0); return ctl.cam.position; };

test('emprise d\'une personne : elle suit l\'objet et disparaît avec lui', () => {
  const g = groupe(5, 1), s = new SolidePieton().personne(g);
  assert.equal(s.actif, true); assert.equal(s.touche(5.4, 1, 0.2), true); assert.equal(s.touche(5.5, 1, 0.2), false);
  g.position.x = 8; g.updateMatrixWorld(true); s.suit();
  assert.equal(s.touche(5, 1, 0.2), false); assert.equal(s.touche(8, 1, 0.2), true);
  g.visible = false; s.suit(); assert.equal(s.actif, false, 'objet caché'); g.visible = true;
  g.parent.visible = false; s.suit(); assert.equal(s.actif, false, 'parent caché'); g.parent.visible = true;
  s.suit(); assert.equal(s.actif, true); g.removeFromParent(); s.suit(); assert.equal(s.actif, false, 'objet retiré de la scène');
});

test('à pied : on bute sur une personne ; si elle marche sur nous, on sort', () => {
  const g = groupe(0, 0), p = new SolidePieton().personne(g), ch = { solides: [], obstacles() { p.suit(); return [p]; } };
  let ctl = visiteur(ch, 0, 2); let q = marche(ctl, 0, -1, 4);
  assert.ok(q.z >= 0.4 - 1e-6 && q.z < 0.46, `arrêté à ${q.z}`);
  q = marche(ctl, 1, -1, 3); assert.ok(q.x > 1.5, 'il glisse le long et passe');
  // la personne arrive sur le visiteur : quatre directions, il s'en va par chacune
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctl = visiteur(ch, 0.05 * dx, 0.05 * dz); q = marche(ctl, dx, dz, 2); assert.ok(Math.hypot(q.x, q.z) > 1, `coincé vers ${dx}, ${dz}`); }
});

test('barre d\'attelage sous 55 cm : elle ne compte pas pour le compresseur', () => {
  const g = new THREE.Group(); g.add(boite(2, 1, 1, 0, 1.2, 0), boite(1.2, 0.07, 0.1, 1.6, 0.485, 0)); g.updateMatrixWorld(true);
  assert.ok(Math.abs(new Solide().calcule(g, 0).local.max.x - 2.2) < 1e-6);
  assert.ok(Math.abs(new Solide().calcule(g, 0, g, 0.55).local.max.x - 1) < 1e-6);
});

test('chemin : tout droit quand la voie est libre, sinon autour, jamais dedans', () => {
  const foreuse = machine(4, 0);   // x 1 à 7, z -1 à 1
  assert.deepEqual(chemin([foreuse], V(8, -2), V(8, 2)), []);
  assert.deepEqual(chemin([], V(1, 0), V(9, 0)), []);
  for (const [P, Q] of [[V(8, 0), V(0.4, 0)], [V(4, -2), V(4, 2)], [V(7.5, -1.6), V(2, 1.6)]]) {
    const via = chemin([foreuse], P, Q); assert.ok(via.length > 0, 'il contourne');
    const l = ligneArrondie([P, ...via, Q]), p = new THREE.Vector3();
    assert.ok(l.pos(0, p).distanceTo(P) < 1e-9 && l.pos(l.L, p).distanceTo(Q) < 1e-9, 'du départ à l\'arrivée');
    for (let s = 0; s <= l.L; s += 0.02) { l.pos(s, p); assert.equal(foreuse.touche(p.x, p.z, 0.1), false, `dans la foreuse à (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`); }
  }
  // aucun passage (mur d'une paroi à l'autre) : pas de points, et ça ne bloque pas
  assert.deepEqual(chemin([machine(4, 0, 1, 12)], V(2, 0), V(6, 0)), []);
  // il ne se gêne pas lui-même
  const lui = groupe(0.2, 0); lui.position.set(8, 0, -2); lui.updateMatrixWorld(true);
  assert.deepEqual(chemin([new SolidePieton().personne(lui)], V(8, -2), V(8, 2), [lui]), []);
});

test('recul devant le rack : jusqu\'où il veut si c\'est libre, moins si quelqu\'un est juste derrière', () => {
  const rack = machine(4, 2.4, 2, 1), foreur = new SolidePieton().personne(groupe(4, 0.55)), P = V(4, 1.6), u = V(0, -1), lui = groupe(4, 1.6), moi = new SolidePieton().personne(lui);
  assert.equal(recul([rack, moi], P, u, 0.94, [lui]), 0.94);   // le rack devant lui et sa propre emprise ne le retiennent pas
  const d = recul([rack, moi, foreur], P, u, 0.94, [lui]); assert.ok(d >= 0.4 && d < 0.6, `recul ${d}`);
  assert.equal(foreur.touche(4, 1.6 - d, 0.28), false, 'il ne se tient plus dans le foreur');
  assert.equal(recul([foreur], V(4, 1.1), u, 0.94), 0.4, 'jamais moins de 40 cm'); foreur.actif = false; assert.equal(recul([foreur], P, u, 0.8), 0.8);
});

test('marche de l\'aide-foreur autour de la foreuse : pas de saut, arrivé à la bonne place, tourné comme demandé', () => {
  const foreuse = machine(4, 0), P = V(7.5, -1.6), Q = V(2, 1.6), T = trajet(P, Q, 0.3, 2.1, 0.7, false, chemin([foreuse], P, Q));
  let avant = null;
  for (let t = 0; t <= T.D + 1e-9; t += 0.02) {
    const o = T.en(t), p = o.pos.clone(); assert.ok(Number.isFinite(p.x + p.z + o.yaw));
    assert.equal(foreuse.touche(p.x, p.z, 0.1), false); if (avant) assert.ok(p.distanceTo(avant) < 0.03, 'pas de saut'); avant = p;
  }
  const f = T.en(T.D); assert.ok(f.pos.distanceTo(Q) < 1e-6); assert.ok(Math.abs(Math.atan2(Math.sin(f.yaw - 2.1), Math.cos(f.yaw - 2.1))) < 1e-6);
});
