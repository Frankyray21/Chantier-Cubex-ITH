// Essais de la fusion des index (vendor/BufferGeometryUtils.js, mergeGeometries, retouche v72) : les index des
// géométries fusionnées sont écrits directement dans un tableau typé, sans la liste JavaScript intermédiaire d'un
// nombre par index. Le résultat doit être celui de three : mêmes valeurs, même choix entre 16 et 32 bits (seuil de
// setIndex : une valeur de 65 535 ou plus), même classe d'attribut. La référence, ici, refait ce que faisait le code
// d'origine. Les index que la retouche ne connaît pas (entiers signés, normalisés, compte incohérent, entrelacés)
// gardent le chemin d'origine.
//   node --test essais/fusion-index.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const alea = (() => { let s = 65535; return () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296; })();
// ce que faisait mergeGeometries pour l'index (three r169)
function reference(geometries) {
  let indexOffset = 0; const mergedIndex = [];
  for (const g of geometries) { for (let j = 0; j < g.index.count; ++j) mergedIndex.push(g.index.getX(j) + indexOffset); indexOffset += g.attributes.position.count; }
  return new THREE.BufferGeometry().setIndex(mergedIndex).index;
}
function geometrie(nSommets, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nSommets * 3).map(() => alea()), 3));
  g.setIndex(index); return g;
}
const indexAlea = (Type, n, max) => new THREE.BufferAttribute(Type.from({ length: n }, () => Math.floor(alea() * max)), 1);
function compare(geometries, quoi) {
  const r = reference(geometries), f = mergeGeometries(geometries);
  assert.ok(f, quoi + ' : fusion refusée');
  assert.equal(f.index.constructor, r.constructor, quoi + ' : classe de l\'attribut');
  assert.equal(f.index.array.constructor, r.array.constructor, quoi + ' : 16 ou 32 bits');
  assert.equal(f.index.itemSize, 1); assert.equal(f.index.normalized, r.normalized); assert.equal(f.index.count, r.count, quoi + ' : nombre d\'index');
  for (let i = 0; i < r.array.length; i++) if (f.index.array[i] !== r.array[i]) assert.fail(`${quoi} : index ${i} : ${f.index.array[i]} au lieu de ${r.array[i]}`);
  return f;
}

test('index de 16 et 32 bits mêlés : mêmes valeurs, même choix de taille', () => {
  for (let essai = 0; essai < 200; essai++) {
    const geos = [];
    for (let k = 0, nb = 1 + Math.floor(alea() * 6); k < nb; k++) {
      const ns = 1 + Math.floor(alea() * (essai % 5 === 0 ? 30000 : 300)), Type = alea() < 0.5 ? Uint16Array : Uint32Array;
      geos.push(geometrie(ns, indexAlea(Type, 3 * Math.floor(alea() * 200), Math.min(ns, Type === Uint16Array ? 65536 : ns))));
    }
    compare(geos, `essai ${essai}`);
  }
});

test('autour du seuil : 65 534 reste en 16 bits, 65 535 passe en 32 bits', () => {
  // la plus grande valeur fusionnée vaut exactement « seuil »
  for (const seuil of [65533, 65534, 65535, 65536, 70000]) {
    const a = geometrie(seuil - 9, new THREE.BufferAttribute(new Uint16Array([0, 1, 2]), 1)), b = geometrie(10, new THREE.BufferAttribute(new Uint16Array([0, 5, 9]), 1));
    const f = compare([a, b], `plus grand index ${seuil}`);
    assert.equal(f.index.array.constructor, seuil >= 65535 ? Uint32Array : Uint16Array);
    assert.equal(f.index.array[5], seuil);
  }
  // une seule géométrie dont l'index contient 65 535 (valeur de redémarrage de primitive en 16 bits)
  compare([geometrie(65536, new THREE.BufferAttribute(new Uint16Array([0, 65535, 3]), 1))], 'index 65 535 seul');
  compare([geometrie(65536, new THREE.BufferAttribute(new Uint16Array([0, 65534, 3]), 1))], 'index 65 534 seul');
});

test('index vides, géométrie sans triangle au milieu', () => {
  compare([geometrie(4, new THREE.BufferAttribute(new Uint16Array(0), 1))], 'un index vide');
  compare([geometrie(4, new THREE.BufferAttribute(new Uint16Array([0, 1, 2]), 1)), geometrie(7, new THREE.BufferAttribute(new Uint32Array(0), 1)), geometrie(3, new THREE.BufferAttribute(new Uint16Array([2, 1, 0]), 1))], 'vide au milieu');
});

test('index que la retouche ne connaît pas : le chemin d\'origine, même résultat', () => {
  const tri = [0, 1, 2, 2, 1, 0];
  // entiers signés, index « normalisé », compte plus petit que le tableau, tableau ordinaire passé par setIndex
  const cas = {
    'entiers signés': () => new THREE.BufferAttribute(new Int16Array(tri), 1),
    'octets': () => new THREE.BufferAttribute(new Uint8Array(tri), 1),
    'normalisé': () => new THREE.BufferAttribute(new Uint16Array(tri), 1, true),
    'compte réduit': () => { const a = new THREE.BufferAttribute(new Uint16Array(tri), 1); a.count = 3; return a; },
    'flottants': () => new THREE.BufferAttribute(new Float32Array(tri), 1),
    'entiers négatifs': () => new THREE.BufferAttribute(new Int16Array([0, -1, 2, -3, 1, 0]), 1),
    'flottants non entiers': () => new THREE.BufferAttribute(new Float32Array([0.5, 1.75, 2, 70000.25, 1, 0]), 1),
  };
  for (const [nom, fab] of Object.entries(cas)) {
    compare([geometrie(5, fab()), geometrie(6, new THREE.BufferAttribute(new Uint16Array(tri), 1))], nom + ' en premier');
    compare([geometrie(5, new THREE.BufferAttribute(new Uint32Array(tri), 1)), geometrie(6, fab())], nom + ' en second');
  }
  // lecture redéfinie (sous-classe) : laissée au chemin d'origine
  class Autre extends THREE.BufferAttribute { getX(i) { return super.getX(i) + 1; } }
  compare([geometrie(5, new Autre(new Uint16Array(tri), 1)), geometrie(6, new THREE.BufferAttribute(new Uint16Array(tri), 1))], 'lecture redéfinie');
});

test('les sommets suivent : positions fusionnées dans l\'ordre, triangles intacts', () => {
  const a = geometrie(3, new THREE.BufferAttribute(new Uint16Array([0, 1, 2]), 1)), b = geometrie(4, new THREE.BufferAttribute(new Uint16Array([0, 2, 3]), 1));
  const f = mergeGeometries([a, b]);
  assert.deepEqual([...f.index.array], [0, 1, 2, 3, 5, 6]);
  assert.equal(f.attributes.position.count, 7);
  assert.deepEqual([...f.attributes.position.array], [...a.attributes.position.array, ...b.attributes.position.array]);
});
