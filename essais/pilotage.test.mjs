// Essais du pilotage de la Cubex (js/pilotage.js) : ce que la console accepte, refuse, et les messages qui disent quoi faire.
// La machine est réduite à ses repères (mât, tête, tables, chenilles) : mêmes commandes et même logique que le jeu, sans les
// 2,5 millions de sommets du modèle.
//   node --test essais/pilotage.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('./carte-import.mjs', import.meta.url);
const THREE = await import('../vendor/three.module.min.js');
const { Pilotage, FONCTIONS } = await import('../js/pilotage.js');
const { premierDevissage, L_TIGE, TOURS, PAS, X_JOINT, visseA } = await import('../js/cycle.js');
const { MAST } = await import('../js/p3d/models/cubex-mri-5200/mast.js');
const { EXT_FORAGE, EXT_TRANSPORT } = await import('../js/p3d/models/cubex-mri-5200/general.js');
const { BASCULE_TRANSPORT } = await import('../js/p3d/anim/cubex-transport.js');
const { Voie, empriseSol, coinsSol, ecartSol } = await import('../js/solides.js');
const { presDuMat } = await import('../js/amenagement.js');
const { visees } = await import('../js/console-echelle.js');
const { touchesJustes } = await import('./touches.mjs');

const G = (ref) => { const g = new THREE.Group(); if (ref) g.userData.partRef = ref; return g; };
const boite = (x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz)); m.position.set(x, y, z); return m; };

