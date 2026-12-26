// Essais : les places d'origine du chantier (js/scene.js), mesurées sur les vrais modèles.
//  1) R-55 et surcompresseur à 7 m au moins de la foreuse ; ruban à 3 m au moins du R-55, du coffre et des barils, même quand
//     l'erreur D01 l'avance à 1 m du R-55 ; on passe à pied entre le coffre et le R-55 ; les boyaux partent des machines ;
//  2) de la place de départ, derrière le ruban, on voit la foreuse entre les deux compresseurs ;
//  3) « Aménager » mesure et dit ces 7 m ; un chantier gardé avant le changement de places reste utilisable.
//   node --test essais/places.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';

register('./carte-import.mjs', import.meta.url);
const THREE = await import('../vendor/three.module.min.js');
const { Amenagement, ecartForeuse, metres } = await import('../js/amenagement.js');
const { Solide } = await import('../js/solides.js');
const lit = f => fs.readFileSync(new URL('../' + f, import.meta.url)), scene = lit('js/scene.js').toString();

// boîte d'un modèle d'après les bornes écrites dans son en-tête (les positions sont comprimées : pas besoin de les lire)
function boiteModele(nom) {
  const b = lit('modeles/' + nom), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()), B = new THREE.Box3(), N = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
  const va = (i, M) => {
    const n = j.nodes[i], m = new THREE.Matrix4(); if (n.matrix) m.fromArray(n.matrix); else m.compose(new THREE.Vector3(...(n.translation || [0, 0, 0])), new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(n.scale || [1, 1, 1])));
    m.premultiply(M);
    if (n.mesh != null) for (const p of j.meshes[n.mesh].primitives) { const a = j.accessors[p.attributes.POSITION], k = a.normalized ? 1 / N[a.componentType] : 1; B.union(new THREE.Box3(new THREE.Vector3(...a.min).multiplyScalar(k), new THREE.Vector3(...a.max).multiplyScalar(k)).applyMatrix4(m)); }
    for (const c of n.children || []) va(c, m);
  };
  for (const i of j.scenes[j.scene || 0].nodes) va(i, new THREE.Matrix4()); return B;
}
const nombre = re => { const m = re.exec(scene); assert.ok(m, `introuvable dans js/scene.js : ${re}`); return m.slice(1).map(Number); };
const pose = (nom, X, Y) => boiteModele(nom).translate(new THREE.Vector3(X / 100, 0, Y / 100));

