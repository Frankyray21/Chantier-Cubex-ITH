// allege-modeles.mjs (v80) : premier chargement plus léger, sans rien changer à l'image. Trois passes, au bit près :
//  1) RETIRES : ce que le jeu détachait de la scène aussitôt chargé (pièces en archive, roc et grillage de galerie.glb
//     remplacés par js/galerie.js) sort du modèle, avec ses textures. Le modèle complet est gardé dans archive/ ;
//  2) INUTILES : ce qu'aucun shader ne lit. Le sol (js/sol.js) prend ses textures par la position : ses coordonnées de
//     texture uv0, 4,2 Mo, ne servaient à rien (uv1 et uv2, qui portent l'eau, les fines et la boue, restent) ;
//  3) une image KTX2 présente dans plusieurs modèles (acier zingué des lots air, eau, électricité et balisage ; peinture et
//     plaques des compresseurs) n'est plus rangée qu'une fois, dans modeles/images/, et les modèles la citent par son adresse.
// Rien n'est recompressé : géométries, textures et noms sont recopiés tels quels. Passé deux fois, le résultat est le même.
// Usage : node outils/allege-modeles.mjs            → réécrit les modèles concernés, puis relancer manifeste-hors-ligne.mjs
//         node outils/allege-modeles.mjs --verifier → échoue s'il reste quelque chose à alléger
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), M = path.join(RACINE, 'modeles');
export const RETIRES = {
  'SM_AEE_P03_Electricite.glb': ['SM_AEE_P03_03_ARMOIRE_DE_LA_CONSOLE_600_V_1', 'SM_AEE_P03_04_BOITIER_INOX_avec_contacteur_100_D140_1',
    'SM_AEE_P03_05_PORTE_VITREE_du_boitier_1', 'SM_AEE_P03_06_CONDUIT_coude_galvanise_1', 'SM_AEE_P03_07_TRANSFORMATEUR_600_V_120_V_1'],
  'galerie.glb': ['Galerie_Roc', 'Galerie_Grillage', 'Galerie_Soutenement'],
};
export const INUTILES = { 'Sol_Chantier.glb': ['TEXCOORD_0'], 'Sol_Collets.glb': ['TEXCOORD_0'], 'Sol_Eclats.glb': ['TEXCOORD_0'] };
export const SEUIL = 80000;   // octets : une image commune plus petite ne vaut pas une requête de plus
const COMPRIME = 'EXT_meshopt_compression';

export function lisGlb(b) {
  const l = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + l).toString('utf8')), n = b.readUInt32LE(20 + l);
  return { j, bin: b.subarray(28 + l, 28 + l + n) };
}
const place = v => v.extensions?.[COMPRIME] || v;
export const octetsVue = ({ j, bin }, k) => { const p = place(j.bufferViews[k]), o = p.byteOffset || 0; return bin.subarray(o, o + p.byteLength); };
const rembourre = (b, c) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - b.length % 4, c)]) : b);

