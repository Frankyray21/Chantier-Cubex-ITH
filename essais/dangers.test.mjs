// Essais du tirage des erreurs (js/dangers.js, js/jeu.js) : node --test essais/dangers.test.mjs
// Une erreur dont une pièce est rangée, ou qui se passe au mât quand il est couché, ne doit jamais être tirée : on ne
// pourrait ni la voir ni la trouver.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';

register('./carte-import.mjs', import.meta.url);
const THREE = await import('../vendor/three.module.min.js');
const { SCENARIOS, jouable } = await import('../js/dangers.js');
const { Jeu } = await import('../js/jeu.js');
const { MAST } = await import('../js/p3d/models/cubex-mri-5200/mast.js');

const donnees = JSON.parse(fs.readFileSync(new URL('../donnees/dangers_ith004.json', import.meta.url)));
const dangers = donnees.dangers;

function chantier() {
  const acteurs = {}, equip = {}, ch = { acteurs, equipements: [], debout: true, matDebout: () => ch.debout };
  const enveloppe = id => { const g = new THREE.Group(); g.userData.equipement = id; equip[id] = g; return g; };
  for (const sc of Object.values(SCENARIOS)) for (const a of sc.modifie) acteurs[a] ||= { objet: new THREE.Group() };
  // la ligne d'air basse pression part avec le surcompresseur
  const ligne = new THREE.Group(); equip.ligne = ligne; for (const a of ['whip_bp', 'joint_bp']) if (acteurs[a]) ligne.add(acteurs[a].objet);
  acteurs.cubex = { objet: enveloppe('cubex') };
  const r55 = enveloppe('r55'); const piece = x => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1, 1)); m.position.x = x; return m; };
  r55.add(piece(21.48)); ch.equipements.push({ id: 'r55', racine: r55 });
  ch.barricade = acteurs.barricade.objet; ch.barricade.add(piece(24.67));   // bords mesurés dans la scène : 21,53 et 24,62 m
  return { ch, equip };
}
const tire = ch => Jeu.prototype.tire.call({ dangers, ch }, 5);

test('chantier complet : les vingt erreurs sont possibles, cinq tirées, jamais deux sur le même acteur', () => {
  const { ch } = chantier();
  for (const d of dangers) assert.ok(jouable(ch, d.id), d.id);
  for (let i = 0; i < 200; i++) {
    const t = tire(ch), a = t.flatMap(d => SCENARIOS[d.id].modifie);
    assert.equal(t.length, 5); assert.equal(new Set(a).size, a.length);
    assert.ok(t.filter(d => d.gravite === 3).length >= 2 && t.some(d => d.gravite === 2));
  }
});

test('pièce cachée avec sa ligne, mât couché, ruban collé au R-55 : l\'erreur n\'est pas tirée', () => {
  const { ch, equip } = chantier();
  equip.ligne.visible = false; ch.debout = false; ch.barricade.position.x = -4;
  const non = new Set(Object.keys(SCENARIOS).filter(id => SCENARIOS[id].mat || SCENARIOS[id].modifie.some(a => ['whip_bp', 'joint_bp'].includes(a))));
  non.add('D01'); assert.ok(non.size >= 7);
  for (const id of non) assert.ok(!jouable(ch, id), id);
  for (let i = 0; i < 200; i++) for (const d of tire(ch)) assert.ok(!non.has(d.id), d.id);
});

test('chantier dégarni : moins d\'erreurs plutôt que des erreurs introuvables', () => {
  const { ch } = chantier();
  for (const [a, x] of Object.entries(ch.acteurs)) if (a !== 'flaque' && a !== 'barricade' && a !== 'bidon') { x.objet.visible = false; x.objet.userData.equipement = a; }
  const t = tire(ch); assert.ok(t.length < 5); for (const d of t) assert.ok(jouable(ch, d.id));
});

