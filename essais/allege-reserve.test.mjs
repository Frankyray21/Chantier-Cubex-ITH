// Essais de la réserve des formes allégées (js/allege-reserve.js) : empreinte d'un maillage, contrôle d'une fiche relue,
// ouverture de la réserve quand le navigateur n'en offre pas, et le parcours complet « relire, sinon calculer et garder ».
// IndexedDB n'existe pas dans Node : une fausse base en mémoire en tient lieu ici (mêmes appels, réponses différées).
// La vraie est essayée dans le navigateur (deux chargements de suite : le second ne calcule plus rien).
//   node --test essais/allege-reserve.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshoptSimplifier as S } from '../vendor/meshopt_simplifier.module.js';
import { formeAllegee, SIGNATURE, REVISION, GAIN } from '../js/allege-calcul.js';
import { empreinte, valide, ouvreReserve, formeGardee, aRafraichir, perimeAvant, PEREMPTION, RAFRAICHI } from '../js/allege-reserve.js';
await S.ready;

const JOUR = 86400000;
// cylindre d'axe y à sommets partagés, fermé par deux éventails
function cylindre(r, h, seg, etages = 4) {
  const P = [], I = [];
  for (let j = 0; j <= etages; j++) for (let i = 0; i < seg; i++) { const a = 2 * Math.PI * i / seg; P.push(r * Math.cos(a), h * j / etages, r * Math.sin(a)); }
  for (let j = 0; j < etages; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg, c = a + seg, d = b + seg; I.push(a, c, b, b, c, d); }
  const bas = P.length / 3; P.push(0, 0, 0); const haut = bas + 1; P.push(0, h, 0);
  for (let i = 0; i < seg; i++) { I.push(bas, i, (i + 1) % seg); I.push(haut, etages * seg + (i + 1) % seg, etages * seg + i); }
  return { position: new Float32Array(P), index: new Uint32Array(I) };
}
const boite = () => ({ position: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]),
  index: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5]) });

