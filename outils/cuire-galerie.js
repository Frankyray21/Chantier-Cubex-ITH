// cuire-galerie.js : cuit la galerie générée (js/galerie.js) en GLB pour Unreal, à l'endroit exact du jeu.
// Utilisation (page du jeu chargée, console ou Playwright) :
//   const m = await import('./outils/cuire-galerie.js'); const glb = await m.cuire(window.__cubex.ch);
// Rend { roc, treillis, boulons } (ArrayBuffer GLB) :
//   roc      : SM_Galerie_Roc (parois, voûte et fonds ; couleur cuite dans les couleurs de sommet, en linéaire) ;
//   treillis : SM_Galerie_Treillis (feuilles drapées, texture de fils avec alpha : matériau masqué, deux faces) ;
//   boulons  : SM_Galerie_Boulons (plaques carrées 15 cm + écrous, rondelles et bouts de tige, 2 matériaux).
// Repère : celui des GLB du jeu (posés à l'origine, mètres) ; Unreal les lit au même endroit que les autres détails.
import * as THREE from '../vendor/three.module.min.js';
import { GLTFExporter } from './GLTFExporter.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const exporte = (obj) => new Promise((ok, ko) => new GLTFExporter().parse(obj, ok, ko, { binary: true }));

// instances → un seul maillage (Unreal n'a pas besoin d'EXT_mesh_gpu_instancing)
function aplatit(im) {
  const m = new THREE.Matrix4(), l = [];
  for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); l.push(im.geometry.clone().applyMatrix4(m)); }
  return mergeGeometries(l);
}

export async function cuire(ch) {
  const g = ch.galerie;
  // roc : matériau simple (le grain fin du jeu est refait dans le matériau Unreal, voir creer_galerie.py)
  const roc = new THREE.Mesh(g.roc.geometry, new THREE.MeshStandardMaterial({ name: 'M_Galerie_Roc', vertexColors: true, roughness: 0.9 }));
  roc.name = 'SM_Galerie_Roc';
  const mt = g.treillis.material;
  const tr = new THREE.Mesh(g.treillis.geometry, new THREE.MeshStandardMaterial({ name: 'M_Galerie_Treillis', map: mt.map, vertexColors: true,
    alphaTest: 0.35, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.55 }));
  tr.name = 'SM_Galerie_Treillis';
  const bo = new THREE.Group(); bo.name = 'SM_Galerie_Boulons';
  const pl = new THREE.Mesh(aplatit(g.plaques), new THREE.MeshStandardMaterial({ name: 'M_Galerie_Plaque', color: g.plaques.material.color, metalness: 0.55, roughness: 0.6 }));
  const ec = new THREE.Mesh(aplatit(g.ecrous), new THREE.MeshStandardMaterial({ name: 'M_Galerie_Ecrou', color: g.ecrous.material.color, metalness: 0.7, roughness: 0.5 }));
  pl.name = 'Plaques'; ec.name = 'Ecrous'; bo.add(pl, ec);
  return { roc: await exporte(roc), treillis: await exporte(tr), boulons: await exporte(bo) };
}