// toucher ce que la fiche nomme compte toujours : la console où le foreur a la main (D11) enlevait un point
test('tout objet qui se touche et que la description d\'une fiche met en cause est accepté ; deux erreurs tirées ensemble n\'en partagent aucun', () => {
  const NOMS = { 'ruban': 'barricade', 'bidon d\'huile': 'bidon_entree', 'câble': 'cable_600v', 'flaque': 'flaque', 'aide-foreur': 'aide_foreur', '\\ble foreur': 'foreur', 'crochets de plastique': 'crochets_plastique', 'boyau tressé': 'boyau_tresse', 'console': 'console', 'levier': 'console', 'chariot': 'chariot', 'chaîne': 'chaine', 'marteau 6 po': 'marteau6', 'driver sub': 'driver_sub', 'la bit': 'bit6', 'cône rouge': 'cone', 'trou foré en descendant': 'trou_descendant', 'casing': 'casing', 'monterie': 'trou_monterie', 'couvercle': 'couvercle_monterie', 'harnais': 'harnais', 'bloc rétractable': 'bloc', 'multilock': 'cadenassage', 'extincteur': 'extincteur' };
  // nommés seulement pour dire où cela se passe : ils n'ont rien d'anormal
  const REPERES = { D09: ['console'], D10: ['chariot'], D17: ['console', 'chariot'], D03: ['console'] }; let n = 0;
  for (const d of dangers) for (const texte of [d.description, d.id === 'D01' && d.description_variante].filter(Boolean)) for (const [mot, id] of Object.entries(NOMS)) {
    if (!new RegExp(mot, 'i').test(texte) || REPERES[d.id]?.includes(id)) continue;
    const C = d.id === 'D01' ? ['barricade', 'bidon_entree'] : SCENARIOS[d.id].cibles; n++; assert.ok(C.includes(id), `${d.id} : « ${mot} » (${id}) refusé`);
  }
  assert.ok(n >= 34, `${n} objets nommés`);
  assert.ok(SCENARIOS.D11.cibles.includes('console') && SCENARIOS.D13.cibles.includes('chariot'));
  const L = Object.entries(SCENARIOS), ensemble = (a, b) => !a.modifie.some(x => b.modifie.includes(x));
  for (const [i, a] of L) for (const [j, b] of L) if (i < j && ensemble(a, b)) assert.deepEqual(a.cibles.filter(x => b.cibles.includes(x)), [], `${i} et ${j}`);
});

// ---------- mise en scène des erreurs au mât ----------
// chantier réduit : mât debout (son axe X vers le haut), foreuse déplacée et tournée comme après un aménagement
function auMat(ou = [3, 0, 0.4], tourne = 0.35) {
  const G = () => new THREE.Group(), scene = G(), env = G(), cubex = G(), mat14 = G(), extra = G(), fut = G();
  scene.add(env); env.position.set(...ou); env.rotation.y = tourne; env.add(cubex); cubex.position.set(4.2, 0, -0.4); cubex.add(mat14);
  mat14.rotation.z = Math.PI / 2; mat14.position.set(2.64, 0.4, 0); mat14.add(extra); extra.add(fut);
  const tiges = [G(), G()]; extra.add(...tiges);
  const piece = (h, r, base = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(2 * r, h, 2 * r)); m.position.y = base + h / 2; const g = G(); g.add(m); return g; };
  const chariot = G(); scene.add(chariot); chariot.position.set(1, 0, 1);
  const marteau = piece(1.22, 0.076), driverSub = piece(0.2, 0.07); chariot.add(marteau, driverSub); marteau.position.set(11, 0.13, 1); driverSub.position.set(11, 1.35, 1);
  const bit6 = piece(0.3, 0.076); const envBit = G(); envBit.position.set(-2, 0, 0.5); scene.add(envBit); envBit.add(bit6); bit6.position.set(12, 0, 1);
  const marteauTete = piece(1.22, 0.076); marteauTete.visible = false; const console_ = G(); env.add(console_); console_.position.set(4, 0, 1.6);
  const aide = G(), foreur = G(); scene.add(aide, foreur, marteauTete);
  const Y = { porte: 1.02, collet: 0.4, mains: 1.3 };
  const ch = {
    scene, cubex, aide, foreur, bit6, marteau, driverSub, marteauTete, console: console_, nettoyages: [], mat: new THREE.Vector3(6.25, 0, -0.38),
    acteurs: { marteau_tete: { nom: 'Marteau 6 po au collet', objet: marteauTete } },
    posture(o, n) { o.userData.posture = n; }, prise: o => o.localToWorld(new THREE.Vector3(0, Y[o.userData.posture], 0.42)), placeForeur() { },
    animCubex: { anim: { extra, corps: { fut } }, axe: () => { scene.updateMatrixWorld(true); return mat14.localToWorld(new THREE.Vector3(0.12, MAST.rodY, 0)); } },
    pilote: { mat14, dxDe: x => x },   // ici : hauteur du bout de la tête sur le mât
  };
  ch.boite = o => { scene.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); };
  ch.ecart = o => { const c = ch.boite(o).getCenter(new THREE.Vector3()), a = ch.animCubex.axe(); return Math.hypot(c.x - a.x, c.z - a.z); };
  // corps du mât : 60 cm derrière l'axe des tiges, vers la machine (comme dans la scène)
  { const A = ch.animCubex.axe().setY(0), d = A.clone().sub(cubex.getWorldPosition(new THREE.Vector3())).setY(0).normalize(); ch.mat = A.clone().addScaledVector(d, -0.6); ch.avant = d;
    // ce qui suit la tête de rotation (raccords des boyaux, D20) : dans la scène, l'axe des tiges y est à x 6,855 et z -0,40
    ch.suitChariot = G(); scene.add(ch.suitChariot); ch.suitChariot.rotation.y = Math.atan2(-d.z, d.x); ch.suitChariot.position.copy(A.setY(-1.046)).sub(new THREE.Vector3(6.855, 0, -0.4).applyEuler(ch.suitChariot.rotation)); }
  ch.tigeRotation = G(); ch.cadenas = [G()]; ch.etiquettes = [G()]; ch.tient = (o, g, d) => { ch.tenu = { o, g, d }; };
  ch.tiges = tiges; return ch;
}

