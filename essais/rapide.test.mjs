// Essais de js/rapide.js : chaque calcul par sommet récrit sur les tableaux doit rendre exactement ce que rend la
// méthode d'origine de three, valeur pour valeur, valeurs spéciales comprises (NaN, infinis, zéro négatif, sous-normaux).
//   node --test essais/rapide.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { ORIGINE, enFloat32, positionsPar, diviseur, lit } from '../js/rapide.js';

// hasard à graine : les mêmes tirages à chaque passe
let graine = 20261212;
const alea = () => { graine = (Math.imul(graine, 1103515245) + 12345) >>> 0; return graine / 4294967296; };
const SPECIALES = [0, -0, NaN, Infinity, -Infinity, 1e-42, -1e-42, 3.4e38, -3.4e38, 1, -1, 0.5, 1e-20, 1e20];
const valeur = special => special && alea() < 0.08 ? SPECIALES[Math.floor(alea() * SPECIALES.length)] : (alea() - 0.5) * 2 ** (Math.floor(alea() * 24) - 12);
const TYPES = [Float32Array, Float64Array, Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array, Uint8ClampedArray];
function tableau(Type, n, special = true) {
  const a = new Type(n);
  if (Type === Float32Array || Type === Float64Array) for (let i = 0; i < n; i++) a[i] = valeur(special);
  else {
    const o = new Float64Array(1), bits = 8 * Type.BYTES_PER_ELEMENT, signe = !Type.name.startsWith('U');
    for (let i = 0; i < n; i++) { o[0] = (alea() - (signe ? 0.5 : 0)) * 2 ** bits * (alea() < 0.1 ? 4 : 1); a[i] = o[0]; }
    // les bornes du type : le plus petit entier signé se convertit en -1 (et non un peu moins), le plus grand en 1
    for (let i = 0; i < n; i++) { const r = alea(); if (r < 0.08) a[i] = signe ? -(2 ** (bits - 1)) : 0; else if (r < 0.16) a[i] = signe ? 2 ** (bits - 1) - 1 : 2 ** bits - 1; }
  }
  return a;
}
// mêmes valeurs, une à une, zéro négatif distingué de zéro. Les NaN sont égaux entre eux : leur signe et leur charge ne
// sont pas des valeurs du langage (le processeur et le moteur ne les fixent pas), aucun calcul ni shader ne les lit.
const memes = (a, b, quoi) => {
  assert.equal(a.constructor, b.constructor, quoi + ' : type'); assert.equal(a.length, b.length, quoi + ' : longueur');
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) assert.fail(`${quoi} : valeur ${i} : ${a[i]} ≠ ${b[i]}`);
};
const memeNombre = (a, b, quoi) => assert.ok(Object.is(a, b), `${quoi} : ${a} ≠ ${b}`);
const copie = a => { const b = a.isInterleavedBufferAttribute ? new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a.data.array.slice(), a.data.stride), a.itemSize, a.offset, a.normalized) : new a.constructor(a.array.slice(), a.itemSize, a.normalized); return b; };
// ce que fait la méthode : résultat ou erreur levée (three refuse certains tableaux : la version rapide doit refuser aussi)
const essaie = f => { try { return { v: f() }; } catch (e) { return { erreur: String(e.message) }; } };
const matrice4 = () => {
  const m = new THREE.Matrix4(), k = Math.floor(alea() * 5);
  if (k === 0) return m;
  if (k === 1) return m.makeTranslation(valeur(false), valeur(false), valeur(false));
  if (k === 2) return m.compose(new THREE.Vector3(alea(), alea(), alea()), new THREE.Quaternion(alea() - 0.5, alea() - 0.5, alea() - 0.5, alea() - 0.5).normalize(), new THREE.Vector3(alea() + 0.2, -(alea() + 0.2), alea() + 0.2));
  if (k === 3) return m.makePerspective(-1, 1, 1, -1, 0.1, 50);   // dernière ligne ≠ (0, 0, 0, 1) : la division par w compte
  for (let i = 0; i < 16; i++) m.elements[i] = valeur(true);
  return m;
};
// attributs de toutes sortes : type, normalisé ou non, 1 à 5 composantes, parfois vide
function attributs() {
  const liste = [];
  for (const Type of TYPES) for (const normalise of [false, true]) for (const t of [3, 4]) for (const n of [0, 1, 7, 64]) liste.push(new THREE.BufferAttribute(tableau(Type, n * t), t, normalise));
  for (let k = 0; k < 40; k++) liste.push(new THREE.BufferAttribute(tableau(Float32Array, 3 * (1 + Math.floor(alea() * 300))), 3));
  // ce que le module ne connaît pas : il doit laisser la main à three
  liste.push(new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(tableau(Float32Array, 80), 8), 3, 2));
  liste.push(new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(tableau(Int16Array, 60), 6), 3, 0, true));
  liste.push(new THREE.Float16BufferAttribute(Array.from({ length: 30 }, () => alea() * 10 - 5), 3));
  liste.push(new THREE.BufferAttribute(tableau(Float32Array, 20), 2));
  liste.push(new THREE.BufferAttribute(tableau(Float32Array, 20), 1));
  { const a = new THREE.BufferAttribute(tableau(Float32Array, 30), 3); a.count = 12; liste.push(a); }   // compte plus grand que le tableau
  return liste;
}