/** Le même modèle sans les nœuds nommés (et leurs enfants) ni les attributs inutiles, ses images de la table « dehors » (indice → adresse) citées par leur adresse. */
export function reecrit({ j, bin }, retires = [], dehors = new Map(), inutiles = []) {
  const J = structuredClone(j), non = new Set(retires);
  for (const m of J.meshes || []) for (const p of m.primitives) for (const k of inutiles) delete p.attributes[k];
  // ---- nœuds gardés, puis ce qu'ils citent
  const noeuds = new Set(), va = i => { if (non.has(J.nodes[i].name)) return; noeuds.add(i); (J.nodes[i].children || []).forEach(va); };
  J.scenes.forEach(s => s.nodes.forEach(va));
  const uses = { nodes: noeuds, meshes: new Set(), skins: new Set(), materials: new Set(), textures: new Set(), images: new Set(), samplers: new Set(), accessors: new Set(), bufferViews: new Set() };
  const cite = (s, i) => { if (i !== undefined) uses[s].add(i); };
  for (const i of noeuds) { cite('meshes', J.nodes[i].mesh); cite('skins', J.nodes[i].skin); }
  for (const i of uses.skins) { cite('accessors', J.skins[i].inverseBindMatrices); }
  for (const i of uses.meshes) for (const p of J.meshes[i].primitives) { cite('materials', p.material); cite('accessors', p.indices); for (const o of [p.attributes, ...(p.targets || [])]) Object.values(o).forEach(a => cite('accessors', a)); }
  const infos = o => { const L = []; const f = x => { if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { if (/Texture$/.test(k) && v && typeof v.index === 'number') L.push(v); f(v); } }; f(o); return L; };
  for (const i of uses.materials) for (const t of infos(J.materials[i])) cite('textures', t.index);
  const sources = t => [t, ...Object.values(t.extensions || {})].filter(x => typeof x.source === 'number');
  for (const i of uses.textures) { for (const x of sources(J.textures[i])) cite('images', x.source); cite('samplers', J.textures[i].sampler); }
  for (const a of J.animations || []) a.channels = a.channels.filter(c => noeuds.has(c.target.node));
  for (const a of J.animations || []) for (const s of a.samplers) { cite('accessors', s.input); cite('accessors', s.output); }
  for (const i of uses.images) { const im = J.images[i]; if (dehors.has(i)) { delete im.bufferView; im.uri = dehors.get(i); im.mimeType = 'image/ktx2'; } else cite('bufferViews', im.bufferView); }
  for (const i of uses.accessors) { const a = J.accessors[i]; cite('bufferViews', a.bufferView); if (a.sparse) { cite('bufferViews', a.sparse.indices.bufferView); cite('bufferViews', a.sparse.values.bufferView); } }
  // ---- numéros resserrés, dans le même ordre
  const N = {}; for (const [s, u] of Object.entries(uses)) { const L = [...u].sort((a, b) => a - b); N[s] = new Map(L.map((x, i) => [x, i])); if (J[s]) { J[s] = L.map(i => J[s][i]); if (!J[s].length) delete J[s]; } }
  const re = (o, k, s) => { if (o && o[k] !== undefined) o[k] = N[s].get(o[k]); };
  for (const s of J.scenes) s.nodes = s.nodes.filter(i => noeuds.has(i)).map(i => N.nodes.get(i));
  for (const n of J.nodes) { re(n, 'mesh', 'meshes'); re(n, 'skin', 'skins'); if (n.children) { n.children = n.children.filter(i => noeuds.has(i)).map(i => N.nodes.get(i)); if (!n.children.length) delete n.children; } }
  for (const s of J.skins || []) { re(s, 'inverseBindMatrices', 'accessors'); s.joints = s.joints.map(i => N.nodes.get(i)); re(s, 'skeleton', 'nodes'); if (s.joints.includes(undefined)) throw new Error('un os a été retiré'); }
  for (const m of J.meshes || []) for (const p of m.primitives) { re(p, 'material', 'materials'); re(p, 'indices', 'accessors'); for (const o of [p.attributes, ...(p.targets || [])]) for (const k of Object.keys(o)) re(o, k, 'accessors'); }
  for (const m of J.materials || []) for (const t of infos(m)) re(t, 'index', 'textures');
  for (const t of J.textures || []) { for (const x of sources(t)) re(x, 'source', 'images'); re(t, 'sampler', 'samplers'); }
  for (const im of J.images || []) re(im, 'bufferView', 'bufferViews');
  for (const a of J.accessors || []) { re(a, 'bufferView', 'bufferViews'); if (a.sparse) { re(a.sparse.indices, 'bufferView', 'bufferViews'); re(a.sparse.values, 'bufferView', 'bufferViews'); } }
  for (const a of J.animations || []) { for (const c of a.channels) re(c.target, 'node', 'nodes'); for (const s of a.samplers) { re(s, 'input', 'accessors'); re(s, 'output', 'accessors'); } }
  // ---- octets recopiés bout à bout, alignés sur 4
  const morceaux = []; let taille = 0;
  for (const v of J.bufferViews || []) { const p = place(v), o = p.byteOffset || 0, b = rembourre(Buffer.from(bin.subarray(o, o + p.byteLength)), 0); p.byteOffset = taille; morceaux.push(b); taille += b.length; }
  J.buffers[0].byteLength = taille;
  const texte = rembourre(Buffer.from(JSON.stringify(J)), 0x20), tete = Buffer.alloc(20), corps = Buffer.alloc(8);
  tete.writeUInt32LE(0x46546c67, 0); tete.writeUInt32LE(2, 4); tete.writeUInt32LE(28 + texte.length + taille, 8); tete.writeUInt32LE(texte.length, 12); tete.writeUInt32LE(0x4e4f534a, 16);
  corps.writeUInt32LE(taille, 0); corps.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([tete, texte, corps, ...morceaux]);
}

