// Essais de la réserve des calculs du lancement (js/reserve.js) : l'empreinte des données d'entrée (Hacheur) et la
// réserve elle-même (lecture à la demande, écriture en deux temps, ménage, pannes). IndexedDB n'existe pas dans Node :
// essais/fausse-idb.mjs en tient lieu. La vraie est essayée dans le navigateur (outils/mesure/empreinte-scene.cjs,
// plusieurs visites de suite : mêmes scènes, les calculs ne sont plus refaits).
//   node --test essais/reserve.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Hacheur, empreinteDe, plateforme, poids, ouvreReserve, PEREMPTION, RAFRAICHI, DELAI_ORPHELINE, FICHE_MAX } from '../js/reserve.js';
import { fausseIDB } from './fausse-idb.mjs';

const JOUR = 86400000;
const pause = (ms = 0) => new Promise(r => setTimeout(r, ms));
// générateur répétable
function alea(graine) { let s = graine >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

// ------------------------------------------------------------------------------------------------------- empreinte
test('empreinte : 16 chiffres, la même pour les mêmes données, une autre pour des données voisines', () => {
  const a = new Float32Array([1, 2, 3, 4.5, -7]);
  assert.match(empreinteDe(a), /^[0-9a-f]{16}$/);
  assert.equal(empreinteDe(a), empreinteDe(new Float32Array([1, 2, 3, 4.5, -7])));
  assert.equal(empreinteDe([a, 3, 'x', null, true]), empreinteDe([a.slice(), 3, 'x', null, true]));
  assert.notEqual(empreinteDe(a), empreinteDe(new Float32Array([1, 2, 3, 4.5, -7.000001])));
  assert.notEqual(empreinteDe([a, 3]), empreinteDe([a, 3.0000000000000004]));
  assert.equal(new Hacheur().ajoute(a).fin(), new Hacheur().ajoute(a).fin());
});

test('empreinte : un seul bit changé, où qu\'il soit, change l\'empreinte', () => {
  const r = alea(7), n = 257, f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = (r() - 0.5) * 1000;
  const u = new Uint32Array(f.buffer), base = empreinteDe(f), vues = new Set([base]);
  for (let i = 0; i < n; i++) for (let b = 0; b < 32; b++) {
    const garde = u[i]; u[i] ^= 1 << b;
    const nan = (u[i] & 0x7FFFFFFF) > 0x7F800000, etaitNan = (garde & 0x7FFFFFFF) > 0x7F800000;
    const e = empreinteDe(f);
    if (!(nan && etaitNan)) { assert.notEqual(e, base, `mot ${i}, bit ${b}`); }
    vues.add(e); u[i] = garde;
  }
  assert.equal(empreinteDe(f), base);
  assert.ok(vues.size > n * 32 - 40, 'les empreintes voisines sont toutes différentes entre elles (aux NaN près)');
  // entiers : chaque bit de chaque mot, sans exception
  const w = new Uint32Array(129); for (let i = 0; i < w.length; i++) w[i] = r() * 4294967296;
  const b0 = empreinteDe(w), vuesW = new Set([b0]);
  for (let i = 0; i < w.length; i++) for (let b = 0; b < 32; b++) { w[i] ^= 1 << b; vuesW.add(empreinteDe(w)); w[i] ^= 1 << b; }
  assert.equal(vuesW.size, 1 + w.length * 32);
});

test('empreinte : l\'ordre compte, y compris entre deux valeurs de la même voie', () => {
  const a = new Uint32Array([10, 20, 30, 40, 50, 60, 70, 80, 90]);
  const vues = new Set([empreinteDe(a)]);
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) { const b = a.slice(); b[i] = a[j]; b[j] = a[i]; vues.add(empreinteDe(b)); }
  assert.equal(vues.size, 1 + 36);
  // deux mots égaux échangés entre voies : rien ne change (c'est la même suite)
  const c = new Uint32Array([5, 5, 5, 5]); assert.equal(empreinteDe(c), empreinteDe(c.slice().reverse()));
  // somme égale, voies égales : les compensations simples ne trompent pas l'empreinte
  assert.notEqual(empreinteDe(new Uint32Array([1, 0, 0, 0, 2, 0, 0, 0])), empreinteDe(new Uint32Array([2, 0, 0, 0, 1, 0, 0, 0])));
  assert.notEqual(empreinteDe(new Uint32Array([3, 0, 0, 0, 0, 0, 0, 0])), empreinteDe(new Uint32Array([0, 0, 0, 0, 3, 0, 0, 0])));
});

test('empreinte : le type et la taille de chaque donnée comptent', () => {
  const paires = [
    [[[1, 2], [3]], [[1], [2, 3]]],
    [[new Float32Array([1, 2]), new Float32Array([3])], [new Float32Array([1]), new Float32Array([2, 3])]],
    [new Uint16Array([1, 2, 3, 4]), new Int16Array([1, 2, 3, 4])],
    [new Uint8Array([1, 2, 3, 4]), new Uint8ClampedArray([1, 2, 3, 4])],
    [new Uint8Array([1, 0, 0, 0]), new Uint32Array([1])],
    [new Float32Array([1]), new Uint32Array(new Float32Array([1]).buffer)],
    [new Float32Array([1.5]), new Float64Array([1.5])],
    [new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3, 0])],
    [new Uint8Array(0), new Uint16Array(0)],
    [[], ''], [[], null], ['', null], [0, null], [0, false], [1, true], [1, '1'], ['ab', ['a', 'b']], [[1, [2]], [[1], 2]],
    ['a', 'A'], [0, -0], [[null, null], [null]], [[0, 0], [0]],
  ];
  for (const [a, b] of paires) assert.notEqual(empreinteDe(a), empreinteDe(b), JSON.stringify([String(a), String(b)]));
  assert.equal(empreinteDe(undefined), empreinteDe(null));   // une donnée absente est une donnée nulle
});