test('boîte englobante d\'un attribut : mêmes bornes que three', () => {
  let n = 0;
  for (const a of attributs()) {
    const r = essaie(() => ORIGINE.boite.call(new THREE.Box3(), a)), s = essaie(() => new THREE.Box3().setFromBufferAttribute(a));
    assert.equal(s.erreur, r.erreur, 'même refus'); if (r.erreur) continue;
    for (const k of ['min', 'max']) for (const c of ['x', 'y', 'z']) memeNombre(s.v[k][c], r.v[k][c], `${a.array?.constructor.name || 'entrelacé'} ${a.normalized ? 'normalisé ' : ''}×${a.itemSize}, ${a.count} sommets, ${k}.${c}`);
    n++;
  }
  assert.ok(n > 150);
});

test('sphère englobante : même centre, même rayon ; morphologie et positions absentes laissées à three', () => {
  const erreurs = []; const garde = console.error; console.error = (...a) => erreurs.push(String(a[0]));
  try {
    for (const a of attributs()) {
      const fait = methode => { const g = new THREE.BufferGeometry(); g.setAttribute('position', a); const avant = erreurs.length; const r = essaie(() => { methode.call(g); return g.boundingSphere; }); r.messages = erreurs.slice(avant).join('|'); return r; };
      const r = fait(ORIGINE.sphere), s = fait(THREE.BufferGeometry.prototype.computeBoundingSphere);
      assert.equal(s.erreur, r.erreur); assert.equal(s.messages, r.messages, 'mêmes messages d\'erreur');
      if (r.erreur) continue;
      for (const c of ['x', 'y', 'z']) memeNombre(s.v.center[c], r.v.center[c], 'centre.' + c);
      memeNombre(s.v.radius, r.v.radius, `rayon (${a.array?.constructor.name}, ${a.count} sommets)`);
    }
    // morphologie : la méthode d'origine s'en charge
    for (const relatif of [false, true]) {
      const fait = methode => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from([0, 0, 0, 1, 0, 0, 0, 2, 0]), 3)); g.morphAttributes.position = [new THREE.BufferAttribute(Float32Array.from([0, 0, 5, 1, 0, 0, 0, 2, -3]), 3)]; g.morphTargetsRelative = relatif; methode.call(g); return g.boundingSphere; };
      const r = fait(ORIGINE.sphere), s = fait(THREE.BufferGeometry.prototype.computeBoundingSphere);
      memeNombre(s.radius, r.radius, 'rayon avec morphologie'); assert.deepEqual(s.center.toArray(), r.center.toArray());
    }
    const vide = new THREE.BufferGeometry(); vide.computeBoundingSphere(); assert.equal(vide.boundingSphere.radius, -1);
    // une sphère déjà là est reprise (même objet), comme dans three
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from([1, 2, 3, -1, 0, 5]), 3)); g.computeBoundingSphere(); const sph = g.boundingSphere; g.computeBoundingSphere(); assert.equal(g.boundingSphere, sph);
  } finally { console.error = garde; }
});