// ---------- fausse base ----------
function fausseBase({ lenteur = 0, panne = null } = {}) {
  const bases = new Map(), journal = { ecritures: 0, lectures: 0, fermetures: 0, ouvertures: 0 };
  const plus = f => setTimeout(f, lenteur);
  const requete = calc => { const q = { result: undefined, onsuccess: null, onerror: null }; plus(() => { try { q.result = calc(); } catch (e) { q.onerror?.({ preventDefault() { } }); return; } q.onsuccess?.(); }); return q; };
  const magasin = (m, mode) => ({
    get: cle => requete(() => { journal.lectures++; if (panne === 'lecture') throw new Error('illisible'); const v = m.donnees.get(cle); return v === undefined ? undefined : structuredClone(v); }),
    put: (v, cle) => {
      if (mode !== 'readwrite') throw new Error('lecture seule');
      if (panne === 'ecriture') throw new Error('espace plein');
      const copie = structuredClone(v);                         // comme IndexedDB : la valeur est recopiée à l'appel
      return requete(() => { journal.ecritures++; m.donnees.set(cle, copie); return cle; });
    },
    delete: cle => requete(() => { m.donnees.delete(cle); }),
    index: nom => ({
      openKeyCursor: plage => {
        const chemin = m.index.get(nom); if (!chemin) throw new Error('index absent');
        const cles = [...m.donnees].filter(([, v]) => plage.ouvert ? v[chemin] < plage.haut : v[chemin] <= plage.haut).sort((a, b) => a[1][chemin] - b[1][chemin]).map(([k]) => k);
        const q = { result: undefined, onsuccess: null, onerror: null }; let i = 0;
        const avance = () => plus(() => { q.result = i < cles.length ? { primaryKey: cles[i++], continue: avance } : null; q.onsuccess?.(); });
        avance(); return q;
      },
    }),
  });
  const idb = {
    open(nom) {
      journal.ouvertures++;
      if (panne === 'leve') throw new Error('refusé');
      const dem = { result: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
      if (panne === 'muet') return dem;
      plus(() => {
        if (panne === 'erreur') { dem.onerror?.({ preventDefault() { } }); return; }
        if (panne === 'bloque') { dem.onblocked?.(); return; }
        let bd = bases.get(nom); const neuve = !bd;
        if (neuve) bases.set(nom, bd = { magasins: new Map() });
        dem.result = {
          createObjectStore(n) { const m = { donnees: new Map(), index: new Map() }; bd.magasins.set(n, m); return { createIndex(i, chemin) { m.index.set(i, chemin); } }; },
          transaction(n, mode) { const m = bd.magasins.get(n); if (!m) throw new Error('magasin absent'); return { objectStore: () => magasin(m, mode) }; },
          close() { journal.fermetures++; }, onversionchange: null,
        };
        if (neuve) dem.onupgradeneeded?.();
        dem.onsuccess?.();
      });
      return dem;
    },
  };
  const plage = { upperBound: (haut, ouvert) => ({ haut, ouvert: !!ouvert }) };
  const contenu = (nom = 'cubex-ombres') => bases.get(nom)?.magasins.get('formes')?.donnees;
  const brut = (nom = 'cubex-ombres') => bases.get(nom)?.magasins.get('formes');
  return { idb, plage, journal, contenu, brut };
}
const calme = (ms = 5) => new Promise(r => setTimeout(r, ms));
// outil d'allègement espion : compte les appels
const espion = () => { const e = { appels: 0, simplify: (...a) => { e.appels++; return S.simplify(...a); } }; return e; };

// ---------- empreinte ----------
test('empreinte : mêmes nombres, même clé, où qu\'ils soient en mémoire ; un seul bit changé, autre clé', () => {
  const m = cylindre(0.05, 0.3, 24), e = 0.002;
  const k = empreinte(m.position, m.index, e);
  assert.equal(k, empreinte(m.position.slice(), m.index.slice(), e));
  // mêmes nombres au milieu d'un tableau plus grand (décalage en mémoire)
  const grand = new Float32Array(m.position.length + 10); grand.set(m.position, 7);
  const gi = new Uint32Array(m.index.length + 5); gi.set(m.index, 3);
  assert.equal(k, empreinte(grand.subarray(7, 7 + m.position.length), gi.subarray(3, 3 + m.index.length), e));
  // numéros sur 16 bits ou sur 32 bits : mêmes triangles, même clé
  assert.equal(k, empreinte(m.position, Uint16Array.from(m.index), e));
  // la clé porte la révision du calcul, l'écart permis et les deux tailles
  assert.ok(k.startsWith(SIGNATURE + '|' + e + '|' + m.position.length / 3 + '|' + m.index.length / 3 + '|'), k);
  assert.ok(SIGNATURE.startsWith('r' + REVISION + ','));
  // un bit changé n'importe où : toutes les clés diffèrent, entre elles aussi
  const cles = new Set([k]);
  const bits = new Uint32Array(m.position.buffer.slice(0));
  for (let q = 0; q < 300; q++) {
    const p = new Uint32Array(bits), i = (q * 7919) % p.length; p[i] ^= 1 << (q % 32);
    cles.add(empreinte(new Float32Array(p.buffer), m.index, e));
  }
  for (let q = 0; q < 300; q++) {
    const I = m.index.slice(), i = (q * 104729) % I.length; I[i] ^= 1 << (q % 5);
    cles.add(empreinte(m.position, I, e));
  }
  assert.equal(cles.size, 601);
  // chacun des deux hachages, seul, sépare déjà ces 601 maillages, et ils ne sont pas le même nombre écrit deux fois
  const champs = [...cles].map(c => c.split('|').slice(-2));
  assert.equal(new Set(champs.map(c => c[0])).size, 601);
  assert.equal(new Set(champs.map(c => c[1])).size, 601);
  assert.ok(champs.every(c => c[0] !== c[1]));
  // écart permis, ordre des triangles, sommets en plus, maillage sans index : autres clés
  assert.notEqual(k, empreinte(m.position, m.index, 0.0020000001));
  const I2 = m.index.slice(); [I2[0], I2[3]] = [I2[3], I2[0]]; [I2[1], I2[4]] = [I2[4], I2[1]]; [I2[2], I2[5]] = [I2[5], I2[2]];
  assert.notEqual(k, empreinte(m.position, I2, e));
  const plus = new Float32Array(m.position.length + 3); plus.set(m.position);
  assert.notEqual(k, empreinte(plus, m.index, e));
  assert.notEqual(empreinte(m.position, null, e), empreinte(m.position, Uint32Array.from({ length: m.position.length / 3 }, (_, i) => i), e));
  // les sommets et les triangles ne se confondent pas : un mot passé de la fin des sommets au début des triangles
  const a = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8, 9]), ia = new Uint32Array([0, 1, 2]);
  const b = new Float32Array([1, 2, 3, 4, 5, 6]), ib = new Uint32Array(new Float32Array([7, 8, 9]).buffer);
  assert.notEqual(empreinte(a, null, e).split('|').slice(-2).join(), empreinte(b, ib, e).split('|').slice(-2).join());
  assert.notEqual(empreinte(a, ia, e), empreinte(a, null, e));
});