test('empreinte : tous les NaN comptent pour le même, -0 et +0 restent distincts', () => {
  const a = new Float32Array(9), b = new Float32Array(9), ua = new Uint32Array(a.buffer), ub = new Uint32Array(b.buffer);
  for (let i = 0; i < 9; i++) a[i] = b[i] = i * 1.25;
  for (const i of [0, 3, 4, 8]) { ua[i] = 0x7FC00000; ub[i] = 0xFFC00001 + i; }   // NaN de signe et de charge différents
  ua[5] = 0x7F800001; ub[5] = 0xFFFFFFFF;
  assert.equal(empreinteDe(a), empreinteDe(b));
  ub[2] = 0x7F800000;   // +infini n'est pas un NaN
  assert.notEqual(empreinteDe(a), empreinteDe(b));
  assert.notEqual(empreinteDe(new Float32Array([0])), empreinteDe(new Float32Array([-0])));
  assert.notEqual(empreinteDe(new Float32Array([Infinity])), empreinteDe(new Float32Array([-Infinity])));
  assert.notEqual(empreinteDe(new Float32Array([Infinity])), empreinteDe(new Float32Array([NaN])));
  // nombres et Float64Array
  const d = new Float64Array([1, NaN, 3]), e = new Float64Array([1, 0, 3]); new Uint32Array(e.buffer).set([0x12345678, 0xFFF80000], 2);
  assert.ok(Number.isNaN(e[1]));
  assert.equal(empreinteDe(d), empreinteDe(e));
  assert.equal(empreinteDe([NaN]), empreinteDe([-NaN]));
  assert.notEqual(empreinteDe([0]), empreinteDe([-0]));
  // à chaque rang d'un grand tableau (chemin rapide compris) : infini ≠ NaN, +infini ≠ -infini, NaN = NaN
  for (let p = 0; p < 13; p++) {
    const mk = v => { const t = new Float32Array(13); for (let i = 0; i < 13; i++) t[i] = i + 0.5; t[p] = v; return t; };
    const nan2 = mk(0); new Uint32Array(nan2.buffer)[p] = 0xFFC12345;
    assert.notEqual(empreinteDe(mk(Infinity)), empreinteDe(mk(NaN)), `rang ${p}`);
    assert.notEqual(empreinteDe(mk(Infinity)), empreinteDe(mk(-Infinity)), `rang ${p}`);
    assert.notEqual(empreinteDe(mk(-Infinity)), empreinteDe(mk(NaN)), `rang ${p}`);
    assert.equal(empreinteDe(mk(NaN)), empreinteDe(nan2), `rang ${p}`);
    assert.notEqual(empreinteDe(mk(0)), empreinteDe(mk(-0)), `rang ${p}`);
  }
  // les entiers, eux, gardent tous leurs motifs (0x7FC00000 et 0xFFC00000 sont deux entiers différents)
  assert.notEqual(empreinteDe(new Uint32Array([0x7FC00000])), empreinteDe(new Uint32Array([0xFFC00000])));
});

test('empreinte : vues décalées, longueurs impaires, ajouts en plusieurs fois', () => {
  const r = alea(3), octets = new Uint8Array(64); for (let i = 0; i < 64; i++) octets[i] = r() * 256;
  for (let debut = 0; debut < 5; debut++) for (let n = 0; n < 11; n++) {
    const vue = octets.subarray(debut, debut + n), copie = vue.slice();
    assert.equal(empreinteDe(vue), empreinteDe(copie), `octets ${debut}+${n}`);
    if (n) { const autre = copie.slice(); autre[n - 1] ^= 0x80; assert.notEqual(empreinteDe(autre), empreinteDe(copie), `dernier octet ${debut}+${n}`); }
  }
  const u16 = new Uint16Array(octets.buffer, 2, 7); assert.equal(empreinteDe(u16), empreinteDe(u16.slice()));
  const f32 = new Float32Array(octets.buffer, 4, 9); assert.equal(empreinteDe(f32), empreinteDe(f32.slice()));
  // le chemin rapide (quatre voies à la fois) donne la même chose que mot par mot, quel que soit le rang de départ
  const mots = new Uint32Array(37); for (let i = 0; i < 37; i++) mots[i] = r() * 4294967296;
  for (let avant = 0; avant < 6; avant++) {
    const h1 = new Hacheur(), h2 = new Hacheur();
    for (let i = 0; i < avant; i++) { h1.mot(i + 1); h2.mot(i + 1); }
    h1._mots(mots, false); for (const w of mots) h2.mot(w);
    assert.equal(h1.fin(), h2.fin(), `rang ${avant}`); assert.equal(h1.n, h2.n);
  }
  // fin() ne ferme rien : on peut continuer d'ajouter
  const h = new Hacheur().ajoute([1, 2]); const e1 = h.fin(); assert.equal(h.fin(), e1); h.ajoute(3); assert.notEqual(h.fin(), e1);
});

test('empreinte : pas de rencontre sur 60 000 données tirées au hasard, bits bien brassés', () => {
  const r = alea(11), vues = new Set();
  for (let i = 0; i < 60000; i++) {
    const n = 1 + Math.floor(r() * 12), a = new Float32Array(n); for (let k = 0; k < n; k++) a[k] = Math.round((r() - 0.5) * 2000) / 8;
    a[0] = i;   // toutes différentes
    vues.add(empreinteDe(a));
  }
  assert.equal(vues.size, 60000);
  // chaque chiffre hexadécimal de l'empreinte prend toutes les valeurs
  const comptes = Array.from({ length: 16 }, () => new Set());
  let k = 0; for (const e of vues) { if (k++ > 4000) break; for (let c = 0; c < 16; c++) comptes[c].add(e[c]); }
  for (const s of comptes) assert.equal(s.size, 16);
});

