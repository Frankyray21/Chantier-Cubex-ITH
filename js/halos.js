// halos.js : éblouissement des lampes de la galerie (projecteurs, ampoules, lampes de casque).
// Une lampe de travail éblouit : sa lumière déborde autour d'elle dans l'œil (photos de terrain : ce ne sont pas de
// simples taches blanches). Rien n'est dessiné dans l'air : (v82) la v69 y ajoutait la lumière que la poussière renvoie,
// et l'on voyait un cône blanc pendre sous chaque projecteur, une boule autour de chaque ampoule et de chaque casque.
// Deux chemins de rendu, un même résultat à l'écran :
//  - avec les effets d'image (ordinateur), le flou lumineux d'effets.js étale lui-même les sources très claires : rien
//    n'est dessiné ici ;
//  - en dessin direct (tablette, téléphone, ordinateur sans effets), l'image est déjà en tons d'écran et rien ne vient
//    après : chaque lampe porte un carré tourné vers la caméra, où le shader ajoute l'éblouissement de sa source
//    (EBLOUISSEMENT_GLSL) et calcule ce que la courbe de tons aurait donné sur un fond sombre de galerie (voir PIXEL).
// Un seul appel de dessin pour toutes les lampes, aucune texture.
import * as THREE from '../vendor/three.module.min.js';

export const MAX_HALOS = 16;
// Éclat (lumière réelle) d'un fond sombre de galerie, celui qu'on a le plus souvent derrière une lampe : la voûte.
// Il donne environ 40 sur 255 à l'écran.
export const FOND = 0.045;

// Part de la source qu'on voit, d'après le cosinus de l'angle entre l'axe de la lampe et nous : de face, le verre entier ; de
// côté, sa tranche (il dépasse du boîtier de 2 cm, scene.js) ; de derrière, le boîtier cache tout.
export const VUE_GLSL = /* glsl */`
float partVue(float c) {
  return max(c, 0.0) + 0.12 * sqrt(max(1.0 - c * c, 0.0)) * smoothstep(-0.5, 0.0, c);
}`;

const SOMMET = VUE_GLSL + /* glsl */`
attribute vec3 iPos;    // lampe (monde)
attribute vec4 iAxe;    // direction de la lampe (monde), avance vers la caméra (m)
attribute vec4 iCoul;   // couleur × éclat de ce qui brille dans la lampe (verre, ampoule, lentille), rayon du carré (m)
attribute vec2 iSource; // aire de ce qui brille (m²) ; 1 : il se voit de face seulement (verre, lentille), 0 : de partout (ampoule)
uniform vec2 uBrume;
varying vec3 vP;
varying vec3 vL;
varying vec4 vCoul;
varying float vOm;      // angle solide sous lequel la caméra voit la source (sr)
void main() {
  vec3 L = (viewMatrix * vec4(iPos, 1.0)).xyz;
  float R = iCoul.a, d = max(length(L), 1e-4);
  vec3 w = L / d;
  // carré perpendiculaire à la direction de la lampe ; il couvre juste la boule de rayon R vue de la caméra
  vec3 u = normalize(cross(w, vec3(0.0, 1.0, 0.0)) + vec3(1e-5, 0.0, 0.0)), v = cross(u, w);
  float cote = R * d / sqrt(max(d * d - R * R, 0.2 * R * R));
  vec3 p = L + (u * position.x + v * position.y) * cote;
  float face = iSource.y > 0.5 ? partVue(-dot(mat3(viewMatrix) * iAxe.xyz, w)) : 1.0;
  // tout près (moins de 1,6 R), l'éblouissement s'efface : la caméra n'entre jamais dans le carré ; au loin, la brume l'éteint
  float fondu = smoothstep(0.9 * R, 1.6 * R, d) * (1.0 - smoothstep(uBrume.x, uBrume.y, d));
  if (iCoul.r + iCoul.g + iCoul.b <= 0.0 || face <= 0.0) fondu = 0.0;   // lampe éteinte (son porteur est rangé) ou vue de dos : rien à dessiner
  vP = p; vL = L; vCoul = vec4(iCoul.rgb * fondu, R); vOm = iSource.x * face / (d * d);
  // dessiné un peu devant la lampe, à la même place à l'écran : il passe devant le verre et le boîtier
  p *= 1.0 - min(iAxe.w, 0.5 * d) / d;
  gl_Position = fondu > 0.0 ? projectionMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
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
varying vec3 vP;
varying vec3 vL;
varying vec4 vCoul;
varying float vOm;
${EBLOUISSEMENT_GLSL}
void main() {
  #ifdef TONE_MAPPING
  vec3 v = normalize(vP);
  float tm = dot(vL, v);                              // le long du rayon, distance du point le plus proche de la lampe
  vec3 q = v * tm - vL;                               // de la lampe à ce point
  float h2 = dot(q, q), k = 1.0 - h2 / (vCoul.a * vCoul.a);
  if (k <= 0.0) discard;
  // l'éblouissement ne dépend que de l'écart à la source, le même dans toutes les directions ; k : pas de bord visible
  vec3 lueur = vCoul.rgb * (eblouissement(h2 / max(tm * tm, 1e-6), vOm) * k * k);
  // L'image de l'écran est déjà passée par la courbe de tons : on ne peut plus lui ajouter de la lumière réelle. Le
  // shader calcule donc ce que la courbe de tons donne sur un fond sombre de galerie (FOND), avec et sans la lueur, et
  // le mélange « écran » (image + lueur × (1 − image)) rend exactement cet écart sur un tel fond. Sur un fond noir ou
  // jusqu'à deux fois plus clair, l'écart avec le calcul exact reste sous un dixième ; sur un fond très clair, la lueur
  // est un peu trop forte, là où elle se voit le moins.
  vec3 sans = linearToOutputTexel(vec4(toneMapping(vec3(${FOND})), 1.0)).rgb;
  vec3 avec = linearToOutputTexel(vec4(toneMapping(lueur + ${FOND}), 1.0)).rgb;
  gl_FragColor = vec4(max(avec - sans, 0.0) / (1.0 - sans), 1.0);
  #else
  discard;   // effets d'image : le flou lumineux fait l'éblouissement (rien n'est dessiné, voir onBeforeRender)
  #endif
}`;

