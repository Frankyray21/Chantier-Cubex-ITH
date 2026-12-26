// Essais des petites pièces de la scène (js/leviers_console.js, js/longe.js, js/lampes.js, js/cle.js, js/collerette.js) : node --test essais/leviers.test.mjs
// Une pièce qui flotte ne se voit pas dans le code : on mesure le contact.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./carte-import.mjs', import.meta.url);
const THREE = await import('../vendor/three.module.min.js');
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const triangles = o => { const T = [], v = () => V(); o.updateMatrixWorld(true); o.traverse(m => { if (!m.isMesh) return; const P = m.geometry.attributes.position, I = m.geometry.index, n = I ? I.count : P.count; for (let k = 0; k < n; k += 3) T.push(new THREE.Triangle(...[0, 1, 2].map(i => v().fromBufferAttribute(P, I ? I.getX(k + i) : k + i).applyMatrix4(m.matrixWorld)))); }); return T; };
const ecart = (p, T) => { const q = V(); let d = Infinity; for (const t of T) d = Math.min(d, t.closestPointToPoint(p, q).distanceTo(p)); return d; };

test('D07 : un vrai levier de la console bascule, et le boyau est couché sur la façade, ses deux bouts au sol', async () => {
  const { F04 } = await import('../js/p3d/models/cubex-mri-5200/general.js'), { leviersConsole, BASCULE } = await import('../js/leviers_console.js'), { SCENARIOS } = await import('../js/dangers.js');
  const con = new THREE.Group(); F04({ sub: () => new THREE.Group(), part: (ref, o) => { if (ref === '6' || ref === '7') { o.userData.partRef = ref; con.add(o); } } });
  const avant = new THREE.Box3().setFromObject(con), nb = triangles(con).length, { levier, boyau } = leviersConsole(con), ch = { levierHorsNeutre: levier, boucleBoyau: boyau };
  boyau.removeFromParent(); assert.equal(triangles(con).length, nb, 'le levier est détaché de la façade, pas ajouté'); assert.deepEqual(new THREE.Box3().setFromObject(con), avant, 'console inchangée tant que D07 n\'est pas jouée');
  const fixe = []; con.traverse(m => { if (m.isMesh && m.parent !== levier) fixe.push(m); }); const T = fixe.flatMap(m => triangles(m));
  const p7 = levier.parent; p7.add(boyau); assert.equal(boyau.visible, false); SCENARIOS.D07.applique(ch); assert.equal(boyau.visible, true); con.updateMatrixWorld(true);
  const penche = V(0, 1, 0).applyQuaternion(levier.quaternion).angleTo(V(0, 1, 0)) * 180 / Math.PI; assert.ok(penche >= 20 && penche <= 30 && Math.abs(levier.rotation.z - BASCULE) < 1e-9, `levier penché de ${penche.toFixed(0)}° (fiche D07 : 20 à 30°)`);
  assert.ok(Math.min(...triangles(levier).map(t => ecart(t.a, T))) < 0.01, 'le levier tient à la console');
  const tube = boyau.children.find(m => m.geometry.parameters?.path), c = tube.geometry.parameters.path, r = tube.geometry.parameters.radius, L = [...T, ...triangles(levier)]; let touche = 0, creve = 0;
  for (let i = 0; i <= 120; i++) { const d = ecart(tube.localToWorld(c.getPointAt(i / 120)), L) - r; if (d < 0.01) touche++; creve = Math.min(creve, d); }
  assert.ok(touche > 12, `boyau posé sur la console : ${touche} points au contact`); assert.ok(creve > -0.006, `le boyau traverse la console de ${(-creve * 100).toFixed(1)} cm`);
  for (const t of [0, 1]) { const y = tube.localToWorld(c.getPointAt(t)).y; assert.ok(Math.abs(y - r) < 0.05, `bout du boyau à ${y.toFixed(2)} m du sol`); }
});

