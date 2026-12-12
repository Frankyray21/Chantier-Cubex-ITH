// halos.js — (v69) halo des lampes de la galerie.
// L'air d'une mine n'est jamais limpide : poussière en suspension, brume d'eau du forage. Autour de chaque lampe, cet
// air renvoie un peu de lumière vers l'œil : un halo, et un léger voile dans le cône des projecteurs (photos de
// terrain : les lampes de travail éblouissent, elles ne sont pas de simples taches blanches).
// Chaque lampe porte un carré tourné vers la caméra. Pour chaque pixel, le shader calcule la lumière diffusée le long
// du rayon de vue : l'intégrale exacte de 1/d² (d : distance à la lampe) sur le tronçon du rayon qui traverse le cône
// éclairé, bornée à une boule autour de la lampe. Vue de l'intérieur du cône, la lampe est donc entourée d'un grand
// halo ; vue de côté, on devine le début du faisceau ; vue de derrière, presque rien. Un seul appel de dessin pour
// toutes les lampes, aucune texture, rien d'autre ne change dans la scène.
// Deux chemins de rendu, un même résultat à l'écran :
//  - avec les effets d'image (ordinateur), le halo s'ajoute en lumière réelle à l'image intermédiaire ; la courbe de
//    tons et le flou lumineux (l'éblouissement autour des sources très claires) viennent après, dans effets.js ;
//  - en dessin direct (tablette, téléphone, ordinateur sans effets), l'image est déjà en tons d'écran et rien ne vient
//    après : le shader ajoute lui-même l'éblouissement des sources (EBLOUISSEMENT_GLSL) et calcule ce que la courbe de
//    tons aurait donné sur un fond sombre de galerie (voir PIXEL).
import * as THREE from '../vendor/three.module.min.js';

export const MAX_HALOS = 16;
// Part de la lumière renvoyée par mètre d'air traversé (σ / 4π) : air de galerie un peu chargé, loin du brouillard.
export const DIFFUSION = 0.0005;
const COEUR = 0.05;   // m : en deçà, le halo ne monte plus (taille de la source)
const AVANT = 0.6;    // part de la diffusion vers l'avant (0 : la même dans tous les sens)
// Éclat (lumière réelle) d'un fond sombre de galerie, celui qu'on a le plus souvent derrière une lampe : la voûte.
// Il donne environ 40 sur 255 à l'écran. Sert au dessin direct et à l'occlusion ambiante (voir PIXEL).
export const FOND = 0.045;