test('empreinte : une donnée sans empreinte est refusée', () => {
  for (const mauvais of [{}, { a: 1 }, () => 1, Symbol('x'), new Map(), new DataView(new ArrayBuffer(4)), new ArrayBuffer(4), 12n, [1, { x: 2 }]])
    assert.throws(() => empreinteDe(mauvais), TypeError);
});

test('arithmétique du navigateur : empreinte stable, sans séparateur', () => {
  const p = plateforme();
  assert.match(p, /^[pg][0-9a-f]{16}$/);
  assert.equal(plateforme(), p);
});

test('poids d\'un résultat : octets de ses tableaux', () => {
  assert.equal(poids(new Float32Array(10)), 40);
  assert.ok(poids({ a: new Uint16Array(8), b: [new Uint8Array(5), 3], c: 'ab' }) >= 16 + 5);
  assert.ok(poids({ a: new Uint16Array(8), b: [new Uint8Array(5), 3], c: 'ab' }) < 200);
  const boucle = { x: new Uint8Array(4) }; boucle.moi = boucle; assert.ok(poids(boucle) < 100);
  assert.equal(poids(null), 8); assert.equal(poids(5), 8);
});

// --------------------------------------------------------------------------------------------------------- réserve
// une séance sur la fausse base : horloge commune réglable
function banc(reglages = {}) {
  const idb = fausseIDB(reglages), t = { v: 1e12 };
  const ouvre = (o = {}) => ouvreReserve({ idb, code: 'c1', pf: 'p1', horloge: () => t.v, delai: 200, attente: 80, ...o });
  return { idb, t, ouvre, calme: () => idb.calme(), V: () => idb.magasin('valeurs'), F: () => idb.magasin('fiches'), S: () => idb.magasin('seances') };
}
const tableau = (n, graine = 1) => { const r = alea(graine), a = new Uint16Array(n); for (let i = 0; i < n; i++) a[i] = r() * 65536; return a; };

test('réserve : clé à quatre parts, la même pour les mêmes entrées', async () => {
  const { ouvre } = banc(), r = await ouvre();
  assert.ok(r);
  const k = r.cle('usure', [new Float32Array([1, 2, 3]), 0.5, null]);
  assert.match(k, /^usure\|c1\|p1\|[0-9a-z]+-[0-9a-f]{16}$/);
  assert.equal(r.cle('usure', [new Float32Array([1, 2, 3]), 0.5, null]), k);
  assert.notEqual(r.cle('galerie', [new Float32Array([1, 2, 3]), 0.5, null]), k);
  assert.notEqual(r.cle('usure', [new Float32Array([1, 2, 3]), 0.5, 0]), k);
  assert.equal(r.cle('usure', [{ pas: 'une donnée' }]), null);
  assert.deepEqual({ ...r.bilan(), seance: 0, parNom: 0 }, { fiches: 0, lues: 0, octetsLus: 0, trouves: 0, manques: 0, refus: 0, bloquees: 0, notes: 0, octetsNotes: 0, echecs: 0,
    plein: false, lente: false, confirmee: false, abandonnee: false, parNom: 0, enMemoire: 0, ecrit: true, seance: 0 });
  r.ferme();
});

test('réserve : écrire, confirmer, relire au lancement suivant', async () => {
  const { ouvre, idb, V, F, S } = banc();
  const r1 = await ouvre(), k1 = r1.cle('usure', [1]), k2 = r1.cle('galerie', [2]);
  assert.equal(await r1.lis([k1, k2]), 0);
  assert.equal(r1.prend(k1), undefined); assert.equal(r1.prend(k2), undefined);
  const u = tableau(1000, 1), g = { roc: new Float32Array([1.5, 2.5]), n: 3, noms: ['a', 'b'], idx: new Uint32Array([7, 8, 9]) };
  assert.equal(r1.note(k1, u), true); assert.equal(r1.note(k2, g), true);
  assert.equal(r1.note(k1, u), false, 'déjà noté');
  // tant que la séance n'est pas confirmée, un autre lancement ne voit rien
  await idb.calme();
  const r2 = await ouvre();
  assert.equal(r2.bilan().fiches, 0); assert.equal(await r2.lis([k1, k2]), 0); assert.equal(r2.prend(k1), undefined);
  assert.equal(S().get(r1.seance).ok, false);
  assert.equal(await r1.confirme(), true);
  assert.equal(S().get(r1.seance).ok, true);
  assert.equal(r1.note(r1.cle('boyaux', [3]), new Float32Array(3)), false, 'plus de note après la confirmation');
  // r2, ouverte avant la confirmation, ne les voit toujours pas ; une nouvelle séance, si
  assert.equal(await r2.lis([k1]), 0);
  const r3 = await ouvre();
  assert.equal(r3.bilan().fiches, 2);
  assert.equal(r3.prend(k1), undefined, 'rien n\'arrive sans avoir été demandé');
  assert.equal(await r3.lis([k1, k2, k1, 'usure|c1|p1|inconnue', null]), 2);
  const v1 = r3.prend(k1), v2 = r3.prend(k2);
  assert.ok(v1 instanceof Uint16Array); assert.deepEqual(v1, u);
  assert.ok(v2.roc instanceof Float32Array && v2.idx instanceof Uint32Array); assert.deepEqual(v2, g);
  assert.equal(r3.prend(k1), undefined, 'un résultat n\'est rendu qu\'une fois');
  assert.equal(await r3.lis([k1]), 0, 'et pas relu');
  const b = r3.bilan();
  assert.equal(b.trouves, 2); assert.equal(b.manques, 2); assert.equal(b.lues, 2); assert.equal(b.octetsLus, poids(u) + poids(g));
  assert.deepEqual(b.parNom, { usure: { trouves: 1, manques: 2, notes: 0 }, galerie: { trouves: 1, manques: 0, notes: 0 } });
  assert.equal(r3.note(k1, u), false, 'un résultat confirmé n\'est pas récrit');
  assert.equal(V().size, 2); assert.equal(F().size, 2);
  assert.equal(idb.etat.gets, 2, 'deux lectures de résultats en tout, pas une de plus');
  for (const r of [r1, r2, r3]) r.ferme();
});

