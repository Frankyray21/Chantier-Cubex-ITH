// Essais de l'usure des pièces tournées du train de forage (js/p3d/models/train-forage-ith/forme.js, tour()).
// L'usure d'un point ne dépend que de sa place le long du profil : depuis la v72 elle est calculée une fois par cercle
// de points, au lieu d'une fois par point. Les valeurs doivent rester celles de la formule d'origine, refaite ici :
// la plus grande des exponentielles exp(-|s - arête| / 6) sur les arêtes vives du profil.
//   node --test essais/train-forage.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { tour, tige, marteau, TIGES } from '../js/p3d/models/train-forage-ith/forme.js';

// usure attendue de chaque surface, sommet par sommet, d'après le profil et les arêtes vives que tour() rend
function attendue(profil, { seg = 64, zone = 'acier', ferme = false } = {}, aretes) {
  const pts = profil.map(([r, y, o = {}]) => ({ r, y, o }));
  if (ferme) pts.push({ ...pts[0], o: { ...pts[0].o, z: undefined } });
  const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i].r - pts[i - 1].r, pts[i].y - pts[i - 1].y));
  const usure = si => { let w = 0; for (const a of aretes) w = Math.max(w, Math.exp(-Math.abs(si - a) / 6)); return w; };
  const parZone = new Map(); let z = zone;
  for (let i = 0; i < pts.length - 1; i++) {
    if (pts[i].o.z) z = pts[i].o.z;
    if (!parZone.has(z)) parZone.set(z, []);
    for (const sP of [s[i], s[i + 1]]) for (let k = 0; k <= seg; k++) parZone.get(z).push(usure(sP));
  }
  return parZone;
}
function verifie(profil, opts, quoi) {
  const r = tour(profil, opts), a = attendue(profil, opts, r.aretes);
  assert.equal(r.surfaces.length, a.size, quoi + ' : nombre de surfaces');
  for (const S of r.surfaces) {
    const w = a.get(S.zone); assert.ok(w, `${quoi} : zone ${S.zone} inattendue`);
    assert.equal(S.wear.length, w.length, `${quoi}, ${S.zone} : nombre de sommets`); assert.equal(S.wear.length, S.pos.length / 3);
    for (let i = 0; i < w.length; i++) if (!Object.is(S.wear[i], w[i])) assert.fail(`${quoi}, ${S.zone} : sommet ${i} : ${S.wear[i]} au lieu de ${w[i]}`);
  }
  return r;
}

test('usure d\'une pièce tournée : la formule d\'origine, à chaque sommet', () => {
  // cylindre à épaulements : arêtes vives aux changements de direction
  const epaule = [[0, 0], [30, 0], [30, 40], [45, 40], [45, 90], [20, 110], [20, 150], [0, 150]];
  const r = verifie(epaule, { seg: 24 }, 'épaulements');
  assert.ok(r.aretes.length >= 5, 'arêtes vives trouvées');
  const w = r.surfaces[0].wear; assert.ok(Math.max(...w) === 1 && Math.min(...w) < 0.2, 'usure pleine sur une arête, faible au milieu d\'un flanc');
  // plusieurs zones, segment de longueur nulle, arête adoucie, profil fermé, nombres de côtés variés
  const zones = [[10, 0, { z: 'filet' }], [10, 20], [10, 20], [25, 20, { z: 'corps' }], [25, 80, { lisse: true }], [18, 95], [18, 130, { z: 'filet' }], [12, 140]];
  for (const seg of [3, 8, 64]) for (const ferme of [false, true]) verifie(zones, { seg, ferme, zone: 'acier' }, `zones, ${seg} côtés${ferme ? ', fermé' : ''}`);
  // profil sans arête vive : usure nulle partout
  const lisse = verifie([[10, 0], [10, 50], [10, 100]], { seg: 6 }, 'cylindre lisse');
  assert.ok(lisse.surfaces[0].wear.every(v => v === 0));
});

test('usure constante autour de l\'axe : les vraies pièces (tige, marteau)', () => {
  // chaque cercle de points d'une pièce tournée porte une seule valeur d'usure
  for (const [nom, surfaces] of [['tige de 5 pieds', tige(5)], ['marteau de 6 po', marteau(6)]]) {
    const liste = Array.isArray(surfaces) ? surfaces : surfaces.surfaces || [];
    let cercles = 0;
    for (const S of liste) {
      if (!S.wear || !S.uv) continue;
      // les sommets d'un même cercle se suivent et partagent leur place le long du profil (deuxième coordonnée de texture)
      for (let i = 1; i < S.wear.length; i++) if (S.uv[i * 2 + 1] === S.uv[(i - 1) * 2 + 1] && S.uv[i * 2] > S.uv[(i - 1) * 2]) { cercles++; if (S.wear[i] !== S.wear[i - 1]) assert.fail(`${nom}, ${S.zone} : usure qui change le long d'un cercle au sommet ${i}`); }
    }
    assert.ok(cercles > 500, `${nom} : ${cercles} paires de sommets voisins vérifiées`);
  }
  assert.ok(TIGES['3-1-2']);
});