test('longe : son crochet est dans l\'anneau dorsal du harnais, elle pend sans toucher le sol et suit le harnais', async () => {
  const { accrocheLonge } = await import('../js/longe.js'), { mergeGeometries } = await import('../vendor/BufferGeometryUtils.js');
  const boite = (l, h, p, x, y, z, tourne = 0) => new THREE.BoxGeometry(l, h, p).rotateY(tourne).translate(x, y, z), scene = new THREE.Scene(), mat = new THREE.MeshStandardMaterial();
  const piece = (parent, nom, geo) => { const m = new THREE.Mesh(geo, mat); m.name = nom; parent.add(m); return m; };
  // mêmes places que dans le lot de sécurité : anneau à 1,71 m contre le mur ; longe debout à côté, son grand crochet couché au sol
  const harnais = new THREE.Group(), longe = new THREE.Group(); scene.add(harnais, longe); harnais.position.set(1.5, 0.95, -2.58);
  const anneau = piece(harnais, 'SM_SEC_P09_Harnais_1_11', mergeGeometries([boite(0.074, 0.061, 0.038, 0.046, 0.7585, -0.126), boite(0.03, 0.06, 0.014, -0.03, 0.608, 0.13)]));
  piece(longe, 'SM_SEC_P09_Longe_1_1', mergeGeometries([boite(0.022, 0.092, 0.046, 1.751, 1.415, -2.308), boite(0.03, 0.009, 0.03, 1.9745, 0.0055, -2.8695), boite(0.02, 0.01, 0.19, 1.915, 0.0055, -2.772, -0.6)]));
  piece(longe, 'SM_SEC_P09_Longe_1_8', boite(0.081, 0.153, 0.051, 1.7475, 1.2735, -2.2975)); piece(longe, 'SM_SEC_P09_Longe_1_10', boite(0.026, 1.189, 0.013, 1.7475, 0.6025, -2.2975));
  const bas = accrocheLonge(harnais, longe); scene.updateMatrixWorld(true); const L = [...triangles(longe), ...triangles(bas)], pts = L.flatMap(t => [t.a, t.b, t.c]);
  const haut = pts.reduce((a, b) => (b.y > a.y ? b : a)); assert.ok(ecart(haut, triangles(anneau)) < 0.02, `crochet à ${(ecart(haut, triangles(anneau)) * 100).toFixed(1)} cm de l'anneau`);
  const y = Math.min(...pts.map(p => p.y)); assert.ok(y > 0.34 && y < 0.6, `bas de la longe à ${y.toFixed(2)} m : sur le dos (33 cm plus bas) elle ne touche pas le sol`);
  // le crochet du bout pend droit sous la sangle : plus haut que large
  const c = new THREE.Box3().setFromPoints(triangles(bas.children[0]).flatMap(t => [t.a, t.b, t.c])).getSize(V()); assert.ok(c.y > 0.15 && c.z < 0.05, 'le grand crochet est debout, à plat contre le mur');
  const avant = haut.clone(); harnais.position.x += 1; harnais.updateMatrixWorld(true); const apres = triangles(longe).flatMap(t => [t.a, t.b, t.c]).reduce((a, b) => (b.y > a.y ? b : a)); assert.ok(Math.abs(apres.x - avant.x - 1) < 0.08, 'la longe suit le harnais');
});

