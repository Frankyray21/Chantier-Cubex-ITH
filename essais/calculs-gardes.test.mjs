// Essais des calculs du lancement gardés d'une visite à l'autre (js/calculs-gardes.js, v77) : usure de la Cubex, galerie,
// mise en place des boyaux du mât. Pour chacun : le résultat relu de la réserve est celui qu'on aurait calculé, octet
// pour octet ; le calcul n'est pas refait quand ses entrées sont les mêmes, il l'est dès qu'une seule change ; et un
// résultat abîmé est écarté. La réserve est la vraie (js/reserve.js) sur la fausse IndexedDB de essais/fausse-idb.mjs.
//   node --test essais/calculs-gardes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
register('./carte-import.mjs', import.meta.url);
import { fausseIDB } from './fausse-idb.mjs';
import { fauxDocument, resumeGalerie, empreinteGalerie, CAS } from './resume-galerie.mjs';
fauxDocument();
const THREE = await import('../vendor/three.module.min.js');
const { ouvreReserve } = await import('../js/reserve.js');
const { garde, usureGardee, galerieGardee, poseGardee } = await import('../js/calculs-gardes.js');
const { usureCubex } = await import('../js/p3d/viewer/usure.js');
const { construitGalerie, calculeGalerie, monteGalerie, entreesGalerie, galerieValide } = await import('../js/galerie.js');
const { creeBoyauxMat, PAS } = await import('../js/boyaux.js');

// une suite de lancements sur la même fausse base : chaque séance ouvre la réserve, travaille, puis est confirmée
function appareil() {
  const idb = fausseIDB();
  const ouvre = (o = {}) => ouvreReserve({ idb, code: 'c77', pf: 'p', delai: 500, attente: 300, ...o });
  const seance = async (travail, o) => { const r = await ouvre(o); const rendu = await travail(r); await r.confirme(); const b = r.bilan(); r.ferme(); return { rendu, b }; };
  return { idb, ouvre, seance };
}

// ------------------------------------------------------------------------------------------------------------- garde
test('garde : calcule une fois, relit ensuite ; sans réserve, calcule', async () => {
  const A = appareil(); let calculs = 0;
  const calcule = () => { calculs++; return { t: new Float32Array([1, 2, 3]), n: 3 }; };
  const s1 = await A.seance(r => garde(r, 'essai', [1, 'a'], calcule));
  assert.deepEqual(s1.rendu, { t: new Float32Array([1, 2, 3]), n: 3 }); assert.equal(calculs, 1); assert.equal(s1.b.notes, 1);
  const s2 = await A.seance(r => garde(Promise.resolve(r), 'essai', [1, 'a'], calcule));   // la réserve peut être une promesse
  assert.deepEqual(s2.rendu, s1.rendu); assert.equal(calculs, 1); assert.equal(s2.b.trouves, 1); assert.equal(s2.b.notes, 0);
  const s3 = await A.seance(r => garde(r, 'essai', [1, 'b'], calcule));                     // autres entrées : recalculé
  assert.equal(calculs, 2); assert.equal(s3.b.notes, 1);
  await A.seance(r => garde(r, 'autre', [1, 'a'], calcule)); assert.equal(calculs, 3);        // autre calcul, mêmes entrées
  assert.deepEqual(await garde(null, 'essai', [1, 'a'], calcule), s1.rendu); assert.equal(calculs, 4);
  assert.deepEqual(await garde(Promise.resolve(null), 'essai', [1, 'a'], calcule), s1.rendu); assert.equal(calculs, 5);
  // entrée sans empreinte : pas de clé, on calcule sans rien garder
  const s6 = await A.seance(r => garde(r, 'essai', [{ objet: 1 }], calcule)); assert.equal(calculs, 6); assert.equal(s6.b.notes, 0);
});

test('garde : un résultat relu qui ne passe pas le contrôle est écarté, recalculé et remplacé', async () => {
  const A = appareil(); let calculs = 0;
  const bon = () => { calculs++; return new Uint16Array([4, 5, 6]); };
  await A.seance(r => garde(r, 'essai', [7], () => new Uint16Array([9])));               // un résultat d'une autre forme est resté
  const s2 = await A.seance(r => garde(r, 'essai', [7], bon, v => v.length === 3));
  assert.deepEqual(s2.rendu, new Uint16Array([4, 5, 6])); assert.equal(calculs, 1); assert.equal(s2.b.refus, 1); assert.equal(s2.b.notes, 1);
  const s3 = await A.seance(r => garde(r, 'essai', [7], bon, v => v.length === 3));
  assert.deepEqual(s3.rendu, new Uint16Array([4, 5, 6])); assert.equal(calculs, 1); assert.equal(s3.b.trouves, 1);
});

