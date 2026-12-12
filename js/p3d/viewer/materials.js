import * as THREE from 'three';
import { USURE_VERT_PARS, USURE_VERT, USURE_FRAG_PARS, USURE_FRAG, USURE_METAL, USURE_CC, USURE_AO, AO_UNIFORMS, SALETE_UNIFORMS } from './usure-shader.js';

// Palette d'après la photo de couverture (F01) et les rendus du manuel : rouge
// MRI, chenilles jaunes, moteur bleu, acier, laiton. Chaque matériau a une
// finition physique : peinture vernie (peau d'orange, ondulation de tôle,
// brillance inégale), acier usiné ou brossé, chrome dur, fonte et alu coulés
// (grain), caoutchouc mat, verre. Le relief de surface est calculé en
// projection triplanaire dans le repère de la pièce (échelle réelle en mètres,
// sans dépendre des UV) à partir d'une seule petite texture de bruit partagée.
// Les matériaux sont partagés entre les pièces ; la mise en évidence utilise
// des variantes clonées et mises en cache.

// Finitions : fine = relief fin (peau d'orange, grain), wave = ondulation
// large (tôle, coulée), rough = variation de rugosité, tint = variation de
// teinte (salissure légère), fs / cs = fréquence du relief fin / large (1/m),
// stretch = étirement du relief fin (brossage), env = gain des reflets du
// studio (les métaux reçoivent des réflecteurs, comme en photo produit).
const FIN = {
  // Peinture sur tôle : peau d'orange et ondulation discrètes (une tôle peinte
  // reste lisse en photo ; un relief marqué ferait « peinture martelée »).
  paint: { fine: 0.018, wave: 0.005, rough: 0.16, tint: 0.07, fs: 14, cs: 0.9, env: 1 },
  // Peinture écaillée : taches de rouille où la peinture a sauté. rust = part de la surface
  // touchée (0 à 1, à peu près), rs = fréquence des taches (1/m).
  paintRust: { fine: 0.018, wave: 0.005, rough: 0.16, tint: 0.07, fs: 14, cs: 0.9, env: 1, rust: 0.28, rs: 13 },
  // Usure (réglage wear de withFinish, 0 à 1) : peinture partie par frottement, acier à nu, par
  // plaques et surtout là où l'attribut aWear du maillage (0 à 1 par sommet : arêtes, bouts) est élevé.
  paintSatin: { fine: 0.026, wave: 0.007, rough: 0.2, tint: 0.09, fs: 14, cs: 0.9, env: 1 },
  // Peinture noire : se lit surtout par ses reflets (réflecteurs renforcés).
  paintDark: { fine: 0.02, wave: 0.005, rough: 0.16, tint: 0.07, fs: 14, cs: 0.9, env: 1.8 },
  machined: { fine: 0.05, wave: 0.006, rough: 0.14, tint: 0.05, fs: 9, cs: 1.6, stretch: 7, env: 2.1 },
  chrome: { fine: 0.006, wave: 0.002, rough: 0.03, tint: 0.02, fs: 9, cs: 1.6, env: 2.4 },
  cast: { fine: 0.13, wave: 0.02, rough: 0.22, tint: 0.1, fs: 26, cs: 1.5, env: 1.6 },
  rubber: { fine: 0.12, wave: 0.02, rough: 0.12, tint: 0.08, fs: 30, cs: 1.2, env: 1.5 },
  plastic: { fine: 0.04, wave: 0.01, rough: 0.12, tint: 0.05, fs: 20, cs: 1.2, env: 1.1 },
  // Acier bruni des outils de forage : grain très fin, reflets renforcés (pièce sombre).
  oxide: { fine: 0.03, wave: 0.004, rough: 0.12, tint: 0.04, fs: 30, cs: 1.6, env: 1.9 },
  // Bois de construction : surface sciée (bois brut) ou rabotée, taches et
  // teinte inégales ; roche de galerie : relief marqué, mate.
  // grain : veines du bois le long de la pièce (attribut aGrain = axe de la pièce), bois de bout plus foncé.
  wood: { fine: 0.08, wave: 0.02, rough: 0.25, tint: 0.3, fs: 24, cs: 2.4, env: 0.45, grain: 0.42 },
  woodPlaned: { fine: 0.03, wave: 0.008, rough: 0.18, tint: 0.2, fs: 24, cs: 2.4, env: 0.5, grain: 0.3 },
  rock: { fine: 0.3, wave: 0.12, rough: 0.2, tint: 0.22, fs: 9, cs: 0.7, env: 0.35 },
};