test('réserve : le résultat est recopié à l\'appel de note', async () => {
  const { ouvre } = banc(), r1 = await ouvre(), k = r1.cle('boyaux', [1]);
  const x = new Float32Array([1, 2, 3]);
  r1.note(k, { x });
  x[0] = 99; x.fill(7);                       // la simulation continue de bouger ses tableaux
  await r1.confirme();
  const r2 = await ouvre(); await r2.lis([k]);
  assert.deepEqual(r2.prend(k), { x: new Float32Array([1, 2, 3]) });
  r1.ferme(); r2.ferme();
});

test('réserve : une séance abandonnée ne laisse rien, sauf ce qu\'une autre a récrit depuis', async () => {
  const { ouvre, calme, V, F, S } = banc();
  const r1 = await ouvre(), r2 = await ouvre(), k1 = r1.cle('a', [1]), k2 = r1.cle('a', [2]);
  r1.note(k1, tableau(10, 1)); r1.note(k2, tableau(10, 2));
  await calme();
  assert.equal(r2.note(k2, tableau(10, 3)), true, 'r2 ne connaît pas k2 : elle le récrit à son nom');
  await calme();
  assert.equal(F().get(k2).s, r2.seance);
  await r1.abandonne();
  assert.equal(V().has(k1), false); assert.equal(F().has(k1), false); assert.equal(S().has(r1.seance), false);
  assert.equal(V().has(k2), true); assert.equal(F().get(k2).s, r2.seance);
  assert.equal(await r1.confirme(), false, 'une séance abandonnée ne se confirme plus');
  assert.equal(r1.note(r1.cle('a', [3]), tableau(4)), false);
  await r2.confirme();
  await r2.abandonne();                                  // sans effet après la confirmation
  const r3 = await ouvre(); await r3.lis([k1, k2]);
  assert.equal(r3.prend(k1), undefined); assert.deepEqual(r3.prend(k2), tableau(10, 3));
  assert.equal(r1.bilan().abandonnee, true); assert.equal(r2.bilan().confirmee, true); assert.equal(r2.bilan().abandonnee, false);
  for (const r of [r1, r2, r3]) r.ferme();
});

test('réserve : un résultat récrit par une séance jamais confirmée n\'est plus servi (jamais un résultat douteux)', async () => {
  const { ouvre, calme, t, F } = banc();
  const rA = await ouvre(), rB = await ouvre(), k = rA.cle('a', [1]);
  rA.note(k, new Uint8Array([1, 1, 1])); await rA.confirme();
  rB.note(k, new Uint8Array([9, 9, 9]));               // rB, ouverte avant, ne le connaissait pas ; elle ne sera jamais confirmée
  await calme();
  const rC = await ouvre();
  assert.equal(rC.bilan().fiches, 0); assert.equal(await rC.lis([k]), 0);
  // une heure plus tard, le ménage d'un autre lancement retire ce que rB a laissé
  t.v += DELAI_ORPHELINE - 1000;
  assert.deepEqual(await rC.menage(false), { retirees: 0, octets: 0, restent: 1, taille: 3 });
  t.v += 2000;
  const m = await rC.menage(false);
  assert.equal(m.retirees, 1); assert.equal(F().size, 0);
  for (const r of [rA, rB, rC]) r.ferme();
});

test('réserve : autre code, autre arithmétique : rien n\'est relu ; le ménage complet les retire', async () => {
  const { ouvre, V, F, S } = banc();
  const vieux = await ouvre({ code: 'c0' }), kv = vieux.cle('a', [1]);
  vieux.note(kv, tableau(100)); await vieux.confirme();
  const autre = await ouvre({ pf: 'p0' }), ka = autre.cle('a', [1]);
  autre.note(ka, tableau(100)); await autre.confirme();
  const r = await ouvre(), k = r.cle('a', [1]);
  assert.notEqual(k, kv); assert.notEqual(k, ka);
  assert.equal(r.bilan().fiches, 0);
  assert.equal(await r.lis([k, kv, ka]), 0);
  assert.equal(r.prend(kv), undefined);
  r.note(k, tableau(100, 2));
  // sans confirmation, le ménage simple garde tout
  let m = await r.menage(false);
  assert.equal(m.retirees, 0); assert.equal(m.restent, 3);
  await r.confirme();
  m = await r.menage(true);
  assert.equal(m.retirees, 2); assert.equal(m.octets, 400); assert.equal(m.restent, 1); assert.equal(m.taille, 200);
  assert.deepEqual([...V().keys()], [k]); assert.deepEqual([...F().keys()], [k]); assert.deepEqual([...S().keys()], [r.seance]);
  for (const x of [vieux, autre, r]) x.ferme();
});

