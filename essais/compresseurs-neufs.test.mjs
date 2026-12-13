// (v73) Réglages « neuf et un peu sale » des textures des compresseurs (outils/compresseurs-reglages.mjs) et forme des
// trois modèles : la règle de François (ni peinture usée, ni éclats, ni rouille) doit tenir pour tout matériau du
// générateur, et le script ne doit jamais avoir à toucher autre chose que des images.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NEUF, MACHINES } from '../outils/compresseurs-reglages.mjs';

// réglages d'origine du générateur de pieces-3d (tools/compresseur-r55/src/main.js) : familles × hauteurs, simples
const TIERS = { dessus: { dust: 0.85, mud: 0.18, crust: 0.05, streaks: 0.1 }, haut: { dust: 0.35, mud: 0.1, crust: 0, streaks: 0.55 }, mi: { dust: 0.3, mud: 0.45, crust: 0, streaks: 0.45 }, bas: { dust: 0.25, mud: 0.8, crust: 0.45, streaks: 0.2 } };
const FAM = {
  rouge: { base: 0x8a1f17, fade: 0.6, wear: 0.55, rust: 0.45, oil: 0.25, rough: 0.58, seed: 11 },
  jaune: { base: 0xc8960f, fade: 0.45, wear: 0.75, rust: 0.5, oil: 0.3, rough: 0.55, seed: 23 },
  zinc: { base: 0x8f9396, metal: true, wear: 0.3, rust: 0.4, oil: 0.35, rough: 0.5, seed: 41 },
  pneu: { base: 0x1a1a19, rubber: true, wear: 0, rust: 0, oil: 0.2, seed: 51 },
  tole: { base: 0x5d5f60, metal: true, wear: 0.5, rust: 0.6, oil: 0.45, rough: 0.55, seed: 61, checker: true },
};
const SIMPLES = {
  moteur: { base: 0x46524c, fade: 0.35, wear: 0.45, rust: 0.6, oil: 0.45, dust: 0.65, mud: 0.2, streaks: 0.6, rough: 0.6, seed: 73, N: 512 },
  caoutchouc: { base: 0x161616, rubber: true, oil: 0.3, dust: 0.45, mud: 0.25, seed: 107, N: 512 },
  laiton: { base: 0x9c7a3a, metal: true, wear: 0.2, rust: 0.05, oil: 0.25, dust: 0.3, mud: 0.05, rough: 0.36, seed: 103, N: 256 },
};
const tous = [];
for (const [f, a] of Object.entries(FAM)) for (const [t, b] of Object.entries(TIERS)) tous.push([`${f}.${t}`, { ...a, ...b, N: f === 'rouge' ? 1024 : 512, seed: a.seed + t.length * 13 }]);
for (const [k, o] of Object.entries(SIMPLES)) tous.push([k, { ...o }]);

test('neuf : ni décoloration, ni éclats, ni rouille, ni croûtes, pour tout matériau', () => {
  for (const [nom, o] of tous) {
    const r = NEUF(o);
    for (const k of ['fade', 'wear', 'rust', 'crust']) assert.equal(r[k], 0, `${nom} : ${k}`);
  }
});

test('neuf : un peu sale, jamais plus sale que l’original', () => {
  for (const [nom, o] of tous) {
    const r = NEUF(o);
    for (const [k, defaut, f] of [['oil', 0.2, 0.3], ['dust', 0.3, 0.45], ['mud', 0.2, 0.6], ['streaks', 0.4, 0.3]]) {
      const avant = o[k] ?? defaut;
      assert.ok(Math.abs(r[k] - avant * f) < 1e-12, `${nom} : ${k}`);
      assert.ok(r[k] <= avant, `${nom} : ${k} augmente`);
    }
  }
  // la boue reste plus présente en bas qu'en haut, la poussière plus présente sur les dessus
  const r = t => NEUF({ ...FAM.rouge, ...TIERS[t] });
  assert.ok(r('bas').mud > r('mi').mud && r('mi').mud > r('haut').mud);
  assert.ok(r('dessus').dust > r('haut').dust && r('haut').dust > r('bas').dust);
  assert.ok(r('bas').mud > 0.3, 'un peu de boue en bas');
});

test('neuf : peinture plus lustrée, métaux nus et caoutchouc inchangés', () => {
  assert.equal(NEUF(FAM.rouge).rough, 0.435);
  assert.equal(NEUF(SIMPLES.moteur).rough, 0.45);
  assert.equal(NEUF(FAM.zinc).rough, 0.5);
  assert.equal(NEUF(SIMPLES.laiton).rough, 0.36);
  assert.equal('rough' in NEUF(FAM.pneu), false);
  assert.equal(NEUF({ base: 1 }).rough, 0.45, 'rugosité par défaut du générateur : 0,6');
});

test('neuf : la couleur, la graine, la taille et la nature du matériau sont gardées, l’original n’est pas modifié', () => {
  for (const [nom, o] of tous) {
    const copie = JSON.stringify(o), r = NEUF(o);
    assert.equal(JSON.stringify(o), copie, nom);
    for (const k of ['base', 'seed', 'N', 'metal', 'rubber', 'checker']) assert.equal(r[k], o[k], `${nom} : ${k}`);
  }
});

// lecture du JSON d'un GLB sans dépendance
function gltf(f) { const b = fs.readFileSync(f), n = b.readUInt32LE(12); return JSON.parse(b.subarray(20, 20 + n).toString('utf8')); }

test('les trois compresseurs : chaque matériau du générateur a ses trois textures, toutes en KTX2', () => {
  assert.deepEqual(MACHINES.map(m => m.fichier), ['r55.glb', 'surcompresseur_r55_booster.glb', 'SM_Compresseur_R110.glb']);
  const familles = /^M_(rouge|jaune|acier|zinc|pneu|tole)_(dessus|haut|mi|bas)$/;
  for (const { fichier } of MACHINES) {
    const j = gltf(new URL('../modeles/' + fichier, import.meta.url));
    let n = 0;
    for (const m of j.materials) {
      if (!familles.test(m.name)) continue; n++;
      const p = m.pbrMetallicRoughness;
      assert.ok(p.baseColorTexture && p.metallicRoughnessTexture && m.normalTexture && m.occlusionTexture, `${fichier} ${m.name}`);
      assert.equal(m.occlusionTexture.index, p.metallicRoughnessTexture.index, `${fichier} ${m.name} : occlusion et rugosité ensemble`);
    }
    assert.ok(n >= 12, `${fichier} : ${n} matériaux de famille`);
    for (const im of j.images) assert.equal(im.mimeType, 'image/ktx2', fichier);
  }
});