test('D11 : la bit et le marteau sont sur l\'axe du trou, la bit dans les mains de l\'aide, la tête au-dessus', () => {
  const ch = auMat(); SCENARIOS.D11.applique(ch);
  assert.ok(ch.ecart(ch.bit6) < 1e-3, `bit à ${ch.ecart(ch.bit6).toFixed(2)} m de l'axe`); assert.ok(ch.ecart(ch.marteauTete) < 1e-3);
  const bit = ch.boite(ch.bit6), mart = ch.boite(ch.marteauTete), mains = ch.prise(ch.aide);
  assert.ok(Math.abs((bit.min.y + bit.max.y) / 2 - mains.y) < 1e-3 && ch.ecart(ch.bit6) < 1e-3, 'bit à hauteur des mains');
  assert.ok(mart.min.y > bit.max.y && mart.min.y - bit.max.y < 0.05, 'marteau juste au-dessus de la bit'); assert.ok(ch.marteauTete.visible);
  // l'aide est du côté libre du mât, pas dans la machine
  const a = ch.animCubex.axe(), d = v => v.clone().sub(ch.cubex.getWorldPosition(new THREE.Vector3())).setY(0).length(); assert.ok(d(ch.aide.position) > d(a) + 0.3);
  let dx = null, tables = null; ch.miseEnScene({ tete: x => { dx = x; }, tables: x => { tables = x; } });
  assert.ok(Math.abs(ch.pilote.mat14.localToWorld(new THREE.Vector3(dx, 0, 0)).y - mart.max.y) < 1e-3, 'la tête tient le marteau'); assert.equal(tables, 1);
  assert.ok(ch.tiges.every(t => !t.visible), 'train sorti du trou');
  // fin de la partie : la foreuse reprend son état
  for (const f of ch.nettoyages) f(); assert.ok(!ch.miseEnScene && ch.tiges.every(t => t.visible)); assert.equal(ch.acteurs.marteau_tete.nom, 'Marteau 6 po au collet');
});

test('D12 : le marteau est dans le collet, sur l\'axe du trou, et la main de l\'aide au collet', () => {
  const ch = auMat(); SCENARIOS.D12.applique(ch);
  assert.ok(ch.ecart(ch.marteauTete) < 1e-3, `marteau à ${ch.ecart(ch.marteauTete).toFixed(2)} m de l'axe`);
  const m = ch.prise(ch.aide), a = ch.animCubex.axe(), e = Math.hypot(m.x - a.x, m.z - a.z); assert.equal(ch.aide.userData.posture, 'collet');
  assert.ok(e > 0.05 && e < 0.12, `mains à ${e.toFixed(2)} m de l'axe : au collet, sans que la tête entre dans la machine`);
});

test('D13 : le driver sub reste vissé au marteau porté à la main', () => {
  const ch = auMat(), rel = () => { ch.scene.updateMatrixWorld(true); return ch.marteau.matrixWorld.clone().invert().multiply(ch.driverSub.matrixWorld).elements.slice(); };
  const avant = rel(), y = ch.boite(ch.driverSub).max.y; SCENARIOS.D13.applique(ch);
  assert.ok(ch.driverSub.visible); rel().forEach((v, i) => assert.ok(Math.abs(v - avant[i]) < 1e-6, `case ${i}`));
  assert.ok(ch.boite(ch.driverSub).max.y < y, 'il a suivi le marteau'); assert.ok(SCENARIOS.D13.cibles.includes('driver_sub'));
});

// ---------- mises en scène mesurées comme la règle des 1,5 m (amenagement.js, ecartMat) ----------
const { ecartMat } = await import('../js/amenagement.js');
const place = o => o.getWorldPosition(new THREE.Vector3()).setY(0);

test('D08 : la console est à 1 m du mât, à côté de lui, et le foreur derrière elle dans la zone de 1,5 m', () => {
  const ch = auMat(); ch.foreur.position.copy(place(ch.console)).addScaledVector(ch.avant, -0.44);
  const avant = place(ch.foreur).sub(place(ch.console)); SCENARIOS.D08.applique(ch); ch.scene.updateMatrixWorld(true);
  const c = place(ch.console); assert.ok(Math.abs(ecartMat(ch, c) - 1) < 0.02, `console à ${ecartMat(ch, c).toFixed(2)} m`);
  assert.ok(ecartMat(ch, place(ch.foreur)) < 1.5); assert.ok(place(ch.foreur).sub(c).distanceTo(avant) < 1e-6, 'le foreur reste derrière la console');
  // à côté du mât et non dans la machine : à peine en arrière du corps du mât
  assert.ok(Math.abs(c.sub(ch.mat).dot(ch.avant) + 0.15) < 1e-6);
});