// ----------------------------------------------------------------------------------------------------------- galerie
const boites = c => (c.ancres || []).map(([a, b]) => new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b)));
const options = c => ({ pas: c.pas, ancres: boites(c), forage: c.forage || null });
// empreintes de la galerie de la version 76 (construitGalerie d'un seul tenant), relevées avant de la séparer en deux
// temps. Elles tiennent aux sinus du moteur V8 (node, Chrome, Edge, Android) : le bruit du roc en dépend au dernier bit.
// (v82) relevées de nouveau : seules les couleurs du treillis et des plaques de boulon ont changé (gris au lieu de rouille),
// comparées tableau par tableau à la version 81 ; le roc, les places et les formes sont restés les mêmes, au bit près.
const V76 = { nu: 'b4c5c4400cfc6a1c', ancres: 'a1fc509d2ddec8b4', tablette: '8dee9ee27f590f93', ordinateur: 'e48edfd0bf7a7f8b' };

test('galerie : calcul puis montage donnent les maillages de la version 76, octet pour octet', () => {
  for (const [nom, c] of Object.entries(CAS)) {
    const d = calculeGalerie(options(c));
    assert.equal(galerieValide(d), true, nom);
    assert.equal(empreinteGalerie(monteGalerie(d)), V76[nom], `cas ${nom}`);
  }
  assert.equal(empreinteGalerie(construitGalerie(options(CAS.ancres))), V76.ancres);
});

test('galerie : le résultat passé par la base (recopié) donne les mêmes maillages', () => {
  const d = calculeGalerie(options(CAS.ancres)), copie = structuredClone(d);
  assert.equal(galerieValide(copie), true);
  assert.notEqual(copie.roc.a[0][1], d.roc.a[0][1]);
  assert.deepEqual(resumeGalerie(monteGalerie(copie)), resumeGalerie(monteGalerie(d)));
  // chaque attribut et chaque index remonté porte la version qu'il avait au calcul (comptes de mises à jour de three ;
  // toutes nulles aujourd'hui, mais un calcul futur qui mettrait needsUpdate les ferait compter)
  const m = monteGalerie(copie);
  for (const [nom, mesh] of [['roc', m.roc], ['treillis', m.treillis]]) {
    for (const [n, , , , version] of copie[nom].a) assert.equal(mesh.geometry.attributes[n].version, version, `${nom}.${n}`);
    assert.equal(mesh.geometry.index.version, copie[nom].i[1], `${nom}.index`);
  }
  // le résultat ne porte que des tableaux typés, des nombres, des textes et des listes : rien que la base ne sache garder
  const visite = v => { if (v === null || ['number', 'string', 'boolean'].includes(typeof v) || ArrayBuffer.isView(v)) return; assert.ok(Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype, String(v)); for (const x of Object.values(v)) visite(x); };
  visite(d);
});

test('galerie : entrées de la clé, sans effet de l\'ordre des objets accrochés', () => {
  const o = options(CAS.ancres), e = JSON.stringify(entreesGalerie(o), (k, v) => (ArrayBuffer.isView(v) ? [...v] : v));
  const texte = x => JSON.stringify(entreesGalerie(x), (k, v) => (ArrayBuffer.isView(v) ? [...v] : v));
  const inverse = { ...o, ancres: o.ancres.slice().reverse() }, melange = { ...o, ancres: [o.ancres[2], o.ancres[0], o.ancres[3], o.ancres[1]] };
  assert.equal(texte(inverse), e); assert.equal(texte(melange), e);
  // et le calcul lui-même n'en dépend pas : c'est ce qui permet de ranger les boîtes pour la clé
  assert.equal(empreinteGalerie(monteGalerie(calculeGalerie(inverse))), V76.ancres);
  assert.equal(empreinteGalerie(monteGalerie(calculeGalerie(melange))), V76.ancres);
  const vues = new Set([e]);
  vues.add(texte({ ...o, pas: 0.09 })); vues.add(texte({ ...o, forage: null })); vues.add(texte({ ...o, forage: { x: 6.8549 } }));
  vues.add(texte({ ...o, ancres: o.ancres.slice(1) })); vues.add(texte({ ...o, ancres: [...o.ancres, o.ancres[0]] }));
  for (let k = 0; k < 4; k++) for (const bord of ['min', 'max']) for (const axe of ['x', 'y', 'z']) {
    const a = boites(CAS.ancres); a[k][bord][axe] += 1e-9; vues.add(texte({ ...o, ancres: a }));
  }
  assert.equal(vues.size, 1 + 5 + 24, 'chaque entrée compte');
  assert.deepEqual(entreesGalerie(), [0.07, null, 0, new Float64Array(0)]);
});

