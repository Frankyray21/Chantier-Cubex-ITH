// Essais : ce que le jeu dit quand un geste libre est dangereux (js/arrosage.js, js/amenagement.js).
//  1) arroser : le jet sur une personne, sur le câble 600 V ou sur un compresseur électrique ;
//  2) aménager : une personne posée à moins de 1,5 m du mât (PRO-OP-ITH-004, point 15) ;
//  3) visite : « Dévisser la tige » ou « Replier le mât » avec quelqu'un dans cette zone, le joueur compris ;
//     et pendant qu'une manœuvre se joue : le joueur qui entre dans la zone arrête tout ;
//  4) visite : la règle qu'un objet de sécurité dit quand on le touche (js/regles.js) vient bien des fiches.
//   node --test essais/remarques.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./carte-import.mjs', import.meta.url);
const THREE = await import('../vendor/three.module.min.js');
const { Arrosage } = await import('../js/arrosage.js');
const { Amenagement, presDuMat, entreZone } = await import('../js/amenagement.js');

const bloc = (x, y, z, lx, ly, lz) => { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(lx, ly, lz)); m.position.set(x, y, z); g.add(m); g.updateMatrixWorld(true); return g; };
const personne = (x, z) => { const o = new THREE.Group(); o.position.set(x, 0, z); return o; };

test('jet : une personne, le câble ou un compresseur font réagir le jeu ; la foreuse et le sol, non', () => {
  const dits = [], aide = personne(9, 1), cable = bloc(10, 2.05, -2.6, 4, 0.17, 0.08);
  const r55 = { type: 'r55', racine: bloc(14, 1, 0.6, 5, 2, 2) }, cubex = { type: 'cubex', racine: bloc(4, 1, -0.4, 5, 2, 2) };
  const A = Object.assign(Object.create(Arrosage.prototype), { temps: 0, toast: t => dits.push(t), ch: { foreur: personne(4, 2), aide, acteurs: { cable_600v: { objet: cable } }, equipements: [cubex, r55] } });
  assert.equal(A._interdit(9.2, 1.3, 1.1), 'personne'); assert.equal(A._interdit(9.2, 0.02, 1.1), null, 'le sol à ses pieds'); assert.equal(A._interdit(9.8, 1.3, 1.1), null);
  assert.equal(A._interdit(10.5, 2.1, -2.58), 'cable'); assert.equal(A._interdit(10.5, 1.6, -2.6), null, 'la paroi, plus bas');
  assert.equal(A._interdit(11.6, 1, 0.6), 'machine'); assert.equal(A._interdit(6.4, 1, -0.4), null, 'la foreuse se lave');
  // jet tenu 20 s sur l'aide : la remarque revient toutes les 8 s, pas à chaque image
  for (let i = 0; i < 1200; i++) { A.temps += 1 / 60; A._surveille(9.1, 1.2, 1); }
  assert.equal(dits.length, 3); assert.match(dits[0], /personne/);
  r55.racine.visible = false; assert.equal(A._interdit(11.6, 1, 0.6), null, 'machine rangée');
  aide.visible = false; assert.equal(A._interdit(9.2, 1.3, 1.1), null, 'aide rangé');
});

