// effets.js (v63) : effets d'image pour le réalisme (plan « expérience, réalisme et appareils », lot 3).
//  - occlusion ambiante (N8AO, d'après la profondeur seulement : pas de deuxième rendu de la scène) : ombres de contact
//    sous les machines, au pied des parois, dans les recoins du châssis ; à demi-définition, lissée en suivant la profondeur ;
//  - halo léger autour des lampes et des projecteurs (seules les sources très claires débordent) ;
//  - anticrénelage SMAA (le rendu passe par des images intermédiaires : l'anticrénelage matériel ne s'applique plus),
//    qui enlève aussi le scintillement du treillis.
// Ordinateur (qualité haute ou maximale) seulement ; tablette, téléphone et qualité économie gardent le rendu direct.
// Le rendu reste le même rendu : les effets ne changent ni la scène ni la simulation.
import * as THREE from '../vendor/three.module.min.js';
import { EffectComposer } from '../vendor/postprocessing/EffectComposer.js';
import { OutputPass } from '../vendor/postprocessing/OutputPass.js';
import { SMAAPass } from '../vendor/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from '../vendor/postprocessing/UnrealBloomPass.js';
import { N8AOPass } from '../vendor/postprocessing/N8AO.js';

/** Carte graphique intégrée d'un portable (Intel, AMD Vega/Radeon Graphics intégrée) : occlusion plus légère. */
function integree(renderer) {
  try {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    const nom = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return /Intel|Iris|UHD|HD Graphics|Radeon\(TM\) Graphics|Radeon Graphics|Vega \d|SwiftShader|llvmpipe/i.test(nom || '');
  } catch (_) { return true; }
}

export function creeEffets(renderer, scene, camera, { max = false } = {}) {
  const leger = !max && integree(renderer);
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  const w = innerWidth, h = innerHeight;

  const ao = new N8AOPass(scene, camera, w, h);
  Object.assign(ao.configuration, {
    aoRadius: 0.9,            // m : recoins à l'échelle d'une machine
    distanceFalloff: 0.6,
    intensity: 2.2,
    color: new THREE.Color(0x000000),
    halfRes: true, depthAwareUpsampling: true,
    aoSamples: leger ? 8 : 16, denoiseSamples: leger ? 4 : 8, denoiseRadius: leger ? 10 : 12,
    gammaCorrection: false,   // l'image reste linéaire : OutputPass fait la courbe de tons et le sRGB
  });
  composer.addPass(ao);

  // halo : seuil haut, rayon court, faible (ampoules, verres de projecteur, lampe frontale des travailleurs)
  const halo = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.22, 0.35, 0.92);
  composer.addPass(halo);
  composer.addPass(new OutputPass());
  const smaa = new SMAAPass(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
  composer.addPass(smaa);

  const majTaille = () => { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight); };
  majTaille();
  return {
    leger,
    rend() { composer.render(); },
    majTaille,
    ao, halo, composer,
  };
}