test('galerie : contrôle d\'un résultat relu', () => {
  const frais = () => calculeGalerie(options(CAS.nu));
  assert.equal(galerieValide(frais()), true);
  const abimes = [d => null, d => ({}), d => { d.v = 2; }, d => { d.nb = -1; }, d => { d.nb += 1; }, d => { d.matrices = d.matrices.subarray(16); }, d => { d.matrices = new Float64Array(d.matrices); },
    d => { d.couleurs = null; }, d => { d.couleurs = d.couleurs.subarray(3); }, d => { d.roc = null; }, d => { d.roc.a.pop(); }, d => { d.roc.a[1][0] = 'uv2'; }, d => { [d.roc.a[1], d.roc.a[2]] = [d.roc.a[2], d.roc.a[1]]; },
    d => { d.roc.a[0][1] = d.roc.a[0][1].subarray(3); }, d => { d.roc.a[4][1] = new Uint8ClampedArray(d.roc.a[4][1]); }, d => { d.roc.a[4][3] = false; }, d => { d.roc.a[2][2] = 4; }, d => { d.roc.a[3][4] = 0.5; },
    d => { d.roc.i[0] = d.roc.i[0].subarray(1); }, d => { d.roc.i[0][5] = 65535; }, d => { d.roc.i[0] = Array.from(d.roc.i[0]); }, d => { d.roc.i = [d.roc.i[0]]; }, d => { d.roc.i[1] = null; },
    d => { d.treillis.a.reverse(); }, d => { d.treillis.a[0][1] = new Float32Array(0); }, d => { d.treillis.i[0] = new Uint16Array(0); }, d => { d.treillis = d.roc; }];
  abimes.forEach((abime, k) => { const d = frais(); const r = abime(d); assert.equal(galerieValide(r === undefined ? d : r), false, `résultat abîmé ${k}`); });
});

test('galerie gardée : calculée à la première visite, relue ensuite, mêmes maillages', async () => {
  const A = appareil(), o = options(CAS.ancres);
  const s1 = await A.seance(async r => empreinteGalerie(await galerieGardee(r, o)));
  assert.equal(s1.rendu, V76.ancres); assert.deepEqual(s1.b.parNom.galerie, { trouves: 0, manques: 1, notes: 1 });
  const s2 = await A.seance(async r => empreinteGalerie(await galerieGardee(r, { ...o, ancres: o.ancres.slice().reverse() })));
  assert.equal(s2.rendu, V76.ancres); assert.deepEqual(s2.b.parNom.galerie, { trouves: 1, manques: 0, notes: 0 });
  // autre réglage (ordinateur au lieu de tablette) : recalculée, et les deux restent gardées
  const s3 = await A.seance(async r => empreinteGalerie(await galerieGardee(r, options(CAS.nu))));
  assert.equal(s3.rendu, V76.nu); assert.equal(s3.b.notes, 1);
  const s4 = await A.seance(async r => [empreinteGalerie(await galerieGardee(r, o)), empreinteGalerie(await galerieGardee(r, options(CAS.nu)))]);
  assert.deepEqual(s4.rendu, [V76.ancres, V76.nu]); assert.equal(s4.b.trouves, 2);
  assert.equal(empreinteGalerie(await galerieGardee(null, o)), V76.ancres);
  // un résultat abîmé dans la base : écarté, recalculé, mêmes maillages
  for (const [k, v] of A.idb.magasin('valeurs')) if (k.startsWith('galerie|')) v.roc.a[0][1] = v.roc.a[0][1].subarray(3);
  const s5 = await A.seance(async r => empreinteGalerie(await galerieGardee(r, o)));
  assert.equal(s5.rendu, V76.ancres); assert.equal(s5.b.refus, 1); assert.equal(s5.b.notes, 1);
});

