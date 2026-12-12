// Essais des images KTX2 remises directement au décodeur (vendor/GLTFLoader.js, loadImageSource, retouche v72).
// Une image KTX2 rangée dans le fichier du modèle ne passe plus par un Blob, une adresse et un téléchargement : ses
// octets sont découpés du fichier et donnés à KTX2Loader.parse. Le décodeur cède ces octets à un processus de travail
// (ils quittent la page) : il lui faut donc une tranche à lui, jamais celle que l'analyseur garde en mémoire.
//  1) chaque image reçoit exactement ses octets, dans un tampon à elle, y compris deux images sur la même plage ;
//  2) une image citée par deux textures n'est décodée qu'une fois ;
//  3) après le chargement, la plage reste lisible par l'analyseur (rien n'a été cédé à sa place) ;
//  4) plage dont les octets viennent d'une extension (compressés) : le décodeur en reçoit une copie ;
//  5) décodage en échec : message d'erreur, le modèle se charge quand même, sans cette texture.
// Le décodeur est ici un faux : il note ce qu'il reçoit et cède le tampon, comme le vrai.
//   node --test essais/images-directes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

const alea = (() => { let s = 2026; return () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296; })();
const octets = n => Uint8Array.from({ length: n }, () => Math.floor(alea() * 256));

