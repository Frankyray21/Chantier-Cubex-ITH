// (v82) Acier et peinture du chantier : neufs et un peu sales, jamais orangés (règle de François).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';
import * as THREE from '../vendor/three.module.min.js';
register('./carte-import.mjs', import.meta.url);

// papier à dessin : ce que js/acier.js y dépose est relu ici
const toiles = [];
globalThis.document ??= { createElement: () => {
  const c = { width: 0, height: 0, getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: i => { c.points = i.data; } }) };
  toiles.push(c); return c;
} };
const { TEINTES, EN_GRIS, JAUNES, RETOUCHES, pixelsNeufs, remetANeuf, trainNeuf, acierNeuf } = await import('../js/acier.js');
const { construitRack } = await import('../js/rack.js');
const { withFinish } = await import('../js/p3d/viewer/materials.js');

const lis = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
/** Un point couleur de rouille : brun orangé, franchement coloré et pas lumineux. */
function rouille(r, v, b) {
  const mx = Math.max(r, v, b), c = mx - Math.min(r, v, b); if (!c || mx !== r) return false;
  const teinte = 60 * (v - b) / c;
  return teinte > 8 && teinte < 38 && c / mx > 0.38 && mx < 190;
}
const part = (d, f) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (f(d[i], d[i + 1], d[i + 2])) n++; return n * 4 / d.length; };

test('le repère de l’essai reconnaît la rouille des anciennes textures', () => {
  for (const c of [[110, 58, 26], [139, 74, 36], [92, 48, 24], [150, 90, 50]]) assert.ok(rouille(...c), c.join());
  for (const c of [[139, 142, 146], [208, 167, 38], [163, 37, 40], [124, 122, 118]]) assert.ok(!rouille(...c), c.join());
});

test('tôle neuve : aucune tache de rouille ; un peu sale, jamais méconnaissable', () => {
  for (const [nom, r] of Object.entries(TEINTES)) {
    const t = r.t, p = r.sale ?? [124, 122, 118], d = pixelsNeufs(r, 128);
    assert.equal(part(d, rouille), 0, nom);
    const ecart = (x, v, b) => Math.hypot(x - t[0], v - t[1], b - t[2]);
    assert.ok(part(d, (...c) => ecart(...c) < 25) > 0.4, `${nom} : la teinte domine`);
    assert.ok(part(d, (...c) => ecart(...c) > 0.36 * Math.hypot(t[0] - p[0], t[1] - p[1], t[2] - p[2]) + 12) === 0, `${nom} : jamais terni de plus du tiers`);
    let min = 255, max = 0; for (let i = 0; i < d.length; i += 4) { const l = d[i] + d[i + 1] + d[i + 2]; min = Math.min(min, l); max = Math.max(max, l); }
    assert.ok(max - min > 12, `${nom} : pas une couleur unie`);
  }
});

test('la texture se répète sans couture', () => {
  const n = 128, d = pixelsNeufs({ t: [139, 142, 146] }, n), g = (x, y) => d[(y * n + x) * 4];
  let bord = 0, milieu = 0;
  for (let i = 0; i < n; i++) { bord += Math.abs(g(0, i) - g(n - 1, i)) + Math.abs(g(i, 0) - g(i, n - 1)); milieu += Math.abs(g(64, i) - g(63, i)) + Math.abs(g(i, 64) - g(i, 63)); }
  assert.ok(bord < milieu * 1.6 + n, `bord ${bord}, milieu ${milieu}`);
});

test('chaque matériau nommé existe encore dans un modèle du jeu', () => {
  const noms = new Set();
  for (const f of fs.readdirSync(new URL('../modeles/', import.meta.url))) {
    if (!f.endsWith('.glb')) continue;
    const b = fs.readFileSync(new URL('../modeles/' + f, import.meta.url));
    for (const m of JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')).materials ?? []) noms.add(m.name);
  }
  for (const n of [...Object.keys(TEINTES), ...EN_GRIS, ...JAUNES]) assert.ok(noms.has(n), n);
});

test('remetANeuf : les textures rouillées sont remplacées et libérées, les autres matériaux ne changent pas', () => {
  let liberees = 0;
  const tex = () => { const t = new THREE.Texture(); t.addEventListener('dispose', () => liberees++); return t; };
  const jaune = new THREE.MeshStandardMaterial({ name: 'M_Monterie_Jaune', map: tex(), normalMap: tex(), roughnessMap: tex() }); jaune.metalnessMap = jaune.roughnessMap;
  const casse = new THREE.MeshStandardMaterial({ name: 'M_CasseBit_6po', map: tex(), normalMap: tex() }), facade = new THREE.MeshStandardMaterial({ name: 'M_Boite_Cadenassage_Facade', map: tex() });
  const avant = [casse.map, casse.normalMap, facade.map], g = new THREE.Group();
  for (const m of [jaune, jaune, casse, facade]) g.add(new THREE.Mesh(new THREE.BoxGeometry(), m));
  remetANeuf(g);
  assert.equal(liberees, 3, 'trois textures libérées, une seule fois chacune');
  assert.ok(jaune.map.isCanvasTexture && !jaune.normalMap && !jaune.roughnessMap && !jaune.metalnessMap);
  assert.deepEqual([casse.map, casse.normalMap, facade.map], avant);
  const s = { fragmentShader: THREE.ShaderLib.standard.fragmentShader }; casse.onBeforeCompile(s);
  assert.match(s.fragmentShader, /#include <map_fragment>\s+diffuseColor\.rgb = vec3\(dot/, 'acier nu lu en gris');
  assert.equal(facade.onBeforeCompile, THREE.Material.prototype.onBeforeCompile);
});

test('tiges du rack : jaunes, l’ocre et ses taches brunes ne tirent plus sur l’orange, le filet noir ne change pas', () => {
  const k = +RETOUCHES.jaune.match(/^diffuseColor\.g = max\(diffuseColor\.g, ([\d.]+) \* diffuseColor\.r\);$/)[1];
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }, srgb = c => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const T = lis('js/scene.js').match(/SM_Tige_5pi_Jaune[\s\S]*?new THREE\.Color\(([\d.]+), ([\d.]+), ([\d.]+)\)/).slice(1).map(Number);
  const vu = c => { const l = c.map((x, i) => lin(x) * T[i]); l[1] = Math.max(l[1], k * l[0]); return l.map(srgb); };
  const teinte = ([r, v, b]) => 60 * (v - b) / (r - b);
  // points relevés dans la texture du modèle : peinture saine, puis taches ; mêmes repères que les tiges du mât (43°) et la plaque
  // neuve (46°). Avant : 37 à 41°
  for (const c of [[171, 130, 47], [164, 123, 49], [178, 137, 54], [131, 98, 32], [112, 87, 29], [138, 105, 47]]) assert.ok(teinte(vu(c)) > 43 && teinte(vu(c)) < 50, `${c} → ${vu(c).map(Math.round)} : teinte ${teinte(vu(c)).toFixed(0)}`);
  const n = vu([39, 31, 31]).map((x, i) => x - srgb(lin([39, 31, 31][i]) * T[i])); assert.ok(n.every(x => Math.abs(x) < 1.5), n.join());
  const m = new THREE.MeshStandardMaterial({ name: 'M_Tige_5pi_Jaune', map: new THREE.Texture() }), avant = m.map; remetANeuf(new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), m)));
  const s = { fragmentShader: THREE.ShaderLib.standard.fragmentShader }; m.onBeforeCompile(s); assert.ok(s.fragmentShader.includes(RETOUCHES.jaune)); assert.equal(m.map, avant); assert.notEqual(m.customProgramCacheKey(), 'acier-gris');
});