// ---------- contrôle d'une fiche relue ----------
test('fiche relue : acceptée seulement si elle va au maillage (taille, type, numéros de sommets, gain)', () => {
  const n = 100, tri = 60, f = () => ({ index: new Uint16Array([0, 1, 2, 3, 4, 99]), origine: tri, forme: 2, composantes: 1, renonces: 0, vu: 1e12 });
  assert.equal(valide(f(), n, tri), true);
  assert.equal(valide({ ...f(), index: null, forme: tri }, n, tri), true, '« rien à gagner » est retenu aussi');
  assert.equal(valide(undefined, n, tri), false);
  assert.equal(valide(null, n, tri), false);
  assert.equal(valide('fiche', n, tri), false);
  assert.equal(valide({ ...f(), origine: tri + 1 }, n, tri), false, 'autre nombre de triangles');
  assert.equal(valide({ ...f(), index: null, origine: tri + 1 }, n, tri), false);
  assert.equal(valide({ ...f(), vu: undefined }, n, tri), false, 'sans date');
  assert.equal(valide({ ...f(), index: new Uint16Array([0, 1, 2, 3, 4, 100]) }, n, tri), false, 'numéro hors des sommets');
  assert.equal(valide({ ...f(), index: new Uint32Array([0, 1, 2, 3, 4, 99]) }, n, tri), false, '32 bits pour 100 sommets');
  assert.equal(valide({ ...f(), index: new Uint32Array([0, 1, 2, 3, 4, 99]) }, 70000, tri), true);
  assert.equal(valide({ ...f(), index: new Uint16Array([0, 1, 2, 3, 4, 99]) }, 70000, tri), false, '16 bits pour 70 000 sommets');
  assert.equal(valide({ ...f(), index: [0, 1, 2, 3, 4, 99] }, n, tri), false, 'tableau ordinaire');
  assert.equal(valide({ ...f(), index: new Uint16Array([0, 1, 2, 3, 4]) }, n, tri), false, 'pas un multiple de 3');
  assert.equal(valide({ ...f(), index: new Uint16Array([0, 1, 2, 3, 4]), forme: 5 / 3 }, n, tri), false, 'pas un multiple de 3, nombre annoncé accordé');
  assert.equal(valide({ ...f(), index: new Uint16Array(0), forme: 0 }, n, tri), false, 'vide');
  assert.equal(valide({ ...f(), forme: 3 }, n, tri), false, 'nombre de triangles annoncé faux');
  // une forme qui n'allège pas assez n'aurait jamais dû être gardée
  const gros = Math.floor(tri * GAIN) + 1;
  assert.equal(valide({ ...f(), index: new Uint16Array(gros * 3), forme: gros }, n, tri), false);
  assert.equal(valide({ ...f(), index: new Uint16Array((gros - 1) * 3), forme: gros - 1 }, n, tri), true);
});

