// Essais du halo des lampes (js/halos.js) : node --test essais/halos.test.mjs
// 1) Le calcul du shader (lumière diffusée le long du rayon de vue, dans le cône de la lampe) : le texte GLSL lui-même
//    est traduit en JavaScript et comparé à une intégration pas à pas.
// 2) L'éblouissement du dessin direct (équivalent du flou lumineux des effets d'image) : même traduction, comparé
//    aux propriétés d'un flou (l'énergie se conserve) et aux valeurs mesurées sur les captures d'ordinateur.
// 3) La classe Halos : attributs par lampe, lampes portées qui suivent leur porteur.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Halos, INTEGRALE_GLSL, EBLOUISSEMENT_GLSL, MAX_HALOS, DIFFUSION, FOND } from '../js/halos.js';

// --- le GLSL des deux fonctions, traduit mot à mot ---
function traduit(glsl) {
  const js = glsl
    .replace(/\/\/[^\n]*/g, '')
    .replace(/float (\w+)\(([^)]*)\)\s*\{/g, (_, nom, args) => `function ${nom}(${args.replace(/float /g, '')}) {`)
    .replace(/\bfloat /g, 'let ');
  const outils = 'const atan = Math.atan, abs = Math.abs, sqrt = Math.sqrt, max = Math.max, min = Math.min, exp = Math.exp, inversesqrt = x => 1 / Math.sqrt(x);';
  const noms = [...glsl.matchAll(/float (\w+)\(/g)].map(m => m[1]);
  return new Function(`${outils}\n${js}\nreturn { ${noms.join(', ')} };`)();
}
const { diffusion, troncon } = traduit(INTEGRALE_GLSL);
const { eblouissement, niveauFlou } = traduit(EBLOUISSEMENT_GLSL);
const AVANT = +INTEGRALE_GLSL.match(/\+ ([0-9.]+) \* h \* \(inversesqrt/)[1];

// générateur déterministe
function alea(graine) { let s = graine >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// référence : somme pas à pas de h / (h² + s²) × (1 − AVANT sin φ), sur les points du rayon qui sont dans le cône
function pasAPas(q, v, a, c, s0, s1, n = 40000) {
  const h2 = q.dot(q), h = Math.sqrt(h2), A = q.dot(a), B = v.dot(a), ds = (s1 - s0) / n; let somme = 0;
  for (let i = 0; i < n; i++) {
    const s = s0 + (i + 0.5) * ds, d = Math.sqrt(h2 + s * s);
    if (c > -1.5 && A + s * B < c * d) continue;
    somme += h / (h2 + s * s) * (1 - AVANT * s / d) * ds;
  }
  return somme;
}

// un rayon (direction v, point le plus proche q de la lampe, perpendiculaire à v), un axe de cône
function cas(r) {
  const v = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
  const q = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5); q.addScaledVector(v, -q.dot(v)).normalize().multiplyScalar(0.06 + r() * 1.1);
  const a = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
  return { v, q, a };
}

test('lampe nue : tout le rayon diffuse, π pour un rayon entier, la part vers l\'avant s\'annule sur un tronçon symétrique', () => {
  assert.ok(Math.abs(diffusion(0.3, -1e6, 1e6) - Math.PI) < 1e-5);
  assert.ok(Math.abs(diffusion(0.3, -0.7, 0.7) - 2 * Math.atan(0.7 / 0.3)) < 1e-12);
  // moitié du rayon avant le point le plus proche (lumière renvoyée vers l'avant) : plus que la moitié après
  const avant = diffusion(0.3, -1e6, 0), apres = diffusion(0.3, 0, 1e6);
  assert.ok(Math.abs(avant - (Math.PI / 2 + AVANT)) < 1e-5 && Math.abs(apres - (Math.PI / 2 - AVANT)) < 1e-5);
  assert.ok(AVANT > 0 && AVANT < 1, 'le poids 1 − AVANT sin φ reste positif');
});

test('lampe nue : égale à l\'intégration pas à pas', () => {
  const r = alea(11);
  for (let k = 0; k < 200; k++) {
    const { v, q, a } = cas(r), h = q.length(), s0 = -2 * r(), s1 = 2 * r();
    const ref = pasAPas(q, v, a, -2, s0, s1), val = diffusion(h, s0, s1);
    assert.ok(Math.abs(ref - val) < 1e-4 * Math.max(1, ref), `cas ${k} : ${val} au lieu de ${ref}`);
  }
});

test('cône : égal à l\'intégration pas à pas, pour des rayons, des axes et des ouvertures quelconques', () => {
  const r = alea(5); let nuls = 0, pleins = 0, partiels = 0;
  for (let k = 0; k < 1500; k++) {
    const { v, q, a } = cas(r), h2 = q.dot(q), h = Math.sqrt(h2), R = h + 0.05 + r() * 1.5, demi = Math.sqrt(R * R - h2);
    const c = Math.cos((3 + r() * 85) * Math.PI / 180);
    const ref = pasAPas(q, v, a, c, -demi, demi), val = troncon(c, q.dot(a), v.dot(a), h, h2, -demi, demi);
    assert.ok(val >= 0, 'jamais négatif');
    // le pas de la référence (bords du cône à un demi-pas près) borne l'écart
    const tol = 2e-3 + 2 * (2 * demi / 40000) / h;
    assert.ok(Math.abs(ref - val) < tol, `cas ${k} (c ${c.toFixed(3)}, h ${h.toFixed(3)}) : ${val} au lieu de ${ref}`);
    const plein = diffusion(h, -demi, demi);
    if (val === 0) nuls++; else if (Math.abs(val - plein) < 1e-9) pleins++; else partiels++;
  }
  // l'essai couvre bien les trois situations : rayon hors du cône, rayon qui le traverse, rayon qui y entre
  assert.ok(nuls > 100 && partiels > 300, `${nuls} nuls, ${partiels} partiels, ${pleins} pleins`);
});

test('cône : rayon qui longe l\'axe, rayon qui s\'en éloigne, rayon derrière la lampe', () => {
  const c = Math.cos(30 * Math.PI / 180), a = new THREE.Vector3(0, -1, 0);
  // rayon parallèle à l'axe, à 10 cm : il entre dans le cône après la lampe (s > h / tan 30°) et n'en ressort pas
  { const v = a.clone(), q = new THREE.Vector3(0.1, 0, 0), val = troncon(c, q.dot(a), v.dot(a), 0.1, 0.01, -5, 5);
    const entree = 0.1 / Math.tan(30 * Math.PI / 180);
    assert.ok(Math.abs(val - diffusion(0.1, entree, 5)) < 1e-9); }
  // même rayon parcouru dans l'autre sens : même tronçon éclairé, côté négatif
  { const v = a.clone().negate(), q = new THREE.Vector3(0.1, 0, 0), val = troncon(c, q.dot(a), v.dot(a), 0.1, 0.01, -5, 5);
    const entree = 0.1 / Math.tan(30 * Math.PI / 180);
    assert.ok(Math.abs(val - diffusion(0.1, -5, -entree)) < 1e-9); }
  // rayon horizontal qui passe sous la lampe, dans le cône : il le traverse de part en part
  { const v = new THREE.Vector3(1, 0, 0), q = new THREE.Vector3(0, -0.5, 0), demi = 0.5 * Math.tan(30 * Math.PI / 180);
    const val = troncon(c, q.dot(a), v.dot(a), 0.5, 0.25, -5, 5);
    assert.ok(Math.abs(val - diffusion(0.5, -demi, demi)) < 1e-9); }
  // le même, au-dessus de la lampe (du côté opposé au faisceau) : rien
  { const v = new THREE.Vector3(1, 0, 0), q = new THREE.Vector3(0, 0.5, 0);
    assert.equal(troncon(c, q.dot(a), v.dot(a), 0.5, 0.25, -5, 5), 0); }
});

// --- éblouissement (dessin direct) ---
const PARTS = [...EBLOUISSEMENT_GLSL.matchAll(/niveauFlou\(t2, om, ([0-9.e-]+), ([0-9.]+)\)/g)].map(m => ({ s2: +m[1], c: +m[2] }));

test('éblouissement : quatre niveaux de flou, du plus serré au plus large ; aucun ne dépasse sa part dans effets.js', () => {
  assert.equal(PARTS.length, 4);
  for (let i = 1; i < 4; i++) assert.ok(PARTS[i].s2 > PARTS[i - 1].s2 * 5, 'chaque niveau est bien plus large que le précédent');
  // UnrealBloomPass(…, 0.22, 0.35, …) : force 0,22 × poids des niveaux (1 ; 0,8 ; 0,6 ; 0,4) ramenés par le rayon 0,35.
  // Les parts sont ajustées sur les captures : jamais plus que ces poids, et pas moins de la moitié.
  const poids = [1, 0.8, 0.6, 0.4].map(f => 0.22 * (f + (1.2 - f - f) * 0.35));
  PARTS.forEach((n, i) => assert.ok(n.c <= poids[i] + 0.001 && n.c >= poids[i] * 0.5, `niveau ${i} : ${n.c}, poids ${poids[i].toFixed(4)}`));
});

test('éblouissement : un flou ne crée pas de lumière (petite source : toute son énergie, étalée ; grande source : son éclat)', () => {
  const total = PARTS.reduce((a, n) => a + n.c, 0);
  // petite source : la somme sur tout le plan (∫ 2π t dt) vaut la part des quatre niveaux × l'angle solide
  for (const om of [1e-7, 1e-6]) {
    let somme = 0; const n = 200000, tmax = 1.2;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) * tmax / n; somme += eblouissement(t * t, om) * 2 * Math.PI * t * tmax / n; }
    assert.ok(Math.abs(somme / (total * om) - 1) < 0.01, `om ${om} : ${somme / (total * om)}`);
  }
  // grande source (elle couvre le flou de tous les niveaux) : en son centre, sa part entière, jamais plus
  assert.ok(Math.abs(eblouissement(0, 50) - total) < 0.01 * total);
  for (const om of [1e-6, 1e-4, 1e-2, 1, 50]) assert.ok(eblouissement(0, om) <= total + 1e-12 && eblouissement(0, om) > 0);
  // pas de source : rien
  assert.equal(eblouissement(0.001, 0), 0);
});