// Peinture industrielle vernie (polyuréthane) : base satinée + vernis brillant.
const PAINT = { metalness: 0, roughness: 0.42, specularIntensity: 1, clearcoat: 0.75, clearcoatRoughness: 0.14, fin: 'paint' };
const defs = {
  red: { ...PAINT, color: 0xb5121a },
  redDark: { ...PAINT, color: 0x7a0c12, roughness: 0.46 },
  // Rouge Machines Roger d'une Cubex en service (photos de terrain 2026-08) : plus sombre, vernis terni.
  rougeMine: { ...PAINT, color: 0x8f1519, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.3 },
  // Moteur électrique de la Cubex : vert-gris (photo de terrain 20260915_094547).
  vertMoteur: { ...PAINT, color: 0x5c6a60, roughness: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.35, fin: 'paintSatin' },
  // Rouge d'un outil qui a servi : peinture écaillée par endroits, acier rouillé dessous.
  redRust: { ...PAINT, color: 0xb5121a, fin: 'paintRust' },
  // rouge orangé des foreuses de Machines Roger (photo d'une DU311 devant l'atelier, 2026-12-04)
  rougeMRI: { ...PAINT, color: 0xd0421f },
  // Noir : gris très sombre verni ; les reflets du studio dessinent les faces.
  black: { ...PAINT, color: 0x2c2e33, roughness: 0.42, clearcoat: 0.85, clearcoatRoughness: 0.16, fin: 'paintDark' },
  rubber: { color: 0x1f2022, metalness: 0, roughness: 0.78, specularIntensity: 0.55, fin: 'rubber' },
  charcoal: { color: 0x3c3f44, metalness: 0.45, roughness: 0.5, fin: 'cast' },
  yellow: { ...PAINT, color: 0xe0c812 },
  safety: { ...PAINT, color: 0xf0b400 },
  blue: { ...PAINT, color: 0x1b7096 },
  // Bleu Usinage Marcotte (STM-1500, photo de couverture du manuel).
  umBlue: { ...PAINT, color: 0x2a7cc4 },
  // Bleu roi des pompes American Manufacturing (photos du manuel AL0918B).
  bleuRoi: { ...PAINT, color: 0x1c4c9c },
  // Acier usiné / brossé (axes, tôles nues, visserie brute).
  steel: { color: 0xb9bdc2, metalness: 1, roughness: 0.3, fin: 'machined' },
  // Chrome dur des tiges de vérin : reflets nets.
  chrome: { color: 0xdadde0, metalness: 1, roughness: 0.045, fin: 'chrome' },
  // Acier bruni / phosphaté.
  darkSteel: { color: 0x4f545a, metalness: 0.85, roughness: 0.42, fin: 'machined' },
  brass: { color: 0xd8b062, metalness: 1, roughness: 0.28, fin: 'machined' },
  grey: { ...PAINT, color: 0x9da2a8, roughness: 0.5, clearcoat: 0.5, fin: 'paintSatin' },
  lightGrey: { ...PAINT, color: 0xcfd2d5, roughness: 0.5, clearcoat: 0.45, fin: 'paintSatin' },
  orange: { ...PAINT, color: 0xd8701c },
  cream: { color: 0xe2d9a4, metalness: 0, roughness: 0.82, fin: 'rubber' },
  green: { ...PAINT, color: 0x258c45 },
  white: { ...PAINT, color: 0xeeeeea, roughness: 0.38 },
  copper: { color: 0xc8805a, metalness: 1, roughness: 0.3, fin: 'machined' },
  glass: { color: 0xdbeeff, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.22, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.02, ior: 1.5 },
  lamp: { color: 0xfff6d0, emissive: 0xffe9a0, emissiveIntensity: 0.9, roughness: 0.25 },
  // Lentilles de gyrophare (orange, translucide) et de feu arrière (rouge).
  lampAmber: { color: 0xffa21a, emissive: 0xff8400, emissiveIntensity: 0.6, roughness: 0.22, transparent: true, opacity: 0.88 },
  lampRed: { color: 0xc8141c, emissive: 0x9a0008, emissiveIntensity: 0.55, roughness: 0.22 },
  // Finitions supplémentaires disponibles pour les modèles.
  castIron: { color: 0x5d6166, metalness: 0.6, roughness: 0.68, fin: 'cast' },
  castAlu: { color: 0xb8bcc0, metalness: 0.85, roughness: 0.5, fin: 'cast' },
  zinc: { color: 0xc6ccd2, metalness: 1, roughness: 0.34, fin: 'machined' },
  // (jeu v66) Câbles électriques sous gaine gris pâle des boîtes de jonction (photos de terrain 2026-08-26).
  cableGris: { color: 0x8e908c, metalness: 0, roughness: 0.58, specularIntensity: 0.6, clearcoat: 0.2, clearcoatRoughness: 0.45, fin: 'rubber' },
  hose: { color: 0x1c1d1f, metalness: 0, roughness: 0.62, specularIntensity: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.5, fin: 'rubber' },
  plastic: { color: 0x2b2d30, metalness: 0, roughness: 0.5, fin: 'plastic' },
  // Acier bruni / phosphaté des outils de forage (Epiroc) : très sombre mais métallique.
  blackOxide: { color: 0x1e2023, metalness: 0.75, roughness: 0.32, fin: 'oxide' },
  gunmetal: { color: 0x2c2f33, metalness: 0.8, roughness: 0.38, fin: 'oxide' },
  // Fonte / alu peints en noir (carters de pompe, moteurs hydrauliques).
  // Bois (planchers de foreuse) : brut scié, raboté (2 × 4), coins.
  wood: { color: 0xb38c5c, metalness: 0, roughness: 0.86, fin: 'wood' },
  woodDark: { color: 0x8f6e48, metalness: 0, roughness: 0.9, fin: 'wood' },
  woodLight: { color: 0xc9a46e, metalness: 0, roughness: 0.84, fin: 'wood' },
  woodGrey: { color: 0x9a8a72, metalness: 0, roughness: 0.92, fin: 'wood' },
  woodPlaned: { color: 0xd6b88a, metalness: 0, roughness: 0.7, fin: 'woodPlaned' },
  woodWedge: { color: 0xcda873, metalness: 0, roughness: 0.75, fin: 'woodPlaned' },
  // Galerie souterraine : roche, sol de roche concassée, peinture de marquage fluo.
  rock: { color: 0x474a4e, metalness: 0, roughness: 0.92, fin: 'rock' },
  rockFloor: { color: 0x3d3f42, metalness: 0, roughness: 0.95, fin: 'rock' },
  fluoRed: { color: 0xff3020, emissive: 0x5a0800, emissiveIntensity: 1, roughness: 0.6 },
  fluoOrange: { color: 0xff7a10, emissive: 0x4a1800, emissiveIntensity: 1, roughness: 0.55 },
  // Tiges de forage usagées : acier terni, brun de rouille plus ou moins marqué.
  // Mat, en éclairage diffus simple (lambert) : 184 tiges empilées couvrent l'écran sur 8 épaisseurs,
  // et le matériau physique à relief coûtait à lui seul les trois quarts du temps de rendu.
  rodWorn: { color: 0x62574e, lambert: true },
  rodRust: { color: 0x7a4e35, lambert: true },
  rodRustDark: { color: 0x52382a, lambert: true },
  rodDull: { color: 0x53524f, lambert: true },
  // Repères de mesure du montage par étapes : vert = permis, zones translucides.
  repereVert: { color: 0x2fd06a, emissive: 0x0c5a26, emissiveIntensity: 1, roughness: 0.55 },
  zoneVerte: { color: 0x35d06a, emissive: 0x0c5a26, emissiveIntensity: 0.7, roughness: 0.7, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide },
  zoneRouge: { color: 0xff4030, emissive: 0x5a0800, emissiveIntensity: 0.7, roughness: 0.7, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide },
  // Chaîne de transport (grade 70) : chromate jaune terni.
  chaineOr: { color: 0xa98a3c, metalness: 1, roughness: 0.46, fin: 'machined' },
  // Boulon à œil forgé (photo de la procédure) : acier brut, bruni.
  boulonForge: { color: 0x8e7359, metalness: 0.55, roughness: 0.66, fin: 'cast' },
  // Travailleur (silhouette sobre) : combinaison, bandes réfléchissantes, gants, peau.
  tissuOrange: { color: 0xd9641a, metalness: 0, roughness: 0.92, fin: 'rubber' },
  bandeReflet: { color: 0xdfe36a, emissive: 0x4a4d10, emissiveIntensity: 0.55, metalness: 0, roughness: 0.55 },
  gantBleu: { color: 0x2a5aa8, metalness: 0, roughness: 0.85, fin: 'rubber' },
  peau: { color: 0xc9a184, metalness: 0, roughness: 0.78 },
  blackCast: { color: 0x2a2c30, metalness: 0.1, roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.35, fin: 'paintDark' },};

