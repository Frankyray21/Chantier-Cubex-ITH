// profil-phase.cjs <fichier.cpuprofile> [n=45] : comme profil.cjs, mais pour la seule phase « Chargement du chantier »,
// c'est-à-dire avant le premier échantillon pris sous prepareAffichage : temps propre, puis temps inclus par fonction.
//   node outils/mesure/profil-phase.cjs /tmp/tab.cpuprofile 60
const fs = require('fs');
const [f, nTxt] = process.argv.slice(2), N = +(nTxt || 45);
const profile = JSON.parse(fs.readFileSync(f, 'utf8'));
const noeuds = new Map(profile.nodes.map(n => [n.id, n]));
const parent = new Map(); for (const n of profile.nodes) for (const e of n.children || []) parent.set(e, n.id);
const cle = n => `${n.callFrame.functionName || '(anonyme)'} ${n.callFrame.url.split('/').slice(-2).join('/').replace(/\?.*$/, '')}:${n.callFrame.lineNumber + 1}` + (/three\.module\.min/.test(n.callFrame.url) ? ':' + n.callFrame.columnNumber : '');
const sous = new Map(), estSous = id => { if (sous.has(id)) return sous.get(id); let r = false; for (let p = id; p !== undefined; p = parent.get(p)) if (noeuds.get(p).callFrame.functionName === 'prepareAffichage') { r = true; break; } sous.set(id, r); return r; };
let fin = profile.samples.length; for (let i = 0; i < profile.samples.length; i++) if (estSous(profile.samples[i])) { fin = i; break; }
const propre = new Map(), inclus = new Map(); let t = 0, tot = 0;
for (let i = 0; i < fin; i++) {
  const d = profile.timeDeltas[i] || 0; tot += d;
  const id = profile.samples[i], k = cle(noeuds.get(id)); propre.set(k, (propre.get(k) || 0) + d);
  const vus = new Set(); for (let p = id; p !== undefined; p = parent.get(p)) { const kk = cle(noeuds.get(p)); if (vus.has(kk)) continue; vus.add(kk); inclus.set(kk, (inclus.get(kk) || 0) + d); }
}
const ms = us => (us / 1000).toFixed(0).padStart(7);
console.log(`phase de chargement : ${(tot / 1e6).toFixed(1)} s échantillonnées (${fin} échantillons sur ${profile.samples.length})`);
console.log('temps propre :'); for (const [k, us] of [...propre].sort((a, b) => b[1] - a[1]).slice(0, N)) console.log(`${ms(us)} ms  ${k}`);
console.log('temps inclus :'); for (const [k, us] of [...inclus].sort((a, b) => b[1] - a[1]).filter(([k]) => !/^\((root|program|idle|garbage)/.test(k)).slice(0, N)) console.log(`${ms(us)} ms  ${k}`);