test('boîte d\'une géométrie et d\'un objet (three passe par l\'attribut) : mêmes bornes', () => {
  for (let k = 0; k < 30; k++) {
    const pos = new THREE.BufferAttribute(tableau(k % 2 ? Int16Array : Float32Array, 3 * 50, false), 3, k % 2 === 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.computeBoundingBox();
    const r = ORIGINE.boite.call(new THREE.Box3(), pos);
    assert.deepEqual(g.boundingBox.min.toArray(), r.min.toArray()); assert.deepEqual(g.boundingBox.max.toArray(), r.max.toArray());
  }
});

for (const [nom, cle, avecMatrice3] of [['applyMatrix4', 'matrice4', false], ['applyNormalMatrix', 'matriceNormale', true], ['transformDirection', 'direction', false]]) {
  test(`${nom} d'un attribut : mêmes valeurs écrites`, () => {
    let n = 0;
    for (let tour = 0; tour < 6; tour++) for (const a of attributs()) {
      const m4 = matrice4(), m = avecMatrice3 ? (tour % 2 ? new THREE.Matrix3().setFromMatrix4(m4) : new THREE.Matrix3().getNormalMatrix(m4)) : m4;
      const b = copie(a), c = copie(a); if (a.isBufferAttribute && a.count !== b.count) { b.count = a.count; c.count = a.count; }   // compte faussé : gardé
      const r = essaie(() => ORIGINE[cle].call(b, m)), s = essaie(() => c[nom](m));
      assert.equal(s.erreur, r.erreur, 'même refus'); if (r.erreur) continue;
      assert.equal(s.v, c); memes(c.isInterleavedBufferAttribute ? c.data.array : c.array, b.isInterleavedBufferAttribute ? b.data.array : b.array, `${nom} ${a.array?.constructor.name || 'entrelacé'} ${a.normalized ? 'normalisé ' : ''}×${a.itemSize}`);
      n++;
    }
    assert.ok(n > 800);
  });
}

test('déplacement d\'une géométrie entière (positions, normales, tangentes) : comme three', () => {
  for (let k = 0; k < 40; k++) {
    const n = 3 * (1 + Math.floor(alea() * 40)), fait = methodes => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P.slice(), 3)); g.setAttribute('normal', new THREE.BufferAttribute(N.slice(), 3)); g.setAttribute('tangent', new THREE.BufferAttribute(T.slice(), 4));
      if (methodes) for (const a of Object.values(g.attributes)) { a.applyMatrix4 = ORIGINE.matrice4; a.applyNormalMatrix = ORIGINE.matriceNormale; a.transformDirection = ORIGINE.direction; }
      g.applyMatrix4(m); return g;
    };
    const P = tableau(Float32Array, n * 3), N = tableau(Float32Array, n * 3), T = tableau(Float32Array, n * 4), m = matrice4();
    const r = fait(true), s = fait(false);
    for (const a of ['position', 'normal', 'tangent']) { memes(s.attributes[a].array, r.attributes[a].array, a); assert.equal(s.attributes[a].version, r.attributes[a].version); }
  }
});

test('normales des sommets : mêmes normales, avec ou sans index, sommets partagés ou cités deux fois', () => {
  let n = 0;
  for (let k = 0; k < 160; k++) {
    const ns = 3 * (1 + Math.floor(alea() * 60)), P = tableau(k % 5 === 4 ? Float64Array : Float32Array, ns * 3, k % 3 === 0);
    const nt = 1 + Math.floor(alea() * 80), mode = k % 4;   // 0 : sans index ; 1 : Uint16 ; 2 : Uint32 ; 3 : index qui cite deux fois un sommet
    const I = mode === 0 ? null : (mode === 2 ? Uint32Array : Uint16Array).from({ length: nt * 3 }, (_, i) => mode === 3 && i % 3 === 1 && alea() < 0.3 ? -1 : Math.floor(alea() * ns));
    if (I && mode === 3) for (let i = 1; i < I.length; i += 3) if (I[i] === (mode === 2 ? 4294967295 : 65535)) I[i] = I[i - 1];
    const N0 = k % 2 ? tableau(Float32Array, ns * 3) : null;   // des normales déjà là (remises à zéro d'abord) ou pas de normales
    const fait = methode => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P.slice(), 3));
      if (N0) g.setAttribute('normal', new THREE.BufferAttribute(N0.slice(), 3));
      if (I) g.setIndex(new THREE.BufferAttribute(I.slice(), 1));
      methode.call(g); return g;
    };
    const r = fait(ORIGINE.normales), s = fait(THREE.BufferGeometry.prototype.computeVertexNormals);
    memes(s.attributes.normal.array, r.attributes.normal.array, `normales (mode ${mode}, ${ns} sommets)`);
    assert.equal(s.attributes.normal.version, r.attributes.normal.version); assert.equal(s.attributes.normal.itemSize, 3); n++;
  }
  assert.equal(n, 160);
  // normales normalisées en entiers, positions entrelacées : laissées à three, même résultat
  const g1 = new THREE.BufferGeometry(), g2 = new THREE.BufferGeometry(), P = tableau(Float32Array, 27, false);
  for (const g of [g1, g2]) { g.setAttribute('position', new THREE.BufferAttribute(P.slice(), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(27), 3, true)); }
  ORIGINE.normales.call(g1); g2.computeVertexNormals(); memes(g2.attributes.normal.array, g1.attributes.normal.array, 'normales Int16');
  const sans = new THREE.BufferGeometry(); sans.computeVertexNormals(); assert.equal(sans.attributes.normal, undefined);
});

