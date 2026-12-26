// Essais de l'éblouissement des lampes (js/halos.js) : node --test essais/halos.test.mjs
// 1) Le calcul du shader pour le dessin direct (équivalent du flou lumineux des effets d'image) : le texte GLSL lui-même
//    est traduit en JavaScript et comparé aux propriétés d'un flou (l'énergie se conserve) et aux valeurs mesurées sur
//    les captures d'ordinateur.
// 2) (v82) Rien n'est dessiné dans l'air : ni cône sous un projecteur, ni boule autour d'une ampoule ou d'un casque.
// 3) La classe Halos : attributs par lampe, lampes portées qui suivent leur porteur.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { Halos, EBLOUISSEMENT_GLSL, VUE_GLSL, MAX_HALOS, FOND } from '../js/halos.js';

// --- le GLSL des deux fonctions, traduit mot à mot ---
function traduit(glsl) {
  const js = glsl
    .replace(/\/\/[^\n]*/g, '')
    .replace(/float (\w+)\(([^)]*)\)\s*\{/g, (_, nom, args) => `function ${nom}(${args.replace(/float /g, '')}) {`)
    .replace(/\bfloat /g, 'let ');
  const noms = [...glsl.matchAll(/float (\w+)\(/g)].map(m => m[1]);
  return new Function(`const { exp, max, sqrt } = Math, smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };\n${js}\nreturn { ${noms.join(', ')} };`)();
}
const { eblouissement } = traduit(EBLOUISSEMENT_GLSL);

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

// --- plus de cône dessiné dans l'air (v82) ---
test('aucun cône : la lueur ne dépend que de l\'écart à la source, et presque rien n\'en reste à un demi-mètre sous un projecteur', () => {
  const H = new Halos(), px = H.materiau.fragmentShader, sm = H.materiau.vertexShader;
  // plus aucun calcul le long du rayon de vue ni d'ouverture de faisceau, dans aucun des deux shaders
  for (const mot of ['diffusion(', 'troncon(', 'atan(', 'iCone', 'vCone', 'vA']) assert.ok(!px.includes(mot) && !sm.includes(mot), mot);
  assert.equal(px.match(/lueur =/g).length, 1); assert.match(px, /vec3 lueur = vCoul\.rgb \* \(eblouissement\(h2 \/ max\(tm \* tm, 1e-6\), vOm\) \* k \* k\);/);
  // projecteur (verre de 22 × 14 cm, éclat 6) vu du sol à 6 m : à 50 cm sous lui, là où pendait le cône (0,2 en v69), il
  // reste deux ou trois niveaux d'écran sur le fond sombre, les mêmes de tous les côtés ; tout contre le verre, il éblouit
  const lueur = (ecart, d) => 6 * eblouissement((ecart / d) ** 2, 0.22 * 0.14 * 0.8 / (d * d)) * (1 - ecart * ecart / 1.44) ** 2;
  assert.ok(lueur(0.5, 6) < 0.01, `${lueur(0.5, 6)}`); assert.ok(lueur(0.06, 6) > 0.1, `${lueur(0.06, 6)}`);
});

test('projecteur : le verre de face, sa tranche de côté, rien de derrière', async () => {
  const { partVue } = traduit(VUE_GLSL);
  assert.equal(partVue(1), 1); assert.ok(Math.abs(partVue(0) - 0.12) < 1e-9); assert.equal(partVue(-0.5), 0); assert.equal(partVue(-1), 0);
  for (let c = -1, avant = 0; c <= 0.99; c += 0.01) { const v = partVue(c); assert.ok(v >= avant - 1e-9, `croît quand la lampe se tourne vers nous (${c.toFixed(2)})`); avant = v; }
  // la tranche existe dans la scène : 2 cm, et sa part suit les cotes du verre (22 × 14 cm)
  const { readFile } = await import('node:fs/promises'), v = (await readFile(new URL('../js/scene.js', import.meta.url), 'utf8')).match(/BoxGeometry\(([\d.]+), ([\d.]+), ([\d.]+)\), matVerre/).slice(1).map(Number);
  const cotes = [v[0] * v[2], v[1] * v[2]].map(a => a / (v[0] * v[1])); assert.ok(partVue(0) > Math.min(...cotes) - 0.01 && partVue(0) < Math.max(...cotes), cotes.join());
});

test('ordinateur avec effets d\'image : aucun appel de dessin ; dessin direct : une instance par lampe', () => {
  const H = new Halos(), g = H.objet.geometry; for (let k = 0; k < 3; k++) H.ajoute({ position: new THREE.Vector3(k, 0, 0), source: { eclat: 2, aire: 0.01 } });
  const rendu = (cible, tons) => { H.objet.onBeforeRender({ getRenderTarget: () => cible, toneMapping: tons }); return g.instanceCount; };
  assert.equal(rendu({}, THREE.ACESFilmicToneMapping), 0, 'image intermédiaire'); assert.equal(rendu(null, THREE.NoToneMapping), 0);
  assert.equal(rendu(null, THREE.ACESFilmicToneMapping), 3, 'à l\'écran');
  const px = H.materiau.fragmentShader, direct = px.slice(px.indexOf('#ifdef TONE_MAPPING'), px.indexOf('#else')), effets = px.slice(px.indexOf('#else'), px.indexOf('#endif'));
  assert.ok(direct.includes('eblouissement(') && direct.includes('toneMapping(') && direct.includes('linearToOutputTexel('), 'dessin direct : éblouissement et courbe de tons');
  assert.equal(direct.split(String(FOND)).length - 1, 2, 'le fond sert avec et sans la lueur'); assert.ok(FOND > 0.01 && FOND < 0.2, 'fond sombre, pas noir');
  assert.match(effets, /discard;/); assert.ok(!effets.includes('gl_FragColor'));
  assert.equal(H.materiau.blendSrc, THREE.OneMinusDstColorFactor, 'mélange « écran »');
});

test('la scène : chaque lampe donne ce qui brille en elle, et plus aucune force de faisceau', async () => {
  const { readFile } = await import('node:fs/promises'), src = await readFile(new URL('../js/scene.js', import.meta.url), 'utf8');
  const appels = [...src.matchAll(/halos\??\.ajoute\(\{[\s\S]*?\}\s*\}\)/g)].map(m => m[0]); assert.equal(appels.length, 3, 'projecteurs, ampoules, casques');
  for (const a of appels) { assert.match(a, /source: \{ eclat: .+, aire: .+ \}/); assert.doesNotMatch(a, /\b(force|bord|coeur):/); }
});

