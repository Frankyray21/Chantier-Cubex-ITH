// Essais de la cuisson de l'usure (js/p3d/viewer/usure.js, v72) : la version rapide de cuireUsure rend les mêmes
// octets que la version d'origine, gardée sous le nom cuireUsureReference.
//  1) la vraie Cubex du jeu (assemblage F04 de pieces-3d) : toutes ses géométries, trois jeux d'arguments ;
//  2) cas limites : géométrie vide, sans normales, positions hors plage (repli des clés de soudure), valeurs non
//     numériques ou infinies, triangles aplatis, nombre de sommets qui n'est pas un multiple de 3, géométrie à index ;
//  3) tampons de travail repris d'une géométrie à l'autre (grande, petite, grande) puis rendus ;
//  4) longueur() : la même valeur que Math.hypot, valeurs spéciales comprises (moteur V8 : Chrome, Edge, Android, node).
//   node --test essais/usure.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('./carte-import.mjs', import.meta.url);
const THREE = await import('../vendor/three.module.min.js');
const { cuireUsure, cuireUsureReference, libereTamponsUsure, longueur } = await import('../js/p3d/viewer/usure.js');

const alea = (() => { let s = 20261212; return () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296; })();
// même attribut aUsure : type du tableau, taille, drapeau « normalisé » et chaque valeur
function memeUsure(a, b, quoi) {
  const A = a.attributes.aUsure, B = b.attributes.aUsure;
  assert.ok(A && B, `${quoi} : attribut aUsure absent`);
  assert.equal(B.array.constructor, A.array.constructor, `${quoi} : type du tableau`);
  assert.equal(B.itemSize, A.itemSize, `${quoi} : taille`); assert.equal(B.normalized, A.normalized, `${quoi} : normalisé`);
  assert.equal(B.array.length, A.array.length, `${quoi} : longueur`);
  for (let i = 0; i < A.array.length; i++) if (A.array[i] !== B.array[i]) assert.fail(`${quoi} : valeur ${i} : ${B.array[i]} au lieu de ${A.array[i]}`);
}
const compare = (g, args, quoi) => { const a = g.clone(), b = g.clone(); cuireUsureReference(a, ...args); cuireUsure(b, ...args); memeUsure(a, b, quoi); };

test('la vraie Cubex : mêmes octets que la cuisson d\'origine sur toutes ses géométries', async () => {
  const { buildProcedural } = await import('../js/p3d/viewer/assembly.js');
  const { default: plans } = await import('../js/p3d/models/cubex-mri-5200/index.js');
  const m = buildProcedural(plans, 'F04'); m.root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(m.root.matrixWorld).invert(), m4 = new THREE.Matrix4();
  const solY = new THREE.Box3().setFromObject(m.root).min.clone().applyMatrix4(inv).y;
  const geos = new Map(); m.root.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !geos.has(o.geometry)) geos.set(o.geometry, o); });
  let sommets = 0;
  for (const [g0, o] of geos) {
    const g = g0.index ? g0.toNonIndexed() : g0; sommets += g.attributes.position.count;
    m4.multiplyMatrices(inv, o.matrixWorld);
    // comme le jeu (repère de la machine, sol sous les chenilles), puis hauteur fixe (maillons), puis sans repère
    for (const [k, args] of [[m4, solY, null], [m4, solY, 0.08], [null, 0, null]].entries()) compare(g, args, `${o.name || 'pièce'} (${g.attributes.position.count} sommets), arguments ${k}`);
  }
  assert.ok(geos.size > 900 && sommets > 2e6, `Cubex incomplète : ${geos.size} géométries, ${sommets} sommets`);
});