// ------------------------------------------------------------------------------------------------------------- usure
// une petite machine : pièces peintes (à index ou non), acier, caoutchouc (à index gardé), géométrie partagée, maillons
function machine(decale = 0) {
  const peint = () => new THREE.MeshStandardMaterial({ color: 0xcc2222, metalness: 0.1, name: 'paint_red' });
  const racine = new THREE.Group(), chassis = new THREE.Group(); chassis.position.set(0.2, 0.6, -0.1); chassis.rotation.y = 0.3; racine.add(chassis);
  const boite = new THREE.BoxGeometry(1, 0.5, 2, 3, 2, 4), cyl = new THREE.CylinderGeometry(0.2, 0.25, 1.2, 14, 3), tore = new THREE.TorusGeometry(0.4, 0.08, 6, 18);
  if (decale) boite.attributes.position.array[7] += decale;
  const a = new THREE.Mesh(boite, peint()); a.name = 'capot'; chassis.add(a);
  const b = new THREE.Mesh(cyl, new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.9, name: 'steel' })); b.position.set(0, 1, 0.5); b.name = 'verin'; chassis.add(b);
  const c = new THREE.Mesh(cyl, peint()); c.position.set(0.5, 0.2, 0); c.name = 'verin2'; racine.add(c);                     // géométrie partagée
  const d = new THREE.Mesh(tore, new THREE.MeshStandardMaterial({ color: 0x111111, metalness: 0, name: 'rubber_black' })); d.position.y = 0.3; d.name = 'pneu'; racine.add(d);
  const e = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.02, 0.3), peint(), 4); e.name = 'maillons'; racine.add(e);
  const f = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3).toNonIndexed(), peint()); f.position.set(-0.7, 1.4, 0.2); f.userData.hautUsure = 0.5; f.name = 'coffre'; chassis.add(f);
  const g = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3).toNonIndexed(), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, name: 'vitre' })); g.name = 'vitre'; racine.add(g);
  racine.updateMatrixWorld(true);
  return racine;
}
const maillages = racine => { const l = []; racine.traverse(o => { if (o.isMesh) l.push(o); }); return l; };
// mêmes attributs aUsure, mêmes géométries (à index ou non), mêmes matériaux usés, maillage par maillage
function memeUsure(A, B, quoi = '') {
  const a = maillages(A), b = maillages(B);
  assert.equal(b.length, a.length);
  a.forEach((m, i) => {
    const n = b[i], U = m.geometry.attributes.aUsure, V = n.geometry.attributes.aUsure, nom = `${quoi} ${m.name || i}`;
    assert.equal(!!V, !!U, `${nom} : aUsure`); assert.equal(!!n.geometry.index, !!m.geometry.index, `${nom} : index`);
    assert.equal(n.geometry.userData.usure, m.geometry.userData.usure, `${nom} : marque`);
    assert.equal(n.geometry.attributes.position.count, m.geometry.attributes.position.count, `${nom} : sommets`);
    if (U) {
      assert.equal(V.array.constructor, U.array.constructor, nom); assert.equal(V.itemSize, U.itemSize, nom); assert.equal(V.normalized, U.normalized, nom);
      assert.equal(V.constructor, U.constructor, nom); assert.equal(V.version, U.version, nom); assert.equal(V.array.length, U.array.length, nom);
      assert.equal(V.array.byteOffset, 0, `${nom} : tableau à soi`); assert.equal(V.array.buffer.byteLength, V.array.byteLength, `${nom} : tableau à soi`);
      for (let k = 0; k < U.array.length; k++) if (U.array[k] !== V.array[k]) assert.fail(`${nom} : valeur ${k} : ${V.array[k]} au lieu de ${U.array[k]}`);
    }
    const ma = [].concat(m.material), mb = [].concat(n.material);
    assert.deepEqual(mb.map(x => [x.name, !!x.userData.usee, x.userData.fin?.usure?.v ?? null]), ma.map(x => [x.name, !!x.userData.usee, x.userData.fin?.usure?.v ?? null]), `${nom} : matériaux`);
  });
}
const OPTS = { ton: 0.6, neuve: true };