const SOMMET = /* glsl */`
attribute vec3 iPos;    // lampe (monde)
attribute vec4 iAxe;    // axe du cône (monde), avance vers la caméra (m)
attribute vec4 iCoul;   // couleur × force, rayon de la boule (m)
attribute vec3 iCone;   // cosinus de trois cônes emboîtés, du bord au cœur du faisceau (−2 : lampe nue, éclaire partout)
attribute vec2 iSource; // ce qui brille dans la lampe (verre, ampoule, lentille) : éclat, aire (m²) ; 0 : rien
uniform vec2 uBrume;
varying vec3 vP;
varying vec3 vL;
varying vec3 vA;
varying vec4 vCoul;
varying vec3 vCone;
varying vec4 vSource;   // couleur × éclat de la source, angle solide sous lequel la caméra la voit (sr)
void main() {
  vec3 L = (viewMatrix * vec4(iPos, 1.0)).xyz;
  float R = iCoul.a, d = max(length(L), 1e-4);
  vec3 w = L / d;
  // carré perpendiculaire à la direction de la lampe ; il couvre juste la boule de rayon R vue de la caméra
  vec3 u = normalize(cross(w, vec3(0.0, 1.0, 0.0)) + vec3(1e-5, 0.0, 0.0)), v = cross(u, w);
  float cote = R * d / sqrt(max(d * d - R * R, 0.2 * R * R));
  vec3 p = L + (u * position.x + v * position.y) * cote;
  // tout près (moins de 1,6 R), le halo s'efface : la caméra n'entre jamais dans la boule ; au loin, la brume l'éteint
  float fondu = smoothstep(0.9 * R, 1.6 * R, d) * (1.0 - smoothstep(uBrume.x, uBrume.y, d));
  if (iCoul.r + iCoul.g + iCoul.b <= 0.0) fondu = 0.0;     // lampe éteinte (son porteur est rangé) : rien à dessiner
  vP = p; vL = L; vA = mat3(viewMatrix) * iAxe.xyz; vCoul = vec4(iCoul.rgb * fondu, R); vCone = iCone;
  // la source se voit de partout (ampoule nue) ou de face seulement (verre d'un projecteur, lentille d'une lampe)
  float face = iCone.x < -1.5 ? 1.0 : max(-dot(vA, w), 0.0), clair = max(iCoul.r, max(iCoul.g, iCoul.b));
  vSource = vec4(clair > 0.0 ? iCoul.rgb * (iSource.x * fondu / clair) : vec3(0.0), iSource.y * face / (d * d));
  // dessiné un peu devant la lampe, à la même place à l'écran : il passe devant le verre et le boîtier
  p *= 1.0 - min(iAxe.w, 0.5 * d) / d;
  gl_Position = fondu > 0.0 ? projectionMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

// Les deux fonctions du calcul (essais/halos.test.mjs les compare à une intégration pas à pas).
export const INTEGRALE_GLSL = /* glsl */`
// Lumière diffusée sur le tronçon [s0, s1] du rayon (points q + s v, s = 0 au plus près de la lampe), × h :
// ∫ ds h / (h² + s²) = atan(s1/h) − atan(s0/h), plus un terme qui favorise la lumière renvoyée vers l'avant
// (poussière et gouttelettes diffusent surtout dans le sens du faisceau : on est ébloui en regardant vers la lampe
// depuis la zone éclairée, beaucoup moins en regardant le faisceau s'éloigner).
float diffusion(float h, float s0, float s1) {
  return atan(s1 / h) - atan(s0 / h) + ${AVANT.toFixed(2)} * h * (inversesqrt(h * h + s1 * s1) - inversesqrt(h * h + s0 * s0));
}
// Le même tronçon, réduit à ce qui est dans le cône d'axe a et de cosinus c. A = q·a, B = v·a, h2 = |q|².
float troncon(float c, float A, float B, float h, float h2, float s0, float s1) {
  float qa = B * B - c * c; if (abs(qa) < 1e-6) qa = 1e-6;
  float qb = A * B, qc = A * A - c * c * h2, disc = qb * qb - qa * qc;
  if (disc <= 0.0) return 0.0;                       // le rayon passe à côté du cône
  float rd = sqrt(disc);
  if (qa > 0.0) {                                     // le rayon entre dans le cône et n'en ressort pas
    if (B > 0.0) s0 = max(s0, (-qb + rd) / qa); else s1 = min(s1, (-qb - rd) / qa);
  } else {                                            // le rayon traverse le cône de part en part
    if (A <= 0.0) return 0.0;                         // (c'était le cône opposé)
    s0 = max(s0, (-qb + rd) / qa); s1 = min(s1, (-qb - rd) / qa);
  }
  return s1 > s0 ? diffusion(h, s0, s1) : 0.0;
}`;

// Éblouissement autour d'une source très claire, pour le dessin direct (essais/halos.test.mjs).
// Avec les effets d'image, un flou lumineux étale ce qui dépasse le blanc : cinq images de plus en plus floues de la
// source, ajoutées à l'image (UnrealBloomPass, force 0,22, rayon 0,35 dans effets.js). En dessin direct, ce flou
// n'existe pas et un verre de projecteur resterait un rectangle blanc aux bords nets. Cette fonction en donne
// l'équivalent pour une petite source : la part de son éclat ajoutée à un pixel, selon l'écart entre le rayon de vue et
// la source (t2 : tangente au carré) et l'angle solide de la source (om, en stéradians). Quatre niveaux de flou (le
// cinquième ajoute moins d'un niveau d'écran) :
//   s2 : étalement du niveau (tangente au carré), d'après les noyaux du flou pour une fenêtre de 720 points de haut ;
//   c : sa part de l'éclat, ajustée sur les captures d'ordinateur (verre d'un projecteur à 3,8 m, ampoule à 3,6 m,
//       halo coupé) : le calcul retrouve le flou mesuré à un cinquième près, de 12 à 120 points de la source.
// Une source plus grande que le flou d'un niveau garde son éclat (om / (2π s2 + om) tend vers 1) et s'étale d'autant.
export const EBLOUISSEMENT_GLSL = /* glsl */`
float niveauFlou(float t2, float om, float s2, float c) {
  return c * om / (6.2832 * s2 + om) * exp(-t2 / (2.0 * s2 + 0.15915 * om));
}
float eblouissement(float t2, float om) {
  return niveauFlou(t2, om, 2.953e-5, 0.158) + niveauFlou(t2, om, 3.725e-4, 0.100)
       + niveauFlou(t2, om, 3.202e-3, 0.091) + niveauFlou(t2, om, 2.2357e-2, 0.119);
}`;

const PIXEL = /* glsl */`
uniform float uGain;
varying vec3 vP;
varying vec3 vL;
varying vec3 vA;
varying vec4 vCoul;
varying vec3 vCone;
varying vec4 vSource;
${INTEGRALE_GLSL}
${EBLOUISSEMENT_GLSL}
void main() {
  vec3 v = normalize(vP);
  float tm = dot(vL, v);                              // le long du rayon, distance du point le plus proche de la lampe
  vec3 q = v * tm - vL;                               // de la lampe à ce point
  float R = vCoul.a, h2 = dot(q, q), k = 1.0 - h2 / (R * R);
  if (k <= 0.0) discard;
  float demi = sqrt(R * R - h2), s0 = max(-demi, -tm), s1 = demi;
  float h = sqrt(max(h2, ${(COEUR * COEUR).toFixed(6)})), I;
  if (vCone.x < -1.5) I = diffusion(h, s0, s1);
  else {
    float A = dot(q, vA), B = dot(v, vA);
    // trois cônes emboîtés : le bord du faisceau est doux, comme celui du projecteur
    I = (troncon(vCone.x, A, B, h, h2, s0, s1) + troncon(vCone.y, A, B, h, h2, s0, s1) + troncon(vCone.z, A, B, h, h2, s0, s1)) / 3.0;
  }
  // k : la boule n'a pas de bord visible
  vec3 lueur = vCoul.rgb * (uGain * I / h * k * k);
  #ifdef TONE_MAPPING
  // Dessin direct à l'écran (tablette, téléphone, ordinateur sans effets d'image). Rien ne vient après ce dessin :
  // l'éblouissement autour de la source s'ajoute ici, en lumière réelle.
  lueur += vSource.rgb * (eblouissement(h2 / max(tm * tm, 1e-6), vSource.a) * k * k);
  // L'image de l'écran est déjà passée par la courbe de tons : on ne peut plus lui ajouter de la lumière réelle. Le
  // shader calcule donc ce que la courbe de tons donne sur un fond sombre de galerie (FOND), avec et sans le halo, et
  // le mélange « écran » (voir onBeforeRender : image + halo × (1 − image)) rend exactement cet écart sur un tel
  // fond. Sur un fond noir ou jusqu'à deux fois plus clair, l'écart avec le calcul exact reste sous un dixième ; sur
  // un fond très clair, le halo est un peu trop fort, là où il se voit le moins.
  vec3 sans = linearToOutputTexel(vec4(toneMapping(vec3(${FOND})), 1.0)).rgb;
  vec3 avec = linearToOutputTexel(vec4(toneMapping(lueur + ${FOND}), 1.0)).rgb;
  gl_FragColor = vec4(max(avec - sans, 0.0) / (1.0 - sans), 1.0);
  #else
  // Avec les effets d'image : lumière réelle, ajoutée à l'image intermédiaire. Le quatrième nombre ne change pas
  // l'image (le mélange garde celui du fond, voir blendEquationAlpha). Il sert à l'occlusion ambiante, qui s'efface
  // derrière ce qui est translucide en proportion de ce nombre : là où le halo domine l'image (tout près de la
  // lampe), les ombres de contact du roc derrière ne l'assombrissent pas ; là où il est faible, elles restent
  // entières. C'est la part du halo dans le pixel, sur un fond sombre de galerie.
  float part = max(lueur.r, max(lueur.g, lueur.b));
  gl_FragColor = vec4(lueur, part / (part + ${FOND}));
  #include <colorspace_fragment>
  #endif
}`;

const _p = new THREE.Vector3(), _a = new THREE.Vector3();

export class Halos {
  // brume : [début, fin] du brouillard de la scène (m) ; gain : force d'ensemble
  constructor({ brume = [26, 48], gain = 1 } = {}) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(MAX_HALOS * 3), 3);
    this.axe = new THREE.InstancedBufferAttribute(new Float32Array(MAX_HALOS * 4), 4);
    this.coul = new THREE.InstancedBufferAttribute(new Float32Array(MAX_HALOS * 4), 4);
    this.cone = new THREE.InstancedBufferAttribute(new Float32Array(MAX_HALOS * 3), 3);
    this.source = new THREE.InstancedBufferAttribute(new Float32Array(MAX_HALOS * 2), 2);
    g.setAttribute('iPos', this.pos); g.setAttribute('iAxe', this.axe); g.setAttribute('iCoul', this.coul); g.setAttribute('iCone', this.cone);
    g.setAttribute('iSource', this.source);
    g.instanceCount = 0;
    this.materiau = new THREE.ShaderMaterial({
      name: 'Halos_Lampes', vertexShader: SOMMET, fragmentShader: PIXEL,
      uniforms: { uBrume: { value: new THREE.Vector2(brume[0], brume[1]) }, uGain: { value: gain } },
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.MaxEquation,   // le quatrième nombre de l'image garde le plus grand des deux (voir PIXEL)
      transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    });
    const m = this.objet = new THREE.Mesh(g, this.materiau);
    m.name = 'Halos_Lampes'; m.frustumCulled = false; m.renderOrder = 50; m.castShadow = m.receiveShadow = false;
    m.raycast = () => {};                                   // jamais pointé
    // avec les effets d'image, le halo s'ajoute en lumière réelle (image intermédiaire) ; à l'écran, mélange « écran »
    // (image + halo × (1 − image)). Même condition que TONE_MAPPING dans le shader.
    m.onBeforeRender = (renderer) => {
      const direct = renderer.getRenderTarget() === null && renderer.toneMapping !== THREE.NoToneMapping;
      this.materiau.blendSrc = direct ? THREE.OneMinusDstColorFactor : THREE.OneFactor;
    };
    Object.assign(m.userData, { sansRelief: true, anime: true, halo: true });
    this.lampes = []; this.portees = [];
  }

  // Ajoute une lampe. position, axe : repère du monde, ou repère de « suit » (un objet ou un os qui la porte).
  //   axe : direction du faisceau (null : lampe nue) ; bord, coeur : demi-angles du cône (rad) ; force : intensité de
  //   la lampe (candelas, comme les lumières de la scène) ; rayon : boule où l'air diffuse (m) ; avance : dessiné tant
  //   de mètres devant la lampe ; source : { eclat, aire } de ce qui brille dans la lampe (verre, ampoule, lentille :
  //   éclat du matériau en lumière réelle, 1 = blanc d'écran ; aire en m²), pour l'éblouissement en dessin direct.
  //   Une lampe à faisceau montre sa source de face seulement, une lampe nue de partout.
  ajoute({ position, axe = null, bord = Math.PI / 2, coeur = bord * 0.7, couleur = 0xffffff, force = 1, rayon = 1, avance = 0.15, suit = null, source = null }) {
    const i = this.lampes.length; if (i >= MAX_HALOS) { console.warn('halos : trop de lampes'); return -1; }
    const c = new THREE.Color(couleur), k = force * DIFFUSION;
    const l = { i, position: position.clone(), axe: axe ? axe.clone().normalize() : null, suit, couleur: [c.r * k, c.g * k, c.b * k], allumee: true };
    this.lampes.push(l); if (suit) this.portees.push(l);
    this.coul.setXYZW(i, c.r * k, c.g * k, c.b * k, rayon);
    this.cone.setXYZ(i, axe ? Math.cos(bord) : -2, axe ? Math.cos((bord + coeur) / 2) : -2, axe ? Math.cos(coeur) : -2);
    this.axe.setW(i, avance);
    this.source.setXY(i, source ? source.eclat : 0, source ? source.aire : 0);
    this.place(l);
    this.objet.geometry.instanceCount = this.lampes.length;
    this.pos.needsUpdate = this.axe.needsUpdate = this.coul.needsUpdate = this.cone.needsUpdate = this.source.needsUpdate = true;
    return i;
  }

  place(l) {
    _p.copy(l.position); if (l.suit) _p.applyMatrix4(l.suit.matrixWorld);
    this.pos.setXYZ(l.i, _p.x, _p.y, _p.z);
    if (l.axe) { _a.copy(l.axe); if (l.suit) _a.transformDirection(l.suit.matrixWorld); this.axe.setXYZ(l.i, _a.x, _a.y, _a.z); }
    else this.axe.setXYZ(l.i, 0, -1, 0);
  }

  // à chaque image : les lampes portées (casque d'un travailleur) suivent leur porteur, et s'éteignent avec lui quand
  // il est rangé (retiré de la scène dans « Aménager » : l'objet reste, caché ; sa lampe ne doit pas flotter en l'air)
  maj() {
    if (!this.portees.length) return;
    for (const l of this.portees) {
      let vu = true; for (let o = l.suit; o; o = o.parent) if (!o.visible) { vu = false; break; }
      if (vu !== l.allumee) {
        l.allumee = vu;
        this.coul.setXYZ(l.i, vu ? l.couleur[0] : 0, vu ? l.couleur[1] : 0, vu ? l.couleur[2] : 0); this.coul.needsUpdate = true;
      }
      if (vu) { l.suit.updateWorldMatrix(true, false); this.place(l); }
    }
    this.pos.needsUpdate = this.axe.needsUpdate = true;
  }
}