test('D08 et D09 tirées ensemble, dans les deux ordres : l\'aide et le foreur restent à plus de 50 cm l\'un de l\'autre', () => {
  for (const ids of [['D08', 'D09'], ['D09', 'D08']]) {
    const ch = auMat(), ch0 = ch.animCubex; ch.foreur.position.copy(place(ch.console)).addScaledVector(ch.avant, -0.44); Object.assign(ch, { restaure() { }, posture() { }, animCubex: { ...ch.animCubex, axe: () => ch0.axe(), termine() { } }, asseoirTravailleurs() { throw new Error('fini'); } });
    const j = { ch, dangers, oublieMessages() { }, remetPostures() { } };
    assert.throws(() => Jeu.prototype.demarreReperer.call(j, ids), /fini/); ch.scene.updateMatrixWorld(true);
    const d = place(ch.aide).distanceTo(place(ch.foreur)); assert.ok(d > 0.5, `${ids.join(' puis ')} : ${d.toFixed(2)} m`);
    assert.deepEqual(j.partie.erreurs.map(e => e.d.id), ids, 'l\'ordre de la liste ne change pas');
  }
});

test('D09 : l\'aide est au milieu, entre la console et les tiges ; D10 : à 80 cm des tiges, du côté opposé à la console', () => {
  const ch = auMat(), A = ch.animCubex.axe().setY(0), c = place(ch.console);
  SCENARIOS.D09.applique(ch); assert.ok(place(ch.aide).distanceTo(A.clone().lerp(c, 0.5)) < 1e-6); assert.ok(ch.tigeRotation.visible);
  SCENARIOS.D10.applique(ch); const p = place(ch.aide); assert.ok(Math.abs(p.distanceTo(A) - 0.8) < 1e-6); assert.ok(Math.abs(ecartMat(ch, p) - 0.8) < 0.01);
  assert.ok(p.sub(A).normalize().dot(c.sub(A).normalize()) < -0.999);
});

test('D20 : le foreur est devant le gear box, les deux mains dessus, et l\'aide dans la zone', () => {
  const ch = auMat(); ch.pickables = []; SCENARIOS.D20.applique(ch); const A = ch.animCubex.axe().setY(0), { o, g, d } = ch.tenu;
  assert.equal(o, ch.foreur); for (const p of [g, d]) { const e = p.clone().setY(0).sub(A); assert.ok(e.length() > 0.2 && e.length() < 0.35, `main à ${e.length().toFixed(2)} m de l'axe`); assert.ok(e.dot(ch.avant) > 0.2); }
  assert.ok(place(ch.foreur).sub(A).dot(ch.avant) > 0.5, 'devant le mât, pas dedans'); assert.ok(ecartMat(ch, place(ch.aide)) < 1.5);
  assert.ok(place(ch.foreur).distanceTo(place(ch.aide)) > 0.55, 'les deux travailleurs ne se traversent pas');
  // la main gauche du côté de sa gauche
  const gauche = new THREE.Vector3(0, 1, 0).cross(ch.avant.clone().negate()); assert.ok(g.clone().sub(d).dot(gauche) > 0);
});

test('D03 : les deux mains de l\'aide sont sur le câble 600 V, la gauche du bon côté', () => {
  const ch = auMat(); ch.axeCable = x => new THREE.Vector3(x, 1.35, -2.56); SCENARIOS.D03.applique(ch);
  const { o, g, d } = ch.tenu; assert.equal(o, ch.aide); for (const p of [g, d]) assert.ok(p.distanceTo(ch.axeCable(p.x)) < 1e-9);
  assert.ok(g.x < d.x, 'face au mur, sa gauche est vers la foreuse'); assert.ok(ch.aide.position.z > -2.4);
});