test('usure gardée : mêmes attributs et mêmes matériaux que usureCubex, calculée ou relue', async () => {
  const temoin = machine(); const nb = usureCubex(temoin, OPTS);
  assert.ok(nb >= 6);
  // sans réserve
  const sans = machine(); assert.equal(await usureGardee(null, sans, OPTS), nb); memeUsure(temoin, sans, 'sans réserve');
  // première visite : calculée et gardée ; visites suivantes : relue
  const A = appareil(), m1 = machine(), m2 = machine(), m3 = machine();
  const s1 = await A.seance(r => usureGardee(r, m1, OPTS));
  assert.equal(s1.rendu, nb); memeUsure(temoin, m1, 'calculée'); assert.deepEqual(s1.b.parNom.usure, { trouves: 0, manques: 1, notes: 1 });
  const s2 = await A.seance(r => usureGardee(Promise.resolve(r), m2, OPTS));
  assert.equal(s2.rendu, nb); memeUsure(temoin, m2, 'relue'); assert.deepEqual(s2.b.parNom.usure, { trouves: 1, manques: 0, notes: 0 });
  // une seule fiche pour tout l'appel, de la taille de tous les aUsure réunis
  const fiches = [...A.idb.magasin('fiches').entries()].filter(([k]) => k.startsWith('usure|'));
  const cuits = new Set(maillages(temoin).filter(m => m.geometry.attributes.aUsure).map(m => m.geometry));
  assert.equal(fiches.length, 1); assert.ok(fiches[0][1].o >= [...cuits].reduce((s, g) => s + g.attributes.aUsure.array.byteLength, 0));
  // ordre des maillages changé dans la scène (les fichiers n'arrivent pas toujours dans le même ordre) : même clé
  m3.children.reverse(); m3.children[m3.children.length - 1].children.reverse();
  const t3 = machine(); t3.children.reverse(); t3.children[t3.children.length - 1].children.reverse(); usureCubex(t3, OPTS);
  const s3 = await A.seance(r => usureGardee(r, m3, OPTS));
  memeUsure(t3, m3, 'ordre changé'); assert.equal(s3.b.trouves, 1, 'relue malgré l\'ordre');
});

test('usure gardée : une seule entrée qui change, et le calcul est refait', async () => {
  const A = appareil();
  await A.seance(r => usureGardee(r, machine(), OPTS));
  const cas = {
    'un sommet déplacé': () => [machine(1e-6), OPTS],
    'une normale changée': () => { const m = machine(); maillages(m).find(x => x.name === 'coffre').geometry.attributes.normal.array[4] += 0.001; return [m, OPTS]; },
    'une pièce déplacée': () => { const m = machine(); maillages(m).find(x => x.name === 'verin').position.y += 0.001; m.updateMatrixWorld(true); return [m, OPTS]; },
    'le sol plus bas': () => [machine(), { ...OPTS, solY: -0.3 }],
    'une hauteur imposée changée': () => { const m = machine(); maillages(m).find(x => x.name === 'coffre').userData.hautUsure = 0.51; return [m, OPTS]; },
    'un autre repère': () => { const ref = new THREE.Object3D(); ref.position.y = 0.1; ref.updateMatrixWorld(true); return [machine(), { ...OPTS, reference: ref, solY: 0 }]; },
    'une pièce en moins': () => { const m = machine(); m.remove(maillages(m).find(x => x.name === 'verin2')); return [m, OPTS]; },
  };
  for (const [nom, fait] of Object.entries(cas)) {
    const [m, o] = fait(), [t, o2] = fait(); usureCubex(t, o2);
    const s = await A.seance(r => usureGardee(r, m, o));
    assert.deepEqual(s.b.parNom.usure, { trouves: 0, manques: 1, notes: 1 }, nom);
    memeUsure(t, m, nom);
  }
  // ce qui ne touche pas la cuisson (teinte des dépôts, machine neuve ou non) garde la même clé
  const m = machine(), t = machine(); usureCubex(t, { ton: 1 });
  const s = await A.seance(r => usureGardee(r, m, { ton: 1 }));
  assert.equal(s.b.trouves, 1); memeUsure(t, m, 'autre teinte');
});

