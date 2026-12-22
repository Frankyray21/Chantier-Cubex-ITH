// decoupe.js : sortir d'un maillage quelques-uns de ses triangles, pour les faire bouger à part (levier de la console, crochet
// de la longe). Sommets resserrés, attributs recopiés tels quels (usure, occlusion, uv) ; seules les positions et les normales
// passent en flottants, parce qu'elles vont changer de repère.
import * as THREE from '../vendor/three.module.min.js';

/** Géométrie des triangles que garde(a, b, c) retient (numéros des trois sommets), et la liste des autres : { geo, reste }. */
export function sousGeometrie(g, garde) {
  const P = g.attributes.position, N = g.index ? g.index.count : P.count, ix = k => (g.index ? g.index.getX(k) : k), pris = [], reste = [];
  for (let k = 0; k + 2 < N; k += 3) { const t = [ix(k), ix(k + 1), ix(k + 2)]; (garde(...t) ? pris : reste).push(...t); }
  const num = [...new Set(pris)], rang = new Map(num.map((x, i) => [x, i])), geo = new THREE.BufferGeometry();
  for (const [nom, a] of Object.entries(g.attributes)) {
    const flottant = nom === 'position' || nom === 'normal', b = new THREE.BufferAttribute(new (flottant ? Float32Array : a.array.constructor)(num.length * a.itemSize), a.itemSize, !flottant && a.normalized);
    num.forEach((x, i) => { for (let q = 0; q < a.itemSize; q++) b.setComponent(i, q, a.getComponent(x, q)); }); geo.setAttribute(nom, b);
  }
  geo.setIndex(pris.map(x => rang.get(x))); return { geo, reste };
}