// ---------- chantier aménagé : le RodBot entre le rack et le mât (JC-C21) ----------
const { ecartSol } = await import('../js/solides.js');
const sol = (x0, x1, z0, z1, repere = null) => ({ actif: true, repere, coins: () => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => new THREE.Vector3(x, 0, z)) });
// emprises relevées dans la scène (m) : rack, chevalet, conteneur, barils, surcompresseur, R-55 ; rod : celle du RodBot, ou null
function amenage(rod) {
  const ch = auMat([0.605, 0, 0], 0), G = () => new THREE.Group(), bloc = (dx, dy, dz, x, y, z) => { const g = G(); g.add(new THREE.Mesh(new THREE.BoxGeometry(dx, dy, dz))); g.position.set(x, y, z); return g; };
  ch.console.add(bloc(0.6, 1, 0.58, 0.3, 0.5, 0)); ch.console.position.set(3.745, 0, 1.55); const env = G(); ch.scene.add(env); ch.marteau.parent.position.set(0.5, 0, 0.05); ch.chariot = bloc(0.43, 1.17, 0.56, 11.615, 0.585, 1.05); ch.chaine = bloc(0.27, 0.1, 0.24, 11.4, 0.7, 1.05); env.add(ch.chariot, ch.chaine); ch.equipements = [{ id: 'chariot', racine: env }];
  ch.acteurs.casing = { objet: bloc(0.22, 0.28, 0.22, 7, 0, 2.2) }; ch.acteurs.cable_600v = { objet: G() }; ch.scene.add(ch.acteurs.casing.objet); ch.cableSol = G(); ch.flaque = G(); ch.pickables = [];
  ch.axeCable = x => (x > 15.2 && x < 15.8 ? null : new THREE.Vector3(x, 1.35, -2.63)); ch.aide.position.set(12.15, 0, 0); ch.foreur.position.set(3.91, 0, 1.55); ch.placeForeur = () => ch.foreur.position.set(3.91, 0, 1.55);
  const fixes = [sol(8.69, 10.35, 2.23, 2.59), sol(7.56, 8.58, 1.64, 2), sol(11.94, 13.66, 1.53, 2.67), sol(13.76, 15.04, 1.33, 2.61), sol(14.39, 18.43, -2.58, -0.34), sol(17.45, 20.64, -0.4, 1.6), ...(rod ? [rod] : [])], homme = o => ({ actif: true, repere: o, coins: () => sol(o.position.x - 0.2, o.position.x + 0.2, o.position.z - 0.2, o.position.z + 0.2).coins() });
  ch.fixes = fixes; ch.homme = homme; ch.obstacles = () => [sol(1.23, 7.13, -1.34, 0.54, ch.cubex), sol(4.34, 4.94, 1.27, 1.85, ch.console), sol(11.37, 11.84, 0.84, 1.26, env), homme(ch.foreur), homme(ch.aide), ...fixes];
  ch.scene.updateMatrixWorld(true); return ch;
}
const POSEES = { D02: [], D03: ['aide'], D08: ['foreur'], D09: ['aide'], D10: ['aide'], D11: ['aide'], D12: ['aide'], D13: ['aide', 'marteau', 'driverSub'], D14: ['chariot', 'marteau', 'driverSub', 'chaine'], D17: ['casing'], D20: ['foreur', 'aide'] };
const possible = (id, ch) => SCENARIOS[id].possible?.(ch) ?? true, joueE = (ch, id) => { SCENARIOS[id].applique(ch); ch.scene.updateMatrixWorld(true); const coins = n => { if (n === 'aide' || n === 'foreur') return ch.homme(ch[n]).coins(); const b = ch.boite(n === 'casing' ? ch.acteurs.casing.objet : ch[n]); return sol(b.min.x, b.max.x, b.min.z, b.max.z).coins(); }; return POSEES[id].map(n => [n, coins(n)]); };

test('chantier d\'origine : les erreurs au sol gardent leur place ; RodBot entre le rack et le mât : elles vont à côté de lui, et celles du mât ne sont pas tirées', () => {
  const pres = (p, x, z, quoi) => assert.ok(Math.hypot(p.x - x, p.z - z) < 0.02, `${quoi} en (${p.x.toFixed(2)} ; ${p.z.toFixed(2)})`);
  for (const id of Object.keys(POSEES)) assert.ok(possible(id, amenage(null)), `${id} : possible sans rien changer`);
  const un = (id, rod = null) => { const ch = amenage(rod); joueE(ch, id); return ch; };
  pres(un('D13').aide.position, 8.2, 0.6, 'D13'); pres(un('D17').acteurs.casing.objet.position, 9.85, 1.4, 'D17'); pres(un('D14').chariot.position, 10.615, 1.05, 'D14'); assert.ok(Math.abs(un('D03').aide.position.x - 12) < 0.02);
  const haut = amenage(null); haut.animCubex.anim.corps.fut.position.x = 2.2; haut.scene.updateMatrixWorld(true); assert.equal(possible('D20', haut), false, 'tête en haut du mât : le gear box est hors de portée');
  // RodBot centré en (9,2 ; 0,6), comme dans le constat
  const rod = sol(7.27, 11.13, -0.71, 1.91); for (const [id, oui] of Object.entries({ D02: true, D03: true, D13: true, D14: true, D17: true, D09: true, D10: false, D11: false, D12: false, D20: false })) assert.equal(possible(id, amenage(rod)), oui, id);
  assert.equal(possible('D02', amenage(sol(9.57, 13.43, -2.51, 0.11))), false, 'une machine sur la flaque et le câble tombé');
  const t = un('D17', rod).acteurs.casing.objet.position; assert.ok(t.z < -1.1 && t.z > -2.1, `casing dans le passage qui reste, pas entre la machine et la paroi : (${t.x.toFixed(2)} ; ${t.z.toFixed(2)})`);
});

