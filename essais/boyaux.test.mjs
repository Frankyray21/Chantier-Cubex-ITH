// Essais des boyaux simulés du mât (js/boyaux.js) : node --test essais/boyaux.test.mjs
// La v67 a allégé le calcul (raccords placés une fois par pas, distances écrites sur place, anneaux des tubes sans
// vecteur intermédiaire) sans rien changer au mouvement : ces essais gardent ce qui doit rester vrai.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { creeBoyauxMat, RenduBoyau, RenduSpirale, PAS } from '../js/boyaux.js';

const { boyaux: routes } = JSON.parse(readFileSync(new URL('../donnees/boyaux_mat.json', import.meta.url), 'utf8'));
// objet porteur au bout d'une lignée de groupes, comme la tête de rotation dans le jeu
const lignee = n => { let o = new THREE.Group(); const racine = o; for (let i = 1; i < n; i++) { const c = new THREE.Group(); c.position.set(0.01 * i, 0, 0); o.add(c); o = c; } racine.updateMatrixWorld(true); return o; };
const monte = (iterations = 8) => {
  const tete = lignee(6), cubex = lignee(3), mat = lignee(4);
  const { sys } = creeBoyauxMat(routes, tete, { iterations, ancresB: { A: cubex, B: cubex, air: mat } });
  return { sys, tete, cubex, mat };
};
const longueur = b => { let L = 0; for (let i = 1; i < b.n; i++) L += Math.hypot(b.x[i * 3] - b.x[i * 3 - 3], b.x[i * 3 + 1] - b.x[i * 3 - 2], b.x[i * 3 + 2] - b.x[i * 3 - 1]); return L; };

test('les raccords suivent leur objet porteur à chaque pas, même quand il bouge', () => {
  const { sys, tete } = monte();
  sys.stabilise(0.5);
  const v = new THREE.Vector3();
  for (let i = 0; i < 90; i++) {
    tete.position.y = -0.5 * Math.sin(i / 90 * Math.PI); tete.rotation.y = 0.15 * Math.sin(i / 20); tete.updateMatrixWorld(true);
    sys.pas(PAS);
    for (const b of sys.boyaux) for (const a of b.ancres) {
      v.copy(a.local); if (a.obj) a.obj.localToWorld(v);
      assert.ok(Math.abs(b.x[a.i * 3] - v.x) < 1e-6 && Math.abs(b.x[a.i * 3 + 1] - v.y) < 1e-6 && Math.abs(b.x[a.i * 3 + 2] - v.z) < 1e-6,
        `raccord ${a.i} du boyau ${b.nom} décroché au pas ${i}`);
    }
  }
});

// (mesuré avant et après l'allègement : au plus 2,2 % pour les boyaux hydrauliques et 3,5 % pour le boyau d'air)
test('chaque boyau garde sa longueur à 5 % près pendant que la tête descend et remonte', () => {
  const { sys, tete } = monte();
  sys.stabilise(1);
  const L0 = sys.boyaux.map(b => b.L);
  for (let i = 0; i < 240; i++) {
    tete.position.y = -0.6 * Math.sin(i / 240 * Math.PI); tete.updateMatrixWorld(true);
    sys.pas(PAS);
    if (i % 30 === 0) sys.boyaux.forEach((b, q) => { const e = Math.abs(longueur(b) - L0[q]) / L0[q]; assert.ok(e < 0.05, `boyau ${q} (${b.nom}) : longueur à ${(e * 100).toFixed(2)} %`); });
  }
});

test('aucun boyau ne passe sous le sol et la simulation reste finie', () => {
  const { sys, tete } = monte();
  for (let i = 0; i < 200; i++) { tete.position.y = -0.8 * Math.sin(i / 200 * Math.PI); tete.updateMatrixWorld(true); sys.pas(PAS); }
  for (const b of sys.boyaux) for (let i = 0; i < b.n; i++) {
    assert.ok(Number.isFinite(b.x[i * 3]) && Number.isFinite(b.x[i * 3 + 1]) && Number.isFinite(b.x[i * 3 + 2]));
    if (!b.fixe[i]) assert.ok(b.x[i * 3 + 1] >= b.r - 1e-6, `boyau ${b.nom}, particule ${i} sous le sol`);
  }
});

test('la simulation est répétable : deux montages identiques donnent les mêmes positions', () => {
  const joue = () => { const { sys, tete } = monte(); sys.stabilise(0.5); for (let i = 0; i < 60; i++) { tete.position.y = -0.3 * Math.sin(i / 60 * Math.PI); tete.updateMatrixWorld(true); sys.pas(PAS); } return sys.boyaux.map(b => Array.from(b.x)); };
  assert.deepEqual(joue(), joue());
});

test('tube : chaque anneau est à un rayon de son point du tracé, normales unitaires', () => {
  const { sys } = monte();
  sys.stabilise(0.5);
  const rendus = sys.boyaux.map(b => new RenduBoyau(b, null, { sub: 1, radial: 8 }));
  for (const f of sys.faisceaux) rendus.push(new RenduSpirale(f, null, { rayon: 0.042 }));
  assert.ok(rendus.length > sys.boyaux.length, 'les faisceaux ont leur spirale');
  for (const r of rendus) {
    r.maj();
    const m = r.mesh, pos = m.geometry.attributes.position.array, nor = m.geometry.attributes.normal.array, uv = m.geometry.attributes.uv.array, rad = m.radial, R = m.rayon;
    for (let i = 0; i < m.nPts; i += Math.max(1, Math.floor(m.nPts / 40))) for (let j = 0; j <= rad; j++) {
      const v = i * (rad + 1) + j;
      const d = Math.hypot(pos[v * 3] - r.pts[i * 3], pos[v * 3 + 1] - r.pts[i * 3 + 1], pos[v * 3 + 2] - r.pts[i * 3 + 2]);
      assert.ok(Math.abs(d - R) < 1e-5, `anneau ${i}, sommet ${j} : à ${d.toFixed(5)} m du tracé pour un rayon de ${R}`);
      assert.ok(Math.abs(Math.hypot(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]) - 1) < 1e-5);
      assert.ok(Number.isFinite(uv[v * 2 + 1]));
    }
    // le premier et le dernier sommet de l'anneau se rejoignent (couture du tube)
    const a = 0, z = rad; assert.ok(Math.hypot(pos[a * 3] - pos[z * 3], pos[a * 3 + 1] - pos[z * 3 + 1], pos[a * 3 + 2] - pos[z * 3 + 2]) < 1e-6);
  }
});