test('usure gardée : résultat abîmé écarté ; attribut entrelacé ou machine déjà usée : pas de réserve, même résultat', async () => {
  const A = appareil(), temoin = machine(); usureCubex(temoin, OPTS);
  await A.seance(r => usureGardee(r, machine(), OPTS));
  for (const [k, v] of A.idb.magasin('valeurs')) if (k.startsWith('usure|')) v.u = v.u.subarray(4);
  const m = machine(), s = await A.seance(r => usureGardee(r, m, OPTS));
  memeUsure(temoin, m, 'abîmé'); assert.equal(s.b.refus, 1); assert.equal(s.b.notes, 1);
  const m2 = machine(), s2 = await A.seance(r => usureGardee(r, m2, OPTS));
  memeUsure(temoin, m2, 'réparé'); assert.equal(s2.b.trouves, 1);
  for (const [k, v] of A.idb.magasin('valeurs')) if (k.startsWith('usure|')) v.n += 1;
  const m3 = machine(), s3 = await A.seance(r => usureGardee(r, m3, OPTS));
  memeUsure(temoin, m3, 'compte faux'); assert.equal(s3.b.refus, 1);
  // même longueur, autre type de tableau (des flottants à la place des entiers) : écarté aussi
  for (const [k, v] of A.idb.magasin('valeurs')) if (k.startsWith('usure|')) v.u = Float32Array.from(v.u, x => x / 65535);
  const m3b = machine(), s3b = await A.seance(r => usureGardee(r, m3b, OPTS));
  memeUsure(temoin, m3b, 'autre type'); assert.equal(s3b.b.refus, 1);
  // attribut entrelacé : la clé ne se fait pas, on cuit comme avant
  const entrelace = () => { const mm = machine(), o = maillages(mm).find(x => x.name === 'coffre'), p = o.geometry.attributes.position;
    const tampon = new THREE.InterleavedBuffer(new Float32Array(p.array), 3); o.geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(tampon, 3, 0)); return mm; };
  const B = appareil(), e1 = entrelace(), e2 = entrelace(); usureCubex(e1, OPTS);
  const s4 = await B.seance(r => usureGardee(r, e2, OPTS));
  memeUsure(e1, e2, 'entrelacé'); assert.equal(s4.b.notes, 0); assert.equal(s4.b.manques, 0);
  // rien à cuire (déjà usée) : rien n'est demandé à la réserve
  const deja = machine(); usureCubex(deja, OPTS);
  const s5 = await B.seance(r => usureGardee(r, deja, OPTS));
  assert.equal(s5.b.manques, 0); assert.equal(s5.b.notes, 0);
});

test('usure gardée : la vraie Cubex, calculée puis relue, mêmes octets que usureCubex sur ses 2,5 millions de sommets', async () => {
  const { buildProcedural } = await import('../js/p3d/viewer/assembly.js');
  const { default: plans } = await import('../js/p3d/models/cubex-mri-5200/index.js');
  const cubex = () => buildProcedural(plans, 'F04').root;
  const temoin = cubex(); const nb = usureCubex(temoin, OPTS);
  let sommets = 0; const vus = new Set(); temoin.traverse(o => { const g = o.geometry; if (o.isMesh && g.attributes.aUsure && !vus.has(g)) { vus.add(g); sommets += g.attributes.position.count; } });
  assert.ok(vus.size > 900 && sommets > 2.4e6, `Cubex incomplète : ${vus.size} géométries, ${sommets} sommets`);
  const A = appareil(), c1 = cubex(), c2 = cubex();
  const s1 = await A.seance(r => usureGardee(r, c1, OPTS));
  assert.equal(s1.rendu, nb); memeUsure(temoin, c1, 'Cubex calculée'); assert.equal(s1.b.notes, 1);
  // un seul résultat pour les 957 cuissons (quelques pièces arrivent déjà cuites de l'assemblage et n'en font pas partie)
  assert.ok(s1.b.octetsNotes > 2.4e6 * 8 && s1.b.octetsNotes <= sommets * 8 + 64, `${s1.b.octetsNotes} octets gardés`);
  const s2 = await A.seance(r => usureGardee(r, c2, OPTS));
  assert.equal(s2.rendu, nb); memeUsure(temoin, c2, 'Cubex relue'); assert.deepEqual(s2.b.parNom.usure, { trouves: 1, manques: 0, notes: 0 });
});