test('réserve : péremption, et date d\'usage rafraîchie quand le résultat sert', async () => {
  const { ouvre, t, F } = banc();
  const r1 = await ouvre(), k1 = r1.cle('a', [1]), k2 = r1.cle('a', [2]);
  r1.note(k1, tableau(10)); r1.note(k2, tableau(10)); await r1.confirme(); r1.ferme();
  const t0 = t.v;
  // 3 jours plus tard : sert, mais la date n'est pas récrite (moins de RAFRAICHI jours)
  t.v = t0 + 3 * JOUR;
  let r = await ouvre(); await r.lis([k1]); assert.ok(r.prend(k1)); await r.menage(false);
  assert.equal(F().get(k1).vu, t0); r.ferme();
  // RAFRAICHI jours et plus : k1 sert, sa date est récrite ; k2 ne sert pas
  t.v = t0 + (RAFRAICHI + 1) * JOUR;
  r = await ouvre(); await r.lis([k1]); assert.ok(r.prend(k1)); await r.menage(false);
  assert.equal(F().get(k1).vu, t.v); assert.equal(F().get(k2).vu, t0); r.ferme();
  const t1 = t.v;
  // k2 n'a servi à aucun lancement depuis PEREMPTION jours : retiré ; k1 reste
  t.v = t0 + PEREMPTION * JOUR + 1000;
  r = await ouvre(); assert.equal(r.bilan().fiches, 2);
  let m = await r.menage(false);
  assert.equal(m.retirees, 1); assert.equal(F().has(k2), false); assert.equal(F().get(k1).vu, t1); r.ferme();
  // k1 sert le jour même où il aurait été retiré : il est gardé et sa date récrite
  t.v = t1 + PEREMPTION * JOUR + 1000;
  r = await ouvre(); await r.lis([k1]); assert.ok(r.prend(k1)); m = await r.menage(false);
  assert.equal(m.retirees, 0); assert.equal(F().get(k1).vu, t.v); r.ferme();
  // horloge de l'appareil reculée de plus de PEREMPTION jours : la fiche, datée du « futur », est retirée aussi
  t.v -= (PEREMPTION + 1) * JOUR;
  r = await ouvre(); m = await r.menage(false);
  assert.equal(m.retirees, 1); assert.equal(F().size, 0); r.ferme();
});

test('réserve : séances jamais confirmées effacées après le délai, pas avant ; séances vides retirées', async () => {
  const { ouvre, calme, t, V, F, S } = banc();
  const perdue = await ouvre(), kp = perdue.cle('a', [1]);
  perdue.note(kp, tableau(10)); await calme();           // page fermée avant la fin : ni confirmée ni abandonnée
  const r = await ouvre(), k = r.cle('a', [2]);
  r.note(k, tableau(10)); await r.confirme();
  t.v += DELAI_ORPHELINE - 5000;
  let m = await r.menage(true);
  assert.equal(m.retirees, 0); assert.equal(S().size, 2);
  t.v += 10000;
  m = await r.menage(true);
  assert.equal(m.retirees, 1); assert.deepEqual([...F().keys()], [k]); assert.deepEqual([...V().keys()], [k]); assert.deepEqual([...S().keys()], [r.seance]);
  // une séance confirmée dont plus aucun résultat ne reste est retirée de la liste
  t.v += (PEREMPTION + 1) * JOUR;
  const r2 = await ouvre(); m = await r2.menage(false);
  assert.equal(m.retirees, 1); assert.equal(S().size, 0);
  // horloge reculée : une séance jamais confirmée datée du « futur » est effacée aussi
  const p2 = await ouvre(); p2.note(kp, tableau(10)); await calme();
  t.v -= 2 * DELAI_ORPHELINE;
  const r3 = await ouvre(); m = await r3.menage(false);
  assert.equal(m.retirees, 1); assert.equal(S().size, 0);
  for (const x of [perdue, r, r2, p2, r3]) x.ferme();
});

test('réserve : au-delà du plafond, les plus anciens partent d\'abord, jamais ce qui vient de servir ou d\'être écrit', async () => {
  const { ouvre, t, F } = banc();
  const cles = [];
  for (let i = 0; i < 5; i++) {
    const r = await ouvre(); const k = r.cle('a', [i]); cles.push(k);
    r.note(k, new Uint8Array(1000)); await r.confirme(); r.ferme(); t.v += 60000;
  }
  const r = await ouvre({ plafond: 3500 }), kn = r.cle('a', [99]);
  await r.lis([cles[0]]); assert.ok(r.prend(cles[0]));   // le plus ancien sert à ce lancement
  r.note(kn, new Uint8Array(1000)); await r.confirme();
  const m = await r.menage(true);
  // 6 000 octets pour un plafond de 3 500 : les 3 plus anciens qui n'ont pas servi partent (1, 2, 3)
  assert.equal(m.retirees, 3); assert.equal(m.taille, 3000); assert.equal(m.restent, 3);
  assert.deepEqual([...F().keys()].sort(), [cles[0], cles[4], kn].sort());
  r.ferme();
});

test('réserve : un résultat refusé (abîmé) est effacé et peut être noté de nouveau', async () => {
  const { ouvre, V, F } = banc();
  const r1 = await ouvre(), k = r1.cle('a', [1]), k2 = r1.cle('a', [2]);
  r1.note(k, { u: new Uint16Array(3) }); r1.note(k2, { u: new Uint16Array(3) }); await r1.confirme(); r1.ferme();
  // refusé puis recalculé et noté : le nouveau résultat remplace l'ancien
  const r2 = await ouvre(); await r2.lis([k, k2]);
  r2.refuse(k);                                           // pas encore servi : sans effet
  assert.ok(r2.prend(k)); r2.refuse(k); r2.refuse(k);
  assert.equal(r2.bilan().trouves, 0); assert.equal(r2.bilan().refus, 1);
  assert.equal(r2.note(k, { u: new Uint16Array([5, 6, 7]) }), true);
  // refusé sans être recalculé : effacé au ménage
  assert.ok(r2.prend(k2)); r2.refuse(k2);
  await r2.confirme(); const m = await r2.menage(true);
  assert.equal(m.retirees, 1); assert.equal(V().has(k2), false); assert.equal(F().has(k2), false);
  r2.ferme();
  const r3 = await ouvre(); await r3.lis([k, k2]);
  assert.deepEqual(r3.prend(k), { u: new Uint16Array([5, 6, 7]) }); assert.equal(r3.prend(k2), undefined);
  r3.ferme();
});