test('places d\'origine : les compresseurs à 7 m de la foreuse, le ruban à 3 m du R-55, du coffre et des barils, le passage à pied gardé', () => {
  const [cx] = nombre(/this\.cubexDetaillee\(([\d.]+), -40, 0\)/); assert.equal(cx, 421.48, 'foreuse déplacée : remesurer son avant');
  const foreuse = 7.35;   // boucle de boyau du mât, la pièce la plus avancée (carrosserie : 7,08), mesurée dans la scène
  const r55 = pose('r55.glb', ...nombre(/this\.pose\('r55\.glb', (\d+), (-?\d+), 0\)/)), sur = pose('surcompresseur_r55_booster.glb', ...nombre(/this\.pose\('surcompresseur_r55_booster\.glb', (\d+), (-?\d+), 0\)/));
  for (const [nom, b] of [['R-55', r55], ['surcompresseur', sur]]) assert.ok(b.min.x - foreuse >= 7, `${nom} à ${(b.min.x - foreuse).toFixed(2)} m de la foreuse`);
  const [ruban] = nombre(/bar\.position\.copy\(U\((\d+), 0, 0\)\)/).map(X => X / 100 - 0.03); assert.ok(ruban - r55.max.x >= 3, `ruban à ${(ruban - r55.max.x).toFixed(2)} m du R-55`);
  const [KX, KY] = nombre(/this\.coffreITH = pose\(cof, (\d+), (\d+), 180\)/), k = boiteModele('coffre_ith.glb'), coffre = { max: KX / 100 - k.min.x, min: KX / 100 - k.max.x }, [barils] = nombre(/pose\(paletteBarils\(\), (\d+),/).map(X => X / 100 + 0.65);
  for (const [nom, x] of [['coffre', coffre.max], ['barils', barils]]) assert.ok(r55.max.x + 1 - x >= 3, `${nom} à ${(r55.max.x + 1 - x).toFixed(2)} m du ruban avancé par D01`);
  assert.ok(r55.min.x - coffre.max > 0.8, `${(r55.min.x - coffre.max).toFixed(2)} m pour passer entre le coffre et le R-55`); assert.ok(coffre.min > barils && KY > 0);
  // le visiteur commence à l'entrée, devant le ruban ; les boyaux au sol arrivent aux compresseurs
  const [depart] = nombre(/export const DEPART = \[([\d.]+),/); assert.ok(depart > ruban + 2 && depart < 36);
  const L = Object.fromEntries(JSON.parse(lit('donnees/boyaux_sol.json')).lignes.map(l => [l.id, l.pts])), touche = (l, b) => [l[0], l.at(-1)].some(p => b.clone().expandByScalar(0.35).containsPoint(new THREE.Vector3(...p)));
  assert.ok(touche(L.bp, r55) && touche(L.bp, sur), 'basse pression : du R-55 au surcompresseur'); assert.ok(touche(L.hp, sur), 'haute pression : part du surcompresseur');
});

test('vue de départ : de l\'entrée, derrière le ruban, on voit la foreuse entre les deux compresseurs', async () => {
  globalThis.self ??= globalThis;   // le lecteur de modèles le demande pour les images (elles ne servent pas ici)
  const { GLTFLoader } = await import('../vendor/GLTFLoader.js'), { MeshoptDecoder } = await import('../vendor/meshopt_decoder.mjs'), { hauteurSol } = await import('../js/sol.js'), T = [];
  for (const nom of ['r55.glb', 'surcompresseur_r55_booster.glb']) {   // les vrais triangles, à leur place, sans les images
    const [X, Y] = nombre(new RegExp(`this\\.pose\\('${nom.replace('.', '\\.')}', (\\d+), (-?\\d+), 0\\)`)), b = lit('modeles/' + nom), image = ok => queueMicrotask(() => ok(new THREE.CompressedTexture([], 4, 4)));
    const g = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader({ parse: (_, ok) => image(ok), load: (_, ok) => image(ok) }).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')).scene;
    g.position.set(X / 100, 0, Y / 100); g.updateMatrixWorld(true);
    g.traverse(m => { if (!m.isMesh) return; const p = m.geometry.attributes.position, ix = m.geometry.index, v = i => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld); for (let i = 0; i + 2 < (ix ? ix.count : p.count); i += 3) T.push([v(i), v(i + 1), v(i + 2)]); });
  }
  const m = /export const DEPART = \[([\d.]+), (-?[\d.]+), Math\.PI \/ 2\]/.exec(scene); assert.ok(m, 'départ tourné vers le front de taille'); const [x, z] = [+m[1], +m[2]];
  // le mât et l'avant de la foreuse, vus de l'œil (1,65 m) : part des regards qu'aucun compresseur n'arrête
  const but = []; for (let y = 0.7; y < 3.35; y += 0.15) for (const dz of [-0.25, 0, 0.25]) but.push(new THREE.Vector3(6.25, y, -0.38 + dz)); for (let y = 0.5; y < 1.6; y += 0.2) for (let c = -1.1; c < 0.4; c += 0.25) but.push(new THREE.Vector3(7, y, c));
  const vus = (x, z) => { const oeil = new THREE.Vector3(x, 1.65 + hauteurSol(x, z), z), rayon = new THREE.Ray(), h = new THREE.Vector3(); return but.filter(p => { rayon.set(oeil, p.clone().sub(oeil).normalize()); return !T.some(([a, b, c]) => rayon.intersectTriangle(a, b, c, false, h)); }).length / but.length; };
  const part = vus(x, z); assert.ok(part > 0.6, `${(part * 100).toFixed(0)} % des regards vers la foreuse passent (27 % au milieu de la galerie, derrière le R-55)`);
});

// ---------- « Aménager » ----------
const machine = (type, x0, x1, z0, z1, plus = {}) => {   // enveloppe d'équipement (sa place = l'origine) autour d'une carrosserie
  const r = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 1.8, z1 - z0)); m.position.set((x0 + x1) / 2, 0.9, (z0 + z1) / 2); r.add(m);
  return { id: type, type, racine: r, ajoute: false, origine: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, solide: new Solide().calcule(r), ...plus };
};
function chantier() {
  const L = [machine('cubex', 1.13, 7.08, -1.29, 0.49), machine('r55', 17.5, 21.53, -0.37, 1.57), machine('surcompresseur', 14.44, 18.38, -2.53, -0.39), machine('barricade', 24.62, 24.69, -2.48, 2.48), machine('bidon', 18.75, 19.05, -2.42, -2.22), machine('chevalet', 7.6, 8.5, 1.5, 2.1)];
  const aide = new THREE.Group(); aide.position.set(12.15, 0, 0); L.push({ id: 'aide', type: 'aide', travailleur: true, racine: aide, ajoute: false, origine: { p: aide.position.clone(), q: aide.quaternion.clone() } });
  const s = new THREE.Scene(), dits = [], pose = (x0, x1, z0, z1) => { const o = machine('', x0, x1, z0, z1).racine; s.add(o); return o; }; for (const e of L) s.add(e.racine);
  const ch = { scene: s, equipements: L, aide, posture() { }, solides: [], cubex: L[0].racine, mat: new THREE.Vector3(6.25, 0, -0.38), depart: [27.5, 0.4], conteneurRouge: pose(11.98, 13.62, 1.57, 2.63), paletteBarils: pose(13.75, 15.05, 1.32, 2.62), coffreITH: pose(15.23, 16.56, 1.6, 2.64) };
  s.updateMatrixWorld(true);
  const am = Object.assign(Object.create(Amenagement.prototype), { ch, panneau: {}, flottant: {}, modeles: new Map(), choisit() { }, majCatalogue() { }, majZones() { }, majOmbres() { }, toast: t => dits.push(t) });
  return { am, ch, dits, e: id => L.find(e => e.id === id), dit: () => dits.pop() ?? null };
}