// ------------------------------------------------------- relief de surface

let SURF_TEX = null;
/**
 * Texture de bruit périodique 128×128, générée une fois :
 * R, G = pente d'un relief (somme d'octaves), B = taches larges, A = grain fin.
 */
function surfaceTexture() {
  if (SURF_TEX) return SURF_TEX;
  const N = 128;
  let s = 0x2f6b9d;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Bruit de valeur périodique (p cellules par tuile), interpolation quintique.
  const layer = (p) => {
    const lat = new Float32Array(p * p).map(rnd);
    const out = new Float32Array(N * N);
    const q = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const fx = (i / N) * p, fy = (j / N) * p;
        const ix = Math.floor(fx), iy = Math.floor(fy);
        const tx = q(fx - ix), ty = q(fy - iy);
        const x0 = ix % p, x1 = (ix + 1) % p, y0 = iy % p, y1 = (iy + 1) % p;
        const a = lat[y0 * p + x0], b = lat[y0 * p + x1], c = lat[y1 * p + x0], d = lat[y1 * p + x1];
        out[j * N + i] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
      }
    }
    return out;
  };
  const sum = (specs) => {
    const out = new Float32Array(N * N);
    for (const [p, w] of specs) {
      const l = layer(p);
      for (let k = 0; k < out.length; k++) out[k] += l[k] * w;
    }
    return out;
  };
  const norm = (a) => {
    let lo = Infinity, hi = -Infinity;
    for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return a.map((v) => (v - lo) / (hi - lo || 1));
  };
  const H = sum([[8, 1], [16, 0.55], [32, 0.25]]);
  const B = norm(sum([[2, 1], [4, 0.6], [8, 0.25]]));
  const A = norm(sum([[32, 1], [64, 0.5]]));
  const gx = new Float32Array(N * N), gy = new Float32Array(N * N);
  let gmax = 0;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      gx[k] = H[j * N + ((i + 1) % N)] - H[j * N + ((i - 1 + N) % N)];
      gy[k] = H[((j + 1) % N) * N + i] - H[((j - 1 + N) % N) * N + i];
      gmax = Math.max(gmax, Math.abs(gx[k]), Math.abs(gy[k]));
    }
  }
  const data = new Uint8Array(N * N * 4);
  for (let k = 0; k < N * N; k++) {
    data[k * 4] = Math.round((gx[k] / gmax * 0.5 + 0.5) * 255);
    data[k * 4 + 1] = Math.round((gy[k] / gmax * 0.5 + 0.5) * 255);
    data[k * 4 + 2] = Math.round(B[k] * 255);
    data[k * 4 + 3] = Math.round(A[k] * 255);
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  SURF_TEX = tex;
  return tex;
}