const _p = new THREE.Vector3(), _a = new THREE.Vector3();

export class Halos {
  // brume : [début, fin] du brouillard de la scène (m)
  constructor({ brume = [26, 48] } = {}) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(MAX_HALOS * 3), 3);
    this.axe = new THREE.InstancedBufferAttribute(new Float32Array(MAX_HALOS * 4), 4);
    this.coul = new THREE.InstancedBufferAttribute(new Float32Array(MAX_HALOS * 4), 4);
    this.source = new THREE.InstancedBufferAttribute(new Float32Array(MAX_HALOS * 2), 2);
    g.setAttribute('iPos', this.pos); g.setAttribute('iAxe', this.axe); g.setAttribute('iCoul', this.coul); g.setAttribute('iSource', this.source);
    g.instanceCount = 0;
    this.materiau = new THREE.ShaderMaterial({
      name: 'Halos_Lampes', vertexShader: SOMMET, fragmentShader: PIXEL,
      uniforms: { uBrume: { value: new THREE.Vector2(brume[0], brume[1]) } },
      // mélange « écran » : image + lueur × (1 − image)
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor,
      transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    });
    const m = this.objet = new THREE.Mesh(g, this.materiau);
    m.name = 'Halos_Lampes'; m.frustumCulled = false; m.renderOrder = 50; m.castShadow = m.receiveShadow = false;
    m.raycast = () => {};                                   // jamais pointé
    // dessiné à l'écran seulement ; avec les effets d'image, aucun appel de dessin (même condition que TONE_MAPPING dans le shader)
    m.onBeforeRender = renderer => { g.instanceCount = renderer.getRenderTarget() === null && renderer.toneMapping !== THREE.NoToneMapping ? this.lampes.length : 0; };
    Object.assign(m.userData, { sansRelief: true, anime: true, halo: true });
    this.lampes = []; this.portees = [];
  }

  // Ajoute une lampe. position, axe : repère du monde, ou repère de « suit » (un objet ou un os qui la porte).
  //   axe : direction de la lampe (null : lampe nue, elle montre sa source de partout ; sinon, de face seulement) ;
  //   rayon : au-delà, rien n'est dessiné (m) ; avance : dessiné tant de mètres devant la lampe ; source : { eclat, aire }
  //   de ce qui brille dans la lampe (verre, ampoule, lentille : éclat du matériau en lumière réelle, 1 = blanc d'écran ;
  //   aire en m²).
  ajoute({ position, axe = null, couleur = 0xffffff, rayon = 1, avance = 0.15, suit = null, source }) {
    const i = this.lampes.length; if (i >= MAX_HALOS) { console.warn('halos : trop de lampes'); return -1; }
    const c = new THREE.Color(couleur), k = source.eclat / Math.max(c.r, c.g, c.b);
    const l = { i, position: position.clone(), axe: axe ? axe.clone().normalize() : null, suit, couleur: [c.r * k, c.g * k, c.b * k], allumee: true };
    this.lampes.push(l); if (suit) this.portees.push(l);
    this.coul.setXYZW(i, ...l.couleur, rayon);
    this.axe.setW(i, avance);
    this.source.setXY(i, source.aire, axe ? 1 : 0);
    this.place(l);
    this.objet.geometry.instanceCount = this.lampes.length;
    this.pos.needsUpdate = this.axe.needsUpdate = this.coul.needsUpdate = this.source.needsUpdate = true;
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
