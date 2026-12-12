// Carte d'import pour les essais : le code de pieces-3d (js/p3d) importe « three » par son nom, que la page résout
// par sa carte d'import (index.html). Sous node, ce crochet de résolution fait la même chose.
//   import { register } from 'node:module'; register('./carte-import.mjs', import.meta.url);
const carte = {
  three: new URL('../vendor/three.module.min.js', import.meta.url).href,
  'three/examples/jsm/utils/BufferGeometryUtils.js': new URL('../vendor/BufferGeometryUtils.js', import.meta.url).href,
};
export async function resolve(nom, contexte, suite) {
  if (carte[nom]) return { url: carte[nom], shortCircuit: true };
  return suite(nom, contexte);
}