// (jeu v68) Repère d'origine des pièces regroupées. Le relief, le grain et l'usure sont lus dans le repère de la pièce
// (position et normale de l'objet). Quand le jeu réunit plusieurs pièces en un seul maillage (scene.js, fusionneCorps),
// chaque sommet garde le numéro de son repère d'origine (attribut aSurfI) et la table uSurfRep donne, par numéro, la
// matrice qui y ramène : une ligne par repère, 3 texels = les 3 lignes d'une matrice 3 × 4 (repère du maillage → repère
// de la pièce). Le motif reste ainsi exactement où il était sur chaque pièce. Géométrie sans cet attribut (toutes les
// autres) : aucune lecture de la table, rien ne change.
// Le numéro est rangé décalé de 16 (repère n → n + 16, sans repère → 0). Une géométrie sans l'attribut lit la valeur
// courante de WebGL pour cet emplacement : 0 en temps normal, mais three y écrit 1 quand un ShaderMaterial utilise une
// couleur par sommet absente de sa géométrie (defaultAttributeValues), et l'emplacement dépend du pilote graphique.
// Avec le décalage, ni 0 ni 1 ne peuvent passer pour un repère.
export const DECALAGE_REPERE = 16;
const REPERE_NUL = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
function tableReperes(data, n) {
  const t = new THREE.DataTexture(data, 3, n, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}
const SURF_REPERES = { value: tableReperes(new Float32Array(REPERE_NUL), 1) };
/** Table des repères d'origine : matrices (Matrix4, repère du maillage regroupé → repère de la pièce), numérotées à partir de 1. */
export function reperesSurface(matrices) {
  const n = matrices.length + 1, d = new Float32Array(n * 12);
  d.set(REPERE_NUL, 0);
  matrices.forEach((m, i) => {
    const e = m.elements, o = (i + 1) * 12;
    for (let r = 0; r < 3; r++) { d[o + r * 4] = e[r]; d[o + r * 4 + 1] = e[4 + r]; d[o + r * 4 + 2] = e[8 + r]; d[o + r * 4 + 3] = e[12 + r]; }
  });
  SURF_REPERES.value.dispose();
  SURF_REPERES.value = tableReperes(d, n);
}

const SURF_VERT_PARS = /* glsl */`#include <common>
varying vec3 vSurfP;
varying vec3 vSurfN;
varying mat3 vSurfM;
attribute float aSurfI;
uniform highp sampler2D uSurfRep;`;

const SURF_VERT = /* glsl */`#include <begin_vertex>
vSurfP = position;
vSurfN = objectNormal;
vSurfM = normalMatrix;
if ( aSurfI > 15.5 ) {
  int sRi = int( aSurfI - 15.5 );
  vec4 sR0 = texelFetch( uSurfRep, ivec2( 0, sRi ), 0 );
  vec4 sR1 = texelFetch( uSurfRep, ivec2( 1, sRi ), 0 );
  vec4 sR2 = texelFetch( uSurfRep, ivec2( 2, sRi ), 0 );
  vec4 sRp = vec4( position, 1.0 );
  vSurfP = vec3( dot( sR0, sRp ), dot( sR1, sRp ), dot( sR2, sRp ) );
  vSurfN = vec3( dot( sR0.xyz, objectNormal ), dot( sR1.xyz, objectNormal ), dot( sR2.xyz, objectNormal ) );
  vSurfM = normalMatrix * mat3( sR0.xyz, sR1.xyz, sR2.xyz );
}
#ifdef USE_INSTANCING
  vSurfM = normalMatrix * mat3( instanceMatrix );
#endif`;

const SURF_FRAG_PARS = /* glsl */`#include <common>
varying vec3 vSurfP;
varying vec3 vSurfN;
varying mat3 vSurfM;
uniform sampler2D uSurfTex;
uniform vec4 uSurfAmp;   // fin, large, rugosité, teinte
uniform vec3 uSurfFreq;  // fréquence fine, large, étirement
uniform float uSurfEnv;  // gain des reflets du studio
// Pente 3D (repère pièce) d'un échantillon triplanaire : plans YZ, XZ, XY.
vec3 surfGrad(vec4 x, vec4 y, vec4 z, vec3 w) {
  vec2 a = x.rg * 2.0 - 1.0, b = y.rg * 2.0 - 1.0, c = z.rg * 2.0 - 1.0;
  return w.x * vec3(0.0, a.y, a.x) + w.y * vec3(b.x, 0.0, b.y) + w.z * vec3(c.x, c.y, 0.0);
}`;

// Échantillons triplanaires (relief fin étiré pour le brossage, relief large),
// puis teinte, rugosité ; la normale est inclinée après le calcul de base.
const SURF_FRAG = /* glsl */`
vec3 sN = normalize( vSurfN );
vec3 sW = pow( abs( sN ), vec3( 4.0 ) );
sW /= ( sW.x + sW.y + sW.z + 1e-5 );
vec3 sP = vSurfP;
vec2 sF = vec2( uSurfFreq.x * uSurfFreq.z, uSurfFreq.x );
vec4 fX = texture2D( uSurfTex, sP.zy * sF );
vec4 fY = texture2D( uSurfTex, sP.xz * sF );
vec4 fZ = texture2D( uSurfTex, sP.xy * sF );
vec4 cX = texture2D( uSurfTex, sP.zy * uSurfFreq.y + 0.31 );
vec4 cY = texture2D( uSurfTex, sP.xz * uSurfFreq.y + 0.57 );
vec4 cZ = texture2D( uSurfTex, sP.xy * uSurfFreq.y + 0.13 );
float sBlot = dot( sW, vec3( cX.b, cY.b, cZ.b ) ) - 0.5;
float sGrain = dot( sW, vec3( fX.a, fY.a, fZ.a ) ) - 0.5;
vec3 sGradO = surfGrad( fX, fY, fZ, sW ) * uSurfAmp.x + surfGrad( cX, cY, cZ, sW ) * uSurfAmp.y;
sGradO -= sN * dot( sGradO, sN );
vec3 sDelta = vSurfM * ( - sGradO );
diffuseColor.rgb *= 1.0 + uSurfAmp.w * ( sBlot * 1.2 + sGrain * 0.4 );
#include <roughnessmap_fragment>
roughnessFactor = clamp( roughnessFactor * ( 1.0 + uSurfAmp.z * ( sBlot * 1.6 + sGrain * 0.8 ) ), 0.02, 1.0 );`;

// Usure (finition avec wear) : la peinture est partie où le champ (attribut aWear du maillage
// + taches) dépasse le seuil ; il reste l'acier, gris sombre, sans vernis. Rien sur les faces de coupe.
const WEAR_FRAG = /* glsl */`
vec4 wX = texture2D( uSurfTex, sP.zy * 23.0 + 0.41 );
vec4 wY = texture2D( uSurfTex, sP.xz * 23.0 + 0.09 );
vec4 wZ = texture2D( uSurfTex, sP.xy * 23.0 + 0.77 );
float wB = dot( sW, vec3( wX.b, wY.b, wZ.b ) );
float wA = dot( sW, vec3( wX.a, wY.a, wZ.a ) );
float wField = vWear + ( wB - 0.5 ) * 0.9 + ( wA - 0.5 ) * 0.3;
float wSeuil = 1.05 - uSurfWear;
float sWear = smoothstep( wSeuil, wSeuil + 0.05, wField ) * ( gl_FrontFacing ? 1.0 : 0.0 );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.2, 0.185, 0.17 ) * ( 0.8 + 0.5 * wA ), sWear );
roughnessFactor = mix( roughnessFactor, 0.5, sWear );`;

// Rouille (finition avec rust) : taches aux bords déchiquetés, brun mat et rugueux, auréole
// ternie autour ; rien sur les faces de coupe (faces arrière), qui gardent la teinte de la pièce.
const RUST_FRAG = /* glsl */`
vec4 rX = texture2D( uSurfTex, sP.zy * uSurfRust.y + 0.23 );
vec4 rY = texture2D( uSurfTex, sP.xz * uSurfRust.y + 0.71 );
vec4 rZ = texture2D( uSurfTex, sP.xy * uSurfRust.y + 0.47 );
// Second relevé, plus large et tourné : les taches ne se répètent pas le long d'une pièce.
vec2 rG = vec2( 0.37, 0.43 ) * uSurfRust.y;
vec4 qX = texture2D( uSurfTex, sP.yz * rG + 0.61 );
vec4 qY = texture2D( uSurfTex, sP.zx * rG + 0.17 );
vec4 qZ = texture2D( uSurfTex, sP.yx * rG + 0.83 );
float rB = dot( sW, vec3( rX.b, rY.b, rZ.b ) );
float qB = dot( sW, vec3( qX.b, qY.b, qZ.b ) );
float rA = dot( sW, vec3( rX.a, rY.a, rZ.a ) );
float rField = 0.5 + ( rB + qB - 1.0 ) * 0.8 + ( rA - 0.5 ) * 0.14 + sGrain * 0.06;
float rSeuil = 1.0 - uSurfRust.x;
float rFace = gl_FrontFacing ? 1.0 : 0.0;
float sRust = smoothstep( rSeuil, rSeuil + 0.035, rField ) * rFace;
float rHalo = smoothstep( rSeuil - 0.08, rSeuil, rField ) * rFace - sRust;
vec3 rCol = mix( vec3( 0.032, 0.014, 0.008 ), vec3( 0.125, 0.043, 0.016 ), clamp( rA * 1.4 - 0.2 + sGrain, 0.0, 1.0 ) );
diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 0.55 + vec3( 0.03, 0.01, 0.0 ), rHalo * 0.8 );
diffuseColor.rgb = mix( diffuseColor.rgb, rCol, sRust );
roughnessFactor = mix( roughnessFactor, 0.94, sRust );
sDelta *= 1.0 + 5.0 * sRust;`;

/** Injecte le relief de surface dans un shader standard / physique. */
const GRAIN_VERT = /* glsl */`
attribute vec3 aGrain;
varying vec3 vGrain;`;
// Veines : bandes étirées le long de l'axe de la pièce, ondulées ; bois de bout plus foncé.
const GRAIN_FRAG = /* glsl */`
if ( dot( vGrain, vGrain ) > 0.5 ) {
  vec3 gA = normalize( vGrain );
  float gL = dot( sP, gA );
  vec3 gC = sP - gA * gL;
  float gX = gC.x + gC.y + gC.z;
  float gWob = texture2D( uSurfTex, vec2( gL * 0.18, gX * 1.7 ) ).b;
  float gLines = texture2D( uSurfTex, vec2( gL * 0.09, gX * 13.0 + gWob * 0.2 ) ).a;
  float gRings = 0.5 + 0.5 * sin( gX * 310.0 + gWob * 3.5 );
  float gFig = mix( gLines, gRings, 0.5 );
  float gEnd = smoothstep( 0.8, 0.95, abs( dot( sN, gA ) ) );
  // Bois de bout : cernes concentriques autour d'un cœur décentré, plus foncé.
  float gEndRings = 0.5 + 0.5 * sin( length( gC + vec3( 0.035, 0.02, 0.03 ) ) * 380.0 + gWob * 4.0 );
  diffuseColor.rgb *= mix( 1.0 + uSurfGrain * ( gFig - 0.5 ) * 1.6, 0.7 + 0.16 * gEndRings, gEnd );
  roughnessFactor = clamp( roughnessFactor * ( 1.0 + 0.25 * ( gFig - 0.5 ) ), 0.02, 1.0 );
}`;

function injectSurface(shader, fin) {
  shader.uniforms.uSurfTex = { value: surfaceTexture() };
  shader.uniforms.uSurfRep = SURF_REPERES;
  shader.uniforms.uSurfGrain = { value: fin.grain || 0 };
  shader.uniforms.uSurfAmp = { value: new THREE.Vector4(fin.fine, fin.wave, fin.rough, fin.tint) };
  shader.uniforms.uSurfFreq = { value: new THREE.Vector3(fin.fs, fin.cs, fin.stretch || 1) };
  shader.uniforms.uSurfEnv = { value: fin.env ?? 1 };
  const G = !!fin.grain;
  const R = !!fin.rust;
  const W = !!fin.wear;
  if (R) shader.uniforms.uSurfRust = { value: new THREE.Vector2(fin.rust, fin.rs || 9) };
  if (W) shader.uniforms.uSurfWear = { value: fin.wear };
  // Usure de chantier (usure.js) : l'uniforme est partagé avec fin.usure (réglable après coup).
  const U = !!fin.usure;
  if (U) shader.uniforms.uUsure = fin.usure.uniform || (fin.usure.uniform = { value: new THREE.Vector4(...fin.usure.v) });
  // Occlusion cuite et saleté lavable (jeu Cubex) : uniformes communs à tous les matériaux usés, sans effet ailleurs.
  if (U) Object.assign(shader.uniforms, AO_UNIFORMS, SALETE_UNIFORMS);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', SURF_VERT_PARS + (G ? GRAIN_VERT : '') + (W ? '\nattribute float aWear;\nvarying float vWear;' : '') + (U ? USURE_VERT_PARS : ''))
    .replace('#include <begin_vertex>', SURF_VERT + (G ? '\nvGrain = aGrain;' : '') + (W ? '\nvWear = aWear;' : '') + (U ? USURE_VERT : ''));
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', SURF_FRAG_PARS + (G ? '\nvarying vec3 vGrain;\nuniform float uSurfGrain;' : '') + (R ? '\nuniform vec2 uSurfRust;' : '') + (W ? '\nvarying float vWear;\nuniform float uSurfWear;' : '') + (U ? USURE_FRAG_PARS : ''))
    .replace('#include <roughnessmap_fragment>', SURF_FRAG + (G ? GRAIN_FRAG : '') + (W ? WEAR_FRAG : '') + (R ? RUST_FRAG : '') + (U ? USURE_FRAG : ''))
    // Acier à nu sous la peinture usée : métallique ; la rouille, elle, ne l'est jamais.
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>${W ? '\nmetalnessFactor = mix( metalnessFactor, 0.85, sWear );' : ''}${R ? '\nmetalnessFactor *= 1.0 - sRust;' : ''}${U ? USURE_METAL : ''}`)
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>${U ? USURE_AO : ''}`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize( normal + faceDirection * sDelta );`)
    .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>
#ifdef USE_CLEARCOAT
  clearcoatNormal = normalize( clearcoatNormal + faceDirection * sDelta * 1.3 );
#endif`)
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
#if defined( RE_IndirectSpecular )
  radiance *= uSurfEnv;
#endif`)
    .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.clearcoatRoughness = clamp( material.clearcoatRoughness * ( 1.0 + uSurfAmp.z * 2.5 * sBlot ), 0.02, 1.0 );${R ? '\n  material.clearcoat *= 1.0 - sRust;' : ''}${W ? '\n  material.clearcoat *= 1.0 - sWear;' : ''}${U ? USURE_CC : ''}
#endif`);
}

