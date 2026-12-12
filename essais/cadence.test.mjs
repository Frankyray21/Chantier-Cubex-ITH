// Essais du régulateur de définition et d'effets (js/cadence.js) : node --test essais/cadence.test.mjs
// Un appareil simulé : temps de calcul d'une image selon l'échelon, écran à rafraîchissement fixe (les images sortent
// sur un rafraîchissement, comme dans le navigateur), cadence plafonnée comme dans main.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { creeCadence, profilCadence, echelonsDe, moyenneRognee } from '../js/cadence.js';

function simule(cad, { rendu, hz = 60, ipsMax = 60, duree = 120000, depart = 0 }) {
  const vsync = 1000 / hz, pasMin = 1000 / ipsMax - 4;
  let t = depart, e = cad.echelon; const journal = [];
  while (t < depart + duree) {
    const d = Math.ceil(Math.max(rendu(e, t), pasMin) / vsync - 1e-9) * vsync;
    t += d;
    const c = cad.image(d);
    if (c) { e = c; journal.push({ t: Math.round(t), ...c }); }
  }
  return { e, journal, t };
}
const ordi = (ratioMax = 1.5, effets = true) => creeCadence(profilCadence({ ratioMax, tablette: false, ipsMax: 60, effets }));
const tablette = (ratioMax = 1.5) => creeCadence(profilCadence({ ratioMax, tablette: true, ipsMax: 60 }));
const telephone = (ratioMax = 1.35) => creeCadence(profilCadence({ ratioMax, tablette: true, ipsMax: 30 }));

test('échelons : du plus beau au plus léger, jamais sous le plancher, ordinateur jamais sous 1×', () => {
  const o = echelonsDe({ ratioMax: 1.5, plancher: 1, effets: true });
  assert.deepEqual(o[0], { ratio: 1.5, effets: true });
  assert.deepEqual(o[1], { ratio: 1.5, effets: false });
  assert.equal(o.at(-1).ratio, 1);
  for (let i = 2; i < o.length; i++) assert.ok(o[i].ratio < o[i - 1].ratio && o[i].ratio >= 1);
  const t = echelonsDe({ ratioMax: 1.5, plancher: 0.75 });
  assert.equal(t[0].ratio, 1.5); assert.equal(t.at(-1).ratio, 0.75);
  for (let i = 1; i < t.length; i++) assert.ok(t[i].ratio <= t[i - 1].ratio * 0.95, 'pas de tout petit pas');
  // écran ordinaire (1 pixel par pixel) : rien à baisser sur ordinateur, sauf les effets
  assert.deepEqual(echelonsDe({ ratioMax: 1, plancher: 1, effets: true }), [{ ratio: 1, effets: true }, { ratio: 1, effets: false }]);
  assert.deepEqual(echelonsDe({ ratioMax: 0.8, plancher: 1 }), [{ ratio: 0.8, effets: false }]);
});

test('moyenne rognée : une image très longue isolée ne compte pas', () => {
  const d = Array(40).fill(16.7); d[7] = 400;
  assert.ok(Math.abs(moyenneRognee(d) - 16.7) < 1e-9);
});

test('appareil rapide : rien ne change, jamais', () => {
  for (const cad of [ordi(), tablette(), telephone()]) {
    const { journal } = simule(cad, { rendu: () => 9, ipsMax: cad === undefined ? 60 : 60 });
    assert.equal(journal.length, 0);
    assert.equal(cad.etat().niveau, 0);
  }
  const cad = telephone(), { journal } = simule(cad, { rendu: () => 20, ipsMax: 30 });
  assert.equal(journal.length, 0);
});

test('tablette limitée par les pixels : la définition baisse juste assez, puis reste stable', () => {
  const cad = tablette(), rendu = e => 8 + 22 * e.ratio * e.ratio;      // 57 ms à 1,5× ; 30 ms vers 1,0×
  const { e, journal } = simule(cad, { rendu });
  assert.ok(rendu(e) <= 33.4, `encore lent : ${rendu(e)} ms à ${e.ratio}×`);
  assert.ok(e.ratio >= 0.9, `baissé plus que nécessaire : ${e.ratio}×`);
  const apres = journal.filter(j => j.t > 60000);
  assert.equal(apres.length, 0, 'encore des changements après une minute : ' + JSON.stringify(apres));
});

test('appareil limité par la géométrie : la netteté revient à son maximum et y reste (pas de flou pour rien)', () => {
  const cad = tablette(), { e, journal } = simule(cad, { rendu: () => 55, duree: 55000 });
  assert.equal(e.ratio, 1.5);
  assert.ok(journal.length >= 2 && journal.length <= 4, 'un essai de baisse puis le retour : ' + JSON.stringify(journal));
  assert.ok(Math.min(...journal.map(j => j.ratio)) >= 1.5 * 0.88 ** 3 - 0.01, 'essai limité à trois échelons');
  // l'essai n'est pas retenté avant une minute, puis l'attente double
  const cad2 = tablette(), r2 = simule(cad2, { rendu: () => 55, duree: 600000 });
  const essais = r2.journal.filter(j => j.ratio < 1.5 && r2.journal[r2.journal.indexOf(j) - 1]?.ratio !== j.ratio / 0.88).length;
  const flou = r2.journal.reduce((s, j, i, a) => s + (j.ratio < 1.5 ? (a[i + 1]?.t ?? j.t) - j.t : 0), 0);
  assert.ok(flou < 600000 * 0.05, `image adoucie ${Math.round(flou / 1000)} s sur 600 s`);
  assert.equal(r2.e.ratio, 1.5);
});

