// Essais : ce qu'une partie ou une séance d'aménagement laisse derrière elle (js/dangers.js, js/amenagement.js).
//  1) la boîte invisible qui remplace un objet caché (whip check, cône, extincteur) rend sa géométrie et son matériau
//     à la carte graphique quand le chantier est remis en ordre ;
//  2) « Remettre le chantier d'origine » retire aussi l'emprise des machines ajoutées de la liste des obstacles.
//   node --test essais/memoire.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./carte-import.mjs', import.meta.url);
const THREE = await import('../vendor/three.module.min.js');
const { SCENARIOS } = await import('../js/dangers.js');
const { Amenagement } = await import('../js/amenagement.js');
const { Solide } = await import('../js/solides.js');

const boite = () => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());

test('erreurs « objet manquant » : la boîte invisible est libérée à la remise en ordre', () => {
  const acteurs = {}, scene = new THREE.Scene(), ch = { scene, acteurs, pickables: [], nettoyages: [], extincteur: boite() };
  for (const a of ['whip_bp', 'whip_hp', 'cone']) { acteurs[a] = { objet: boite() }; scene.add(acteurs[a].objet); }
  acteurs.extincteur = { objet: ch.extincteur }; scene.add(ch.extincteur);
  for (const id of ['D04', 'D05', 'D16', 'D18']) {
    SCENARIOS[id].applique(ch);
    const m = ch.pickables[0]; let libere = 0;
    assert.ok(m, id + ' : la place vide se touche');
    m.geometry.addEventListener('dispose', () => libere++); m.material.addEventListener('dispose', () => libere++);
    for (const f of ch.nettoyages) f(); ch.nettoyages = [];
    assert.equal(libere, 2, id + ' : géométrie et matériau libérés');
    assert.equal(ch.pickables.length, 0); assert.ok(!scene.children.includes(m));
  }
});

test('chantier d\'origine : plus aucun obstacle des machines ajoutées, ceux d\'origine restent', () => {
  const scene = new THREE.Scene(), ajoute = (type, plus) => { const r = new THREE.Group(); r.add(boite()); r.position.y = 1; scene.add(r); r.updateMatrixWorld(true);
    const e = { id: type, type, racine: r, solide: new Solide().calcule(r), origine: { p: r.position.clone(), q: r.quaternion.clone() }, ...plus }; ch.solides.push(e.solide); ch.equipements.push(e); return e; };
  const ch = { scene, solides: [], equipements: [] }, liste = ch.solides;   // le boyau tient la même liste : elle ne doit pas être remplacée
  const r55 = ajoute('r55', { ajoute: false });
  const am = Object.assign(Object.create(Amenagement.prototype), { ch, choisit() { }, fin() { }, majCatalogue() { }, toast() { } });
  for (let tour = 0; tour < 3; tour++) { ajoute('r110', { ajoute: true }); ajoute('rodbot', { ajoute: true }); am.origine(); }
  assert.equal(ch.solides, liste); assert.deepEqual(ch.solides, [r55.solide]); assert.deepEqual(ch.equipements, [r55]);
});
