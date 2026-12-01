// Occlusion ambiante de la Cubex, cuite dans Unreal Engine (GeometryScript) depuis la géométrie détaillée
// (outil : C:/IA/banc/cubex3d/cuisson, prep.mjs → ue/cuisson.py → post.mjs).
// Rien n'est ajouté à la géométrie du jeu : chaque sommet reçoit seulement un attribut aAO (3 × Uint16) :
//   grandes faces (≥ 25 cm²) : x, y = UV dans l'atlas modeles/ao/cubex_ao.jpg, z = 1 (lire la texture) ;
//   autres faces             : z = occlusion du sommet (0 = aucune, < 1).
// Le shader d'usure (p3d/viewer/usure-shader.js) l'applique ; sans attribut, la valeur par défaut (0) = aucune occlusion.
import * as THREE from 'three';
import { AO_UNIFORMS } from './p3d/viewer/usure-shader.js';

const DOSSIER = 'modeles/ao/';

/** Charge les fichiers cuits (null si absents ou si le navigateur ne sait pas décompresser). */
export async function chargeAO() {
  try {
    if (typeof DecompressionStream === 'undefined') return null;
    const [json, bin, tex] = await Promise.all([
      fetch(DOSSIER + 'cubex_ao.json').then((r) => (r.ok ? r.json() : null)),
      // gzip décompressé ici, sauf si le serveur l'a déjà fait (en-tête Content-Encoding)
      fetch(DOSSIER + 'cubex_ao.bin.gz').then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => {
        if (!b || new Uint8Array(b, 0, 2)[0] !== 0x1f || new Uint8Array(b, 0, 2)[1] !== 0x8b) return b;
        return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      }),
      new THREE.TextureLoader().loadAsync(DOSSIER + 'cubex_ao.jpg'),
    ]);
    if (!json || !bin) return null;
    tex.flipY = false; tex.colorSpace = THREE.NoColorSpace;
    tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return { json, bin, tex };
  } catch (e) {
    console.warn('Occlusion cuite non chargée :', e);
    return null;
  }
}

/**
 * Pose l'attribut aAO sur les maillages de la Cubex, dans le même ordre que l'outil de cuisson
 * (à appeler juste après usureCubex, avant tout déplacement des pièces). Retourne true si appliqué.
 */
export function appliqueAO(racine, ao) {
  if (!ao) return false;
  const maillages = [];
  racine.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh) maillages.push(o); });
  const { json, bin, tex } = ao;
  // Contrôle : même nombre de maillages et de sommets que la Cubex cuite, sinon on n'applique rien.
  if (maillages.length !== json.maillages || maillages.some((o, i) => o.geometry.attributes.position.count !== json.compte[i])) {
    console.warn('Occlusion cuite : la Cubex a changé depuis la cuisson, occlusion ignorée.');
    return false;
  }
  const dv = new DataView(bin);
  const total = dv.getUint32(4, true), nGr = dv.getUint32(8, true), taille = dv.getUint32(12, true);
  const occ = new Uint8Array(bin, 16, total);
  const attrs = [];
  let base = 0;
  for (const o of maillages) {
    const n = o.geometry.attributes.position.count, a = new Uint16Array(n * 3);
    for (let v = 0; v < n; v++) a[v * 3 + 2] = occ[base + v] * 257 * 0.999;   // < 1 : valeur par sommet
    attrs.push(a); base += n;
  }
  const off = 16 + total, k16 = 65535 / (16 * taille);
  for (let k = 0; k < nGr; k++) {
    const p = off + k * 18, i = dv.getUint16(p, true), t = dv.getUint32(p + 2, true), a = attrs[i];
    for (let j = 0; j < 3; j++) {
      const s = (t * 3 + j) * 3;
      a[s] = Math.round(dv.getUint16(p + 6 + j * 4, true) * k16);
      a[s + 1] = Math.round(dv.getUint16(p + 8 + j * 4, true) * k16);
      a[s + 2] = 65535;                                                     // = 1 : lire l'atlas
    }
  }
  maillages.forEach((o, i) => o.geometry.setAttribute('aAO', new THREE.BufferAttribute(attrs[i], 3, true)));
  AO_UNIFORMS.uAOTex.value = tex;
  AO_UNIFORMS.uAOReg.value.z = 1;
  return true;
}

/** Active ou coupe l'occlusion cuite (comparaison avant / après). */
export function regleAO(actif) { AO_UNIFORMS.uAOReg.value.z = actif ? 1 : 0; }