/** Paramètres de finition (nom de FIN ou objet) d'un matériau, ou null. */
function finOf(m) {
  const f = m.userData.fin;
  return f ? (typeof f === 'string' ? FIN[f] : f) : null;
}

// En coupe, les faces arrière visibles à travers le plan sont peintes d'une
// couleur pleine hachurée, comme une coupe sur un dessin technique : teinte de
// la pièce éclaircie (les aciers sombres restent lisibles), hachures à 45° dont
// le sens alterne d'un matériau à l'autre pour séparer les pièces voisines. La
// couleur est calculée en linéaire puis passe par le même rendu de tons.
const capShader = (dir) => `#include <dithering_fragment>
  if (!gl_FrontFacing) {
    float hatch = step(0.72, fract((gl_FragCoord.x ${dir > 0 ? '+' : '-'} gl_FragCoord.y) * 0.12));
    vec3 cap = mix(diffuseColor.rgb, vec3(1.0), 0.45);
    vec4 capColor = vec4(mix(cap, cap * 0.4, hatch), 1.0);
    #if defined( TONE_MAPPING )
      capColor.rgb = toneMapping(capColor.rgb);
    #endif
    gl_FragColor = linearToOutputTexel(capColor);
  }`;

/** Programme du matériau : relief de surface (si finition) et capuchon de coupe (sens des hachures dir). */
function setupProgram(m, cap, dir = 1) {
  const fin = finOf(m);
  if (!fin && !cap) return;
  m.onBeforeCompile = (shader) => {
    if (fin) injectSurface(shader, fin);
    if (cap) shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', capShader(dir));
  };
  const key = `${fin ? `surf${fin.grain ? '-grain' : ''}${fin.rust ? '-rust' : ''}${fin.wear ? '-wear' : ''}${fin.usure ? '-usure' : ''}` : ''}${cap ? `-section-cap-${dir}` : ''}`;
  m.customProgramCacheKey = () => key;
}

