// Essais des petites pièces de la scène (js/leviers_console.js, js/longe.js, js/lampes.js) : node --test essais/leviers.test.mjs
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

test('lampes : l\'ampoule et le projecteur tiennent à la voûte', async () => {
  const { pendAmpoule, pendProjecteur } = await import('../js/lampes.js'), mat = new THREE.MeshStandardMaterial();
  const a = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), mat); a.position.set(9, 3.5, 0); const g = new THREE.Group(); pendAmpoule(g, a.position, mat);
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.34), mat); b.position.set(2.77, 4.16, 1.22); b.lookAt(1.21, 0, 0.6); const h = new THREE.Group(); pendProjecteur(h, b, mat);
  for (const [lampe, support] of [[a, g], [b, h]]) { const T = triangles(support), d = Math.min(...triangles(lampe).flatMap(t => [t.a, t.b, t.c].map(p => ecart(p, T)))); assert.ok(d < 0.02, `lampe à ${(d * 100).toFixed(1)} cm de son support`); assert.ok(new THREE.Box3().setFromObject(support).max.y > 4.81, 'le support monte jusque dans le roc de la voûte'); }
});