test('la définition remonte quand l\'appareil a de nouveau de la marge (défaut des v61 à v64)', () => {
  const cad = tablette();
  // vue lourde pendant 40 s (limitée par les pixels), puis vue légère
  const lourd = e => 8 + 22 * e.ratio * e.ratio, leger = e => 3 + 4 * e.ratio * e.ratio;
  const a = simule(cad, { rendu: lourd, duree: 40000 });
  assert.ok(a.e.ratio < 1.3, 'la vue lourde fait baisser la définition');
  const b = simule(cad, { rendu: leger, duree: 90000, depart: a.t });
  assert.equal(b.e.ratio, 1.5, 'revenue au maximum');
});

test('téléphone plafonné à 30 images/s : la définition remonte aussi (elle ne le pouvait pas avant)', () => {
  const cad = telephone();
  const a = simule(cad, { rendu: e => 10 + 20 * e.ratio * e.ratio, ipsMax: 30, duree: 40000 });   // 46 ms à 1,35×
  assert.ok(a.e.ratio < 1.35);
  const b = simule(cad, { rendu: e => 5 + 8 * e.ratio * e.ratio, ipsMax: 30, duree: 90000, depart: a.t });
  assert.equal(b.e.ratio, 1.35);
  // écran à 120 Hz (Samsung haut de gamme) : même résultat
  const cad2 = telephone(), c = simule(cad2, { rendu: e => 10 + 20 * e.ratio * e.ratio, ipsMax: 30, hz: 120, duree: 60000 });
  assert.ok(c.e.ratio < 1.35 && 10 + 20 * c.e.ratio ** 2 <= 37, `120 Hz : ${c.e.ratio}×`);
});

test('ordinateur : des effets qui coûtent la fluidité sont coupés, et pas réessayés sans fin', () => {
  const cad = ordi();
  const rendu = e => 13 + (e.effets ? 8 : 0);          // 21 ms avec effets (30 images/s à l'écran), 13 ms sans (60)
  const { e, journal } = simule(cad, { rendu, duree: 600000 });
  assert.deepEqual(e, { ratio: 1.5, effets: false });
  const retours = journal.filter(j => j.effets).length;
  assert.ok(retours <= 2, `effets réessayés ${retours} fois`);
});

test('ordinateur : des effets qui ne coûtent rien de visible restent', () => {
  for (const rendu of [e => 9 + (e.effets ? 4 : 0), e => 24 + (e.effets ? 4 : 0)]) {   // 60 images/s, ou 30 avec comme sans
    const cad = ordi(), { e } = simule(cad, { rendu, duree: 300000 });
    assert.deepEqual(e, { ratio: 1.5, effets: true });
  }
});

test('ordinateur lent : effets coupés d\'abord, puis la définition, jamais sous 1×', () => {
  const cad = ordi(), rendu = e => 12 + 16 * e.ratio * e.ratio + (e.effets ? 9 : 0);   // 57 ms au départ
  const { e, journal } = simule(cad, { rendu });
  assert.equal(journal[0].effets, false);
  assert.ok(e.ratio >= 1 && !e.effets);
  assert.ok(rendu(e) <= 33.4, `encore lent : ${rendu(e)} ms`);
});

test('une vue lourde passagère (2 s) ne fait pas tout baisser', () => {
  const cad = tablette();
  const { journal } = simule(cad, { rendu: (e, t) => (t > 20000 && t < 22000 ? 20 + 30 * e.ratio * e.ratio : 9), duree: 80000 });
  const fin = cad.etat();
  assert.equal(fin.ratio, 1.5, 'revenu au maximum');
  assert.ok(journal.every(j => j.ratio >= 1.1), 'baisse limitée : ' + JSON.stringify(journal));
});

test('remontée de trop (lente seulement après coup) : l\'attente double, pas d\'aller-retour toutes les 10 s', () => {
  const cad = tablette();
  // 1,5× tient 3 s puis chauffe : lent tant qu'on y reste ; 1,32× est fluide
  let depuis = null;
  const rendu = (e, t) => { if (e.ratio < 1.5) { depuis = null; return 10; } depuis ??= t; return t - depuis > 3000 ? 45 : 14; };
  const { journal } = simule(cad, { rendu, duree: 600000 });
  const montees = journal.filter(j => j.ratio === 1.5).length;
  assert.ok(montees <= 9, `${montees} remontées en 10 minutes`);
});

test('pause (onglet caché) et durées absurdes : ignorées', () => {
  const cad = tablette();
  for (const d of [0, -5, NaN, 5000, 1e9]) assert.equal(cad.image(d), null);
  assert.equal(cad.etat().niveau, 0);
});
