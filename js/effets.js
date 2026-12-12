// effets.js (v63) : effets d'image pour le réalisme (plan « expérience, réalisme et appareils », lot 3).
//  - occlusion ambiante (N8AO, d'après la profondeur seulement : pas de deuxième rendu de la scène) : ombres de contact
//    sous les machines, au pied des parois, dans les recoins du châssis ; à demi-définition, lissée en suivant la profondeur ;
//  - halo léger autour des lampes et des projecteurs (seules les sources très claires débordent) ;
//  - anticrénelage SMAA (le rendu passe par des images intermédiaires : l'anticrénelage matériel ne s'applique plus),
//    qui enlève aussi le scintillement du treillis.
// Ordinateur (qualité haute ou maximale) seulement ; tablette, téléphone et qualité économie gardent le rendu direct.
// Le rendu reste le même rendu : les effets ne changent ni la scène ni la simulation.
// (v71) Garde avant le halo : un point de l'image qui n'est pas un nombre (triangle aplati dessiné par la carte
// graphique, voir normales.js) serait étalé par le halo sur toute l'image, noire le temps d'une image. Il est remplacé
// par la moyenne de ses voisins. Règle : tout flou sur une image demi-flottante passe après cette garde.
import * as THREE from '../vendor/three.module.min.js';
import { EffectComposer } from '../vendor/postprocessing/EffectComposer.js';
import { OutputPass } from '../vendor/postprocessing/OutputPass.js';
import { SMAAPass } from '../vendor/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from '../vendor/postprocessing/UnrealBloomPass.js';
import { N8AOPass } from '../vendor/postprocessing/N8AO.js';
import { ShaderPass } from '../vendor/postprocessing/ShaderPass.js';

/**
 * Plafond des couleurs avant le halo. La scène monte haut de plein droit : 1 541 pour une lampe de casque vue de face
 * à 35 cm (mesuré, v71). 16 384 est le plus haut plafond rond qui ne peut pas déborder plus loin : le halo ajoute au
 * plus 0,66 fois la valeur d'un point (cinq niveaux de flou), et 1,66 × 16 384 reste sous 65 504, la plus grande
 * valeur d'une image demi-flottante. Au-delà, l'addition donnerait l'infini, puis une image noire.
 */
export const PLAFOND = 16384;

// Garde : un point qui n'est pas une couleur (non numérique, infini, ou franchement négatif) prend la moyenne de ses
// voisins valides. Sans voisin valide (cœur d'une lampe qui dépasse la plus grande valeur de l'image, regardée de tout
// près) : l'infini devient le plafond, le reste devient noir. Toutes les couleurs sortent entre 0 et le plafond.
// Lecture au point près (texelFetch) : un point valide sous le plafond sort tel qu'il est entré.
export const GARDE = {
  name: 'GardeNombres',
  uniforms: { tDiffuse: { value: null }, plafond: { value: PLAFOND } },
  vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
    uniform highp sampler2D tDiffuse; uniform float plafond;
    bool invalide(vec4 c) {
      ivec4 e = floatBitsToInt(c) & 0x7f800000;
      return e.r == 0x7f800000 || e.g == 0x7f800000 || e.b == 0x7f800000 || e.a == 0x7f800000 || min(c.r, min(c.g, c.b)) < -1.0;
    }
    float borne(float x) {
      int b = floatBitsToInt(x);
      bool nonNumerique = (b & 0x7f800000) == 0x7f800000 && (b & 0x007fffff) != 0;
      return nonNumerique ? 0.0 : clamp(x, 0.0, plafond);
    }
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy), fin = textureSize(tDiffuse, 0) - 1;
      vec4 c = texelFetch(tDiffuse, p, 0);
      if (invalide(c)) {
        vec4 s = vec4(0.0); float n = 0.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec4 v = texelFetch(tDiffuse, clamp(p + ivec2(i, j), ivec2(0), fin), 0);
          if (!invalide(v)) { s += v; n += 1.0; }
        }
        c = n > 0.0 ? s / n : vec4(borne(c.r), borne(c.g), borne(c.b), 1.0);
      }
      gl_FragColor = vec4(clamp(c.rgb, 0.0, plafond), c.a);
    }`,
};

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
  const garde = new ShaderPass(GARDE);   // (v71) avant le halo, voir en tête
  composer.addPass(garde);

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
    ao, halo, garde, composer,
  };
}