// ---------- ouverture ----------
test('réserve absente, refusée, muette ou en erreur : null, jamais d\'erreur levée', async () => {
  assert.equal(await ouvreReserve({ idb: undefined }), null);
  assert.equal(await ouvreReserve({ idb: null }), null);
  // refus, erreur, blocage : la réponse vient tout de suite, sans attendre le délai
  for (const panne of ['leve', 'erreur', 'bloque']) {
    const d = Date.now();
    assert.equal(await ouvreReserve({ ...fausseBase({ panne }), delai: 3000 }), null, panne);
    assert.ok(Date.now() - d < 1500, panne + ' : sans attendre le délai');
  }
  const t0 = Date.now();
  assert.equal(await ouvreReserve({ ...fausseBase({ panne: 'muet' }), delai: 30 }), null);
  assert.ok(Date.now() - t0 >= 25 && Date.now() - t0 < 2000, 'attend le délai, pas plus');
  // la base répond après le délai : on s'en passe, et elle est refermée
  const B = fausseBase({ lenteur: 40 });
  assert.equal(await ouvreReserve({ ...B, delai: 5 }), null);
  await calme(80);
  assert.equal(B.journal.fermetures, 1);
});

test('réserve ouverte : lire, écrire, retirer ce qui est périmé ; les pannes de lecture et d\'écriture sont sans suite', async () => {
  const B = fausseBase(), R = await ouvreReserve(B);
  assert.ok(R);
  assert.equal(await R.lit('absente'), undefined);
  const fiche = { index: new Uint16Array([0, 1, 2]), origine: 10, forme: 1, composantes: 1, renonces: 0, vu: 1000 };
  R.ecrit('a', fiche); fiche.index[0] = 7; fiche.vu = 5;              // la fiche est recopiée à l'écriture
  await calme();
  assert.deepEqual(await R.lit('a'), { index: new Uint16Array([0, 1, 2]), origine: 10, forme: 1, composantes: 1, renonces: 0, vu: 1000 });
  R.ecrit('b', { index: null, origine: 4, forme: 4, composantes: 1, renonces: 0, vu: 2000 });
  R.ecrit('c', { index: null, origine: 4, forme: 4, composantes: 1, renonces: 0, vu: 3000 });
  await calme();
  assert.equal(await R.menage(2000), 1, 'seule la fiche d\'avant la date est retirée (date égale : gardée)');
  assert.deepEqual([...B.contenu().keys()].sort(), ['b', 'c']);
  assert.equal(await R.menage(2000), 0);
  assert.equal(await R.menage(1e9), 2);
  assert.equal(B.contenu().size, 0);
  // une deuxième ouverture retrouve la même base (pas de nouvelle création)
  R.ecrit('d', { index: null, origine: 4, forme: 4, composantes: 1, renonces: 0, vu: 1 }); await calme();
  const R2 = await ouvreReserve(B);
  assert.equal((await R2.lit('d')).origine, 4);
  // pannes : lecture illisible → undefined ; écriture refusée → rien ; ménage sans index → 0
  const L = await ouvreReserve(fausseBase({ panne: 'lecture' }));
  assert.equal(await L.lit('a'), undefined);
  const E = await ouvreReserve(fausseBase({ panne: 'ecriture' }));
  assert.doesNotThrow(() => E.ecrit('a', fiche));
  assert.equal(await E.lit('a'), undefined);
  // base ancienne sans l'index des dates : le ménage ne lève rien et ne retire rien
  const sansIndex = fausseBase(), R3 = await ouvreReserve(sansIndex);
  R3.ecrit('x', { index: null, origine: 1, forme: 1, vu: 1 }); await calme();
  sansIndex.brut().index.clear();
  assert.equal(await R3.menage(1e9), 0);
  assert.equal(sansIndex.contenu().size, 1);
});

