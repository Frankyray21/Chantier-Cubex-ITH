// ktx2-modeles.mjs (v61) : textures des modèles GLB compressées pour la carte graphique (KTX2 / Basis Universal).
// Les images JPEG/PNG des GLB sont décompressées en pleine taille dans la carte graphique (4 octets par pixel) :
// ~750 Mo pour le chantier. En KTX2, la carte graphique les garde compressées (1 octet par pixel en UASTC, ½ en ETC1S),
// avec leurs mipmaps déjà faites : environ 4 fois moins de mémoire, envoi plus rapide, moins de chaleur sur tablette.
//  - normales (relief) : UASTC, réglage « normal map », RDO léger 1,5 (aucun escalier dans les reflets) ;
//  - couleur, émission : ETC1S en sRGB, qualité 255 (essai v61 sur le R-55 : rendu identique à l'œil à UASTC, fichier
//    35 % plus léger ; COULEUR=uastc pour l'autre réglage) ;
//  - occlusion, rugosité, métal (variations douces) : ETC1S, qualité 220.
// Les GLB d'origine restent dans l'historique git (commit c91c39f, v60). Le script est idempotent : une texture déjà en
// KTX2 est laissée telle quelle. Usage : (cd outils && npm i) puis node outils/ktx2-modeles.mjs [fichier.glb ...]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRTextureBasisu } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { encodeToKTX2 } from 'ktx2-encoder';
import sharp from 'sharp';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIER = path.join(RACINE, 'modeles');

const decode = async buf => {
  // (v65) largeur et hauteur ramenées au multiple de 4 supérieur : les formats d'ordinateur (BC7, BC1, BC3) refusent
  // un premier niveau qui ne l'est pas (les v61 à v64 avaient ainsi des étiquettes noires sur ordinateur ; le chargeur
  // contourne maintenant le cas pour les modèles déjà convertis, voir vendor/KTX2Loader.js).
  const m = await sharp(buf).metadata(), w4 = Math.ceil(m.width / 4) * 4, h4 = Math.ceil(m.height / 4) * 4;
  let img = sharp(buf).ensureAlpha();
  if (w4 !== m.width || h4 !== m.height) img = img.resize(w4, h4, { fit: 'fill', kernel: 'lanczos3' });
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
};

function roles(doc, tex) {
  const r = new Set();
  for (const e of tex.getGraph().listParentEdges(tex)) if (e.getParent() !== doc.getRoot()) r.add(e.getName());
  return r;
}

const RDO_N = +(process.env.RDO_N ?? 1.5), RDO_C = +(process.env.RDO_C ?? 2), COULEUR_ETC1S = process.env.COULEUR !== 'uastc';
function reglages(r) {
  if (r.has('normalTexture')) return { nom: 'normale UASTC', o: { isUASTC: true, isNormalMap: true, isPerceptual: false, isInputSRGB: false, isSetKTX2SRGBTransferFunc: false, uastcLDRQualityLevel: 2, enableRDO: RDO_N > 0, rdoQualityLevel: RDO_N, needSupercompression: true, generateMipmap: true } };
  if (r.has('baseColorTexture') || r.has('emissiveTexture') || r.has('diffuseTexture') || r.has('specularColorTexture'))
    return COULEUR_ETC1S ? { nom: 'couleur ETC1S', o: { isUASTC: false, isPerceptual: true, isSetKTX2SRGBTransferFunc: true, qualityLevel: 255, compressionLevel: 2, generateMipmap: true } }
      : { nom: 'couleur UASTC', o: { isUASTC: true, isPerceptual: true, isSetKTX2SRGBTransferFunc: true, uastcLDRQualityLevel: 2, enableRDO: true, rdoQualityLevel: RDO_C, needSupercompression: true, generateMipmap: true } };
  return { nom: 'douce ETC1S', o: { isUASTC: false, isPerceptual: false, isInputSRGB: false, isSetKTX2SRGBTransferFunc: false, qualityLevel: 220, compressionLevel: 2, generateMipmap: true } };
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
io.registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const cibles = process.argv.slice(2).length ? process.argv.slice(2).map(f => path.resolve(f))
  : fs.readdirSync(DOSSIER).filter(f => f.endsWith('.glb')).map(f => path.join(DOSSIER, f));

let avantTot = 0, apresTot = 0;
for (const f of cibles) {
  const avant = fs.statSync(f).size;
  const doc = await io.read(f);
  const textures = doc.getRoot().listTextures().filter(t => ['image/jpeg', 'image/png', 'image/webp'].includes(t.getMimeType()));
  if (!textures.length) continue;
  const bilan = {};
  for (const t of textures) {
    const { nom, o } = reglages(roles(doc, t));
    const img = t.getImage();
    const ktx = await encodeToKTX2(img, { ...o, imageDecoder: decode });
    t.setImage(ktx).setMimeType('image/ktx2');
    if (t.getURI()) t.setURI(t.getURI().replace(/\.(jpe?g|png|webp)$/i, '.ktx2'));
    bilan[nom] = (bilan[nom] || 0) + 1;
  }
  doc.createExtension(KHRTextureBasisu).setRequired(true);
  await io.write(f, doc);
  const apres = fs.statSync(f).size; avantTot += avant; apresTot += apres;
  console.log(`${path.basename(f)} : ${textures.length} textures (${Object.entries(bilan).map(([k, v]) => v + ' ' + k).join(', ')}) ; ${(avant / 1e6).toFixed(1)} → ${(apres / 1e6).toFixed(1)} Mo`);
}
console.log(`Total : ${(avantTot / 1e6).toFixed(1)} → ${(apresTot / 1e6).toFixed(1)} Mo`);