test('éblouissement : décroît en s\'écartant de la source, croît avec la taille de la source', () => {
  for (const om of [1e-6, 1e-4, 2e-3, 1e-1]) {
    let avant = Infinity;
    for (let t = 0; t <= 0.6; t += 0.004) { const e = eblouissement(t * t, om); assert.ok(e <= avant + 1e-15 && e >= 0); avant = e; }
  }
  for (const t of [0, 0.01, 0.05, 0.2]) {
    let avant = 0;
    for (const om of [1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 1e-1]) { const e = eblouissement(t * t, om); assert.ok(e > avant, `t ${t}, om ${om}`); avant = e; }
  }
});

test('éblouissement : retrouve le flou lumineux mesuré sur ordinateur (verre d\'un projecteur, ampoule)', () => {
  // Captures d'ordinateur (1280 × 720, champ de 68°), halo coupé, avec puis sans le flou lumineux : lumière réelle
  // ajoutée par le flou sur des anneaux autour de la source (rayon en points d'écran). Écart admis : un quart.
  const f = 360 / Math.tan(34 * Math.PI / 180);
  const cas = [
    { nom: 'verre du projecteur, de face à 3,76 m', eclat: 6, om: 0.22 * 0.14 * 0.872 / 3.76 ** 2,
      mesures: [[18, 0.2223], [24, 0.0934], [32, 0.0442], [44, 0.0255], [56, 0.0170], [70, 0.0087], [90, 0.0048], [120, 0.0034]] },
    { nom: 'ampoule à 3,56 m', eclat: 2.5, om: Math.PI * 0.05 ** 2 / 3.56 ** 2,
      mesures: [[12, 0.0434], [18, 0.0212], [24, 0.0096], [32, 0.0048], [44, 0.0036], [56, 0.0028], [70, 0.0017]] },
  ];
  for (const c of cas) for (const [r, lu] of c.mesures) {
    const t = r / f, e = c.eclat * eblouissement(t * t, c.om);
    assert.ok(Math.abs(e / lu - 1) < 0.25, `${c.nom}, anneau de ${r} points : ${e.toFixed(4)} au lieu de ${lu}`);
  }
});