// un fichier .glb : trois triangles, chacun avec son matériau et sa texture KTX2
function glb({ images, textures, extensionPlage = null }) {
  const morceaux = [], vues = []; let taille = 0;
  const ajoute = (u, extra = {}) => { const debut = taille; morceaux.push([debut, u]); taille += u.length; taille += (4 - taille % 4) % 4; vues.push({ buffer: 0, byteOffset: debut, byteLength: u.length, ...extra }); return vues.length - 1; };
  const vPos = ajoute(new Uint8Array(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer));
  const vImages = images.map((u, k) => ajoute(u, extensionPlage && k === extensionPlage.image ? { extensions: { FAUX_compression: {} } } : {}));
  const json = {
    asset: { version: '2.0' }, extensionsUsed: ['KHR_texture_basisu'],
    buffers: [{ byteLength: taille }], bufferViews: vues,
    accessors: [{ bufferView: vPos, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
    // images : [plage, …] ; deux images peuvent citer la même plage
    images: textures.sources.map(k => ({ bufferView: vImages[k], mimeType: 'image/ktx2', name: 'image' + k })),
    samplers: [{}, {}],
    // textures : [image, réglage d'échantillonnage (ou rien)] ; le chargeur réunit deux textures de même plage et de même réglage
    textures: textures.liste.map(([source, sampler]) => ({ ...(sampler === undefined ? {} : { sampler }), extensions: { KHR_texture_basisu: { source } } })),
    materials: textures.liste.map((_, k) => ({ name: 'mat' + k, pbrMetallicRoughness: { baseColorTexture: { index: k } } })),
    meshes: [{ primitives: textures.liste.map((_, k) => ({ attributes: { POSITION: 0 }, material: k })) }],
    nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0,
  };
  let texte = JSON.stringify(json); while (texte.length % 4) texte += ' ';
  const j = new TextEncoder().encode(texte), total = 12 + 8 + j.length + 8 + taille, out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, j.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(j, 20);
  const b = 20 + j.length; dv.setUint32(b, taille, true); dv.setUint32(b + 4, 0x004e4942, true);
  for (const [debut, u] of morceaux) out.set(u, b + 8 + debut);
  return out.buffer;
}
// faux décodeur : note les octets reçus, puis cède le tampon (il est vidé côté page, comme avec le vrai)
function fauxDecodeur({ echec = () => false } = {}) {
  const recus = [];
  return {
    recus,
    parse(buffer, onLoad, onError) {
      assert.ok(buffer instanceof ArrayBuffer, 'le décodeur reçoit un ArrayBuffer');
      const n = recus.length; recus.push({ buffer, octets: new Uint8Array(buffer).slice() });
      structuredClone(buffer, { transfer: [buffer] });
      assert.equal(buffer.byteLength, 0, 'tampon cédé');
      queueMicrotask(() => { if (echec(n)) onError(new Error('décodage impossible')); else { const t = new THREE.Texture(); t.isCompressedTexture = true; t.userData.rang = n; onLoad(t); } });
    },
  };
}
const charge = (donnees, decodeur, greffon = null) => new Promise((ok, non) => {
  const l = new GLTFLoader(); l.setKTX2Loader(decodeur); if (greffon) l.register(greffon);
  l.parse(donnees, '', ok, non);
});
const cartes = g => { const m = []; g.scene.traverse(o => { if (o.isMesh) m.push(o.material); }); m.sort((a, b) => a.name.localeCompare(b.name)); return m.map(x => x.map); };

test('chaque image reçoit ses octets, dans un tampon à elle ; la plage reste lisible ensuite', async () => {
  const A = octets(1000), B = octets(333);
  // images 0 et 2 sur la même plage (A), image 1 sur B ; la texture 3 cite de nouveau l'image 0, avec un autre réglage
  const d = fauxDecodeur(), g = await charge(glb({ images: [A, B], textures: { sources: [0, 1, 0], liste: [[0], [1], [2, 0], [0, 1]] } }), d);
  assert.equal(d.recus.length, 3, 'trois images décodées (la quatrième texture reprend la première image)');
  const parTaille = k => d.recus.filter(r => r.octets.length === k);
  assert.equal(parTaille(1000).length, 2); assert.equal(parTaille(333).length, 1);
  for (const r of parTaille(1000)) assert.deepEqual(r.octets, A); assert.deepEqual(parTaille(333)[0].octets, B);
  assert.equal(new Set(d.recus.map(r => r.buffer)).size, 3, 'trois tampons distincts');
  // textures posées sur les matériaux, réglées comme le fait le chargeur
  const m = cartes(g);
  assert.equal(m.length, 4); for (const t of m) { assert.ok(t?.isTexture, 'texture posée'); assert.equal(t.flipY, false); assert.equal(t.userData.mimeType, 'image/ktx2'); }
  assert.notEqual(m[0], m[2], 'deux images sur la même plage : deux textures');
  assert.notEqual(m[0], m[3]); assert.equal(m[3].userData.rang, m[0].userData.rang, 'la texture 3 est une copie de la texture 0');
  // l'analyseur relit ses plages : elles n'ont pas été cédées
  for (const [k, attendu] of [[1, A], [2, B]]) {
    const plage = await g.parser.getDependency('bufferView', k);
    assert.equal(plage.byteLength, attendu.length); assert.deepEqual(new Uint8Array(plage), attendu);
  }
});

test('plage venue d\'une extension : le décodeur en reçoit une copie', async () => {
  const A = octets(64), decode = octets(500);   // la plage du fichier (compressée) et ce que l'extension en tire
  let tampon = null;
  const greffon = parser => ({ name: 'FAUX_compression', loadBufferView(i) { return parser.json.bufferViews[i].extensions?.FAUX_compression ? Promise.resolve(tampon = decode.slice().buffer) : null; } });
  const d = fauxDecodeur(), g = await charge(glb({ images: [A], textures: { sources: [0], liste: [[0]] }, extensionPlage: { image: 0 } }), d, greffon);
  assert.equal(d.recus.length, 1); assert.deepEqual(d.recus[0].octets, decode, 'les octets décodés par l\'extension, pas ceux du fichier');
  assert.notEqual(d.recus[0].buffer, tampon); assert.equal(tampon.byteLength, 500, 'le tampon de l\'extension n\'a pas été cédé');
  assert.ok(cartes(g)[0]?.isTexture);
});

test('décodage en échec : message, et le modèle se charge sans cette texture', async () => {
  const messages = [], garde = console.error; console.error = (...a) => messages.push(a.map(String).join(' '));
  try {
    const d = fauxDecodeur({ echec: n => n === 0 }), g = await charge(glb({ images: [octets(40), octets(50)], textures: { sources: [0, 1], liste: [[0], [1]] } }), d);
    const m = cartes(g), posees = m.filter(t => t?.isTexture).length;
    assert.equal(d.recus.length, 2); assert.equal(posees, 1, 'une texture sur deux posée');
    assert.ok(messages.some(t => t.includes('Couldn\'t load texture')), 'message du chargeur : ' + messages.join(' | '));
  } finally { console.error = garde; }
});
