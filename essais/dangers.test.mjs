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
  r55.add(piece(16.52)); ch.equipements.push({ id: 'r55', racine: r55 });
  ch.barricade = acteurs.barricade.objet; ch.barricade.add(piece(21.59));   // bords mesurés dans la scène : 16,57 et 21,54 m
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
