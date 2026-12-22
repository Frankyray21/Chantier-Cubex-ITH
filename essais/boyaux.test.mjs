// Essais des boyaux simulés du mât (js/boyaux.js) : node --test essais/boyaux.test.mjs
// La v67 a allégé le calcul (raccords placés une fois par pas, distances écrites sur place, anneaux des tubes sans
// vecteur intermédiaire) sans rien changer au mouvement : ces essais gardent ce qui doit rester vrai.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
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

// ---------- boucle pendante du boyau d'air (gros boyau du mât) ----------
// Tête en bas, le boyau en trop se tassait en zigzag (1 600° de virages, plis de 7 cm de rayon) : il doit rester une seule
// boucle souple, à toute hauteur de la tête, manœuvres (-1,05 à +0,72 m) et course complète du pilotage (-1,36 à +1,42 m).
const air = sys => sys.boyaux.find(b => b.nom === 'air');
const point = (b, i) => new THREE.Vector3(b.x[i * 3], b.x[i * 3 + 1], b.x[i * 3 + 2]);
const virages = b => { let t = 0, r = Infinity; for (let i = 2; i < b.n - 2; i++) { const u = point(b, i).sub(point(b, i - 2)), v = point(b, i + 2).sub(point(b, i)), a = u.angleTo(v); r = Math.min(r, (u.length() + v.length()) / 2 / Math.max(a, 1e-6)); t += point(b, i).sub(point(b, i - 1)).angleTo(point(b, i + 1).sub(point(b, i))); } return { total: t * 180 / Math.PI, rayon: r }; };

for (const iterations of [8, 12]) test(`boyau d'air : une seule boucle souple, tête en bas comme en haut (${iterations} itérations)`, () => {
  const { sys, tete } = monte(iterations), b = air(sys);
  sys.boyaux = [b]; sys.faisceaux = [];
  sys.stabilise(2);
  let y = 0; const va = (cible, s) => { const n = Math.round(s / PAS), y0 = y; for (let i = 1; i <= n; i++) { y = y0 + (cible - y0) * i / n; tete.position.y = y; tete.updateMatrixWorld(true); sys.pas(PAS); } };
  for (const [cible, s] of [[-1.05, 3], [0.72, 6], [-1.05, 4], [-1.36, 1], [1.42, 7]]) {
    va(cible, s); const v = virages(b);
    assert.ok(v.total < 450, `tête à ${cible} m : ${v.total.toFixed(0)}° de virages`);
    assert.ok(v.rayon > 0.15, `tête à ${cible} m : pli de ${v.rayon.toFixed(3)} m de rayon`);
    // le bas de la boucle reste au-dessus des tables (0,55 m)
    let bas = Infinity; for (let i = 0; i < b.n; i++) bas = Math.min(bas, b.x[i * 3 + 1] - b.r); assert.ok(bas > 0.55, `tête à ${cible} m : bas de la boucle à ${bas.toFixed(2)} m`);
  }
});

test('boyau d\'air : il ne passe pas dans les boyaux hydrauliques au-dessus de la tête', () => {
  const { sys } = monte(12); sys.stabilise(2); const a = air(sys);
  for (const b of sys.boyaux) if (b !== a) for (let i = 2; i < a.boucle; i++) for (let j = 0; j < b.n; j++) {
    const d = point(a, i).distanceTo(point(b, j)); assert.ok(d > a.r + b.r - 0.004, `faisceau ${b.nom} : ${(d * 100).toFixed(1)} cm entre les axes`);
  }
});

// ---------- mât debout ou couché d'un coup (menu : visite libre, Cubex en transport) ----------
// Le calcul dort 6 s après le dernier mouvement : après « Cubex en transport », la visite libre laissait les neuf boyaux
// couchés en l'air, à 2,7 m de leurs raccords. Il doit se réveiller, et les boyaux repartir de leurs raccords.
register('./carte-import.mjs', import.meta.url);
const { Chantier } = await import('../js/scene.js');
const chantierAuxBoyaux = async () => {
  const cubex = new THREE.Group(), suitChariot = new THREE.Group(), suitMat = new THREE.Group(), scene = new THREE.Scene(); scene.add(cubex, suitChariot, suitMat); scene.updateMatrixWorld(true);
  const ch = Object.assign(Object.create(Chantier.prototype), { scene, cubex, suitChariot, suitMat, anim: [], mobile: true, reserve: null, repliCubex: { transport: false, enCours: () => false } });
  const avant = globalThis.fetch; globalThis.fetch = async () => ({ json: async () => ({ boyaux: routes }) });
  try { await ch.boyauxSimules(); } finally { globalThis.fetch = avant; }
  // le mât couché vers l'arrière de la machine, comme cubex-transport.js le fait ; couche(false) le remet debout
  const pied = new THREE.Vector3(6, 1.2, 0), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  const couche = oui => { ch.repliCubex.transport = oui; for (const o of [suitChariot, suitMat]) { o.quaternion.identity(); o.position.set(0, 0, 0); if (oui) { o.quaternion.copy(q); o.position.copy(pied).sub(pied.clone().applyQuaternion(q)); } } };
  const ecart = () => Math.max(...ch.boyaux.sys.boyaux.flatMap(b => b.ancres.map(a => a.obj.localToWorld(a.local.clone()).distanceTo(point(b, a.i)))));
  return { ch, couche, ecart, avance: s => { for (let i = 0; i < s * 20; i++) for (const f of ch.anim) f(0.05); } };
};