test('réserve : fiche sans résultat, résultat sans fiche : la base se répare', async () => {
  const { ouvre, V, F } = banc();
  const r1 = await ouvre(), k = r1.cle('a', [1]), k2 = r1.cle('a', [2]);
  r1.note(k, tableau(10)); r1.note(k2, tableau(10)); await r1.confirme(); r1.ferme();
  V().delete(k);                                          // base abîmée : la fiche de k reste, sans son résultat
  V().set('a|c1|p1|orphelin', tableau(10));               // et un résultat sans fiche
  const r2 = await ouvre();
  assert.equal(r2.bilan().fiches, 2);
  assert.equal(await r2.lis([k, k2]), 1);
  assert.equal(r2.prend(k), undefined);
  assert.equal(r2.note(k, tableau(10, 5)), true, 'la fiche sans résultat peut être récrite');
  await r2.confirme(); const m = await r2.menage(true);
  assert.equal(m.retirees, 1); assert.equal(V().has('a|c1|p1|orphelin'), false);
  assert.deepEqual([...V().keys()].sort(), [k, k2].sort()); assert.deepEqual([...F().keys()].sort(), [k, k2].sort());
  r2.ferme();
});

test('réserve : sans IndexedDB, ou si elle ne répond pas, pas de réserve et pas d\'erreur', async () => {
  assert.equal(await ouvreReserve({ idb: null, code: 'c' }), null);
  assert.equal(await ouvreReserve({ idb: undefined, code: 'c' }), null);
  assert.equal(await ouvreReserve({ idb: fausseIDB(), code: '' }), null);
  assert.equal(await ouvreReserve({ idb: fausseIDB(), code: 'a|b' }), null);
  assert.equal(await ouvreReserve({ idb: fausseIDB(), code: 'c', pf: 'x|y' }), null);
  assert.equal(await ouvreReserve({ idb: fausseIDB({ ouverture: 'leve' }), code: 'c' }), null);
  assert.equal(await ouvreReserve({ idb: fausseIDB({ ouverture: 'echec' }), code: 'c' }), null);
  const t0 = Date.now();
  assert.equal(await ouvreReserve({ idb: fausseIDB({ ouverture: 'muette' }), code: 'c', delai: 40 }), null);
  assert.ok(Date.now() - t0 < 1000);
  // base d'une autre forme (magasins absents) : pas de réserve
  const idb = fausseIDB(); idb.etat.bases.set('cubex-calculs', { magasins: new Map([['autre', new Map()]]) });
  assert.equal(await ouvreReserve({ idb, code: 'c', delai: 100 }), null);
});

test('réserve : une longue tâche juste après l\'ouverture ne la fait pas manquer ; une base muette est quand même lâchée', async () => {
  // v77, tablette 4 fois plus lente simulée : une tâche de plus de 5 s suivait l'ouverture ; compté à l'horloge, le
  // délai expirait avant la réponse, pourtant prête
  const occupe = ms => { const t = Date.now(); while (Date.now() - t < ms) { } };
  const p = ouvreReserve({ idb: fausseIDB(), code: 'c', pf: 'p', delai: 600 });
  occupe(1000);
  const r = await p;
  assert.ok(r, 'la réserve est ouverte'); r.ferme();
  const t0 = Date.now(), q = ouvreReserve({ idb: fausseIDB({ ouverture: 'muette' }), code: 'c', delai: 300 });
  occupe(1000);
  assert.equal(await q, null);
  const d = Date.now() - t0;
  assert.ok(d >= 1050 && d < 3000, `lâchée après ${d} ms : le temps où la page était occupée ne compte pas en entier`);
  // une page sans cesse occupée (tâches longues en série, onglet en arrière-plan) lâche quand même une base muette :
  // chaque tic en retard compte un peu, sinon le jeu attendrait la base pour toujours
  const t1 = Date.now(), q2 = ouvreReserve({ idb: fausseIDB({ ouverture: 'muette' }), code: 'c', delai: 300 });
  let lachee = false; q2.then(() => { lachee = true; });
  while (!lachee && Date.now() - t1 < 4000) { occupe(300); await new Promise(f => setImmediate(f)); }
  assert.equal(await q2, null);
  assert.ok(Date.now() - t1 < 2500, `lâchée après ${Date.now() - t1} ms, page toujours occupée`);
});

test('réserve : une fois ouverte, plus aucune minuterie de l\'ouverture ne tourne', async () => {
  const minuteries = () => process.getActiveResourcesInfo().filter(x => x === 'Timeout').length;
  const idb = fausseIDB();
  await idb.calme();
  const avant = minuteries();
  const r = await ouvreReserve({ idb, code: 'c', pf: 'p', delai: 4000 });
  assert.ok(r);
  await idb.calme();
  assert.equal(minuteries(), avant, 'la minuterie de l\'ouverture est arrêtée');
  r.ferme();
});

test('réserve en lecture seule : rien n\'est écrit, rien ne se confirme', async () => {
  const { ouvre, V, F, S, idb } = banc();
  const r1 = await ouvre(), k = r1.cle('a', [1]);
  r1.note(k, tableau(10)); await r1.confirme(); r1.ferme();
  const avant = idb.etat.ecritures;
  const r = await ouvre({ ecrit: false }), k2 = r.cle('a', [2]);
  assert.equal(r.ecrit, false);
  assert.equal(await r.lis([k]), 1); assert.deepEqual(r.prend(k), tableau(10));
  assert.equal(r.note(k2, tableau(10)), false);
  assert.equal(await r.confirme(), false);
  await r.abandonne();
  assert.equal(idb.etat.ecritures, avant, 'aucune transaction d\'écriture');
  assert.equal(V().size, 1); assert.equal(F().size, 1); assert.equal(S().size, 1);
  r.ferme();
});