test('cas limites : vide, sans normales, hors plage, valeurs non numériques, triangles aplatis', () => {
  for (let essai = 0; essai < 600; essai++) {
    const nt = essai === 0 ? 0 : 1 + Math.floor(alea() * 60), pos = new Float32Array(nt * 9), nor = new Float32Array(nt * 9);
    const grille = [0.0001, 0.001, 0.25, 7, 40][essai % 5];   // pas de la grille des sommets : soudures et replis de clés
    for (let i = 0; i < pos.length; i++) { pos[i] = Math.round((alea() - 0.5) * 8) * grille * (essai % 7 === 3 ? 3000 : 1); nor[i] = alea() - 0.5; }
    if (essai % 11 === 5 && nt) pos[Math.floor(alea() * pos.length)] = NaN;
    if (essai % 13 === 6 && nt > 1) { pos[9] = NaN; pos[0] = NaN; }
    if (essai % 17 === 8 && nt) pos[Math.floor(alea() * pos.length)] = Infinity;
    if (essai % 19 === 9 && nt) nor[Math.floor(alea() * nor.length)] = NaN;
    if (essai % 23 === 10 && nt > 2) pos.copyWithin(9, 0, 9);   // deux triangles confondus
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); if (essai % 3) g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    const mat = essai % 2 ? new THREE.Matrix4().makeRotationX(0.3).setPosition(0.1, 1.2, -0.4) : null;
    compare(g, [mat, 0.2, essai % 9 === 4 ? 0.08 : null], `cas ${essai} (${nt} triangles, grille ${grille})`);
  }
});

test('nombre de sommets qui n\'est pas un multiple de 3, géométrie à index : comme la cuisson d\'origine', () => {
  for (const n of [1, 2, 4, 5, 7, 10]) {
    const pos = new Float32Array(n * 3).map(() => Math.round((alea() - 0.5) * 6) * 0.25), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3).map(() => alea() - 0.5), 3));
    compare(g, [null, 0, null], `${n} sommets`);
  }
  const g = new THREE.BoxGeometry(0.4, 0.3, 0.2, 2, 2, 2);   // à index
  assert.ok(g.index);
  compare(g, [new THREE.Matrix4().makeTranslation(0, 1, 0), 0, null], 'boîte à index');
  compare(g, [null, 0, 0.5], 'boîte à index, hauteur fixe');
});

test('tampons de travail : repris d\'une géométrie à l\'autre, puis rendus, sans changer le résultat', () => {
  const geo = nt => {
    const pos = new Float32Array(nt * 9).map(() => Math.round((alea() - 0.5) * 20) * 0.05), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nt * 9).map(() => alea() - 0.5), 3));
    return g;
  };
  const suite = [geo(4000), geo(3), geo(900), geo(4000), geo(1), geo(6000), geo(40)];
  libereTamponsUsure();
  for (const [k, g] of suite.entries()) compare(g, [null, 0.1, null], `géométrie ${k} de la suite`);
  // la même suite à l'envers, tampons déjà grands : les restes d'une géométrie ne passent pas à la suivante
  for (const [k, g] of [...suite].reverse().entries()) compare(g, [null, 0.1, null], `géométrie ${k} de la suite inversée`);
  libereTamponsUsure();
  compare(suite[2], [null, 0.1, null], 'après avoir rendu les tampons');
});

test('longueur() : la même valeur que Math.hypot', () => {
  const speciales = [0, -0, 1, -1, 3, 4, 1e-320, 5e-324, 1e-160, 1e160, 1.7976931348623157e308, Infinity, -Infinity, NaN, 0.1, 1 / 3];
  for (const a of speciales) for (const b of speciales) for (const c of speciales) assert.ok(Object.is(longueur(a, b, c), Math.hypot(a, b, c)), `${a}, ${b}, ${c} : ${longueur(a, b, c)} au lieu de ${Math.hypot(a, b, c)}`);
  for (let i = 0; i < 400000; i++) {
    const e = 10 ** Math.round((alea() - 0.5) * (i % 5 === 0 ? 300 : 6));
    const a = (alea() - 0.5) * e, b = (alea() - 0.5) * (i % 3 ? e : 1), c = i % 7 ? (alea() - 0.5) * e : 0;
    if (longueur(a, b, c) !== Math.hypot(a, b, c)) assert.fail(`${a}, ${b}, ${c} : ${longueur(a, b, c)} au lieu de ${Math.hypot(a, b, c)}`);
  }
});