// ------------------------------------------------------------------------------------------------------------ boyaux
const { boyaux: routes } = JSON.parse(readFileSync(new URL('../donnees/boyaux_mat.json', import.meta.url), 'utf8'));
const lignee = n => { let o = new THREE.Group(); const racine = o; for (let i = 1; i < n; i++) { const c = new THREE.Group(); c.position.set(0.01 * i, 0, 0); o.add(c); o = c; } racine.updateMatrixWorld(true); return o; };
const monte = (iterations = 8) => {
  const tete = lignee(6), cubex = lignee(3), mat = lignee(4);
  const { sys } = creeBoyauxMat(routes, tete, { iterations, ancresB: { A: cubex, B: cubex, air: mat } });
  return { sys, tete, cubex, mat };
};
// tout l'état d'un système de boyaux qui compte pour la suite de la simulation
const etat = sys => sys.boyaux.map(b => ({ x: Array.from(b.x), xp: Array.from(b.xp), cible: Array.from(b.cible), ancres: b.ancres.map(a => [a.x, a.y, a.z]),
  dA: b.dA.elements.slice(), dB: b.dB.elements.slice(), v: b._v.toArray(), u: b._u.toArray(), reste: sys.reste }));
// la mise en place du jeu : tête au repos, puis tête à sa place de départ
const miseEnPlace = async (S, pose) => {
  await pose(S.sys, 0.6);
  S.tete.position.set(0.02, -0.35, 0.01); S.tete.updateMatrixWorld(true);
  await pose(S.sys, 0.4);
};
const bouge = S => { for (let i = 0; i < 40; i++) { S.tete.position.y = -0.35 - 0.3 * Math.sin(i / 12); S.tete.rotation.y = 0.1 * Math.sin(i / 7); S.tete.updateMatrixWorld(true); S.sys.avance(1 / 30); } };

test('boyaux : la pose relue laisse le système dans l\'état exact où le calcul l\'aurait laissé, et la suite est la même', async () => {
  const T = monte(); await miseEnPlace(T, async (sys, s) => sys.stabilise(s));
  const A = appareil(), S1 = monte(), S2 = monte();
  const s1 = await A.seance(r => miseEnPlace(S1, (sys, s) => poseGardee(r, sys, s)));
  assert.deepEqual(etat(S1.sys), etat(T.sys)); assert.deepEqual(s1.b.parNom.boyaux, { trouves: 0, manques: 2, notes: 2 });
  const s2 = await A.seance(r => miseEnPlace(S2, (sys, s) => poseGardee(r, sys, s)));
  assert.deepEqual(etat(S2.sys), etat(T.sys)); assert.deepEqual(s2.b.parNom.boyaux, { trouves: 2, manques: 0, notes: 0 });
  // la simulation continue pareil, au bit près, que la pose ait été calculée ou relue
  bouge(T); bouge(S1); bouge(S2);
  assert.deepEqual(etat(S1.sys), etat(T.sys)); assert.deepEqual(etat(S2.sys), etat(T.sys));
  // sans réserve : calculée
  const S3 = monte(); await miseEnPlace(S3, (sys, s) => poseGardee(null, sys, s)); bouge(S3);
  assert.deepEqual(etat(S3.sys), etat(T.sys));
});

test('boyaux : reprend refuse une pose qui n\'est pas celle de ces boyaux, sans rien changer', async () => {
  const S = monte(); S.sys.stabilise(0.2);
  const avant = etat(S.sys), p = S.sys.pose();
  assert.equal(p.length, S.sys.boyaux.length); assert.ok(p.every((x, i) => x instanceof Float32Array && x !== S.sys.boyaux[i].x));
  for (const mauvais of [null, {}, [], p.slice(1), [...p, p[0]], p.map(x => Array.from(x)), p.map((x, i) => (i === 2 ? x.subarray(3) : x)), p.map(x => new Float64Array(x))]) {
    assert.equal(S.sys.reprend(mauvais), false); assert.deepEqual(etat(S.sys), avant);
  }
  assert.equal(S.sys.reprend(p), true);
  // une pose abîmée dans la base : écartée, recalculée
  const A = appareil(), S1 = monte(), S2 = monte(), T = monte(); T.sys.stabilise(0.3);
  await A.seance(r => poseGardee(r, S1.sys, 0.3));
  for (const [k, v] of A.idb.magasin('valeurs')) if (k.startsWith('boyaux|')) v.pop();
  const s = await A.seance(r => poseGardee(r, S2.sys, 0.3));
  assert.equal(s.rendu, false); assert.equal(s.b.refus, 1); assert.equal(s.b.notes, 1); assert.deepEqual(etat(S2.sys), etat(T.sys));
});