test('mât couché ou relevé au menu : les boyaux endormis se réveillent et rejoignent leurs raccords', async () => {
  const { ch, couche, ecart, avance } = await chantierAuxBoyaux();
  for (const oui of [true, false]) {
    avance(8); couche(oui); assert.ok(ecart() > 1, 'le mât a bougé d\'un coup');
    avance(0.05); assert.ok(ecart() < 1e-3, `${oui ? 'couché' : 'relevé'} : bout à ${ecart().toFixed(2)} m de son raccord`);
    // aucun boyau n'est tendu en travers de la scène, dès la première image
    for (const b of ch.boyaux.sys.boyaux) for (let i = 1; i < b.n; i++) assert.ok(point(b, i).distanceTo(point(b, i - 1)) < 3 * b.h, `${b.nom}, particule ${i} : étiré de ${(point(b, i).distanceTo(point(b, i - 1)) / b.h).toFixed(1)} fois`);
  }
});

test('boyaux au sol : aucun ne passe à travers lui-même, ni à travers le joint d\'un autre', () => {
  const { lignes } = JSON.parse(readFileSync(new URL('../donnees/boyaux_sol.json', import.meta.url), 'utf8'));
  const ecart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), cm = v => (v * 100).toFixed(1) + ' cm';
  for (const { id, r, pts, ruptures } of lignes) {
    const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + ecart(pts[i], pts[i - 1]));
    let mini = Infinity; for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (s[j] - s[i] > 0.3) mini = Math.min(mini, ecart(pts[i], pts[j]));
    assert.ok(mini > 2 * r, `${id} : à ${cm(mini)} de lui-même, pour ${cm(2 * r)} de diamètre`);
    // le joint, ses colliers et son whip check (70 cm) sont plus gros que le boyau : rien ne se pose dessus
    const joint = pts.filter((p, i) => Math.abs(s[i] - ruptures[0]) < 0.35);
    for (const l of lignes) if (l.id !== id) { const d = Math.min(...joint.map(p => Math.min(...l.pts.map(q => ecart(p, q))))); assert.ok(d > 0.12, `${l.id} : à ${cm(d)} du joint ${id}`); }
  }
});

// Sous leurs raccords, ils pliaient à 5 cm de rayon, puis pendaient tout droit jusqu'au sol (1,4 m derrière la vanne d'air).
test('boyaux au sol : ils quittent chaque raccord et touchent le sol en courbe souple, sans coude ni bout droit qui pend', () => {
  const { lignes } = JSON.parse(readFileSync(new URL('../donnees/boyaux_sol.json', import.meta.url), 'utf8')), V = p => new THREE.Vector3(...p);
  for (const { id, r, pts, depart, arrivee } of lignes) {
    const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + V(pts[i]).distanceTo(V(pts[i - 1])));
    const en = x => { let i = 1; while (i < s.length - 1 && s[i] < x) i++; return V(pts[i - 1]).lerp(V(pts[i]), (x - s[i - 1]) / (s[i] - s[i - 1])); };
    let droit = 0;
    for (let x = 0.08; x < s.at(-1) - 0.08; x += 0.02) {   // rayon du cercle qui passe par trois points, à 8 cm l'un de l'autre
      const [a, b, c] = [en(x - 0.08), en(x), en(x + 0.08)], R = a.distanceTo(b) * b.distanceTo(c) * c.distanceTo(a) / (2 * b.clone().sub(a).cross(c.clone().sub(a)).length() || 1e-9);
      assert.ok(R >= 0.165, `${id} : plié à ${(R * 100).toFixed(1)} cm de rayon, à ${x.toFixed(2)} m de son départ`);   // 16,5 cm : le même boyau, là où il tourne au sol
      droit = b.y > r + 0.03 && R > 3 ? droit + 0.02 : 0; assert.ok(droit < 1, `${id} : pend tout droit sur 1 m, à ${x.toFixed(2)} m de son départ`);
    }
    // chaque bout sort de son raccord dans l'axe (t : le sens où le boyau quitte le raccord)
    for (const [bout, a, b] of [[depart, pts[0], pts[2]], [arrivee, pts.at(-1), pts.at(-3)]])
      assert.ok(V(b).sub(V(a)).normalize().dot(V(bout.t)) > 0.97, `${id} : sort de travers de son raccord ${bout.P}`);
  }
});

test('boyaux au sol : le long boyau haute pression est couché droit, sans zigzag', () => {
  const { pts } = JSON.parse(readFileSync(new URL('../donnees/boyaux_sol.json', import.meta.url), 'utf8')).lignes.find(l => l.id === 'hp');
  const sol = pts.filter(p => p[0] > 2.95 && p[0] < 11.7 && p[1] < 0.05).filter((p, i) => i % 3 === 0); let vire = 0;   // un point tous les 12 cm
  for (let i = 2; i < sol.length; i++) { const d = k => Math.atan2(sol[k][2] - sol[k - 1][2], sol[k][0] - sol[k - 1][0]), a = d(i) - d(i - 1); vire += Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); }
  assert.ok(sol.length > 60 && vire * 180 / Math.PI < 120, `${(vire * 180 / Math.PI).toFixed(0)}° de virages sur ${sol.length} points`);
});