test('géométrie sans index : mêmes tableaux, mêmes groupes', () => {
  const avertissements = []; const garde = console.warn; console.warn = (...a) => avertissements.push(String(a[0]));
  try {
    for (let k = 0; k < 60; k++) {
      const ns = 1 + Math.floor(alea() * 50), ni = 3 * (1 + Math.floor(alea() * 60));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(tableau(Float32Array, ns * 3), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(tableau(k % 2 ? Uint16Array : Float32Array, ns * 2), 2, k % 2 === 1));
      g.setAttribute('aUsure', new THREE.BufferAttribute(tableau(Uint16Array, ns * 4), 4, true));
      g.setAttribute('aUn', new THREE.BufferAttribute(tableau(Uint8Array, ns), 1, true));
      g.setAttribute('aCinq', new THREE.BufferAttribute(tableau(Int8Array, ns * 5), 5));
      if (k % 7 === 3) g.setAttribute('aEntrelace', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(tableau(Float32Array, ns * 6), 6), 2, 3));
      if (k % 9 === 4) g.morphAttributes.position = [new THREE.BufferAttribute(tableau(Float32Array, ns * 3), 3)];
      g.setIndex(new THREE.BufferAttribute((k % 3 ? Uint16Array : Uint32Array).from({ length: ni }, () => Math.floor(alea() * ns)), 1));
      if (k % 2) { g.addGroup(0, 3, 0); g.addGroup(3, ni - 3, 1); }
      g.morphTargetsRelative = k % 4 === 1;
      const r = ORIGINE.sansIndex.call(g), s = g.toNonIndexed();
      assert.deepEqual(Object.keys(s.attributes), Object.keys(r.attributes)); assert.equal(s.index, null); assert.equal(s.morphTargetsRelative, r.morphTargetsRelative);
      for (const nom of Object.keys(r.attributes)) { const a = s.attributes[nom], b = r.attributes[nom]; memes(a.array, b.array, nom); assert.equal(a.itemSize, b.itemSize); assert.equal(a.normalized, b.normalized); assert.equal(a.count, b.count); assert.equal(a.constructor, b.constructor); }
      assert.deepEqual(s.groups, r.groups);
      assert.deepEqual(Object.keys(s.morphAttributes), Object.keys(r.morphAttributes));
      if (r.morphAttributes.position) memes(s.morphAttributes.position[0].array, r.morphAttributes.position[0].array, 'morphologie');
    }
    // déjà sans index : three avertit et rend la géométrie elle-même
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    assert.equal(g.toNonIndexed(), g); assert.equal(avertissements.length, 1);
  } finally { console.warn = garde; }
});

test('attribut en Float32 : comme getComponent, valeur par valeur', () => {
  let n = 0;
  for (const a of attributs()) {
    const r = essaie(() => { const t = a.itemSize, out = new Float32Array(a.count * t); for (let i = 0; i < a.count; i++) for (let c = 0; c < t; c++) out[i * t + c] = a.getComponent(i, c); return out; });
    const s = essaie(() => enFloat32(a));
    assert.equal(s.erreur, r.erreur); if (r.erreur) continue;
    memes(s.v, r.v, `${a.array?.constructor.name || 'entrelacé'} ${a.normalized ? 'normalisé ' : ''}×${a.itemSize}`); n++;
  }
  assert.ok(n > 150);
});

test('sommets passés par une matrice : comme fromBufferAttribute puis applyMatrix4, sommet par sommet', () => {
  let n = 0; const v = new THREE.Vector3();
  for (const a of attributs()) for (let k = 0; k < 3; k++) {
    const M = matrice4();
    const r = essaie(() => { const W = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(M); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z; } return W; });
    const avant = a.array ? a.array.slice() : null, m0 = M.elements.slice();
    const s = essaie(() => positionsPar(a, M));
    assert.equal(s.erreur, r.erreur, 'même refus'); if (r.erreur) continue;
    memes(s.v, r.v, `${a.array?.constructor.name || 'entrelacé'} ${a.normalized ? 'normalisé ' : ''}×${a.itemSize}, ${a.count} sommets`); n++;
    if (avant) memes(a.array, avant, 'attribut laissé tel quel'); memes(Float64Array.from(M.elements), Float64Array.from(m0), 'matrice laissée telle quelle');
  }
  assert.ok(n > 450);
});

test('diviseur et lit : la valeur que rend getX, pour chaque sorte d\'attribut que le module prend en charge', () => {
  let pris = 0, laisses = 0;
  for (const a of attributs()) {
    const d = diviseur(a);
    if (d === null) { laisses++; continue; }
    pris++;
    for (let i = 0; i < a.count; i++) for (let c = 0; c < Math.min(3, a.itemSize); c++) {
      const r = c === 0 ? a.getX(i) : c === 1 ? a.getY(i) : a.getZ(i);
      memeNombre(lit(a.array[i * a.itemSize + c], d), r, `${a.array.constructor.name} ${a.normalized ? 'normalisé ' : ''}×${a.itemSize}, sommet ${i}, composante ${c}`);
    }
  }
  // entrelacés, demi-flottants, compte incohérent, flottants 64 bits ou octets bornés « normalisés » : laissés à three
  assert.ok(pris > 150 && laisses >= 6, `${pris} pris, ${laisses} laissés`);
});