const cache = new Map();

export function mat(name) {
  if (name instanceof THREE.Material) return name;
  let m = cache.get(name);
  if (!m) {
    const d = defs[name];
    if (!d) throw new Error(`Matériau inconnu : ${name}`);
    const { fin, lambert, ...p } = d;
    const physical = ['clearcoat', 'ior', 'specularIntensity'].some((k) => k in p);
    // lambert : matériau mat à éclairage diffus, bien moins coûteux (objets très nombreux).
    m = lambert ? new THREE.MeshLambertMaterial(p) : physical ? new THREE.MeshPhysicalMaterial(p) : new THREE.MeshStandardMaterial(p);
    // Faces légèrement repoussées en profondeur : les contours dessinés
    // exactement sur les arêtes restent nets (pas de scintillement).
    m.polygonOffset = true;
    m.polygonOffsetFactor = 1;
    m.polygonOffsetUnits = 1;
    m.name = name;
    if (fin) m.userData.fin = fin;
    setupProgram(m, false);
    cache.set(name, m);
  }
  return m;
}

/**
 * Donne une finition réaliste (relief, rugosité inégale) à un matériau créé
 * hors palette. preset : 'paint' | 'paintSatin' | 'machined' | 'chrome' |
 * 'cast' | 'rubber' | 'plastic'. reglages : valeurs qui remplacent celles de
 * la finition (ex. { rust: 0.2, rs: 16, wear: 0.5 } pour une peinture usée et
 * rouillée). Retourne le matériau.
 */
