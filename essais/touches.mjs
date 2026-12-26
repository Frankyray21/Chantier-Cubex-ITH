// Une consigne [ce qu'il faut faire, précision] passée dans la vraie console (js/console.js), à la souris puis au doigt : les
// touches nommées existent dans le mode demandé, et au doigt aucune touche du clavier n'y reste. (Aide des essais.)
import assert from 'node:assert/strict';
import { ConsoleIP67 } from '../js/console.js';
import { TOUCHES12, inscription } from '../js/console-echelle.js';

const { consigne, nomme } = ConsoleIP67.prototype;
export function touchesJustes([a, b]) {
  const mode = /Mode SET-UP/.test(a) ? 'miseEnPlace' : 'forage', ecrites = TOUCHES12[mode].flatMap((_, i) => [0, 1].map(r => inscription(mode, i, r)));
  for (const tactile of [false, true]) for (const t of consigne.call({ tactile, nomme }, a, b)) {
    for (const [, nom] of t.matchAll(/touche «\s([^»]+?)\s»/g)) assert.ok(ecrites.includes(nom), `« ${nom} » n'existe pas en mode ${mode} : ${t}`);
    if (tactile) assert.doesNotMatch(t, /Maj\+|Espace|au clavier|touche [A-Z0-9]\b|[(,] ?(?:ou )?[A-Z0-9↑↓]\)/, `touche du clavier au doigt : ${t}`);
  }
  return [a, b];
}