test('deux pièces de même teinte partagent la même texture', () => {
  const g = new THREE.Group(), [a, b] = ['M_Casing_Rouge_0', 'M_Casing_Rouge_1'].map(name => new THREE.MeshStandardMaterial({ name }));
  g.add(new THREE.Mesh(new THREE.BoxGeometry(), a), new THREE.Mesh(new THREE.BoxGeometry(), b)); remetANeuf(g);
  assert.equal(a.map, b.map);
});

test('rack à tiges : tout le cadre est en acier neuf', () => {
  const tige = new THREE.Group(); tige.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5), new THREE.MeshStandardMaterial({ name: 'jaune' })));
  const r = construitRack(tige), noms = new Set(); r.traverse(o => o.isMesh && noms.add(o.material.name));
  assert.deepEqual([...noms].sort(), ['Acier_Neuf', 'jaune']);
  assert.equal(part(acierNeuf().map.image.points, rouille), 0);
});

test('train de tiges : ni rouille ni éclats, l’acier nu est gris, la peinture garde sa couleur', async () => {
  const { pieces } = await import('../js/p3d/models/train-forage-ith/index.js'), { BITS } = await import('../js/p3d/models/train-forage-ith/forme.js');
  const g = new THREE.Group(), avant = new Map(), vus = new Set();
  g.add(pieces.tige(5, 'jaune', '3-1-2'), pieces.marteau(6), pieces.driver(6), pieces.saver(0), ...BITS.map(b => pieces.bit(b)));
  g.traverse(o => o.isMesh && avant.set(o.material, o.material.color.getHex()));
  assert.ok([...avant.keys()].some(m => m.userData.fin?.rust > 0.2), 'le modèle d’origine est rouillé');
  trainNeuf(g, withFinish);
  for (const [m, c] of avant) {
    const f = m.userData.fin; vus.add(m.name);
    assert.ok(!f?.rust && !f?.wear, m.name);
    if (f && m.customProgramCacheKey) assert.doesNotMatch(m.customProgramCacheKey(), /rust|wear/, `${m.name} : programme sans rouille`);
    const { r, g: v, b } = m.color, nu = m.metalness >= 0.5;
    if (nu) assert.ok(Math.max(r, v, b) - Math.min(r, v, b) < 0.02, `${m.name} : acier gris`); else assert.equal(m.color.getHex(), c, `${m.name} : peinture inchangée`);
  }
  assert.ok(vus.has('train-ith-peinture-jaune') && vus.has('train-ith-bit'), [...vus].join());
});

test('galerie : le treillis et les plaques de boulon sont gris, sans tache de rouille', async () => {
  const { calculeGalerie } = await import('../js/galerie.js'), d = calculeGalerie({ pas: 0.3, ancres: [], forage: null });
  const gris = (c, nom) => { for (let i = 0; i < c.length; i += 3) assert.ok(Math.abs(c[i] - c[i + 1]) < 1e-6 && Math.abs(c[i] - c[i + 2]) < 1e-6, `${nom} ${i / 3}`); return new Set(c).size; };
  assert.ok(gris(d.treillis.a.find(a => a[0] === 'color')[1], 'treillis') > 20, 'terni par endroits, pas uni');
  assert.ok(gris(d.couleurs, 'plaque') > 1);
});

test('scène : chaque modèle chargé et le train de tiges passent par là', () => {
  const s = lis('js/scene.js');
  assert.match(s, /remetANeuf\(g\.scene\);\s+this\.fusionnePrimitives\(g\);/);
  assert.match(s, /trainNeuf\(anim\.extra, withFinish\)/);
});