export function withFinish(material, preset = 'paint', reglages = null) {
  if (!FIN[preset]) throw new Error(`Finition inconnue : ${preset}`);
  material.userData.fin = reglages ? { ...FIN[preset], ...reglages } : preset;
  setupProgram(material, false);
  material.needsUpdate = true;
  return material;
}

const variants = new Map();

/** Plan de coupe partagé par toutes les variantes « coupées » (déplacé par la visionneuse). */
export const sectionPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);

function variant(base, kind, cut) {
  const key = `${base.uuid}:${kind}:${cut ? 1 : 0}`;
  let v = variants.get(key);
  if (v) return v;
  v = base.clone();
  if (kind === 'hover') {
    v.emissive = new THREE.Color(0x2b7bd6);
    v.emissiveIntensity = 0.5;
  } else if (kind === 'select') {
    v.emissive = new THREE.Color(0xff8a00);
    v.emissiveIntensity = 0.7;
  } else if (kind === 'step') {
    // Pièces de l'étape en cours (montage par étapes) : surbrillance douce.
    v.emissive = new THREE.Color(0xff7a10);
    v.emissiveIntensity = 0.32;
  } else if (kind === 'mark') {
    // Pièces mises en évidence par une fonction de l'interface (Viewer.setMarked) : bleu-vert, distinct du survol et
    // de la sélection. La couleur de base est elle-même teintée (sinon une pièce rouge paraît rose saumon).
    if (v.color) v.color = v.color.clone().lerp(new THREE.Color(0x12a39a), 0.65);
    v.emissive = new THREE.Color(0x12a39a);
    v.emissiveIntensity = 0.45;
  } else if (kind === 'ghost') {
    v.transparent = true;
    v.opacity = 0.1;
    v.depthWrite = false;
  }
  if (cut) {
    v.clippingPlanes = [sectionPlane];
    v.side = THREE.DoubleSide;
  }
  // Fantôme : pas de relief (inutile à 10 % d'opacité) ; sinon relief et capuchon.
  if (kind === 'ghost') {
    v.userData.fin = null;
    v.onBeforeCompile = () => {};
    v.customProgramCacheKey = () => '';
  } else {
    setupProgram(v, cut);  }
  variants.set(key, v);
  return v;
}