test('Halos : une lampe par ligne d\'attributs, couleur ramenée à l\'éclat de la source', () => {
  const H = new Halos({ brume: [20, 40] }), source = { eclat: 6, aire: 0.03 };
  assert.equal(H.objet.geometry.instanceCount, 0);
  assert.equal(H.materiau.uniforms.uBrume.value.x, 20);
  const i = H.ajoute({ position: new THREE.Vector3(1, 2, 3), axe: new THREE.Vector3(0, -2, 0), couleur: 0xff8000, rayon: 1.5, avance: 0.2, source });
  const j = H.ajoute({ position: new THREE.Vector3(4, 5, 6), rayon: 0.5, source: { eclat: 2.5, aire: 0.01 } });
  assert.deepEqual([i, j], [0, 1]);
  assert.equal(H.objet.geometry.instanceCount, 2);
  assert.deepEqual([H.pos.getX(0), H.pos.getY(0), H.pos.getZ(0)], [1, 2, 3]);
  assert.deepEqual([H.axe.getX(0), H.axe.getY(0), H.axe.getZ(0)], [0, -1, 0], 'axe normé');
  assert.ok(Math.abs(H.axe.getW(0) - 0.2) < 1e-6 && Math.abs(H.coul.getW(0) - 1.5) < 1e-6);
  const c = new THREE.Color(0xff8000);   // la composante la plus claire vaut l'éclat du verre
  assert.ok(Math.abs(H.coul.getX(0) - 6) < 1e-6 && Math.abs(H.coul.getY(0) - 6 * c.g / c.r) < 1e-6 && H.coul.getZ(0) === 0);
  assert.deepEqual([H.coul.getX(1), H.coul.getY(1), H.coul.getZ(1)], [2.5, 2.5, 2.5]);
  assert.deepEqual([H.source.getX(0), H.source.getY(0)], [Math.fround(0.03), 1], 'verre : vu de face seulement');
  assert.deepEqual([H.source.getX(1), H.source.getY(1)], [Math.fround(0.01), 0], 'ampoule nue : vue de partout');
  // jamais pointé, hors du dénivelé du sol
  const hits = []; H.objet.raycast(new THREE.Raycaster(), hits); assert.equal(hits.length, 0);
  assert.equal(H.objet.userData.sansRelief, true);
});