test('harnais au mur : il pend à plat, ses cuissardes tombent droit sous leur boucle (JC-G15) ; en D19, l\'aide le porte pour vrai, et il revient au mur', async () => {
  const fs = await import('node:fs'), { GLTFLoader } = await import('../vendor/GLTFLoader.js'), { MeshoptDecoder } = await import('../vendor/meshopt_decoder.mjs'), { Chantier } = await import('../js/scene.js'), { accrocheLonge, pendHarnais } = await import('../js/longe.js'), { SCENARIOS } = await import('../js/dangers.js');
  // le vrai modèle, sans ses images
  const image = ok => queueMicrotask(() => ok(new THREE.CompressedTexture([], 4, 4))), b = fs.readFileSync(new URL('../modeles/Lot_Securite_Complet.glb', import.meta.url));
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader({ parse: (_, ok) => image(ok), load: (_, ok) => image(ok) }).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '');
  const ch = Object.assign(Object.create(Chantier.prototype), { scene: new THREE.Scene(), acteurs: {}, pickables: [], trous: [], occultants: [], etatInitial: new Map(), posture() { } }); ch.fusionnePrimitives(g); ch.scene.add(g.scene);
  const h = ch.harnais = ch.place(ch.extrait(ch.noeud(g.scene, 'SM_SEC_P09_Harnais_1')), 150, -258, 95), longe = ch.place(ch.extrait(ch.noeud(g.scene, 'SM_SEC_P09_Longe_1')), 185, -258, 0);
  const { pendu, porte } = ch.formesHarnais = pendHarnais(h); ch.longeBas = accrocheLonge(h, longe); ch.acteur('harnais', h, 'Harnais'); ch.fusionneDecor();
  ch.aide = new THREE.Group(); ch.couvercleMonterie = new THREE.Group(); ch.trouMonterie = new THREE.Group(); ch.trouMonterie.position.set(0.55, 0, -1.9); ch.memorise();
  const vus = () => { const L = []; h.traverse(m => { let v = m.isMesh; for (let o = m; o; o = o.parent) v &&= o.visible; if (v) L.push(m); }); return L; }, sangle = () => triangles(vus().find(m => m.material.name === 'M_Harnais_Sangle'));
  assert.deepEqual([pendu.visible, porte.visible], [true, false]); const pts = sangle().flatMap(t => [t.a, t.b, t.c]), bas = pts.filter(p => p.y < 1.08), boite = new THREE.Box3().setFromPoints(bas), mur = Math.min(...pts.map(p => p.z));
  assert.ok(boite.min.y < 0.88 && boite.min.y > 0.8, `cuissardes jusqu'à ${boite.min.y.toFixed(2)} m du sol : une sangle de 56 cm, pliée en deux sous sa boucle (1,12 m)`); assert.ok(boite.max.z - mur < 0.13, `cuissardes à ${((boite.max.z - mur) * 100).toFixed(0)} cm du mur`);
  // chacune est une boucle fermée qui descend : à mi-hauteur, deux brins de sangle l'un devant l'autre, et un pli en bas
  for (const [x0, x1] of [[1.3, 1.45], [1.5, 1.7]]) { const S = bas.filter(p => p.x > x0 && p.x < x1), n = Math.min(...S.map(p => p.y)), z = S.filter(p => Math.abs(p.y - n - 0.09) < 0.02).map(p => p.z); assert.ok(n < 0.88 && Math.max(...z) - Math.min(...z) > 0.03, 'une cuissarde ouverte, qui pend'); }
  // D19 : porté, avec la forme du modèle, et rien du harnais du mur ne reste en l'air ; ensuite, il est revenu au mur
  SCENARIOS.D19.applique(ch); assert.deepEqual([pendu.visible, porte.visible], [false, true]); h.traverse(m => { if (m.isMesh && /Harnais/.test(m.name)) assert.ok([pendu, porte].includes(m.parent), `${m.name} : hors des deux formes`); });
  assert.equal(vus().filter(m => m.material.name === 'M_Harnais_Sangle').length, 1); ch.restaure(); assert.deepEqual([pendu.visible, porte.visible], [true, false]); assert.deepEqual(new THREE.Box3().setFromPoints(sangle().flatMap(t => [t.a, t.b, t.c])), new THREE.Box3().setFromPoints(pts));
});

test('lampes : l\'ampoule et le projecteur tiennent à la voûte', async () => {
  const { pendAmpoule, pendProjecteur } = await import('../js/lampes.js'), mat = new THREE.MeshStandardMaterial();
  const a = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), mat); a.position.set(9, 3.5, 0); const g = new THREE.Group(); pendAmpoule(g, a.position, mat);
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.34), mat); b.position.set(2.77, 4.16, 1.22); b.lookAt(1.21, 0, 0.6); const h = new THREE.Group(); pendProjecteur(h, b, mat);
  for (const [lampe, support] of [[a, g], [b, h]]) { const T = triangles(support), d = Math.min(...triangles(lampe).flatMap(t => [t.a, t.b, t.c].map(p => ecart(p, T)))); assert.ok(d < 0.02, `lampe à ${(d * 100).toFixed(1)} cm de son support`); assert.ok(new THREE.Box3().setFromObject(support).max.y > 4.81, 'le support monte jusque dans le roc de la voûte'); }
});

// ---------- clé du foreur (D20) et identification du trou descendant ----------
const { clePlate, cleAuRaccord, teteBasse } = await import('../js/cle.js');
const { colleretteTrou } = await import('../js/collerette.js');
const { SCENARIOS } = await import('../js/dangers.js');