// Contours (arêtes vives) façon dessin du manuel : traits sombres fins.
const EDGE = { base: 0x16181b, opacity: 0.9, ghost: 0.07 };
const edgeVariants = new Map();

/** Matériau de contour selon l'état de la pièce ('ghost' estompé) et la coupe. */
export function edgeMaterial(state = 'base', cut = false) {
  const kind = state === 'ghost' ? 'ghost' : 'base';
  const key = `${kind}:${cut ? 1 : 0}`;
  let m = edgeVariants.get(key);
  if (!m) {
    m = new THREE.LineBasicMaterial({
      color: EDGE.base,
      transparent: true,
      opacity: kind === 'ghost' ? EDGE.ghost : EDGE.opacity,
      depthWrite: false,
    });
    if (cut) m.clippingPlanes = [sectionPlane];
    edgeVariants.set(key, m);
  }
  return m;
}

/** Couleur des contours (thème clair / sombre). */
export function setEdgeColor(hex) {
  for (const m of edgeVariants.values()) m.color.setHex(hex);
  EDGE.base = hex;
}

/**
 * Applique un état visuel ('base' | 'hover' | 'select' | 'ghost') à un objet
 * et ses enfants, avec ou sans plan de coupe.
 */
export function applyState(object, state, cut = false) {
  object.traverse((o) => {
    if (o.userData.isEdges) {
      o.material = edgeMaterial(state, cut);
      return;
    }
    if (!o.isMesh) return;
    if (!o.userData.baseMaterial) o.userData.baseMaterial = o.material;
    const base = o.userData.baseMaterial;
    o.material = state === 'base' && !cut ? base : variant(base, state, cut);
    o.userData.state = state;
    o.userData.cut = cut;
  });
}
