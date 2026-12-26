// Essais de « Ajouter une tige » (js/ajout-tige.js) : l'exercice joué du début à la fin par les commandes de la console, en
// suivant « Que faire ? », puis avec les erreurs d'une personne qui commence. La machine est réduite à ses repères, comme
// dans pilotage.test.mjs ; le rack et l'aide-foreur aussi (ses gestes se vérifient dans la vraie scène).
//   node --test essais/ajout-tige.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
register('./carte-import.mjs', import.meta.url);
const THREE = await import('../vendor/three.module.min.js');
const { Pilotage } = await import('../js/pilotage.js');
const { installeDepartAjout, commenceAjout, conseilAjout, tigeDuRack, ETAPES_AJOUT, MESSAGES_AJOUT } = await import('../js/ajout-tige.js');
const { SolidePieton } = await import('../js/solides.js');
const { visees } = await import('../js/console-echelle.js');
const { touchesJustes } = await import('./touches.mjs');
const { premierDevissage, L_TIGE, TOURS, PAS, X_JOINT } = await import('../js/cycle.js');
const { MAST } = await import('../js/p3d/models/cubex-mri-5200/mast.js');
const { EXT_FORAGE } = await import('../js/p3d/models/cubex-mri-5200/general.js');

const G = (ref) => { const g = new THREE.Group(); if (ref) g.userData.partRef = ref; return g; };
// rack réduit : 12 tiges, 16 places ; les 4 du bout restent à part de la fusion du décor (rack.js)
function rack() {
  const r = G(), pas = 0.093; r.position.set(9.5, 0, 2.6);
  const emplacement = i => ({ position: new THREE.Vector3(-0.7 + i * pas, 0.012, -0.6), rotation: new THREE.Euler(0.3, i, 0, 'XYZ') });
  for (let i = 0; i < 12; i++) { const t = G(), m = new THREE.Mesh(), p = emplacement(i); t.name = 'tige ' + i; if (i >= 8) m.userData.anime = true; t.add(m); t.position.copy(p.position); t.rotation.copy(p.rotation); r.add(t); }
  r.userData = { prochain: 12, capacite: 16, emplacement };
  return r;
}
function monte() {
  const scene = G(), env = G(), cubex = G(), mat14 = G('F14');
  scene.add(env); env.add(cubex); cubex.position.set(3.96, 0, 0); cubex.add(G('5'), mat14);
  const libre = () => { const g = G(); mat14.add(g); return g; };
  const tige = () => { const g = libre(); g.rotation.z = -Math.PI / 2; g.add(new THREE.Mesh()); return g; };
  const bas = tige(), haut = tige();
  const anim = { corps: { chariot: [{ p: libre(), base: new THREE.Vector3(MAST.carriageX, 0, 0) }], saver: libre(), fut: libre(), bascule: [], verins: [], haut: haut.children[0], bas } };
  const repli = { mobiles: [mat14], poser: ({ bascule, extension }) => { mat14.rotation.set(0, 0, Math.PI / 2 + bascule); mat14.position.set(2.64, 0.42 + EXT_FORAGE - extension, 0); } };
  repli.poser({ bascule: 0, extension: EXT_FORAGE });
  const aide = G(), foreur = G(), rackTiges = rack();
  aide.position.set(12, 0, 0); foreur.position.set(3.8, 0, -2.2); scene.add(aide, foreur, rackTiges);
  // aide réduit : ses mains sont à 1,05 m du sol, 39 cm devant lui
  const ch = { scene, cubex, aide, foreur, rackTiges, etatInitial: new Map(), poseForeur() { }, mainsSur() { },
    posture(o, nom) { o.userData.posture = typeof nom === 'string' ? nom : 'porte'; }, prise: o => o.localToWorld(new THREE.Vector3(0, 1.05, 0.39)),
    coteGauche: o => new THREE.Vector3(1, 0, 0).applyQuaternion(o.quaternion) };
  premierDevissage(ch, anim, { g: haut, mesh: haut.children[0], spin: 0 }, { g: bas, mesh: bas.children[0], spin: 0 }).poser(0, true);
  const p = new Pilotage(ch, { anim, repli, cubex, mat14 }); p.racine = env;
  ch.animCubex = { axe: () => { mat14.updateWorldMatrix(true, false); return mat14.localToWorld(new THREE.Vector3(X_JOINT, MAST.rodY, 0)); } };
  const dits = []; p.onAlarme = t => dits.push(t);
  p.prendDepuis({ bascule: 0, extension: EXT_FORAGE, transport: false });
  commenceAjout(p); assert.ok(p.demarre());
  return { p, ch, rackTiges, dits };
}
/** Aide-foreur à squelette, aux proportions du personnage du jeu, avec les vraies postures et les vrais bras de la scène (scene.js). */
async function avecSquelette(ch) {
  const { Chantier } = await import('../js/scene.js'), o = ch.aide, modele = G(), os = {}, monde = {}, s = Math.sin(0.62), c = Math.cos(0.62);
  const os1 = (nom, parent, x, y, z) => { const b = os[nom] = G(); b.name = nom; monde[nom] = [x, y, z]; const q = monde[parent] || [0, 0, 0]; b.position.set(x - q[0], y - q[1], z - q[2]); (os[parent] || modele).add(b); };
  os1('pelvis', '', 0, 0.93, 0); os1('spine_01', 'pelvis', 0, 1.02, 0); os1('spine_03', 'spine_01', 0, 1.2, 0); os1('neck_01', 'spine_03', 0, 1.42, 0);
  for (const [k, d] of [['_l', 1], ['_r', -1]]) {   // exporté bras écartés
    os1('upperarm' + k, 'spine_03', 0.17 * d, 1.38, 0); os1('lowerarm' + k, 'upperarm' + k, (0.17 + 0.26 * s) * d, 1.38 - 0.26 * c, 0); os1('middle_01' + k, 'lowerarm' + k, (0.17 + 0.61 * s) * d, 1.38 - 0.61 * c, 0);
    os1('thigh' + k, 'pelvis', 0.09 * d, 0.9, 0); os1('calf' + k, 'thigh' + k, 0.09 * d, 0.49, 0); os1('foot' + k, 'calf' + k, 0.09 * d, 0.09, 0); os1('ball' + k, 'foot' + k, 0.09 * d, 0.03, 0.14);
  }
  o.add(modele); for (const n of ['posture', 'prise', 'coteGauche', 'mainsSur', 'hauteurOs']) ch[n] = Chantier.prototype[n];
  Object.assign(o.userData, { modele, os, repos: new Map(Object.values(os).map(b => [b, b.quaternion.clone()])), leve: 0 }); ch.posture(o, 'debout');
  o.userData.pieds = ['foot_l', 'foot_r', 'ball_l', 'ball_r'].map(n => ch.hauteurOs(o, os[n]));
  return os;
}
const joue = (p, s, dt = 0.05) => { for (let i = 0; i < Math.round(s / dt); i++) p.pas(dt); };
const lache = p => { p.cmd.joyG = p.cmd.joyD = 0; p.cmd.boutons.clear(); };
const tient = (p, bouton, s) => { p.cmd.boutons.add(bouton); joue(p, s); lache(p); joue(p, 0.6); };
const manette = (p, g, d, s) => { p.cmd.joyG = g; p.cmd.joyD = d; joue(p, s); lache(p); joue(p, 0.6); };
const T12 = ['air', 'eau', 'pompeEau', 'rapide', 'centreur', 'slips'];
/** Suit « Que faire ? » : tient la commande cerclée, fait signe à l'aide quand on le demande. Rend les consignes lues. */
function suis(p, jusqua, max = 400) {
  const lues = []; let t = 0;
  while (!jusqua() && (t += 0.05) < max) {
    lache(p);
    if (!p.aideM) {
      const [c, e] = touchesJustes(conseilAjout(p)); if (lues.at(-1) !== c) lues.push(c);
      assert.ok(typeof e === 'string' && !/[—–]|NaN|undefined/.test(c + e), `texte : ${c} | ${e}`);
      const V = visees(c, 'forage');
      if (/Faites signe/.test(c)) assert.equal(p.envoieAide(), null, 'signe demandé, aide refusé');
      else if (!/lâchez les joysticks/i.test(c) || V.length) {
        assert.ok(V.length, `aucune commande cerclée pour : ${c}`);
        const J = V.filter(v => v.startsWith('joy'));   // les manettes plutôt que l'avance rapide quand les deux sont offertes
        for (const v of (J.length ? J : V.slice(-1)).map(v => v.split(':')))
          if (v[0] === '12') p.cmd.boutons.add(`${T12[+v[1]]}:${v[2] === '0' ? 'haut' : 'bas'}`); else p.cmd[v[0]] = +v[1];
        if (/sans lâcher la rotation/.test(c)) p.cmd.joyD = 1;
      }
    }
    p.pas(0.05);
  }
  lache(p); joue(p, 0.6);
  assert.ok(jusqua(), `jamais atteint ; dernières consignes : ${lues.slice(-4).join(' / ')}`);
  return lues;
}
const fautes = p => p.bilan().liste.map(f => f.titre);

