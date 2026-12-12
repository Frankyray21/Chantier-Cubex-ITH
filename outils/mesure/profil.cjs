// profil.cjs <fichier.cpuprofile> [fonction…] : lit un profil gardé par demarrage.cjs.
// Sans nom de fonction : temps propre des 70 fonctions les plus coûteuses. Avec des noms : pour chacune, qui l'appelle
// et ce qu'elle appelle (temps inclus). Un nom s'écrit comme il s'affiche, par exemple « cubexDetaillee » ou
// « load vendor/KTX2Loader.js:241 » ; les fonctions de three (fichier minifié) portent aussi leur colonne.
//   node outils/mesure/profil.cjs /tmp/tab.cpuprofile
//   node outils/mesure/profil.cjs /tmp/tab.cpuprofile cubexDetaillee galerieGeneree
// Pour la seule phase « Chargement du chantier » (avant la préparation de l'affichage) : profil-phase.cjs.
const fs = require('fs');
const [f, ...noms] = process.argv.slice(2);
const profile = JSON.parse(fs.readFileSync(f, 'utf8'));
const noeuds = new Map(profile.nodes.map(n => [n.id, n])), propre = new Map();
for (let i = 0; i < profile.samples.length; i++) propre.set(profile.samples[i], (propre.get(profile.samples[i]) || 0) + (profile.timeDeltas[i] || 0));
const cle = n => `${n.callFrame.functionName || '(anonyme)'} ${n.callFrame.url.split('/').slice(-2).join('/').replace(/\?.*$/, '')}:${n.callFrame.lineNumber + 1}` + (/three\.module\.min/.test(n.callFrame.url) ? ':' + n.callFrame.columnNumber : '');
const inclus = new Map(), incl = id => { if (inclus.has(id)) return inclus.get(id); const n = noeuds.get(id); let s = propre.get(id) || 0; for (const e of n.children || []) s += incl(e); inclus.set(id, s); return s; };
incl(profile.nodes[0].id);
const parent = new Map(); for (const n of profile.nodes) for (const e of n.children || []) parent.set(e, n.id);
const ms = us => (us / 1000).toFixed(0).padStart(7);
if (!noms.length) {
  const parF = new Map(); for (const [id, us] of propre) { const k = cle(noeuds.get(id)); parF.set(k, (parF.get(k) || 0) + us); }
  console.log('temps propre :'); for (const [k, us] of [...parF].sort((a, b) => b[1] - a[1]).slice(0, 70)) console.log(`${ms(us)} ms  ${k}`);
}
for (const nom of noms) {
  const appeles = new Map(), appelants = new Map(); let tot = 0, self = 0;
  for (const n of profile.nodes) {
    if (!(cle(n).startsWith(nom + ' ') || cle(n) === nom)) continue;
    // n'ajoute pas un appel récursif déjà compté plus haut
    let rec = false; for (let p = parent.get(n.id); p !== undefined; p = parent.get(p)) if (cle(noeuds.get(p)) === cle(n)) { rec = true; break; }
    if (rec) continue;
    tot += inclus.get(n.id); self += propre.get(n.id) || 0;
    for (const e of n.children || []) { const k = cle(noeuds.get(e)); appeles.set(k, (appeles.get(k) || 0) + inclus.get(e)); }
    const p = parent.get(n.id); if (p !== undefined) { const k = cle(noeuds.get(p)); appelants.set(k, (appelants.get(k) || 0) + inclus.get(n.id)); }
  }
  console.log(`\n== ${nom} : ${ms(tot)} ms inclus, ${ms(self)} ms propre`);
  console.log('  appelé par : ' + [...appelants].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, us]) => `${k} ${(us / 1000).toFixed(0)}`).join(' ; '));
  for (const [k, us] of [...appeles].sort((a, b) => b[1] - a[1]).slice(0, 22)) console.log(`  ${ms(us)} ms  ${k}`);
}
