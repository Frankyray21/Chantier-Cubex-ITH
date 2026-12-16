// empreinte-scene.cjs <port> <profil> <sortie.txt> [images=200] [requête] [visites=1] : empreinte de toute la scène du jeu.
// Sert à prouver qu'un changement de code ne change rien à la scène (v72 : calculs du lancement récrits). Ouvre le jeu
// servi sur http://127.0.0.1:<port>/ dans Chromium (Playwright) et écrit, une fois le jeu prêt et avant toute image du
// jeu, une ligne par objet, triée : chemin, type, pose, géométrie (chaque attribut : type, taille, empreinte des octets),
// index, groupes, matériau (textures, uniformes, variante de shader), instances, squelette, lampes ; puis les états de
// l'arrosage, de la saleté et du chantier. Ensuite le jeu avance de <images> images à horloge figée (50 ms par image)
// et une seconde empreinte est écrite (<sortie>-apres<images>.txt).
// Deux versions du jeu ont la même scène si leurs fichiers sont identiques (diff). Seule la ligne de bilan (elle
// commence par {"objets") peut différer : l'ordre de sa liste de textures suit l'ordre d'arrivée des modèles.
// profil : ordi | tab | cell. requête : paramètres de la page (ex. effets=0).
// visites (v77) : nombre de visites de suite dans le même navigateur (même service worker, même réserve des calculs du
// lancement). La première est une première visite (page pas encore servie par le service worker : rien n'est gardé), la
// deuxième calcule et garde, les suivantes relisent. Chaque visite après la première écrit <sortie>-visite<k>.txt (et
// <sortie>-visite<k>-apres<images>.txt) et dit ce qu'a fait la réserve : les fichiers de toutes les visites doivent
// être identiques. Avec plusieurs visites le jeu est ouvert par http://localhost (le service worker ne s'inscrit pas
// sur 127.0.0.1) ; avec une seule, par http://127.0.0.1, sans service worker, comme avant.
//   outils/mesure/avec-serveurs.sh 8790:. -- node outils/mesure/empreinte-scene.cjs 8790 tab /tmp/apres.txt
const { chromium, devices } = require('playwright'); const fs = require('fs');
(async () => {
  const [port = '8790', profil = 'ordi', sortie = 'empreinte.txt', attente = '200', requete = '', visites = '1'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const dev = profil === 'tab' ? devices['Galaxy Tab S4 landscape'] : profil === 'cell' ? devices['Galaxy S9+ landscape'] : {};
  const c = await b.newContext({ ...dev, deviceScaleFactor: 1, viewport: { width: 320, height: 200 } });
  const hote = +visites > 1 ? 'localhost' : '127.0.0.1';
  await c.addInitScript(() => {
    let cubex; Object.defineProperty(window, '__cubex', { configurable: true, get: () => cubex, set(v) {
      cubex = v; let pret = false;
      Object.defineProperty(v, 'pret', { configurable: true, get: () => pret, set(x) { pret = x; if (x) { try { v.ch.renderer.setAnimationLoop(null); if (v.cadence) { v.cadence.image = () => null; } } catch (e) { console.error(e); } } } });
    } });
  });
  for (let visite = 1; visite <= +visites; visite++) {
  const p = await c.newPage(); p.setDefaultTimeout(900000);
  const fichier = visite === 1 ? sortie : sortie.replace(/\.txt$/, `-visite${visite}.txt`);
  const err = []; p.on('pageerror', e => err.push('page: ' + e.message.slice(0, 200)));
  p.on('console', m => { const t = m.text(); if (m.type() === 'error' || /GL_INVALID|WebGL: INVALID/.test(t)) err.push('console: ' + t.slice(0, 200)); });
  const t0 = Date.now();
  await p.goto(`http://${hote}:${port}/index.html${requete ? '?' + requete : ''}`);
  await p.waitForFunction(() => window.__cubex?.pret, null, { timeout: 900000 });
  const tPret = Date.now() - t0;
  // réserve des calculs du lancement : sa séance est close (confirmée ou effacée) avant la visite suivante
  const calculs = await p.evaluate(async () => { const c = window.__cubex.calculs; if (!c?.fin) return null; const e = await c.fin; return `${c.ligne} (${e.raison})`; });
  const empreinte = () => p.evaluate(() => {
    const C = window.__cubex, ch = C.ch, THREE = C.THREE;
    ch.renderer.setAnimationLoop(null);
    const hx = n => (n >>> 0).toString(16).padStart(8, '0');
    const hache = arr => {
      if (!arr || !arr.buffer) return 'sans';
      const o = arr.byteOffset, l = arr.byteLength; let a = 0x811c9dc5, bb = 0x9e3779b9, i = 0;
      if (o % 4 === 0 && l >= 4) { const w = new Uint32Array(arr.buffer, o, l >> 2); for (let k = 0; k < w.length; k++) { a = Math.imul(a ^ w[k], 16777619); bb = (Math.imul(bb, 31) + w[k]) | 0; } i = (l >> 2) << 2; }
      const u = new Uint8Array(arr.buffer, o, l); for (; i < l; i++) { a = Math.imul(a ^ u[i], 16777619); bb = (Math.imul(bb, 31) + u[i]) | 0; }
      return hx(a) + hx(bb);
    };
    const typeDe = a => a?.constructor?.name?.replace('Array', '') || '?';
    const attr = (nom, A) => { const d = A.isInterleavedBufferAttribute ? A.data : A; return `${nom}:${typeDe(d.array)}${A.isInterleavedBufferAttribute ? 'i' + A.offset + '/' + d.stride : ''}:${A.itemSize}:${A.count}${A.normalized ? 'n' : ''}:u${d.usage}:${hache(d.array)}`; };
    const geos = new Map(), geo = g => {
      if (geos.has(g)) return geos.get(g);
      const t = Object.keys(g.attributes).sort().map(k => attr(k, g.attributes[k]));
      if (g.index) t.push(attr('index', g.index));
      if (g.groups?.length) t.push('groupes:' + g.groups.map(x => `${x.start}+${x.count}m${x.materialIndex}`).join(','));
      t.push(`trace:${g.drawRange.start}+${g.drawRange.count === Infinity ? 'inf' : g.drawRange.count}`);
      if (g.isInstancedBufferGeometry) t.push('inst:' + g.instanceCount);
      const s = t.join(' '); geos.set(g, s); return s;
    };
    const tex = t => { if (!t) return '-'; const im = t.image || {}; const d = im.data && im.data.buffer ? hache(im.data) : (t.mipmaps?.[0]?.data ? 'c' + hache(t.mipmaps[0].data) : ''); return `${t.constructor.name}:${im.width || 0}x${im.height || 0}${im.depth ? 'x' + im.depth : ''}:f${t.format}:t${t.type}:${t.colorSpace || ''}:m${t.mipmaps?.length || 0}:w${t.wrapS},${t.wrapT}:r${t.repeat?.x},${t.repeat?.y}:a${t.anisotropy}:${d}`; };
    const mats = new Map(), mat = m => {
      if (!m) return '-'; if (mats.has(m)) return mats.get(m);
      const t = [m.type, m.name || ''];
      for (const k of ['visible', 'transparent', 'side', 'opacity', 'alphaTest', 'roughness', 'metalness', 'depthWrite', 'depthTest', 'blending', 'vertexColors', 'flatShading', 'envMapIntensity', 'clearcoat', 'emissiveIntensity', 'toneMapped', 'fog', 'polygonOffset', 'polygonOffsetFactor', 'wireframe']) if (m[k] !== undefined) t.push(k[0] + k.slice(-3) + '=' + (typeof m[k] === 'number' ? +m[k].toFixed(6) : m[k]));
      for (const k of ['color', 'emissive', 'specularColor', 'sheenColor']) if (m[k]?.isColor) t.push(k + '=' + [m[k].r, m[k].g, m[k].b].map(x => +x.toFixed(6)).join(','));
      for (const k in m) { const v = m[k]; if (v?.isTexture) t.push(k + '=' + tex(v)); }
      if (m.normalScale) t.push('ns=' + m.normalScale.x + ',' + m.normalScale.y);
      if (m.defines) t.push('def=' + Object.keys(m.defines).sort().map(k => k + ':' + m.defines[k]).join(','));
      if (m.uniforms) t.push('uni=' + Object.keys(m.uniforms).sort().map(k => { const v = m.uniforms[k]?.value; return k + ':' + (v?.isTexture ? tex(v) : typeof v === 'number' ? +v.toFixed(6) : v?.isVector3 || v?.isVector2 || v?.isVector4 || v?.isColor ? v.toArray().map(x => +x.toFixed(6)).join(',') : v?.isMatrix4 || v?.isMatrix3 ? hache(new Float64Array(v.elements)) : typeof v); }).join(';'));
      t.push('prog=' + (m.customProgramCacheKey ? hache(new TextEncoder().encode(String(m.customProgramCacheKey()))) : ''));
      const s = t.join('|'); mats.set(m, s); return s;
    };
    const lignes = [];
    const chemin = o => { const t = []; for (let v = o; v && v !== ch.scene; v = v.parent) t.push(v.name || v.type); return t.reverse().join('/'); };
    ch.scene.updateMatrixWorld(true);
    ch.scene.traverse(o => {
      const t = [chemin(o), o.type, 'v' + (+o.visible), 'o' + (+!!o.castShadow) + (+!!o.receiveShadow), 'r' + o.renderOrder, 'c' + (+o.frustumCulled), 'l' + o.layers.mask, 'mw=' + hache(new Float64Array(o.matrixWorld.elements))];
      if (o.geometry) t.push('G{' + geo(o.geometry) + '}');
      if (o.material) t.push('M{' + [o.material].flat().map(mat).join(' && ') + '}');
      if (o.isInstancedMesh) t.push(`I{${o.count}:${hache(o.instanceMatrix.array)}:${o.instanceColor ? hache(o.instanceColor.array) : '-'}}`);
      if (o.isSkinnedMesh) t.push(`S{${o.skeleton.bones.length}:${hache(o.skeleton.boneMatrices || new Float32Array(0))}}`);
      if (o.isLight) t.push(`L{${o.color.getHexString()}:${o.intensity}:${o.distance ?? ''}:${o.angle ?? ''}:${o.penumbra ?? ''}:${+!!o.castShadow}:${o.shadow?.mapSize?.x ?? ''}}`);
      if (o.isLOD) t.push('LOD{' + o.levels.map(l => l.distance).join(',') + '}');
      const ud = Object.keys(o.userData || {}).sort().join(','); if (ud) t.push('ud=' + ud);
      lignes.push(t.join(' '));
    });
    // arrosage : champs de la simulation, salissure de la machine
    const A = C.arro, extra = [];
    if (A) {
      for (const k of Object.keys(A.sim || {}).sort()) { const v = A.sim[k]; if (v?.buffer && v.byteLength) extra.push(`arro.sim.${k}:${typeDe(v)}:${v.length}:${hache(v)}`); else if (typeof v === 'number') extra.push(`arro.sim.${k}=${v}`); }
      for (const k of Object.keys(A).sort()) { const v = A[k]; if (v?.buffer && v.byteLength) extra.push(`arro.${k}:${typeDe(v)}:${v.length}:${hache(v)}`); }
      const sal = A.salete || ch.salete; if (sal) for (const k of Object.keys(sal).sort()) { const v = sal[k]; if (v?.buffer && v.byteLength) extra.push(`salete.${k}:${typeDe(v)}:${v.length}:${hache(v)}`); else if (v?.isTexture) extra.push(`salete.${k}=${tex(v)}`); }
    }
    for (const k of Object.keys(ch).sort()) { const v = ch[k]; if (v?.buffer && v.byteLength) extra.push(`ch.${k}:${typeDe(v)}:${v.length}:${hache(v)}`); else if (typeof v === 'number' && !/Ms$|ms$/.test(k)) extra.push(`ch.${k}=${v}`); }
    const info = ch.renderer.info;
    return { lignes, extra, stats: { objets: lignes.length, geometries: geos.size, materiaux: mats.size, programmes: info.programs.length, memoire: info.memory, textures: C.textures, primitives: ch.statPrimitives, corps: ch.statCorps, normales: ch.statNormales && { sommets: ch.statNormales.sommets, maillages: ch.statNormales.maillages },
      pickables: ch.pickables.length, occultants: ch.occultants.length, acteurs: Object.keys(ch.acteurs).sort().join(','), qualite: C.qualite } };
  });
  const ecrit = (r, f) => { r.lignes.sort(); if (r.stats.textures) delete r.stats.textures.ms; fs.writeFileSync(f, r.lignes.join('\n') + '\n== ÉTATS ==\n' + r.extra.filter(x => !/^ch\.reliefTampon:/.test(x)).join('\n') + '\n== BILAN ==\n' + JSON.stringify(r.stats) + '\n'); };
  // 1) à l'instant « prêt » : aucune image du jeu n'a tourné
  let r = await empreinte(); ecrit(r, fichier);
  console.log(`${fichier} : ${r.lignes.length} objets, ${r.stats.geometries} géométries, ${r.stats.materiaux} matériaux, ${r.extra.length} états ; prêt en ${(tPret / 1000).toFixed(1)} s`);
  // 2) après N images à pas fixe (horloge de la page figée, +50 ms par image) : boyaux, eau, travailleurs, caméra
  const N = +attente;
  if (N > 0) {
    const t1 = Date.now();
    await p.evaluate(async n => {
      const C = window.__cubex; let virt = performance.now(); performance.now = () => virt;
      for (let i = 0; i < n; i++) { virt += 50; C.boucle(); if (i % 8 === 7) await new Promise(r => setTimeout(r, 0)); }
    }, N);
    r = await empreinte(); ecrit(r, fichier.replace(/\.txt$/, `-apres${N}.txt`));
    console.log(`  après ${N} images à pas fixe (${((Date.now() - t1) / 1000).toFixed(0)} s) : ${r.lignes.length} objets, ${r.extra.length} états`);
  }
  if (calculs) console.log(`  réserve : ${calculs}`);
  console.log(err.length ? 'ERREURS : ' + err.join(' | ') : 'aucune erreur de page ni de console');
  await p.close();
  }
  await b.close();
})().catch(e => { console.error('ÉCHEC', e); process.exit(1); });
