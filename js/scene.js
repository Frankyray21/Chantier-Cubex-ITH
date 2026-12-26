// scene.js : chantier Cubex ITH (même disposition que le niveau Unreal /Game/Cubex/L_ChantierCubex).
// Repère : positions données en cm Unreal (X le long de la galerie, Y largeur, Z haut) ; three.js : x = X/100, y = Z/100, z = Y/100.
// Ce repère garde les GLB tels quels (Unreal lit le glTF avec X = x, Y = z, Z = y). Lacet Unreal → rotation.y three = -lacet.
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { MeshoptDecoder } from '../vendor/meshopt_decoder.mjs';
import { KTX2Loader } from '../vendor/KTX2Loader.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { mat as p3dMat, withFinish, reperesSurface, DECALAGE_REPERE } from './p3d/viewer/materials.js';
import { accelerePointage } from './pointage.js';
import { repareNormales } from './normales.js';
import { enFloat32 } from './rapide.js';
import { materiauSol, RELIEF, reliefBrut, hauteurSol, H_MIN, H_ETENDUE } from './sol.js';
import { raccordeBoyauxSol } from './boyaux_sol.js';
import { poseElectricite, brancheCubex } from './electricite.js';
import { pendAmpoule, pendProjecteur, porteLampeTete } from './lampes.js';
import { accrocheLonge, pendHarnais } from './longe.js';
import { colleretteTrou } from './collerette.js';
import { leviersConsole } from './leviers_console.js';
import { usureGardee, galerieGardee, poseGardee } from './calculs-gardes.js';
import { Halos } from './halos.js';
import { construitRack } from './rack.js';
import { remetANeuf, trainNeuf } from './acier.js';
import { prepareEquipements } from './amenagement.js';
import { Solide } from './solides.js';
import { conteneur, paletteBarils, supportGrillage } from './rangee_ith.js';
import { degageCollet, TROU, LOVE } from './arrosage.js';
import { resoutReperes } from './entretien.js';
// Place du visiteur au départ (x, z en m, lacet) : à l'entrée, 2,8 m avant le ruban, tourné vers la foreuse (main.js, jeu.js).
// À droite du milieu : le regard passe entre le R-55 et le surcompresseur. Au milieu (0,4), le R-55 cachait la foreuse.
export const DEPART = [27.5, -0.5, Math.PI / 2];
// (v66) Teintes et finis de la Cubex d'après les photos de terrain (voir cubexDetaillee). Clés = noms de la palette p3d.
const PALETTE_CUBEX = {
  red: { c: 0x8e0d14, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.16 },        // rouge Machines Roger, vernis neuf
  redDark: { c: 0x5e0a0f, roughness: 0.4, clearcoat: 0.45, clearcoatRoughness: 0.22 },
  yellow: { c: 0x4a4540, metalness: 0.55, roughness: 0.6, clearcoat: 0, clearcoatRoughness: 0.5 },   // patins de chenille : acier forgé brut
  blue: { c: 0x55625a, roughness: 0.5, clearcoat: 0.2, clearcoatRoughness: 0.35 },        // moteur électrique vert-gris (photo 2026-09-15)
  lightGrey: { c: 0xb4b3ab, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.25 },  // boîtes électriques gris pâle
  grey: { c: 0x7d8186, roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.3 },
  cableGris: { c: 0x666865, roughness: 0.6, clearcoat: 0.15, clearcoatRoughness: 0.5 },          // gaines grises des câbles
};
// (v66) Dessus des boîtes de jonction électriques (pièces 9 et 10 du plancher F09), d'après les photos de terrain
// du 2026-08-26 : rangée de presse-étoupes noirs et câbles sous gaine gris pâle qui repartent vers l'arrière et
// plongent vers le plancher. Ajouté à part (pas dans floor.js) pour garder l'occlusion cuite de la Cubex valide.
function cablesBoitesJonction(racine) {
  const plancher = racine.userData.parts?.find(p => p.userData.partRef === '4');
  if (!plancher) return;
  racine.updateMatrixWorld(true);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  for (const ref of ['9', '10']) {
    const boite = plancher.userData.parts?.find(o => o.userData.partRef === ref);
    const coffret = boite?.children.find(c => c.isGroup || c.isMesh);
    if (!coffret) continue;
    const b = new THREE.Box3().setFromObject(coffret);
    const top = b.max.y, cx = (b.min.x + b.max.x) / 2, w = b.max.x - b.min.x, z0 = b.min.z + (b.max.z - b.min.z) * 0.45;
    const noirs = [], gris = [];
    [-0.37, -0.18, 0, 0.18, 0.37].forEach((f, i) => {
      const x = cx + f * w;
      noirs.push(new THREE.CylinderGeometry(0.013, 0.013, 0.008, 6).translate(x, top + 0.004, z0));
      noirs.push(new THREE.CylinderGeometry(0.0095, 0.0105, 0.018, 12).translate(x, top + 0.017, z0));
      const h = 0.07 + 0.025 * ((i * 7) % 3), r = 0.0055 + 0.0012 * (i % 2);
      const pts = [V(x, top + 0.022, z0), V(x, top + h * 0.7, z0 - 0.01), V(x - f * w * 0.1, top + h, z0 - 0.07),
        V(x - f * w * 0.3, top + h * 0.6, z0 - 0.15), V(x - f * w * 0.4, top - 0.12, z0 - 0.18), V(x - f * w * 0.5, b.min.y - 0.06, z0 - 0.2)];
      gris.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 24, r, 7));
    });
    for (const [geos, nom] of [[noirs, 'black'], [gris, 'cableGris']]) {
      const me = new THREE.Mesh(mergeGeometries(geos.map(g => g.toNonIndexed())), p3dMat(nom));
      me.name = `Cubex_cables_boite_${ref}`; me.castShadow = me.receiveShadow = true;
      racine.add(me); boite.attach(me);
    }
  }
}

// (v67) tablette et téléphone : distance (m) au-delà de laquelle les plus petits détails fixes ne sont plus dessinés.
// À ces distances ils font moins d'un pixel de haut, vus au ras du sol : éclats fins du sol (moins de 3 cm), autres
// éclats, petites roches et brisures (moins de 9 cm), écrous des boulons de paroi (5 cm).
// Réglées sur des captures à la définition d'une tablette (1280 × 800) : cacher les éclats fins entre 6 et 12 m change
// 0,08 % des pixels, des points isolés dans le grain du sol ; au-delà de 12 m, 0,01 %.
const DIST = { eclatsFins: 9, eclats: 22, petits: 16, ecrous: 16 };
const TEINTE_ROCHES = 3.5;   // gain des teintes des roches scannées (semeRoches)

export const U = (X, Y, Z = 0) => new THREE.Vector3(X / 100, Z / 100, Y / 100);
const RAD = Math.PI / 180;
// Armoire électrique rouge de la console (panneau 600 V, boîtier inox à contacteur, porte vitrée, conduit, transformateur 600/120 V) :
// retirée de la scène le 2026-12-01 à la demande de François (pièce non reconnue au chantier), gardée en archive (archive/LISEZMOI.md).
// (v80) le modèle servi ne les contient plus (outils/allege-modeles.mjs) ; la liste reste pour un modèle complet remis en place
const ARCHIVE_P03 = ['SM_AEE_P03_03_ARMOIRE_DE_LA_CONSOLE_600_V_1', 'SM_AEE_P03_04_BOITIER_INOX_avec_contacteur_100_D140_1',
  'SM_AEE_P03_05_PORTE_VITREE_du_boitier_1', 'SM_AEE_P03_06_CONDUIT_coude_galvanise_1', 'SM_AEE_P03_07_TRANSFORMATEUR_600_V_120_V_1'];
const M = 'modeles/';
// travailleurs : taille ramenée à 1,72 m comme dans la visite DD ; variante T2 du projet DD (couleurs linéaires, carrure)
const TAILLE_T1 = 0.966;
const PIEDS = ['foot_l', 'foot_r', 'ball_l', 'ball_r'];
const LEVE_PIED = 0.05;   // m : hauteur du pied qui passe, dans un petit pas
// postures : [os, axe du travailleur (X latéral, Z avant), angle]. Les bras sont d'abord ramenés le long du corps
// (le personnage est exporté bras écartés). debout ; mains (penché, bras tendus) ; porte (avant-bras devant, charge) ;
// accroupi ; collet (accroupi, mains basses devant soi : au collet, sous les tables, D12) ; pousse (penché, bras tendus vers
// le haut : appuyer une tige au rack).
const BRAS_LE_LONG = [['upperarm_l', 'Z', -0.62], ['upperarm_r', 'Z', 0.62], ['lowerarm_l', 'X', -0.14], ['lowerarm_r', 'X', -0.14]];
const deuxP = (n, x, a) => [[n + '_l', x, a], [n + '_r', x, a]];
const POSTURES = {
  debout: [...BRAS_LE_LONG],
  mains: [...BRAS_LE_LONG, ['spine_01', 'X', 0.22], ['spine_03', 'X', 0.2], ['neck_01', 'X', -0.15],
    ...deuxP('thigh', 'X', -0.25), ...deuxP('calf', 'X', 0.42), ...deuxP('foot', 'X', -0.17), ...deuxP('upperarm', 'X', -1.05), ...deuxP('lowerarm', 'X', -0.25)],
  porte: [...BRAS_LE_LONG, ['spine_01', 'X', 0.08], ...deuxP('upperarm', 'X', -0.25), ...deuxP('lowerarm', 'X', -0.85)],
  accroupi: [...BRAS_LE_LONG, ...deuxP('thigh', 'X', -1.75), ...deuxP('calf', 'X', 2.2), ...deuxP('foot', 'X', -0.45),
    ['spine_01', 'X', 0.3], ['spine_03', 'X', 0.2], ['neck_01', 'X', -0.35], ...deuxP('upperarm', 'X', -0.75), ...deuxP('lowerarm', 'X', -0.7)],
  collet: [...BRAS_LE_LONG, ...deuxP('thigh', 'X', -1.75), ...deuxP('calf', 'X', 2.2), ...deuxP('foot', 'X', -0.45),
    ['spine_01', 'X', 0.4], ['spine_03', 'X', 0.1], ['neck_01', 'X', -0.35], ...deuxP('upperarm', 'X', -0.8), ...deuxP('lowerarm', 'X', 0.14)],
  pousse: [...BRAS_LE_LONG, ['spine_01', 'X', 0.14], ['spine_03', 'X', 0.1], ['neck_01', 'X', -0.2],
    ...deuxP('thigh', 'X', -0.12), ...deuxP('calf', 'X', 0.2), ...deuxP('upperarm', 'X', -1.35), ...deuxP('lowerarm', 'X', -0.35)],
};
const T2_VARIANTE = { cheveux: [0.030, 0.024, 0.021], sourcils: [0.022, 0.018, 0.016], peau: [0.93, 0.86, 0.80], casque: [1.0, 0.36, 0.20], carrure: 1.04 };
// Forme du visage de T2 (repère du maillage : mètres, x latéral, y haut, z avant) : nez plus large, joues pleines, mâchoire plus large.
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function t2Champ(x, y, z, nx, ny, nz, d) {
  const ax = Math.abs(x);
  const wn = (1 - ss(0.020, 0.034, ax)) * ss(1.594, 1.602, y) * (1 - ss(1.632, 1.655, y)) * ss(0.095, 0.112, z);
  const wp = (1 - ss(0.008, 0.020, ax)) * ss(1.598, 1.606, y) * (1 - ss(1.626, 1.640, y)) * ss(0.130, 0.145, z);
  const wj = ss(0.035, 0.050, ax) * (1 - ss(0.075, 0.088, ax)) * ss(1.565, 1.590, y) * (1 - ss(1.625, 1.645, y)) * ss(0.02, 0.05, z);
  const wm = ss(1.505, 1.525, y) * (1 - ss(1.555, 1.585, y)) * ss(0.03, 0.06, ax) * ss(-0.03, 0.0, z);
  return d.set(x * (0.16 * wn + 0.05 * wm) + nx * 0.0025 * wj, -0.0015 * wp + ny * 0.0025 * wj, 0.003 * wp + nz * 0.0025 * wj);
}
/**
 * Ceinture de travail serrée sur la combinaison : le modèle la porte en anneau, 1 à 4 cm autour du corps. À chaque angle autour
 * de la taille, la sangle, sa boucle et ses passants rentrent du même recul, jusqu'à 5 mm du tissu : rien ne plie, rien n'y entre.
 */
export function serreCeinture(sangle, pieces, corps, jeu = 0.005) {
  const N = 72, B = new THREE.Box3().setFromBufferAttribute(sangle.geometry.attributes.position), cx = (B.min.x + B.max.x) / 2, cz = (B.min.z + B.max.z) / 2;
  const polaire = (p, i) => { const x = p.getX(i) - cx, z = p.getZ(i) - cz; return [(Math.atan2(x, z) / (2 * Math.PI) + 1) % 1 * N, Math.hypot(x, z)]; };
  const dedans = new Array(N).fill(Infinity), tissu = new Array(N).fill(0), v = (T, k) => T[(k + N) % N];
  { const p = sangle.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const [a, r] = polaire(p, i), k = Math.floor(a) % N; dedans[k] = Math.min(dedans[k], r); } }
  { const p = corps.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < B.min.y - 0.005 || y > B.max.y + 0.005) continue; const [a, r] = polaire(p, i), k = Math.floor(a) % N; if (r < 0.3) tissu[k] = Math.max(tissu[k], r); } }   // au-delà : les manches
  // recul permis à cet angle, d'après le tissu le plus sorti et la sangle la plus rentrée des environs ; puis adouci, sans jamais le dépasser
  const V3 = [-1, 0, 1], permis = dedans.map((_, k) => Math.max(0, Math.min(...V3.map(d => v(dedans, k + d))) - Math.max(...V3.map(d => v(tissu, k + d))) - jeu));
  const mini = permis.map((_, k) => Math.min(...V3.map(d => v(permis, k + d)))), recul = mini.map((_, k) => V3.reduce((t, d) => t + v(mini, k + d), 0) / 3);
  for (const m of [sangle, ...pieces]) {
    const p = (m.geometry = m.geometry.clone()).attributes.position;
    for (let i = 0; i < p.count; i++) { const [a, r] = polaire(p, i), t = a - 0.5, k = Math.floor(t), f = 1 - (v(recul, k) * (1 - t + k) + v(recul, k + 1) * (t - k)) / r; p.setX(i, cx + (p.getX(i) - cx) * f); p.setZ(i, cz + (p.getZ(i) - cz) * f); }
    p.needsUpdate = true;
  }
  return recul;
}
function t2Deforme(o) {
  const g = o.geometry = o.geometry.clone(), p = g.attributes.position, n = g.attributes.normal, d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { t2Champ(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), d); p.setXYZ(i, p.getX(i) + d.x, p.getY(i) + d.y, p.getZ(i) + d.z); }
  p.needsUpdate = true;
}

// (v54) Grain de la roche, ajouté par-dessus le scan (allégé dans Blender, sa texture est trop douce de près) :
// relief fin par dérivées écran (grains de 2 à 15 mm, cupules, petites arêtes vives), mouchetures de minéraux clairs et
// sombres, fissures fines plus foncées, rugosité qui varie d'un grain à l'autre. Calculé dans l'espace du monde
// (triplanaire implicite : le bruit est en 3D), donc la même échelle de grain sur chaque roche, quelle que soit sa
// taille. Chaque motif s'efface quand il devient plus fin que le pixel (pas de grésillement au loin).
function grainRoche(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRocP;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
  { vec4 rp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
    rp = instanceMatrix * rp;
    #endif
    vRocP = (modelMatrix * rp).xyz; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRocP;
float rkH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float rkN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rkH(i), rkH(i + vec3(1,0,0)), f.x), mix(rkH(i + vec3(0,1,0)), rkH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(rkH(i + vec3(0,0,1)), rkH(i + vec3(1,0,1)), f.x), mix(rkH(i + vec3(0,1,1)), rkH(i + vec3(1,1,1)), f.x), f.y), f.z); }
// cellules (Worley) : grains de minéraux et arêtes entre eux
vec2 rkW(vec3 p) { vec3 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 o = vec3(x, y, z), c = o + vec3(rkH(i + o), rkH(i + o + 17.3), rkH(i + o + 41.1)) - f; float d = dot(c, c); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
  return vec2(sqrt(d1), sqrt(d2)); }