test('« Aménager » : la distance d\'un compresseur à la foreuse est mesurée et dite, avec la règle des 7 m', () => {
  assert.equal(metres(6.97, 7), 'moins de 7', '6,97 m ne se lit pas « 7,0 m »'); assert.equal(metres(1.48), 'moins de 1,5'); assert.equal(metres(2.96, 3), 'moins de 3'); assert.equal(metres(6.4, 7), '6,4');
  const { am, ch, e, dit } = chantier(), r55 = e('r55'), sur = e('surcompresseur'), cubex = e('cubex');
  assert.ok(Math.abs(ecartForeuse(ch, sur.racine) - 7.36) < 1e-3, 'd\'un bord à l\'autre'); assert.ok(Math.abs(ecartForeuse(ch, r55.racine) - 10.42) < 1e-3);
  am.distances(sur); assert.match(dit(), /^Surcompresseur R-55 Booster à 7,4 m de la foreuse : c'est correct\. Il faut au moins 7 m \(Standard de positionnement des équipements\)\.$/);
  am.distances(sur, false); assert.equal(dit(), null, 'à l\'ajout, rien si la place est bonne');
  sur.racine.position.x = -0.4; am.distances(sur, false); assert.match(dit(), /^Surcompresseur R-55 Booster à moins de 7 m de la foreuse : trop près\. Il faut au moins 7 m entre les deux \(Standard/);
  r55.racine.position.x = -5; am.distances(r55); assert.match(dit(), /^Compresseur R-55 à 5,4 m de la foreuse : trop près\. .*\(PRO-OP-ITH-007, point 6\)\.$/);
  // la foreuse avancée vers eux : le plus proche est nommé ; une personne trop près du mât passe avant
  sur.racine.position.x = r55.racine.position.x = 0; am.distances(cubex); assert.equal(dit(), null); cubex.racine.position.x = 2; am.distances(cubex); assert.match(dit(), /^Surcompresseur R-55 Booster à 5,4 m/);
  cubex.racine.position.x = -3; am.distances(cubex); assert.equal(dit(), null); r55.racine.rotation.y = Math.PI / 2; assert.ok(ecartForeuse(ch, r55.racine) >= 0, 'machine tournée');
  r55.racine.rotation.y = 0; r55.racine.position.x = -15; assert.equal(ecartForeuse(ch, r55.racine), 0, 'posé dans la foreuse'); sur.racine.visible = false; am.distances(sur); assert.equal(dit(), null, 'rangé');
});

test('chantier gardé avant le changement de places : les compresseurs et le ruban prennent leur nouvelle place, le reste garde la sienne sans machine dessus', async () => {
  globalThis.document ??= {}; globalThis.document.body ??= { classList: { add() { }, remove() { } } };
  const garde = new Map(), CLE = 'chantierCubex.amenagement.v1', q = [0, 0, 0, 1]; globalThis.localStorage = { getItem: k => garde.get(k) ?? null, setItem: (k, v) => garde.set(k, v) };
  const modele = () => { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(4, 1.5, 1.4), new THREE.MeshStandardMaterial({ name: 'm' })); m.position.y = 0.75; g.add(m); return { scene: g }; };
  const ancien = { e: { cubex: { p: [0, 0, 0], q, v: true }, r55: { p: [1, 0, 0], q, v: true }, surcompresseur: { p: [0, 0, 0], q, v: false }, barricade: { p: [2, 0, 0], q, v: true }, chevalet: { p: [2, 0, 0], q, v: true }, aide: { p: [13, 0, 2], q, v: true } }, a: [{ type: 'rodbot', p: [19.5, 0, 0.4], q, v: true }] };
  try {
    garde.set(CLE, JSON.stringify(ancien)); const C = chantier(), { am, ch, e } = C; ch.charge = async () => modele(); ch.etatInitial = new Map(); await am.restaure();
    for (const id of ['r55', 'surcompresseur', 'barricade']) assert.equal(e(id).racine.position.x, 0, id + ' à sa place d\'origine'); assert.equal(e('surcompresseur').racine.visible, false, 'rangé, il le reste');
    assert.equal(e('chevalet').racine.position.x, 2, 'le chevalet reste où il a été mis'); const a = e('aide').racine.position; assert.ok(a.x < 11.9 && a.z === 2, `l'aide n'est pas dans le conteneur (x ${a.x})`);
    const b = new THREE.Box3().setFromObject(ch.equipements.at(-1).racine.children[0]), R = new THREE.Box3().setFromObject(e('r55').racine); assert.ok(!b.intersectsBox(R), 'le RodBot n\'est pas dans le R-55'); assert.ok(b.max.x < 24.7 || b.min.x > 28, `ni dans le ruban, ni sur le visiteur (x ${b.min.x.toFixed(2)})`);
    const dits = () => C.dits.filter(t => /^Le chantier d'origine a changé/.test(t)).length; am.ouvre(); am.ferme(); am.ouvre(); assert.equal(dits(), 1, 'dit au prochain « Aménager », une seule fois');
    // gardé de nouveau : le démarrage suivant ne touche plus à rien
    e('r55').racine.position.x = -5; am.fin(); const g2 = garde.get(CLE), D = chantier(); assert.equal(JSON.parse(g2).places, 82); D.ch.charge = async () => modele(); D.ch.etatInitial = new Map(); await D.am.restaure();
    assert.equal(D.e('r55').racine.position.x, -5, 'déplacé depuis : il y reste'); assert.deepEqual(JSON.parse(garde.get(CLE)), JSON.parse(g2)); D.am.ouvre(); assert.ok(!D.dits.some(t => /chantier d'origine a changé/.test(t)));
  } finally { delete globalThis.localStorage; }
});