test('Halos : une lampe par ligne d\'attributs, cônes du bord au cœur, force convertie', () => {
  const H = new Halos({ brume: [20, 40] });
  assert.equal(H.objet.geometry.instanceCount, 0);
  assert.equal(H.materiau.uniforms.uBrume.value.x, 20);
  const i = H.ajoute({ position: new THREE.Vector3(1, 2, 3), axe: new THREE.Vector3(0, -2, 0), bord: 1, coeur: 0.4, couleur: 0xff8000, force: 10, rayon: 1.5, avance: 0.2 });
  const j = H.ajoute({ position: new THREE.Vector3(4, 5, 6), force: 2, rayon: 0.5 });
  assert.deepEqual([i, j], [0, 1]);
  assert.equal(H.objet.geometry.instanceCount, 2);
  assert.deepEqual([H.pos.getX(0), H.pos.getY(0), H.pos.getZ(0)], [1, 2, 3]);
  assert.deepEqual([H.axe.getX(0), H.axe.getY(0), H.axe.getZ(0)], [0, -1, 0], 'axe normé');
  assert.ok(Math.abs(H.axe.getW(0) - 0.2) < 1e-6 && Math.abs(H.coul.getW(0) - 1.5) < 1e-6);
  const c = new THREE.Color(0xff8000);
  assert.ok(Math.abs(H.coul.getX(0) - c.r * 10 * DIFFUSION) < 1e-7 && Math.abs(H.coul.getY(0) - c.g * 10 * DIFFUSION) < 1e-7);
  const cs = [H.cone.getX(0), H.cone.getY(0), H.cone.getZ(0)];
  assert.ok(Math.abs(cs[0] - Math.cos(1)) < 1e-6 && Math.abs(cs[1] - Math.cos(0.7)) < 1e-6 && Math.abs(cs[2] - Math.cos(0.4)) < 1e-6);
  assert.ok(cs[0] < cs[1] && cs[1] < cs[2], 'du bord (le plus ouvert) au cœur');
  assert.deepEqual([H.cone.getX(1), H.cone.getY(1), H.cone.getZ(1)], [-2, -2, -2], 'lampe nue');
  // la source visible (verre, ampoule) : éclat et aire, rien si elle n'est pas donnée
  assert.deepEqual([H.source.getX(0), H.source.getY(0), H.source.getX(1), H.source.getY(1)], [0, 0, 0, 0]);
  const k = H.ajoute({ position: new THREE.Vector3(), source: { eclat: 6, aire: 0.03 } });
  assert.deepEqual([H.source.getX(k), H.source.getY(k)], [6, Math.fround(0.03)]);
  // jamais pointé, hors du dénivelé du sol
  const hits = []; H.objet.raycast(new THREE.Raycaster(), hits); assert.equal(hits.length, 0);
  assert.equal(H.objet.userData.sansRelief, true);
});