test('RodBot à toutes les places libres de la galerie, en long et en travers : aucune personne ni pièce posée dans une machine', () => {
  let places = 0; const joues = {}, refus = {}, autres = amenage(null).obstacles().map(s => s.coins());
  for (const [a, b] of [[1.93, 1.31], [1.31, 1.93]]) for (let x = 8.3; x < 23; x += 0.2) for (let z = -1.3; z <= 1.3; z += 0.13) {
    const rod = sol(x - a, x + a, z - b, z + b), c = rod.coins(); if (c.some(p => Math.abs(p.z) > 2.62) || autres.some(A => ecartSol(c, A) <= 0.02)) continue; places++;
    for (const id of Object.keys(POSEES)) {
      const ch = amenage(rod); if (!possible(id, ch)) { refus[id] = (refus[id] || 0) + 1; continue; } joues[id] = (joues[id] || 0) + 1; const ou = `${id}, RodBot en (${x.toFixed(2)} ; ${z.toFixed(2)})${a < b ? ' en travers' : ''}`;
      for (const [n, P] of joueE(ch, id)) { for (const s of ch.fixes) assert.ok(ecartSol(P, s.coins()) > -0.02, `${ou} : ${n} dans une machine de ${(-ecartSol(P, s.coins()) * 100).toFixed(0)} cm`); assert.ok(P.every(p => Math.abs(p.z) < 2.62), `${ou} : ${n} dans la paroi`); }
      if (id === 'D13') assert.ok(ecartMat(ch, ch.aide.position) > 1.5, `${ou} : trop près du mât`); if (id === 'D03') assert.ok(ch.aide.position.x - 8.72 > 3, `${ou} : crochets jaunes à moins de 3 m`);
    }
  }
  assert.ok(places > 60, `${places} places`); for (const id of ['D03', 'D13', 'D17']) assert.ok(joues[id] === places, `${id} : ${refus[id]} refus sur ${places}`);
  for (const id of Object.keys(POSEES)) assert.ok(joues[id] > 0, `${id} : jamais tirée`);
});