test('dates : dernier usage récrit après RAFRAICHI jours, fiche périmée après PEREMPTION jours', () => {
  const t = 1e12;
  assert.equal(aRafraichir({ vu: t - RAFRAICHI * JOUR }, t), false);
  assert.equal(aRafraichir({ vu: t - RAFRAICHI * JOUR - 1 }, t), true);
  assert.equal(perimeAvant(t), t - PEREMPTION * JOUR);
  assert.ok(PEREMPTION > 2 * RAFRAICHI, 'une fiche qui sert ne peut pas être périmée entre deux récritures');
});

// ---------- relire, sinon calculer et garder ----------
test('première fois : calculée et gardée ; fois suivantes : relue sans calcul, mêmes triangles', async () => {
  const B = fausseBase(), R = await ouvreReserve(B), m = cylindre(0.05, 0.3, 48, 6), e = 0.002, E = espion(), t = 1e12;
  const direct = formeAllegee(S, m, e);
  assert.ok(direct.index && direct.triangles.forme < direct.triangles.origine * GAIN);
  const r1 = await formeGardee(E, R, m.position, m.index, e, t);
  assert.equal(r1.reserve, false);
  assert.ok(E.appels > 0);
  assert.deepEqual(r1.index, direct.index);
  assert.deepEqual(r1.triangles, direct.triangles);
  assert.deepEqual([r1.composantes, r1.renonces], [direct.composantes, direct.renonces]);
  await calme();
  assert.equal(B.contenu().size, 1);
  const cle = empreinte(m.position, m.index, e);
  assert.deepEqual(B.contenu().get(cle), { index: direct.index, origine: direct.triangles.origine, forme: direct.triangles.forme, composantes: direct.composantes, renonces: direct.renonces, vu: t });
  // le tableau rendu peut être cédé (ou modifié) sans abîmer la fiche gardée
  r1.index.fill(0);
  E.appels = 0;
  const r2 = await formeGardee(E, R, m.position.slice(), m.index.slice(), e, t + JOUR);
  assert.equal(r2.reserve, true);
  assert.equal(E.appels, 0, 'aucun calcul');
  assert.deepEqual(r2.index, direct.index);
  assert.deepEqual(r2.triangles, direct.triangles);
  assert.deepEqual([r2.composantes, r2.renonces], [direct.composantes, direct.renonces]);
  await calme();
  assert.equal(B.contenu().get(cle).vu, t, 'dernier usage récent : pas de récriture');
  assert.equal(B.journal.ecritures, 1);
  // autre écart permis, autre maillage : calculés à leur tour, gardés à part
  const r3 = await formeGardee(E, R, m.position, m.index, 0.001, t);
  assert.equal(r3.reserve, false);
  const m2 = cylindre(0.05, 0.3, 40, 6), r4 = await formeGardee(E, R, m2.position, m2.index, e, t);
  assert.equal(r4.reserve, false);
  await calme();
  assert.equal(B.contenu().size, 3);
  // dernier usage ancien : la fiche est relue et sa date récrite, les triangles ne changent pas
  E.appels = 0;
  const tard = t + (RAFRAICHI + 1) * JOUR, r5 = await formeGardee(E, R, m.position, m.index, e, tard);
  assert.equal(r5.reserve, true); assert.equal(E.appels, 0);
  await calme();
  assert.equal(B.contenu().get(cle).vu, tard);
  assert.deepEqual(B.contenu().get(cle).index, direct.index);
});

