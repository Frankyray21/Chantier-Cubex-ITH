// Essais : la liste hors ligne ne contient que ce que le jeu charge (outils/manifeste-hors-ligne.mjs, android/app/build.gradle).
//  1) les modèles laissés en archive sont encore dans le dépôt, et aucun code ne les nomme ;
//  2) l'appli Android les laisse de côté elle aussi (sinon « Valider » et l'APK ne parlent plus des mêmes fichiers) ;
//  3) tous les autres modèles sont nommés par le jeu : un modèle oublié ferait télécharger des octets pour rien.
//   node --test essais/manifeste.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), lis = f => fs.readFileSync(path.join(RACINE, f), 'utf8');
const noms = t => [...t.matchAll(/'([^']+)'/g)].map(m => m[1]);
const ARCHIVES = noms(lis('outils/manifeste-hors-ligne.mjs').match(/const ARCHIVES = \[([^\]]*)\]/)[1]);
// tout ce que le jeu peut nommer : la page, le code, les données (les noms sont parfois composés : « Cubex_ » + nom + « .glb »)
const textes = ['index.html', ...['js', 'donnees'].flatMap(d => fs.readdirSync(path.join(RACINE, d), { recursive: true }).map(f => d + '/' + f)).filter(f => /\.(js|mjs|json)$/.test(f))].map(lis).join('\n');
const cite = f => textes.includes(path.basename(f).replace(/\.glb$/, ''));

test('modèles en archive : gardés dans le dépôt, nommés nulle part dans le jeu', () => {
  assert.ok(ARCHIVES.length > 0);
  for (const f of ARCHIVES) { assert.ok(fs.existsSync(path.join(RACINE, f)), f + ' absent du dépôt'); assert.ok(!cite(f), f + ' est chargé par le jeu : le remettre dans la liste hors ligne'); }
});

test('appli Android : les mêmes modèles laissés de côté', () => {
  const m = lis('android/app/build.gradle').match(/\n\s*exclude ([^\n]*modeles\/[^\n]*)/);
  assert.ok(m, 'copieSite n\'exclut rien'); assert.deepEqual(noms(m[1]).sort(), [...ARCHIVES].sort());
});

test('tous les autres modèles servent', () => {
  for (const f of fs.readdirSync(path.join(RACINE, 'modeles')).map(n => 'modeles/' + n)) if (!ARCHIVES.includes(f)) assert.ok(cite(f), f + ' n\'est nommé nulle part : à mettre en archive ou à retirer');
});
