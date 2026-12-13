// compresseurs-neufs.mjs (v73) : compresseurs « neufs et un peu sales » (règle de François, 2026-12-04 : pas de
// peinture usée, écaillée ou rouillée ; la machine est neuve et un peu sale).
//
// Les trois compresseurs du jeu (R-55, surcompresseur R-55 Booster, R-110) viennent des outils de pieces-3d
// (tools/compresseur-r55, tools/surcompresseur, tools/compresseur-r110). Leur aspect « chantier » (peinture délavée,
// éclats, rouille, croûtes de boue) est dessiné par src/salissure.js de chaque outil, un jeu de textures par matériau
// (M_rouge_bas, M_acier_mi, M_moteur…). Ce script redessine ces textures avec le MÊME générateur et les MÊMES graines,
// réglages « neuf » (NEUF, dans compresseurs-reglages.mjs), et les remet dans les GLB du jeu à la place des anciennes,
// matériau par matériau. La géométrie, les nœuds, les matériaux et les autres textures (cadrans, plaques, étiquettes)
// ne changent pas : le script le vérifie avant d'écrire.
//
// Usage (Chromium et Playwright installés, « cd outils && npm i » fait) :
//   node outils/compresseurs-neufs.mjs <dépôt pieces-3d> [--source dossier] [--sortie dossier] [--seulement r55.glb,…]
//     --source : dossier des GLB à lire (modeles/ par défaut) ; --sortie : dossier où écrire (le même par défaut)
// Les textures passent ensuite par outils/ktx2-modeles.mjs (KTX2, mêmes réglages que le reste du jeu).
// Le résultat ne dépend pas de l'état de départ : relancer le script redonne les mêmes fichiers.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { NEUF, MACHINES } from './compresseurs-reglages.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url)), RACINE = path.resolve(ICI, '..');
// Réglages « neuf et un peu sale » (NEUF) et liste des machines : outils/compresseurs-reglages.mjs.
// Le logo « MRI » peint (M_Logo_MRI) est redessiné sans éclats, voir logoNeuf() dans la page.

// ---------- page de dessin : le générateur de pieces-3d, tel quel, dans Chromium ----------
const PAGE = `<!doctype html><meta charset="utf-8">
<script type="importmap">{"imports":{"three":"/jeu/vendor/three.module.min.js"}}</script>
<script type="module">
const M = {};
// tables TIERS, FAM et SINGLE lues dans le main.js de l'outil (objets littéraux), générateur importé tel quel
window.prepare = async outil => {
  const src = await (await fetch('/p3d/tools/' + outil + '/src/main.js')).text();
  const bloc = nom => { const m = src.match(new RegExp('const ' + nom + ' = (\\\\{[\\\\s\\\\S]*?\\\\n\\\\});')); if (!m) throw new Error(outil + ' : table ' + nom + ' introuvable'); return Function('return (' + m[1] + ')')(); };
  const mod = await import('/p3d/tools/' + outil + '/src/salissure.js');
  M[outil] = { TIERS: bloc('TIERS'), FAM: bloc('FAM'), SINGLE: bloc('SINGLE'), setUse: mod.setUse };
};
// réglages d'origine d'un matériau d'après son nom, comme M(key) dans le main.js de l'outil : M_<famille>_<hauteur>
// (graine = graine de la famille + 13 × longueur du nom de hauteur) ou M_<matériau simple> ; null : pas du générateur
window.reglages = (outil, nom) => {
  const { TIERS, FAM, SINGLE } = M[outil], k = nom.replace(/^M_/, ''), i = k.lastIndexOf('_'), fam = k.slice(0, i), tier = k.slice(i + 1);
  if (i > 0 && FAM[fam] && TIERS[tier]) return { ...FAM[fam], ...TIERS[tier], N: fam === 'rouge' ? 1024 : 512, seed: FAM[fam].seed + tier.length * 13 };
  if (SINGLE[k]) return { ...SINGLE[k] };
  return null;
};
window.dessine = (outil, o) => { const s = M[outil].setUse(o), u = t => t.image.toDataURL('image/png'); return { map: u(s.map), orm: u(s.roughnessMap), normal: u(s.normalMap) }; };
// Logo « MRI » peint en blanc sur le garde-courroie : même dessin que logoTex() du main.js (texte, taille, police), SANS
// les éclats ni les rayures de la peinture ; un peu de boue claire dans le bas des lettres seulement (graine fixe).
window.logoNeuf = () => {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d');
  x.fillStyle = '#ece9e1'; x.font = '900 380px Arial Black, Arial, sans-serif'; x.textBaseline = 'middle';
  x.fillText('MRI', 40, 270);
  x.globalCompositeOperation = 'source-atop';
  let s = 20261213; const h = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1000003) / 1000003; };
  for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(110,105,96,' + (0.1 + h() * 0.25).toFixed(3) + ')'; x.beginPath(); x.arc(h() * 1024, 250 + h() * 130, 2 + h() * 12, 0, 7); x.fill(); }
  return c.toDataURL('image/png');
};
window.pret = true;
</script>`;