test('rien à gagner : retenu aussi, pour ne pas refaire le calcul à chaque lancement', async () => {
  const B = fausseBase(), R = await ouvreReserve(B), m = boite(), E = espion(), t = 1e12;
  const r1 = await formeGardee(E, R, m.position, m.index, 0.002, t);
  assert.equal(r1.index, null); assert.equal(r1.reserve, false);
  await calme();
  assert.equal(B.contenu().size, 1);
  const r2 = await formeGardee(E, R, m.position, m.index, 0.002, t);
  assert.equal(r2.index, null); assert.equal(r2.reserve, true);
  assert.deepEqual(r2.triangles, r1.triangles);
  // un cylindre assez fin pour que meshoptimizer soit appelé, mais sans gain suffisant : l'espion ne tourne qu'une fois
  const fin = cylindre(0.004, 0.02, 6, 1), a0 = E.appels;
  const f1 = await formeGardee(E, R, fin.position, fin.index, 0.0001, t); await calme();
  const a1 = E.appels;
  const f2 = await formeGardee(E, R, fin.position, fin.index, 0.0001, t);
  assert.equal(f1.index, null); assert.equal(f2.index, null); assert.equal(f2.reserve, true);
  assert.equal(E.appels, a1, 'pas de second calcul');
  assert.ok(a1 >= a0);
});

test('fiche abîmée dans la réserve : jamais utilisée, la forme est recalculée et la fiche remplacée', async () => {
  const m = cylindre(0.05, 0.3, 48, 6), e = 0.002, t = 1e12, direct = formeAllegee(S, m, e), cle = empreinte(m.position, m.index, e);
  const n = m.position.length / 3;
  const abimees = [
    f => { f.index[5] = n; },                                         // numéro de sommet hors du maillage
    f => { f.index = new Uint32Array(f.index); },                     // mauvais type
    f => { f.index = f.index.subarray(0, f.index.length - 1); },      // triangle incomplet
    f => { f.forme += 1; },                                           // nombre de triangles faux
    f => { f.origine -= 1; },                                         // fiche d'un autre maillage
    f => { delete f.vu; },
    f => { f.index = new Uint16Array(m.index.length); f.forme = m.index.length / 3; },   // « forme » aussi lourde que l'origine
  ];
  for (const [i, abime] of abimees.entries()) {
    const B = fausseBase(), R = await ouvreReserve(B), E = espion();
    await formeGardee(E, R, m.position, m.index, e, t); await calme();
    abime(B.contenu().get(cle));
    E.appels = 0;
    const r = await formeGardee(E, R, m.position, m.index, e, t + 1);
    assert.equal(r.reserve, false, 'cas ' + i);
    assert.ok(E.appels > 0, 'cas ' + i);
    assert.deepEqual(r.index, direct.index, 'cas ' + i);
    await calme();
    assert.deepEqual(B.contenu().get(cle).index, direct.index, 'fiche remplacée, cas ' + i);
    assert.equal(B.contenu().get(cle).vu, t + 1);
  }
});

test('sans réserve, ou avec une réserve en panne : la forme est calculée à chaque fois, sans erreur', async () => {
  const m = cylindre(0.05, 0.3, 48, 6), e = 0.002, direct = formeAllegee(S, m, e);
  for (const R of [null, await ouvreReserve(fausseBase({ panne: 'lecture' })), await ouvreReserve(fausseBase({ panne: 'ecriture' }))]) {
    const E = espion();
    for (let k = 0; k < 2; k++) {
      E.appels = 0;
      const r = await formeGardee(E, R, m.position, m.index, e);
      assert.equal(r.reserve, false); assert.ok(E.appels > 0);
      assert.deepEqual(r.index, direct.index);
      await calme();
    }
  }
  // maillage sans index
  const P = new Float32Array(m.index.length * 3); for (let i = 0; i < m.index.length; i++) P.set(m.position.subarray(m.index[i] * 3, m.index[i] * 3 + 3), i * 3);
  const B = fausseBase(), R = await ouvreReserve(B), E = espion();
  const r1 = await formeGardee(E, R, P, null, e); await calme();
  const r2 = await formeGardee(E, R, P, null, e);
  assert.equal(r1.reserve, false); assert.equal(r2.reserve, true);
  assert.deepEqual(r2.index, formeAllegee(S, { position: P }, e).index);
  // une entrée incohérente lève la même erreur que le calcul direct, et rien n'est gardé
  await assert.rejects(formeGardee(E, R, P, null, -1), /négatif/);
  await calme();
  assert.equal(B.contenu().size, 1);
});