/** Modèles servis (les modèles en archive ne le sont pas) : même liste que outils/manifeste-hors-ligne.mjs. */
export function modeles() {
  const src = fs.readFileSync(path.join(RACINE, 'outils/manifeste-hors-ligne.mjs'), 'utf8'), arch = [...src.match(/const ARCHIVES = \[([^\]]*)\]/)[1].matchAll(/'modeles\/([^']+)'/g)].map(m => m[1]);
  return fs.readdirSync(M).filter(n => n.endsWith('.glb') && !arch.includes(n)).sort();
}
/** Ce qu'il reste à faire : { fichier, retires, inutiles, dehors : Map(image → { uri, octets }) }, seulement les modèles à réécrire. */
export function travail() {
  const L = modeles().map(n => { const g = lisGlb(fs.readFileSync(path.join(M, n))); return { n, g, retires: (RETIRES[n] || []).filter(x => g.j.nodes.some(o => o.name === x)), inutiles: (INUTILES[n] || []).filter(k => g.j.meshes.some(m => m.primitives.some(p => k in p.attributes))) }; });
  const vus = new Map();   // empreinte → modèles qui la portent
  for (const x of L) {
    if (x.retires.length || x.inutiles.length) x.g = lisGlb(reecrit(x.g, x.retires, undefined, x.inutiles));
    x.images = (x.g.j.images || []).map((im, i) => { if (im.bufferView === undefined || im.mimeType !== 'image/ktx2') return null; const o = octetsVue(x.g, im.bufferView); return o.length < SEUIL ? null : { i, o, h: crypto.createHash('sha256').update(o).digest('hex').slice(0, 16) }; }).filter(Boolean);
    for (const im of x.images) { if (!vus.has(im.h)) vus.set(im.h, new Set()); vus.get(im.h).add(x.n); }
  }
  return L.map(x => ({ ...x, dehors: new Map(x.images.filter(im => vus.get(im.h).size > 1 || fs.existsSync(path.join(M, 'images', im.h + '.ktx2'))).map(im => [im.i, { uri: `images/${im.h}.ktx2`, octets: im.o }])) })).filter(x => x.retires.length || x.inutiles.length || x.dehors.size);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const T = travail();
  if (process.argv.includes('--verifier')) { if (T.length) { console.error('à alléger : ' + T.map(x => x.n).join(', ')); process.exit(1); } console.log('rien à alléger'); process.exit(0); }
  fs.mkdirSync(path.join(M, 'images'), { recursive: true });
  for (const x of T) {
    const f = path.join(M, x.n), avant = fs.statSync(f).size;
    if (x.retires.length) fs.copyFileSync(f, path.join(RACINE, 'archive', x.n.replace('.glb', '_complet.glb')));
    for (const { uri, octets } of x.dehors.values()) fs.writeFileSync(path.join(M, uri), octets);
    fs.writeFileSync(f, reecrit(x.g, [], new Map([...x.dehors].map(([i, d]) => [i, d.uri]))));
    console.log(`${x.n} : ${(avant / 1e6).toFixed(2)} → ${(fs.statSync(f).size / 1e6).toFixed(2)} Mo (${x.retires.length} pièces retirées, ${x.inutiles.length} attribut inutile, ${x.dehors.size} images communes)`);
  }
  if (!T.length) console.log('rien à alléger');
}