// la foreuse à 3,96 m de l'origine de son enveloppe, comme dans la galerie
function monte({ transport = false, places = 4 } = {}) {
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
  repli.poser({ bascule: 0, extension: EXT_FORAGE });   // le modèle est monté mât debout
  const aide = G(), foreur = G(), rackTiges = G(); rackTiges.userData = { prochain: 0, capacite: places };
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
// « Que faire ? » tel qu'écrit dans js/piloter.js, sans la page (la console demande un écran)
const { readFile } = await import('node:fs/promises');
const src = await readFile(new URL('../js/piloter.js', import.meta.url), 'utf8'), corps = src.slice(src.indexOf('function conseil()'), src.indexOf('// ---------- chaque image'));
const lue = Function('p', 'ch', 'f2', 'X_TABLE', 'TOURS', 'PAS', 'visseA', corps + '\nreturn conseil();');
const conseils = (p, ch) => touchesJustes(lue(p, ch, x => Math.abs(x).toFixed(2).replace('.', ','), X_JOINT, TOURS, PAS, visseA)), conseil = (p, ch) => conseils(p, ch)[0];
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

test('chenilles : la foreuse avance dans son axe et tourne autour du milieu de ses chenilles', () => {
  const { p, env, cubex } = monte({ transport: true });
  const milieu = () => { env.updateMatrixWorld(true); return cubex.localToWorld(p.milieu.clone()); };
  p.cmd.mode = 'chenilles';
  const m0 = milieu(); presque(m0.x, 3.81, 1e-9, 'milieu des chenilles');
  p.cmd.joyG = -1; p.cmd.joyD = 1; joue(p, 1);
  assert.ok(milieu().distanceTo(m0) < 1e-6, `pivot sur place : elle a glissé de ${milieu().distanceTo(m0).toFixed(2)} m`);
  presque(env.rotation.y, 0.6, 1e-6, 'angle');
  const av = new THREE.Vector3(1, 0, 0).applyQuaternion(env.quaternion), m1 = milieu();
  p.cmd.joyG = p.cmd.joyD = 1; joue(p, 1);
  presque(milieu().sub(m1).dot(av), 0.45, 1e-6, 'avance'); assert.ok(milieu().sub(m1).cross(av).length() < 1e-6, 'pas de glissement de côté');
});

test('chenilles : mât levé refusé ; arrêt net dès que le mouvement est coupé', () => {
  const { p, env } = monte(); p.cmd.mode = 'chenilles'; p.cmd.joyG = p.cmd.joyD = 1; joue(p, 1);
  assert.deepEqual(env.position.toArray(), [0, 0, 0]);
  const T = monte({ transport: true }), q = T.p; let fins = 0; q.onDeplace = fin => { if (fin) fins++; };
  for (const coupe of [() => { q.cmd.mode = 'forage'; }, () => q.arrete(), () => q.urgence(true), () => { q.cmd.joyG = q.cmd.joyD = 0; }]) {
    q.urgence(false); q.cmd.joyG = q.cmd.joyD = 0; q.demarre(); q.cmd.mode = 'chenilles'; q.cmd.joyG = q.cmd.joyD = 0.3; joue(q, 0.5); assert.equal(q.roule, true);
    const n = fins; coupe(); joue(q, 0.1);
    assert.equal(q.roule, false); assert.equal(fins, n + 1, 'fin du déplacement signalée une fois (collisions, ombres, sauvegarde)');
  }
});

test('chenilles : arrêt net devant un obstacle, rien ne disparaît, et la marche arrière reste libre', () => {
  const { p, env, cubex, ch, dits } = monte({ transport: true });
  cubex.add(boite(0, 1, 0, 5, 1.6, 1.8));                 // châssis : x de 1,46 à 6,46
  const compresseur = G(); compresseur.add(boite(0, 1, 0, 3, 2, 1.6)); compresseur.position.set(9, 0, 0.3); compresseur.rotation.y = 0.4; ch.scene.add(compresseur);
  ch.scene.updateMatrixWorld(true);
  const chassis = { ...empriseSol(cubex, env), bas: 0 }, C = empriseSol(compresseur);
  p.releveVoie = () => new Voie(env, [chassis], [{ nom: 'Compresseur', haut: C.haut, coins: coinsSol(C, compresseur.matrixWorld) }]);
  p.cmd.mode = 'chenilles'; p.cmd.joyG = p.cmd.joyD = 1; joue(p, 20);
  dit(dits, /Compresseur : la foreuse s'arrête/);
  const x = env.position.x, ecart = ecartSol(coinsSol(chassis, env.matrixWorld), coinsSol(C, compresseur.matrixWorld));
  assert.ok(x > 0.3, 'elle a roulé jusqu\'à lui'); assert.ok(ecart >= 0 && ecart < 0.03, `écart ${ecart}`);
  joue(p, 2); assert.equal(env.position.x, x, 'elle ne bouge plus'); assert.ok(compresseur.visible && cubex.visible);
  p.cmd.joyG = p.cmd.joyD = -1; joue(p, 1); presque(env.position.x, x - 0.45, 1e-6, 'marche arrière');
});

test('chenilles : le message dit le geste qui dégage selon le sens de la marche', () => {
  const { p, env, cubex, ch, dits } = monte({ transport: true });
  cubex.add(boite(0, 1, 0, 5, 1.6, 1.8)); ch.scene.updateMatrixWorld(true);
  const chassis = { ...empriseSol(cubex, env), bas: 0 }, carre = x => coinsSol({ x0: x - 0.3, x1: x + 0.3, z0: -0.3, z1: 0.3 }, new THREE.Matrix4());
  p.releveVoie = () => new Voie(env, [chassis], [{ nom: 'Tas', haut: 2, coins: carre(8), texte: 'Tas sur le passage. Reculez ou contournez.' }, { nom: 'Baril', haut: 2, coins: carre(0) }]);
  p.cmd.mode = 'chenilles';
  p.cmd.joyG = p.cmd.joyD = 1; joue(p, 20); dit(dits, /Tas sur le passage\. Reculez ou contournez/);
  p.cmd.joyG = p.cmd.joyD = -1; joue(p, 20); dit(dits, /Baril : la foreuse s'arrête\. Avancez/);
});

test('voie : le mât couché passe au-dessus de ce qui est bas, et on se dégage toujours d\'un obstacle déjà touché', () => {
  const R = G(), chassis = { x0: -2, x1: 2, z0: -1, z1: 1, bas: 0 }, mat = { x0: -2, x1: 5, z0: -0.5, z1: 0.5, bas: 1.8 };
  const carre = (x, z, r) => coinsSol({ x0: x - r, x1: x + r, z0: z - r, z1: z + r }, new THREE.Matrix4());
  const va = (v, x) => { R.position.x = x; return v.bute()?.nom || null; };
  let v = new Voie(R, [chassis, mat], [{ nom: 'bidon', haut: 0.4, coins: carre(6, 0, 0.2) }, { nom: 'aide', haut: 2, coins: carre(9, 0, 0.35) }]);
  assert.equal(va(v, 1), null); assert.equal(va(v, 3), null, 'le mât est au-dessus du bidon, pas le châssis');
  assert.equal(va(v, 3.9), 'bidon'); R.position.x = 0; v = new Voie(R, [chassis, mat], [{ nom: 'aide', haut: 2, coins: carre(9, 0, 0.35) }]);
  assert.equal(va(v, 3.5), null); assert.equal(va(v, 3.7), 'aide', 'jamais le mât au-dessus de quelqu\'un');
  // posée contre le bidon au départ : s'enfoncer est refusé, reculer est permis
  R.position.x = 0; v = new Voie(R, [chassis], [{ nom: 'bidon', haut: 0.4, coins: carre(2, 0, 0.2) }]);
  assert.equal(va(v, 0.05), 'bidon'); assert.equal(va(v, -0.05), null); assert.equal(va(v, -0.5), null); assert.equal(va(v, -0.1), 'bidon');
});

test('mât couché : il ne se relève pas au-dessus de quelqu\'un', () => {
  const { p, ch, dits } = monte({ transport: true }), axe = p.cubex.localToWorld(p.axe0.clone());
  for (const [x, z, refuse] of [[axe.x, axe.z + 0.5, true], [axe.x + 1, axe.z, true], [axe.x + 5, axe.z, false], [axe.x, axe.z + 1.6, false]]) {
    ch.aide.position.set(x, 0, z); const b = p.s.bascule; tient(p, 'miseEnPlace', 'bascule:haut', 0.5);
    assert.equal(p.s.bascule === b, refuse, `aide à ${x.toFixed(1)}, ${z.toFixed(1)}`);
    if (refuse) dit(dits, /L'aide-foreur est à moins de 1,5 m du mât/); else assert.deepEqual(dits.splice(0), []);
  }
});

test('règle du 1,5 m : le joueur à pied compte, et la distance part du mât comme en visite', () => {
  const { p, ch, dits } = monte(), axe = ch.animCubex.axe(); ch.mat = new THREE.Vector3(axe.x - 0.6, 0, axe.z);   // le mât, derrière le trou
  const place = (q, dx, dz) => (q.position || q).set(axe.x + dx, 0, axe.z + dz), moi = new THREE.Vector3(); let aPied = false; p.visiteur = () => (aPied ? moi : null);
  const loin = () => { place(ch.aide, 6, 0); place(ch.foreur, -3, 2.5); place(moi, 4, 0); }, bouge = () => { const t = p.s.tables, x = p.s.dx; tient(p, 'forage', 'slips:haut', 0.3); const b = Math.abs(p.s.tables - t) + Math.abs(p.s.dx - x) > 1e-3; tient(p, 'forage', 'slips:bas', 2); return b; };
  loin(); aPied = true; assert.ok(bouge(), 'tout le monde à sa place : la machine obéit'); assert.deepEqual(dits.splice(0), []);
  place(moi, 0, 0.5); assert.ok(!bouge()); dit(dits, /^Vous êtes à moins de 1,5 m du mât : commande refusée\. Reculez d'abord\.$/);
  aPied = false; assert.ok(bouge(), 'aux commandes (vue Opérateur), la caméra ne compte pas'); assert.deepEqual(dits.splice(0), []);
  // le foreur de la fiche D08 : 1,34 m du mât, 1,89 m du trou
  place(ch.foreur, -0.6 - 1.26, 0.45); assert.ok(!bouge()); dit(dits, /^Le foreur est à moins de 1,5 m du mât : commande refusée\. Déplacez-le/);
  // même réponse que les boutons de visite (presDuMat, main.js), partout autour du mât
  aPied = true; for (let x = -4; x <= 4; x += 0.23) for (let z = -3; z <= 3; z += 0.19) for (const q of [moi, ch.aide, ch.foreur]) { loin(); place(q, x, z); assert.equal(p.tropPres(), presDuMat(ch, ch.animCubex.axe(), moi), `${x.toFixed(2)}, ${z.toFixed(2)}`); }
});

test('mât à moitié relevé : la consigne ne le dit pas couché, et donne les deux suites (forer, rouler)', () => {
  const { p, ch, dits } = monte({ transport: true }), leve = (vers, sens) => { p.cmd.mode = 'miseEnPlace'; for (let i = 0; i < 4000 && (p.s.bascule - vers) * sens > 0; i++) { p.cmd.boutons.add(sens > 0 ? 'bascule:haut' : 'bascule:bas'); joue(p, 0.02, 0.02); } p.cmd.boutons.clear(); joue(p, 0.2); };
  // ce que la consigne dit du mât est ce que TRAM en dit, à chaque inclinaison, en montant puis en descendant
  for (const [d, sens] of [[88, 1], [80, 1], [45, 1], [5, 1], [45, -1], [89, -1]]) {
    leve(d * Math.PI / 180, sens); const [a, b] = conseils(p, ch); dits.length = 0;
    p.cmd.mode = 'chenilles'; p.cmd.joyG = p.cmd.joyD = 0.3; joue(p, 0.1); p.cmd.joyG = p.cmd.joyD = 0; joue(p, 0.2);
    if (d > 87) { assert.match(a, /^Mât couché\./, `${d}°`); assert.match(b, /mode TRAM.*câble 600 V : .*crochet de plastique, jamais avec les mains/, 'PRO-OP-ITH-004, point 5'); assert.deepEqual(dits, []); continue; }
    assert.match(a, /^Mât à moitié relevé\..*relevez le mât au complet pour forer/, `${d}°`); assert.match(b, /^Pour déplacer la foreuse : couchez-le d'abord sur le toit/); dit(dits, /^Mât levé : couchez le mât sur le toit/);
  }
});

test('mât à moitié relevé : la précision nomme « Mât coucher », la touche du mode demandé, au doigt comme à la souris', async () => {
  const { ConsoleIP67 } = await import('../js/console.js'), { p, ch } = monte({ transport: true }), { consigne, nomme } = ConsoleIP67.prototype;
  tient(p, 'miseEnPlace', 'bascule:haut', 4); const L = conseils(p, ch); assert.match(L[0], /^Mât à moitié relevé/);   // touchesJustes a déjà vérifié chaque touche nommée
  const lu = tactile => consigne.call({ tactile, nomme }, ...L).map(t => t.replace(/\u00a0/g, ' '));
  assert.match(lu(false)[1], /couchez-le d'abord sur le toit \(touche « Mât coucher », ou Maj\+4 au clavier\), puis mode TRAM/); assert.match(lu(true)[1], /couchez-le d'abord sur le toit \(touche « Mât coucher »\), puis mode TRAM/);
  assert.throws(() => touchesJustes(['Mode SET-UP : relevez le mât.', 'Couchez-le (touche « Avance rapide ↑ »).']), /n'existe pas en mode miseEnPlace/);
  // une touche du clavier après une virgule (« vers le bas, S) ») restait au doigt
  assert.throws(() => touchesJustes(['Appuyez sur la touche Q.', '']), /touche du clavier au doigt/); touchesJustes(['Le marteau fore. Gardez l\'avance (joystick gauche vers le bas, S).', '']);
});

test('slips : ils ne se ferment pas sur une tige qui tourne', () => {
  const { p, dits } = monte();
  p.cmd.mode = 'forage'; p.cmd.joyD = 0.5; joue(p, 1); dits.length = 0;
  p.cmd.boutons.add('slips:haut'); joue(p, 2); assert.equal(p.tenue, -1); assert.ok(p.s.tables >= 0.3); dit(dits, /tige qui tourne : arrêtez la rotation/);
  p.cmd.boutons.clear(); p.cmd.joyD = 0; joue(p, 2); p.cmd.boutons.add('slips:haut'); joue(p, 2);
  assert.equal(p.tenue, p.tiges.length - 1, 'rotation arrêtée, coche à la table : la tige du haut est prise');
});

test('bout de course : la tête le dit au lieu de s\'arrêter sans raison', () => {
  const { p, dits } = monte();
  p.cmd.mode = 'forage'; p.s.air = p.s.eau = true; p.cmd.pullDown = 1; p.cmd.joyD = 1; p.cmd.joyG = -1; joue(p, 40);
  assert.ok(p.s.profondeur > 0.2, 'elle a foré'); dit(dits, /Tête au bas de sa course.*Relâchez l'avance/);
  const f = p.s.fond; joue(p, 5); assert.ok(f - p.s.fond < 0.01, 'le trou ne s\'approfondit plus sans la tête');
  p.cmd.joyD = 0; p.cmd.joyG = 1; joue(p, 40); dit(dits, /Tête en haut de sa course/);
});

test('Hold Back retient : plus il est haut, moins vite la tête descend et moins elle appuie au fond ; la montée ne change pas', () => {
  const mesure = holdBack => {
    const A = monte().p; Object.assign(A.cmd, { mode: 'forage', holdBack, joyG: 1 }); joue(A, 2); const monteV = A.s.v;
    A.cmd.joyG = -1; joue(A, 1.5); const descendV = -A.s.v;
    const { p: B } = monte(); Object.assign(B.cmd, { mode: 'forage', holdBack, joyD: 0.6, joyG: -1 }); B.s.air = B.s.eau = true;
    const f = B.s.fond; joue(B, 8); return { monteV, descendV, fore: f - B.s.fond, appui: B.s.pAvance };
  };
  const [bas, milieu, haut] = [0, 0.4, 1].map(mesure);
  for (const [a, b] of [[bas, milieu], [milieu, haut]]) {
    assert.ok(b.descendV < a.descendV * 0.9, `descente ${a.descendV} puis ${b.descendV} m/s`); assert.ok(b.descendV > 0.02, 'elle descend encore');
    assert.ok(b.appui < a.appui - 5 && b.fore < a.fore * 0.9, `appui ${a.appui} puis ${b.appui} bar, ${a.fore} puis ${b.fore} m forés`);
    presque(b.monteV, a.monteV, 1e-3, 'montée');
  }
  // le train entièrement retenu : le marteau ne fore plus, et la console dit pourquoi
  const { p, dits } = monte(); Object.assign(p.cmd, { mode: 'forage', holdBack: 1, joyD: 0.6 }); p.s.air = p.s.eau = true;
  const f = p.s.fond; joue(p, 4); assert.equal(p.s.fond, f); dit(dits, /rien ne le pousse.*Montez Pull-Down ou baissez Hold Back/);
  p.cmd.holdBack = 0.4; joue(p, 4); assert.ok(p.s.fond < f - 0.01); assert.deepEqual(dits, []);
});

test('eau coupée en forant : la foreuse s\'arrête toute seule, l\'alarme et la consigne disent pourquoi', () => {
  const { p, ch, dits } = monte(), fore = () => Object.assign(p.cmd, { mode: 'forage', joyD: 0.6, joyG: -1 }), neutre = () => { p.cmd.joyD = p.cmd.joyG = 0; joue(p, 1); };
  p.s.air = p.s.eau = true; fore(); joue(p, 3); assert.ok(p.fore && p.s.profondeur > 0.01); assert.deepEqual(dits, []);
  p.cmd.boutons.add('eau:bas'); joue(p, 0.1); p.cmd.boutons.clear(); const f = p.s.fond; joue(p, 6);
  assert.equal(p.s.fond, f, 'plus un millimètre foré'); assert.equal(p.s.pompe, false); presque(p.s.w, 0, 1e-3, 'rotation');
  dit(dits, /^Forage sans eau : la foreuse s'arrête toute seule.*ouvrez l'eau.*redémarrez le groupe/); assert.equal(p.avancement().fautes, 1);
  assert.match(conseil(p, ch), /arrêtée toute seule : il n'y a pas d'eau\. Ouvrez l'eau.*redémarrez le groupe/);
  // redémarrée sans ouvrir l'eau : elle s'arrête encore et le redit
  neutre(); assert.ok(p.demarre()); fore(); joue(p, 2); assert.equal(p.s.fond, f); assert.equal(p.s.pompe, false); dit(dits, /^Forage sans eau/);
  neutre(); tient(p, 'forage', 'eau:haut', 0.2); assert.match(conseil(p, ch), /^Démarrez le groupe/);
  assert.ok(p.demarre()); fore(); joue(p, 3); assert.ok(p.fore && p.s.fond < f - 0.01, 'eau ouverte : elle fore'); assert.deepEqual(dits, []);
});

test('arrêt d\'urgence en forant : seul son message s\'affiche, et il fait chercher la cause ; rien ne pousse à rouvrir l\'air', () => {
  for (const tenu of [true, false]) {
    const { p, ch, dits } = monte(); Object.assign(p.cmd, { mode: 'forage', joyD: 0.6, joyG: -1 }); p.s.air = p.s.eau = true; joue(p, 3); assert.deepEqual(dits, []);
    p.urgence(true); if (!tenu) p.cmd.joyD = p.cmd.joyG = 0; joue(p, 6);
    assert.deepEqual(dits.splice(0).map(d => d.t), ['Arrêt d\'urgence : groupe arrêté, air fermé. Trouvez la cause avant de tirer le bouton.']); assert.deepEqual([...p.actives.keys()], ['estop']);
    assert.match(conseil(p, ch), /^Arrêt d'urgence enfoncé\. Trouvez d'abord la cause.*bouton rouge.*redémarrez le groupe/);
    // démarrer quand même : refusé, et dit à chaque appui
    for (let i = 0; i < 2; i++) { assert.equal(p.demarre(), false); dit(dits, /^Arrêt d'urgence enfoncé : trouvez d'abord la cause/); }
    p.cmd.joyD = p.cmd.joyG = 0; p.urgence(false); joue(p, 1); assert.deepEqual([...p.actives.keys()], []); assert.match(conseil(p, ch), /^Démarrez le groupe/); assert.ok(p.demarre());
    // air resté fermé, groupe en marche : là, le message sur l'air est utile
    p.cmd.joyG = -1; joue(p, 2); dit(dits, /^Marteau au fond, air coupé.*Ouvrez l'air/);
  }
});

test('arrêt d\'urgence à la console : un seul message, celui qui fait chercher la cause ; rien ne dit de redémarrer tout de suite', async () => {
  const { ConsoleIP67 } = await import('../js/console.js'), { p } = monte(), dits = []; p.onAlarme = t => dits.push(t);
  const con = { p, toast: t => dits.push(t), estop: { classList: { toggle() { } } } }, touche = () => { ConsoleIP67.prototype.urgence.call(con); joue(p, 1); return dits.splice(0); };
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(touche(), ['Arrêt d\'urgence : groupe arrêté, air fermé. Trouvez la cause avant de tirer le bouton.']); assert.ok(p.s.estop);
    const tire = touche(); assert.equal(tire.length, 1); assert.match(tire[0], /^Arrêt d'urgence tiré\. Le danger réglé, redémarrez le groupe/); assert.ok(!p.s.estop);
  }
});

test('rotation inverse gardée après la casse : la consigne et l\'aide-foreur parlent du saver sub, et la suivre jusqu\'au bout suffit', () => {
  // tige du haut dévissée de celle du dessous, posée dans la table, joint du saver sub encore serré
  const { p, ch, dits } = monte(), top = p.tiges.length - 1; for (let i = top - 1; i >= 0; i--) p.tiges[i].x = X_JOINT - L_TIGE * (top - i);
  p.joints[top - 1].e = 0; p.tenue = top - 1; p.s.tables = 0; p.s.dx = p.dxDe(p.haut(top - 1) + TOURS * PAS + L_TIGE, TOURS); p.cmd.mode = 'forage'; joue(p, 0.2);
  assert.match(conseil(p, ch), /^Tige posée dans la table\. Rotation inverse/);
  p.cmd.joyD = -1; joue(p, 10); p.cmd.joyD = 0; joue(p, 1); assert.equal(p.saver.e, 0);
  assert.equal(dits.filter(d => /^Le joint du saver sub est cassé : relâchez la rotation/.test(d.t)).length, 1); assert.equal(p.avancement().fautes, 1);
  assert.match(p.envoieAide(), /^Le saver sub n'est vissé à aucune tige : descendez la tête.*rotation avant/);
  // tête remontée par réflexe : on la fait redescendre ; posée, la rotation avant tenue d'un trait revisse tout
  p.cmd.joyG = 1; joue(p, 2); p.cmd.joyG = 0; joue(p, 0.5); assert.match(conseil(p, ch), /^Saver sub dévissé au complet\. Redescendez la tête sur la tige/);
  p.cmd.joyG = -1; joue(p, 4); p.cmd.joyG = 0; joue(p, 0.5); assert.match(conseil(p, ch), /^Tête posée sur la tige\. Rotation avant/);
  const x = p.tiges[top].x; p.cmd.joyD = 1; joue(p, 3); assert.match(conseil(p, ch), /^Continuez la rotation avant/); presque(p.tiges[top].x, x, 1e-3, 'la tige reste dans la table');
  joue(p, 6); p.cmd.joyD = 0; joue(p, 1); assert.equal(p.saver.e, TOURS); assert.match(conseil(p, ch), /^Tige posée dans la table\. Rotation inverse/);
  p.cmd.joyD = -1; joue(p, 0.7); p.cmd.joyD = 0; joue(p, 1); assert.match(conseil(p, ch), /^Joint du saver cassé\. Relevez la tête/); p.cmd.joyG = 0.5; joue(p, 3); p.cmd.joyG = 0; joue(p, 1);
  assert.equal(p.aidePeut(), null); assert.match(conseil(p, ch), /Faites signe à l'aide-foreur/);
});

test('train échappé hors de portée de la tête : le pilotage le sait', () => {
  const { p, dits } = monte(); assert.equal(p.perdu(), false);
  // la tige du haut est sortie (rangée au rack), la suivante tenue par les slips, saver sub libre
  p.tiges.pop(); p.joints.pop(); p.saver = { e: 0, casse: false };
  const n = p.tiges.length; for (let i = 0; i < n; i++) p.tiges[i].x = X_JOINT - (n - i) * L_TIGE;
  p.tenue = n - 1; p.s.tables = 0; p.s.dx = 0.6; p.cmd.mode = 'forage'; joue(p, 0.1); assert.equal(p.perdu(), false);
  tient(p, 'forage', 'slips:bas', 1.5);
  dit(dits, /Train échappé/); assert.equal(p.perdu(), true);
});

test('pendant que la foreuse fore : aucune tige ne s\'ajoute, et l\'aide-foreur ne vient pas au mât', () => {
  const { p } = monte(), n = p.tiges.length, rack = p.ch.rackTiges.userData, fond = p.s.fond;
  // le train en rotation, l'avance vers le bas, l'air et l'eau : l'aide reste à sa place, à chaque instant
  Object.assign(p.cmd, { mode: 'forage', joyD: 0.6, joyG: -1 }); p.cmd.boutons.add('air:haut'); p.cmd.boutons.add('eau:haut');
  for (let i = 0; i < 40; i++) { joue(p, 0.25); assert.ok(p.fore, 'le marteau fore'); assert.ok(p.envoieAide(), `refus attendu à ${i / 4} s`); }
  assert.ok(p.s.fond < fond - 0.03, 'le trou s\'est approfondi');
  assert.equal(p.aideM, null); assert.equal(p.tiges.length, n); assert.equal(rack.prochain, 0);
});

// tige du haut dévissée de celle du dessous, joint du saver sub cassé, coche sortie de la table : l'aide peut y aller
const pretePourAide = p => {
  const top = p.tiges.length - 1; for (let i = top - 1; i >= 0; i--) p.tiges[i].x = X_JOINT - L_TIGE * (top - i);
  p.joints[top - 1].e = 0; p.saver = { e: TOURS - 0.5, casse: true }; p.tenue = top - 1; p.s.tables = 0;
  p.s.dx = p.dxDe(p.haut(top - 1) + TOURS * PAS + 0.12 + L_TIGE, p.saver.e); p.cmd.mode = 'forage'; joue(p, 0.2);
};

test('air, eau ou pompe à eau ouverts : l\'aide-foreur n\'est pas envoyé, et la consigne demande d\'abord de les fermer', () => {
  const { p, ch } = monte(); pretePourAide(p);
  assert.equal(p.aidePeut(), null); assert.match(conseil(p, ch), /^Tige dégagée.*Faites signe à l'aide-foreur/);
  for (const [id, bouton, nom] of [['air', /^Fermez l'air du marteau.*colonne 1 en bas/, 'l\'air'], ['eau', /^Fermez l'eau.*colonne 2 en bas/, 'l\'eau'], ['pompeEau', /^Arrêtez la pompe à eau.*colonne 3 en bas/, 'la pompe à eau']]) {
    tient(p, 'forage', id + ':haut', 0.2); assert.equal(p.s[id], true);
    assert.match(p.envoieAide() || '', new RegExp(`^Fermez d'abord ${nom} `)); assert.equal(p.aideM, null);
    assert.match(conseil(p, ch), bouton);
    tient(p, 'forage', id + ':bas', 0.2); assert.equal(p.s[id], false); assert.equal(p.aidePeut(), null);
  }
  // dès que les slips tiennent le train, avant le premier joint ; jamais en pleine foration
  const N = monte(); N.p.cmd.mode = 'forage'; N.p.s.air = true; joue(N.p, 0.2); assert.doesNotMatch(conseil(N.p, N.ch), /Fermez l'air/);
  tient(N.p, 'forage', 'slips:haut', 2); assert.ok(N.p.tenue >= 0); assert.match(conseil(N.p, N.ch), /^Fermez l'air du marteau/);
});

test('rack rangé contre le foreur ou la paroi : l\'aide-foreur n\'y va pas ranger la tige, la consigne dit quoi déplacer', async () => {
  const { SolidePieton } = await import('../js/solides.js'), { p, ch } = monte(), R = ch.rackTiges, f = new SolidePieton().personne(ch.foreur); pretePourAide(p);
  R.userData.emplacement = i => ({ position: new THREE.Vector3(-0.7 + i * 0.093, 0.012, -0.6), rotation: new THREE.Euler() }); ch.obstacles = () => { f.suit(); return [f]; };
  const pose = (x, z) => { R.position.set(x, 0, z); ch.scene.updateMatrixWorld(true); };
  pose(9.5, 2.6); assert.equal(p.aidePeut(), null); assert.match(conseil(p, ch), /^Tige dégagée.*Faites signe/);
  const { x, z } = ch.foreur.position;   // la place de l'aide : 33 cm devant la tige à ranger
  for (const [ou, quoi] of [[() => pose(x + 0.7, z + 0.93), /^Pas de place devant le rack pour l'aide-foreur : le foreur y est\. Déplacez ou tournez le rack\./], [() => pose(9.5, -2), /: la paroi est trop près\./]]) {
    ou(); assert.match(p.envoieAide() || 'accepté', quoi); assert.equal(p.aideM, null); assert.match(conseil(p, ch), quoi); assert.match(conseils(p, ch)[1], /« Aménager la place de travail »\. La foreuse garde son état\.$/);
  }
  pose(9.5, 2.6); assert.equal(p.aidePeut(), null);
});

test('aide-foreur au mât : Air ON, Eau ON et Pompe à eau ON sont refusés ; fermer et l\'arrêt d\'urgence restent permis', () => {
  const { p, dits } = monte(); pretePourAide(p); dits.length = 0;
  const M = { DUREE: 1000, ETAPES: [{ t: 0 }], poser() { }, fin: { dx: p.s.dx, ang: 0 } };
  for (const id of ['air', 'eau', 'pompeEau']) {
    p.aideM = { M, t: 0, tige: p.tiges.at(-1) }; tient(p, 'forage', id + ':haut', 0.2); assert.equal(p.s[id], false, id); dit(dits, /^Aide-foreur au mât : commande refusée/);
    p.s[id] = true; tient(p, 'forage', id + ':bas', 0.2); assert.equal(p.s[id], false, id + ' OFF'); assert.deepEqual(dits, []);
    p.aideM = null; joue(p, 0.1);
  }
  p.aideM = { M, t: 0, tige: p.tiges.at(-1) }; p.s.air = true; p.urgence(true); assert.equal(p.s.air, false);
});

test('slips : dès que la consigne dit de les fermer, ils ferment (chaque millimètre de 40 sous la table à 40 au-dessus)', () => {
  // train d'une longueur de tige plus haut, joint du saver sub cassé : la coche de la tige suivante arrive à la table
  const { p, ch, dits } = monte(), k = p.tiges.length - 2; p.cmd.mode = 'forage'; p.saver.casse = true; p.saver.serre = false; let demandes = 0;
  for (let mm = -40; mm <= 40; mm++) {
    p.tenue = -1; p.s.tables = 1; p.s.v = p.s.w = 0;
    p.s.dx = p.dxDe(X_JOINT + mm / 1000 + L_TIGE, p.saver.e); joue(p, 0.1); dits.length = 0; presque(p.haut(k), X_JOINT + mm / 1000, 1e-6, 'coche');
    const dit = /: fermez les slips/.test(conseil(p, ch)); if (dit) demandes++;
    if (Math.abs(mm) !== 35) assert.equal(dit, Math.abs(mm) < 35, `consigne à ${mm} mm`);   // à 35 pile, l'arrondi décide
    p.cmd.boutons.add('slips:haut'); joue(p, 1.6); p.cmd.boutons.clear(); joue(p, 0.1);
    assert.equal(p.tenue === k, dit, `${mm} mm : slips ${p.tenue === k ? 'fermés' : 'refusés'} (${dits.map(d => d.t).join(' | ')})`);
  }
  assert.ok(demandes >= 69);
});

test('joint du saver sub : un coup trop bref ne fait pas revisser, la consigne garde la rotation inverse jusqu\'à la casse', () => {
  const { p, ch } = monte(); tient(p, 'forage', 'slips:haut', 2); assert.match(conseil(p, ch), /^Slips fermés sur la coche\. Rotation inverse/);
  const coup = s => { p.cmd.joyD = -1; joue(p, s); p.cmd.joyD = 0; joue(p, 1); };
  coup(0.1); assert.ok(!p.saver.casse && p.saver.e < TOURS - 0.05, `entamé : ${p.saver.e.toFixed(2)} tours`);
  assert.match(conseil(p, ch), /pas encore cassé\. Gardez la rotation inverse/);
  for (let i = 0; i < 10 && !p.saver.casse; i++) { assert.match(conseil(p, ch), /rotation inverse/); coup(0.1); }
  assert.ok(p.saver.casse); assert.match(conseil(p, ch), /^Joint du saver sub cassé/);
  // en revissant après une tige rangée, la consigne reste « rotation avant » jusqu'au bout
  p.saver = { e: TOURS - 0.2, casse: false, serre: false }; assert.match(conseil(p, ch), /^Continuez la rotation avant/);
});

test('train perdu : le jeu dit pourquoi et ramène juste avant l\'erreur ; train posé au fond : la consigne se suit jusqu\'au bout', () => {
  const N = monte(), { p, ch, dits } = N;
  const tenu = () => { p.tiges.pop(); p.joints.pop(); p.saver = { e: 0, casse: false }; const n = p.tiges.length; for (let i = 0; i < n; i++) p.tiges[i].x = X_JOINT - (n - i) * L_TIGE; p.tenue = n - 1; p.s.tables = 0; p.s.dx = 0.6; p.cmd.mode = 'forage'; joue(p, 0.1); };
  tenu(); const x = p.tiges.map(t => t.x), n = p.tiges.length; dits.length = 0;
  tient(p, 'forage', 'slips:bas', 1.5); assert.equal(p.perdu(), true); dit(dits, /Train échappé.*slips ne doivent s'ouvrir que si le train pend à la tête/);
  assert.match(conseil(p, ch), /^Train perdu.*« Reprendre avant l'erreur »/);
  assert.equal(p.reprendAvant(), true); assert.equal(p.perdu(), false); assert.equal(p.tenue, n - 1); assert.deepEqual(p.tiges.map(t => t.x), x); assert.equal(p.s.tables, 0);
  assert.match(conseil(p, ch), /^Descendez la tête sur la tige prise dans les slips/); assert.equal(p.reprendAvant(), false, 'une seule fois');
  tient(p, 'forage', 'slips:bas', 1.5); dit(dits, /Train échappé/); assert.equal(p.reprendAvant(), true, 'l\'alarme et la reprise reviennent à la faute suivante');
  // 20 cm de chute (tige du haut encore à portée de la tête) : ni les slips ni la tête ne peuvent la reprendre, même offre
  p.s.fond = p.tiges[0].x - 0.2; tient(p, 'forage', 'slips:bas', 1.5); assert.equal(p.perdu(), false); assert.match(conseil(p, ch), /^Train échappé.*« Reprendre avant l'erreur »/); p.reprendAvant();
  // trou à fond sous le train : slips ouverts, rien ne tombe ; on les referme et la consigne se suit jusqu'au saver sub vissé
  p.s.fond = p.tiges[0].x; tient(p, 'forage', 'slips:bas', 1.5); assert.match(conseil(p, ch), /^Rien ne retient le train : fermez les slips/); tient(p, 'forage', 'slips:haut', 1.5); assert.equal(p.tenue, n - 1);
  for (let i = 0; i < 400 && !(p.saver.e >= TOURS - 0.05); i++) {
    const c = conseil(p, ch); if (/^Descendez la tête/.test(c)) p.cmd.joyG = -1; else if (/otation avant/.test(c)) { p.cmd.joyG = 0; p.cmd.joyD = 1; } else assert.fail('consigne sans issue : ' + c);
    joue(p, 0.2);
  }
  assert.ok(p.saver.e >= TOURS - 0.05, 'vissé');
});

test('rotation : « serré à fond » et « le joint est cassé » se disent une fois par essai, puis s\'effacent', () => {
  const { p, dits } = monte(), tourne = (sens, fini) => { p.cmd.joyD = sens; for (let i = 0; i < 400 && !fini(); i++) p.pas(0.05); p.cmd.joyD = 0; joue(p, 2); return dits.splice(0).map(d => d.t); };
  tient(p, 'forage', 'slips:haut', 1.6); dits.length = 0;
  let n = 0; const deuxSecondes = () => ++n > 40;
  assert.deepEqual(tourne(1, deuxSecondes).map(t => t.slice(0, 19)), ['Joint serré à fond ']); assert.equal(p.alarmes.length, 1, 'le journal garde les autres alarmes');
  for (let k = 0; k < 2; k++) {
    assert.equal(tourne(-1, () => p.saver.e < 4.5).filter(t => /^Le joint du saver sub est cassé : relâchez la rotation/.test(t)).length, 1, `essai ${k + 1}`);
    assert.equal(p.actives.size, 0, 'rotation relâchée : plus rien à l\'écran');
    tourne(1, () => p.saver.serre);
  }
});

test('bilan du pilotage : le but, les gestes réussis et les fautes, avec le bon geste et la règle quand le jeu la cite', () => {
  const { p, ch } = monte();
  assert.deepEqual(p.avancement(), { mat: false, sur: 3, fait: 0, atteint: false, fautes: 0 }); assert.deepEqual(p.bilan().gestes, []);
  // deux fautes : les slips à côté de la coche (deux fois), une commande pendant que l'aide-foreur tient la tige
  p.cmd.mode = 'forage'; p.cmd.joyG = 1; joue(p, 1); p.cmd.joyG = 0; joue(p, 1);
  for (let i = 0; i < 2; i++) { tient(p, 'forage', 'slips:haut', 1.6); tient(p, 'forage', 'slips:bas', 1.6); }
  p.cmd.joyG = -1; joue(p, 1); p.cmd.joyG = 0; joue(p, 1);
  pretePourAide(p); p.aideM = { M: { DUREE: 2, ETAPES: [{ t: 0 }], poser() { }, fin: { dx: p.s.dx, ang: 0 } }, t: 0, tige: p.tiges.at(-1) };
  p.cmd.joyG = 0.5; joue(p, 0.5); p.cmd.joyG = 0; joue(p, 2); assert.equal(p.aideM, null);
  let b = p.bilan();
  assert.equal(b.fait, 1); assert.equal(b.atteint, false); assert.ok(b.gestes.includes('Une tige sortie et rangée au rack'), b.gestes.join(' | '));
  assert.deepEqual(b.liste.map(f => [f.titre, f.n, f.regle]), [['Slips fermés à côté de la coche', 2, undefined], ['Commande touchée pendant que l\'aide-foreur manipulait la tige', 1, 'PRO-OP-ITH-001, encadré du début']]);
  assert.deepEqual(b.regles, ['PRO-OP-ITH-001, encadré du début']); assert.equal(b.fautes, 3);
  for (let i = 0; i < 2; i++) p.evenement('rangee');
  b = p.bilan(); assert.equal(b.atteint, true); assert.ok(b.gestes.includes('3 tiges sorties et rangées au rack'));
  // rack presque plein : le but reste possible
  const peu = monte({ places: 2 }); assert.equal(peu.p.avancement().sur, 2); assert.ok(ch);
  // mât couché : relever le mât, puis poser le pied au sol
  const T = monte({ transport: true }); assert.equal(T.p.avancement().sur, 2);
  tient(T.p, 'miseEnPlace', 'bascule:haut', 12); assert.equal(T.p.avancement().fait, 1); assert.match(conseil(T.p, T.ch), /descendez l'extension/);
  tient(T.p, 'miseEnPlace', 'extension:bas', 14); assert.deepEqual(T.p.avancement(), { mat: true, sur: 2, fait: 2, atteint: true, fautes: 0 }); assert.match(conseil(T.p, T.ch), /Mât prêt/);
  assert.deepEqual(T.p.bilan().gestes, ['Mât relevé', 'Pied du mât posé au sol']);
});

test('départ « Train dans le trou » : la première ouverture de l\'air dit, une seule fois, qu\'il est fourni ici', () => {
  const { p } = monte(), vus = []; p.onEvenement = e => vus.push(e);
  for (let i = 0; i < 3; i++) { tient(p, 'forage', 'air:haut', 1); assert.ok(p.s.air); tient(p, 'forage', 'air:bas', 1); }
  assert.deepEqual(vus, ['air']); assert.equal(p.partie.gestes.air, undefined, 'ouvrir l\'air n\'est pas un geste : le bilan déjà lu ne revient pas');
  assert.match(src, /\n    air: 'Air ouvert\. Ici, l\\'air haute pression est fourni\. Le R-55 et le surcompresseur se démarrent dans « Simuler les équipements »\.',\n/);
});

test('js/piloter.js se charge (une erreur d\'écriture n\'y était vue par aucun essai)', async () => {
  assert.equal(typeof (await import('../js/piloter.js')).installePilotage, 'function');
});

// ---------- quelqu'un qui ne sait rien : il lit la consigne et touche ce qu'elle cercle, jusqu'à ce qu'elle change ----------
const lache = p => { p.cmd.joyG = p.cmd.joyD = 0; p.cmd.boutons.clear(); }, fautes = p => [...p.partie.fautes].map(([f, n]) => `${n} × ${f.titre}`);
// l'aide-foreur sans sa marche (elle demande tout le chantier) : mêmes refus, même effet
const aideVite = (p, ch) => { p.envoieAide = () => { const r = p.aidePeut(); if (r) return r; p.aideM = { tige: p.tiges.at(-1), t: 0, M: { DUREE: 2, ETAPES: [{ t: 0, titre: 'L\'aide', texte: '' }, { t: 1, titre: 'L\'aide', texte: '' }], poser() { }, fin: { dx: p.s.dx, ang: p.s.ang } } }; ch.rackTiges.userData.prochain++; p.evenement('aide'); return null; }; };
function suit(p, ch, { arret, avant, max = 400 } = {}) {
  let t = 0, der = '', depuis = 0; const av = s => { joue(p, s); t += s; };
  for (; t < max;) {
    if (arret?.()) return 'fini';
    const a = conseil(p, ch), n = a.replace(/\d+,\d+/g, 'X'); if (n !== der) { der = n; depuis = t; if (avant?.(n)) { lache(p); av(0.1); der = ''; continue; } } else if (t - depuis > 100) return `bloqué : ${a}`;
    if (/^Train (échappé|perdu)/.test(a)) { if (!p.avant || !p.reprendAvant()) return `sans retour : ${a}`; av(0.1); continue; }
    p.cmd.boutons.clear(); let geste = /aide-foreur travaille/.test(a);
    for (const v of visees(a, p.cmd.mode)) {
      const [k, i, r] = v.split(':'); geste = true;
      if (k === 'mode') p.cmd.mode = i; else if (k === '8') { lache(p); av(0.5); p.demarre(); } else if (k === 'estop') p.urgence(false);
      else if (k === '12') p.cmd.boutons.add(FONCTIONS[p.cmd.mode][+i].id + (+r ? ':bas' : ':haut')); else if (k === 'joyD') p.cmd.joyD = i * 0.8;
      else if (k === 'joyG') p.cmd.joyG = i * (/ 0,[0-2]\d m/.test(a) ? 0.25 : 1);
    }
    if (/au neutre/.test(a)) { lache(p); geste = true; }
    if (/Faites signe/.test(a)) { lache(p); av(0.5); p.envoieAide(); geste = true; }
    if (!geste) return `sans geste : ${a}`;
    av(0.05); const b = conseil(p, ch); if (b !== a && visees(b, p.cmd.mode).join() !== visees(a, p.cmd.mode).join()) lache(p);   // même geste demandé : il ne lâche pas
  }
  return `trop long : ${conseil(p, ch)}`;
}

test('slips ouverts, la tige dévissée pendue seule à la tête : le train est dit échappé, et le bouton le reprend', () => {
  const { p, ch, dits } = monte(); assert.equal(suit(p, ch, { arret: () => p.aidePeut() === null }), 'fini'); dits.length = 0;
  tient(p, 'forage', 'slips:bas', 2); dit(dits, /^Train échappé : 1,52 m de chute/);
  assert.match(conseil(p, ch), /^Train échappé dans le trou.*« Reprendre avant l'erreur »/, 'et non « Train suspendu à la tête »');
  assert.ok(p.avant && p.echappe(), 'le bouton jaune s\'affiche (perdu, js/piloter.js)'); assert.ok(p.reprendAvant()); joue(p, 0.5);
  assert.equal(p.aidePeut(), null, 'retour juste avant l\'erreur'); assert.match(conseil(p, ch), /^Tige dégagée/);
});

test('rotation gardée d\'un joint à l\'autre, ou renversée sans arrêt : rien ne tourne à vide sans que la consigne le dise', () => {
  const { p, ch } = monte(); p.cmd.joyG = 1; joue(p, 3); lache(p); joue(p, 0.5);   // il monte tout de suite, sans casser le saver sub
  assert.equal(suit(p, ch, { arret: () => /^Rotation inverse/.test(conseil(p, ch)) }), 'fini');
  p.cmd.joyD = -0.8; joue(p, 12); assert.ok(!p.saver.casse); assert.match(conseil(p, ch), /^Joint tige sur tige dévissé\. Mettez la rotation au neutre/);
  lache(p); joue(p, 1); assert.match(conseil(p, ch), /^Tige posée dans la table\. Rotation inverse/); p.cmd.joyD = -0.8; joue(p, 2); assert.ok(p.saver.casse);
  joue(p, 12); assert.equal(p.saver.e, 0); p.cmd.joyD = 0.8; joue(p, 12); assert.ok(p.saver.e > 6.9, `d'un sens à l'autre sans arrêt, le saver sub se revisse : ${p.saver.e} tours`);
});

test('une fausse manœuvre à n\'importe quelle consigne : la consigne ramène au bout, et la suivre ne coûte aucune faute', () => {
  const tenu = (b, s) => p => { p.cmd.mode = 'forage'; p.cmd.boutons.add(b); joue(p, s); }, joy = (g, d, s) => p => { p.cmd.joyG = g; p.cmd.joyD = d; joue(p, s); };
  const FAUX = { 'rotation inverse 10 s': joy(0, -1, 10), 'rotation avant 5 s': joy(0, 1, 5), 'monte 4 s': joy(1, 0, 4), 'descend 4 s': joy(-1, 0, 4), 'monte en tournant': joy(0.6, -0.8, 6), 'avance rapide': tenu('rapide:haut', 2), 'recul rapide': tenu('rapide:bas', 2),
    'ferme les slips': tenu('slips:haut', 2), 'ouvre les slips': tenu('slips:bas', 2), 'ouvre l\'air': tenu('air:haut', 1), 'arrêt d\'urgence': p => { p.urgence(true); joue(p, 1); }, 'chenilles': p => { p.cmd.mode = 'chenilles'; joy(1, 1, 1)(p); }, 'mât': p => { p.cmd.mode = 'miseEnPlace'; p.cmd.boutons.add('bascule:bas'); joue(p, 1); } };
  // un tour complet : une tige sortie et rangée, le saver sub revissé sur la suivante
  const partie = (ou, faux) => {
    const { p, ch } = monte(), vues = []; aideVite(p, ch); let fait = !faux, avant = [];
    const fin = suit(p, ch, { arret: () => p.partie.gestes.rangee && !p.aideM && p.saver.e >= TOURS, avant: c => { vues.push(c); if (fait || c !== ou) return false; fait = true; faux(p); avant = fautes(p); return true; } });
    assert.equal(fin, 'fini', `${ou} + ${faux}`); assert.deepEqual(fautes(p), avant, `faute comptée en suivant la consigne, après : ${ou} + ${faux}`); return [...new Set(vues)];
  };
  const vues = partie(); assert.ok(vues.length >= 12, `${vues.length} consignes`);
  for (const ou of vues) for (const f of Object.values(FAUX)) partie(ou, f);
});

test('ne pas suivre une consigne de sécurité se dit et se compte : air ouvert au joint, joint pas serré, slips ouverts sans rien qui tient', () => {
  const compte = (dits, motif) => dits.filter(d => motif.test(d.t)).length, joint = /^Joint cassé, air ou eau ouverts : relâchez la rotation, puis fermez /, serre = /^Un joint n'est pas serré à fond : ne forez pas/, tiensRien = /^Slips ouverts : plus rien ne tient le train/;
  const tourne = (p, sens, fini, s = 30) => { p.cmd.mode = 'forage'; p.cmd.joyD = sens; for (let i = 0; i < s * 20 && !fini(); i++) p.pas(0.05); assert.ok(fini()); lache(p); joue(p, 1); };
  // 1) le joint casse avec l'air, l'eau et la pompe ouverts : un message par joint, il reste à l'écran tant que rien n'est fermé
  { const { p, dits } = monte(); for (const b of ['air:haut', 'eau:haut', 'pompeEau:haut', 'slips:haut']) tient(p, 'forage', b, 1.6); dits.length = 0;
    tourne(p, -1, () => p.saver.casse); assert.equal(compte(dits, joint), 1); dit(dits, /puis fermez l'air, l'eau et la pompe à eau\.$/); assert.deepEqual(fautes(p), ['1 × Joint cassé avec l\'air ou l\'eau ouverts']);
    assert.ok(p.actives.has('fuitesaver')); tient(p, 'forage', 'air:bas', 0.2); tient(p, 'forage', 'eau:bas', 0.2); assert.ok(p.actives.has('fuitesaver'), 'la pompe marche encore'); tient(p, 'forage', 'pompeEau:bas', 0.2); assert.ok(!p.actives.has('fuitesaver'));
    // fermés d'abord, comme la consigne le demande : rien à redire, à ce joint comme au suivant
    tourne(p, 1, () => p.saver.serre); dits.length = 0; tourne(p, -1, () => p.saver.casse); assert.equal(compte(dits, joint), 0); assert.equal(p.bilan().fautes, 1); assert.match(p.bilan().liste[0].geste, /^Fermez l'air, l'eau et la pompe à eau avant/); }
  // 2) forer, le saver sub cassé : le message, la faute, et ces mètres ne sont pas un geste réussi ; ceux d'avant et d'après, oui
  { const { p, dits } = monte(), fore = s => { p.cmd.joyD = 1; p.cmd.joyG = -1; joue(p, s); lache(p); joue(p, 1); }; for (const b of ['air:haut', 'eau:haut']) tient(p, 'forage', b, 0.2);
    p.cmd.joyG = 1; joue(p, 0.6); lache(p); joue(p, 0.5); fore(20); const bon = p.s.profondeur; assert.ok(bon > 0.05); assert.equal(p.bilan().fautes, 0); assert.ok(p.bilan().gestes.includes(`${bon.toFixed(2).replace('.', ',')} m forés`));
    p.saver.e = 4; p.saver.casse = true; dits.length = 0; fore(20); assert.ok(p.s.profondeur > bon + 0.05, 'la machine fore quand même'); assert.equal(compte(dits, serre), 1, 'un message par essai, pas un par image');
    assert.deepEqual(fautes(p), ['1 × Foration avec un joint pas serré']); assert.ok(Math.abs(p.bienFore() - bon) < 1e-9); assert.ok(p.bilan().gestes.includes(`${bon.toFixed(2).replace('.', ',')} m forés`)); assert.ok(!p.actives.has('visse'));
    p.saver.e = TOURS; fore(20); assert.ok(p.bienFore() > bon + 0.05); assert.equal(p.bilan().fautes, 1); }
  // 3) tête dévissée au complet, train posé au fond : ouvrir les slips ne fait rien tomber, mais plus rien ne le tient
  { const { p, ch, dits } = monte(); tient(p, 'forage', 'slips:haut', 1.6); tourne(p, -1, () => p.saver.e === 0); dits.length = 0;
    tient(p, 'forage', 'slips:bas', 1.6); assert.equal(compte(dits, tiensRien), 1); assert.equal(compte(dits, /^Train échappé/), 0); assert.deepEqual(fautes(p).filter(f => /Slips/.test(f)), ['1 × Slips ouverts sur un train que rien ne tient']);
    assert.match(conseil(p, ch), /^Rien ne retient le train : fermez les slips/); assert.ok(p.actives.has('lache')); tient(p, 'forage', 'slips:haut', 1.6); assert.ok(!p.actives.has('lache'), 'les slips le tiennent de nouveau');
    // s'il tombe, « Train échappé » le dit déjà : une seule faute pour un seul geste
    p.s.fond = p.tiges[0].x - 0.5; const n = p.bilan().fautes; dits.length = 0; tient(p, 'forage', 'slips:bas', 1.6); assert.equal(compte(dits, /^Train échappé/), 1); assert.equal(compte(dits, tiensRien), 0); assert.equal(p.bilan().fautes, n + 1); }
});

test('départ mât couché : une fausse manœuvre à n\'importe quelle consigne, et la consigne ramène au mât prêt à forer', () => {
  const tenu = (b, s, mode = 'miseEnPlace') => p => { p.cmd.mode = mode; p.cmd.boutons.add(b); joue(p, s); };
  const FAUX = [tenu('stingBas:bas', 6), tenu('stingHaut:haut', 6), tenu('bascule:bas', 4), tenu('bascule:haut', 5), tenu('extension:bas', 3), tenu('extension:haut', 3), tenu('pivot:haut', 4), tenu('glissiere:bas', 4), tenu('slips:haut', 2, 'forage'),
    p => { p.cmd.mode = 'chenilles'; p.cmd.joyG = 1; p.cmd.joyD = -1; joue(p, 2); }, p => { p.urgence(true); joue(p, 1); }, p => { p.arrete(); joue(p, 1); }];
  const partie = (ou, faux) => {
    const { p, ch } = monte({ transport: true }), vues = []; let fait = !faux, avant = [];
    const fin = suit(p, ch, { arret: () => p.avancement().atteint && /^Mât prêt à forer/.test(conseil(p, ch)), avant: c => { vues.push(c); if (fait || c !== ou) return false; fait = true; faux(p); avant = fautes(p); return true; } });
    assert.equal(fin, 'fini', `${ou} + ${faux}`); assert.deepEqual(fautes(p), avant, `${ou} + ${faux}`); return [...new Set(vues)];
  };
  const vues = partie(); assert.equal(vues.length, 3);
  for (const ou of vues) for (const f of FAUX) partie(ou, f);
  // le stinger bas sorti trop tôt : la consigne dit de le rentrer, au lieu de redemander l'extension que la machine refuse
  const { p, ch } = monte({ transport: true }); suit(p, ch, { arret: () => /descendez l'extension/.test(conseil(p, ch)) }); FAUX[0](p); lache(p);
  tient(p, 'miseEnPlace', 'extension:bas', 14); assert.ok(p.s.extension < EXT_FORAGE - 0.1, 'arrêtée par le stinger'); assert.match(conseil(p, ch), /rentrez le stinger bas \(clavier 12, colonne 2 en haut/);
});