test('réserve : lecture permise ou non, revue à chaque lecture', async () => {
  const { ouvre, idb } = banc();
  const r1 = await ouvre(), k1 = r1.cle('a', [1]), k2 = r1.cle('a', [2]), k3 = r1.cle('a', [3]);
  r1.note(k1, tableau(10, 1)); r1.note(k2, tableau(10, 2)); r1.note(k3, tableau(10, 3)); await r1.confirme(); r1.ferme();
  let permis = true, appels = 0;
  const r = await ouvre({ lecture: () => { appels++; return permis; } });
  assert.equal(await r.lis([k1]), 1); assert.deepEqual(r.prend(k1), tableau(10, 1));
  permis = false;
  const l0 = idb.etat.lectures;
  assert.equal(await r.lis([k2, k3]), 0); assert.equal(r.prend(k2), undefined);
  assert.equal(idb.etat.lectures, l0, 'rien n\'est demandé à la base');
  assert.equal(r.bilan().bloquees, 2); assert.equal(r.bilan().manques, 1);
  permis = true;
  assert.equal(await r.lis([k2]), 1, 'permise de nouveau : lue'); assert.deepEqual(r.prend(k2), tableau(10, 2));
  assert.equal(appels, 3, 'demandé à chaque lecture');
  assert.equal(await r.lis([]), 0); assert.equal(appels, 3, 'pas demandé quand il n\'y a rien à lire');
  r.ferme();
  // une réponse qui n'est pas exactement oui, ou une erreur : pas de lecture
  for (const lecture of [() => 1, () => 'oui', () => undefined, () => { throw new Error('x'); }]) {
    const q = await ouvre({ lecture });
    assert.equal(await q.lis([k3]), 0); assert.equal(q.bilan().bloquees, 1); q.ferme();
  }
});

test('réserve : espace plein, l\'écriture est annulée en entier et la réserve se tait', async () => {
  const { ouvre, V, F, S, idb } = banc({ quota: 2500 });
  const r = await ouvre(), k1 = r.cle('a', [1]), k2 = r.cle('a', [2]), k3 = r.cle('a', [3]);
  assert.equal(r.note(k1, new Uint8Array(1000)), true);
  await idb.calme();
  assert.equal(V().size, 1);
  assert.equal(r.note(k2, new Uint8Array(1000)), true); assert.equal(r.note(k3, new Uint8Array(1000)), true);   // même transaction : 3 000 > 2 500
  await idb.calme();
  assert.deepEqual([...V().keys()], [k1]); assert.deepEqual([...F().keys()], [k1]);
  const b = r.bilan();
  assert.equal(b.plein, true); assert.equal(b.notes, 1); assert.equal(b.octetsNotes, 1000); assert.equal(b.echecs, 2); assert.equal(b.parNom.a.notes, 1);
  assert.equal(r.note(r.cle('a', [4]), new Uint8Array(10)), false, 'plus de note une fois l\'espace plein');
  assert.equal(await r.confirme(), true);
  const r2 = await ouvre(); await r2.lis([k1, k2, k3]);
  assert.ok(r2.prend(k1)); assert.equal(r2.prend(k2), undefined); assert.equal(r2.prend(k3), undefined);
  assert.equal(S().get(r.seance).ok, true);
  r.ferme(); r2.ferme();
  // la toute première écriture échoue : la séance n'est pas inscrite, et rien ne reste
  const B = banc({ quota: 10 }), q = await B.ouvre();
  q.note(q.cle('a', [1]), new Uint8Array(100)); await B.idb.calme();
  assert.equal(B.V().size, 0); assert.equal(B.F().size, 0); assert.equal(B.S().size, 0);
  assert.equal(await q.confirme(), true); assert.equal(B.S().size, 0);
  q.ferme();
});

test('réserve : une écriture refusée par la base n\'abîme rien', async () => {
  const { ouvre, V, F, S, idb } = banc();
  const r = await ouvre(), k1 = r.cle('a', [1]), k2 = r.cle('a', [2]);
  idb.etat.pannePut = (magasin, k) => magasin === 'fiches' && k === k2;   // la fiche de k2 ne s'écrit pas
  r.note(k1, tableau(10)); r.note(k2, tableau(10));
  await idb.calme();
  assert.equal(V().size, 0, 'tout ou rien : pas de résultat sans sa fiche'); assert.equal(F().size, 0);
  assert.equal(r.bilan().echecs, 2); assert.equal(r.bilan().notes, 0);
  idb.etat.pannePut = null;
  // l'écriture suivante réussit : la séance, que l'échec avait emportée, est inscrite de nouveau avec elle
  const k3 = r.cle('a', [3]);
  assert.equal(r.note(k3, tableau(10)), true);
  await idb.calme();
  assert.deepEqual([...F().keys()], [k3]); assert.equal(S().get(r.seance)?.ok, false);
  assert.equal(r.bilan().plein, false);
  r.ferme();
});

