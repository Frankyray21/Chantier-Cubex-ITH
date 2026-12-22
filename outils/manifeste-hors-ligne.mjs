// manifeste-hors-ligne.mjs (v60) : liste de tous les fichiers servis du jeu (sauf la version Unreal), avec taille et
// empreinte SHA-256, dans hors-ligne.json. Le service worker (sw.js) télécharge cette liste pour le jeu hors ligne et la
// page la sert à « Valider » (chaque fichier en cache est relu et son empreinte comparée).
// Usage : node outils/manifeste-hors-ligne.mjs            → écrit hors-ligne.json et l'empreinte dans sw.js
//         node outils/manifeste-hors-ligne.mjs --verifier → échoue si hors-ligne.json ou sw.js ne sont pas à jour
// À relancer avant chaque publication (tout fichier ajouté, changé ou retiré change l'empreinte).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// mêmes dossiers que l'appli Android (android/app/build.gradle, tâche copieSite)
const DOSSIERS = ['js', 'modeles', 'textures', 'decals', 'donnees', 'vendor'];
const FICHIERS = ['index.html'];
// modèles que le jeu n'affiche plus (archive/LISEZMOI.md) : ils restent dans le dépôt, mais personne n'a à les télécharger.
// Même liste dans android/app/build.gradle (copieSite). Un modèle remis en scène doit sortir des deux listes.
const ARCHIVES = ['modeles/SM_Marteau_4po.glb', 'modeles/SM_Tige_5_1_2po_5pi_Noire.glb', 'modeles/SM_Tige_5pi_Noire.glb', 'modeles/galerie_hd.glb'];

function parcourt(d, l) {
  for (const n of fs.readdirSync(path.join(RACINE, d)).sort()) {
    if (n.startsWith('.')) continue;
    const r = d + '/' + n, s = fs.statSync(path.join(RACINE, r));
    if (s.isDirectory()) parcourt(r, l); else if (!ARCHIVES.includes(r)) l.push(r);
  }
}
const liste = [...FICHIERS];
for (const d of DOSSIERS) parcourt(d, liste);
const version = +(fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8').match(/Version (\d+)/) || [])[1];
const fichiers = liste.map(f => {
  const b = fs.readFileSync(path.join(RACINE, f));
  return { f, o: b.length, h: crypto.createHash('sha256').update(b).digest('hex').slice(0, 24) };
});
const total = fichiers.reduce((s, x) => s + x.o, 0);
const empreinte = crypto.createHash('sha256').update(fichiers.map(x => x.f + ':' + x.h).join('\n')).digest('hex').slice(0, 16);
const manifeste = { version, empreinte, octets: total, nombre: fichiers.length, fichiers };
const texte = JSON.stringify(manifeste, null, 0).replace(/\},\{/g, '},\n{') + '\n';
const swChemin = path.join(RACINE, 'sw.js'), sw = fs.readFileSync(swChemin, 'utf8');
const swNeuf = sw.replace(/const EMPREINTE = '[^']*';/, `const EMPREINTE = '${version}-${empreinte}';`);
if (process.argv.includes('--verifier')) {
  const actuel = fs.existsSync(path.join(RACINE, 'hors-ligne.json')) ? fs.readFileSync(path.join(RACINE, 'hors-ligne.json'), 'utf8') : '';
  if (actuel !== texte || sw !== swNeuf) { console.error('hors-ligne.json ou sw.js pas à jour : lancer node outils/manifeste-hors-ligne.mjs'); process.exit(1); }
  console.log(`hors-ligne.json à jour : version ${version}, ${fichiers.length} fichiers, ${(total / 1e6).toFixed(1)} Mo`);
} else {
  fs.writeFileSync(path.join(RACINE, 'hors-ligne.json'), texte);
  fs.writeFileSync(swChemin, swNeuf);
  console.log(`hors-ligne.json : version ${version}, ${fichiers.length} fichiers, ${(total / 1e6).toFixed(1)} Mo, empreinte ${empreinte}`);
}