test('aménager : la distance au mât est dite, avec la règle, quand on place une personne ou la foreuse', () => {
  let dit = null; const e = (type, x, z) => ({ id: type, type, racine: personne(x, z) });
  const aide = e('aide', 6.25, 0.5), foreur = e('foreur', 3.85, 2.15), cubex = e('cubex', 4, 0), bidon = e('bidon', 6.25, 0);
  for (const x of [aide, foreur, cubex, bidon]) x.racine.parent = {};
  // comme dans le jeu : l'axe des tiges est 60 cm devant le repère du mât
  const am = Object.assign(Object.create(Amenagement.prototype), { ch: { mat: new THREE.Vector3(6.25, 0, -0.38), animCubex: { axe: () => new THREE.Vector3(6.85, 1.1, -0.4) }, equipements: [aide, foreur, cubex, bidon] }, toast: t => { dit = t; } });
  am.distances(aide); assert.match(dit, /^Aide-foreur à 0,9 m du mât : trop près\..*1,5 m.*PRO-OP-ITH-004, point 15/);
  aide.racine.position.z = 1.1; am.distances(aide); assert.match(dit, /à moins de 1,5 m du mât : trop près/, '1,48 m ne se lit pas « 1,5 m »');
  aide.racine.position.z = 2; dit = null; am.distances(aide, false); assert.equal(dit, null, 'à l\'ajout, rien si la place est bonne'); am.distances(aide); assert.match(dit, /^Aide-foreur à 2,4 m du mât : c'est correct/);
  aide.racine.position.set(8, 0, -0.4); am.distances(aide); assert.match(dit, /^Aide-foreur à 1,2 m du mât : trop près/, 'mesuré depuis les tiges, pas depuis l\'arrière du mât (1,75 m)');
  aide.racine.position.set(6.25, 0, 2);
  dit = null; am.distances(bidon); assert.equal(dit, null, 'un bidon n\'est pas une personne'); am.distances(cubex); assert.equal(dit, null);
  aide.racine.position.set(6.25, 0, 0); am.distances(cubex); assert.match(dit, /^Aide-foreur à 0,4 m/, 'la foreuse posée sur quelqu\'un');
  dit = null; cubex.racine.visible = false; am.distances(aide); assert.equal(dit, null, 'pas de mât, pas de distance');
});

test('« chantier conforme » : seulement tant que rien n\'a changé de place, dans l\'appareil aussi', async () => {
  const e = (id, x, z, plus = {}) => { const r = personne(x, z); return { id, type: id, racine: r, origine: { p: r.position.clone(), q: r.quaternion.clone() }, ajoute: false, ...plus }; };
  const aide = e('aide', 12.15, 0, { travailleur: true }), r55 = e('r55', 0, 0), rodbot = e('rodbot', 9, 1, { ajoute: true }), L = [aide, r55];
  const am = Object.assign(Object.create(Amenagement.prototype), { ch: { equipements: L } }); assert.equal(am.modifie(), false);
  aide.racine.position.set(9, 0, 1.2); assert.equal(am.modifie(), true); aide.choisie = { p: aide.origine.p.clone(), q: aide.origine.q.clone() }; assert.equal(am.modifie(), false, 'laissé au rack par une manœuvre : la place choisie n\'a pas changé');
  aide.choisie.p.set(6.2, 0, 0.6); assert.equal(am.modifie(), true); aide.choisie.p.copy(aide.origine.p);
  r55.racine.rotation.y = 0.2; assert.equal(am.modifie(), true); r55.racine.rotation.y = 0; r55.racine.visible = false; assert.equal(am.modifie(), true, 'rangé'); r55.racine.visible = true;
  L.push(rodbot); assert.equal(am.modifie(), true, 'ajouté'); rodbot.racine.visible = false; assert.equal(am.modifie(), false, 'ajouté, puis retiré'); am.attendus = [{ type: 'rodbot' }]; assert.equal(am.modifie(), true, 'ajouté, encore en chargement');
  // l'étiquette de la visite passe par là, à l'ouverture et après chaque changement ; le menu ne promet plus un chantier conforme
  const { readFile } = await import('node:fs/promises'), lit = f => readFile(new URL('../' + f, import.meta.url), 'utf8'), main = await lit('js/main.js');
  assert.equal(main.match(/chantier conforme'/g).length, 1); assert.match(main, /const etiquette = am\.onFin = .*am\.modifie\(\) \? 'chantier modifié' : 'chantier conforme'/); assert.match(main, /enTransport = transport; etiquette\(\);/);
  assert.match(await lit('js/amenagement.js'), /this\.sauve\(\); this\.onFin\?\.\(\);/); assert.doesNotMatch((await lit('index.html')).match(/id="btn-visite"[^\n]*/)[0], /conforme/);
});

test('zone du mât : le joueur compte comme les deux travailleurs, et le mât couché sur tout son trajet', () => {
  const mat = new THREE.Vector3(6.25, 0, -0.38), ch = { mat, aide: personne(12.15, 0), foreur: personne(3.85, 2.15) }, loin = new THREE.Vector3(24.4, 1.7, 0.4);
  assert.equal(presDuMat(ch, mat.clone(), loin), null);
  assert.equal(presDuMat(ch, mat.clone(), new THREE.Vector3(6.25, 1.7, 0.02)), 'Vous êtes', 'joueur à 0,40 m du trou');
  assert.equal(presDuMat(ch, mat.clone(), new THREE.Vector3(6.25, 1.7, 1.2)), null, 'joueur à 1,58 m');
  const couche = new THREE.Vector3(3.2, 1.8, -0.38);   // mât couché vers l'arrière : son joint est loin du trou
  assert.equal(presDuMat(ch, couche, new THREE.Vector3(6.6, 1.7, 0.5)), 'Vous êtes', 'le mât va se relever ici'); assert.equal(presDuMat(ch, couche, loin), null, 'le foreur à sa console ne gêne pas');
  ch.aide.position.set(6.2, 0, 0.4); assert.equal(presDuMat(ch, mat.clone(), loin), 'L\'aide-foreur est'); ch.aide.visible = false; assert.equal(presDuMat(ch, mat.clone(), loin), null);
  ch.foreur.position.set(5.2, 0, -0.38); assert.equal(presDuMat({ aide: ch.aide, foreur: ch.foreur }, mat.clone(), loin), 'Le foreur est');
});

test('mât couché : avant de le relever, on contrôle la place où il se pose debout (mesuré dans la scène : 60 cm plus loin)', async () => {
  const ch = { mat: new THREE.Vector3(6.25, 0, -0.38) }, joueur = new THREE.Vector3(8, 1.7, -0.4), couche = new THREE.Vector3(6.24, 2.69, -0.4), debout = new THREE.Vector3(6.85, 1.12, -0.4);
  assert.equal(presDuMat(ch, couche, joueur), null, 'l\'axe actuel ne suffit pas : le pied passe à 1,04 m'); assert.equal(presDuMat(ch, debout, joueur), 'Vous êtes');
  const { readFile } = await import('node:fs/promises'), main = await readFile(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main.slice(main.indexOf('function lanceRepli()'), main.indexOf('btnRepli.onclick')), /zoneDuMat\('avant de bouger le mât', ch\.pilote\?\.cubex\.localToWorld\(ch\.pilote\.axe0\.clone\(\)\)\)/);
});

// le vrai code des boutons de manœuvre (js/main.js), sur une foreuse simplifiée : mêmes appels, même horloge arrêtée
async function commande() {
  const { readFile } = await import('node:fs/promises'), lit = f => readFile(new URL('../js/' + f, import.meta.url), 'utf8'), main = await lit('main.js');
  assert.match((await lit('scene.js')).replace(/\/\/.*/g, ''), /if \(this\.zoneOccupee\) dt = 0;\s*let derniere = false;/, 'scene.js : l\'horloge de la manœuvre s\'arrête');
  const el = {}, $ = q => (el[q] ||= { hidden: true, disabled: false, textContent: '', style: {}, classList: { toggle() { }, remove() { } }, querySelector: r => $(q + ' ' + r), replaceChildren(...n) { this.textContent = n.map(x => x.textContent ?? x).join(' · '); } });
  const debout = new THREE.Vector3(6.85, 0.52, -0.4), couche = new THREE.Vector3(6.24, 2.69, -0.4), E = [{ titre: 'Étape', texte: 'La machine bouge.' }], man = b => ({ bouton: b, fait: b + ' : fait', ETAPES: E, aide: b === 'Sortir la tige' });
  const c = { dits: [], etiquette: 0, file: ['Dévisser la tige', 'Sortir la tige', 'Tige suivante'].map(man), t: 0, tMat: 0, joue: null, mat: false, moi: new THREE.Vector3(10.85, 1.65, -0.4) };
  const ch = { mat: new THREE.Vector3(6.25, 0, -0.38), aide: personne(12.15, 0), foreur: personne(3.91, 1.55), pilote: { cubex: new THREE.Object3D(), axe0: debout.clone() },
    animCubex: { DUREE: 10, ETAPES: E, temps: () => c.t, etape: () => E[0], enCours: () => !!c.joue, derniere: () => null, prochaine: () => (c.joue ? null : c.file[0]), axe: () => (c.transport ? couche.clone() : debout.clone()), lance: () => { c.joue = c.file.shift(); c.t = 0; return true; } },
    repliCubex: { ETAPES: Array(7).fill(E[0]), transport: false, replie: () => !!c.transport && !c.mat, enCours: () => c.mat, etape: () => E[0], progres: () => c.tMat / 10, lance: () => (c.mat = true) } };
  const code = main.slice(main.indexOf('  const ac = ch.animCubex, cmd ='), main.indexOf('  // ---------- boutons ----------'));
  const B = new Function('ch', 'am', 'jeu', 'ctl', 'camera', '$', 'fr', 'majOmbres', 'document', 'presDuMat', 'entreZone', code + 'return { lanceDevissage, lanceRepli, majCommande };')(
    ch, { presents: () => [1], onFin: () => c.etiquette++ }, { mode: 'visite', toast: (t, ms, perime) => { c.dits.push(t); c.ecran = [...(c.ecran || []).filter(x => !perime?.test(x)), t]; } }, { actif: true }, { position: c.moi }, $, t => t, () => { }, { createElement: () => ({ textContent: '' }) }, presDuMat, entreZone);
  // une seconde de jeu : la machine avance (sauf zone occupée), puis le panneau se met à jour
  c.passe = (n = 1) => { for (let i = 0; i < n * 20; i++) { const dt = ch.zoneOccupee ? 0 : 0.05; if (c.joue && (c.t += dt) >= 10) c.joue = null; if (c.mat && (c.tMat += dt) >= 10) { c.mat = false; c.transport = false; } B.majCommande(0.05); } };
  c.a = x => c.moi.set(6.85 + x, 1.65, -0.4); c.texte = () => $('#commande-cubex .etape').textContent; c.ou = () => (c.mat ? c.tMat : c.t);
  return Object.assign(c, B, { ch });
}
test('1,5 m pendant la manœuvre : lancée à 4 m, le joueur qui avance à 0,7 m arrête tout ; elle reprend quand il recule', async () => {
  const c = await commande(), regle = /^⚠ Vous êtes à 0,7 m du mât : le foreur arrête tout\. Reculez à 1,5 m ou plus.*PRO-OP-ITH-004, point 15/;
  const essaie = (nom, lance) => {
    c.a(4); lance(); assert.ok(c.joue || c.mat, nom + ' : lancée à 4 m'); c.passe(2); c.dits.length = 0;
    c.a(0.7); c.passe(0.05); const t = c.ou(); c.passe(5);
    assert.equal(c.ou(), t, nom + ' : rien ne bouge'); assert.equal(c.dits.length, 1, nom + ' : un message, pas un par image'); assert.match(c.dits[0], regle, nom);
    assert.match(c.texte(), /^Manœuvre arrêtée · Vous êtes à 0,7 m du mât\./, nom + ' : le panneau le dit tant qu\'on y est');
    c.a(1.48); c.passe(0.1); assert.match(c.texte(), /à moins de 1,5 m du mât/, 'jamais « à 1,5 m du mât, reculez à 1,5 m »'); assert.equal(c.ou(), t);
    c.a(1.6); c.passe(1); assert.ok(c.ou() > t, nom + ' : elle reprend où elle en était'); assert.match(c.dits.at(-1), /^Zone du mât libre/); assert.equal(c.ecran.filter(x => /à 0,7 m du mât|Zone du mât libre/.test(x)).length, 1, nom + ' : « arrête tout » ne reste pas au-dessus de « reprend »'); assert.match(c.texte(), /La machine bouge/);
    c.passe(12); assert.ok(!c.joue && !c.mat, nom + ' : elle va au bout');
  };
  essaie('Dévisser la tige', c.lanceDevissage);
  // « Sortir la tige » : foreuse au neutre, l'aide y travaille ; le joueur à côté n'arrête rien
  c.dits.length = 0; c.a(0.7);
  // rack rangé dans le dos du foreur : l'aide se tenait dans lui ; le bouton dit quoi déplacer, comme à la console
  c.ch.pilote.placeAuRack = () => ['Pas de place devant le rack', 'Déplacez-le.']; c.lanceDevissage(); assert.ok(!c.joue); assert.deepEqual(c.dits.splice(0), ['Pas de place devant le rack Déplacez-le.']); c.ch.pilote.placeAuRack = () => null;
  c.lanceDevissage(); c.passe(12); assert.ok(!c.joue); assert.ok(!c.dits.some(t => /arrête/.test(t)), c.dits.join(' | '));
  essaie('Tige suivante', c.lanceDevissage);
  c.transport = c.ch.repliCubex.transport = true; assert.equal(c.etiquette, 0); essaie('Déplier le mât', c.lanceRepli);
  // l'étiquette de la visite disait encore « Cubex en position de transport » avec le mât debout
  assert.equal(c.etiquette, 1, 'relue une fois, le mât relevé'); assert.match(await (await import('node:fs/promises')).readFile(new URL('../js/main.js', import.meta.url), 'utf8'), /repliCubex\?\.replie\(\) === false \? 'Cubex, mât relevé' : 'Cubex en position de transport'/);
});

test('règle d\'un objet touché en visite : l\'objet existe, la procédure et le point cités sont ceux des fiches', async () => {
  const { readFile } = await import('node:fs/promises'), lit = f => readFile(new URL('../' + f, import.meta.url), 'utf8');
  const { REGLES } = await import('../js/regles.js'), { SCENARIOS } = await import('../js/dangers.js'), scene = await lit('js/scene.js');
  const D = JSON.parse(await lit('donnees/dangers_ith004.json')), fiches = Object.fromEntries((D.dangers || D).map(d => [d.id, d]));
  for (const [id, t] of Object.entries(REGLES)) {
    assert.ok(scene.includes(`acteur('${id}'`), id + ' : objet inconnu'); assert.ok(t.length <= 160, `${id} : ${t.length} caractères`);
    // fiches où cet objet est en cause (cibles ou pièces déplacées) : l'une d'elles porte la règle citée
    const siennes = Object.entries(SCENARIOS).filter(([, s]) => [...s.cibles, ...s.modifie].includes(id)).map(([d]) => fiches[d]);
    const texte = JSON.stringify(id === 'crochets_plastique' ? [fiches.D03] : siennes); assert.ok(texte.length > 10, id + ' : aucune fiche');
    const proc = t.match(/PRO-OP-ITH-\d+/); if (proc) assert.ok(texte.includes(proc[0]), `${id} : ${proc[0]} absent de ses fiches`); else assert.match(texte, /cadenassage foreuse CUBEX|STANDARD D'INSTALLATION/);
    for (const n of (t.match(/points? ([\d et]+)\)/)?.[1].match(/\d+/g) || [])) assert.ok((id === 'crochets_plastique' ? [fiches.D03] : siennes).some(f => new RegExp(`(^|\\D)${n}(\\D|$)`).test(f.regle.point)), `${id} : point ${n} absent de ses fiches`);
  }
});
