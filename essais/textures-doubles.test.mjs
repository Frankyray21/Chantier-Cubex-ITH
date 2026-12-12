// Essais du repérage des textures compressées en double (js/qualite.js, v72) : deux textures ne sont réunies que si
// tous les octets de leur premier niveau sont égaux, sans relire chaque octet de chaque texture pour le savoir.
//  1) echantillon() : même empreinte pour les mêmes octets, où que soit le tableau en mémoire ;
//  2) memesOctets() : égalité exacte, tableaux alignés ou non, différence au début, au milieu, sur le dernier octet ;
//  3) adapteTextures() : les vrais doubles sont réunis ; une texture qui ne diffère que par un octet que l'échantillon
//     ne lit pas reste à part (le piège de la v61 : les textures des deux travailleurs confondues) ; formats ou
//     espaces de couleur différents : à part ; le bilan compte les textures réunies.
//   node --test essais/textures-doubles.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';

globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
const { echantillon, memesOctets, adapteTextures } = await import('../js/qualite.js');

const alea = (() => { let s = 4096; return () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296; })();
const octets = n => Uint8Array.from({ length: n }, () => Math.floor(alea() * 256));
// les mêmes octets, rangés à un autre endroit d'un autre tampon (décalage au choix : aligné sur 4 ou non)
const ailleurs = (u, decalage) => { const b = new Uint8Array(u.length + decalage + 5); b.set(u, decalage); return new Uint8Array(b.buffer, decalage, u.length); };

test('echantillon : la même empreinte pour les mêmes octets, quel que soit leur rangement', () => {
  for (const n of [0, 1, 3, 4, 5, 7, 8, 100, 4096, 16384, 16387, 70000, 349528]) {
    const u = octets(n), e = echantillon(u);
    assert.equal(typeof e, 'string');
    for (const d of [0, 1, 2, 3, 4, 8, 13]) assert.equal(echantillon(ailleurs(u, d)), e, `${n} octets, décalage ${d}`);
    // vue d'un autre type sur les mêmes octets (les mipmaps sont des Uint8Array, mais rien ne l'impose)
    if (n % 4 === 0) assert.equal(echantillon(new Uint32Array(ailleurs(u, 4).buffer, 4, n / 4)), e);
  }
});

test('memesOctets : égalité exacte', () => {
  for (const n of [0, 1, 3, 4, 5, 8, 15, 16, 1000, 4099]) {
    const u = octets(n);
    assert.equal(memesOctets(u, u), true);
    for (const d1 of [0, 1, 4, 6]) for (const d2 of [0, 3, 4, 8]) {
      const a = ailleurs(u, d1), b = ailleurs(u, d2);
      assert.equal(memesOctets(a, b), true, `${n} octets, décalages ${d1} et ${d2}`);
      for (const k of new Set([0, 1, 2, 3, n >> 1, n - 5, n - 4, n - 3, n - 2, n - 1].filter(k => k >= 0 && k < n))) {
        const c = ailleurs(u, d2); c[k] ^= 1 << (k % 8);
        assert.equal(memesOctets(a, c), false, `${n} octets, différence à l'octet ${k}, décalages ${d1} et ${d2}`);
        assert.equal(memesOctets(c, a), false);
      }
    }
    assert.equal(memesOctets(u, octets(n + 1).subarray(0, n + 1)), false, 'longueurs différentes');
  }
});

// une texture compressée factice de 256 × 256 (un octet par pixel) portée par une boîte
const FORMAT = 37808, AUTRE_FORMAT = 36492;
function maillage(scene, donnees, { format = FORMAT, espace = THREE.SRGBColorSpace, nom } = {}) {
  const mips = [{ data: donnees, width: 256, height: 256 }, { data: donnees.subarray(0, donnees.length >> 2), width: 128, height: 128 }];
  const t = new THREE.CompressedTexture(mips, 256, 256, format); t.colorSpace = espace; t.name = nom;
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: t }));
  scene.add(m); return t;
}

test('adapteTextures : seuls les vrais doubles sont réunis', () => {
  const scene = new THREE.Scene(), base = octets(65536);
  const A = maillage(scene, base, { nom: 'A' });
  const A2 = maillage(scene, ailleurs(base, 3), { nom: 'A2' });                      // mêmes octets, autre tampon, non aligné
  // un seul octet diffère, à un endroit que l'échantillon ne lit pas (il prend 4 octets tous les 16)
  const presque = base.slice(); presque[16 * 1000 + 9] ^= 0x40;
  assert.equal(echantillon(presque), echantillon(base), 'l\'essai suppose que cet octet échappe à l\'échantillon');
  const B = maillage(scene, presque, { nom: 'B' });
  const B2 = maillage(scene, presque.slice(), { nom: 'B2' });                         // double de B
  const lu = base.slice(); lu[16 * 2000 + 1] ^= 0x01;                                 // diffère sur un octet échantillonné
  const C = maillage(scene, lu, { nom: 'C' });
  const D = maillage(scene, base.slice(), { nom: 'D', format: AUTRE_FORMAT });        // mêmes octets, autre format
  const E = maillage(scene, base.slice(), { nom: 'E', espace: THREE.LinearSRGBColorSpace });   // autre espace de couleur
  const dernier = base.slice(); dernier[65535] ^= 0x80;                               // diffère sur le tout dernier octet
  const F = maillage(scene, dernier, { nom: 'F' });

  const bilan = adapteTextures(scene, { mobile: false });
  assert.equal(A2.source, A.source, 'A2 partage l\'image de A'); assert.equal(A2.mipmaps, A.mipmaps);
  assert.equal(B2.source, B.source, 'B2 partage l\'image de B'); assert.equal(B2.mipmaps, B.mipmaps);
  const sources = new Set([A, B, C, D, E, F].map(t => t.source));
  assert.equal(sources.size, 6, 'A, B, C, D, E et F gardent chacune leur image');
  assert.equal(memesOctets(B.mipmaps[0].data, presque), true, 'B garde ses propres octets');
  assert.equal(bilan.partagees, 2);
  // ordinateur : aucune texture réduite, la mémoire baisse de deux images
  assert.equal(bilan.reduites, 0);
});

test('adapteTextures : trois copies de la même image, mêlées à d\'autres, n\'en font qu\'une', () => {
  const scene = new THREE.Scene(), u = octets(65536), v = octets(65536);
  const T = [maillage(scene, u), maillage(scene, v), maillage(scene, ailleurs(u, 4)), maillage(scene, v.slice()), maillage(scene, ailleurs(u, 1))];
  const bilan = adapteTextures(scene, { mobile: false });
  assert.equal(T[2].source, T[0].source); assert.equal(T[4].source, T[0].source); assert.equal(T[3].source, T[1].source);
  assert.notEqual(T[1].source, T[0].source);
  assert.equal(bilan.partagees, 3);
});