test('Halos : une lampe portée suit son porteur (position et axe), les autres ne bougent pas', () => {
  const H = new Halos(), parent = new THREE.Group(), porteur = new THREE.Object3D(); parent.add(porteur);
  H.ajoute({ position: new THREE.Vector3(9, 9, 9), force: 1 });
  const i = H.ajoute({ position: new THREE.Vector3(0.1, 0, 0), axe: new THREE.Vector3(0, 0, 1), bord: 0.5, force: 1, suit: porteur });
  parent.position.set(5, 1, 0); porteur.rotation.y = Math.PI / 2; porteur.position.set(0, 0.5, 0);
  H.maj();   // met lui-même à jour la pose du porteur et de ses parents
  const p = [H.pos.getX(i), H.pos.getY(i), H.pos.getZ(i)], a = [H.axe.getX(i), H.axe.getY(i), H.axe.getZ(i)];
  // rotation de 90° autour de y : x local → −z monde, z local → x monde
  assert.ok(Math.abs(p[0] - 5) < 1e-6 && Math.abs(p[1] - 1.5) < 1e-6 && Math.abs(p[2] + 0.1) < 1e-6, p.join(' '));
  assert.ok(Math.abs(a[0] - 1) < 1e-6 && Math.abs(a[1]) < 1e-6 && Math.abs(a[2]) < 1e-6, a.join(' '));
  assert.deepEqual([H.pos.getX(0), H.pos.getY(0), H.pos.getZ(0)], [9, 9, 9]);
  // un porteur agrandi ne change pas la longueur de l'axe
  porteur.scale.setScalar(3); H.maj();
  assert.ok(Math.abs(Math.hypot(H.axe.getX(i), H.axe.getY(i), H.axe.getZ(i)) - 1) < 1e-6);
});