test('ajouter une tige : joué du début à la fin en suivant « Que faire ? », sans faute, avec une tige du rack', () => {
  const { p, ch, rackTiges, dits } = monte(), prise = tigeDuRack(ch), etapes = [];
  assert.equal(prise.name, 'tige 11');
  assert.deepEqual(p.avancement(), { ajout: true, mat: false, sur: 4, fait: 0, atteint: false, fautes: 0 });
  p.onEvenement = e => { if (MESSAGES_AJOUT[e]) etapes.push(e); };
  const lues = suis(p, () => p.avancement().atteint);
  assert.deepEqual(etapes, ['saverCasse', 'saverLibre', 'tigeEngagee', 'jointsSerres', 'foreReprise']);
  assert.match(lues[0], /^Course finie : la coche de la tige est à la table\. Maintenant, fermez les slips/);
  // la tige vissée au train est celle qui était au rack, le rack en a une de moins, toutes les autres sont là
  assert.equal(p.tiges.length, 6); assert.equal(p.tiges[5].mesh, prise); assert.equal(rackTiges.userData.prochain, 11);
  assert.equal(rackTiges.children.length, 11); assert.ok(!rackTiges.children.includes(prise));
  assert.equal(p.saver.e, TOURS); assert.ok(p.joints.every(j => j.e === TOURS));
  assert.ok(Math.abs(p.tiges[5].x - p.tiges[4].x - L_TIGE) < 1e-9, 'épaulement contre épaulement');
  assert.ok(p.s.profondeur >= 0.05);
  // l'aide est revenu à plus de 1,5 m : la machine peut bouger
  assert.equal(p.tropPres(), null); assert.equal(ch.aide.userData.enMarche, false);
  const b = p.bilan(); assert.equal(b.fautes, 0); assert.equal(b.gestes.length, 5); assert.match(b.gestes.join(), /engagée à la main par l'aide-foreur/);
  assert.ok(!dits.some(t => /la machine s'arrête là/.test(t)), 'la machine dévisse la tête jusqu\'au bout : ce n\'est pas une faute ici');
  // on refore jusqu'à la fin de la course, puis on en ajoute une autre
  suis(p, () => p.tiges.length === 7 && p.joints.every(j => j.e === TOURS) && p.tenue < 0, 900);
  assert.equal(rackTiges.userData.prochain, 10); assert.equal(p.bilan().fautes, 0);
});

test('sens de la rotation, vu d\'en haut : à gauche pour dévisser, à droite pour visser et forer, l\'aide comme la machine', () => {
  // angle positif : à gauche (convention de cycle.js et manoeuvre.js, qui dévissent la tête et la tige à +7 tours)
  const { p } = monte(), vus = { devisse: new Set(), tete: new Set(), aide: new Set(), train: new Set() }, pas = p.pas.bind(p);
  const note = (nom, d) => { if (Math.abs(d) > 1e-6 && Math.abs(d) < 1) vus[nom].add(d > 0 ? 'gauche' : 'droite'); };
  p.pas = dt => {
    const M = p.aideM?.M, n = p.tiges.length, haut = p.tiges.at(-1), ang = p.s.ang, spin = haut.spin, main = M && p.etapeAide().titre === 'Engager à la main' ? M.tige.mesh.rotation.y : null;
    pas(dt);
    if (main !== null && p.aideM && p.etapeAide().titre === 'Engager à la main') note('aide', M.tige.mesh.rotation.y - main);
    if (p.cmd.joyD) note(p.cmd.joyD < 0 ? 'devisse' : 'tete', p.s.ang - ang); if (p.cmd.joyD > 0 && p.tiges.length === n) note('train', haut.spin - spin);
  };
  suis(p, () => p.avancement().atteint);
  assert.deepEqual(Object.fromEntries(Object.entries(vus).map(([k, v]) => [k, [...v].join()])), { devisse: 'gauche', tete: 'droite', aide: 'droite', train: 'droite' });
});

test('signe fait trop tôt : l\'aide ne vient pas, et la raison dit quoi faire', () => {
  const { p } = monte(), refus = m => assert.match(p.envoieAide() || 'accepté', m);
  refus(/vissée au train : fermez les slips sur la coche, puis dévissez-la/);
  tient(p, 'slips:haut', 1.5); assert.equal(p.tenue, 4); refus(/vissée au train/);
  manette(p, 0, -1, 8); assert.equal(p.saver.e, 0);
  refus(/ne passe pas sous la tête : montez la tête de 1,\d\d m/);
  // montée avec l'avance rapide tenue trop longtemps : en haut de sa course, l'aide ne peut pas y lever la tige
  tient(p, 'rapide:bas', 8); refus(/Tête trop haute .* Descendez la tête de 0,\d\d m/);
  assert.match(conseilAjout(p)[0], /^Tête trop haute pour l'aide-foreur\. Descendez-la : joystick gauche vers le bas/);
  suis(p, () => p.ajout.peut() === null);
  p.cmd.boutons.add('air:haut'); joue(p, 0.1); lache(p); refus(/^Fermez d'abord l'air/); assert.match(conseilAjout(p)[0], /^Fermez l'air du marteau/);
  tient(p, 'air:bas', 0.1);
  p.cmd.joyD = 1; joue(p, 0.5); refus(/au neutre d'abord \(point 22\)/); lache(p); joue(p, 2);
  assert.equal(p.envoieAide(), null); refus(/déjà à la tige/);
  assert.deepEqual(fautes(p), [], 'un signe refusé n\'est pas une faute');
});

test('commande touchée pendant que l\'aide porte la tige : refusée, faute au bilan, et l\'exercice continue', () => {
  const { p } = monte(); suis(p, () => !!p.aideM); joue(p, 12);
  const avant = { dx: p.s.dx, ang: p.s.ang, tables: p.s.tables };
  assert.equal(p.etapeAide().titre, ETAPES_AJOUT[2].titre);
  p.cmd.joyG = -1; joue(p, 1); lache(p); p.cmd.boutons.add('slips:bas'); joue(p, 1); lache(p); joue(p, 0.5);
  assert.deepEqual({ dx: p.s.dx, ang: p.s.ang, tables: p.s.tables }, avant, 'rien ne bouge');
  assert.deepEqual(fautes(p), ['Commande touchée pendant que l\'aide-foreur manipulait la tige']);
  suis(p, () => p.avancement().atteint); assert.equal(p.tiges.length, 6);
  assert.match(p.bilan().regles.join(), /PRO-OP-ITH-001/);
});

test('slips ouverts avant de visser : la consigne ramène le train dans les slips', () => {
  const { p, dits } = monte(); suis(p, () => p.partie.gestes.tigeEngagee === 1); dits.length = 0;
  tient(p, 'slips:bas', 1.5); assert.equal(p.tenue, -1);
  assert.deepEqual(dits.map(t => t.split(' : ')[0]), ['Slips ouverts']); assert.deepEqual(fautes(p), ['Slips ouverts sur un train que rien ne tient']);
  assert.match(conseilAjout(p)[0], /^La tige du bas n'est plus tenue\. Avant de visser, fermez les slips/);
  const x = p.tiges[4].x; suis(p, () => p.tenue === 4); assert.ok(Math.abs(p.tiges[4].x - x) < 0.035);
  suis(p, () => p.avancement().atteint); assert.equal(p.bilan().fautes, 1, 'la consigne suivie jusqu\'au but ne coûte rien de plus');
});

test('air ouvert quand la tête se dévisse, puis foration sur un joint pas serré : dit, au bilan, et rien ne passe pour réussi', () => {
  const { p, dits } = monte(), rien = () => !Object.keys(p.partie.gestes).includes('foreReprise');
  suis(p, () => p.tenue === 4); for (const b of ['air:haut', 'eau:haut']) tient(p, b, 0.2); dits.length = 0; manette(p, 0, -1, 2);
  assert.match(dits.join(' | '), /^Joint cassé, air ou eau ouverts : relâchez la rotation, puis fermez l'air et l'eau\.$/); assert.equal(p.bilan().fautes, 1);
  suis(p, () => p.partie.gestes.jointsSerres === 1); assert.equal(p.bilan().fautes, 1);
  // les deux joints serrés, il dévisse un peu le joint du bas, ouvre les slips et refore 20 cm : le but n'est pas atteint
  manette(p, 0, -1, 2); assert.ok(p.joints[4].e < TOURS); tient(p, 'slips:bas', 1.5); for (const b of ['air:haut', 'eau:haut']) tient(p, b, 0.2); const f = p.bilan().fautes; dits.length = 0;
  p.cmd.joyD = 1; p.cmd.joyG = -1; joue(p, 40); lache(p); joue(p, 1);
  assert.ok(p.s.profondeur >= 0.1, `${p.s.profondeur} m`); assert.equal(dits.filter(t => /^Un joint n'est pas serré à fond : ne forez pas/.test(t)).length, 1); assert.equal(p.bilan().fautes, f + 1);
  assert.ok(rien(), 'foration reprise : pas sur un joint pas serré'); assert.ok(!p.bilan().gestes.some(g => /m forés/.test(g))); assert.equal(p.avancement().atteint, false);
  suis(p, () => p.avancement().atteint); assert.ok(p.joints.every(j => j.e === TOURS)); assert.ok(p.bilan().gestes.some(g => /^0,\d\d m forés$/.test(g)));
});

test('slips ouverts avec un joint pas serré : on ne fore pas, on reprend le train et on finit de visser', () => {
  const { p } = monte(); suis(p, () => p.tiges.length === 6 && p.joints[4].e > 2); assert.ok(p.joints[4].e < TOURS);
  tient(p, 'slips:bas', 1.5); assert.match(conseilAjout(p)[0], /^Ne forez pas\. Lâchez les joysticks et fermez les slips/);
  assert.equal(p.avancement().fait, 2, 'les joints ne comptent pas comme serrés');
  manette(p, 1, 0, 3); assert.match(conseilAjout(p)[0], /^Ne forez pas\. Descendez le train de 0,\d\d m : joystick gauche vers le bas/);
  suis(p, () => p.avancement().atteint); assert.ok(p.joints.every(j => j.e === TOURS));
});

test('rotation inverse au lieu de visser : dit tout de suite, faute au bilan, la tige reste debout et se revisse', () => {
  const { p, dits } = monte(); suis(p, () => p.partie.gestes.tigeEngagee === 1 && /^Tige posée/.test(conseilAjout(p)[0]));
  manette(p, 0, -1, 4); assert.ok(dits.some(t => /^Rotation inverse : la tige se dévisse de la tête/.test(t)));
  assert.equal(p.saver.e, 0); assert.equal(p.tiges.length, 6); const x = p.tiges[5].x;
  assert.match(p.envoieAide(), /déjà posée sur celle des slips : descendez la tête dessus/);
  manette(p, 1, 0, 2); assert.equal(p.tiges[5].x, x, 'la tige ne suit pas la tête');
  assert.match(conseilAjout(p)[0], /^La tête a lâché la tige/);
  suis(p, () => p.avancement().atteint); assert.deepEqual(fautes(p), ['Rotation inverse au lieu de visser la tige']);
});

test('reforer sans eau : la faute est au bilan, et l\'exercice se finit une fois l\'eau ouverte', () => {
  const { p } = monte(); suis(p, () => p.partie.gestes.jointsSerres === 1 && p.tenue < 0 && p.s.tables >= 0.95);
  tient(p, 'slips:bas', 0.3); tient(p, 'air:haut', 0.1); assert.match(conseilAjout(p)[0], /^Ouvrez l'eau/);
  p.cmd.joyD = 1; joue(p, 12); lache(p); joue(p, 1);
  assert.deepEqual(fautes(p), ['Forage sans eau : poussière de silice']);
  p.demarre(); suis(p, () => p.avancement().atteint && p.s.eau); assert.equal(p.bilan().fautes, 1);
});

test('retour au menu pendant que l\'aide travaille : la tige est au mât, l\'aide à sa place, rien en double', () => {
  for (const s of [2, 9, 14, 24, 30]) {
    const { p, ch, rackTiges } = monte(); suis(p, () => !!p.aideM); joue(p, s); p.termineAide();
    assert.equal(p.aideM, null); assert.equal(p.tiges.length, 6); assert.equal(rackTiges.children.length, 11); assert.equal(p.tropPres(), null);
    assert.equal(p.tiges[5].g.parent, p.tiges[4].g.parent); assert.ok(!ch.scene.children.includes(p.tiges[5].g));
    suis(p, () => p.avancement().atteint);
  }
});

test('rack vide de tiges à prendre : dit, sans impasse muette', () => {
  const { p, rackTiges } = monte(); rackTiges.userData.prochain = 8;   // les suivantes sont fondues dans le décor
  suis(p, () => /^Plus de tige à prendre au rack/.test(conseilAjout(p)[0])); assert.match(p.envoieAide(), /^Plus de tige/);
  // on en voit encore huit au rack : l'écran dit pourquoi l'aide ne les prend pas, et par où sortir
  assert.deepEqual(conseilAjout(p), ['Plus de tige à prendre au rack : celles qui restent font partie du décor. L\'exercice s\'arrête ici.', '« Menu » montre le bilan.']); assert.match(p.envoieAide(), /: celles qui restent font partie du décor\.$/);
  rackTiges.userData.prochain = 0; assert.deepEqual(conseilAjout(p), ['Plus de tige à prendre au rack. L\'exercice s\'arrête ici.', '« Menu » montre le bilan.']); assert.equal(p.envoieAide(), 'Plus de tige à prendre au rack.');
});

test('rack rangé dans le dos du foreur : l\'aide ne se tient pas dans lui, on dit quoi déplacer ; rack éloigné, l\'exercice continue', () => {
  const { p, ch, rackTiges } = monte(), f = new SolidePieton().personne(ch.foreur); ch.obstacles = () => { f.suit(); return [f]; };
  suis(p, () => /Faites signe/.test(conseilAjout(p)[0]));
  const w = tigeDuRack(ch).getWorldPosition(new THREE.Vector3()); ch.foreur.position.set(w.x + 0.08, 0, w.z - 0.4); ch.scene.updateMatrixWorld(true);
  assert.deepEqual(conseilAjout(p), ['Pas de place devant le rack pour l\'aide-foreur : le foreur y est. Déplacez ou tournez le rack.', '« Menu », puis « Aménager la place de travail ». La foreuse garde son état.']);
  assert.match(p.envoieAide(), /le foreur y est\. Déplacez ou tournez le rack\. « Menu »/); assert.equal(p.aideM, null); assert.equal(rackTiges.userData.prochain, 12);
  const z = rackTiges.position.z; rackTiges.position.x += 2; rackTiges.position.z = -2.4; ch.scene.updateMatrixWorld(true); assert.match(conseilAjout(p)[0], /la paroi est trop près/, 'rack tourné vers la paroi');
  rackTiges.position.z = z; ch.scene.updateMatrixWorld(true); assert.match(conseilAjout(p)[0], /Faites signe/); suis(p, () => p.avancement().atteint); assert.equal(p.bilan().fautes, 0);
});

test('dernière tige à prendre : le but atteint n\'invite pas à en ajouter une autre', () => {
  for (const [prochain, dit] of [[10, /puis ajouter une autre tige\.$/], [9, /jusqu'à la fin de la course\. C'était la dernière tige à prendre au rack\.$/]]) {
    const { p, rackTiges } = monte(); rackTiges.userData.prochain = prochain; suis(p, () => p.avancement().atteint); assert.match(conseilAjout(p)[1], dit);
  }
});

test('menu, « Que faire ? » et bilan : le départ existe, et « Mât couché » mène à la suite', async () => {
  const lis = f => readFile(new URL('../' + f, import.meta.url), 'utf8'), [html, main, pil] = await Promise.all(['index.html', 'js/main.js', 'js/piloter.js'].map(lis));
  assert.match(html, /<button id="btn-piloter-ajout" type="button"[^>]*>Ajouter une tige<\/button>/);
  assert.match(main, /installeDepartAjout\(\{ tuile: \$\('#btn-piloter'\)/);
  assert.match(pil, /if \(p\.ajout\) return conseilAjout\(p\);/);
  assert.match(pil, /Suite : le marteau et la bit, puis les tiges/); assert.match(pil, /btnSuite\.hidden = !\(b\.mat && b\.atteint\)/);
  assert.match(pil, /bas\.append\(suite, pied\); carte\.append\(contenu, bas\)/, 'la suite est au pied de la fenêtre, avec les autres boutons, visible sans défiler');
});

test('départ au menu : l\'exercice s\'ouvre ; un autre exercice ou un cycle commencé demande un second toucher, qui repart à neuf', () => {
  const etat = { prend: false, ajout: null }, dit = [], repart = []; let ecoute, ouvre = 0, t = 0, cycle = false, la = true;
  const forage = { id: 'btn-piloter-forage' };
  installeDepartAjout({ tuile: { addEventListener: (n, f, capture) => { assert.equal(n, 'click'); assert.equal(capture, true); ecoute = f; }, querySelector: () => forage },
    pilote: () => etat, empeche: () => la ? null : 'La foreuse est retirée', commence: () => cycle, repart: id => repart.push(id), entre: () => ouvre++, toast: m => dit.push(m), horloge: () => t });
  /** Touche un bouton de la tuile (null : la tuile elle-même) ; vrai si le départ d'origine n'est pas dérangé. */
  const touche = id => { let arrete = false; ecoute({ target: { closest: () => id && { id } }, stopImmediatePropagation: () => { arrete = true; } }); return !arrete; };
  // chantier neuf : les deux départs d'origine ne sont pas touchés, le nouveau s'ouvre
  assert.ok(touche('btn-piloter-forage')); assert.ok(touche('btn-piloter-transport')); assert.ok(touche(null)); assert.equal(ouvre, 0);
  assert.ok(!touche('btn-piloter-ajout')); assert.equal(ouvre, 1);
  // foreuse retirée, puis cycle de tiges commencé : le message, puis le second toucher ; trop tard, le message revient
  la = false; touche('btn-piloter-ajout'); assert.match(dit.pop(), /retirée/); la = true; cycle = true;
  touche('btn-piloter-ajout'); assert.match(dit.pop(), /cycle de tiges est commencé/); t = 10001; touche('btn-piloter-ajout'); assert.equal(dit.length, 1); assert.deepEqual(repart, []);
  t += 9000; touche('btn-piloter-ajout'); assert.deepEqual(repart, ['btn-piloter-ajout']); cycle = false;
  // autre exercice à la console, puis l'inverse : on ajoute une tige, et on touche un autre départ ou la tuile
  etat.prend = true; t += 20000; dit.length = 0; touche('btn-piloter-ajout'); assert.match(dit.pop(), /autre exercice est commencé/);
  etat.ajout = {}; touche('btn-piloter-ajout'); assert.equal(ouvre, 2, 'même exercice : la console reprend');
  for (const id of ['btn-piloter-transport', null]) { t += 20000; repart.length = 0; assert.ok(!touche(id)); assert.match(dit.pop(), /autre exercice/); touche(id); t += 400; touche(id); assert.deepEqual(repart, [], 'double toucher : l\'avertissement reste, la partie aussi'); t += 700; touche(id); assert.deepEqual(repart, [id || 'btn-piloter-forage']); }
  // deux boutons différents touchés de suite : chacun demande son second toucher
  t += 20000; repart.length = 0; touche('btn-piloter-transport'); touche(null); assert.deepEqual(repart, []); assert.equal(ouvre, 2);
});

test('au rack, prendre une tige ou la ranger : les bottes restent où elles se posent, hors des tiges, et les mains tiennent la tige', async () => {
  const { sortieTige } = await import('../js/manoeuvre.js'), monde = o => o.getWorldPosition(new THREE.Vector3());
  const suit = (os, ch, M, tige, ta, tb, nom) => {   // de ta (posé devant le rack) à tb (il repart)
    const pieds = ['foot_l', 'foot_r', 'ball_l', 'ball_r'], devant = 2 - 0.045; let ou = null, pose = null;   // devant des tiges, à leur pied (rack réduit)
    for (let t = ta; t <= tb + 1e-9; t += 0.05) {
      M.poser(Math.min(t, tb)); ch.scene.updateMatrixWorld(true); const P = pieds.map(n => monde(os[n])); ou ||= P;
      P.forEach((q, i) => assert.ok(Math.hypot(q.x - ou[i].x, q.z - ou[i].z) < 0.02, `${nom}, ${t.toFixed(2)} s : ${pieds[i]} glisse de ${(100 * Math.hypot(q.x - ou[i].x, q.z - ou[i].z)).toFixed(0)} cm`));
      for (const q of P.slice(2)) assert.ok(q.z + 0.09 < devant, `${nom}, ${t.toFixed(2)} s : le bout de la botte est dans les tiges`);
      const w = tige.getWorldPosition(new THREE.Vector3()), ax = new THREE.Vector3(0, 1, 0).applyQuaternion(tige.getWorldQuaternion(new THREE.Quaternion())), d = ch.prise(ch.aide).sub(w); d.addScaledVector(ax, -d.dot(ax));
      if (t > ta + 0.85 && t < tb - 0.65) assert.ok(d.length() < 0.03, `${nom}, ${t.toFixed(2)} s : les mains sont à ${(100 * d.length()).toFixed(0)} cm de la tige`);
      if (pose) assert.ok(monde(os.neck_01).distanceTo(pose) < 0.12, `${nom}, ${t.toFixed(2)} s : le corps saute`); pose = monde(os.neck_01);
    }
  };
  { const { p, ch } = monte(), os = await avecSquelette(ch); suis(p, () => !!p.aideM); const M = p.aideM.M, E = M.ETAPES; suit(os, ch, M, M.tige.g, E[1].t, E[2].t, 'prendre'); }
  { const { p, ch, rackTiges } = monte(), os = await avecSquelette(ch), h = p.tiges.at(-1); rackTiges.userData.prochain = 11; rackTiges.children[11].visible = false;
    const M = sortieTige(ch, p.anim, { G: h.g, mesh: h.mesh, xh0: h.x, dx: p.s.dx, ang: p.s.ang, spin0: 0, tours: 1 }), E = M.ETAPES; for (let t = 0; t < E[5].t; t += 0.1) M.poser(t);
    suit(os, ch, M, h.g, E[5].t, E[6].t + 0.6, 'ranger'); }
});

test('dernier pas avant le rack, pas de recul : un pied reste posé pendant que l\'autre passe, aucun ne traîne au sol', async () => {
  const { trajet } = await import('../js/manoeuvre.js'), { ch } = monte(), os = await avecSquelette(ch), o = ch.aide, v = () => new THREE.Vector3();
  const base = ['foot_l', 'foot_r', 'ball_l', 'ball_r'].map(n => os[n].getWorldPosition(v()).y - o.position.y);
  for (const [L, recule, nom] of [[0.17, false, 'porte'], [0.5, true, 'porte'], [0.97, true, 'debout'], [0.97, false, 'debout']]) {
    const P = new THREE.Vector3(9.4, 0, 1.2), Q = P.clone().add(new THREE.Vector3(0, 0, recule ? -L : L)), T = trajet(P, Q, 0, 0, 0.5, recule), F = { l: [], r: [] }; let fin = null;
    for (let i = 0, n = Math.ceil(T.D * 60); i <= n; i++) { const e = T.en(T.D * i / n); o.position.copy(e.pos); o.rotation.set(0, e.yaw, 0); ch.posture(o, nom, e.pas, null, 0, e.amp); fin = e; for (const c of ['l', 'r']) { const p = os['foot_' + c].getWorldPosition(v()); F[c].push({ z: p.z, h: p.y - o.position.y - base[0] }); } }
    const titre = `${(L * 100).toFixed(0)} cm ${recule ? 'à reculons' : 'vers l\'avant'}`, sens = recule ? -1 : 1; let glisse = 0, bas = 9;
    for (let i = 1; i < F.l.length; i++) { const a = Math.abs(F.l[i].z - F.l[i - 1].z), b = Math.abs(F.r[i].z - F.r[i - 1].z); glisse += Math.min(a, b);   // celui qui porte bouge le moins
      for (const c of ['l', 'r']) assert.ok(Math.abs(F[c][i].z - F[c][i - 1].z) < 0.035, `${titre} : un pied saute`); }
    assert.ok(glisse < 0.02, `${titre} : le pied qui porte glisse de ${(glisse * 100).toFixed(1)} cm`);
    for (const c of ['l', 'r']) { const f = F[c], haut = Math.max(...f.map(p => p.h)); assert.ok(haut > 0.035 && haut < 0.08, `${titre} : pied levé de ${(haut * 100).toFixed(1)} cm`); assert.ok(Math.abs((f.at(-1).z - f[0].z) * sens - L) < 0.01, `${titre} : chaque pied arrive avec le corps`);
      // au milieu de sa course, il n'est plus au sol
      const m = f.filter(p => { const k = (p.z - f[0].z) * sens / L; return L < 0.6 && k > 0.2 && k < 0.8; }); for (const p of m) bas = Math.min(bas, p.h); }
    if (L < 0.6) assert.ok(bas > 0.015, `${titre} : le pied passe à ${(bas * 100).toFixed(1)} cm du sol`); assert.ok(Math.abs(fin.pos.z - Q.z) < 1e-6);
  }
});
