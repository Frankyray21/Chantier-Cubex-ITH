// acier.js (v82) : l'acier et la peinture du chantier sont neufs et un peu sales (règle de François) ; jamais orangés.
// Les modèles du lot de sécurité, du train de forage et des raccords arrivaient avec de la rouille peinte dans leurs
// textures : couvercle de monterie jaune à grandes plaques brunes, casings, couvercle de trou, boîte de cadenassage…
//  - tôle peinte ou acier d'une seule teinte : la texture est refaite ici (teinte de la peinture saine d'origine, un voile
//    de poussière de roc par plages) ; une seule petite image par teinte, au lieu de trois textures par matériau ;
//  - acier nu dont la texture porte plusieurs zones (filet, fourreau, dedans) : elle reste, lue en gris. Une tache de
//    rouille devient une salissure grise.
//  - tiges jaunes du rack : la texture reste, mais l'ocre et ses taches brunes redeviennent jaunes (sous les ampoules, elles
//    se lisaient orange).
// Le rack à tiges (rack.js) prend le même acier. Aucun objet ni aucun appel de dessin de plus.
import * as THREE from '../vendor/three.module.min.js';

const ACIER = [139, 142, 146], POUSSIERE = [124, 122, 118], CLAIRE = [190, 186, 178];   // (claire : sur l'orange, la grise ferait brun)
// matériau des modèles → teinte (sRGB), rugosité, métal
const TOLE = { rugosite: 0.55, metal: 0.05 }, NU = { rugosite: 0.6, metal: 0.4 };
export const TEINTES = {
  M_Monterie_Jaune: { t: [208, 167, 38], ...TOLE }, M_Monterie_Dessous: { t: [208, 167, 38], ...TOLE },
  M_Casing_Rouge_0: { t: [163, 37, 40], ...TOLE }, M_Casing_Rouge_1: { t: [163, 37, 40], ...TOLE }, M_Casing_Rouge_2: { t: [163, 37, 40], ...TOLE },
  M_Boite_Cadenassage: { t: [163, 37, 40], ...TOLE },
  M_Casing_Dedans: { t: ACIER, ...NU }, M_Couvercle_Trou: { t: ACIER, ...NU },
  M_Bloc_Carter: { t: [68, 70, 73], ...TOLE },
  'M_AEE_orange-peint': { t: [208, 87, 31], sale: CLAIRE, ...TOLE }, 'M_AEE_gris-peint': { t: [128, 135, 144], ...TOLE },
};
export const EN_GRIS = new Set(['M_CasseBit_6po', 'M_Train_casse', 'M_Train_acier-chariot', 'M_AEE_acier-zingue', 'M_DriverSub_6po', 'M_Marteau_6po', 'M_Bit_6po', 'M_Bit_10po']);
export const JAUNES = new Set(['M_Tige_5pi_Jaune']);
/** Retouche d'une couleur de texture dans le shader (lumière réelle). gris : sa clarté seule ; jaune : assez de vert pour ne jamais tirer sur l'orange. */
export const RETOUCHES = {
  gris: 'diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))) * vec3(0.98, 1.0, 1.03);',
  jaune: 'diffuseColor.g = max(diffuseColor.g, 0.66 * diffuseColor.r);',
};

// bruit de valeur qui se répète sans couture tous les « p » carreaux
const h = (x, y, g) => { const s = Math.sin(x * 127.1 + y * 311.7 + g * 74.7) * 43758.5453; return s - Math.floor(s); };
function bruit(x, y, p, g) {
  const xi = Math.floor(x), yi = Math.floor(y), a = x - xi, b = y - yi, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), c = (i, j) => h((xi + i) % p, (yi + j) % p, g);
  return (c(0, 0) * (1 - u) + c(1, 0) * u) * (1 - v) + (c(0, 1) * (1 - u) + c(1, 1) * u) * v;
}
// poussière (0 à 0,35) et grain (0,97 à 1,03) de chaque point : calculés une fois, les mêmes pour toutes les teintes
let trame = null;
function plages(n) {
  if (trame?.n === n) return trame;
  trame = { n, sale: new Float32Array(n * n), grain: new Float32Array(n * n) };
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const u = x / n, v = y / n, f = 0.55 * bruit(u * 4, v * 4, 4, 1) + 0.3 * bruit(u * 9, v * 9, 9, 2) + 0.15 * bruit(u * 24, v * 24, 24, 3);
    trame.sale[i] = Math.min(0.35, Math.max(0, f - 0.42) * 1.6); trame.grain[i] = 0.97 + 0.06 * h(x, y, 5);
  }
  return trame;
}
/** Tôle neuve et un peu sale : n × n points (RGBA) de la teinte t, ternie par plages de poussière de roc (35 % au plus). */
export function pixelsNeufs({ t, sale: p = POUSSIERE }, n = 256) {
  const d = new Uint8ClampedArray(n * n * 4), { sale, grain } = plages(n);
  for (let i = 0; i < sale.length; i++) {
    for (let k = 0; k < 3; k++) d[i * 4 + k] = (t[k] * (1 - sale[i]) + p[k] * sale[i]) * grain[i];
    d[i * 4 + 3] = 255;
  }
  return d;
}
const textures = new Map();
function texture(r) {
  const cle = r.t.join(); if (textures.has(cle)) return textures.get(cle);
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), img = g.createImageData(n, n); img.data.set(pixelsNeufs(r, n)); g.putImageData(img, 0, 0);
  const x = new THREE.CanvasTexture(c); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4;
  textures.set(cle, x); return x;
}
/** Acier nu du rack à tiges (rack.js). */
export const acierNeuf = () => new THREE.MeshStandardMaterial({ map: texture({ t: ACIER }), roughness: NU.rugosite, metalness: NU.metal, name: 'Acier_Neuf' });

const materiaux = racine => { const s = new Set(); racine.traverse(o => { for (const m of [o.material].flat()) if (m) s.add(m); }); return s; };

/** Remet à neuf les matériaux d'un modèle qui vient d'être chargé (scene.js, charge). */
export function remetANeuf(racine) {
  for (const m of materiaux(racine)) {
    const r = TEINTES[m.name];
    if (r) {
      const anciennes = new Set([m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap].filter(Boolean));
      m.map = texture(r); m.normalMap = m.roughnessMap = m.metalnessMap = m.aoMap = null;
      m.color.set(0xffffff); m.roughness = r.rugosite; m.metalness = r.metal; m.needsUpdate = true;
      for (const x of anciennes) x.dispose();
    } else if (EN_GRIS.has(m.name) || JAUNES.has(m.name)) {
      // rien d'autre ne change : la même texture, sans sa rouille
      const quoi = JAUNES.has(m.name) ? 'jaune' : 'gris';
      m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n  ${RETOUCHES[quoi]}`); };
      m.customProgramCacheKey = () => 'acier-' + quoi; m.needsUpdate = true;
    }
  }
}

/** Train de tiges au mât (pieces-3d : finition calculée par le shader) : ni rouille ni éclats, l'acier nu est gris. */
export function trainNeuf(racine, finition) {
  for (const m of materiaux(racine)) {
    const f = m.userData.fin; if (!f?.rust && !f?.wear) continue;
    if (m.metalness >= 0.5) { const c = m.color; c.setScalar(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b); }
    finition(m, 'paint', { ...f, rust: 0, wear: 0 });
  }
}