test('réserve : lecture trop lente, on n\'attend pas et on ne redemande plus', async () => {
  const { ouvre, idb } = banc();
  const r1 = await ouvre(), k = r1.cle('a', [1]), k2 = r1.cle('a', [2]);
  r1.note(k, tableau(10)); r1.note(k2, tableau(10)); await r1.confirme(); r1.ferme();
  const r = await ouvre({ attente: 30 });
  idb.etat.lenteur = 400;
  const t0 = Date.now();
  assert.equal(await r.lis([k]), 0);
  const duree = Date.now() - t0;
  assert.ok(duree >= 30 && duree < 350, `attente bornée (${duree} ms)`);
  assert.equal(r.bilan().lente, true);
  assert.equal(r.prend(k), undefined);
  const lectures = idb.etat.lectures;
  assert.equal(await r.lis([k2]), 0); assert.equal(idb.etat.lectures, lectures, 'plus de lecture');
  assert.equal(r.note(r.cle('a', [3]), tableau(10)), false, 'ni d\'écriture');
  await pause(450);
  assert.equal(r.bilan().enMemoire, 0, 'un résultat arrivé trop tard n\'est pas retenu');
  idb.etat.lenteur = 0; r.ferme();
  // une lecture un peu lente mais dans les temps arrive
  const r3 = await ouvre({ attente: 300 }); idb.etat.lenteur = 20;
  assert.equal(await r3.lis([k, k2]), 2); assert.equal(r3.bilan().lente, false);
  idb.etat.lenteur = 0; r3.ferme();
});

test('réserve : les notes d\'une même suite partagent une écriture ; la séance n\'est inscrite qu\'une fois', async () => {
  const { ouvre, idb, S, F } = banc();
  const r = await ouvre(), avant = idb.etat.ecritures, puts = idb.etat.puts;
  for (let i = 0; i < 5; i++) assert.equal(r.note(r.cle('a', [i]), tableau(4)), true);
  assert.equal(idb.etat.ecritures - avant, 1);
  await Promise.resolve();
  assert.equal(r.note(r.cle('a', [5]), tableau(4)), true);   // après une attente : une autre écriture (la première n'est pas reprise)
  assert.equal(idb.etat.ecritures - avant, 2);
  await idb.calme();
  assert.equal(r.note(r.cle('a', [6]), tableau(4)), true);   // plus tard : encore une autre
  assert.equal(idb.etat.ecritures - avant, 3);
  await idb.calme();
  assert.equal(F().size, 7); assert.equal(S().size, 1);
  assert.equal([...F().values()].every(f => f.s === r.seance && f.o === 8 && f.vu === 1e12), true);
  assert.equal(await r.confirme(), true); assert.equal(await r.confirme(), true);
  assert.equal(idb.etat.ecritures - avant, 4);
  assert.equal(idb.etat.puts - puts, 7 * 2 + 2, 'deux écritures par résultat, la séance inscrite une fois, confirmée une fois');
  assert.equal(r.bilan().notes, 7); assert.equal(r.bilan().octetsNotes, 56);
  r.ferme();
});

test('réserve : lis ne demande que ce qui est gardé, une seule fois', async () => {
  const { ouvre, idb } = banc();
  const r1 = await ouvre(), k = r1.cle('a', [1]);
  r1.note(k, tableau(10)); await r1.confirme(); r1.ferme();
  const r = await ouvre(), l0 = idb.etat.lectures, g0 = idb.etat.gets;
  assert.equal(await r.lis([]), 0); assert.equal(await r.lis([null, undefined, 'inconnue', r.cle('a', [2])]), 0);
  assert.equal(idb.etat.lectures, l0, 'pas de transaction pour des clés inconnues');
  const [n1, n2] = await Promise.all([r.lis([k, k]), r.lis([k])]);
  assert.equal(n1 + n2, 1); assert.equal(idb.etat.gets - g0, 1);
  assert.equal(r.libere(), 1); assert.equal(r.prend(k), undefined); assert.equal(r.bilan().enMemoire, 0);
  r.ferme();
});

test('réserve : un résultat trop gros n\'est pas gardé ; une valeur absente non plus', async () => {
  const { ouvre, V } = banc(), r = await ouvre();
  assert.equal(r.note(r.cle('a', [1]), new Uint8Array(FICHE_MAX + 1)), false);
  assert.equal(r.note(r.cle('a', [2]), undefined), false);
  assert.equal(r.note(null, tableau(3)), false);
  await pause(8); assert.equal(V().size, 0); assert.equal(r.bilan().notes, 0);
  r.ferme();
});

test('réserve fermée : plus rien ne se fait, sans erreur', async () => {
  const { ouvre, V } = banc(), r = await ouvre(), k = r.cle('a', [1]);
  r.note(k, tableau(4)); await r.confirme();
  r.ferme(); r.ferme();
  assert.equal(await r.lis([k]), 0); assert.equal(r.prend(k), undefined); assert.equal(r.note(r.cle('a', [2]), tableau(4)), false);
  assert.equal(await r.confirme(), false); await r.abandonne();
  assert.deepEqual(await r.menage(true), { retirees: 0, octets: 0, restent: 0, taille: 0 });
  assert.equal(V().size, 1);
});

test('réserve : la connexion se referme pendant une écriture, la note échoue sans erreur', async () => {
  const idb = fausseIDB(); let bd = null;
  const vraiOpen = idb.open.bind(idb);
  idb.open = nom => { const d = vraiOpen(nom); const s = Object.getOwnPropertyDescriptor(d, 'onsuccess'); let f = null;
    Object.defineProperty(d, 'onsuccess', { get: () => f, set: v => { f = () => { bd = d.result; v(); }; } }); return d; };
  const r = await ouvreReserve({ idb, code: 'c1', pf: 'p1' });
  assert.ok(r && bd);
  bd.close();                                              // une autre fenêtre a demandé une nouvelle version de la base
  assert.equal(r.note(r.cle('a', [1]), tableau(4)), false);
  assert.equal(r.bilan().echecs, 1);
  assert.equal(await r.lis([r.cle('a', [1])]), 0);
  assert.equal(await r.confirme(), true);                  // rien d'écrit : rien à confirmer
  assert.deepEqual(await r.menage(false), { retirees: 0, octets: 0, restent: 0, taille: 0 });
});