test('boyaux : chaque donnée de la simulation entre dans la clé', async () => {
  const r = await appareil().ouvre();
  const cle = (S, s = 0.5) => r.cle('boyaux', S.sys.entrees(s));
  const base = cle(monte());
  assert.ok(base); assert.equal(cle(monte()), base, 'deux montages identiques : même clé');
  const cas = {
    'durée': S => cle(S, 0.6), 'itérations': S => { S.sys.iterations = 9; },
    'boîte d\'obstacle': S => { S.sys.boites.push({ min: new THREE.Vector3(0, 0, 0), max: new THREE.Vector3(1, 1, 1) }); },
    'tête déplacée': S => { S.tete.position.y -= 1e-4; }, 'tête tournée': S => { S.tete.rotation.z = 1e-4; }, 'parent de la tête déplacé': S => { S.tete.parent.parent.position.x += 1e-4; },
    'machine déplacée': S => { S.cubex.position.x += 1e-4; }, 'pied du mât déplacé': S => { S.mat.position.z += 1e-4; },
    'faisceau : serrage': S => { S.sys.faisceaux[0].serre += 1e-5; }, 'faisceau : début': S => { S.sys.faisceaux[0].i0 += 1; }, 'faisceau : fin': S => { S.sys.faisceaux[1].i1 -= 1; },
    'faisceau : appariement': S => { S.sys.faisceaux[1].idx[2][5] += 1; }, 'faisceau : boyaux': S => { S.sys.faisceaux[0].boyaux.reverse(); }, 'un faisceau de moins': S => { S.sys.faisceaux.pop(); },
    'un boyau de moins': S => { S.sys.boyaux.pop(); },
  };
  const B = S => S.sys.boyaux[3];
  for (const champ of ['h', 'r', 'raideur', 'memoire', 'pli', 'amorti', 'frottement']) cas['boyau : ' + champ] = S => { B(S)[champ] *= 1.0001; };
  for (const champ of ['x', 'xp', 'd2', 'd4', 'repos', 'w']) cas['boyau : ' + champ] = S => { B(S)[champ][10] += 1e-5; };
  cas['boyau : particule tenue'] = S => { B(S).fixe[5] = 1; };
  cas['boyau : pli de la pose'] = S => { B(S).lap[1].L[40] += 1e-5; }; cas['boyau : pas du pli'] = S => { B(S).lap[0].k = 2; };
  cas['raccord : particule'] = S => { B(S).ancres[1].i = 2; }; cas['raccord : place'] = S => { B(S).ancres[2].local.y += 1e-5; };
  cas['raccord : porteur'] = S => { B(S).ancres[3].obj = S.tete; }; cas['raccord : sans porteur'] = S => { B(S).ancres[0].obj = null; };
  cas['boyau d\'air : départ de la boucle'] = S => { S.sys.boyaux[8].boucle += 1; };
  cas['tête de départ'] = S => { B(S).MAinv0.elements[13] += 1e-5; }; cas['bout B de départ'] = S => { B(S).MBinv0.elements[12] += 1e-5; };
  cas['porteur du bout B'] = S => { B(S).B = S.mat; }; cas['sans porteur au bout A'] = S => { B(S).A = null; };
  const vues = new Set([base]);
  for (const [nom, change] of Object.entries(cas)) {
    const S = monte(), k = change(S) || cle(S);
    assert.ok(k, nom); assert.notEqual(k, base, nom); vues.add(k);
  }
  assert.equal(vues.size, 1 + Object.keys(cas).length);
  // entrees ne change rien à la simulation
  const S = monte(), T = monte(); S.sys.entrees(0.5); S.sys.stabilise(0.3); T.sys.stabilise(0.3);
  assert.deepEqual(etat(S.sys), etat(T.sys));
  assert.equal(Math.round(0.5 / PAS), 30);
  r.ferme();
});
