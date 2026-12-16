// demarrage.cjs <port> <profil> [ralenti] [racine] [sortie.json] [visites] [requête] : où passe le temps du lancement du jeu.
// Ouvre le jeu servi sur http://127.0.0.1:<port>/ dans Chromium (Playwright), attend qu'il soit prêt, puis écrit :
//  - la durée de chaque phase de l'écran de chargement ; les tâches longues du fil principal ;
//  - ce qui a été téléchargé avant de pouvoir jouer (tailles lues dans <racine>, le dossier servi) ;
//  - le profil du fil principal : temps propre et temps inclus par fonction.
// profil : ordi | tab | cell (tablette et téléphone Samsung émulés). ralenti : facteur de ralentissement du processeur
// (4 ≈ une tablette). Avec <sortie.json>, garde aussi le profil complet (<sortie>.cpuprofile, lisible par profil.cjs
// et par les outils de développement de Chrome).
// visites (v77) : mesure la n-ième visite de suite dans le même navigateur ; les précédentes ne sont pas mesurées (une
// ligne chacune). La 1re visite n'est pas encore servie par le service worker, la 2e calcule et garde les calculs du
// lancement, les suivantes les relisent (js/reserve.js). Avec plusieurs visites le jeu est ouvert par http://localhost
// (le service worker ne s'inscrit pas sur 127.0.0.1). requête : paramètres de la page (ex. reserve=0 : sans la réserve).
// Un seul navigateur à la fois pour une mesure de temps : à plusieurs, les durées ne veulent plus rien dire.
// Le rendu passe par SwiftShader (pas de carte graphique) : les phases « shaders » et « géométries et ombres » y sont
// bien plus longues que sur un vrai appareil ; la phase « Chargement du chantier », elle, est du calcul.
//   outils/mesure/avec-serveurs.sh 8790:. -- node outils/mesure/demarrage.cjs 8790 tab 4
const { chromium, devices } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const [port = '8790', profil = 'ordi', taux = '1', racine0 = '', sortie = '', visites = '1', requete = ''] = process.argv.slice(2);
  const racine = racine0 || path.resolve(__dirname, '../..');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const dev = profil === 'tab' ? devices['Galaxy Tab S4 landscape'] : profil === 'cell' ? devices['Galaxy S9+ landscape'] : { viewport: { width: 1280, height: 720 } };
  const c = await b.newContext({ ...dev, deviceScaleFactor: 1 });
  const adresse = `http://${+visites > 1 ? 'localhost' : '127.0.0.1'}:${port}/index.html${requete ? '?' + requete : ''}`;
  const reserve = q => q.evaluate(async () => { const k = window.__cubex.calculs; if (!k?.fin) return ''; const e = await k.fin; return `${k.ligne} (${e.raison})`; });
  for (let v = 1; v < +visites; v++) {   // visites d'avant : pas mesurées
    const q = await c.newPage(); q.setDefaultTimeout(900000);
    const t = Date.now();
    await q.goto(adresse, { waitUntil: 'commit' });
    await q.waitForFunction(() => window.__cubex?.pret, null, { timeout: 900000, polling: 100 });
    console.log(`visite ${v}, pas mesurée : prêt en ${((Date.now() - t) / 1000).toFixed(1)} s ; ${await reserve(q)}`);
    await q.close();
  }
  const p = await c.newPage(); p.setDefaultTimeout(900000);
  const err = [];
  p.on('pageerror', e => err.push('page: ' + e.message.slice(0, 200)));
  p.on('console', m => { const t = m.text(); if (m.type() === 'error' || /GL_INVALID|WebGL: INVALID/.test(t)) err.push('console: ' + t.slice(0, 200)); });
  const cdp = await c.newCDPSession(p);
  if (+taux > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +taux });
  const reqs = [];
  p.on('requestfinished', r => { const u = new URL(r.url()); let o = 0; try { o = fs.statSync(path.join(racine, decodeURIComponent(u.pathname))).size; } catch (_) { } const t = r.timing(); reqs.push({ f: decodeURIComponent(u.pathname).slice(1), o, debut: t.startTime, fin: t.startTime + Math.max(0, t.responseEnd) }); });
  await p.addInitScript(() => {
    window.__jalons = []; let dernier = '';
    const voit = () => { const e = document.querySelector('#charge-txt'); if (e && e.textContent !== dernier) { dernier = e.textContent; window.__jalons.push([Math.round(performance.now()), dernier]); } };
    new MutationObserver(voit).observe(document, { subtree: true, childList: true, characterData: true });
    window.__longues = []; try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__longues.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch (_) { }
  });
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start');
  const t0 = Date.now();
  await p.goto(adresse, { waitUntil: 'commit' });
  await p.waitForFunction(() => window.__cubex?.pret, null, { timeout: 900000, polling: 100 });
  const total = Date.now() - t0;
  const { profile } = await cdp.send('Profiler.stop');
  const r = await p.evaluate(() => ({ jalons: window.__jalons, longues: window.__longues, prep: window.__cubex.preparation, qualite: window.__cubex.qualite, normales: window.__cubex.ch.statNormales,
    relief: window.__cubex.ch.reliefMs, fin: Math.round(performance.now()) }));
  const res = await reserve(p);
  console.log(`profil ${profil}, ralenti ×${taux}, qualité ${r.qualite}${+visites > 1 ? `, visite ${visites}` : ''}${res ? `, ${res}` : ''} : prêt en ${(total / 1000).toFixed(1)} s (horloge de la page ${(r.fin / 1000).toFixed(1)} s) ; préparation de l'affichage ${JSON.stringify(r.prep)}`);
  // jalons : texte de l'écran de chargement, regroupé par phase
  const phases = []; for (const [t, n] of r.jalons) { const cle = n.replace(/\d+ \/ \d+/, 'n / N').slice(0, 60); const d = phases[phases.length - 1]; if (d && d.cle === cle) d.fin = t; else phases.push({ cle, debut: t, fin: t }); }
  for (let i = 0; i < phases.length; i++) { const f = i + 1 < phases.length ? phases[i + 1].debut : r.fin; console.log(`  ${String(phases[i].debut).padStart(7)} ms  +${String(f - phases[i].debut).padStart(6)} ms  ${phases[i].cle}`); }
  const lg = r.longues.reduce((s, x) => s + x[1], 0), pire = r.longues.slice().sort((a, b) => b[1] - a[1]).slice(0, 8);
  console.log(`tâches longues : ${r.longues.length}, ${lg} ms en tout ; les pires : ${pire.map(x => `${x[1]} ms à ${x[0]}`).join(', ')}`);
  // téléchargements
  const tot = reqs.reduce((s, x) => s + x.o, 0), parDossier = {};
  for (const x of reqs) { const d = x.f.split('/')[0].includes('.') ? '(racine)' : x.f.split('/')[0]; (parDossier[d] ||= { n: 0, o: 0 }); parDossier[d].n++; parDossier[d].o += x.o; }
  console.log(`téléchargé avant de jouer : ${reqs.length} fichiers, ${(tot / 1e6).toFixed(1)} Mo ; ` + Object.entries(parDossier).sort((a, b) => b[1].o - a[1].o).map(([d, v]) => `${d} ${v.n} f. ${(v.o / 1e6).toFixed(1)} Mo`).join(', '));
  console.log('les plus gros : ' + reqs.slice().sort((a, b) => b.o - a.o).slice(0, 14).map(x => `${x.f.split('/').pop()} ${(x.o / 1e6).toFixed(1)}`).join(', '));
  // profil du fil principal : temps propre et temps inclus par fonction
  const noeuds = new Map(profile.nodes.map(n => [n.id, n])), propre = new Map();
  for (let i = 0; i < profile.samples.length; i++) propre.set(profile.samples[i], (propre.get(profile.samples[i]) || 0) + (profile.timeDeltas[i] || 0));
  const cle = n => `${n.callFrame.functionName || '(anonyme)'} ${n.callFrame.url.split('/').slice(-2).join('/').replace(/\?.*$/, '')}:${n.callFrame.lineNumber + 1}`;
  const parF = new Map(); let somme = 0;
  for (const [id, us] of propre) { const k = cle(noeuds.get(id)); parF.set(k, (parF.get(k) || 0) + us); somme += us; }
  console.log(`profil : ${(somme / 1e6).toFixed(1)} s échantillonnées ; temps propre :`);
  for (const [k, us] of [...parF].sort((a, b) => b[1] - a[1]).slice(0, 34)) console.log(`  ${(us / 1000).toFixed(0).padStart(7)} ms  ${k}`);
  const inclus = new Map(), incl = id => { if (inclus.has(id)) return inclus.get(id); const n = noeuds.get(id); let s = propre.get(id) || 0; for (const e of n.children || []) s += incl(e); inclus.set(id, s); return s; };
  const racineId = profile.nodes[0].id; incl(racineId);
  const parI = new Map();
  const descend = (id, vus) => { const n = noeuds.get(id), k = cle(n); const neuf = !vus.has(k); if (neuf) { parI.set(k, (parI.get(k) || 0) + inclus.get(id)); vus.add(k); } for (const e of n.children || []) descend(e, vus); if (neuf) vus.delete(k); };
  descend(racineId, new Set());
  console.log('temps inclus (fonctions du jeu) :');
  for (const [k, us] of [...parI].filter(([k]) => /js\/|p3d\/|vendor\//.test(k) && !/three\.module\.min/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 60)) console.log(`  ${(us / 1000).toFixed(0).padStart(7)} ms  ${k}`);
  console.log(err.length ? 'ERREURS : ' + err.join(' | ') : 'aucune erreur de page ni de console');
  if (sortie) { fs.writeFileSync(sortie, JSON.stringify({ profil, taux, total, r, reqs }, null, 1)); fs.writeFileSync(sortie.replace(/\.json$/, '.cpuprofile'), JSON.stringify(profile)); }
  await b.close();
})().catch(e => { console.error('ÉCHEC', e); process.exit(1); });