test('D20 : le foreur a une clé dans les mains, posée sur un raccord ; elle part avec la partie, et suit la foreuse déplacée', () => {
  for (const tourne of [0, 0.7, Math.PI]) {
    const scene = new THREE.Scene(), suit = new THREE.Group(); suit.position.set(2, -1.046, 0.3); suit.rotation.y = tourne; scene.add(suit); scene.updateMatrixWorld(true);
    const foreur = new THREE.Group(), aide = new THREE.Group(), con = new THREE.Group(), mat = suit.localToWorld(new THREE.Vector3(6.25, 1.046, -0.38)), axe = suit.localToWorld(new THREE.Vector3(6.83, 1.046, -0.41));
    con.position.copy(suit.localToWorld(new THREE.Vector3(4.6, 1.046, 1.5))); scene.add(foreur, aide, con); scene.updateMatrixWorld(true);
    const cadenas = [new THREE.Group()], etiquettes = [new THREE.Group()], prises = [];
    const ch = { scene, suitChariot: suit, foreur, aide, console: con, mat, cadenas, etiquettes, pickables: [], nettoyages: [], animCubex: { axe: () => axe.clone() }, posture() { }, prise: o => o.position.clone(), tient: (o, g, d) => prises.push(o, g, d) };
    SCENARIOS.D20.applique(ch); scene.updateMatrixWorld(true);
    const cle = scene.getObjectByName('Cle_Plate'); assert.ok(cle && cle.visible); assert.deepEqual(ch.pickables, [cle]); assert.equal(cle.userData.acteur, 'foreur', 'la toucher, c\'est toucher le foreur');
    assert.equal(prises[0], foreur); const inv = cle.matrixWorld.clone().invert();
    for (const p of prises.slice(1)) { const l = p.clone().applyMatrix4(inv); assert.ok(l.x > 0.05 && l.x < 0.36 && Math.abs(l.z) < 1e-6 && Math.abs(l.y) < 0.02, 'chaque main est sur le manche'); }
    // le raccord garde sa place sous la clé, la foreuse tournée ou non ; sa main droite est la plus près
    assert.ok(suit.worldToLocal(cle.getWorldPosition(new THREE.Vector3())).distanceTo(new THREE.Vector3(6.9395, 2.366, -0.5285)) < 1e-9);
    assert.ok(prises[2].distanceTo(cle.position) < prises[1].distanceTo(cle.position));
    for (const f of ch.nettoyages) f(); assert.equal(scene.getObjectByName('Cle_Plate'), undefined); assert.equal(ch.pickables.length, 0);
  }
  // l'écrou (14 mm de rayon) entre dans l'ouverture
  const g = clePlate().geometry.attributes.position; for (let i = 0; i < g.count; i++) assert.ok(Math.hypot(g.getX(i), g.getZ(i)) > 0.0138);
  // tête en haut du mât (après « Sortir la tige ») : le gear box est hors de portée, D20 n'est pas tirée
  const fut = new THREE.Group(), ch = { animCubex: { anim: { corps: { fut } } } }; fut.position.y = 0.82; assert.equal(teteBasse(ch), true); fut.position.y = 2.58; assert.equal(teteBasse(ch), false); assert.equal(SCENARIOS.D20.possible(ch), false);   // tête basse : essais/dangers.test.mjs
});

test('trou descendant : le cône porte une identification, qui part avec lui (D16)', () => {
  const ctx = new Proxy({}, { get: (o, k) => k in o ? o[k] : () => { }, set: (o, k, v) => { o[k] = v; return true; } }), avant = globalThis.document;
  const textes = []; ctx.fillText = t => textes.push(t); globalThis.document = { ...avant, createElement: () => ({ getContext: () => ctx }) };
  const bande = colleretteTrou(); globalThis.document = avant;
  assert.deepEqual(textes.slice(0, 2), ['TROU', 'DESCENDANT']);
  const p = bande.geometry.attributes.position; bande.updateMatrixWorld(true);   // posée sur le cône : jamais dedans, à moins d'un demi-centimètre
  for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(bande.matrixWorld), r = 0.122 - (v.y - 0.02) * 0.225, d = Math.hypot(v.x, v.z) - r; assert.ok(d > -1e-6 && d < 0.005); }
  const scene = new THREE.Scene(), cone = new THREE.Group(); cone.add(bande); scene.add(cone); const ch = { scene, acteurs: { cone: { objet: cone } }, pickables: [], nettoyages: [] };
  SCENARIOS.D16.applique(ch); let v = true; for (let o = bande; o; o = o.parent) v &&= o.visible; assert.equal(v, false);
});