test('Halos : une lampe portée suit son porteur (position et axe), les autres ne bougent pas', () => {
  const H = new Halos(), parent = new THREE.Group(), porteur = new THREE.Object3D(), source = { eclat: 1, aire: 0.01 }; parent.add(porteur);
  H.ajoute({ position: new THREE.Vector3(9, 9, 9), source });
  const i = H.ajoute({ position: new THREE.Vector3(0.1, 0, 0), axe: new THREE.Vector3(0, 0, 1), suit: porteur, source });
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
  const fixe = H.ajoute({ position: new THREE.Vector3(9, 9, 9), couleur: 0xffffff, source: { eclat: 2, aire: 0.01 } });
  const i = H.ajoute({ position: new THREE.Vector3(0, 0, 0), axe: new THREE.Vector3(0, 0, 1), couleur: 0xffffff, rayon: 0.3, suit: porteur, source: { eclat: 4, aire: 0.01 } });
  const coul = k => [H.coul.getX(k), H.coul.getY(k), H.coul.getZ(k)], pos = k => [H.pos.getX(k), H.pos.getY(k), H.pos.getZ(k)];
  const allumee = coul(i); assert.ok(allumee.every(v => v > 0));
  H.maj(); assert.deepEqual(coul(i), allumee, 'porteur visible : allumée');
  // le travailleur est retiré de la scène : seul le haut de sa hiérarchie est caché
  parent.visible = false; H.maj();
  assert.deepEqual(coul(i), [0, 0, 0], 'porteur rangé : éteinte');
  assert.equal(H.coul.getW(i), Math.fround(0.3), 'le rayon ne change pas');
  assert.deepEqual(coul(fixe), [2, 2, 2], 'les lampes fixes restent allumées');
  // il est déplacé pendant qu'il est rangé, puis remis : la lampe se rallume là où il est maintenant
  parent.position.set(3, 0, -2); parent.visible = true; H.maj();
  assert.deepEqual(coul(i), allumee, 'porteur remis : rallumée, même éclat');
  assert.deepEqual(pos(i), [3, 0, -2]);
  // caché directement (le porteur lui-même)
  porteur.visible = false; H.maj(); assert.deepEqual(coul(i), [0, 0, 0]);
  porteur.visible = true; H.maj(); assert.deepEqual(coul(i), allumee);
});

test('Halos : pas plus de lampes que de places', () => {
  const H = new Halos(), avert = console.warn, source = { eclat: 1, aire: 0.01 }; let n = 0; console.warn = () => { n++; };
  try {
    for (let k = 0; k < MAX_HALOS; k++) assert.equal(H.ajoute({ position: new THREE.Vector3(k, 0, 0), source }), k);
    assert.equal(H.ajoute({ position: new THREE.Vector3(), source }), -1);
  } finally { console.warn = avert; }
  assert.equal(n, 1);
  assert.equal(H.objet.geometry.instanceCount, MAX_HALOS);
});
