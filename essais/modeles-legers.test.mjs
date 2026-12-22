// Essais : le premier chargement ne télécharge ni une pièce retirée de la scène, ni deux fois la même image
// (outils/allege-modeles.mjs), et rien ne s'est perdu en route.
//   node --test essais/modeles-legers.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { register } from 'node:module';
import { fileURLToPath } from 'node:url';
import { INUTILES, RETIRES, lisGlb, modeles, octetsVue, reecrit, travail } from '../outils/allege-modeles.mjs';

register('./carte-import.mjs', import.meta.url);   // « three »
const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), M = path.join(RACINE, 'modeles');
const sha = b => crypto.createHash('sha256').update(b).digest('hex'), lis = (...p) => lisGlb(fs.readFileSync(path.join(RACINE, ...p)));

test('rien à alléger : aucune pièce retirée, aucun attribut inutile, aucune image de plus de 80 Ko rangée dans deux modèles', () => {
  assert.deepEqual(travail().map(x => x.n), [], 'lancer node outils/allege-modeles.mjs, puis node outils/manifeste-hors-ligne.mjs');
});

test('images communes : chacune est là, entière, dans la liste hors ligne, et sert', () => {
  const liste = new Map(JSON.parse(fs.readFileSync(path.join(RACINE, 'hors-ligne.json'), 'utf8')).fichiers.map(x => [x.f, x.h])), citees = new Set();
  for (const n of modeles()) for (const im of lis('modeles', n).j.images || []) if (im.uri) {
    const f = 'modeles/' + im.uri; citees.add(f);
    const h = sha(fs.readFileSync(path.join(RACINE, f)));
    assert.equal(path.basename(f), h.slice(0, 16) + '.ktx2', `${n} : ${f} n'a pas le contenu que dit son nom`);
    assert.equal(liste.get(f), h.slice(0, 24), f + ' absent de hors-ligne.json');
  }
  assert.deepEqual(fs.readdirSync(path.join(M, 'images')).map(x => 'modeles/images/' + x).sort(), [...citees].sort());
  assert.ok(citees.size > 0);
});

test('pièces retirées : gardées dans archive/, et le modèle servi est le même sans elles', () => {
  for (const [n, noms] of Object.entries(RETIRES)) {
    const complet = lis('archive', n.replace('.glb', '_complet.glb')), servi = lis('modeles', n);
    for (const x of noms) { assert.ok(complet.j.nodes.some(o => o.name === x), x + ' absent de l\'archive'); assert.ok(!servi.j.nodes.some(o => o.name === x), x + ' encore téléchargé'); }
    const attendu = lisGlb(reecrit(complet, noms)), nom = g => g.j.nodes.map(o => o.name);
    assert.deepEqual(nom(servi), nom(attendu));
    // mêmes images, qu'elles soient dans le modèle ou à côté
    const images = g => (g.j.images || []).map(im => sha(im.uri ? fs.readFileSync(path.join(M, im.uri)) : octetsVue(g, im.bufferView)));
    assert.deepEqual(images(servi), images(attendu));
  }
});

test('réécrire un modèle ne change ni ses géométries, ni ses matières, ni ses images', () => {
  const a = lis('modeles', 'SM_AEE_P04_Balisage.glb'), b = lisGlb(reecrit(a));
  assert.deepEqual(b.j.bufferViews.map((_, k) => sha(octetsVue(b, k))), a.j.bufferViews.map((_, k) => sha(octetsVue(a, k))));
  for (const s of ['nodes', 'meshes', 'materials', 'textures', 'images', 'accessors', 'samplers', 'animations']) assert.deepEqual(b.j[s], a.j[s], s);
});

test('sol : les coordonnées de texture retirées ne sont lues par aucun shader du sol, les autres sont là', () => {
  const sol = fs.readFileSync(path.join(RACINE, 'js/sol.js'), 'utf8');
  assert.doesNotMatch(sol, /attribute vec2 uv;|\b(vUv|vMapUv|USE_UV|USE_MAP)\b|\bmap:/);
  for (const n of Object.keys(INUTILES)) for (const m of lis('modeles', n).j.meshes) for (const p of m.primitives) {
    assert.deepEqual(Object.keys(p.attributes).sort(), ['NORMAL', 'POSITION', 'TEXCOORD_1', 'TEXCOORD_2'], n);
  }
});

test('image commune absente : le chargement s\'arrête en parlant du réseau, et se refait quand il revient', async () => {
  const { Chantier } = await import('../js/scene.js'), ch = Object.assign(Object.create(Chantier.prototype), { cache: new Map(), analyses: new Map(), charges: 0, total: 0, fusionnePrimitives() { } });
  let coupe = true; const dossiers = [];
  ch.loader = { async parseAsync(octets, dossier) { dossiers.push(dossier); if (coupe) ch.imageAbsente = 'modeles/images/x.ktx2'; return { scene: { traverse() { }, clone: () => 'copie' }, animations: [] }; } };
  const vrai = globalThis.fetch; globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) });
  try {
    await assert.rejects(ch.charge('a.glb'), e => e instanceof TypeError && /fetch/.test(e.message));   // js/main.js reconnaît une panne de réseau
    coupe = false; assert.equal((await ch.charge('a.glb')).scene, 'copie');
    assert.deepEqual(dossiers, ['modeles/', 'modeles/']);   // les images communes se cherchent à côté des modèles
  } finally { globalThis.fetch = vrai; }
});

// Dix boulons tenaient la coque rouge de la tête, retirée en v75 : ils flottaient en cercle autour des tiges (JC-G09).
test('boulons de la Cubex : les seize du panier, aucun autour de l\'axe de forage', () => {
  const { j } = lis('modeles', 'Cubex_Boulonnerie.glb'), n = j.nodes.find(x => x.mesh === 0), a = j.accessors[j.meshes[0].primitives[0].attributes.POSITION];
  assert.equal(a.count, 16 * 92, 'seize boulons de 92 sommets'); const x = a.max[0] / 32767 * n.scale[0] + n.translation[0]; assert.ok(x < 2, `un boulon va jusqu'à x ${x.toFixed(2)} m, loin du panier (1,79)`);
});