float rkPx = 0.0, rkH0 = 0.0, rkTache = 0.0, rkFis = 0.0, rkGr = 0.0;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec3 p = vRocP;
    rkPx = max(length(dFdx(p)), length(dFdy(p)));                        // taille d'un pixel sur la roche (m)
    float f1 = 1.0 - smoothstep(0.15, 0.5, rkPx / 0.012), f2 = 1.0 - smoothstep(0.15, 0.5, rkPx / 0.004), f3 = 1.0 - smoothstep(0.15, 0.5, rkPx / 0.05);
    vec2 w = rkW(p * 70.0);                                               // grains de ~14 mm
    float arete = 1.0 - smoothstep(0.0, 0.12, w.y - w.x);                 // joints entre grains
    float cup = rkN(p * 26.0) * 0.6 + rkN(p * 61.0) * 0.4;                // cupules, bosses douces
    float fin = rkN(p * 240.0) * 0.6 + rkN(p * 520.0) * 0.4;              // grain fin (1 à 4 mm)
    rkH0 = (cup - 0.5) * 0.005 * f3 + (0.5 - w.x) * 0.0025 * f1 - arete * 0.0009 * f1 + (fin - 0.5) * 0.0006 * f2;
    // fissures : lignes sinueuses d'un bruit étiré, plus foncées
    float fl = abs(rkN(p * vec3(9.0, 23.0, 9.0) + rkN(p * 14.0) * 1.7) - 0.5);
    rkFis = (1.0 - smoothstep(0.0, 0.025 + rkPx * 6.0, fl)) * smoothstep(0.62, 0.8, rkN(p * 3.1 + 7.0)) * f3;
    rkH0 -= rkFis * 0.0015;
    // mouchetures : minéraux clairs (quartz, feldspath) et sombres (amphibole, biotite)
    float id = rkH(floor(p * 70.0 + w.x * 0.001) + 3.0);
    rkTache = (smoothstep(0.86, 0.9, rkN(p * 140.0)) * 0.35 - smoothstep(0.8, 0.86, rkN(p * 95.0 + 5.0)) * 0.3) * f2;
    rkGr = (id - 0.5) * f1;
    diffuseColor.rgb *= (1.0 + rkTache + rkGr * 0.18 + (cup - 0.5) * 0.25 * f3) * (1.0 - 0.35 * rkFis) * (1.0 - 0.18 * arete * f1);
  }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor * (1.0 + rkGr * 0.35 - rkTache * 0.4) + rkFis * 0.1, 0.25, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec2 dH = vec2(dFdx(rkH0), dFdy(rkH0));
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
    normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2));
  }`);
  };
  m.customProgramCacheKey = () => 'roche-grain-1';
  m.needsUpdate = true;
}

export class Chantier {
  // opts.mobile : qualité téléphone (2 projecteurs avec ombre au lieu de 3, distance de rendu, travailleur allégé)
  constructor(renderer, opts = {}) {
    this.renderer = renderer; this.mobile = !!opts.mobile; this.depart = DEPART;
    // (v77) réserve des calculs du lancement gardés d'une visite à l'autre (réserve, promesse de réserve ou null :
    // js/reserve.js, js/calculs-gardes.js) : usure de la Cubex, galerie, mise en place des boyaux du mât
    this.reserve = opts.reserve || null;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050506);
    this.scene.fog = new THREE.Fog(0x050506, 26, 48);   // obscurité au loin (noir, pas un voile)
    this.acteurs = {};          // id → { objet, nom, pick: [Object3D] }
    this.solides = [];          // obstacles du visiteur à pied (Solide, voir solides.js)
    this.pickables = [];        // objets testés au clic
    this.occultants = [];       // objets qui bloquent le clic (galerie, grosses machines)
    this.etatInitial = new Map();
    this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);   // GLB compressés (EXT_meshopt_compression)
    // (v61) textures KTX2 (Basis Universal) : transcodées vers le format compressé de la carte graphique de l'appareil
    // (BC7/BC1 sur ordinateur, ASTC/ETC2 sur tablette et téléphone) ; elles restent compressées en mémoire graphique.
    // (v80) une image commune à plusieurs modèles (modeles/images/) qui n'arrive pas arrête le chargement, comme un modèle
    // absent : le chargeur, lui, poserait la pièce sans sa peinture et ne dirait rien
    const images = new THREE.LoadingManager(); images.onError = u => { this.imageAbsente = u; };
    if (renderer) this.loader.setKTX2Loader(this.ktx2 = new KTX2Loader(images).setTranscoderPath('vendor/basis/').setWorkerLimit(opts.mobile ? 2 : 4).detectSupport(renderer));
    // (v65) essais : ?formats=bureau fait comme une carte d'ordinateur (BC7 seulement, ni ASTC ni ETC2), ?formats=mobile
    // comme un téléphone ou une tablette (ASTC et ETC2, pas de BC7), pour vérifier les deux chemins sur la même machine
    if (this.ktx2 && opts.formats === 'bureau') Object.assign(this.ktx2.workerConfig, { astcSupported: false, etc1Supported: false, etc2Supported: false, pvrtcSupported: false });
    else if (this.ktx2 && opts.formats === 'mobile') Object.assign(this.ktx2.workerConfig, { bptcSupported: false, dxtSupported: false, pvrtcSupported: false });
    this.cache = new Map();
    this.analyses = new Map();  // nom → glTF analysé une seule fois ; chaque pose en reçoit un clone (géométries, matériaux et textures partagés)
    this.charges = 0; this.total = 0; this.onProgres = null;
    this.anim = [];             // fonctions appelées à chaque image (dt)
  }

  // seul = analyse indépendante (travailleurs : squelette propre à chaque copie) ; sinon clone d'une analyse partagée
  async charge(nom, seul = false) {
    if (!seul) {
      // un échec (réseau coupé) ne se garde pas : « Ajouter », dans l'aménagement, peut être touché de nouveau
      if (!this.analyses.has(nom)) this.analyses.set(nom, this.charge(nom, true).catch(e => { this.analyses.delete(nom); this.cache.delete(nom); throw e; }));
      const g = await this.analyses.get(nom);
      return { scene: g.scene.clone(), animations: g.animations };
    }
    if (!this.cache.has(nom)) {
      this.total++;
      this.cache.set(nom, fetch(M + nom).then(r => { if (!r.ok) throw new Error(nom + ' : ' + r.status); return r.arrayBuffer(); })
        .then(buf => { this.charges++; this.onProgres?.(this.charges, this.total, nom); return buf; }));
    }
    const buf = await this.cache.get(nom);
    const g = await this.loader.parseAsync(buf, M);   // M : les images communes sont rangées à côté des modèles
    if (this.imageAbsente) { const u = this.imageAbsente; this.imageAbsente = null; throw new TypeError('fetch : ' + u); }
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    remetANeuf(g.scene);
    this.fusionnePrimitives(g);
    return g;
  }

  // (v67) Primitives d'un même maillage glTF qui partagent un matériau : fusionnées en une seule, donc un seul appel de
  // dessin. Les raccords des lignes d'air et d'eau (tiges à boyau, écrous à oreilles, whip checks) comptaient jusqu'à
  // 13 morceaux du même acier zingué chacun : 230 appels de dessin pour 60 000 triangles. Le nœud glTF garde son nom, sa
  // pose et ses nœuds enfants : le jeu le déplace, le copie ou le cache d'un bloc, comme avant. Seules les primitives du
  // maillage sont réunies (repérées par le chargeur), jamais deux pièces nommées, ni les maillages à squelette.
  fusionnePrimitives(g) {
    const assoc = g.parser?.associations; if (!assoc) return;
    const groupes = []; g.scene.traverse(o => { if (!o.isMesh && assoc.get(o)?.meshes !== undefined) groupes.push(o); });
    const faites = new Map(); let avant = 0, apres = 0;
    for (const G of groupes) {
      const no = assoc.get(G).meshes, parMat = new Map();
      for (const m of G.children) {
        const a = assoc.get(m);
        if (!m.isMesh || m.isSkinnedMesh || m.isInstancedMesh || m.children.length || !a || a.meshes !== no || a.primitives === undefined || a.nodes !== undefined) continue;
        const geo = m.geometry;
        if (Array.isArray(m.material) || !geo.attributes.position || Object.keys(geo.morphAttributes || {}).length) continue;
        const cle = m.material.uuid + '|' + Object.keys(geo.attributes).sort().map(k => k + geo.attributes[k].itemSize).join(',');
        if (!parMat.has(cle)) parMat.set(cle, []); parMat.get(cle).push(m);
      }
      for (const liste of parMat.values()) {
        if (liste.length < 2) continue;
        for (const m of liste) m.updateMatrix();
        // les copies d'un même maillage (plusieurs nœuds) partagent la géométrie fusionnée
        const cle = liste.map(m => m.geometry.uuid + ':' + m.matrix.elements.map(x => +x.toFixed(6)).join(',')).join('|');
        let geo = faites.get(cle);
        if (!geo) { geo = mergeGeometries(liste.map(m => this.geoDans(m, m.matrix))); if (!geo) continue; faites.set(cle, geo); }
        const p = liste[0], r = new THREE.Mesh(geo, p.material), rang = G.children.indexOf(p);
        r.name = p.name; r.userData = { ...p.userData }; r.castShadow = p.castShadow; r.receiveShadow = p.receiveShadow; r.renderOrder = p.renderOrder; r.visible = p.visible;
        for (const m of liste) m.removeFromParent();
        G.add(r); G.children.splice(G.children.indexOf(r), 1); G.children.splice(Math.min(rang, G.children.length), 0, r);   // à la place de la première
        avant += liste.length; apres++;
      }
    }
    if (avant) { const f = (this.statPrimitives ||= { maillages: 0, fusions: 0 }); f.maillages += avant; f.fusions += apres; }
  }

  // place un GLB entier : pivot à la position Unreal, lacet en degrés
  async pose(nom, X, Y, Z = 0, lacet = 0, opts = {}) {
    const g = await this.charge(nom);
    const o = g.scene; o.position.copy(U(X, Y, Z)); o.rotation.y = -lacet * RAD;
    if (opts.roulis) o.rotation.x = -opts.roulis * RAD;
    if (opts.ech) o.scale.set(...opts.ech);
    this.scene.add(o); o.userData.fichier = nom;
    return o;
  }

  // Cubex MRI 5200 construite ici même par le code procédural de pieces-3d (assemblage F04) :
  // même géométrie et mêmes textures (décalques, plaques) que la page pieces-3d, sans simplification.
  // La console (pièces 6 et 7) est rangée à part pour pouvoir la déplacer, comme l'ancien cubex_console.glb.
  async cubexDetaillee(X, Y, Z = 0) {
    this.total += 1;
    const { buildProcedural } = await import('./p3d/viewer/assembly.js');
    const { default: plans } = await import('./p3d/models/cubex-mri-5200/index.js');
    const { animerMat } = await import('./p3d/anim/cubex-mat.js');
    const { MAST } = await import('./p3d/models/cubex-mri-5200/mast.js');
    const { sortieTige } = await import('./manoeuvre.js');
    const { premierDevissage, remonteTrain, devisseJoint, outils, DX_PARC, TOURS, CASSE, X_JOINT } = await import('./cycle.js');
    const R = await import('./p3d/anim/cubex-transport.js');
    const { Pilotage } = await import('./pilotage.js');
    // Occlusion ambiante cuite dans Unreal (ao_cubex.js) : chargée pendant la construction ; ?ao=0 pour comparer sans.
    const { chargeAO, appliqueAO } = await import('./ao_cubex.js');
    const aoP = new URLSearchParams(location.search).get('ao') === '0' ? Promise.resolve(null) : chargeAO();
    const m = buildProcedural(plans, 'F04');
    // Usure normale d'une foreuse en service sous terre (même shader que pieces-3d) : peinture délavée,
    // éclats aux arêtes, rayures, rouille légère, graisse près des pièces mobiles, boue grise séchée en bas,
    // chenilles polies, poussière. ton 0,6 : dépôts assombris pour l'éclairage de mine.
    // (v63) machine neuve et un peu sale (règle de François) : ni éclats ni rouille
    // (v77) les cuissons (arêtes et hauteur des 2,5 millions de sommets) sont relues de la réserve quand elles y sont
    await usureGardee(this.reserve, m.root, { ton: 0.6, neuve: true });
    this.aoCuite = appliqueAO(m.root, await aoP);
    cablesBoitesJonction(m.root);   // (v66) après la cuisson de l'occlusion : ne change pas les maillages cuits
    if (this.aoCuite && new URLSearchParams(location.search).get('ao') === 'voir') (await import('./p3d/viewer/usure-shader.js')).AO_UNIFORMS.uAOReg.value.z = 2;
    this.usureSol = m.root;
    // Mât mobile : même animation « Dévisser une tige » que pieces-3d et que la Cubex animée d'Unreal (22,5 s).
    // La foreuse attend dans son état de départ ; c'est le joueur qui lance le dévissage (bouton ou touche sur la foreuse).
    const mat14 = m.root.userData.parts.find(p => p.userData.partRef === 'F14');
    const anim = mat14 ? animerMat(mat14) : null;
    if (anim) trainNeuf(anim.extra, withFinish);   // (v82) le train de tiges aussi est neuf et un peu sale
    // Repli du mât pour le transport (option du joueur) : bascule sur le tourillon, avance d'extension (cubex-transport.js).
    const repli = mat14 ? R.animerTransport(m.root) : null;
    // (v68) Nœuds que les animations déplacent (cubex-mat.js, cubex-transport.js, cycle.js), rangés par corps rigide :
    // les pièces de chaque corps sont regroupées par matériau une fois la scène chargée (fusionneCorps).
    // Un ensemble = des nœuds qui bougent toujours du même mouvement : le mât et ce qu'on y a ajouté, les trois pièces
    // du chariot de la tête, chaque moitié des tables, chaque vérin de table (il s'allonge), le saver sub, le fût du
    // vérin d'avance, chaque tige et son support, puis les ensembles du repli (cubex-transport.js).
    const C14 = anim?.corps;
    this.corpsCubex = !anim ? null : [[mat14, anim.extra], ...[1, -1].map(s => C14.bascule.filter(b => b.s === s).map(b => b.p)),
      ...C14.verins.map(v => [v.p]), C14.chariot.map(c => c.p), [C14.saver], [C14.fut], [C14.haut], [C14.haut.parent], [C14.bas],
      [C14.bas.children[0]], ...repli.corps.filter(E => !E.includes(mat14))].map(E => E.filter(Boolean)).filter(E => E.length);
    const cubex = new THREE.Group(), con = new THREE.Group();
    cubex.name = 'Cubex_MRI_5200'; con.name = 'Cubex_console';
    for (const p of [...m.root.children]) (['6', '7'].includes(p.userData.partRef) ? con : cubex).add(p);
    const vus = new Set();
    for (const g of [cubex, con]) {
      g.position.copy(U(X, Y, Z));
      g.traverse(o => {
        if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true;
        for (const mat of [].concat(o.material)) {
          if (!mat.color || vus.has(mat)) continue; vus.add(mat);
          // (v66) Couleurs et finis d'après les photos de terrain de la Cubex (2026-08-26, 2026-09-15) et la
          // règle « machine neuve et un peu sale » : peinture rouge Machines Roger encore lustrée (reflets du
          // vernis gardés, l'ancien plancher de rugosité 0,62 la rendait plate comme du plastique), chenilles
          // en acier forgé brut (pas jaunes), moteur électrique vert-gris, boîtes électriques gris pâle.
          // La salissure (boue grise en bas, poussière) vient du shader d'usure et se lave au boyau.
          const p = PALETTE_CUBEX[mat.name];
          if (p) { mat.color.setHex(p.c); for (const k of ['metalness', 'roughness', 'clearcoat', 'clearcoatRoughness']) if (k in p && k in mat) mat[k] = p[k]; }
          else {
            mat.color.multiplyScalar(0.72);                              // éclairage de mine : teintes ramenées
            if (mat.metalness < 0.5) mat.roughness = Math.min(1, Math.max(mat.roughness, 0.45));
          }
        }
      });
      this.scene.add(g);
    }
    this.consoleGLB = con;
    if (anim) {
      // Les pièces du mât ne doivent pas être fusionnées avec le décor fixe (fusionneDecor).
      mat14.traverse(o => { if (o.isMesh) o.userData.anime = true; });
      for (const o of repli.mobiles) o.traverse(x => { if (x.isMesh) { x.userData.anime = true; x.castShadow = x.receiveShadow = true; } });
      // Ce qui est fixé au mât hors du modèle (raccord d'air du pied, boyau d'air) suit Cubex_Suit_Mat :
      // le déplacement du mât depuis sa pose de forage (monde).
      this.suitMat = new THREE.Group(); this.suitMat.name = 'Cubex_Suit_Mat'; this.scene.add(this.suitMat);
      mat14.updateWorldMatrix(true, false);
      const M0i = mat14.matrixWorld.clone().invert(), q0 = mat14.getWorldQuaternion(new THREE.Quaternion());
      const Dm = new THREE.Matrix4(), un = new THREE.Vector3(1, 1, 1), sR = new THREE.Vector3(), Dq = new THREE.Quaternion();
      // forage : t = 19 (prêt à forer) ; transport : t = DUREE (même pose que t = 0)
      const T_FORAGE = R.ETAPES[3].t + 1;
      const rep = { t: T_FORAGE, cible: T_FORAGE, enCours: false };
      const ch = anim.corps.chariot[0], q = new THREE.Quaternion(), d = new THREE.Vector3();
      // Manœuvres lancées par le joueur, l'une après l'autre (v43, révision complète) : « Dévisser la tige » (cycle.js :
      // les tables prennent la coche de la tige du haut, la tête casse le saver sub, remonte le train d'une tige et dévisse
      // le joint tige sur tige), « Sortir la tige » (manoeuvre.js : l'aide dévisse à la main et la range au rack), puis tige
      // après tige : « Tige suivante », « Dévisser la tige », « Sortir la tige »… jusqu'au rack plein.
      // Simulation : chaque manœuvre se joue une fois et la machine garde son état.
      const rodDe = g => ({ g, mesh: g.children[0], spin: g.children[0].rotation.y });
      // modèle intact d'une tige du train, pris à la construction : les tiges suivantes du trou en sont des copies
      const modeleTige = anim.corps.bas.clone();
      const O = outils(anim);
      const r1 = rodDe(anim.corps.haut.parent), r2 = rodDe(anim.corps.bas);
      // état du train entre deux manœuvres (repère du mât) : tige pendue au saver sub (haut), tige prise dans les tables
      // (bas), tête (dx, ang), pied et rotation propre de la tige du haut, tours de filet à dévisser à la main
      const cyc = { haut: r1, bas: r2, dx: 0, ang: 0, xh: 0, spin: 0, reste: TOURS - CASSE };
      const rack = () => this.rackTiges?.userData;
      const rackLibre = () => { const r = rack(); return !!r && r.prochain < r.capacite; };
      const vide = (bouton, fait, opts = {}) => ({ bouton, fait, ETAPES: null, DUREE: 0, poser: null, visiteSeule: false, ...opts });
      const sortie = () => vide('Sortir la tige', 'Tige au rack', { visiteSeule: true, aide: true,
        cree: M => Object.assign(M, sortieTige(this, anim, { G: cyc.haut.g, mesh: cyc.haut.mesh, xh0: cyc.xh, dx: cyc.dx, ang: cyc.ang, spin0: cyc.spin, tours: cyc.reste })) });
      const remonte = () => vide('Tige suivante', 'Train remonté', {
        cree: M => {
          // la tige suivante était déjà dans le trou, vissée sous la tige prise dans les tables (sous le plancher)
          const g = modeleTige.clone(); anim.extra.add(g);
          g.rotation.set(0, 0, -Math.PI / 2); g.children[0].rotation.y = 0;
          g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.anime = true; } });
          const dessous = rodDe(g);
          Object.assign(M, remonteTrain(this, anim, { ...cyc }, dessous));
          cyc.haut = cyc.bas; cyc.bas = dessous; cyc.dx = M.fin.dx; cyc.ang = M.fin.ang;
        } });
      const devisse = () => vide('Dévisser la tige', 'Tige dévissée', {
        cree: M => {
          Object.assign(M, devisseJoint(this, anim, { ...cyc }, cyc.haut, cyc.bas));
          Object.assign(cyc, { dx: M.fin.dx, ang: M.fin.ang, xh: M.fin.xh, spin: M.fin.spin, reste: TOURS });   // saver sub vissé sans serrer
        } });
      const man = [vide('Dévisser la tige', 'Tige dévissée', premierDevissage(this, anim, r1, r2))];
      Object.assign(cyc, { dx: man[0].fin.dx, ang: man[0].fin.ang, xh: man[0].fin.xh, spin: man[0].fin.spin });
      // manœuvre qui suit la i-ième (créée à la demande) ; null quand le rack est plein
      const suivante = i => {
        if (man[i + 1]) return man[i + 1];
        const b = man[i].bouton;
        const n = b === 'Sortir la tige' ? (rackLibre() ? remonte() : null)
          : b === 'Tige suivante' ? devisse() : b === 'Dévisser la tige' ? sortie() : null;
        if (n) man.push(n);
        return n;
      };
      // D09, D10 (Repérer) : la tête tourne, l'aide est trop près ; la rotation s'ajoute à l'état du train
      let tourneD = 0;
      let m = 0, t = 0, enCours = false;
      const fait = i => i < m || (i === m && t >= man[i].DUREE && man[i].poser !== null);
      const pose = (dt) => {
        // v43 : la console a été prise (piloter.js) : la machine suit ses commandes, plus les manœuvres jouées
        if (this.pilote?.prend) {
          this.pilote.pas(dt);
          // D09, D10 (Repérer) après un pilotage : la tête tourne aussi, sinon rien n'est « en mouvement »
          if (this.tigeRotation?.visible && anim.corps.saver) { tourneD += dt * 9; anim.corps.saver.rotation.x += tourneD; }
          suit(); return;
        }
        if (this.zoneOccupee) dt = 0;   // quelqu'un à moins de 1,5 m du mât (main.js) : la manœuvre attend, chaque pièce garde sa position
        let derniere = false;
        if (enCours) {
          t = Math.min(t + dt, man[m].DUREE);
          if (t >= man[m].DUREE) { enCours = false; derniere = true; }
        }
        if (this.repliCubex?.transport) { O.tete(DX_PARC, 0); O.tables(1); }   // mât couché, trou vide : tête garée
        else {
          // chaque manœuvre terminée dans l'ordre (elle repose ce qui lui appartient), puis celle en cours ;
          // hors manœuvre, seule la machine est reposée (les postures des modes Repérer et Aménager restent)
          for (let i = 0; i < m; i++) man[i].poser(man[i].DUREE, true);
          man[m].poser(t, !enCours && !derniere);
          if (this.tigeRotation?.visible && !enCours) {
            tourneD += dt * 9;
            if (anim.corps.saver) anim.corps.saver.rotation.x += tourneD;
            if (m === 0 && t === 0) for (const r of [r1, r2]) r.mesh.rotation.y += tourneD;   // le train pend à la tête
          }
        }
        // l'aide garde sa nouvelle place : c'est elle que les autres modes remettent (restaure)
        if (derniere && man[m].aide) this.aide.traverse(o => { const e = this.etatInitial.get(o); if (e) { e.p.copy(o.position); e.q.copy(o.quaternion); } });
        // Repli du mât : bascule et extension, puis déplacement du mât depuis sa pose de forage.
        if (rep.enCours) { rep.t = Math.min(rep.t + dt, rep.cible); if (rep.t >= rep.cible) rep.enCours = false; }
        repli.poser(R.etat(rep.t));
        suit();
      };
      const suit = () => {
        this.miseEnScene?.(O);   // erreur de Repérer qui pose la tête autrement (D11, dangers.js)
        mat14.updateWorldMatrix(true, false);
        Dm.multiplyMatrices(mat14.matrixWorld, M0i);
        Dm.decompose(this.suitMat.position, Dq, sR); this.suitMat.quaternion.copy(Dq);
        // Détails Unreal qui suivent le chariot (tête rouge, lampe DEL, boyaux du haut) : même déplacement,
        // puis celui du mât.
        if (this.suitChariot && ch) {
          d.copy(ch.p.position).sub(ch.base).applyQuaternion(q0).applyMatrix4(Dm);
          this.suitChariot.position.copy(d); this.suitChariot.quaternion.copy(Dq);
        }
      };
      // console de l'opérateur (v43) : pilotage par les vraies commandes (pilotage.js)
      this.pilote = new Pilotage(this, { anim, repli, cubex, mat14 });
      // (v68) Le support coulissant du mât (glissière latérale du pilotage, F08 rep. 25) bouge lui aussi. Depuis la fusion
      // du décor (v61) ses pièces étaient fondues dans la machine : il ne suivait plus la glissière.
      for (const { p } of this.pilote.support) p.traverse(o => { if (o.isMesh) o.userData.anime = true; });
      // Corps du pilotage : le support coulissant et le patin de chaque stinger ; les brides de l'actionneur rotatif
      // tournent avec le pivot du mât, pas les autres pièces du tourillon : elles forment un corps à part.
      if (this.corpsCubex) {
        const brides = new Set(this.pilote.brides);
        this.corpsCubex = this.corpsCubex.flatMap(E => [E.filter(o => brides.has(o)), E.filter(o => !brides.has(o))]).filter(E => E.length);
        this.corpsCubex.push(this.pilote.support.map(x => x.p), [this.pilote.stHaut.patin], [this.pilote.stBas.patin]);
      }
      // prise de la console : seulement au repos (aucune manœuvre jouée, aucune en cours)
      this.prendConsole = (transport) => {
        if (enCours || rep.enCours || m > 0 || t > 0) return false;
        if (!this.repliCubex.modeTransport(!!transport)) return false;
        this.pilote.prendDepuis({ ...R.etat(rep.t), transport: !!transport });
        return true;
      };
      pose(0);
      this.anim.push(pose);
      const etapeDe = (M, tt) => { let k = 0; M.ETAPES.forEach((e, n) => { if (tt >= e.t) k = n; }); return M.ETAPES[k]; };
      // Repli / dépliage du mât (option) : seulement quand aucune manœuvre n'est en cours.
      const etapeR = () => R.ETAPES[R.etapeA(rep.t)];
      this.repliCubex = {
        replie: () => rep.t >= R.DUREE - 1e-6 || rep.t < R.ETAPES[1].t,
        enCours: () => rep.enCours,
        etape: etapeR,
        ETAPES: R.ETAPES,
        progres: () => rep.enCours ? (rep.t - rep.debut) / (rep.cible - rep.debut) : 1,
        // Départ « Cubex en transport » (menu) : la scène commence mât couché sur le toit, trou vide (pas de train
        // de tiges dans le mât). Seulement avant toute manœuvre de tiges ; le retour au menu remet la pose de forage.
        transport: false,
        modeTransport: (oui) => {
          if (this.pilote?.prend) return !oui === !this.pilote.s.transport;
          if (rep.enCours || enCours || m > 0 || t > 0) return false;
          this.repliCubex.transport = !!oui;
          rep.t = rep.cible = oui ? 0 : T_FORAGE;
          anim.corps.haut.parent.visible = anim.corps.bas.visible = !oui;
          pose(0);
          return true;
        },
        lance: () => {
          if (rep.enCours || enCours || this.pilote?.prend) return false;
          if (!this.repliCubex.transport) return false;   // une tige est prise dans les tables : on ne couche pas le mât
          if (this.repliCubex.replie()) { rep.t = 0; rep.cible = T_FORAGE; }   // transport → forage
          else { rep.t = R.ETAPES[4].t; rep.cible = R.DUREE; }               // forage → transport
          rep.debut = rep.t; rep.enCours = true; return true;
        },
      };
      // mât debout (il reste couché, ou incliné, comme on l'a laissé à la console) : les erreurs au mât de Repérer en dépendent
      this.matDebout = () => !this.pilote?.prend || this.pilote.s.bascule < 0.05;
      this.animCubex = {
        anim,
        get DUREE() { return man[m].DUREE; },
        get ETAPES() { return man[m].ETAPES; },
        temps: () => t,
        enCours: () => enCours,
        // axe du trou au ras des tables (monde) : sert à la règle des 1,5 m autour du mât
        axe: () => { mat14.updateWorldMatrix(true, false); return mat14.localToWorld(new THREE.Vector3(X_JOINT, MAST.rodY, 0)); },
        fini: () => fait(m) && !suivante(m),
        etape: () => etapeDe(man[m], t),
        // manœuvre que le bouton lance ensuite (null : en cours ou tout est fait)
        prochaine: () => { if (enCours) return null; return fait(m) ? suivante(m) : man[m]; },
        derniere: () => man[fait(m) ? m : m - 1] || null,
        // fin immédiate de la manœuvre en cours (retour au menu, mode Repérer) : tout se pose dans son état final
        termine: () => {
          if (enCours) { t = man[m].DUREE; pose(0); }
          if (rep.enCours) { rep.t = rep.cible; pose(0); }
          this.pilote?.termineAide();
        },
        lance: () => {
          if (enCours || rep.enCours || this.repliCubex.transport || this.pilote?.prend) return false;   // départ en transport : trou vide, rien à dévisser
          if (fait(m)) { if (!suivante(m)) return false; m += 1; t = 0; man[m].cree?.(man[m]); }
          enCours = true; return true;
        },
      };
    }
    this.charges += 1; this.onProgres?.(this.charges, this.total, 'Cubex MRI 5200');
    return cubex;
  }

  // Détails ajoutés dans Unreal (dossier Cubex_Details) : maillages générés en coordonnées monde,
  // posés à l'origine. La lampe et les boyaux du haut suivent la tête au repos (la Cubex
  // animée d'Unreal part 27,7 cm plus bas ; ici la tête est à sa position du modèle pieces-3d).
  async detailsCubex() {
    // (v75) 'Cubex_Tete_Rouge_v2' retirée : sa coque rouge cachait les moteurs de rotation de la tête (archive/LISEZMOI.md)
    const noms = ['Cubex_Panier_v3', 'Cubex_Capot', 'Cubex_Distributeur', 'Cubex_Boulonnerie',
      'Cubex_Lampe_DEL', 'Cubex_Boyaux_Mat_Haut5', 'Cubex_Boyaux_Mat_Bas2'];
    const reglage = { Boulon: [0.9, 0.4], Chrome: [1, 0.15], Inox: [0.9, 0.35], Embout: [0.9, 0.35], Chaine: [0.9, 0.45],
      Rouge: [0.3, 0.55], Tole: [0.4, 0.5], Deploye: [0.6, 0.6], Grille: [0.6, 0.6], Noir: [0.2, 0.7], Caoutchouc: [0, 0.85],
      Spirale: [0.1, 0.7], SpiraleNoire: [0, 0.8], Plastique: [0, 0.6], Bleu: [0, 0.55], Jaune: [0.2, 0.55], Boitier: [0.5, 0.5] };
    const lumineux = { Lentille: 3, VoyantVert: 2, Ambre: 1.5, Ecran: 0.8 };
    const groupe = new THREE.Group(); groupe.name = 'Cubex_Details'; this.scene.add(groupe);
    const suiveurs = new Set(['Cubex_Lampe_DEL', 'Cubex_Boyaux_Mat_Haut5']);
    this.suitChariot = new THREE.Group(); this.suitChariot.name = 'Cubex_Suit_Chariot'; this.scene.add(this.suitChariot);
    await Promise.all(noms.map(async n => {
      const o = (await this.charge(n + '.glb')).scene; o.name = n;
      (suiveurs.has(n) ? this.suitChariot : groupe).add(o);
      if (suiveurs.has(n)) o.traverse(m => { if (m.isMesh) m.userData.anime = true; });
      o.traverse(m => {
        if (!m.isMesh) return;
        for (const mat of [].concat(m.material)) {
          const r = reglage[mat.name]; if (r) { mat.metalness = r[0]; mat.roughness = r[1]; }
          const e = lumineux[mat.name]; if (e) { mat.emissive = mat.color.clone(); mat.emissiveIntensity = e; }
        }
      });
    }));
    // Même usure que la Cubex (hauteurs mesurées depuis le sol de la galerie, y = 0 ; graisse de la tête et du mât).
    const { usureCubex } = await import('./p3d/viewer/usure.js');
    const monde = new THREE.Object3D();
    usureCubex(groupe, { reference: monde, solY: 0, ton: 0.6, neuve: true });
    usureCubex(this.suitChariot, { reference: monde, solY: 0, ton: 0.6, graisse: 0.8, neuve: true });
    // décalques (dans Unreal : DecalSize = demi-taille, y = hauteur, z = largeur avec roulis 90)
    const tl = new THREE.TextureLoader();
    const decal = (img, X, Y, Z, demiH, demiL, rotY) => {
      const t = tl.load('decals/' + img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(demiL * 2 / 100, demiH * 2 / 100),
        new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.position.copy(U(X, Y, Z)); m.rotation.y = rotY; m.receiveShadow = true; groupe.add(m); return m;
    };
    decal('T_Decal_Panneau_Roger.png', 177.2, -71, 140, 43, 29, -Math.PI / 2);
    decal('T_Decal_Leviers.png', 175.1, -40, 186, 2.8, 66, -Math.PI / 2);
    decal('T_Decal_MRI.png', 400, -131.2, 124, 24, 52, Math.PI);
    porteLampeTete(this.suitChariot, new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.5, metalness: 0.7 }));
    // lumière DEL du mât, dirigée vers le collet
    const sp = new THREE.SpotLight(0xfff4e0, 6, 9, 0.6, 0.5, 1.5);
    sp.position.copy(U(661, -74.5, 262.8)); sp.target.position.copy(U(690, -40, 0));
    this.suitChariot.add(sp); this.scene.add(sp.target);
    this.detailsUnreal = groupe;
    return groupe;
  }

  // Sol du chantier généré pour Unreal (Sol_Chantier, Sol_Collets, Sol_Eclats) : il recouvre la cuvette
  // de la galerie, à z ≈ 0 comme la base de tous les objets posés.
  async solGenere() {
    const mats = { sol: materiauSol(0), eclats: materiauSol(1), trou: materiauSol(2) }, racines = {};
    for (const n of ['Sol_Chantier', 'Sol_Collets', 'Sol_Eclats']) {
      const o = (await this.charge(n + '.glb')).scene; o.name = n;
      o.traverse(m => { if (m.isMesh) { m.material = mats[m.material.name] || mats.sol; m.castShadow = n === 'Sol_Eclats'; m.receiveShadow = true; } });
      o.userData.sansRelief = true;   // le sol lui-même ne compte pas dans le masque du dénivelé
      this.scene.add(o); racines[n] = o;
    }
    // (v46) le collet du trou en cours de forage vient sous la tige (il était 17 cm à côté) ; son bourrelet de cuttings
    // sort du sol fixe et devient la couche lavable au boyau (arrosage.js)
    this.bourrelet = degageCollet(racines);
  }

  // Place de travail type « Typical Cubex Work Place 2 » (dessin M.R.I.) : le long de la paroi +Y, à côté du surcompresseur :
  // conteneur rouge, palette de barils, coffre à outils ITH (le support grillagé du front est en archive depuis la v48).
  // Rien d'eux ne dépasse le R-55 côté entrée : le ruban est à plus de 3 m du coffre et des barils, même avancé par D01.
  async poseRangee() {
    const S = this.scene;
    const pose = (o, X, Y, lacet) => { o.position.copy(U(X, Y, 0)); o.rotation.y = -lacet * RAD; o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); S.add(o); this.solide(o, 0.04); return o; };
    this.conteneurRouge = pose(conteneur(), 1280, 212, 180);
    this.acteur('conteneur', this.conteneurRouge, "Conteneur d'entreposage", { cible: false });
    this.paletteBarils = pose(paletteBarils(), 1440, 197, 180);
    this.acteur('palette_barils', this.paletteBarils, "Palette de rétention et barils d'huile", { cible: false });
    const cof = (await this.charge('coffre_ith.glb')).scene; cof.name = 'Coffre_ITH';
    this.coffreITH = pose(cof, 1586, 210, 180);
    this.acteur('coffre_ith', this.coffreITH, 'Coffre à outils', { cible: false });
    // (v48) support de panneaux de grillage entreposés au front : retiré de la scène (François : « pas besoin entreposé
    // grillage »), gardé en archive (archive/LISEZMOI.md). Pour le remettre : SUPPORT_GRILLAGE = true.
    const SUPPORT_GRILLAGE = false;
    if (SUPPORT_GRILLAGE) {
      // panneau de grillage : pied au sol, centré
      const pan = (await this.charge('panneau_grillage.glb')).scene;
      const b = new THREE.Box3().setFromObject(pan), c = b.getCenter(new THREE.Vector3());
      const panneau = new THREE.Group(); pan.position.set(-c.x, -b.min.y, -c.z); panneau.add(pan);
      this.supportGrillage = pose(supportGrillage(panneau, 7), 55, 180, 90);
      this.acteur('support_grillage', this.supportGrillage, 'Support de panneaux de grillage', { cible: false });
    }
  }

  // sort un nœud de son lot en gardant sa place monde, dans un pivot posé au bas-centre de sa boîte
  extrait(noeud) {
    this.scene.updateMatrixWorld(true);
    this.scene.attach(noeud);
    const b = new THREE.Box3().setFromObject(noeud), c = b.getCenter(new THREE.Vector3()); c.y = b.min.y;
    const p = new THREE.Group(); p.name = 'pivot_' + noeud.name; p.position.copy(c); this.scene.add(p); p.attach(noeud);
    return p;
  }
  // déplace un pivot pour que son bas-centre arrive à (X, Y, Z) Unreal, lacet en degrés
  place(p, X, Y, Z = 0, lacet = 0) { p.position.copy(U(X, Y, Z)); p.rotation.y = -lacet * RAD; return p; }

  acteur(id, objet, nom, opts = {}) {
    const a = { id, objet, nom, pick: opts.pick || [objet], cible: opts.cible ?? true };
    this.acteurs[id] = a;
    if (a.cible) for (const p of a.pick) { p.traverse(o => { if (o.isMesh) o.userData.acteur = id; }); this.pickables.push(p); }
    return a;
  }

  // mémorise l'état de départ (position, rotation, échelle, visibilité) de tous les acteurs
  memorise() {
    for (const a of Object.values(this.acteurs)) {
      a.objet.traverse(o => this.etatInitial.set(o, { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: o.visible, m: o.material }));
    }
  }
  restaure() {
    for (const [o, e] of this.etatInitial) { o.position.copy(e.p); o.quaternion.copy(e.q); o.scale.copy(e.s); o.visible = e.v; if (o.isMesh) o.material = e.m; }
    for (const f of this.nettoyages || []) f();
    this.nettoyages = [];
    for (const o of [this.foreur, this.aide]) if (o) o.userData.tient = null;
  }

  async construit() {
    const S = this.scene;
    // ---------- éclairage de mine : projecteurs DEL durs, lampes chaudes faibles, ambiant très bas ----------
    S.add(new THREE.HemisphereLight(0x8890a0, 0x201a14, 0.18));
    // reflets faibles pour les métaux (sans environnement, une pièce métallique sort noire)
    const pm = new THREE.PMREMGenerator(this.renderer);
    S.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; S.environmentIntensity = 0.16;
    // lampe de la barricade (côté arrivée)
    const lb = new THREE.PointLight(0xfff0dc, 40, 9, 2); lb.position.copy(U(2688, 0, 330)); S.add(lb);
    const matBoite = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.6, metalness: 0.4 }), matVerre = new THREE.MeshBasicMaterial({ color: 0xffffff }), matAmpoule = new THREE.MeshBasicMaterial({ color: 0xffe2b8 });
    matVerre.color.multiplyScalar(6); matAmpoule.color.multiplyScalar(2.5);   // (v69) sources allumées : plus claires que le blanc d'une surface éclairée
    // éblouissement des lampes (halos.js) ; ajouté à la scène à la fin de charge()
    const fog = S.fog, halos = this.halos = new Halos({ brume: fog?.isFog ? [fog.near, fog.far] : [26, 48] });
    // (v82) le 3e, qui éclairait le fond de l'entrée derrière le visiteur, est devant le bout du R-55 : celui du milieu est maintenant
    // au-dessus de lui, et la première machine qu'on voit en arrivant recevait quatre fois moins de lumière
    const projecteurs = [[271, 120], [1840, 120], [2336, 120], [1050, -150]];
    projecteurs.forEach(([X, Y], i) => {
      const s = new THREE.SpotLight(0xeef2ff, i === 3 ? 45 : 90, 26, 58 * RAD, 0.55, 2);
      s.position.copy(U(X, Y, 400)); s.target.position.copy(U(X - 150, Y * 0.5, 0));
      if (i === 3) s.target.position.copy(U(640, -20, 60));
      // téléphone : 2 projecteurs sur 4 portent ombre (zone foreuse, zone des compresseurs) ; bureau : 3. Cartes 1024, calculées une fois par partie (main.js)
      s.castShadow = this.mobile ? (i === 1 || i === 3) : (i < 2 || i === 3); s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.03;
      S.add(s, s.target);
      // boîtier du projecteur. (v69) Le verre était tourné vers la voûte : d'en bas, on ne voyait qu'une boîte noire.
      // Le boîtier est maintenant orienté comme son faisceau et son verre allumé se voit depuis la zone éclairée.
      const axe = s.target.position.clone().sub(s.position).normalize();
      const boite = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.34), matBoite);
      boite.position.copy(s.position).addScaledVector(axe, -0.172); boite.lookAt(s.target.position); S.add(boite);
      if (i < 3) pendProjecteur(S, boite, matBoite);   // le 4e est caché dans la gaine de ventilation
      // (v82) verre bombé, 2 cm en avant du boîtier : une simple plaque vue de côté se réduisait à trois points blancs
      const verre = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.02), matVerre);
      verre.position.copy(s.position).addScaledVector(axe, 0.008); verre.lookAt(s.target.position); S.add(verre);
      // le 4e projecteur n'a pas de boîtier visible (il est dans la gaine de ventilation) : il n'éblouit pas
      // (source : le verre ci-dessus)
      if (i < 3) halos.ajoute({ position: s.position, axe: s.target.position.clone().sub(s.position), couleur: 0xeef2ff, rayon: 1.2, avance: 0.2,
        source: { eclat: matVerre.color.r, aire: 0.22 * 0.14 } });
    });
    [[150, 0], [900, 0], [3559, 0], [2708, 0]].forEach(([X, Y]) => {
      const p = new THREE.PointLight(0xffd6aa, 10, 11, 2); p.position.copy(U(X, Y, 350)); S.add(p);
      const ampoule = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), matAmpoule);
      ampoule.position.copy(p.position); S.add(ampoule); pendAmpoule(S, p.position, matBoite);
      halos.ajoute({ position: p.position, couleur: 0xffd6aa, rayon: 0.7, avance: 0.12,
        source: { eclat: matAmpoule.color.r, aire: Math.PI * 0.05 * 0.05 } });
    });
    // lampe du casque du visiteur (attachée à la caméra par main.js)
    this.lampeCasque = new THREE.SpotLight(0xfff4e6, 9, 14, 24 * RAD, 0.6, 2);

    // ---------- sol de galerie : 2 copies de galerie.glb (la 2e en miroir) = 37 m ; seul le sol est gardé ----------
    // Le roc, le treillis et les boulons sont générés (js/galerie.js) une fois les objets posés.
    const gal = (await this.charge('galerie.glb')).scene;
    for (const n of ['Galerie_Roc', 'Galerie_Grillage', 'Galerie_Soutenement']) gal.getObjectByName(n)?.removeFromParent();
    // (v38) l'ancien sol de galerie.glb, caché sous le sol généré, est descendu de 15 cm : il ne perce plus dans les creux du dénivelé
    { const gs = gal.getObjectByName('Galerie_Sol'); if (gs) gs.position.y -= 0.15; }
    S.add(gal);
    const gal2 = gal.clone(); gal2.position.x = 36.5; gal2.scale.x = -1; S.add(gal2);
    gal.userData.sansRelief = gal2.userData.sansRelief = true;
    for (const g of [gal, gal2]) g.traverse(o => { if (o.isMesh) { o.castShadow = false; this.occultants.push(o); if (o.material) this.assombrit(o.material, 0.8); } });

    const taches = [];
    // ---------- machines ----------
    taches.push(this.detailsCubex());
    taches.push(this.solGenere());
    taches.push(this.cubexDetaillee(421.48, -40, 0).then(o => { this.cubex = o; this.acteur('cubex', o, 'Foreuse Cubex MRI 5200', { cible: false }); o.userData.solide = this.solide(o, 0.05); o.traverse(m => { if (m.isMesh) this.occultants.push(m); }); }));
    // (v82) R-55 et surcompresseur à 7 m au moins de la foreuse (ils étaient à 5,2 et 5,9 m), mesurés entre les machines : Standard
    // de positionnement des équipements et PRO-OP-ITH-007, point 6. Entre l'avant du R-55 et le coffre à outils : le passage à pied.
    taches.push(this.pose('r55.glb', 1904, 60, 0).then(o => { this.acteur('r55', o, 'Compresseur R-55', { cible: false });
      // (v81) sa barre d'attelage, à 52 cm du sol, comptait pour de la carrosserie : l'emprise touchait presque le conteneur, et on ne pouvait plus aller à pied de l'entrée à la foreuse
      o.userData.solide = this.solide(o, 0.05, 0.55); }));
    // Surcompresseur R-55 Booster sur son chariot (pieces-3d v2, manuel CUBEX/MRI R-55 Booster Reciprocating F03-F05) :
    // bout arrière (sortie HP et entrée BP) vers la foreuse, timon vers le fond de la galerie. L'ancien patin ouvert est dans archive/.
    taches.push(this.pose('surcompresseur_r55_booster.glb', 1580, -146, 0).then(o => { this.acteur('surcompresseur', o, 'Surcompresseur R-55 Booster', { cible: false }); o.userData.solide = this.solide(o, 0.05); }));
    // ---------- lots air / eau / électricité / balisage (pivot = origine du lot) ----------
    taches.push(this.pose('SM_AEE_P01_Air.glb', 1085, -40, 0).then(o => this.lotAir = o));
    taches.push(this.pose('SM_AEE_P02_Eau.glb', 1080, -135, 0).then(o => this.lotEau = o));
    taches.push(this.pose('SM_AEE_P03_Electricite.glb', 1050, -263, 0).then(o => { this.lotElec = o; this.archive(o, ARCHIVE_P03); poseElectricite(this, o); }));
    taches.push(this.pose('SM_AEE_P04_Balisage.glb', 3008, -200, 0).then(o => this.lotBalisage = o));
    taches.push(this.charge('Lot_Securite_Complet.glb').then(g => { this.lotSecu = g.scene; S.add(g.scene); }));
    // ---------- décor ----------
    for (let i = 0; i < 6; i++) taches.push(this.pose('gaine.glb', -20 + 600 * i, -160, 390));
    for (let i = 0; i < 6; i++) taches.push(this.pose('gaine.glb', 3620 - 600 * i, -160, 390, 180));
    // tas de roche : on ne marche pas dedans (seule la partie au-dessus du genou fait obstacle)
    taches.push(this.pose('roche_a.glb', -22, 130, 0, 90).then(o => this.solide(o)));
    taches.push(this.pose('roche_b.glb', 2958, 262, 0).then(o => this.solide(o)));
    // chevalet à 17 cm du rack à tiges (il passait à travers sa dernière tige et son cadre)
    taches.push(this.pose('SM_Chevalet_Bois.glb', 810, 182, 0));
    taches.push(this.pose('SM_Boite_Cles.glb', 810, 182, 90.5));
    taches.push(this.pose('SM_Chiffon.glb', 785, 183, 57));
    taches.push(this.pose('SM_Chaudiere_Graisse.glb', 712, -222, 0));
    taches.push(this.pose('SM_Bidon_Huile_20L.glb', 1890, -232, 0));
    // ---------- train de forage ----------
    // rack à tiges contre la paroi gauche (photo de la place de travail, 2026-11-29 ; cadre refait en v27) : 12 tiges 3 1/2 po jaunes, un peu sales,
    // inclinées à 17°, appuyées sur le dossier du rack ; origine 8 cm devant le treillis (z 2,74) : rien ne touche la paroi,
    // et 4 places libres pour les tiges que l'aide-foreur sort du trou
    taches.push(this.charge('SM_Tige_5pi_Jaune.glb').then(g => {
      g.scene.traverse(o => { if (o.isMesh && o.material.color) o.material.color.multiply(new THREE.Color(0.6, 0.6, 0.52)); });   // jaune terni par la boue grise (v82 : sans tirer sur l'orange)
      const r = construitRack(g.scene, { nb: 12, libres: 4, inclinaison: 17 }); r.position.copy(U(952, 266, 0)); this.scene.add(r); this.rackTiges = r;
    }));
    // (v34) les 6 tiges 5 1/2 po appuyées à la paroi sont retirées : jamais de tige accotée au mur (archive/LISEZMOI.md)
    taches.push(this.pose('SM_Chariot_Marteau.glb', 1150, 105, 0, 90).then(o => this.chariot = o));
    taches.push(this.pose('SM_Chariot_Chaine.glb', 1150, 105, 0, 90).then(o => this.chaine = o));
    // le marteau (211 lb) repose sur la pelle du chariot (dessus à 0,6 cm du sol) ; il flottait 13 cm plus haut
    taches.push(this.pose('SM_Marteau_6po.glb', 1150, 105, 0.7, 90).then(o => this.marteau = o));
    taches.push(this.pose('SM_DriverSub_6po.glb', 1150, 105, 122.7, 90).then(o => this.driverSub = o));
    taches.push(this.pose('SM_Bit_6po.glb', 1060, 160, 0).then(o => this.bit6 = o));
    taches.push(this.pose('SM_Bit_10po.glb', 1068, 205, 0));
    taches.push(this.pose('SM_CasseBit_6po.glb', 1095, 175, 0));
    // (v34) le marteau 4 po couché au sol est retiré (archive/LISEZMOI.md)
    await Promise.all(taches);
    await this.poseRangee();
    await this.galerieGeneree();
    await this.boyauxSimules();
    // gaines : version détaillée près du visiteur (plis du conduit), allégée ailleurs
    const gaines = this.scene.children.filter(o => o.userData.fichier === 'gaine.glb'), gHD = (await this.charge('gaine_hd.glb')).scene;
    // (v69) La toile de la gaine ne reçoit plus d'ombres : rien ne passe entre elle et les lampes, et sa propre ombre
    // (carte de 1 024 points) y dessinait de près des taches sombres déchiquetées. Les plis de la version détaillée
    // sont adoucis de moitié : une toile gonflée par le ventilateur a des plis mous, pas des écailles.
    const toile = (racine, adoucir) => racine.traverse(m => {
      if (!m.isMesh || m.material?.name !== 'M_Gaine_Ventilation') return;
      m.receiveShadow = false;
      const g = m.geometry, P = g.attributes.position, N = g.attributes.normal;
      if (!adoucir || !N || g.userData.plisAdoucis) return;
      g.userData.plisAdoucis = true;
      let y0 = 0, z0 = 0; for (let i = 0; i < P.count; i++) { y0 += P.getY(i); z0 += P.getZ(i); } y0 /= P.count; z0 /= P.count;   // axe de la gaine (elle est droite, le long de x)
      for (let i = 0; i < P.count; i++) {
        let ry = P.getY(i) - y0, rz = P.getZ(i) - z0; const r = Math.hypot(ry, rz) || 1; ry /= r; rz /= r;
        let nx = N.getX(i) * 0.5, ny = N.getY(i) * 0.5 + ry * 0.5, nz = N.getZ(i) * 0.5 + rz * 0.5; const l = Math.hypot(nx, ny, nz) || 1;
        N.setXYZ(i, nx / l, ny / l, nz / l);
      }
      N.needsUpdate = true;
    });
    for (const g of gaines) toile(g, false);
    toile(gHD, true);
    const gainesHD = gaines.map(g => { const h = gHD.clone(); h.position.copy(g.position); h.rotation.copy(g.rotation); h.scale.copy(g.scale); return h; });
    this.lodTranches(gaines, gainesHD, /./, { rayon: 5, occultant: false });
    await raccordeBoyauxSol(this);   // boyaux au sol : chaque bout sur son raccord (avant les acteurs et la fusion du décor)
    brancheCubex(this);              // câble 600 V : son bout entre dans le panneau électrique de la foreuse
    this.organiseLots();
    this.construitAjouts();
    await this.organiseTravailleurs();
    this.organiseTrainForage();
    prepareEquipements(this);   // équipements déplaçables (amenagement.js) : avant la fusion et memorise()
    this.majReliefSol();        // dénivelé du sol, plat sous tout ce qui est posé (v36)
    this.asseoirTravailleurs();
    // (v76) repères des pièces de la fiche d'entretien mensuel : avant la fusion, tant que les pièces ont leurs maillages
    this.reperesEntretien = resoutReperes(this, this.pointsEntretien);
    this.fusionneDecor();
    this.fusionneCorps();
    if (this.mobile) { this.decoupeFixes(); this.prepareDistance(); }
    // (v71) normales nulles des triangles aplatis (Cubex) : réparées une fois tout fusionné, sans retirer un sommet
    // (l'occlusion cuite, l'usure et les formes d'ombre restent valables). Voir normales.js.
    this.statNormales = repareNormales(this.scene);
    this.memorise();     // après la fusion : restaure() remet aussi les maillages fusionnés (matériau changé par D06…)
    // (v68) survol, clic et toucher : les gros maillages (décor et pièces réunis, galerie) et les travailleurs ne sont
    // plus essayés triangle par triangle, mais par blocs de triangles voisins (pointage.js). Mêmes objets pointés, pour
    // 20 à 45 fois moins de calcul sur les vues de contrôle.
    this.statPointage = accelerePointage([this.scene]);
    // éblouissement des lampes : ajouté en dernier (ni fusionné, ni découpé, ni pointé) ; les lampes de casque suivent leur porteur
    if (this.halos) { this.scene.add(this.halos.objet); this.anim.push(() => this.halos.maj()); }
  }

  // ---------- dénivelé du sol (v36) : masque vu de dessus ----------
  // Chaque sommet (ou la boîte, pour un maillage animé) de ce qui touche le sol (< 35 cm) marque sa case de 5 cm ;
  // le relief est nul jusqu'à 10 cm de ces cases et complet à 70 cm. Les objets cachés comptent aussi : les parties
  // (erreurs, transport) les montent ou les déplacent. Refait après chaque déplacement (main.js, avec les ombres).
  majReliefSol() {
    const t0 = performance.now(), Z = RELIEF.uMasqueZone.value, pas = 0.05;
    const nx = Math.round((Z.z - Z.x) / pas), nz = Math.round((Z.w - Z.y) / pas);
    const pris = new Uint8Array(nx * nz), b = new THREE.Box3();
    // cases de 5 cm touchées par le maillage en cours : chacune notée une fois, dans l'ordre où elle est rencontrée
    const tampon = this.reliefTampon?.length === nx * nz ? this.reliefTampon : (this.reliefTampon = new Uint32Array(nx * nz));
    let estampe = this.reliefEstampe || 0, liste = [];
    const marque = (x, z) => {
      const i = Math.floor((x - Z.x) / pas), j = Math.floor((z - Z.y) / pas); if (i < 0 || j < 0 || i >= nx || j >= nz) return;
      const k = j * nx + i; if (tampon[k] !== estampe) { tampon[k] = estampe; liste.push(k); }
    };
    const boite = (bb) => { for (let x = bb.min.x; x <= bb.max.x + pas; x += pas) for (let z = bb.min.z; z <= bb.max.z + pas; z += pas) marque(Math.min(x, bb.max.x), Math.min(z, bb.max.z)); };
    // sommets à moins de 35 cm du sol : lecture directe des tableaux (quantifiés ou non), hauteur calculée en premier
    const sommetsBas = (o) => {
      const P = o.geometry.attributes.position, n = P.count, E = o.matrixWorld.elements, entrelace = P.isInterleavedBufferAttribute;
      const A = entrelace ? P.data.array : P.array, saut = entrelace ? P.data.stride : P.itemSize;
      const div = !P.normalized ? 1 : A instanceof Int16Array ? 32767 : A instanceof Uint16Array ? 65535 : A instanceof Int8Array ? 127 : A instanceof Uint8Array ? 255 : 1;
      const borne = P.normalized && (A instanceof Int16Array || A instanceof Int8Array);
      const e0 = E[0], e1 = E[1], e2 = E[2], e4 = E[4], e5 = E[5], e6 = E[6], e8 = E[8], e9 = E[9], e10 = E[10], e12 = E[12], e13 = E[13], e14 = E[14];
      const w = 1 / E[15];   // 1 pour une pose ordinaire (même calcul que Vector3.applyMatrix4)
      for (let k = 0, j = entrelace ? P.offset : 0; k < n; k++, j += saut) {
        let x = A[j], y = A[j + 1], z = A[j + 2];
        if (div !== 1) { x /= div; y /= div; z /= div; if (borne) { if (x < -1) x = -1; if (y < -1) y = -1; if (z < -1) z = -1; } }
        if ((e1 * x + e5 * y + e9 * z + e13) * w < 0.35) marque((e0 * x + e4 * y + e8 * z + e12) * w, (e2 * x + e6 * y + e10 * z + e14) * w);
      }
    };
    this.scene.updateMatrixWorld(true);
    // empreinte de chaque maillage gardée en cache tant qu'il n'a pas bougé (un glisser ne refait que l'objet déplacé)
    // (v67) Les ombres sont recalculées 4 fois par seconde pendant une manœuvre et ce calcul les accompagne (30 ms à
    // chaque fois sur un ordinateur, bien plus sur une tablette : un à-coup 4 fois par seconde). La pose de chaque
    // maillage est comparée nombre à nombre (plus de clé en texte pour 900 maillages), les sommets des pièces qui
    // bougent sont lus directement, et la carte du dénivelé n'est refaite que si l'empreinte au sol a changé (le mât,
    // la tête et les tiges bougent au-dessus d'une machine qui a déjà aplani le sol sous elle).
    const cache = this.empreintes || (this.empreintes = new Map()), vus = new Set();
    let change = this.reliefPris?.length !== nx * nz;
    const parcours = (o) => {
      if (o.userData.sansRelief) return;
      if (o.isMesh && o.geometry?.attributes?.position) {
        vus.add(o);
        const E = o.matrixWorld.elements; let e = cache.get(o);
        let meme = !!e && !o.isSkinnedMesh;   // maillage animé : toujours refait (sa boîte suffit)
        if (meme) for (let q = 0; q < 16; q++) if (e.pose[q] !== E[q]) { meme = false; break; }
        if (!meme) {
          estampe++; liste = [];
          b.setFromObject(o);
          // plus de 30 m : c'est le sol de la galerie. Les cônes retournés, réunis en un seul maillage de 34 m, comptent quand même :
          // sans eux, le relief recouvrait 17 trous sur 26 (jusqu'à 18 cm)
          if (!b.isEmpty() && b.min.y < 0.35 && (b.max.x - b.min.x < 30 || o.userData.poseAuSol)) {
            const pos = o.geometry.attributes.position;
            if (o.isSkinnedMesh || o.isInstancedMesh || pos.count > 400000) boite(b);
            else sommetsBas(o);
          }
          const neuves = Int32Array.from(liste), avant = e?.cases;
          if (!avant || avant.length !== neuves.length) change = true;
          else for (let q = 0; q < neuves.length; q++) if (avant[q] !== neuves[q]) { change = true; break; }
          if (e && e.pose.length === 16) { e.pose.set(E); e.cases = neuves; } else { e = { pose: Float64Array.from(E), cases: neuves }; cache.set(o, e); }
        }
      }
      for (const c of o.children) parcours(c);
    };
    parcours(this.scene);
    if (estampe > 4e9) { estampe = 0; tampon.fill(0); }
    this.reliefEstampe = estampe;
    for (const o of cache.keys()) if (!vus.has(o)) { if (cache.get(o).cases.length) change = true; cache.delete(o); }
    if (change) {
      for (const e of cache.values()) { const C = e.cases; for (let q = 0; q < C.length; q++) pris[C[q]] = 1; }
      // même empreinte au sol qu'au calcul précédent (une pièce a bougé au-dessus d'un sol déjà aplani) : rien à refaire
      const A = this.reliefPris;
      if (A?.length === pris.length) { change = false; for (let k = 0; k < pris.length; k++) if (A[k] !== pris[k]) { change = true; break; } }
    }
    if (!change) { this.reliefMs = +(performance.now() - t0).toFixed(0); return false; }
    this.reliefPris = pris; this.reliefVersion = (this.reliefVersion || 0) + 1;
    // distance (m) à la case prise la plus proche : chanfrein en deux passes
    const D = new Float32Array(nx * nz), INF = 1e6, d1 = pas, d2 = pas * Math.SQRT2;
    for (let k = 0; k < D.length; k++) D[k] = pris[k] ? 0 : INF;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; let d = D[k];
      if (i > 0) d = Math.min(d, D[k - 1] + d1); if (j > 0) { d = Math.min(d, D[k - nx] + d1); if (i > 0) d = Math.min(d, D[k - nx - 1] + d2); if (i < nx - 1) d = Math.min(d, D[k - nx + 1] + d2); } D[k] = d; }
    for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { const k = j * nx + i; let d = D[k];
      if (i < nx - 1) d = Math.min(d, D[k + 1] + d1); if (j < nz - 1) { d = Math.min(d, D[k + nx] + d1); if (i < nx - 1) d = Math.min(d, D[k + nx + 1] + d2); if (i > 0) d = Math.min(d, D[k + nx - 1] + d2); } D[k] = d; }
    const data = new Uint8Array(nx * nz);
    // relief brut calculé une fois (centre de chaque case), puis multiplié par le masque
    if (!this.reliefBrut || this.reliefBrut.length !== nx * nz) {
      this.reliefBrut = new Float32Array(nx * nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) this.reliefBrut[j * nx + i] = reliefBrut(Z.x + (i + 0.5) * pas, Z.y + (j + 0.5) * pas);
    }
    for (let k = 0; k < D.length; k++) {
      let t = Math.min(1, Math.max(0, (D[k] - 0.1) / 0.6)); t = t * t * (3 - 2 * t);
      data[k] = Math.round(255 * Math.min(1, Math.max(0, (this.reliefBrut[k] * t - H_MIN) / H_ETENDUE)));
    }
    let tex = RELIEF.uMasque.value;
    if (!tex || tex.image.width !== nx) {
      tex = new THREE.DataTexture(data, nx, nz, THREE.RedFormat, THREE.UnsignedByteType);
      tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      RELIEF.uMasque.value = tex;
    } else tex.image.data.set(data);
    tex.needsUpdate = true; RELIEF.uRelief.value = 1;
    if (!RELIEF.uEau.value) RELIEF.uEau.value = this.carteEau(nx, nz, pas, Z);
    if (!this.eclats3D) this.semeEclats(data, nx, nz, pas, Z);
    // les travailleurs étaient posés sur l'ancien relief (retour au menu après D08 : le foreur restait à 6 cm du sol) :
    // ils prennent la hauteur du nouveau, sans que leur posture change
    for (const o of [this.foreur, this.aide]) if (o?.parent === this.scene) o.position.y = hauteurSol(o.position.x, o.position.z);
    this.reliefMs = +(performance.now() - t0).toFixed(0);
    return true;
  }

  // ---------- éclats de roc en 3D (v39) ----------
  // Le marteau ITH fracasse la roche : éclats anguleux de 1 à 9 cm, plus serrés près des collets et dans le cordon
  // de déblais au pied des parois, posés sur le relief (même hauteur que le sol), jamais sous un objet posé.
  semeEclats(data, nx, nz, pas, Z) {
    let alea = 12345; const rnd = () => (alea = (alea * 16807) % 2147483647) / 2147483647;
    const formes = [0, 1, 2, 3].map(k => {   // 4 éclats anguleux : icosaèdres cabossés, aplatis
      const g = new THREE.IcosahedronGeometry(1, 0); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.7 + rnd() * 0.6), p.getY(i) * (0.35 + rnd() * 0.3), p.getZ(i) * (0.7 + rnd() * 0.6));
      g.computeVertexNormals(); g.translate(0, 0.25, 0); return g;
    });
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0, envMapIntensity: 0.25 });
    const n = this.mobile ? 1600 : 5200, parForme = Math.ceil(n / formes.length);
    const groupe = new THREE.Group(); groupe.name = 'Eclats_3D'; groupe.userData.sansRelief = true;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), po = new THREE.Vector3(), c = new THREE.Color();
    const collets = [[7.02, -0.41], [6.9, 1.2], [7.8, 1.1]];   // densité des éclats : inchangée, pour qu'ils restent où ils étaient
    // hauteur du maillage Sol_Chantier lui-même (avant relief), en cases de 10 cm : les éclats s'y posent exactement
    const base = new Float32Array(Math.ceil((Z.z - Z.x) / 0.1) * Math.ceil((Z.w - Z.y) / 0.1)).fill(NaN), bnx = Math.ceil((Z.z - Z.x) / 0.1);
    const solM = this.scene.getObjectByName('Sol_Chantier'), vv = new THREE.Vector3();
    solM?.traverse(o => { if (!o.isMesh) return; const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) { vv.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); const bi = Math.floor((vv.x - Z.x) / 0.1), bj = Math.floor((vv.z - Z.y) / 0.1);
        if (bi >= 0 && bj >= 0 && bi < bnx) { const k = bj * bnx + bi; base[k] = isNaN(base[k]) ? vv.y : Math.max(base[k], vv.y); } } });
    const solBase = (x, z) => { const v = base[Math.floor((z - Z.y) / 0.1) * bnx + Math.floor((x - Z.x) / 0.1)]; return isNaN(v) ? 0.075 : v; };
    for (const g of formes) {
      const im = new THREE.InstancedMesh(g, mat, parForme); let k = 0, essais = 0;
      while (k < parForme && essais++ < parForme * 40) {
        const x = Z.x + 0.8 + rnd() * (Z.z - Z.x - 1.6), z = -2.45 + rnd() * 4.9;
        const i = Math.floor((x - Z.x) / pas), j = Math.floor((z - Z.y) / pas), mval = data[j * nx + i];
        const brut = this.reliefBrut[j * nx + i], h = mval / 255 * H_ETENDUE + H_MIN;
        if (Math.abs(h - brut) > 0.01 && brut > 0.02) continue;   // zone aplanie sous un objet : pas d'éclat
        const pres = collets.reduce((a, [cx, cz]) => Math.max(a, 1 - Math.hypot(x - cx, z - cz) / 2.2), 0) * 0.8 + Math.max(0, (Math.abs(z) - 1.6) / 0.9) * 0.6 + 0.12;
        if (rnd() > pres) continue;
        const t = Math.min(0.028, 0.008 + Math.pow(rnd(), 3) * 0.06);   // petits éclats seulement (v52 : au-delà de 3 cm, ce sont les roches scannées de semeRoches)
        e.set((rnd() - 0.5) * 0.6, rnd() * 6.28, (rnd() - 0.5) * 0.6); q.setFromEuler(e);
        po.set(x, hauteurSol(x, z) + solBase(x, z) - t * 0.15, z); sc.set(t, t, t);   // à demi enfoncé dans les fines
        const uv = rnd(), v = uv > 0.93 ? 0.3 + (uv - 0.93) * 4 : uv > 0.62 ? 0.09 + (uv - 0.62) * 0.35 : 0.03 + Math.pow(uv, 1.6) * 0.09;   // (v52) roc gris foncé, un tiers gris moyen, quelques éclats clairs de quartz
        // (v46) rien au-dessus de la bouche du trou en cours ni sous le boyau d'arrosage lové (tirages faits quand même :
        // les autres éclats restent où ils étaient)
        if (Math.hypot(x - TROU.x, z - TROU.z) < 0.15 || Math.hypot(x - LOVE.x, z - LOVE.z) < LOVE.r) continue;
        im.setMatrixAt(k, m4.compose(po, q, sc)); im.setColorAt(k, c.setRGB(v, v, v * 1.03));
        k++;
      }
      im.count = k; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = !this.mobile; im.receiveShadow = true; im.frustumCulled = false; groupe.add(im);
    }
    // (v52) les gros blocs à facettes de la v42 sont remplacés par des roches scannées (semeRoches)
    this.scene.add(groupe); this.eclats3D = groupe;
    if (this.mobile) this.figeSemis(groupe, groupe.children.slice());
    this.semeRoches(groupe, { data, nx, pas, Z, solBase });
  }

  // ---------- roches scannées (v52) ----------
  // D'après 12 photos de places de travail : le sol de cuttings fins est semé de roches de toutes tailles. Cailloux de
  // 3 à 12 cm un peu partout, éclats plats de 8 à 18 cm, blocs anguleux de 15 à 45 cm en cordon au pied des parois (la
  // chargeuse-navette y a poussé ce qu'elle n'a pas ramassé). Roc gris foncé, gris moyen poussiéreux, blocs clairs de
  // quartz, quelques faces rouillées. Jamais d'amas au milieu de la galerie, rien sous un objet posé.
  // Formes : roches_ith.glb (scans 3D Poly Haven, CC0, allégés dans Blender : eclat_01 à 09, gravier_01 à 05), les
  // mêmes que le simulateur DU (pieces-3d, decor/cuttings.js). Elles remplacent les gros blocs à facettes de la v42.
  async semeRoches(groupe, { data, nx, pas, Z, solBase }) {
    let g; try { g = await this.charge('roches_ith.glb', true); } catch (e) { console.warn('roches', e); return; }
    let alea = 20261205; const rnd = () => (alea = (alea * 16807) % 2147483647) / 2147483647;
    const formes = { eclat: [], gravier: [] };
    g.scene.traverse(o => { if (o.isMesh) formes[o.name.startsWith('eclat') ? 'eclat' : 'gravier'].push(o); });
    const mats = new Set(); for (const o of [...formes.eclat, ...formes.gravier]) mats.add(o.material);
    for (const m of mats) { m.metalness = 0; m.envMapIntensity = 0.25; for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap]) if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = this.mobile ? 2 : 8; t.needsUpdate = true; } }
    if (!this.mobile) for (const m of mats) grainRoche(m);   // (v54) grain, arêtes et fissures : le scan seul paraissait lisse
    const mobile = this.mobile, x0 = Z.x + 0.8, x1 = Z.z - 0.8, W = 2.45;
    const collets = [[7.02, -0.41], [6.9, 1.2], [7.8, 1.1]];
    // sol libre : le relief n'y est pas aplani sous un objet posé (foreuse, coffres, chariots, travailleurs)
    const plat = (x, z) => { const i = Math.floor((x - Z.x) / pas), j = Math.floor((z - Z.y) / pas), k = j * nx + i; if (i < 0 || j < 0 || i >= nx || !(k < data.length)) return true; return Math.abs(data[k] / 255 * H_ETENDUE + H_MIN - this.reliefBrut[k]) > 0.01; };
    const libre = (x, z, r, petit) => Math.abs(z) < W - r && x > x0 && x < x1 && (petit || Math.abs(z) > 1.25 + r)
      && !plat(x, z) && !plat(x + r, z) && !plat(x - r, z) && !plat(x, z + r) && !plat(x, z - r)
      && Math.hypot(x - TROU.x, z - TROU.z) > (petit ? 0.3 : 0.8) + r && Math.hypot(x - LOVE.x, z - LOVE.z) > LOVE.r + 0.15 + r
      && !collets.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < (petit ? 0.3 : 0.6) + r);
    const places = [];
    const tirer = (n, essais, f) => { let k = 0; for (let e = 0; e < essais && k < n; e++) { const p = f(); if (p && libre(p.x, p.z, p.r, p.petit) && !places.some(q => Math.hypot(q.x - p.x, q.z - p.z) < (q.r + p.r) * 0.85)) { places.push(p); k++; } } };
    const long = () => x0 + rnd() * (x1 - x0);
    // teintes (couleur d'instance, multipliée à la texture du scan) : [poids, r, g, b, écart]
    const TEINTES = [[0.4, 1, 1, 1.02, 0.25], [0.31, 1.7, 1.7, 1.73, 0.35], [0.14, 2.1, 2.07, 1.98, 0.5], [0.08, 1.8, 1.45, 1.1, 0.25], [0.07, 0.62, 0.63, 0.66, 0.1]];
    const teinte = () => { let t = rnd(), k = 0; while (k < TEINTES.length - 1 && t > TEINTES[k][0]) t -= TEINTES[k++][0]; const [, r, gg, b, e] = TEINTES[k], f = (1 + (rnd() - 0.5) * e) * TEINTE_ROCHES; return [r * f, gg * f, b * f]; };
    const bloc = (x, z, s, plus = {}) => ({ x, z, s, r: 0.12 * s, type: 'eclat', kf: Math.floor(rnd() * formes.eclat.length), plat: 0.8 + rnd() * 0.4, c: teinte(), ...plus });
    const caillou = (x, z, s) => ({ x, z, s, r: 0.03 * s, type: 'gravier', kf: Math.floor(rnd() * formes.gravier.length), plat: 0.7 + rnd() * 0.5, c: teinte(), petit: true });
    // 1) cordon au pied des parois : groupes de 2 à 5, un gros bloc entouré de plus petits
    for (let k = 0, ng = mobile ? 18 : 44; k < ng; k++) {
      const cx = long(), cote = rnd() < 0.5 ? -1 : 1, gros = rnd() < 0.3 ? 1.4 + rnd() * 0.45 : 0.85 + rnd() * 0.5;
      tirer(1, 30, () => bloc(cx + (rnd() - 0.5) * 0.3, cote * (W - 0.1 - 0.12 * gros - rnd() * 0.2), gros));
      tirer(1 + Math.floor(rnd() * 4), 60, () => { const s = 0.45 + rnd() * 0.6; return bloc(cx + (rnd() - 0.5) * 1.5, cote * (W - 0.08 - 0.12 * s - rnd() * 0.55), s); });
    }
    // 2) blocs isolés le long des parois, blocs moyens restés sur la place de travail (hors du passage central)
    tirer(mobile ? 14 : 36, 5000, () => { const s = 0.6 + rnd() * 0.7; return bloc(long(), (rnd() < 0.5 ? -1 : 1) * (W - 0.1 - 0.12 * s - rnd() * 0.45), s); });
    tirer(mobile ? 16 : 40, 9000, () => { const s = 0.5 + rnd() * 0.5; return bloc(long(), (rnd() < 0.5 ? -1 : 1) * (1.4 + rnd() * (W - 1.6)), s); });
    // 3) éclats plats épars (8 à 18 cm, couchés)
    tirer(mobile ? 40 : 110, 14000, () => { const s = 0.32 + rnd() * 0.3; return bloc(long(), (rnd() < 0.5 ? -1 : 1) * (1.3 + rnd() * (W - 1.45)), s, { plat: 0.35 + rnd() * 0.25 }); });
    // 4) cailloux détachés avec les blocs, puis semés sur toute la place (plus serrés vers les parois)
    for (const p of places.slice()) {
      if (p.s < 0.7) continue;
      for (let i = 0, nb = 1 + Math.floor(rnd() * 4); i < nb; i++) { const a = rnd() * 6.283, d = p.r + 0.08 + rnd() * 0.4; tirer(1, 1, () => caillou(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, 0.7 + rnd() * 0.9)); }
    }
    tirer(mobile ? 170 : 600, 60000, () => {
      const x = long(), z = (rnd() * 2 - 1) * (W - 0.05), bord = Math.abs(z) / W;
      if (rnd() > 0.22 + 0.78 * bord * bord) return null;
      return caillou(x, z, Math.abs(z) < 1.25 ? 0.6 + rnd() * 0.7 : 0.9 + rnd() * rnd() * 2.2);
    });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), po = new THREE.Vector3(), c = new THREE.Color();
    const semis = [];
    for (const type of ['eclat', 'gravier']) formes[type].forEach((m, kf) => {
      const miens = places.filter(p => p.type === type && p.kf === kf);
      if (!miens.length) return;
      const im = new THREE.InstancedMesh(m.geometry, m.material, miens.length); semis.push(im);
      miens.forEach((p, i) => {
        e.set((rnd() - 0.5) * 0.25, rnd() * 6.283, (rnd() - 0.5) * 0.25); q.setFromEuler(e);
        sc.set(p.s, p.s * p.plat, p.s);
        po.set(p.x, hauteurSol(p.x, p.z) + solBase(p.x, p.z) - (type === 'eclat' ? 0.012 + rnd() * 0.02 : 0.003 + rnd() * 0.005) * p.s, p.z);
        im.setMatrixAt(i, m4.compose(po, q, sc)); im.setColorAt(i, c.setRGB(p.c[0], p.c[1], p.c[2]));
      });
      im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
      im.castShadow = type === 'eclat' && !mobile; im.receiveShadow = true; im.frustumCulled = false; im.name = 'Roches_' + m.name;
      groupe.add(im);
    });
    if (mobile) this.figeSemis(groupe, semis);
    this.roches3D = places.length;
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
  }

  // ---------- eau de forage (v37) ----------
  // L'eau et l'air du marteau ressortent au collet du trou en cours de forage (sous le mât) : l'eau chargée de fines
  // descend la pente du sol (relief brut) en serpentant, se perd en filets et s'accumule en flaque au point bas.
  carteEau(nx, nz, pas, Z) {
    const E = new Float32Array(nx * nz), R = this.reliefBrut;
    const h = (x, z) => { const i = Math.min(nx - 1, Math.max(0, Math.floor((x - Z.x) / pas))), j = Math.min(nz - 1, Math.max(0, Math.floor((z - Z.y) / pas))); return R[j * nx + i]; };
    const tache = (x, z, r, a) => {   // disque doux de rayon r (m), intensité a
      const i0 = Math.floor((x - r - Z.x) / pas), i1 = Math.ceil((x + r - Z.x) / pas), j0 = Math.floor((z - r - Z.y) / pas), j1 = Math.ceil((z + r - Z.y) / pas);
      for (let j = Math.max(0, j0); j <= Math.min(nz - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) {
        const d = Math.hypot(Z.x + (i + 0.5) * pas - x, Z.y + (j + 0.5) * pas - z) / r; if (d < 1) E[j * nx + i] = Math.max(E[j * nx + i], a * (1 - d * d)); }
    };
    let alea = 7; const rnd = () => (alea = (alea * 16807) % 2147483647) / 2147483647;
    tache(TROU.x, TROU.z, 0.75, 1);            // collet : flaque de boue autour du tube
    for (const dep of [0.3, 2.1, 4.0]) {   // trois filets partent du collet
      let x = TROU.x + Math.cos(dep) * 0.5, z = TROU.z + Math.sin(dep) * 0.5, dx = Math.cos(dep), dz = Math.sin(dep);
      for (let k = 0; k < 220; k++) {
        const g = 0.1, gx = (h(x + g, z) - h(x - g, z)) / (2 * g), gz = (h(x, z + g) - h(x, z - g)) / (2 * g);
        dx = dx * 0.85 - gx * 3 + (rnd() - 0.5) * 0.25; dz = dz * 0.85 - gz * 3 + (rnd() - 0.5) * 0.25;
        const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
        x += dx * 0.04; z = Math.max(-2.1, Math.min(2.1, z + dz * 0.04));
        tache(x, z, 0.07 + 0.08 * Math.sin(k * 0.21) ** 2, 0.85 - k / 600);
        if (Math.hypot(gx, gz) < 0.004 && k > 60) { tache(x, z, 0.5 + rnd() * 0.4, 0.9); break; }   // point bas : flaque
      }
    }
    const data = new Uint8Array(nx * nz); for (let k = 0; k < E.length; k++) data[k] = Math.round(255 * Math.min(1, E[k]));
    const t = new THREE.DataTexture(data, nx, nz, THREE.RedFormat, THREE.UnsignedByteType);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  }

  // ---------- roc, treillis et boulons de la galerie (js/galerie.js) ----------
  // Les objets accrochés aux parois (harnais, boîte de cadenassage, arrêt d'urgence, câble 600 V…) servent d'ancres :
  // la paroi y reste plate et le treillis plaqué, pour qu'ils restent appuyés dessus.
  async galerieGeneree() {
    this.scene.updateMatrixWorld(true);
    const ancres = [];
    this.scene.traverse(o => {
      if (!o.isMesh || o.isSkinnedMesh || o.userData.sansAncre) return;
      const b = new THREE.Box3().setFromObject(o);
      if (b.isEmpty() || b.max.z - b.min.z > 1 || b.max.y < 0.3) return;
      if (b.min.z < -2.3 || b.max.z > 2.3) ancres.push(b);
    });
    // (v77) le calcul de la galerie est relu de la réserve quand il y est (mêmes entrées, même code) ; sinon fait et gardé
    const g = await galerieGardee(this.reserve, { pas: this.mobile ? 0.09 : 0.07, ancres, forage: TROU });
    this.galerie = g; this.scene.add(g.groupe); g.groupe.userData.sansRelief = true;
    this.occultants.push(g.roc);
    this.assombrit(g.roc.material, 1);
  }

  // ---------- fusion du décor statique par matériau (moins d'appels de dessin) ----------
  // Ne touche jamais aux acteurs du jeu (déplacés, cachés ou cliqués par les erreurs D01–D20) ni aux équipements
  // déplaçables (amenagement.js) : ceux-ci sont fusionnés chacun dans son propre repère, pour bouger d'un bloc.
  fusionneDecor() {
    const fixes = new Set();
    const proteges = new Set();
    for (const g of this.racinesMobiles || []) g.traverse(o => proteges.add(o));
    for (const a of Object.values(this.acteurs)) {
      if (fixes.has(a.id)) continue;
      a.objet.traverse(o => proteges.add(o)); for (const p of a.pick) p.traverse(o => proteges.add(o));
    }
    for (const t of this.trous) proteges.add(t);
    const occ = new Set(this.occultants);
    this.scene.updateMatrixWorld(true);
    const visible = o => { for (let v = o; v; v = v.parent) if (!v.visible) return false; return true; };
    const groupes = new Map();
    this.scene.traverse(m => {
      if (!m.isMesh || m.userData.lod || m.userData.anime || m.isSkinnedMesh || m.isInstancedMesh || proteges.has(m) || Array.isArray(m.material) || !m.geometry.attributes.position || !visible(m)) return;
      const g = m.geometry, sig = Object.keys(g.attributes).sort().map(k => k + g.attributes[k].itemSize).join(',');
      const cle = [m.material.uuid, sig, m.castShadow, m.receiveShadow, occ.has(m)].join('|');
      if (!groupes.has(cle)) groupes.set(cle, []); groupes.get(cle).push(m);
    });
    const enFlottants = (m, inv, garde) => this.enMonde(m, inv, garde);
    let avant = 0, apres = 0;
    // 2) à l'intérieur de chaque acteur : ses pièces fusionnées par matériau, dans le repère de l'acteur (il bouge et se cache d'un bloc).
    //    Sont exclues les pièces que le jeu manipule une à une (cadenas, étiquettes, levier, boucle, tronçon du câble 600 V) et les acteurs imbriqués.
    const aPart = new Set([...(this.cadenas || []), ...(this.etiquettes || []), this.levierHorsNeutre, this.boucleBoyau, this.cableTroncon, this.longeBas, this.formesHarnais?.pendu].filter(Boolean));
    const racines = new Set();
    for (const a of Object.values(this.acteurs)) { if (fixes.has(a.id)) continue; racines.add(a.objet); for (const p of a.pick) racines.add(p); }
    for (const g of this.racinesMobiles || []) racines.add(g);
    const vus = new Set();
    for (const R of racines) {
      const loc = new Map(), inv = R.matrixWorld.clone().invert();
      const visite = o => {
        if (o !== R && (racines.has(o) || aPart.has(o))) return;     // acteur imbriqué ou pièce manipulée : on ne descend pas
        if (o.isMesh && !o.isSkinnedMesh && !o.userData.anime && !o.userData.lod && !o.isInstancedMesh && !vus.has(o) && !Array.isArray(o.material) && o.geometry.attributes.position && o.visible && o !== R) {
          const g = o.geometry, sig = Object.keys(g.attributes).sort().map(k => k + g.attributes[k].itemSize).join(',');
          const cle = [o.material.uuid, sig, o.castShadow, o.receiveShadow, o.userData.acteur, occ.has(o)].join('|');
          if (!loc.has(cle)) loc.set(cle, []); loc.get(cle).push(o);
        }
        if (o.visible) for (const c of o.children) visite(c);
      };
      visite(R);
      for (const liste of loc.values()) {
        if (liste.length < 2) continue;
        const garde = this.attributsGardes(liste), geo = this.sansIndexInutile(mergeGeometries(liste.map(m => enFlottants(m, inv, garde))));
        if (!geo) continue;
        const r = new THREE.Mesh(geo, liste[0].material); r.name = 'fusion_' + (liste[0].material.name || '');
        r.castShadow = liste[0].castShadow; r.receiveShadow = liste[0].receiveShadow; r.userData.acteur = liste[0].userData.acteur;
        R.add(r);
        const estOcc = occ.has(liste[0]);
        for (const m of liste) { vus.add(m); m.removeFromParent(); if (estOcc) { const i = this.occultants.indexOf(m); if (i >= 0) this.occultants.splice(i, 1); } }
        if (estOcc) this.occultants.push(r);
        avant += liste.length; apres++;
      }
    }
    for (const liste of groupes.values()) {
      if (liste.length < 2) continue;
      const garde = this.attributsGardes(liste), geo = this.sansIndexInutile(mergeGeometries(liste.map(m => enFlottants(m, null, garde))));
      if (!geo) continue;
      const r = new THREE.Mesh(geo, liste[0].material); r.name = 'fusion_' + (liste[0].material.name || liste.length);
      r.castShadow = liste[0].castShadow; r.receiveShadow = liste[0].receiveShadow; r.matrixAutoUpdate = false;
      if (liste.every(m => m.userData.poseAuSol)) r.userData.poseAuSol = true;   // le sol reste plat dessous (majReliefSol)
      this.scene.add(r);
      const estOcc = occ.has(liste[0]);
      for (const m of liste) { m.removeFromParent(); if (estOcc) { const i = this.occultants.indexOf(m); if (i >= 0) this.occultants.splice(i, 1); } }
      if (estOcc) this.occultants.push(r);
      avant += liste.length; apres++;
    }
    this.statFusion = { maillages: avant, fusions: apres };
  }

  // ---------- (v68) pièces mobiles de la Cubex regroupées par corps rigide ----------
  // Le mât, le chariot de la tête, les tables et les vérins sont laissés hors de la fusion du décor parce qu'ils
  // bougent : 310 maillages dessinés un à un, la plus grosse part des appels de dessin près de la foreuse. Mais à
  // l'intérieur d'un corps rigide rien ne bouge : ses pièces de même matériau sont réunies en un maillage, posé sur le
  // corps (corpsCubex : les nœuds que les animations déplacent, rangés par corps).
  // Les pièces d'origine restent dans la scène sans être dessinées (couche 1). Elles servent toujours au dénivelé du
  // sol et aux obstacles de l'eau (mêmes sommets, donc mêmes résultats), et de témoins : si l'une d'elles, ou un nœud
  // entre elle et son corps, bouge, se cache ou change de matériau, le regroupement est mis de côté avant le dessin de
  // l'image et les pièces d'origine sont dessinées comme avant (surveilleCorps) ; il reprend quand tout est revenu en
  // place (une partie « Repérer » qui se termine). ?corps=0 : sans regroupement, pour comparer.
  fusionneCorps() {
    const ensembles = this.corpsCubex;
    if (!ensembles?.length || !this.cubex || new URLSearchParams(location.search).get('corps') === '0') return;
    this.scene.updateMatrixWorld(true);
    const rang = new Map(); ensembles.forEach((E, i) => { for (const o of E) rang.set(o, i); });
    const visible = o => { for (let v = o; v; v = v.parent) if (!v.visible) return false; return true; };
    const seuils = this.mobile ? [[0.3, 14], [0.8, 20]] : [];   // tablette : mêmes classes de taille que prepareDistance
    const lots = new Map();
    this.cubex.traverse(m => {
      if (!m.isMesh || !m.userData.anime || m.isInstancedMesh || m.isSkinnedMesh || m.children.length || rang.has(m)) return;
      const g = m.geometry;
      if (Array.isArray(m.material) || !g.attributes.position || Object.keys(g.morphAttributes || {}).length || !visible(m)) return;
      let porteur = m.parent; while (porteur && !rang.has(porteur)) porteur = porteur.parent;
      if (!porteur) return;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const r = g.boundingSphere.radius * m.matrixWorld.getMaxScaleOnAxis(), dist = seuils.find(([rmax]) => r < rmax)?.[1] || 0;
      const sig = Object.keys(g.attributes).sort().map(k => k + g.attributes[k].itemSize).join(',');
      const cle = [rang.get(porteur), m.material.uuid, sig, m.castShadow, m.receiveShadow, m.renderOrder, m.userData.acteur, dist].join('|');
      if (!lots.has(cle)) lots.set(cle, { E: ensembles[rang.get(porteur)], dist, liste: [], porteurs: new Set() });
      const L = lots.get(cle); L.liste.push(m); L.porteurs.add(porteur);
    });
    const occ = new Set(this.occultants), inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), temoins = new Map();
    // témoin : nœud dont la visibilité (et la pose, entre une pièce et son corps) ne doit pas changer
    const temoin = (o, C, pose) => {
      let t = temoins.get(o);
      if (!t) { t = { o, v: o.visible, e: null, mat: null, geo: null, pose: new Set(), vis: new Set() }; temoins.set(o, t); }
      if (pose) { if (!t.e) t.e = Float64Array.from(o.matrix.elements); t.pose.add(C); } else t.vis.add(C);
      return t;
    };
    this.corpsFusionnes = []; this.corpsDe = new Map();
    // Repère d'origine de chaque pièce : le grain, le relief et la saleté des matériaux de la Cubex sont lus dans le
    // repère de la pièce. Chaque sommet regroupé garde donc le numéro de son repère (attribut aSurfI, lu par le shader de
    // surface dans materials.js, rangé décalé de DECALAGE_REPERE) ; 0 : la pièce a déjà le repère du maillage regroupé.
    // Une pièce déformée par rapport à son corps (échelle inégale) reste à part : sa normale ne se ramènerait pas par la
    // même matrice.
    const reperes = [], numRep = new Map(), ID = new THREE.Matrix4(), c3 = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const repere = M => {
      const e = M.elements;
      if (e.every((v, k) => Math.abs(v - ID.elements[k]) < 1e-12)) return 0;
      c3.forEach((v, k) => v.set(e[k * 4], e[k * 4 + 1], e[k * 4 + 2]));
      const l2 = c3[0].lengthSq(), tol = 1e-6 * l2;
      if (Math.abs(c3[1].lengthSq() - l2) > tol || Math.abs(c3[2].lengthSq() - l2) > tol || Math.abs(c3[0].dot(c3[1])) > tol || Math.abs(c3[0].dot(c3[2])) > tol || Math.abs(c3[1].dot(c3[2])) > tol) return null;
      const cle = e.join(','); let i = numRep.get(cle);
      if (i === undefined) { reperes.push(M.clone().invert()); i = reperes.length; numRep.set(cle, i); }
      return i;
    };
    let pieces = 0, octets = 0;
    for (const L of lots.values()) {
      if (L.liste.length < 2) continue;
      const ancre = L.porteurs.has(L.E[0]) ? L.E[0] : [...L.porteurs][0];
      inv.copy(ancre.matrixWorld).invert();
      const pcs = [];
      for (const m of L.liste) { const i = repere(rel.multiplyMatrices(inv, m.matrixWorld)); if (i !== null) pcs.push({ m, i, rel: i ? rel.clone() : ID }); }
      if (pcs.length < 2) continue;
      L.liste = pcs.map(x => x.m);
      const garde = this.attributsGardes(L.liste), avecRep = pcs.some(x => x.i);
      const geo = this.sansIndexInutile(mergeGeometries(pcs.map(x => {
        const g = this.geoDans(x.m, x.rel, garde, !x.i);
        if (avecRep) g.setAttribute('aSurfI', new THREE.BufferAttribute(new Uint16Array(g.attributes.position.count).fill(x.i ? x.i + DECALAGE_REPERE : 0), 1));
        return g;
      })));
      if (!geo) continue;
      octets += this.partageSommets(geo, L.liste);
      const p0 = L.liste[0], r = new THREE.Mesh(geo, p0.material);
      r.name = 'corps_' + (p0.material.name || ''); r.castShadow = p0.castShadow; r.receiveShadow = p0.receiveShadow; r.renderOrder = p0.renderOrder;
      r.userData = { acteur: p0.userData.acteur, anime: true, sansRelief: true, corps: true };
      ancre.add(r);
      const C = { mesh: r, ancre, sources: L.liste, actif: true, dist: L.dist, porteurs: [] };
      for (const m of L.liste) {
        m.layers.set(1); m.userData.fusionne = true; this.corpsDe.set(m, C); pieces++;
        const t = temoin(m, C, true); t.mat = m.material; t.geo = m.geometry;
        let o = m.parent;
        for (; o && !rang.has(o); o = o.parent) temoin(o, C, true);
        for (; o && o !== this.cubex; o = o.parent) temoin(o, C, false);
      }
      for (let o = ancre; o && o !== this.cubex; o = o.parent) temoin(o, C, false);
      // autres nœuds du même corps qui portent des pièces : leur place par rapport à l'ancre ne doit pas changer
      for (const q of L.porteurs) if (q !== ancre) C.porteurs.push({ o: q, rel: Float64Array.from(rel.multiplyMatrices(inv, q.matrixWorld).elements) });
      if (occ.has(p0)) this.occultants.push(r);   // les pièces d'origine, sur la couche 1, ne reçoivent plus le clic
      this.corpsDe.set(r, C); this.corpsFusionnes.push(C);
    }
    this.corpsTemoins = [...temoins.values()];
    if (reperes.length) reperesSurface(reperes);
    this.statCorps = { pieces, maillages: this.corpsFusionnes.length, reperes: reperes.length, partagesMo: +(octets / 1048576).toFixed(1), defaits: 0, refaits: 0 };
    this.corpsAVoir = true;
    if (this.corpsFusionnes.length) this.scene.onBeforeRender = () => this.surveilleCorps();
  }

  // Appelée par three juste avant de dessiner (les matrices de l'image sont à jour) : chaque regroupement dont un
  // témoin a changé est mis de côté, ses pièces d'origine sont dessinées ; il reprend quand tout est revenu en place.
  // Une seule fois par image du jeu, au premier dessin de la scène qui suit maj() : les passes d'effets d'image qui
  // viennent ensuite redessinent la scène en cachant des maillages le temps d'une passe (N8AO cache tout ce qui est
  // opaque pour dessiner les objets transparents, puis remet tout). Ce n'est pas un changement du jeu : sans cette
  // règle, tous les regroupements étaient écartés puis repris à chaque image sur ordinateur.
  surveilleCorps() {
    if (!this.corpsAVoir) return;
    this.corpsAVoir = false;
    const L = this.corpsFusionnes;
    for (const C of L) C.ok = true;
    for (const t of this.corpsTemoins) {
      const o = t.o;
      if (o.visible !== t.v || (t.mat && (o.material !== t.mat || o.geometry !== t.geo))) { for (const C of t.vis) C.ok = false; for (const C of t.pose) C.ok = false; continue; }
      if (t.e) { const E = o.matrix.elements, e = t.e; for (let q = 0; q < 16; q++) if (E[q] !== e[q]) { for (const C of t.pose) C.ok = false; break; } }
    }
    const inv = this._corpsInv || (this._corpsInv = new THREE.Matrix4()), rel = this._corpsRel || (this._corpsRel = new THREE.Matrix4());
    for (const C of L) {
      if (C.ok && C.porteurs.length) {
        inv.copy(C.ancre.matrixWorld).invert();
        for (const q of C.porteurs) { const E = rel.multiplyMatrices(inv, q.o.matrixWorld).elements; for (let k = 0; k < 16; k++) if (Math.abs(E[k] - q.rel[k]) > 1e-7) { C.ok = false; break; } if (!C.ok) break; }
      }
      if (C.ok !== C.actif) this.basculeCorps(C, C.ok);
    }
  }

  basculeCorps(C, actif) {
    C.actif = actif;
    C.mesh.layers.set(actif ? 0 : 1);
    for (const m of C.sources) m.layers.set(actif ? 1 : 0);
    this.distRevele = true;   // tablette : le tri par distance repasse dès l'image suivante (prepareDistance)
    if (actif) { this.statCorps.refaits++; return; }
    this.statCorps.defaits++;
    if (!this.corpsAverti) { this.corpsAverti = true; console.warn('Cubex : une pièce d\'un corps regroupé a changé (' + C.mesh.name + ') ; ses pièces sont dessinées une à une tant qu\'elle n\'est pas revenue en place.'); }
  }

  // (v68) Index 0, 1, 2… d'une fusion de pièces sans index : il ne sert à rien, on dessine les sommets dans l'ordre
  // (mêmes triangles, 4 octets par sommet de moins en mémoire graphique et en mémoire vive).
  sansIndexInutile(geo) {
    const I = geo?.index?.array;
    if (!I || I.length !== geo.attributes.position.count) return geo;
    for (let i = 0; i < I.length; i++) if (I[i] !== i) return geo;
    geo.setIndex(null);
    return geo;
  }
  // (v68) Les pièces d'origine d'un corps regroupé restent en mémoire vive (témoins, dénivelé, retour au dessin pièce par
  // pièce). Là où leurs tableaux de sommets ont exactement les valeurs du maillage regroupé (usure, occlusion, uv ; et
  // positions et normales quand la pièce a le repère du corps), la pièce relit la même mémoire au lieu d'en garder une
  // copie. Vérifié valeur par valeur avant de partager. Renvoie les octets ainsi économisés.
  partageSommets(geo, pieces) {
    let off = 0, gain = 0;
    for (const m of pieces) {
      const g = m.geometry, n = g.attributes.position.count;
      for (const [k, A] of Object.entries(geo.attributes)) {
        const a = g.attributes[k], t = A.itemSize;
        if (!a || a.isInterleavedBufferAttribute || a.array.constructor !== A.array.constructor || a.itemSize !== t || a.normalized !== A.normalized || a.count !== n) continue;
        const vue = A.array.subarray(off * t, (off + n) * t), src = a.array;
        let pareil = src.length >= vue.length; for (let i = 0; pareil && i < vue.length; i++) if (src[i] !== vue[i]) pareil = false;
        if (!pareil) continue;
        const na = new THREE.BufferAttribute(vue, t, a.normalized); na.gpuType = a.gpuType; na.name = a.name;
        g.setAttribute(k, na); gain += vue.byteLength;
      }
      off += n;
    }
    return gain;
  }

  // géométrie d'un maillage en Float32 (les GLB quantifiés ont des Int16 normalisés), dans le repère monde (ou celui de inv)
  enMonde(m, inv, garde) { return this.geoDans(m, inv ? inv.clone().multiply(m.matrixWorld) : m.matrixWorld, garde); }

  // (v68) Attributs que tous ces maillages rangent de la même façon (type, normalisation) et qui ne dépendent pas du
  // repère : geoDans les garde tels quels au lieu de les passer en Float32. L'occlusion cuite et l'usure de la Cubex
  // (3 et 4 × Uint16) pèsent ainsi 14 octets par sommet au lieu de 28, pour les mêmes valeurs lues par le shader.
  attributsGardes(liste) {
    const garde = new Set(), A0 = liste[0].geometry.attributes;
    for (const k of Object.keys(A0)) {
      const a0 = A0[k];
      if (k === 'position' || k === 'normal' || k === 'tangent' || a0.array instanceof Float32Array) continue;
      if (liste.every(m => { const a = m.geometry.attributes[k]; return a && !a.isInterleavedBufferAttribute && a.array.constructor === a0.array.constructor && a.normalized === a0.normalized && a.itemSize === a0.itemSize && a.gpuType === a0.gpuType; })) garde.add(k);
    }
    return garde;
  }
  // la même, transformée par une matrice donnée (telQuel : la matrice est l'identité, sommets et normales recopiés tels quels)
  geoDans(m, mat, garde, telQuel) {
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(m.geometry.attributes)) {
      const n = a.count, t = a.itemSize;
      if (garde?.has(k)) { const b = new THREE.BufferAttribute(a.array.slice(0, n * t), t, a.normalized); b.gpuType = a.gpuType; g.setAttribute(k, b); continue; }
      g.setAttribute(k, new THREE.BufferAttribute(enFloat32(a), t));   // (v72) mêmes valeurs que getComponent, sans un appel par valeur
    }
    // (v61) géométrie sans index (pièces procédurales de la Cubex) : index 0, 1, 2… pour la fusionner comme les autres
    const idx = m.geometry.index ? Uint32Array.from(m.geometry.index.array) : Uint32Array.from({ length: m.geometry.attributes.position.count }, (_, i) => i);
    const miroir = mat.determinant() < 0;
    if (miroir) for (let i = 0; i < idx.length; i += 3) { const x = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = x; }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    if (!telQuel) g.applyMatrix4(mat);
    if (miroir && g.attributes.tangent) { const tg = g.attributes.tangent; for (let i = 0; i < tg.count; i++) tg.setW(i, -tg.getW(i)); }
    return g;
  }



  // niveau de détail par tranches de « pas » m le long de la galerie : version détaillée (hd) à moins de « rayon » m du visiteur,
  // version allégée (ld) ailleurs. Les maillages ld retenus par « filtre » sont fusionnés par matériau puis découpés en tranches.
  lodTranches(ld, hd, filtre, { pas = 6, rayon = 2.5, occultant = true } = {}) {
    this.scene.updateMatrixWorld(true); for (const h of hd) h.updateMatrixWorld(true);
    const estT = m => m.isMesh && filtre.test(m.material?.name || '');
    const parMat = new Map(), e = (m) => { const k = m.material.name; if (!parMat.has(k)) parMat.set(k, { ld: [], hd: [] }); return parMat.get(k); };
    for (const r of ld) r.traverse(m => { if (estT(m)) { const x = e(m); x.ld.push(m); x.mat = m.material; x.recoit = m.receiveShadow; x.porte = m.castShadow; } });
    for (const r of hd) r.traverse(m => { if (estT(m)) e(m).hd.push(m); });
    const tranches = new Map(), tranche = k => { if (!tranches.has(k)) tranches.set(k, { x0: k * pas, x1: (k + 1) * pas, ld: [], hd: [] }); return tranches.get(k); };
    const decoupe = (geo, mat, recoit, porte, cote) => {
      const P = geo.attributes.position, I = geo.index.array, parK = new Map();
      for (let t = 0; t < I.length; t += 3) {
        const k = Math.floor((P.getX(I[t]) + P.getX(I[t + 1]) + P.getX(I[t + 2])) / 3 / pas);
        if (!parK.has(k)) parK.set(k, []); const l = parK.get(k); l.push(I[t], I[t + 1], I[t + 2]);
      }
      for (const [k, l] of parK) {
        const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(geo.attributes)) g.setAttribute(n, a);   // sommets partagés
        g.setIndex(new THREE.BufferAttribute(Uint32Array.from(l), 1));
        const b = new THREE.Box3(), v = new THREE.Vector3(); for (const i of l) b.expandByPoint(v.fromBufferAttribute(P, i));
        g.boundingBox = b; g.boundingSphere = b.getBoundingSphere(new THREE.Sphere());
        const m = new THREE.Mesh(g, mat); m.receiveShadow = recoit; m.castShadow = porte; m.userData.lod = true; m.matrixAutoUpdate = false;
        m.visible = cote === 'ld'; this.scene.add(m); if (occultant) this.occultants.push(m); tranche(k)[cote].push(m);
      }
    };
    for (const x of parMat.values()) {
      if (!x.ld.length) continue;
      decoupe(mergeGeometries(x.ld.map(m => this.enMonde(m))), x.mat, x.recoit, x.porte, 'ld');
      if (x.hd.length) decoupe(mergeGeometries(x.hd.map(m => this.enMonde(m))), x.mat, x.recoit, x.porte, 'hd');
      for (const m of x.ld) { m.removeFromParent(); const i = this.occultants.indexOf(m); if (i >= 0) this.occultants.splice(i, 1); }
    }
    const liste = [...tranches.values()]; (this.tranchesLOD ||= []).push(...liste);
    this.anim.push(() => {
      const c = this.camera; if (!c) return; const X = c.position.x;
      for (const t of liste) { const pres = X > t.x0 - rayon && X < t.x1 + rayon; for (const m of t.hd) m.visible = pres; for (const m of t.ld) m.visible = !pres || !t.hd.length; }
    });
  }

  assombrit(m, f) { for (const x of [].concat(m)) if (x.color) x.color.multiplyScalar(f); }

  // emprise au sol (boîte orientée dans le repère de l'objet, voir solides.js)
  solide(o, marge = 0, genou) { const b = new Solide().calcule(o, marge, o, genou); this.solides.push(b); return b; }
  // tout ce qui arrête quelqu'un à pied : les machines, et ce qui se déplace (amenagement.js), à sa place de maintenant
  obstacles() { const P = this.pietons || []; for (const b of P) b.suit(); return P.length ? [...this.solides, ...P] : this.solides; }

  // Pièces retirées de la scène mais gardées en archive (archive/LISEZMOI.md) : détachées au chargement, avant la galerie
  // (pour que la paroi ne garde pas d'ancre plate à leur place). (v80) le modèle servi n'en contient plus : rien à dire alors.
  archive(lot, noms) { for (const nom of noms) lot.getObjectByName(nom)?.removeFromParent(); }

  // milieu du câble 600 V (monde) à la place x le long du mur : là où l'aide-foreur met les mains (D03)
  axeCable(x) {
    const b = new THREE.Box3(), v = new THREE.Vector3(); this.scene.updateMatrixWorld(true);
    this.acteurs.cable_600v.objet.traverse(m => {
      if (!m.isMesh) return; const P = m.geometry.attributes.position, I = m.geometry.index;
      for (let k = 0; k < (I ? I.count : P.count); k++) { v.fromBufferAttribute(P, I ? I.getX(k) : k).applyMatrix4(m.matrixWorld); if (Math.abs(v.x - x) < 0.05) b.expandByPoint(v); }
    });
    return b.isEmpty() ? null : b.getCenter(v).clone();
  }

  noeud(lot, nom) { let r = null; lot.traverse(o => { if (!r && o.name === nom) r = o; }); if (!r) console.warn('nœud absent', nom); return r; }

  organiseLots() {
    const air = this.lotAir, eau = this.lotEau, el = this.lotElec, bal = this.lotBalisage, sec = this.lotSecu;
    const n = (lot, nom) => this.noeud(lot, nom);
    // air
    this.acteur('whip_bp', n(air, 'SM_AEE_P01_08_WHIP_CHECK_2_po_1'), 'Whip check — air basse pression');
    // celui de la connexion à la foreuse (boyaux_sol.js) : la fiche D05 dit « raccordé à la foreuse sans dispositif de retenue »
    this.acteur('whip_hp', this.whipCubex || n(air, 'SM_AEE_P01_08_WHIP_CHECK_2_po_2'), 'Whip check — air haute pression');
    this.acteur('boyau_tresse', n(air, 'SM_AEE_P01_04_BOYAU_TRESSE_INOX_2_po_1'), 'Boyau tressé inox 800 °F (sortie du surcompresseur)');
    const bp = ['SM_AEE_P01_01_BOYAU_D_AIR_BASSE_PRESSION_2_po_1', 'SM_AEE_P01_01_BOYAU_D_AIR_BASSE_PRESSION_2_po_2', 'SM_AEE_P01_07_EMBOUT_MALE_1', 'SM_AEE_P01_05_TIGE_A_BOYAU_2_po_avec_collier_a_deux_boulons_2', 'SM_AEE_P01_05_TIGE_A_BOYAU_2_po_avec_collier_a_deux_boulons_3', 'SM_AEE_P01_06_ECROU_A_OREILLES_2'].map(x => n(air, x));
    this.acteur('joint_bp', bp[0], 'Joint du boyau d\'air basse pression', { pick: bp });
    const hp = ['SM_AEE_P01_02_BOYAU_D_AIR_HAUTE_PRESSION_2_po_1', 'SM_AEE_P01_07_EMBOUT_MALE_3', 'SM_AEE_P01_05_TIGE_A_BOYAU_2_po_avec_collier_a_deux_boulons_6', 'SM_AEE_P01_05_TIGE_A_BOYAU_2_po_avec_collier_a_deux_boulons_7', 'SM_AEE_P01_06_ECROU_A_OREILLES_4'].map(x => n(air, x));
    this.acteur('joint_hp', hp[0], 'Joint du boyau d\'air haute pression', { pick: hp });
    this.acteur('boyau_eau', n(eau, 'SM_AEE_P02_01_BOYAU_D_EAU_1_po_1'), 'Boyau d\'eau 1 po', { cible: false });
    // électricité
    // armoire 600 V de la console : retirée de la scène (archive/LISEZMOI.md)
    const cab = this.cable600 || n(el, 'SM_AEE_P03_01_CABLE_MINIER_600_V_1');
    this.acteur('cable_600v', cab, 'Câble minier 600 V', { pick: [cab, this.cable600Haut].filter(Boolean) });
    this.acteur('crochets_plastique', n(el, 'SM_AEE_P03_10_CROCHET_DE_PLASTIQUE_jaune_1'), 'Crochets de plastique jaunes',
      { pick: [n(el, 'SM_AEE_P03_10_CROCHET_DE_PLASTIQUE_jaune_1'), n(el, 'SM_AEE_P03_10_CROCHET_DE_PLASTIQUE_jaune_2')] });
    this.acteur('arret_urgence', n(el, 'SM_AEE_P03_09_ARRET_D_URGENCE_1'), 'Arrêt d\'urgence', { cible: false });
    // balisage (entrée, hors zone)
    this.acteur('bidon_balisage', n(bal, 'SM_AEE_P04_02_BIDON_DE_PLASTIQUE_20_L_1'), 'Bidon de plastique 20 L', { cible: false });

    // ---------- lot sécurité : chaque pièce reprend sa place du niveau Unreal ----------
    const s = nom => this.extrait(n(sec, nom));
    // barricade : ruban DANGER + carte + fils + 3 affiches, tournés de 90° en travers de la galerie à X = 2465, à 3 m du R-55 et plus, affiches vers l'arrivée (+X)
    const bar = new THREE.Group(); bar.name = 'Barricade'; this.scene.add(bar);
    const pivotLot = U(0, -160, 0);
    for (const nom of ['SM_SEC_P02_Ruban_Danger_1', 'SM_SEC_P02_Carte_Barricade_1', 'SM_SEC_P02_Fil_Attache_1', 'SM_SEC_P02_Fil_Attache_2', 'SM_SEC_Affiche_Acces_Interdit_1', 'SM_SEC_Affiche_Forage_En_Cours_1', 'SM_SEC_Affiche_Forage_Distance_1']) {
      const o = n(sec, nom); this.scene.updateMatrixWorld(true); bar.attach(o); o.position.sub(pivotLot);
    }
    bar.scale.set(1.21, 1, 1); bar.position.copy(U(2465, 0, 0)); bar.rotation.y = 90 * RAD;
    for (const Y of [-245, 245]) {   // piquets orange
      const pq = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.4, 10), new THREE.MeshStandardMaterial({ color: 0xc2521a, roughness: 0.7 }));
      pq.position.set(Y / 100 / 1.21, 0.7, 0); bar.add(pq); pq.castShadow = true;
    }
    this.barricade = bar;
    this.acteur('barricade', bar, 'Barricade (ruban DANGER et affiches)');

    // trous de forage, casings, cône, couvercles : devant la foreuse (front de taille), comme sur les photos de chantier
    this.trous = [];
    const trou = (X, Y, r = 0.085) => {
      const t = new THREE.Mesh(new THREE.CircleGeometry(r, 24), new THREE.MeshBasicMaterial({ color: 0x000000 }));
      t.rotation.x = -Math.PI / 2; t.position.copy(U(X, Y, 1.2)); this.scene.add(t); this.trous.push(t); return t;
    };
    this.trouCone = trou(690, 120);
    this.acteur('cone', this.place(s('SM_SEC_P04_Cone_Collet_1'), 690, 120, 0), 'Cône rouge au collet du trou descendant');
    this.acteur('trou_descendant', this.trouCone, 'Collet du trou descendant', { cible: true });
    // (v36) trous déjà forés du sol généré (Sol_Collets, x, z en m) : chacun marqué d'un cône posé à l'envers, pointe dans
    // le trou, la base carrée à ras du sol (rien ne dépasse : pas de risque de trébucher). Le trou en cours de forage,
    // sous le mât de la Cubex (7,02 ; -0,41), reste libre.
    const modeleCone = this.scene.getObjectByName('pivot_SM_SEC_P04_Cone_Collet_1');
    const matsInv = new Map();   // retourné, on voit l'intérieur du cône : matériau à deux faces (copie, l'acteur garde le sien)
    const matConeInv = m => { if (!matsInv.has(m)) { const c = m.clone(); c.side = THREE.DoubleSide; matsInv.set(m, c); } return matsInv.get(m); };
    [[1.91, -2.15], [2.46, -2.15], [3.01, -2.15], [3.56, -2.15], [4.09, -2.15], [7.80, 1.10], [9.30, -1.70], [10.40, -2.05],
     [11.50, -2.12], [12.60, -2.05], [19.35, 1.15], [20.35, 1.60], [24.58, -0.43], [24.60, 0.65], [24.83, 1.88], [26.05, -0.85],
     [27.97, -0.80], [27.96, 0.59], [29.34, 0.33], [31.49, -1.67], [31.18, -0.44], [31.49, 0.52], [32.62, -1.94], [32.43, -0.64],
     [34.76, 1.76], [35.53, -2.00]].forEach(([x, z], i) => {
      const c = modeleCone.clone(true); c.name = 'Cone_Inverse_' + (i + 1); c.userData = {}; this.scene.add(c);
      c.position.set(x, 0.008, z); c.rotation.set(Math.PI, i * 0.7, 0);   // retourné : base en haut, à ras du sol
      c.traverse(m => { m.userData = { poseAuSol: true }; if (m.isMesh) { m.castShadow = false; m.receiveShadow = true; m.material = matConeInv(m.material); } });   // décor, pas l'acteur « cône »
    });
    // (v81) le trou descendant est identifié, et pas seulement couvert (PRO-OP-ITH-004, point 21) ; après les cônes à l'envers, qui copient celui-ci
    { const c = colleretteTrou(); c.userData.acteur = 'cone'; this.acteurs.cone.objet.add(c); }
    const cas = ['SM_SEC_Casing_Rouge_1', 'SM_SEC_Casing_Rouge_2', 'SM_SEC_Casing_Rouge_3'].map(s);
    [[700, 222], [645, 205], [765, 232]].forEach(([X, Y], i) => { this.place(cas[i], X, Y, -13); trou(X, Y, 0.07); });
    this.acteur('casing', cas[0], 'Casing rouge');
    this.place(s('SM_SEC_P06_Couvercle_Trou_1'), 755, 105, 0);
    // trou de monterie (noir) sous son couvercle, au front de taille, côté droit
    this.trouMonterie = new THREE.Mesh(new THREE.CircleGeometry(0.55, 32), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    this.trouMonterie.rotation.x = -Math.PI / 2; this.trouMonterie.position.copy(U(55, -190, 0.8)); this.scene.add(this.trouMonterie);
    this.acteur('trou_monterie', this.trouMonterie, 'Trou de monterie');
    this.couvercleMonterie = this.place(s('SM_SEC_P07_Couvercle_Monterie_1'), 55, -190, 0);
    this.acteur('couvercle_monterie', this.couvercleMonterie, 'Couvercle de monterie');
    // harnais + longe au mur droit, bloc rétractable au-dessus de la monterie (point d'ancrage)
    const harn = s('SM_SEC_P09_Harnais_1'), longe = s('SM_SEC_P09_Longe_1'), bloc = s('SM_SEC_P09_Bloc_Retractable_1');
    this.place(harn, 150, -258, 95); this.place(longe, 185, -258, 0); this.place(bloc, 55, -262, 175);
    this.harnais = harn; this.formesHarnais = pendHarnais(harn);       // au mur, il pend à plat ; porté (D19), il a la forme du modèle
    this.longeBas = accrocheLonge(harn, longe);   // la longe pend de l'anneau dorsal et suit le harnais
    this.acteur('harnais', harn, 'Harnais');
    this.acteur('bloc', bloc, 'Bloc rétractable (point d\'ancrage)');
    // cadenassage : au mur de droite, entre l'arrêt d'urgence et la boîte de défaut à la terre, au-dessus du câble 600 V, les
    // cadenas à hauteur des yeux et tournés vers la galerie. (Avant : derrière le surcompresseur, dans 22 cm, face au roc.)
    const cad = new THREE.Group(); cad.name = 'Cadenassage'; this.scene.add(cad);
    const ref = U(-275, -140, 0);
    this.cadenas = []; this.etiquettes = [];
    for (const nom of ['SM_SEC_P08_Boite_Cadenassage_1', 'SM_SEC_P08_Pince_Multilock_1', 'SM_SEC_P08_Cadenas_Rouge_1', 'SM_SEC_P08_Etiquette_Cadenassage_1', 'SM_SEC_P08_Cadenas_Rouge_2', 'SM_SEC_P08_Etiquette_Cadenassage_2', 'SM_SEC_P08_Cadenas_Rouge_3', 'SM_SEC_P08_Etiquette_Cadenassage_3', 'SM_SEC_P08_Cadenas_Bleu_1', 'SM_SEC_P08_Etiquette_Cadenassage_4']) {
      const o = n(sec, nom); this.scene.updateMatrixWorld(true); cad.attach(o); o.position.sub(ref);
      if (/Cadenas_/.test(nom)) this.cadenas.push(o); if (/Etiquette/.test(nom)) this.etiquettes.push(o);
    }
    cad.position.copy(U(1155, -262.2, 91));
    this.acteur('cadenassage', cad, 'Point de cadenassage (pince multilock du disjoncteur 600 V)');
    // extincteur et trousse : à l'entrée du chantier, contre le mur gauche, avant le ruban
    this.extincteur = this.place(s('SM_SEC_Extincteur_5lb_1'), 2538, 245, 0, 180);
    this.acteur('extincteur', this.extincteur, 'Extincteur 5 lb');
    this.place(s('SM_SEC_Trousse_Premiers_Soins_1'), 2573, 240, 0, 180);
  }

  construitAjouts() {
    const S = this.scene;
    // console de commande à distance de la Cubex (séparée du GLB de la foreuse pour pouvoir la déplacer)
    const con = this.extrait(this.consoleGLB); con.name = 'Console';
    this.console = con;
    this.acteur('console', con, 'Console de commande');
    // D07 : le levier de gauche peut basculer, et un boyau (caché) attend d'être posé en travers des leviers
    const D07 = leviersConsole(con); this.levierHorsNeutre = D07?.levier; this.boucleBoyau = D07?.boyau;
    // repère du mât (axe de forage) : tige qui tourne pendant le forage
    this.mat = U(625, -38, 0);
    const tige = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.4, 16), new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.5, metalness: 0.7 }));
    const bande = new THREE.Mesh(new THREE.BoxGeometry(0.01, 1.4, 0.02), new THREE.MeshStandardMaterial({ color: 0xd6b31a })); bande.position.x = 0.045; tige.add(bande);
    // (v44) plus de tige factice dans le vérin d'avance : visible, ce drapeau fait tourner la vraie tête et le vrai train
    // (cubexDetaillee) ; l'objet, sans rendu, reste sur l'axe du trou pour les scénarios D09 et D10
    tige.material.visible = bande.material.visible = false;
    tige.position.copy(this.animCubex?.axe() || this.mat).add(new THREE.Vector3(0, 0.7, 0)); S.add(tige); this.tigeRotation = tige; tige.visible = false;
    this.acteur('tige_rotation', tige, 'Tige en rotation au mât', { cible: false });
    // flaque (D02) : eau sombre et brillante
    const fl = new THREE.Mesh(new THREE.CircleGeometry(0.75, 40), new THREE.MeshPhysicalMaterial({ color: 0x2b2a26, roughness: 0.08, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.7, envMapIntensity: 4 }));
    fl.rotation.x = -Math.PI / 2; fl.scale.set(1.8, 0.75, 1); fl.position.copy(U(1130, -195, 1.5)); fl.visible = false; S.add(fl);
    this.flaque = fl; this.acteur('flaque', fl, 'Flaque d\'eau');
    // tronçon du câble 600 V décroché, au sol dans la flaque (D02), caché au départ ; ses bouts tiennent encore aux crochets 1 et 3
    const chemin = new THREE.CatmullRomCurve3([[930, -265, 141], [950, -250, 45], [1000, -215, 3], [1130, -190, 3], [1208, -226, 30], [1230, -265, 141]].map(p => U(...p)));
    const cs = new THREE.Mesh(new THREE.TubeGeometry(chemin, 80, 0.024, 10), new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.6 }));
    cs.castShadow = true; cs.visible = false; S.add(cs); this.cableSol = cs;
    this.acteur('cable_sol', cs, 'Câble minier 600 V (au sol)');
    // marteau au collet sous les tables (D12)
    this.marteauTete = null;
  }

  placeObj(o, X, Y, Z, lacet) { o.position.copy(U(X, Y, Z)); o.rotation.y = -lacet * RAD; }

  organiseTrainForage() {
    this.acteur('chariot', this.chariot, 'Chariot à marteau');
    // roues et essieu du chariot : gardés à part de la fusion, ils tournent quand on roule le chariot (chariot.js)
    for (const n of ['Chariot_Roue_G_pneu', 'Chariot_Cadre_acier-chariot']) this.chariot.getObjectByName(n)?.traverse(o => { if (o.isMesh) o.userData.anime = true; });
    this.acteur('chaine', this.chaine, 'Chaîne du chariot');
    this.acteur('marteau6', this.marteau, 'Marteau 6 po');
    this.acteur('driver_sub', this.driverSub, 'Driver sub 6 po');
    this.acteur('bit6', this.bit6, 'Bit 6 po');
    // marteau descendu au collet sous les tables (D12) : copie cachée du marteau 6 po
    const mt = this.marteau.clone(); mt.position.set(this.mat.x, -0.55, this.mat.z); mt.rotation.set(0, 0, 0); mt.visible = false;
    this.scene.add(mt); this.marteauTete = mt; this.acteur('marteau_tete', mt, 'Marteau 6 po au collet');
    // bidon d'huile entre le R-55 et le ruban (variante de D01), caché au départ
    const bid = this.scene.children.find(o => o.userData.fichier === 'SM_Bidon_Huile_20L.glb' && o.position.distanceTo(U(1890, -232)) < 0.01);
    const b2 = bid.clone(); b2.position.copy(U(2312, -60, 0)); b2.visible = false; this.scene.add(b2);
    this.bidonEntree = b2; this.acteur('bidon_entree', b2, 'Bidon d\'huile 20 L');
  }

  // ---------- travailleurs réalistes (mêmes que la visite du plancher DD, Visite-Plancher-MRI, fichier t1_web) ----------
  // Travailleur exporté d'Unreal : visage MetaHuman, couvre-tout haute visibilité, casque à lampe, lunettes, gants, bottes,
  // ceinture et batterie. Un seul fichier, un squelette par travailleur (analyse indépendante de chaque copie).
  // Le foreur est T1 ; l'aide-foreur est la variante T2 du projet DD (barbe, cheveux et sourcils, peau, casque orange, carrure).
  // Le même personnage, sans allègement, sur ordinateur et sur téléphone (seules les dents, invisibles, sont retirées sur téléphone).
  async travailleur(nom, t2 = false) {
    const g = await this.charge('T1_Travailleur.glb', true);
    const o = new THREE.Group(); o.name = nom;
    const modele = g.scene; o.add(modele); this.scene.add(o);
    const faits = {}, V = T2_VARIANTE;
    modele.traverse(m => {
      if (!m.isMesh) return;
      m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true;
      const nm = m.material?.name || '';
      if (/^M_(Cheveux|Sourcils|Barbe)/.test(nm)) m.castShadow = false;
      if (/^T2_/.test(m.name)) m.visible = t2;                              // barbe : aide-foreur seulement
      if (/M_Hide|EyeShell|LacrimalFluid/.test(nm)) m.visible = false;     // couches du visage propres au rendu d'Unreal
      if (this.mobile && /Teeth/.test(nm)) m.visible = false;
      if (/Lunettes_Ecran/.test(nm)) Object.assign(m.material, { transparent: true, opacity: 0.1, depthWrite: false, roughness: 0.1 });
      else if (/Lunettes_/.test(nm)) Object.assign(m.material, { transparent: false, opacity: 1, depthWrite: true });
      if (/Lampe_Lentille/.test(nm)) { m.material.emissive = new THREE.Color(0xfff0d2); m.material.emissiveIntensity = 1.8; }
      if (!t2) return;
      const c = /^M_Cheveux/.test(nm) ? [1, V.cheveux] : /^M_Sourcils/.test(nm) ? [1, V.sourcils] : /Face_Skin/.test(nm) ? [0, V.peau] : /Casque_HDPE/.test(nm) ? [0, V.casque] : null;
      if (!c) return;
      if (!faits[m.material.uuid]) { const n = m.material.clone(), k = new THREE.Color(...c[1]); if (c[0]) n.color.copy(k); else n.color.multiply(k); faits[m.material.uuid] = n; }
      m.material = faits[m.material.uuid];
      if (/Face_Skin|^M_(Cheveux|Sourcils|Barbe)/.test(nm)) t2Deforme(m);   // forme du visage de T2 (nez, joues, mâchoire)
    });
    const piece = {}; modele.traverse(m => { if (m.isSkinnedMesh) piece[m.name] = m; });
    if (piece.Ceinture_1 && piece.Couvre_tout) serreCeinture(piece.Ceinture_1, ['Ceinture_2', 'Ceinture_3'].map(n => piece[n]).filter(Boolean), piece.Couvre_tout);
    modele.scale.setScalar(TAILLE_T1);
    if (t2) modele.scale.set(TAILLE_T1 * V.carrure, TAILLE_T1, TAILLE_T1 * V.carrure);
    const os = {}; modele.traverse(b => { if (b.isBone) os[b.name] = b; });
    // lampe de casque allumée (elle éclaire où la tête regarde) : sur ordinateur seulement ; son éblouissement, partout
    this.lampeTravailleur(modele, os.head);
    modele.updateMatrixWorld(true);
    const repos = new Map(); for (const b of Object.values(os)) repos.set(b, b.quaternion.clone());
    Object.assign(o.userData, { modele, os, repos });
    this.posture(o, 'debout');
    // hauteur des pieds au repos (bras baissés, debout) : sert à garder les semelles au sol dans les autres postures
    o.userData.pieds = PIEDS.map(n => this.hauteurOs(o, os[n]));
    // semelles exportées 2,5 cm sous l'origine : le corps est remonté pour qu'elles reposent sur le sol, sans s'y enfoncer
    let bas = Infinity; o.updateMatrixWorld(true);
    modele.traverse(m => { if (m.isSkinnedMesh && /Semelle/.test(m.material?.name || '')) { m.computeBoundingBox(); bas = Math.min(bas, o.worldToLocal(m.boundingBox.min.clone().applyMatrix4(m.matrixWorld)).y); } });
    o.userData.leve = isFinite(bas) ? -bas : 0;
    this.posture(o, 'debout');
    // enveloppe fixe, élargie pour toutes les postures (plus de calcul par sommet à chaque survol pendant la marche)
    modele.traverse(m => { if (m.isSkinnedMesh) { m.computeBoundingSphere(); m.boundingSphere.radius *= 1.6; } });
    // posé sur le relief (posture) : le sol ne s'aplanit plus sous lui
    o.userData.sansRelief = true;
    return o;
  }

  lampeTravailleur(modele, tete) {
    let lentille = null; modele.traverse(m => { if (m.isMesh && /Lampe_Lentille/.test(m.material?.name || '')) lentille = m; });
    if (!tete || !lentille) return;
    modele.updateMatrixWorld(true);
    lentille.geometry.computeBoundingBox();
    const c = lentille.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(lentille.matrixWorld);
    const t = tete.getWorldPosition(new THREE.Vector3()), av = new THREE.Vector3(c.x - t.x, 0, c.z - t.z).normalize();
    const ici = tete.worldToLocal(c.clone().addScaledVector(av, 0.04)), la = tete.worldToLocal(c.clone().addScaledVector(av, 3).add(new THREE.Vector3(0, -1.1, 0)));
    if (!this.mobile) {
      const l = new THREE.SpotLight(0xfff0d2, 1.15, 8, 0.5, 0.65, 1.4), vise = new THREE.Object3D();
      l.position.copy(ici); vise.position.copy(la);
      tete.add(l, vise); l.target = vise;
    }
    // la lampe de casque éblouit quand le travailleur regarde vers soi, pas de dos
    // (source : la lentille allumée, un disque de la taille de ses deux plus grands côtés)
    const cotes = lentille.geometry.boundingBox.getSize(new THREE.Vector3()).multiply(lentille.getWorldScale(new THREE.Vector3())).toArray().sort((a, b) => b - a);
    this.halos?.ajoute({ position: ici, axe: la.clone().sub(ici), couleur: 0xfff0d2, rayon: 0.32, avance: 0.05, suit: tete,
      source: { eclat: lentille.material.emissiveIntensity || 1, aire: Math.PI / 4 * cotes[0] * cotes[1] } });
  }

  // point de prise entre les deux paumes (milieu des premières phalanges des majeurs), en coordonnées monde
  prise(o) {
    o.updateMatrixWorld(true); const os = o.userData.os, p = new THREE.Vector3(), q = new THREE.Vector3();
    (os.middle_01_l || os.hand_l).getWorldPosition(p); (os.middle_01_r || os.hand_r).getWorldPosition(q);
    return p.add(q).multiplyScalar(0.5);
  }

  hauteurOs(o, b) { o.updateMatrixWorld(true); return o.worldToLocal(b.getWorldPosition(new THREE.Vector3())).y; }

  async organiseTravailleurs() {
    [this.foreur, this.aide] = await Promise.all([this.travailleur('Foreur'), this.travailleur('Aide_foreur', true)]);
    this.acteur('foreur', this.foreur, 'Foreur');
    this.acteur('aide_foreur', this.aide, 'Aide-foreur');
    this.placeTravailleur(this.foreur, 385, 215, this.mat);
    this.placeForeur();   // derrière la console, face aux commandes
    this.placeTravailleur(this.aide, 1215, 0, U(1150, 105));
  }
  // après le calcul du relief (majReliefSol) : chaque travailleur reprend la hauteur du sol sous lui, les mains sur ce qu'il tient
  asseoirTravailleurs() {
    for (const o of [this.foreur, this.aide]) if (o) { this.posture(o, o.userData.posture || 'debout'); if (o.userData.tient) this.mainsSur(o, ...o.userData.tient); }
  }
  // mains gardées sur deux points fixes (monde) jusqu'à la fin de la partie : câble, pièce de la machine (dangers.js)
  tient(o, cG, cD) { o.userData.tient = [cG, cD]; this.mainsSur(o, cG, cD); }

  // place un travailleur au sol (X, Y) et le tourne vers un point (Vector3)
  placeTravailleur(o, X, Y, vers, Z = 0) {
    o.position.copy(U(X, Y, Z));
    if (vers) { const d = vers.clone().sub(o.position); o.rotation.set(0, Math.atan2(d.x, d.z), 0); }
  }

  // postures des travailleurs (os du squelette, angles autour des axes du travailleur : X latéral, Z vers l'avant) :
  // debout (bras le long du corps), mains (penché, bras tendus), porte (avant-bras devant, charge), accroupi, pousse.
  // Chaque posture repart du squelette au repos ; le corps est ensuite remonté ou descendu pour que les bottes touchent le
  // sol, et le travailleur est posé sur le relief du sol (hauteurSol : il ne creuse plus le sol sous lui).
  // nom : une posture, ou un mélange { posture: poids } (poids de somme 1).
  // pas (facultatif) : phase de la marche en radians (jambes et bras qui balancent, voir manoeuvre.js) ; amp : ampleur du pas ;
  // ou la place des deux pieds pendant un trajet court (petitPas, manoeuvre.js).
  // vers, w (facultatifs) : mélange progressif vers une autre posture (w de 0 à 1) pour des gestes sans saut.
  posture(o, nom, pas = null, vers = null, w = 0, amp = 1) {
    const { modele, os, repos } = o.userData;
    const poids = typeof nom === 'string' ? { [nom]: vers ? 1 - w : 1 } : { ...nom };
    if (typeof nom === 'string' && vers) poids[vers] = (poids[vers] || 0) + w;
    o.userData.posture = Object.entries(poids).sort((a, b) => b[1] - a[1])[0][0];
    for (const [b, q] of repos) b.quaternion.copy(q);
    modele.position.set(0, 0, 0);
    if (o.parent === this.scene) o.position.y = hauteurSol(o.position.x, o.position.z);
    o.updateMatrixWorld(true);
    const qo = o.getWorldQuaternion(new THREE.Quaternion());
    const AXES = { X: new THREE.Vector3(1, 0, 0).applyQuaternion(qo), Z: new THREE.Vector3(0, 0, 1).applyQuaternion(qo) };
    const r = (n, axe, a) => { const b = os[n]; if (!b || !a) return; b.parent.updateWorldMatrix(true, false);
      const P = b.parent.getWorldQuaternion(new THREE.Quaternion());
      b.quaternion.premultiply(P.clone().invert().multiply(new THREE.Quaternion().setFromAxisAngle(AXES[axe], a)).multiply(P)); b.updateMatrixWorld(true); };
    // angles des postures, mélangés terme à terme (dans l'ordre de la première posture qui les nomme)
    const angles = new Map();
    for (const [n, p] of Object.entries(poids)) if (p) for (const [b, x, a] of POSTURES[n] || []) angles.set(b + '|' + x, (angles.get(b + '|' + x) || 0) + a * p);
    for (const [k, v] of angles) { const [n, x] = k.split('|'); r(n, x, v); }
    if (pas?.av !== undefined) {   // trajet court (petitPas, manoeuvre.js) : le pied d'appui reste posé où il est, l'autre passe au-dessus du sol
      const v = new THREE.Vector3(), w = new THREE.Vector3(), borne = c => Math.acos(Math.min(1, Math.max(-1, c)));
      for (const [s, av, haut] of [['l', pas.av, pas.g], ['r', -pas.av, pas.d]]) {
        const H = os['thigh_' + s].getWorldPosition(new THREE.Vector3()), k = os['calf_' + s].getWorldPosition(v).distanceTo(H), c = v.distanceTo(os['foot_' + s].getWorldPosition(w)), D = H.y - w.y;
        // hanche, genou, cheville : la jambe d'appui, tendue, abaisse un peu le bassin ; genou = pli, hanche = cuisse vers l'avant
        const bas = Math.sqrt(D * D - av * av) - LEVE_PIED * haut, plie = d => borne((d * d - k * k - c * c) / (2 * k * c)), p0 = plie(D), p = plie(Math.hypot(av, bas));
        const hanche = Math.atan2(av, bas) + Math.atan2(c * Math.sin(p), k + c * Math.cos(p)) - Math.atan2(c * Math.sin(p0), k + c * Math.cos(p0));
        r('thigh_' + s, 'X', -hanche); r('calf_' + s, 'X', p - p0); r('foot_' + s, 'X', hanche - (p - p0));   // la semelle reste à plat
        r('upperarm_' + s, 'X', 0.85 * av * ((poids.debout || 0) * 0.75 + 0.25));
      }
    } else if (pas !== null && amp > 0) {   // marche : la cuisse avance, le genou plie pendant le balancé, le bras opposé balance
      const sn = Math.sin(pas) * amp, cs = Math.cos(pas) * amp, d = poids.debout || 0, bras = d + 0.25 * (1 - d);
      r('thigh_l', 'X', -0.34 * sn); r('thigh_r', 'X', 0.34 * sn);
      r('calf_l', 'X', 0.55 * Math.max(0, cs)); r('calf_r', 'X', 0.55 * Math.max(0, -cs));
      r('foot_l', 'X', -0.15 * Math.max(0, cs)); r('foot_r', 'X', -0.15 * Math.max(0, -cs));
      r('upperarm_l', 'X', 0.26 * sn * bras); r('upperarm_r', 'X', -0.26 * sn * bras);
    }
    o.updateMatrixWorld(true);
    // bottes au sol : la plus basse des articulations du pied reprend sa hauteur debout
    if (o.userData.pieds) {
      let d = Infinity; PIEDS.forEach((n, i) => { d = Math.min(d, this.hauteurOs(o, os[n]) - o.userData.pieds[i]); });
      modele.position.y = -d / o.scale.y + o.userData.leve;
    }
    o.updateMatrixWorld(true);
  }

  // de l'épaule droite vers l'épaule gauche du travailleur (horizontal, monde)
  coteGauche(o) {
    o.updateMatrixWorld(true); const os = o.userData.os;
    return os.upperarm_l.getWorldPosition(new THREE.Vector3()).sub(os.upperarm_r.getWorldPosition(new THREE.Vector3())).setY(0).normalize();
  }

  // mains posées sur deux points (monde) : IK à deux os (bras, avant-bras) pour chaque bras, le majeur sur sa cible ;
  // le coude part de la posture, poussé vers l'extérieur et vers le bas. poids : 0 (posture seule) à 1 (mains sur les cibles).
  mainsSur(o, cG, cD, poids = 1) {
    if (!(poids > 0)) return;
    const os = o.userData.os, gauche = this.coteGauche(o);
    const v = () => new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
    const tourne = (b, de, vers) => {   // tourne l'os b (monde) pour amener la direction de en vers
      if (de.lengthSq() < 1e-10 || vers.lengthSq() < 1e-10) return;
      qa.setFromUnitVectors(de.normalize(), vers.normalize());
      b.getWorldQuaternion(qb).premultiply(qa);
      b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(qb));
      b.updateMatrixWorld(true);
    };
    for (const [c, s] of [[cG, 'l'], [cD, 'r']]) {
      const B = os['upperarm_' + s], A = os['lowerarm_' + s], H = os['middle_01_' + s] || os['hand_' + s];
      if (!B || !A || !H) continue;
      o.updateMatrixWorld(true);
      const T = H.getWorldPosition(v()).lerp(c, Math.min(1, poids));
      const ext = gauche.clone().multiplyScalar(s === 'l' ? 0.7 : -0.7).add(new THREE.Vector3(0, -1, 0)).normalize();
      for (let it = 0; it < 3; it++) {
        o.updateMatrixWorld(true);
        const S = B.getWorldPosition(v()), E = A.getWorldPosition(v()), P = H.getWorldPosition(v());
        const a = S.distanceTo(E), b = E.distanceTo(P), n = T.clone().sub(S);
        const d = Math.min(a + b - 1e-3, Math.max(Math.abs(a - b) + 1e-3, n.length())); n.normalize();
        const pole = E.clone().sub(S); pole.addScaledVector(n, -pole.dot(n));
        const pref = ext.clone().addScaledVector(n, -ext.dot(n));
        if (pole.lengthSq() > 1e-8) pole.normalize(); pole.add(pref.normalize()).addScaledVector(n, -pole.dot(n));
        if (pole.lengthSq() < 1e-8) pole.copy(pref); pole.normalize();
        const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
        const E2 = S.clone().addScaledVector(n, x).addScaledVector(pole, h);
        tourne(B, E.clone().sub(S), E2.sub(S));
        o.updateMatrixWorld(true);
        const E3 = A.getWorldPosition(v()), P3 = H.getWorldPosition(v());
        tourne(A, P3.sub(E3), T.clone().sub(E3));
      }
    }
    o.updateMatrixWorld(true);
  }

  // dessus de la console (pièce 7), dans le repère de la console : boîte des pièces du dessus, côté opérateur vers -x
  dessusConsole() {
    if (this._dessus !== undefined) return this._dessus;
    const con = this.consoleGLB; this._dessus = null; if (!con) return null;
    con.updateMatrixWorld(true);
    const inv = con.matrixWorld.clone().invert(), B = new THREE.Box3(), b = new THREE.Box3(), M4 = new THREE.Matrix4();
    const ref = o => { while (o && o !== con) { if (o.userData.partRef) return o.userData.partRef; o = o.parent; } return null; };
    con.traverse(o => {
      if (!o.isMesh || ref(o) !== '7') return;
      o.geometry.computeBoundingBox();
      if (b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).min.y < 0.8) return;   // pièces du dessus seulement
      B.union(b.copy(o.geometry.boundingBox).applyMatrix4(M4.multiplyMatrices(inv, o.matrixWorld)));
    });
    if (!B.isEmpty()) this._dessus = B;
    return this._dessus;
  }
  // prises des mains du foreur sur les commandes (monde) : bord du dessus côté opérateur, de part et d'autre du milieu
  prisesConsole() {
    const B = this.dessusConsole(); if (!B) return null;
    const con = this.consoleGLB; con.updateMatrixWorld(true);
    const x = B.min.x + 0.07, y = B.min.y + 0.6 * (B.max.y - B.min.y), zc = (B.min.z + B.max.z) / 2;
    const p = z => new THREE.Vector3(x, y, z).applyMatrix4(con.matrixWorld);
    return { g: p(zc - 0.12), d: p(zc + 0.12), avant: new THREE.Vector3(1, 0, 0).transformDirection(con.matrixWorld).setY(0).normalize() };
  }
  // place le foreur debout derrière la console, face aux commandes (au chargement, et quand la Cubex est déplacée)
  placeForeur() {
    const f = this.foreur, P = this.prisesConsole(); if (!f || !P) return;
    const yaw = Math.atan2(P.avant.x, P.avant.z);
    f.position.set(0, 0, 0); f.rotation.set(0, yaw, 0); this.posture(f, 'mains');
    const m = this.prise(f), mil = P.g.clone().add(P.d).multiplyScalar(0.5);
    f.position.set(mil.x - m.x, 0, mil.z - m.z);
    this.posture(f, 'debout'); f.userData.wLeviers = 0;
  }
  // le foreur aux commandes : penché, les mains sur la console (w de 0 à 1) ; trop loin de la console, la posture seule
  poseForeur(w) {
    const f = this.foreur; if (!f) return;
    this.posture(f, 'debout', null, 'mains', w);
    const P = this.prisesConsole(); if (!P || w <= 0) return;
    const mil = P.g.clone().add(P.d).multiplyScalar(0.5);
    if (mil.setY(0).distanceTo(f.position.clone().setY(0)) > 1.0) return;
    const gauche = this.coteGauche(f), aGauche = P.g.clone().sub(P.d).dot(gauche) > 0;
    this.mainsSur(f, aGauche ? P.g : P.d, aGauche ? P.d : P.g, w);
  }

  // ---------- boyaux du mât simulés (js/boyaux.js) ----------
  // Les 8 boyaux hydrauliques de la tête (2 faisceaux sous spirale) et le boyau d'air 2 po vont de la tête de rotation
  // (bout A, suit le chariot) à leur raccord fixe (machine, patte du mât). Ils remplacent le caoutchouc et les spirales
  // de Cubex_Boyaux_Mat_Haut5 (qui suivait le chariot d'un bloc) et les tronçons de Bas2 qui les prolongeaient.
  // Les embouts restent ceux des GLB. Longueur constante : quand la tête descend, la boucle pend ; quand elle monte, elle se tend.
  async boyauxSimules() {
    const { creeBoyauxMat, RenduBoyau, RenduSpirale } = await import('./boyaux.js');
    const { boyaux: routes } = await fetch('donnees/boyaux_mat.json').then(r => r.json());
    const haut = this.scene.getObjectByName('Cubex_Boyaux_Mat_Haut5'), bas = this.scene.getObjectByName('Cubex_Boyaux_Mat_Bas2');
    const mats = {};
    haut?.traverse(m => { if (m.isMesh) { mats[m.material.name] = m.material; if (m.material.name !== 'Embout') m.visible = false; } });
    if (bas) this.retireTroncons(bas);
    const caou = mats.Caoutchouc || new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.85 });
    const sc = this.suitChariot, p0 = sc.position.clone();
    sc.position.set(0, 0, 0); sc.updateMatrixWorld(true);   // les tracés sont donnés tête au repos
    // le boyau d'air 2 po finit sous une patte du mât (boyaux_sol.js) : ce bout suit le mât (repli pour le transport)
    const { sys, groupes } = creeBoyauxMat(routes, sc, { iterations: this.mobile ? 8 : 12, ancresB: { A: this.cubex, B: this.cubex, air: this.suitMat } });
    // (v77) les deux mises en place sont relues de la réserve quand elles y sont (même état de départ, même code)
    await poseGardee(this.reserve, sys, 2.5);
    sc.position.copy(p0); sc.updateMatrixWorld(true);       // tête à sa place du début de l'animation
    if (haut) this.relieEmboutsTete(haut, mats.Embout);
    await poseGardee(this.reserve, sys, 2);
    const grp = new THREE.Group(); grp.name = 'Cubex_Boyaux_Simules'; this.scene.add(grp);
    const opt = this.mobile ? { sub: 1, radial: 8 } : { sub: 2, radial: 12 };
    const rendus = sys.boyaux.map(b => new RenduBoyau(b, caou, opt));
    for (const f of sys.faisceaux) rendus.push(new RenduSpirale(f, mats[f.groupe === 'A' ? 'Spirale' : 'SpiraleNoire'] || caou, { rayon: 0.042 }));
    for (const r of rendus) { r.maj(); grp.add(r.mesh); }
    // boyau d'air : raccord complet 2 po (tige, écrou à oreilles, embout) sous la patte du mât, posé par raccordeBoyauxSol
    this.boyaux = { sys, rendus };
    // simulation continue : les boyaux se posent au chargement, suivent la tête pendant le dévissage,
    // et le calcul se met en veille 6 s après le dernier mouvement de la tête (il reprend dès qu'elle bouge).
    let calme = 0, cleCubex = '', posee = null, couche = !!this.repliCubex?.transport;
    this.anim.push(dt => {
      // la Cubex déplacée (aménagement, chenilles) réveille aussi le calcul : les raccords de la machine la suivent ;
      // de même quand une erreur de Repérer pose la tête ailleurs, puis la rend (miseEnScene, D11)
      const cle = this.cubex ? this.cubex.matrixWorld.elements.join(',') : '', scene = this.miseEnScene || null;
      // mât debout ou couché d'un coup (menu) : endormis, les boyaux restaient 2,7 m à côté de leurs raccords
      const saut = couche !== !!this.repliCubex?.transport; if (saut) couche = !couche;
      const bouge = saut || this.animCubex?.enCours() || this.repliCubex?.enCours() || this.pilote?.bouge() || cle !== cleCubex || scene !== posee; cleCubex = cle; posee = scene;
      calme = bouge ? 0 : calme + dt;
      if (calme > 6) return;
      sc.updateMatrixWorld(true);
      if (saut) sys.replace();
      sys.avance(dt);
      for (const r of rendus) r.maj();
    });
  }

  // Retire de Cubex_Boyaux_Mat_Bas2 les tronçons repris par la simulation (caoutchouc dont le haut est entre 1,55 et 1,75 m)
  // Embouts du haut (Haut5, fait dans Unreal) : ils flottaient 15 à 25 cm au-dessus de la tête.
  // Chaque embout reçoit un tube d'acier droit jusqu'à la pièce de la tête juste en dessous (moteur, rotatif),
  // avec un raccord six-pans au pied ; le tout suit la tête.
  relieEmboutsTete(haut, acierE) {
    const acier = acierE || new THREE.MeshStandardMaterial({ color: 0x77736c, metalness: 0.9, roughness: 0.4 });
    haut.updateWorldMatrix(true, true);
    const cibles = []; this.scene.traverse(o => {
      if (!o.isMesh || !o.visible) return; let p = o; while (p) { if (p === haut || /Boyaux|Galerie|Sol_|gaine/i.test(p.name)) return; p = p.parent; }
      cibles.push(o);
    });
    const rc = new THREE.Raycaster(), v = new THREE.Vector3(), poses = [];
    haut.traverse(m => {
      if (!m.isMesh || !m.visible) return;
      const g = m.geometry, pa = g.attributes.position, n = pa.count, idx = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i);
      const par = new Int32Array(n).map((_, i) => i), f = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
      for (let t = 0; t < idx.length; t += 3) { const a = f(idx[t]); par[f(idx[t + 1])] = a; par[f(idx[t + 2])] = a; }
      const soude = new Map();   // maillage non indexé : on soude les sommets confondus
      for (let i = 0; i < n; i++) { const k = `${Math.round(pa.getX(i) * 4000)},${Math.round(pa.getY(i) * 4000)},${Math.round(pa.getZ(i) * 4000)}`; if (soude.has(k)) par[f(i)] = f(soude.get(k)); else soude.set(k, i); }
      const box = new Map(); for (let i = 0; i < n; i++) { const r = f(i); v.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); if (!box.has(r)) box.set(r, new THREE.Box3()); box.get(r).expandByPoint(v); }
      // embouts debout : on garde les plus grosses composantes (douilles), pas les petites bagues
      for (const b of box.values()) { const t = b.getSize(new THREE.Vector3()); if (t.x > 0.025 && t.z > 0.025 && t.x < 0.1 && t.z < 0.1) poses.push(b); }
    });
    // une colonne par embout (douille, bague, écrou empilés) : on part de la pièce la plus basse de chaque colonne
    const colonnes = [];
    for (const b of poses) {
      const c = b.getCenter(new THREE.Vector3()), k = colonnes.find(o => Math.hypot(o.c.x - c.x, o.c.z - c.z) < 0.02);
      if (!k) colonnes.push({ c, b }); else if (b.min.y < k.b.min.y) { k.b = b; k.c = c; }
    }
    const morceaux = [];
    for (const { b } of colonnes) {
      const c = b.getCenter(new THREE.Vector3()), r = Math.min(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
      rc.set(new THREE.Vector3(c.x, b.min.y - 0.002, c.z), new THREE.Vector3(0, -1, 0)); rc.far = 1.2;
      const h = rc.intersectObjects(cibles, false)[0]; if (!h || h.distance < 0.01) continue;
      const L = h.distance + 0.01, tube = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, L, 16), acier);
      tube.position.set(c.x, b.min.y - L / 2 + 0.005, c.z);
      const ecrou = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r * 0.8, 0.022, 6), acier); ecrou.position.set(c.x, h.point.y + 0.011, c.z);
      const bague = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r * 0.7, 0.018, 6), acier); bague.position.set(c.x, b.min.y - 0.009, c.z);
      for (const o of [tube, ecrou, bague]) { o.updateMatrix(); morceaux.push(o.geometry.applyMatrix4(o.matrix)); }
    }
    // (v67) tubes, raccords et bagues des neuf embouts réunis en un seul maillage (27 appels de dessin auparavant) :
    // même acier, et ils suivent la tête d'un bloc
    if (!morceaux.length) return;
    const o = new THREE.Mesh(mergeGeometries(morceaux), acier);
    o.castShadow = true; o.receiveShadow = true; o.userData.anime = true; o.name = 'Tube_Embout_Tete'; this.scene.add(o); haut.attach(o);
  }

  // Bas2 (fait dans Unreal) : on retire les 9 tronçons remplacés par les boyaux simulés (haut entre 1,55 et 1,75 m)
  // et le ruban de 7 boyaux couché au sol (bouts coupés, sans raccord ni pièce du manuel), avec leurs embouts.
  retireTroncons(bas) {
    const composantes = m => {
      m.updateWorldMatrix(true, false);
      const g = m.geometry, pa = g.attributes.position, n = pa.count, idx = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i);
      const par = new Int32Array(n).map((_, i) => i), f = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
      for (let t = 0; t < idx.length; t += 3) { const a = f(idx[t]); par[f(idx[t + 1])] = a; par[f(idx[t + 2])] = a; }
      const box = new Map(), v = new THREE.Vector3();
      for (let i = 0; i < n; i++) { const r = f(i); v.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); if (!box.has(r)) box.set(r, new THREE.Box3()); box.get(r).expandByPoint(v); }
      return { idx, f, box, pts: r => { const q = []; for (let i = 0; i < n; i++) if (f(i) === r) q.push(v.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld).clone()); return q; } };
    };
    // deux bouts d'un tube : points les plus éloignés (double balayage), moyennés sur 4 cm
    const bouts = q => {
      const loin = a => q.reduce((b, p) => (p.distanceTo(a) > b.distanceTo(a) ? p : b), q[0]);
      const e1 = loin(q[0]), e2 = loin(e1), moy = e => { const s = new THREE.Vector3(); let k = 0; for (const p of q) if (p.distanceTo(e) < 0.04) { s.add(p); k++; } return s.divideScalar(k); };
      return [moy(e1), moy(e2)];
    };
    const garde = (m, { idx, f }, retire) => {
      const k = []; for (let t = 0; t < idx.length; t += 3) if (!retire(f(idx[t]))) k.push(idx[t], idx[t + 1], idx[t + 2]);
      const ng = m.geometry.clone(); ng.setIndex(k); m.geometry = ng;
    };
    const ruban = [];   // bouts des boyaux du ruban au sol
    bas.traverse(m => {
      if (!m.isMesh || m.material.name !== 'Caoutchouc') return;
      const c = composantes(m), out = new Set();
      for (const [r, b] of c.box) {
        if (b.max.y > 1.55 && b.max.y < 1.75) out.add(r);
        else if (b.min.y < 0.15) { out.add(r); ruban.push(...bouts(c.pts(r))); }
      }
      garde(m, c, r => out.has(r));
    });
    if (!ruban.length) return;
    bas.traverse(m => {
      if (!m.isMesh || m.material.name !== 'Embout') return;
      const c = composantes(m), out = new Set();
      // embouts sertis aux deux bouts des boyaux du ruban
      for (const [r, b] of c.box) { const ce = b.getCenter(new THREE.Vector3()); if (ruban.some(e => b.distanceToPoint(e) < 0.012 || ce.distanceTo(e) < 0.05)) out.add(r); }
      garde(m, c, r => out.has(r));
    });
  }


  maj(dt) { for (const f of this.anim) f(dt); this.corpsAVoir = true; }   // (v68) corps regroupés : à revoir au prochain dessin (surveilleCorps)

  // ---------- distance de rendu (téléphone) : petites pièces lointaines non dessinées ----------
  // Passage sur la couche 1 (la caméra ne voit que la couche 0) : la visibilité du jeu (.visible) n'est pas touchée.
  // Seuils : rayon < 0,3 m → 14 m (= portée du clic), rayon < 0,8 m → 20 m. Le brouillard noircit déjà au-delà de 26 m.
  // (v67) Un maillage instancié compte pour l'étendue de toutes ses copies, pas pour une seule : les 295 plaques et écrous
  // des boulons de paroi passaient pour une pièce de 10 cm posée à l'origine et disparaissaient toutes ensemble à plus de
  // 14 m du fond de la galerie ; les chenilles de la Cubex, à plus de 14 m d'elle. Les tranches fixes (decoupeFixes,
  // figeSemis) ont leur propre distance, mesurée au bord de la tranche, avec 1 m d'écart entre cacher et montrer.
  prepareDistance(seuils = [[0.3, 14], [0.8, 20]]) {
    this.scene.updateMatrixWorld(true);
    this.distListe = [];
    const fixes = new Set((this.distFixes || []).map(e => e.m));
    this.scene.traverse(m => {
      if (!m.isMesh || m.isSkinnedMesh || m.userData.lod || fixes.has(m)) return;
      let sph;
      if (m.isInstancedMesh) { if (!m.boundingSphere) m.computeBoundingSphere(); sph = m.boundingSphere; }
      else { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); sph = m.geometry.boundingSphere; }
      const r = sph.radius * m.matrixWorld.getMaxScaleOnAxis();
      // (v68) corps regroupés de la Cubex (fusionneCorps) : le regroupement de petites pièces est écarté quand son
      // point le plus proche dépasse leur distance ; les pièces d'origine ne sont dessinées que s'il est mis de côté
      const C = this.corpsDe?.get(m);
      if (C && m === C.mesh) { this.distListe.push(C.dist ? { m, sph, d2: 0, d: C.dist, marge: r, corps: C } : { m, sph, d2: Infinity, corps: C }); return; }
      const s = seuils.find(([rmax]) => r < rmax);
      if (C) this.distListe.push({ m, sph, d2: s ? s[1] * s[1] : Infinity, corps: C, source: true });
      else if (s) this.distListe.push({ m, sph, d2: s[1] * s[1] });
    });
    const c = new THREE.Vector3(); let t = 0;
    this.anim.push(dt => {
      // après un calcul des ombres (tout a été remis à l'écran par reveleTout), le tri est refait dès l'image suivante :
      // pendant une manœuvre les ombres sont recalculées 4 fois par seconde, et les pièces lointaines restaient
      // dessinées presque tout le temps
      if (((t += dt) < 0.2 && !this.distRevele) || !this.camera) return; t = 0; this.distRevele = false;
      const cam = this.camera.position;
      for (const e of this.distListe) {
        if (e.corps && e.corps.actif === !!e.source) { e.m.layers.set(1); continue; }   // pièce regroupée, ou regroupement mis de côté
        const d2 = c.copy(e.sph.center).applyMatrix4(e.m.matrixWorld).distanceToSquared(cam);
        e.m.layers.set((e.marge ? Math.sqrt(d2) - e.marge > e.d : d2 > e.d2) ? 1 : 0);
      }
      // e.loin : version allégée d'un maillage, dessinée seulement au-delà de la distance (l'autre l'est en deçà)
      for (const e of this.distFixes || []) {
        const dessine = e.m.layers.mask === 1, etaitLoin = e.loin ? dessine : !dessine;
        const loin = e.boite.distanceToPoint(cam) > e.d + (etaitLoin ? -0.5 : 0.5);
        e.m.layers.set(loin === !!e.loin ? 0 : 1);
      }
    });
    // Travailleurs hors du champ : non dessinés. Leurs maillages à squelette (110 000 triangles chacun) ne sont jamais
    // écartés par three, qui ne connaît pas leur posture ; une sphère large autour du corps suffit à le savoir.
    const gens = this.distGens = [this.foreur, this.aide].filter(Boolean).map(o => { const l = []; o.traverse(m => { if (m.isSkinnedMesh) l.push(m); }); return { o, l, hors: false }; });
    const F = new THREE.Frustum(), PV = new THREE.Matrix4(), S = new THREE.Sphere();
    this.anim.push(() => {
      const cam = this.camera; if (!cam) return;
      cam.updateMatrixWorld();
      F.setFromProjectionMatrix(PV.copy(cam.matrixWorld).invert().premultiply(cam.projectionMatrix));
      for (const g of gens) {
        g.o.getWorldPosition(S.center); S.center.y += 0.9; S.radius = 2.2;
        const hors = !F.intersectsSphere(S);
        if (hors !== g.hors) { g.hors = hors; for (const m of g.l) m.layers.set(hors ? 1 : 0); }
      }
    });
  }
  // avant le calcul des cartes d'ombre : tout sur la couche 0 (les ombres des pièces lointaines restent)
  reveleTout() {
    this.distRevele = true;
    for (const e of this.distListe || []) e.m.layers.set(e.corps && e.corps.actif === !!e.source ? 1 : 0);
    for (const e of this.distFixes || []) if (e.m.castShadow) e.m.layers.set(0);
    for (const g of this.distGens || []) if (g.hors) { g.hors = false; for (const m of g.l) m.layers.set(0); }
  }

  // ---------- (v67) tablette et téléphone : grands maillages fixes découpés en tranches le long de la galerie ----------
  // Le sol, ses éclats, la paroi et le treillis sont chacun d'un seul tenant sur 37 m : ils étaient dessinés en entier,
  // même quand on n'en voyait qu'un bout (1,3 M de triangles quel que soit le regard). Découpés en tranches de 6 m, seules
  // les tranches devant le visiteur sont dessinées. Rien n'est retiré de la scène : mêmes sommets, mêmes triangles.
  // Les éclats du sol (240 000, presque tous de moins de 2 cm) ne sont plus dessinés quand ils sont trop loin pour être
  // vus (DIST) et les plus fins ne comptent plus dans les cartes d'ombre, où ils sont plus petits qu'un point de la carte.
  decoupeFixes(pas = 6) {
    this.scene.updateMatrixWorld(true);
    const proteges = new Set();
    for (const g of this.racinesMobiles || []) g.traverse(o => proteges.add(o));
    for (const a of Object.values(this.acteurs)) { a.objet.traverse(o => proteges.add(o)); for (const p of a.pick) p.traverse(o => proteges.add(o)); }
    const visible = o => { for (let v = o; v; v = v.parent) if (!v.visible) return false; return true; };
    const sous = (o, nom) => { for (let v = o; v; v = v.parent) if (v.name === nom) return true; return false; };
    const B = new THREE.Box3(), cibles = [], longs = new Set();
    this.scene.traverse(m => {
      if (!m.isMesh || m.isSkinnedMesh || m.userData.lod || m.userData.anime || m.userData.tranche || proteges.has(m) || Array.isArray(m.material) || !m.geometry.attributes.position || !visible(m)) return;
      if (m.isInstancedMesh) { if (m.count < 24 || m.instanceMatrix.usage === THREE.DynamicDrawUsage) return; }
      else if ((m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) < 60000) return;   // moins de 20 000 triangles
      B.setFromObject(m); if (B.max.x - B.min.x >= 2 * pas) { cibles.push(m); if (B.max.x - B.min.x >= 30) longs.add(m); }
    });
    // éclat fin : triangle dont le plus long côté fait moins de 3 cm
    const fin = (W, a, b, c) => {
      const d2 = (p, q) => (W[p * 3] - W[q * 3]) ** 2 + (W[p * 3 + 1] - W[q * 3 + 1]) ** 2 + (W[p * 3 + 2] - W[q * 3 + 2]) ** 2;
      return Math.max(d2(a, b), d2(b, c), d2(c, a)) < 0.0009 ? 1 : 0;
    };
    const stat = this.statTranches = [];
    for (const m of cibles) {
      const eclats = sous(m, 'Sol_Eclats');
      const tr = m.isInstancedMesh ? this.trancheInstances(m, pas) : this.trancheMaillage(m, eclats ? pas / 2 : pas, eclats ? fin : null);
      if (!tr) continue;
      const i = this.occultants.indexOf(m); if (i >= 0) this.occultants.splice(i, 1, ...tr.map(t => t.mesh));
      for (const t of tr) {
        // un maillage de plus de 30 m (le sol) ne compte pas dans le dénivelé du sol (majReliefSol) : ses tranches non plus
        if (longs.has(m)) t.mesh.userData.sansRelief = true;
        let d = 0;
        if (eclats) { d = t.classe ? DIST.eclatsFins : DIST.eclats; if (t.classe) t.mesh.castShadow = false; }
        else if (m.name === 'Galerie_Ecrous') d = DIST.ecrous;
        if (d) (this.distFixes ||= []).push({ m: t.mesh, boite: t.boite, d });
      }
      stat.push({ nom: m.name || m.parent?.name || '', tranches: tr.length });
    }
  }

  // positions des sommets d'un maillage dans le repère monde (lecture directe des tableaux, quantifiés ou non) : mêmes
  // valeurs que Vector3.fromBufferAttribute puis applyMatrix4, sans leurs appels (arrosage.js s'en sert aussi)
  positionsMonde(m) {
    const P = m.geometry.attributes.position, n = P.count, W = new Float32Array(n * 3), e = m.matrixWorld.elements;
    const entrelace = P.isInterleavedBufferAttribute, A = entrelace ? P.data.array : P.array, saut = entrelace ? P.data.stride : P.itemSize;
    const div = !P.normalized ? 1 : A instanceof Int16Array ? 32767 : A instanceof Uint16Array ? 65535 : A instanceof Int8Array ? 127 : A instanceof Uint8Array ? 255 : 1;
    const borne = P.normalized && (A instanceof Int16Array || A instanceof Int8Array), w = 1 / e[15];
    for (let i = 0, j = entrelace ? P.offset : 0; i < n; i++, j += saut) {
      let x = A[j], y = A[j + 1], z = A[j + 2];
      if (div !== 1) { x /= div; y /= div; z /= div; if (borne) { if (x < -1) x = -1; if (y < -1) y = -1; if (z < -1) z = -1; } }
      W[i * 3] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w; W[i * 3 + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w; W[i * 3 + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
    }
    return W;
  }

  // Découpe un maillage en tranches de « pas » m le long de la galerie (x). Les sommets restent partagés : chaque tranche
  // n'a que son index et ses bornes. classe(W, a, b, c) : sous-classe (0 à 3) du triangle a, b, c (positions monde W).
  // Rend [{ mesh, boite (monde), classe }], ou null s'il n'y a qu'une tranche (le maillage reste alors tel quel).
  trancheMaillage(m, pas, classe = null) {
    m.updateWorldMatrix(true, false);
    const g = m.geometry, W = this.positionsMonde(m), I = g.index ? g.index.array : null, nt = (I ? I.length : W.length / 3) / 3;
    const cles = new Int32Array(nt), compte = new Map();
    for (let t = 0; t < nt; t++) {
      const a = I ? I[t * 3] : t * 3, b = I ? I[t * 3 + 1] : t * 3 + 1, c = I ? I[t * 3 + 2] : t * 3 + 2;
      const k = Math.floor((W[a * 3] + W[b * 3] + W[c * 3]) / 3 / pas) * 4 + (classe ? classe(W, a, b, c) : 0);
      cles[t] = k; compte.set(k, (compte.get(k) || 0) + 1);
    }
    if (compte.size < 2) return null;
    const lots = new Map(), v = new THREE.Vector3();
    for (const [k, nb] of compte) lots.set(k, { idx: new Uint32Array(nb * 3), n: 0, boite: new THREE.Box3() });
    for (let t = 0; t < nt; t++) {
      const L = lots.get(cles[t]);
      for (let q = 0; q < 3; q++) { const s = I ? I[t * 3 + q] : t * 3 + q; L.idx[L.n++] = s; L.boite.expandByPoint(v.set(W[s * 3], W[s * 3 + 1], W[s * 3 + 2])); }
    }
    const inv = m.matrixWorld.clone().invert(), parent = m.parent, out = [];
    for (const [k, L] of lots) {
      const geo = new THREE.BufferGeometry(); for (const [nom, a] of Object.entries(g.attributes)) geo.setAttribute(nom, a);   // sommets partagés
      geo.setIndex(new THREE.BufferAttribute(L.idx, 1));
      geo.boundingBox = L.boite.clone().applyMatrix4(inv); geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
      const kx = Math.floor(k / 4), cl = k - kx * 4, s = new THREE.Mesh(geo, m.material);
      s.name = `${m.name}_t${kx}${cl ? '_c' + cl : ''}`; s.userData = { ...m.userData, tranche: true };
      s.castShadow = m.castShadow; s.receiveShadow = m.receiveShadow; s.renderOrder = m.renderOrder; s.visible = m.visible;
      s.position.copy(m.position); s.quaternion.copy(m.quaternion); s.scale.copy(m.scale);
      s.matrixAutoUpdate = m.matrixAutoUpdate; s.matrix.copy(m.matrix); s.matrixWorld.copy(m.matrixWorld);
      parent.add(s); out.push({ mesh: s, boite: L.boite, classe: cl });
    }
    m.removeFromParent();
    return out;
  }

  // La même découpe pour un maillage instancié : ses copies sont réparties en un maillage instancié par tranche.
  trancheInstances(im, pas) {
    im.updateWorldMatrix(true, false);
    const m4 = new THREE.Matrix4(), w = new THREE.Matrix4(), c = new THREE.Color(), par = new Map();
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m4); w.multiplyMatrices(im.matrixWorld, m4);
      const k = Math.floor(w.elements[12] / pas); if (!par.has(k)) par.set(k, []); par.get(k).push(i);
    }
    if (par.size < 2) return null;
    const parent = im.parent, out = [];
    for (const [k, ids] of par) {
      const t = new THREE.InstancedMesh(im.geometry, im.material, ids.length);
      ids.forEach((i, j) => { im.getMatrixAt(i, m4); t.setMatrixAt(j, m4); if (im.instanceColor) { im.getColorAt(i, c); t.setColorAt(j, c); } });
      t.instanceMatrix.needsUpdate = true; if (t.instanceColor) t.instanceColor.needsUpdate = true;
      t.name = `${im.name}_t${k}`; t.userData = { ...im.userData, tranche: true };
      t.castShadow = im.castShadow; t.receiveShadow = im.receiveShadow; t.renderOrder = im.renderOrder; t.visible = im.visible;
      t.position.copy(im.position); t.quaternion.copy(im.quaternion); t.scale.copy(im.scale);
      parent.add(t); t.updateWorldMatrix(true, false); t.computeBoundingBox(); t.computeBoundingSphere();
      out.push({ mesh: t, boite: t.boundingBox.clone().applyMatrix4(t.matrixWorld), classe: 0 });
    }
    im.removeFromParent(); im.dispose();
    return out;
  }

  // (v67) tablette et téléphone : un semis de maillages instanciés (éclats, roches scannées) refait en maillages
  // ordinaires, un par tranche de la galerie et par classe de taille. Il comptait 18 appels de dessin toujours tous
  // faits, 168 000 triangles quel que soit le regard. Mêmes formes aux mêmes endroits ; la couleur de chaque copie
  // devient celle de ses sommets (même rendu). Les petites roches et les brisures (moins de 9 cm) ne sont plus
  // dessinées au-delà de DIST.petits. Si une forme ne se prête pas à la fusion, le semis reste comme il était.
  figeSemis(groupe, ims, pas = 6) {
    const m4 = new THREE.Matrix4(), c = new THREE.Color(), lots = new Map();
    for (const im of ims) {
      const g0 = im.geometry; if (!g0.boundingSphere) g0.computeBoundingSphere();
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m4);
        const petit = g0.boundingSphere.radius * m4.getMaxScaleOnAxis() < 0.045;
        const g = this.geoDans(im, m4), n = g.attributes.position.count, coul = new Float32Array(n * 3);
        if (im.instanceColor) im.getColorAt(i, c); else c.setRGB(1, 1, 1);
        for (let k = 0; k < n; k++) { coul[k * 3] = c.r; coul[k * 3 + 1] = c.g; coul[k * 3 + 2] = c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(coul, 3));
        const cle = [im.material.uuid, Math.floor(m4.elements[12] / pas), petit, im.castShadow, im.receiveShadow].join('|');
        if (!lots.has(cle)) lots.set(cle, { mat: im.material, petit, porte: im.castShadow, recoit: im.receiveShadow, geos: [] });
        lots.get(cle).geos.push(g);
      }
    }
    const faits = [];
    for (const L of lots.values()) { const geo = mergeGeometries(L.geos); if (!geo) return false; faits.push([L, geo]); }
    for (const [L, geo] of faits) {
      if (!L.mat.vertexColors) { L.mat.vertexColors = true; L.mat.needsUpdate = true; }
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, L.mat); m.name = L.petit ? 'Semis_petits' : 'Semis_roches'; m.userData.tranche = true;
      m.castShadow = L.porte; m.receiveShadow = L.recoit; m.matrixAutoUpdate = false;
      groupe.add(m); m.updateWorldMatrix(true, false);
      if (L.petit) (this.distFixes ||= []).push({ m, boite: geo.boundingBox.clone().applyMatrix4(m.matrixWorld), d: DIST.petits });
    }
    for (const im of ims) { im.removeFromParent(); im.dispose(); }
    return true;
  }
}