test('câble 600 V : à hauteur de poitrine entre ses crochets, aucun bout libre ; D02 ne décroche que son tronçon, et l\'arrosage évite toute la longueur', async () => {
  const { Chantier } = await import('../js/scene.js'), { poseElectricite } = await import('../js/electricite.js'), lot = new THREE.Group(); lot.position.set(10.5, 0, -2.63);
  const noeud = (nom, x, y) => { const o = new THREE.Group(); o.name = 'SM_AEE_P03_' + nom; o.position.set(x, y, 0); lot.add(o); return o; };
  const crochets = [-1.2, 0.3, 1.8].map((x, i) => noeud('02_CROCHET_AU_MUR_' + (i + 1), x, 2.1));
  for (const nom of ['09_ARRET_D_URGENCE_1', '10_CROCHET_DE_PLASTIQUE_jaune_1', '10_CROCHET_DE_PLASTIQUE_jaune_2']) noeud(nom, -1, 1.5);
  const boiteDefaut = noeud('08_BOITE_DE_DEFAUT_A_LA_TERRE_1', 3.2, 1.6); boiteDefaut.add(new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.508, 0.22), new THREE.MeshStandardMaterial()));
  const gaine = new THREE.MeshStandardMaterial(), tube = (nom, L) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(L.map(([x, y]) => new THREE.Vector3(x, y, 0.06))), 60, 0.027, 8), gaine); m.name = 'SM_AEE_P03_' + nom; lot.add(m); return m; };
  tube('01_CABLE_MINIER_600_V_1', [[-1.97, 1.85], [-1.2, 2.04], [1.8, 2.04], [3.2, 1.3]]); const amont = tube('01_CABLE_MINIER_600_V_2', [[3.2, 1.3], [4.4, 0]]), fil = tube('11_CABLE_DE_COMMANDE_de_l_arret_d_urgence_1', [[-1, 1.5], [-1.75, 1.6]]);
  const caseNoire = 0.0625, uvDe = m => m.geometry.attributes.uv; for (let i = 0; i < uvDe(fil).count; i++) uvDe(fil).setXY(i, caseNoire, caseNoire);   // comme au modèle : une seule case de la palette de couleurs
  const ch = Object.assign(Object.create(Chantier.prototype), { acteurs: {}, pickables: [], scene: new THREE.Scene() }); ch.scene.add(lot); poseElectricite(ch, lot);
  // le fil de l'arrêt d'urgence et ses attaches restent noirs d'un bout à l'autre (JC-G14 : il prenait les seize couleurs de la palette)
  const duFil = lot.children.filter(m => m === fil || m.name === 'Attache_Fil'); assert.ok(duFil.length > 5, 'le fil et ses attaches');
  for (const m of duFil) for (let i = 0; i < uvDe(m).count; i++) assert.ok(uvDe(m).getX(i) === caseNoire && uvDe(m).getY(i) === caseNoire, `${m.name} : une autre couleur que le noir du modèle`);
  const boiteDe = o => new THREE.Box3().setFromObject(o), dedans = (o, p) => boiteDe(o).expandByScalar(0.05).containsPoint(p);   // presse-étoupe compris
  const bouts = m => { const P = m.geometry.attributes.position, n = m.geometry.parameters.radialSegments + 1; m.updateWorldMatrix(true, false); return [0, P.count - n].map(k => { const c = new THREE.Vector3(), v = new THREE.Vector3(); for (let i = 0; i < n - 1; i++) c.add(v.fromBufferAttribute(P, k + i)); return m.localToWorld(c.divideScalar(n - 1)); }); };
  // de la galerie à la boîte, de la boîte au dernier crochet : chaque bout finit dans le roc, dans la boîte ou au bout du tube suivant
  const [a0, a1] = bouts(amont), [r0, r1] = bouts(ch.cable600.getObjectByName('Cable_600V_Reste')), [t0, t1] = bouts(ch.cableTroncon), [f0, f1] = bouts(ch.cable600.getObjectByName('Cable_600V_Front')), [h0] = bouts(ch.cable600Haut.getObjectByName('Cable_600V_Montee'));
  assert.ok(a1.x > 36.9, `le câble du réseau s'arrête à x ${a1.x.toFixed(2)}, devant le fond de la galerie (36,85)`); for (const p of [a0, r0, bouts(fil)[1]]) assert.ok(dedans(boiteDefaut, p), 'un bout reste devant la boîte de défaut à la terre');
  for (const [p, q] of [[r1, t1], [t0, f0], [f1, h0]]) assert.ok(p.distanceTo(q) < 0.01, 'deux tronçons du câble ne se rejoignent pas');
  const p = new THREE.Vector3(); for (const m of [amont, ch.cable600.getObjectByName('Cable_600V_Front')]) for (let i = 0; i < m.geometry.attributes.position.count; i++) { m.localToWorld(p.fromBufferAttribute(m.geometry.attributes.position, i)); assert.ok(p.x > 12.7 && p.x < 14.4 || p.y > 1.2 && p.y < 1.5, `câble à ${p.y.toFixed(2)} m du sol (x ${p.x.toFixed(1)})`); }
  ch.acteur('cable_600v', ch.cable600, 'Câble minier 600 V'); ch.cableSol = new THREE.Group(); ch.flaque = new THREE.Group();
  ch.trous = []; ch.occultants = []; ch.fusionneDecor();   // comme dans construit() : la fusion ne doit pas souder le tronçon aux bouts
  for (const c of crochets) assert.ok(c.position.y > 1.2 && c.position.y < 1.5, `crochet à ${c.position.y.toFixed(2)} m`);
  for (const x of [9.4, 10.5, 11.8, 12.2]) { const y = ch.axeCable(x).y; assert.ok(y > 1.2 && y < 1.5, `câble à ${y.toFixed(2)} m du sol (x ${x})`); }
  const boite = () => boiteDe(ch.acteurs.cable_600v.objet), avant = boite(); assert.ok(avant.min.x < 8.6 && avant.max.x > 13.6);
  SCENARIOS.D02.applique(ch); assert.equal(ch.cableTroncon.visible, false); assert.ok(ch.acteurs.cable_600v.objet.visible, 'les bouts restent accrochés'); assert.deepEqual(boite(), avant);
  const t = boiteDe(ch.cableTroncon); assert.ok(Math.abs(t.min.x - 9.3) < 0.08 && Math.abs(t.max.x - 12.3) < 0.08, `tronçon de ${t.min.x.toFixed(2)} à ${t.max.x.toFixed(2)}`);
  // le fil de l'arrêt d'urgence reste au mur : seul le câble 600 V ne doit plus s'y voir
  const v = new THREE.Vector3(); let auMur = 0; ch.scene.updateMatrixWorld(true);
  ch.cable600.traverseVisible(o => { for (let i = 0, p = o.geometry?.attributes.position; p && i < p.count; i++) { o.localToWorld(v.fromBufferAttribute(p, i)); if (v.x > 9.5 && v.x < 12.1) auMur++; } });
  assert.equal(auMur, 0, 'D02 : le tronçon tombé ne se voit plus au mur');
});

