// Essais du pilotage de la Cubex (js/pilotage.js) : ce que la console accepte, refuse, et les messages qui disent quoi faire.
// La machine est réduite à ses repères (mât, tête, tables, chenilles) : mêmes commandes et même logique que le jeu, sans les
// 2,5 millions de sommets du modèle.
//   node --test essais/pilotage.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('./carte-import.mjs', import.meta.url);
const THREE = await import('../vendor/three.module.min.js');
const { Pilotage } = await import('../js/pilotage.js');
const { premierDevissage, L_TIGE, TOURS, PAS, X_JOINT } = await import('../js/cycle.js');
const { MAST } = await import('../js/p3d/models/cubex-mri-5200/mast.js');
const { EXT_FORAGE, EXT_TRANSPORT } = await import('../js/p3d/models/cubex-mri-5200/general.js');
const { BASCULE_TRANSPORT } = await import('../js/p3d/anim/cubex-transport.js');

const G = (ref) => { const g = new THREE.Group(); if (ref) g.userData.partRef = ref; return g; };
const boite = (x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz)); m.position.set(x, y, z); return m; };

// la foreuse à 3,96 m de l'origine de son enveloppe, comme dans la galerie
function monte({ transport = false } = {}) {
  const scene = G(), env = G(), cubex = G(), mat14 = G('F14');
  scene.add(env); env.add(cubex); cubex.position.set(3.96, 0, 0);
  for (const s of [1, -1]) { const c = G('F05'); c.add(boite(-0.15, 0.31, 0.5 * s, 2.7, 0.62, 0.6)); cubex.add(c); }
  cubex.add(G('5'), mat14);
  const libre = () => { const g = G(); mat14.add(g); return g; };
  const tige = () => { const g = libre(); g.add(new THREE.Mesh()); return g; };
  const bas = tige(), haut = tige();
  const anim = { corps: { chariot: [{ p: libre(), base: new THREE.Vector3(MAST.carriageX, 0, 0) }], saver: libre(), fut: libre(), bascule: [], verins: [], haut: haut.children[0], bas } };
  // le mât debout a son axe X vers le haut ; l'extension le fait glisser le long de cet axe
  const repli = { mobiles: [mat14], poser: ({ bascule, extension }) => { mat14.rotation.set(0, 0, Math.PI / 2 + bascule); mat14.position.set(2.64, 0.15 + EXT_FORAGE - extension, 0); } };
  const aide = G(), foreur = G(), rackTiges = G(); rackTiges.userData = { prochain: 0, capacite: 4 };
  aide.position.set(12, 0, 0); foreur.position.set(3.8, 0, -2.2); scene.add(aide, foreur, rackTiges);
  const ch = { scene, cubex, aide, foreur, rackTiges, poseForeur() { }, etatInitial: new Map() };
  premierDevissage(ch, anim, { g: haut, mesh: haut.children[0], spin: 0 }, { g: bas, mesh: bas.children[0], spin: 0 }).poser(0, true);
  const p = new Pilotage(ch, { anim, repli, cubex, mat14 }); p.racine = env;
  ch.animCubex = { axe: () => { mat14.updateWorldMatrix(true, false); return mat14.localToWorld(new THREE.Vector3(X_JOINT, MAST.rodY, 0)); } };
  const dits = []; p.onAlarme = (t, g) => dits.push({ t, g });
  p.prendDepuis({ bascule: transport ? BASCULE_TRANSPORT : 0, extension: transport ? EXT_TRANSPORT : EXT_FORAGE, transport });
  assert.ok(p.demarre());
  return { p, ch, env, cubex, dits };
}
const joue = (p, s, dt = 0.05) => { for (let i = 0; i < Math.round(s / dt); i++) p.pas(dt); };
const tient = (p, mode, bouton, s) => { p.cmd.mode = mode; p.cmd.boutons.add(bouton); joue(p, s); p.cmd.boutons.delete(bouton); joue(p, 0.3); };
const dit = (dits, motif) => { const l = dits.splice(0); assert.ok(l.some(d => motif.test(d.t)), `message attendu ${motif} : ${l.map(d => d.t).join(' | ') || 'aucun'}`); };
const presque = (a, b, e, quoi) => assert.ok(Math.abs(a - b) <= e, `${quoi} : ${a} au lieu de ${b}`);

test('train de tiges dans le trou : pivot, glissière, extension et bascule ne bougent plus', () => {
  const { p, ch, dits } = monte(), axe = ch.animCubex.axe();
  for (const [bouton, champ] of [['pivot:haut', 'pivot'], ['pivot:bas', 'pivot'], ['glissiere:haut', 'glissiere'], ['glissiere:bas', 'glissiere'], ['extension:haut', 'extension'], ['bascule:bas', 'bascule']]) {
    const avant = p.s[champ]; tient(p, 'miseEnPlace', bouton, 2);
    assert.equal(p.s[champ], avant, bouton); dit(dits, /^Train de tiges dans le/);
  }
  assert.ok(ch.animCubex.axe().distanceTo(axe) < 1e-9, 'l\'axe du trou n\'a pas bougé');
});

test('extension du mât : elle s\'arrête quand le patin d\'un stinger touche le toit ou le sol', () => {
  const { p, dits } = monte({ transport: true });
  // stingers demandés mât couché : refusés, avec la raison
  tient(p, 'miseEnPlace', 'stingHaut:haut', 1); assert.equal(p.s.stingHaut, 0); dit(dits, /Mât couché : relevez-le/);
  tient(p, 'miseEnPlace', 'bascule:haut', 12); assert.equal(p.s.bascule, 0);
  tient(p, 'miseEnPlace', 'extension:bas', 3);
  const ext = p.s.extension; assert.ok(ext > EXT_TRANSPORT + 0.2 && ext < EXT_FORAGE - 0.1);
  // les deux stingers appuyés : l'extension ne bouge ni vers le haut ni vers le bas
  tient(p, 'miseEnPlace', 'stingHaut:haut', 14); tient(p, 'miseEnPlace', 'stingBas:bas', 9);
  assert.ok(p.s.stingHaut > 0.1); presque(p.s.stingHaut, p.courseToit(), 1e-9, 'patin du haut au toit');
  dits.length = 0;
  tient(p, 'miseEnPlace', 'extension:haut', 2); presque(p.s.extension, ext, 1e-9, 'vers le toit'); dit(dits, /Stinger haut appuyé au toit : rentrez-le/);
  presque(p.s.stingBas, p.jeuSol(), 1e-9, 'patin du bas au sol');
  tient(p, 'miseEnPlace', 'extension:bas', 2); presque(p.s.extension, ext, 1e-9, 'vers le sol'); dit(dits, /Stinger bas appuyé au sol : rentrez-le/);
  // stinger du haut rentré à moitié : le mât remonte, mais son patin n'entre jamais dans le roc
  tient(p, 'miseEnPlace', 'stingHaut:bas', 1); tient(p, 'miseEnPlace', 'stingBas:haut', 9);
  tient(p, 'miseEnPlace', 'extension:haut', 6);
  assert.ok(p.s.extension < ext - 0.05, 'le mât a remonté'); assert.ok(p.jeuToit() - p.s.stingHaut > -1e-9, 'patin au roc, pas dedans');
  // tout rentré : course complète
  tient(p, 'miseEnPlace', 'stingHaut:bas', 12); tient(p, 'miseEnPlace', 'extension:haut', 8); presque(p.s.extension, EXT_TRANSPORT, 1e-9, 'extension rentrée');
});
