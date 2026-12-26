// Essais de la ceinture de travail (serreCeinture, js/scene.js), sur le vrai personnage : elle est serrée sur la combinaison,
// tout autour de la taille, et le tissu ne passe pas au travers.
//   node --test essais/ceinture.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';
register('./carte-import.mjs', import.meta.url); globalThis.self ??= globalThis;
const THREE = await import('../vendor/three.module.min.js'), { GLTFLoader } = await import('../vendor/GLTFLoader.js'), { MeshoptDecoder } = await import('../vendor/meshopt_decoder.mjs'), { Chantier } = await import('../js/scene.js');

test('ceinture de l\'aide-foreur : serrée sur la combinaison, pas en anneau autour du corps', async () => {
  const image = ok => queueMicrotask(() => ok(new THREE.CompressedTexture([], 4, 4))), b = fs.readFileSync(new URL('../modeles/T1_Travailleur.glb', import.meta.url));
  const lit = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader({ parse: (_, ok) => image(ok), load: (_, ok) => image(ok) }).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '');
  const ch = Object.assign(Object.create(Chantier.prototype), { scene: new THREE.Scene(), mobile: true, charge: lit, lampeTravailleur() { } }), o = await ch.travailleur('Aide_foreur', true), P = {}; o.traverse(m => { if (m.isSkinnedMesh) P[m.name] = m; });
  const v = () => new THREE.Vector3(), points = m => Array.from({ length: m.geometry.attributes.position.count }, (_, i) => m.getVertexPosition(i, v()).applyMatrix4(m.matrixWorld)), brut = (await lit()).scene, sangle0 = brut.getObjectByName('Ceinture_1').geometry.attributes.position;
  // à chaque angle, de l'axe de la taille vers le dehors : le tissu le plus sorti à la hauteur de la sangle, puis le dedans et le dehors de la sangle
  const jeux = nom => {
    ch.posture(o, nom); o.updateMatrixWorld(true); const S = points(P.Ceinture_1), T = points(P.Couvre_tout), ix = P.Couvre_tout.geometry.index, B = new THREE.Box3().setFromPoints(S), c = B.getCenter(v()), R = new THREE.Ray(), h = v(), tri = [], L = []; B.expandByScalar(0.1);
    for (let i = 0; i < ix.count; i += 3) { const t = [0, 1, 2].map(k => T[ix.getX(i + k)]); if (t.some(p => B.containsPoint(p))) tri.push(t); }
    for (let a = 0; a < 360; a += 10) { const d = v().set(Math.sin(a * Math.PI / 180), 0, Math.cos(a * Math.PI / 180)), pres = S.filter(p => { const q = p.clone().sub(c).setY(0); return q.angleTo(d) < 0.06; }), r = pres.map(p => Math.hypot(p.x - c.x, p.z - c.z)), y = pres.reduce((s, p) => s + p.y, 0) / pres.length; let tissu = 0;
      R.origin.set(c.x, y, c.z); R.direction.copy(d); for (const t of tri) if (R.intersectTriangle(t[0], t[1], t[2], false, h)) { const e = h.distanceTo(R.origin); if (e < 0.26) tissu = Math.max(tissu, e); }
      L.push([Math.min(...r) - tissu, Math.max(...r) - tissu]); }
    return { jeu: L.map(x => x[0]).sort((a, b) => a - b), dehors: Math.min(...L.map(x => x[1])) };
  };
  for (const nom of ['porte', 'mains', 'pousse']) { const { jeu, dehors } = jeux(nom), milieu = jeu[18];
    assert.ok(milieu < 0.02, `${nom} : la moitié de la ceinture est à plus de ${(milieu * 100).toFixed(1)} cm du corps`); assert.ok(dehors > -0.001, `${nom} : le tissu passe au travers de la ceinture (${(dehors * 100).toFixed(1)} cm)`); }
  // la boucle et les passants suivent la sangle : même recul au même endroit
  const boucle = P.Ceinture_2.geometry.attributes.position, boucle0 = brut.getObjectByName('Ceinture_2').geometry.attributes.position; assert.equal(boucle.count, boucle0.count); assert.equal(P.Ceinture_1.geometry.attributes.position.count, sangle0.count);
  let avant = 0, avant0 = 0; for (let i = 0; i < boucle.count; i++) { avant = Math.max(avant, boucle.getZ(i)); avant0 = Math.max(avant0, boucle0.getZ(i)); assert.equal(boucle.getY(i), boucle0.getY(i)); }
  const devant = p => { let z = 0; for (let i = 0; i < p.count; i++) z = Math.max(z, p.getZ(i)); return z; }; assert.ok(Math.abs((avant0 - avant) - (devant(sangle0) - devant(P.Ceinture_1.geometry.attributes.position))) < 0.004, 'la boucle reste sur la sangle');
});
