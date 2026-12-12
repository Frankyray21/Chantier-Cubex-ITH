// Essais des obstacles du visiteur à pied (js/solides.js). L'emprise d'une machine se calcule sur tous ses sommets :
// depuis la v72, ils sont lus directement dans les tableaux quand l'attribut est ordinaire ; sinon la boucle d'origine
// (un appel de three par sommet) reste en service.
//  1) une boîte posée entre la hauteur du genou et celle de la tête donne l'emprise attendue ; ce qui est au ras du
//     sol ou au-dessus de la tête ne compte pas ;
//  2) lecture directe et boucle d'origine donnent exactement la même emprise, pour toutes les sortes de tableaux
//     (flottants, entiers compactés normalisés ou non), des pièces cachées ou hors boîte, des repères tournés ;
//  3) la boîte suit la machine déplacée.
//   node --test essais/solides.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Solide, GENOU, TETE } from '../js/solides.js';

const alea = (() => { let s = 1909; return () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296; })();
// même attribut, mais avec une lecture redéfinie : le module rapide le laisse à la boucle d'origine
class Lent extends THREE.BufferAttribute { getX(i) { return super.getX(i); } }
const lent = a => new Lent(a.array, a.itemSize, a.normalized);

test('une boîte à hauteur d\'homme : son emprise au sol, avec la marge', () => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 0.8)); m.position.set(5, 1, -1); m.updateMatrixWorld(true);
  const s = new Solide().calcule(m, 0.05);
  assert.equal(s.actif, true);
  // sommets en flottants simples : à un millionième près
  for (const [v, attendu] of [[s.local.min.x, -1.05], [s.local.max.x, 1.05], [s.local.min.z, -0.45], [s.local.max.z, 0.45]]) assert.ok(Math.abs(v - attendu) < 1e-6, `${v} au lieu de ${attendu}`);
  assert.equal(s.touche(5, -1, 0.2), true); assert.equal(s.touche(6.2, -1, 0.2), true); assert.equal(s.touche(6.3, -1, 0.2), false);
  // au ras du sol (sous le genou) ou au-dessus de la tête : ne ferme pas le passage
  for (const y of [GENOU - 0.3, TETE + 0.4]) {
    const bas = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1)); bas.position.set(0, y, 0); bas.updateMatrixWorld(true);
    assert.equal(new Solide().calcule(bas).actif, false, `pièce à ${y} m`);
  }
});

function machine(sorte) {
  const racine = new THREE.Group();
  racine.position.set(alea() * 6, alea() * 0.4, alea() * 3 - 1.5); racine.rotation.set(0, alea() * 6.28, sorte % 3 === 0 ? 0.2 : 0); racine.scale.setScalar(0.6 + alea());
  const types = [Float32Array, Int16Array, Uint16Array, Int8Array, Uint8Array, Float64Array, Int32Array];
  let parent = racine;
  for (let k = 0; k < 7; k++) {
    const Type = types[(k + sorte) % types.length], normalise = Type !== Float32Array && Type !== Float64Array && (k + sorte) % 2 === 0;
    const t = k % 4 === 3 ? 4 : 3, n = k === 5 ? 0 : 20 + Math.floor(alea() * 200), a = new Type(n * t);
    const etendue = normalise ? (Type.name.startsWith('U') ? 2 ** (8 * Type.BYTES_PER_ELEMENT) : 2 ** (8 * Type.BYTES_PER_ELEMENT - 1)) : (Type === Float32Array || Type === Float64Array ? 3 : 3);
    for (let i = 0; i < a.length; i++) a[i] = (alea() - (Type.name.startsWith('U') ? 0 : 0.5)) * etendue * (Type === Float32Array || Type === Float64Array ? 1 : normalise ? 0.999 : 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, t, normalise));
    const m = new THREE.Mesh(g); m.position.set(alea() * 2 - 1, alea() * 2, alea() * 2 - 1); m.rotation.set(alea(), alea(), alea()); m.scale.set(0.5 + alea(), 0.5 + alea(), 0.5 + alea());
    if (k === 2) m.visible = false; if (k === 4) m.userData.horsBoite = true;
    parent.add(m); if (k % 3 === 1) parent = m;   // quelques pièces portées par d'autres
  }
  racine.updateMatrixWorld(true);
  return racine;
}
const lente = racine => { const c = racine.clone(true); c.traverse(o => { if (o.isMesh) { o.geometry = o.geometry.clone(); o.geometry.setAttribute('position', lent(o.geometry.attributes.position)); } }); c.updateMatrixWorld(true); return c; };
const memeBoite = (a, b, quoi) => {
  for (const k of ['min', 'max']) for (const c of ['x', 'y', 'z']) assert.ok(Object.is(a.local[k][c], b.local[k][c]), `${quoi} : ${k}.${c} : ${a.local[k][c]} ≠ ${b.local[k][c]}`);
  assert.equal(a.actif, b.actif, quoi + ' : actif'); assert.deepEqual(a.inv.elements, b.inv.elements, quoi + ' : repère');
};

test('lecture directe des sommets : exactement l\'emprise de la boucle d\'origine', () => {
  let actifs = 0;
  for (let sorte = 0; sorte < 60; sorte++) {
    const A = machine(sorte), B = lente(A), marge = sorte % 2 ? 0.05 : 0;
    const a = new Solide().calcule(A, marge), b = new Solide().calcule(B, marge);
    memeBoite(a, b, `machine ${sorte}`); if (a.actif) actifs++;
    // dans le repère d'une autre pièce (aménagement : la boîte d'un groupe dans le repère de son enveloppe)
    const ra = A.children[0], rb = B.children[0];
    memeBoite(new Solide().calcule(A, marge, ra), new Solide().calcule(B, marge, rb), `machine ${sorte}, repère d'une pièce`);
  }
  assert.ok(actifs > 40, `seulement ${actifs} machines avec une emprise`);
});

test('valeurs non numériques ou infinies dans les sommets : même emprise que la boucle d\'origine', () => {
  for (const special of [NaN, Infinity, -Infinity, -0]) {
    const pos = new Float32Array(90).map(() => alea() * 2); pos[7] = special; pos[40] = special;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const A = new THREE.Mesh(g); A.updateMatrixWorld(true);
    memeBoite(new Solide().calcule(A), new Solide().calcule(lente(A)), `valeur ${special}`);
  }
});

test('la boîte suit la machine déplacée', () => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)); m.position.set(0, 1, 0); m.updateMatrixWorld(true);
  const s = new Solide().calcule(m);
  assert.equal(s.touche(0, 0, 0.2), true); assert.equal(s.touche(4, 0, 0.2), false);
  m.position.set(4, 1, 0); m.updateMatrixWorld(true); s.suit();
  assert.equal(s.touche(0, 0, 0.2), false); assert.equal(s.touche(4, 0, 0.2), true);
});