test('trous déjà forés : le sol reste plat autour des cônes retournés, même réunis en un seul maillage de 34 m', async () => {
  const { Chantier } = await import('../js/scene.js'), { hauteurSol, RELIEF } = await import('../js/sol.js');
  const ch = Object.assign(Object.create(Chantier.prototype), { acteurs: {}, trous: [], occultants: [], scene: new THREE.Scene(), eclats3D: true }); RELIEF.uEau.value ||= {};
  const matiere = new THREE.MeshStandardMaterial(), places = [[1.91, -2.15], [2.46, -2.15], [24.83, 1.88], [35.53, -2.0]];
  for (const [x, z] of places) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.01, 0.24), matiere); m.position.set(x, 0.003, z); m.userData = { poseAuSol: true }; ch.scene.add(m); }
  ch.fusionneDecor(); assert.equal(ch.scene.children.length, 1, 'un seul maillage'); ch.majReliefSol();
  for (const [x, z] of places) for (const [a, b] of [[0, 0], [0.12, 0.12], [-0.12, 0.12], [0.12, -0.12], [-0.12, -0.12]]) { const h = hauteurSol(x + a, z + b); assert.ok(Math.abs(h) < 0.008, `sol à ${(h * 100).toFixed(1)} cm sur le trou (${x} ; ${z})`); }
});

test('D01 : le ruban finit à 1 m du R-55, comme le dit la fiche, où que soient le R-55 et le ruban ; pas tirée si sa place est prise', () => {
  const alea = Math.random, bords = ch => { ch.scene.updateMatrixWorld(true); const b = o => new THREE.Box3().setFromObject(o); return b(ch.barricade).min.x - b(ch.equipements[0].racine).max.x; };
  const monte = (dx, tourne = 0) => {   // le ruban est dans une enveloppe d'aménagement, tournée comme par le joueur
    const { ch } = chantier(), env = new THREE.Group(); ch.scene = new THREE.Scene(); ch.scene.add(env, ch.equipements[0].racine); env.rotation.y = tourne; env.updateMatrixWorld(true); ch.barricade.applyMatrix4(env.matrixWorld.clone().invert()); env.add(ch.barricade);
    ch.equipements[0].racine.position.x = dx; ch.bidonEntree = new THREE.Group(); ch.bidonEntree.visible = false; ch.scene.add(ch.bidonEntree); ch.obstacles = () => ch.la || []; ch.scene.updateMatrixWorld(true); return ch;
  };
  const la = (x0, x1, z0, z1) => ({ actif: true, coins: () => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => ({ x, z })) });
  assert.match(dangers.find(d => d.id === 'D01').description, /à 1 m du compresseur R-55 au lieu de 3 m/);
  try {
    for (const [dx, tourne] of [[0, 0], [-3, 0], [0.5, 0], [0, Math.PI], [-1, 0.4]]) {
      Math.random = () => 0; const ch = monte(dx, tourne); assert.ok(SCENARIOS.D01.possible(ch)); const avant = bords(ch); SCENARIOS.D01.applique(ch); assert.ok(avant > 2.2 && Math.abs(bords(ch) - 1) < 1e-6, `ruban à ${bords(ch).toFixed(2)} m`); assert.equal(ch.bidonEntree.visible, false);
      Math.random = () => 0.99; const v = monte(dx, tourne), r = SCENARIOS.D01.applique(v); assert.deepEqual(r, ['barricade', 'bidon_entree']); assert.ok(v.bidonEntree.visible); assert.ok(Math.abs(bords(v) - avant) < 1e-9, 'le ruban ne bouge pas');
      const R = new THREE.Box3().setFromObject(v.equipements[0].racine).max.x; assert.ok(v.bidonEntree.position.x > R + 0.4 && v.bidonEntree.position.x < R + avant - 1, 'bidon entre le R-55 et le ruban');
    }
    const pris = monte(0); pris.la = [la(22.3, 23, -2, 2)]; assert.equal(SCENARIOS.D01.possible(pris), false, 'une machine est là où le ruban irait'); pris.la = [la(23.5, 24.2, -2, 2)]; assert.equal(SCENARIOS.D01.possible(pris), false, 'une machine se retrouverait hors du ruban'); assert.ok(!SCENARIOS.D01.possible(monte(1.2)), 'ruban déjà trop près : la fiche ne serait plus vraie');
    const bidon = monte(0); bidon.la = [la(22.9, 23.3, -0.8, -0.3)]; Math.random = () => 0.99; assert.equal(SCENARIOS.D01.applique(bidon), undefined, 'place du bidon prise : c\'est le ruban qui avance'); assert.ok(Math.abs(bords(bidon) - 1) < 1e-6);
  } finally { Math.random = alea; }
});