test('Halos : la lampe d\'un porteur rangé (caché, lui ou un de ses parents) s\'éteint, puis se rallume à la bonne place', () => {
  const H = new Halos(), parent = new THREE.Group(), porteur = new THREE.Object3D(); parent.add(porteur);
  const fixe = H.ajoute({ position: new THREE.Vector3(9, 9, 9), couleur: 0xffffff, force: 2 });
  const i = H.ajoute({ position: new THREE.Vector3(0, 0, 0), axe: new THREE.Vector3(0, 0, 1), bord: 0.5, couleur: 0xffffff, force: 4, rayon: 0.3, suit: porteur });
  const coul = k => [H.coul.getX(k), H.coul.getY(k), H.coul.getZ(k)], pos = k => [H.pos.getX(k), H.pos.getY(k), H.pos.getZ(k)];
  const allumee = coul(i); assert.ok(allumee.every(v => v > 0));
  H.maj(); assert.deepEqual(coul(i), allumee, 'porteur visible : allumée');
  // le travailleur est retiré de la scène : seul le haut de sa hiérarchie est caché
  parent.visible = false; H.maj();
  assert.deepEqual(coul(i), [0, 0, 0], 'porteur rangé : éteinte');
  assert.equal(H.coul.getW(i), Math.fround(0.3), 'le rayon ne change pas');
  assert.deepEqual(coul(fixe), [Math.fround(2 * DIFFUSION), Math.fround(2 * DIFFUSION), Math.fround(2 * DIFFUSION)], 'les lampes fixes restent allumées');
  // il est déplacé pendant qu'il est rangé, puis remis : la lampe se rallume là où il est maintenant
  parent.position.set(3, 0, -2); parent.visible = true; H.maj();
  assert.deepEqual(coul(i), allumee, 'porteur remis : rallumée, même force');
  assert.deepEqual(pos(i), [3, 0, -2]);
  // caché directement (le porteur lui-même)
  porteur.visible = false; H.maj(); assert.deepEqual(coul(i), [0, 0, 0]);
  porteur.visible = true; H.maj(); assert.deepEqual(coul(i), allumee);
});

test('Halos : pas plus de lampes que de places', () => {
  const H = new Halos(), avert = console.warn; let n = 0; console.warn = () => { n++; };
  try {
    for (let k = 0; k < MAX_HALOS; k++) assert.equal(H.ajoute({ position: new THREE.Vector3(k, 0, 0) }), k);
    assert.equal(H.ajoute({ position: new THREE.Vector3() }), -1);
  } finally { console.warn = avert; }
  assert.equal(n, 1);
  assert.equal(H.objet.geometry.instanceCount, MAX_HALOS);
});

test('shader : les deux chemins de rendu sont là, avec le même fond de référence', () => {
  const H = new Halos(), px = H.materiau.fragmentShader, sm = H.materiau.vertexShader;
  assert.ok(FOND > 0.01 && FOND < 0.2, 'fond sombre, pas noir');
  const [direct, effets] = [px.slice(px.indexOf('#ifdef TONE_MAPPING'), px.indexOf('#else')), px.slice(px.indexOf('#else'), px.indexOf('#endif'))];
  assert.ok(direct.includes('eblouissement(') && direct.includes('toneMapping(') && direct.includes('linearToOutputTexel('), 'dessin direct : éblouissement et courbe de tons');
  assert.equal(direct.split(String(FOND)).length - 1, 2, 'le fond sert avec et sans le halo');
  assert.ok(!effets.includes('eblouissement(') && !effets.includes('toneMapping('), 'effets d\'image : lumière réelle, le flou lumineux vient après');
  assert.ok(effets.includes(`part / (part + ${FOND})`), 'part du halo pour l\'occlusion ambiante');
  assert.ok(sm.includes('attribute vec2 iSource') && px.includes('varying vec4 vSource') && sm.includes('varying vec4 vSource'));
  // le quatrième nombre de l'image garde le plus grand des deux : l'image elle-même ne change pas
  assert.equal(H.materiau.blendEquationAlpha, THREE.MaxEquation);
});