function sert(p3d) {
  const types = { '.js': 'text/javascript', '.mjs': 'text/javascript' };
  const srv = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]);
    if (u === '/page.html') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(PAGE); }
    const base = u.startsWith('/jeu/') ? RACINE : u.startsWith('/p3d/') ? p3d : null;
    const f = base && path.join(base, path.normalize(u.slice(5)));
    if (!f || !f.startsWith(base) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(srv)));
}

// ---------- comparaison de deux GLB : tout sauf les images ----------
const octets = a => (a ? crypto.createHash('sha1').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex') : '-');
function empreinte(doc, avecImages) {
  const R = doc.getRoot(), lignes = [];
  const noeud = (n, prof) => {
    lignes.push(`${'  '.repeat(prof)}noeud ${n.getName()} t=${n.getTranslation()} r=${n.getRotation()} s=${n.getScale()} maillage=${n.getMesh() ? R.listMeshes().indexOf(n.getMesh()) : '-'}`);
    for (const c of n.listChildren()) noeud(c, prof + 1);
  };
  for (const s of R.listScenes()) for (const n of s.listChildren()) noeud(n, 0);
  R.listMeshes().forEach((m, i) => m.listPrimitives().forEach((p, j) => {
    const attrs = p.listSemantics().sort().map(k => { const a = p.getAttribute(k); return `${k}:${a.getType()}:${a.getComponentType()}:${a.getNormalized()}:${a.getCount()}:${octets(a.getArray())}`; });
    lignes.push(`maillage ${i}.${j} ${m.getName()} mode=${p.getMode()} mat=${p.getMaterial()?.getName()} index=${p.getIndices() ? p.getIndices().getCount() + ':' + octets(p.getIndices().getArray()) : '-'} ${attrs.join(' ')}`);
  }));
  const info = (i, t) => (t ? `${i.getTexCoord()}/${i.getWrapS()}/${i.getWrapT()}/${i.getMinFilter()}/${i.getMagFilter()}/${R.listTextures().indexOf(t)}` : '-');
  for (const m of R.listMaterials()) {
    lignes.push(`materiau ${m.getName()} c=${m.getBaseColorFactor()} e=${m.getEmissiveFactor()} r=${m.getRoughnessFactor()} m=${m.getMetallicFactor()} alpha=${m.getAlphaMode()}/${m.getAlphaCutoff()} double=${m.getDoubleSided()} n=${m.getNormalScale()} o=${m.getOcclusionStrength()}`
      + ` tex=${info(m.getBaseColorTextureInfo(), m.getBaseColorTexture())} ${info(m.getNormalTextureInfo(), m.getNormalTexture())} ${info(m.getMetallicRoughnessTextureInfo(), m.getMetallicRoughnessTexture())} ${info(m.getOcclusionTextureInfo(), m.getOcclusionTexture())} ${info(m.getEmissiveTextureInfo(), m.getEmissiveTexture())}`
      + ` ext=${m.listExtensions().map(e => e.extensionName).sort()}`);
  }
  R.listTextures().forEach((t, i) => lignes.push(`texture ${i} ${t.getMimeType()} ${t.getSize()}` + (avecImages ? ' ' + octets(t.getImage()) : '')));
  lignes.push('extensions ' + R.listExtensionsUsed().map(e => e.extensionName).sort());
  return lignes;
}

// ---------- programme ----------
const args = process.argv.slice(2), opt = n => { const i = args.indexOf('--' + n); return i >= 0 ? args.splice(i, 2)[1] : null; };
const source = path.resolve(opt('source') || path.join(RACINE, 'modeles')), sortie = path.resolve(opt('sortie') || source);
const seulement = (opt('seulement') || '').split(',').filter(Boolean);
const p3d = args[0] && path.resolve(args[0]);
if (!p3d || !fs.existsSync(path.join(p3d, 'tools', 'compresseur-r55', 'src', 'salissure.js'))) {
  console.error('Usage : node outils/compresseurs-neufs.mjs <dépôt pieces-3d> [--source dossier] [--sortie dossier] [--seulement fichier.glb,…]'); process.exit(2);
}
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const { chromium } = createRequire(import.meta.url)('playwright');
const srv = await sert(p3d), nav = await chromium.launch(), page = await nav.newPage();
page.on('pageerror', e => { console.error('page :', e.message); process.exitCode = 1; });
await page.goto(`http://127.0.0.1:${srv.address().port}/page.html`); await page.waitForFunction(() => window.pret);
fs.mkdirSync(sortie, { recursive: true });

const dessins = new Map();   // générateur (texte de salissure.js) + réglages → { map, orm, normal } en PNG, déjà retournés
const png = async url => sharp(Buffer.from(url.split(',')[1], 'base64')).flip().png({ compressionLevel: 6 }).toBuffer();
// L'export glTF de three retourne les images de haut en bas (flipY) : on fait de même, pour que les coulées de crasse
// descendent toujours et que les éclaboussures gardent leur sens.

try {
  for (const { fichier, outil } of MACHINES) {
    if (seulement.length && !seulement.includes(fichier)) continue;
    const f = path.join(source, fichier);
    await page.evaluate(o => window.prepare(o), outil);
    const generateur = crypto.createHash('sha1').update(fs.readFileSync(path.join(p3d, 'tools', outil, 'src', 'salissure.js'))).digest('hex');
    const doc = await io.read(f), avant = empreinte(doc, false), R = doc.getRoot();
    const remplace = new Map();   // texture → { cle, image }
    let faits = 0; const laisses = [];
    for (const m of R.listMaterials()) {
      if (m.getName() === 'M_Logo_MRI') {   // logo peint : une seule image, avec transparence
        if (!dessins.has('logo')) dessins.set('logo', await png(await page.evaluate(() => window.logoNeuf())));
        const t = m.getBaseColorTexture();
        if (!t || m.getNormalTexture() || m.getMetallicRoughnessTexture()) throw new Error(`${fichier} : M_Logo_MRI n'a plus la forme attendue`);
        remplace.set(t, { cle: 'logo', image: dessins.get('logo') }); faits++; continue;
      }
      const o = await page.evaluate(([a, n]) => window.reglages(a, n), [outil, m.getName()]);
      if (!o) { laisses.push(m.getName()); continue; }
      const r = NEUF(o), cle = generateur + JSON.stringify(Object.keys(r).sort().map(k => [k, r[k]]));
      if (!dessins.has(cle)) {
        const s = await page.evaluate(([a, r]) => window.dessine(a, r), [outil, r]);
        dessins.set(cle, { map: await png(s.map), orm: await png(s.orm), normal: await png(s.normal) });
      }
      const d = dessins.get(cle);
      const places = [[m.getBaseColorTexture(), d.map, 'map'], [m.getNormalTexture(), d.normal, 'normal'], [m.getMetallicRoughnessTexture(), d.orm, 'orm']];
      if (m.getOcclusionTexture() !== m.getMetallicRoughnessTexture()) throw new Error(`${fichier} ${m.getName()} : occlusion et rugosité ne partagent pas leur texture`);
      for (const [t, image, role] of places) {
        if (!t) throw new Error(`${fichier} ${m.getName()} : texture ${role} absente`);
        const deja = remplace.get(t);
        if (deja && deja.cle !== cle + role) throw new Error(`${fichier} ${m.getName()} : texture ${role} partagée avec un matériau d'autres réglages`);
        remplace.set(t, { cle: cle + role, image });
      }
      faits++;
    }
    // une texture remplacée ne doit servir qu'à des matériaux redessinés
    for (const t of remplace.keys()) for (const parent of t.listParents()) {
      if (parent === R) continue;
      if (laisses.includes(parent.getName?.())) throw new Error(`${fichier} : une texture de ${parent.getName()} serait changée`);
    }
    for (const [t, { image }] of remplace) t.setImage(image).setMimeType('image/png');
    const apres = empreinte(doc, false).map(l => l.replace(/^(texture \d+) image\/png/, '$1 image/ktx2'));
    const ecarts = avant.filter((l, i) => l !== apres[i]);
    if (avant.length !== apres.length || ecarts.length) throw new Error(`${fichier} : autre chose que les images a changé\n${ecarts.slice(0, 5).join('\n')}`);
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'compresseurs-')), fichier);
    await io.write(tmp, doc);
    execFileSync(process.execPath, [path.join(ICI, 'ktx2-modeles.mjs'), tmp], { stdio: ['ignore', 'pipe', 'inherit'] });
    // relecture : géométrie, nœuds et matériaux identiques à l'octet près, seules les images redessinées diffèrent
    const relu = empreinte(await io.read(tmp), true), depart = empreinte(await io.read(f), true);
    const diff = depart.map((l, i) => [l, relu[i]]).filter(([a, b]) => a !== b);
    const autres = diff.filter(([a]) => !/^texture \d+ image\/ktx2/.test(a));
    if (depart.length !== relu.length || autres.length) throw new Error(`${fichier} : le fichier écrit diffère hors images\n${autres.slice(0, 5).map(x => x.join('\n → ')).join('\n')}`);
    fs.copyFileSync(tmp, path.join(sortie, fichier)); fs.rmSync(path.dirname(tmp), { recursive: true });
    console.log(`${fichier} : ${faits} matériaux redessinés (${remplace.size} textures), ${laisses.length} laissés (${laisses.join(', ')}) ; `
      + `${diff.length} images changées, géométrie et matériaux identiques ; ${(fs.statSync(f).size / 1e6).toFixed(1)} → ${(fs.statSync(path.join(sortie, fichier)).size / 1e6).toFixed(1)} Mo`);
  }
} finally { await nav.close(); srv.close(); }
