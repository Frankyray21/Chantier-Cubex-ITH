// galerie.js : galerie de mine générée (roc dynamité, treillis drapé, boulons d'ancrage à plaque carrée).
// Remplace le roc, le grillage et les sangles de galerie.glb (le sol de galerie.glb est gardé).
// D'après les photos de terrain : roc gris foncé en blocs anguleux (hors-profil inégal), treillis galvanisé
// à mailles de 10 cm posé en feuilles qui se chevauchent, plaqué au roc à chaque boulon et bombé entre les
// boulons, plaques carrées de 15 cm avec écrou et bout de tige, treillis jusqu'à ~1,2 m du sol, pied de paroi
// en roc concassé. Aucune sangle d'acier sur les photos : pas de sangles.
// Repère three.js : x le long de la galerie (m), y vertical, z largeur (paroi « gauche » z < 0).
// Le même code sert à cuire les GLB pour Unreal (outils/cuire-galerie.js).
import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { rangeTriangles } from './pointage.js';

// ---------- bruit déterministe ----------
const fr = x => x - Math.floor(x);
const h3 = (x, y, z) => fr(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
const lisse = t => t * t * (3 - 2 * t);
// (v72) Mémoire des hachages. La galerie se calcule point par point le long de son profil : d'un point au suivant, on
// retombe presque toujours dans la même cellule de bruit, dont les sinus étaient pourtant recalculés chaque fois
// (8 par cellule de bruit, 81 à 189 par voisinage de facettes : près de 70 millions de sinus à chaque lancement).
// On les garde par cellule. Ce sont les mêmes opérations sur les mêmes nombres : la galerie est la même au bit près.
const NB = 1 << 15, NF = 1 << 10, VIDE = 0x7fffffff, PAR_FACETTE = 27 * 7;
let memB = null, memF = null;
function creeMemoires() {
  memB = { cle: new Int32Array(NB * 3).fill(VIDE), v: new Float64Array(NB * 8) };
  memF = { cle: new Int32Array(NF * 4).fill(VIDE), v: new Float64Array(NF * PAR_FACETTE) };
}
/** Rend la mémoire des hachages (2,6 Mo) : appelée à la fin de la construction ; elle se recrée au besoin. */
export function libereMemoires() { memB = memF = null; }
const entier = n => (n | 0) === n && n !== VIDE;
function bruit(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = lisse(x - ix), fy = lisse(y - iy), fz = lisse(z - iz);
  const L = (a, b, t) => a + (b - a) * t;
  if (!(entier(ix) && entier(iy) && entier(iz))) {   // hors des entiers 32 bits : calcul direct, comme avant
    const c = (dx, dy, dz) => h3(ix + dx, iy + dy, iz + dz);
    return L(L(L(c(0, 0, 0), c(1, 0, 0), fx), L(c(0, 1, 0), c(1, 1, 0), fx), fy),
             L(L(c(0, 0, 1), c(1, 0, 1), fx), L(c(0, 1, 1), c(1, 1, 1), fx), fy), fz) * 2 - 1;
  }
  if (!memB) creeMemoires();
  const k = (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) & (NB - 1), k3 = k * 3, o = k * 8, C = memB.cle, V = memB.v;
  if (C[k3] !== ix || C[k3 + 1] !== iy || C[k3 + 2] !== iz) {
    C[k3] = ix; C[k3 + 1] = iy; C[k3 + 2] = iz;
    V[o] = h3(ix + 0, iy + 0, iz + 0); V[o + 1] = h3(ix + 1, iy + 0, iz + 0); V[o + 2] = h3(ix + 0, iy + 1, iz + 0); V[o + 3] = h3(ix + 1, iy + 1, iz + 0);
    V[o + 4] = h3(ix + 0, iy + 0, iz + 1); V[o + 5] = h3(ix + 1, iy + 0, iz + 1); V[o + 6] = h3(ix + 0, iy + 1, iz + 1); V[o + 7] = h3(ix + 1, iy + 1, iz + 1);
  }
  return L(L(L(V[o], V[o + 1], fx), L(V[o + 2], V[o + 3], fx), fy),
           L(L(V[o + 4], V[o + 5], fx), L(V[o + 6], V[o + 7], fx), fy), fz) * 2 - 1;
}
function fbm(x, y, z, oct = 4) { let s = 0, a = 0.5, n = 0; for (let k = 0; k < oct; k++) { s += a * bruit(x, y, z); n += a; x = x * 2.03 + 17.1; y = y * 2.03 + 5.3; z = z * 2.03 + 9.7; a *= 0.5; } return s / n; }
// facettes : cellules de Voronoï, chacune un plan incliné au hasard → blocs anguleux avec des marches nettes
// (v72) les germes des 27 cellules voisines (3 sinus chacun) sont gardés par cellule ; la teinte et la pente d'une
// cellule (4 sinus) ne sont calculées que si elle gagne, puis gardées aussi (NaN : pas encore calculées)
function facettes(x, y, z, sel = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let best = 9, v = 0, id = 0;
  if (!(entier(ix) && entier(iy) && entier(iz) && entier(sel))) {   // calcul direct, comme avant
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const cx = ix + a, cy = iy + b, cz = iz + c;
      const px = cx + h3(cx, cy, cz + sel), py = cy + h3(cx + 7.3, cy, cz + sel), pz = cz + h3(cx, cy + 3.1, cz + sel);
      const dx = x - px, dy = y - py, dz = z - pz, d = dx * dx + dy * dy + dz * dz;
      if (d < best) {
        best = d; id = h3(cx + 1.7, cy + 9.2, cz + sel);
        const gx = h3(cx + 2.1, cy, cz + sel) * 2 - 1, gy = h3(cx, cy + 4.4, cz + sel) * 2 - 1, gz = h3(cx + 5.5, cy + 1.1, cz + sel) * 2 - 1;
        v = (id * 2 - 1) * 0.55 + (dx * gx + dy * gy + dz * gz) * 0.9;
      }
    }
    return [v, id];
  }
  if (!memF) creeMemoires();
  const k = (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791) ^ Math.imul(sel, 40503)) & (NF - 1), k4 = k * 4, o = k * PAR_FACETTE, C = memF.cle, V = memF.v;
  if (C[k4] !== ix || C[k4 + 1] !== iy || C[k4 + 2] !== iz || C[k4 + 3] !== sel) {
    C[k4] = ix; C[k4 + 1] = iy; C[k4 + 2] = iz; C[k4 + 3] = sel;
    let q = o;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++, q += 7) {
      const cx = ix + a, cy = iy + b, cz = iz + c;
      V[q] = cx + h3(cx, cy, cz + sel); V[q + 1] = cy + h3(cx + 7.3, cy, cz + sel); V[q + 2] = cz + h3(cx, cy + 3.1, cz + sel);
      V[q + 3] = NaN;
    }
  }
  let q = o;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++, q += 7) {
    const dx = x - V[q], dy = y - V[q + 1], dz = z - V[q + 2], d = dx * dx + dy * dy + dz * dz;
    if (d < best) {
      best = d;
      if (V[q + 3] !== V[q + 3]) {
        const cx = ix + a, cy = iy + b, cz = iz + c;
        V[q + 3] = h3(cx + 1.7, cy + 9.2, cz + sel);
        V[q + 4] = h3(cx + 2.1, cy, cz + sel) * 2 - 1; V[q + 5] = h3(cx, cy + 4.4, cz + sel) * 2 - 1; V[q + 6] = h3(cx + 5.5, cy + 1.1, cz + sel) * 2 - 1;
      }
      id = V[q + 3];
      v = (id * 2 - 1) * 0.55 + (dx * V[q + 4] + dy * V[q + 5] + dz * V[q + 6]) * 0.9;
    }
  }
  return [v, id];
}
/** Pour les essais : le bruit et les facettes avec mémoire (essais/galerie-rapide.test.mjs les compare au calcul direct). */
export const INTERNE = { bruit, facettes };
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (b - a) / k)); return b + (a - b) * h - k * h * (1 - h); };
const smax = (a, b, k) => -smin(-a, -b, k);

// ---------- profil de la galerie (section en z, y) ----------
export const PROFIL = { W: 2.74, Ybas: -0.55, Yepaule: 3.55, Yclef: 4.75, x0: -0.35, x1: 36.85 };
function profil(pas) {
  const { W, Ybas, Yepaule, Yclef } = PROFIL, H = Yclef - Yepaule, e = 2.6, pts = [];
  for (let k = 0; k <= 400; k++) pts.push([-W, Ybas + (Yepaule - Ybas) * k / 400]);
  for (let k = 1; k < 600; k++) {   // voûte en super-ellipse (épaules arrondies, clef plutôt plate)
    const a = Math.PI - Math.PI * k / 600, cz = Math.cos(a), sy = Math.sin(a);
    pts.push([W * Math.sign(cz) * Math.abs(cz) ** (2 / e), Yepaule + H * Math.abs(sy) ** (2 / e)]);
  }
  for (let k = 0; k <= 400; k++) pts.push([W, Yepaule - (Yepaule - Ybas) * k / 400]);
  // rééchantillonnage à pas constant
  const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const tot = L[L.length - 1], n = Math.round(tot / pas), out = [];
  let j = 0;
  for (let k = 0; k <= n; k++) {
    const s = tot * k / n; while (j < L.length - 2 && L[j + 1] < s) j++;
    const t = (s - L[j]) / (L[j + 1] - L[j] || 1), z = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t, y = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t;
    out.push({ z, y, s });
  }
  for (let k = 0; k < out.length; k++) {   // normale vers le roc (hors de la galerie)
    const a = out[Math.max(0, k - 1)], b = out[Math.min(out.length - 1, k + 1)];
    let tz = b.z - a.z, ty = b.y - a.y; const l = Math.hypot(tz, ty); tz /= l; ty /= l;
    out[k].nz = -ty; out[k].ny = tz;   // tangente tournée de -90° : vers l'extérieur
  }
  return out;
}

// ---------- textures procédurales ----------
function toile(n, dessine) { const c = document.createElement('canvas'); c.width = c.height = n; dessine(c.getContext('2d'), n); return c; }
// treillis soudé : 4 × 4 mailles de 10 cm par tuile (u, v en unités de 40 cm)
function texturesTreillis() {
  const N = 512, cell = N / 4, fil = 7;
  const coul = toile(N, (g, n) => {
    g.clearRect(0, 0, n, n);
    for (let k = 0; k < 4; k++) for (const dir of [0, 1]) {
      const p = k * cell + cell * 0.5;
      for (let t = 0; t < n; t += 2) {
        const w = fil * (0.9 + 0.2 * h3(k, t, dir)), o = Math.sin(t * 0.03 + k * 2 + dir) * 1.2;   // fil légèrement ondulé
        const lum = 150 + 40 * h3(k * 3 + dir, Math.floor(t / 40), 1);
        g.fillStyle = `rgba(${lum},${lum + 2},${lum + 4},1)`;
        if (dir) g.fillRect(p - w / 2 + o, t, w, 2); else g.fillRect(t, p - w / 2 + o, 2, w);
      }
    }
    // soudures aux croisements
    g.fillStyle = 'rgba(120,118,112,1)';
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { g.beginPath(); g.arc(a * cell + cell / 2, b * cell + cell / 2, fil * 0.95, 0, 7); g.fill(); }
  });
  const t = new THREE.CanvasTexture(coul); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// ---------- matériaux ----------
export const BRUIT_GLSL = /* glsl */`
float gh1(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float gn3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(gh1(i),gh1(i+vec3(1,0,0)),f.x), mix(gh1(i+vec3(0,1,0)),gh1(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(gh1(i+vec3(0,0,1)),gh1(i+vec3(1,0,1)),f.x), mix(gh1(i+vec3(0,1,1)),gh1(i+vec3(1,1,1)),f.x), f.y), f.z); }
float gfbm(vec3 p){ float a=0.5, s=0.0; for(int k=0;k<4;k++){ s+=a*gn3(p); p=p*2.03+17.1; a*=0.5; } return s/0.9375; }
`;
// roc : couleur de grande échelle par sommet (cuite), grain fin et relief fin calculés au pixel (bruit 3D monde)
// (v69) Le relief fin n'est plus tiré des dérivées d'écran (paquets de 2 × 2 pixels, points blancs en lumière rasante,
// scintillement au loin) : chaque octave de bruit donne sa pente exacte, et s'efface quand le pixel devient plus gros
// qu'elle ; ce qu'elle ne montre plus élargit le reflet (rugosité) au lieu de disparaître. Le même bruit sert au grain
// de couleur : 10 bruits par pixel au lieu de 17, et moins encore au loin.
// Parois humides (attribut aHum, par sommet) : la valeur est découpée au pixel par le relief (l'eau reste dans les
// creux) et par de fins filets verticaux ; le roc mouillé est plus sombre, sa pellicule d'eau est lisse et luit sous
// les projecteurs et la lampe du casque.
export const ROC_GLSL = /* glsl */`
vec4 gn3d(vec3 x){   // bruit de valeur (x) et son gradient (yzw)
  vec3 i = floor(x), f = fract(x);
  vec3 u = f*f*(3.0-2.0*f), du = 6.0*f*(1.0-f);
  float a = gh1(i), b = gh1(i+vec3(1,0,0)), c = gh1(i+vec3(0,1,0)), d = gh1(i+vec3(1,1,0)),
        e = gh1(i+vec3(0,0,1)), g = gh1(i+vec3(1,0,1)), h = gh1(i+vec3(0,1,1)), k = gh1(i+vec3(1,1,1));
  float k1 = b-a, k2 = c-a, k3 = e-a, k4 = a-b-c+d, k5 = a-c-e+h, k6 = a-b-e+g, k7 = -a+b+c-d+e-g-h+k;
  return vec4(a + k1*u.x + k2*u.y + k3*u.z + k4*u.x*u.y + k5*u.y*u.z + k6*u.z*u.x + k7*u.x*u.y*u.z,
    du * vec3(k1 + k4*u.y + k6*u.z + k7*u.y*u.z, k2 + k5*u.z + k4*u.x + k7*u.z*u.x, k3 + k6*u.x + k5*u.y + k7*u.x*u.y));
}
// une octave du relief : f mailles par mètre, a = pente qu'elle donne ; rend sa valeur (0..1, 0,5 quand elle est effacée)
float rocOctave(vec3 q, float f, float a, float pixel, inout vec3 pente, inout float perdu){
  float w = 1.0 - smoothstep(0.45, 1.1, pixel * f);
  perdu += (1.0 - w*w) * a*a;
  if (w <= 0.0) return 0.5;
  vec4 n = gn3d(q);
  pente += n.yzw * (a * w);
  return mix(0.5, n.x, w);
}
`;
export function materiauRoc() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, envMapIntensity: 0.3 });
  m.name = 'Roc_Galerie_Genere';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aHum;\nvarying vec3 vMondeR;\nvarying float vHum;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMondeR = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvHum = aHum;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMondeR;\nvarying float vHum;\n' + BRUIT_GLSL + ROC_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
  // taille du pixel sur la paroi (m) : les octaves du relief plus fines que lui s'effacent
  float rPixel = sqrt(length(cross(dFdx(vMondeR), dFdy(vMondeR))));
  vec3 rPente = vec3(0.0); float rPerdu = 0.0;
  float n1 = rocOctave(vMondeR*5.0, 5.0, 0.56, rPixel, rPente, rPerdu);
  float n2 = rocOctave(vMondeR*10.15 + 17.1, 10.15, 0.57, rPixel, rPente, rPerdu);
  // humidité : valeur du sommet découpée par le relief et par de fins filets qui descendent
  float rHumide = 0.0, rMouille = 0.0, rFilet = 0.0;
  if (vHum > 0.02) {
    float fil = gn3(vec3(vMondeR.x*11.0, vMondeR.y*0.9, vMondeR.z*11.0));
    float hv = vHum + (n1 - 0.5)*0.3 + (n2 - 0.5)*0.14 + (fil - 0.5)*0.3;
    rHumide = smoothstep(0.18, 0.34, hv);
    rMouille = smoothstep(0.3, 0.5, hv);
    rFilet = smoothstep(0.5, 0.75, hv + (fil - 0.5)*0.4);
  }
  // la pellicule d'eau comble le relief le plus fin
  float n3 = rocOctave(vMondeR*20.6 + 51.8, 20.6, 0.71*mix(1.0, 0.85, rMouille), rPixel, rPente, rPerdu);
  float n4 = rocOctave(vMondeR*41.8 + 122.3, 41.8, 0.71*mix(1.0, 0.7, rMouille), rPixel, rPente, rPerdu);
  float n5 = rocOctave(vMondeR*84.9 + 265.4, 84.9, 0.42*mix(1.0, 0.55, rMouille), rPixel, rPente, rPerdu);
  float n6 = rocOctave(vMondeR*172.3 + 555.9, 172.3, 0.42*mix(1.0, 0.5, rMouille), rPixel, rPente, rPerdu);
  float gr = (0.5*n2 + 0.25*n3 + 0.125*n4 + 0.0625*n5) / 0.9375;
  diffuseColor.rgb *= mix(0.8, 1.15, gr) * mix(0.94, 1.06, n6);
  // fines veines et éclats plus pâles (quartz, poussière dans les fissures)
  float ve = smoothstep(0.035, 0.0, abs(gfbm(vMondeR*vec3(2.2,3.1,2.6)) - 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.7 + 0.01, ve*0.45);
  diffuseColor.rgb *= mix(1.0, 0.55, rHumide);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  {
    float sec = clamp(0.95 - smoothstep(0.55, 0.8, gr)*0.25, 0.45, 1.0);
    float r = mix(sec, mix(0.36, 0.22, rFilet), rMouille);
    // relief plus fin que le pixel : il élargit le reflet
    // (moins sous l'eau : de loin, une paroi mouillée garde ses éclats de lumière)
    roughnessFactor = min(1.0, sqrt(sqrt(r*r*r*r + min(0.6*rPerdu, mix(0.18, 0.03, rMouille)))));
  }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    // relief fin du roc (fissures, petites écailles) : la pente du bruit, ramenée dans le plan de la paroi
    vec3 pv = mat3(viewMatrix) * rPente;
    normal = normalize(normal - (pv - normal * dot(pv, normal)));
  }`);
  };
  m.customProgramCacheKey = () => 'roc_galerie_69';
  return m;
}

// ---------- humidité des parois ----------
// (v69) Humidité de la paroi au point (x, y, z), 0 sèche … 1 ruisselante (photos de terrain : le roc mouillé est sombre
// et luit sous les lampes, le roc sec est mat et poussiéreux). Des venues d'eau sortent des fissures à une certaine
// hauteur et coulent en s'élargissant vers le bas ; des tronçons de galerie suintent, d'autres restent secs ; quelques
// plaques humides à la voûte ; autour du trou en cours (forage : { x }), les parois sont arrosées à hauteur d'homme ;
// le pied de paroi est mouillé partout (eau de forage au sol).
export function humiditeParoi(x, y, z, forage = null) {
  const cote = z < 0 ? 0 : 40;
  const troncon = ss(-0.08, 0.2, fbm(x * 0.17 + cote, 0.5, 3.3, 2));
  const filets = fbm(x * 2.6 + cote, y * 0.2, z * 0.3, 3);
  const depart = 2.0 + 2.6 * (0.5 + 0.5 * bruit(x * 0.9 + cote, 3.1, 1.7));
  const coulee = ss(0.0, 0.2, filets + 0.16 * (1 - y / 3.5)) * (1 - ss(depart - 0.2, depart + 0.2, y));
  const voute = y > 3.4 ? 0.85 * ss(3.4, 3.9, y) * ss(0.1, 0.32, fbm(x * 0.8 + cote, y * 0.8, z * 0.8, 3)) : 0;
  let h = troncon * Math.max(coulee, voute);
  if (forage) {
    const d = (x - forage.x) / 3.4;
    h = Math.max(h, Math.exp(-d * d) * (1 - ss(1.5, 3.1, y)) * (0.8 + 0.3 * fbm(x * 1.3, y * 1.3, z * 1.3, 3)));
  }
  return Math.min(1, Math.max(h, 1 - ss(0.05, 0.55 + 0.25 * fbm(x * 0.9, 0, z, 2), y)));
}

// ---------- aides du treillis (v72) ----------
/**
 * Minimum de D (nx anneaux × ns points du profil) sur une fenêtre carrée de rayon R, pour les points j0 à j0 + mj - 1 du
 * profil ; les bords sont répétés. Pris le long de la galerie, puis le long du profil : les mêmes valeurs que les
 * (2R + 1)² lectures par point d'avant, pour 2 × (2R + 1) lectures.
 */
export function minimumCarre(D, nx, ns, j0, mj, R) {
  const long = new Float32Array(nx * ns), T = new Float32Array(nx * mj);
  for (let i = 0; i < nx; i++) for (let jj = 0; jj < ns; jj++) {
    let m = 9; for (let a = -R; a <= R; a++) { const ii = Math.min(nx - 1, Math.max(0, i + a)); m = Math.min(m, D[ii * ns + jj]); }
    long[i * ns + jj] = m;
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < mj; j++) {
    let m = 9; for (let b = -R; b <= R; b++) { const jj = Math.min(ns - 1, Math.max(0, j0 + j + b)); m = Math.min(m, long[i * ns + jj]); }
    T[i * mj + j] = m;
  }
  return T;
}
/**
 * Serrage du treillis par les boulons : rend la fonction (i, j) → poids du boulon le plus proche du point (anneau i,
 * rang j au-dessus de j0 sur le profil), nul à plus de 60 cm. Les boulons sont rangés par anneau : chaque point ne
 * regarde que ceux des anneaux à moins de 60 cm, au lieu de les écarter un par un (292 essais par point). Mêmes boulons
 * retenus, même poids ; un boulon sans anneau valide est regardé à chaque point, comme avant.
 */
export function serrageBoulons(boulons, nx, dx, pas, j0) {
  const parAnneau = Array.from({ length: nx }, () => []), ailleurs = [], portee = dx > 0 ? Math.ceil(0.6 / dx) + 1 : Infinity;
  for (const b of boulons) (Number.isInteger(b.i) && b.i >= 0 && b.i < nx ? parAnneau[b.i] : ailleurs).push(b);
  const pese = (b, i, j, w) => {
    const ddx = (b.i - i) * dx, dds = (b.j - j0 - j) * pas; if (Math.abs(ddx) > 0.6 || Math.abs(dds) > 0.6) return w;
    return Math.max(w, Math.exp(-(ddx * ddx + dds * dds) / (0.2 * 0.2)));
  };
  return (i, j) => {
    let w = 0;
    for (let ia = Math.max(0, i - portee), ib = Math.min(nx - 1, i + portee); ia <= ib; ia++) { const l = parAnneau[ia]; for (let q = 0; q < l.length; q++) w = pese(l[q], i, j, w); }
    for (let q = 0; q < ailleurs.length; q++) w = pese(ailleurs[q], i, j, w);
    return w;
  };
}

// ---------- construction ----------
// ancres : boîtes (THREE.Box3, monde) des objets accrochés à une paroi ; la paroi y est plate (treillis plaqué à W).
// forage : { x } du trou en cours (les parois y sont arrosées entre les tiges).
// (v77) En deux temps. calculeGalerie fait tout le calcul et rend des tableaux typés, sans objet three : c'est ce que la
// réserve des calculs garde d'une visite à l'autre (js/calculs-gardes.js, js/reserve.js). monteGalerie en fait les
// maillages. Les opérations et leur ordre sont ceux d'avant : la galerie est la même, octet pour octet
// (essais/galerie-reserve.test.mjs). Tout ce dont le calcul dépend est dit par entreesGalerie.
export function construitGalerie(opts) { return monteGalerie(calculeGalerie(opts)); }

/**
 * Les entrées de calculeGalerie, pour la clé de la réserve : le pas, le forage et les boîtes des objets accrochés. La
 * paroi ne dépend pas de l'ordre des boîtes (elle prend la plus proche) : elles sont rangées, pour que la clé n'en
 * dépende pas non plus (l'ordre des objets de la scène suit celui de l'arrivée des fichiers).
 */
export function entreesGalerie({ pas = 0.07, ancres = [], forage = null } = {}) {
  const b = ancres.map(a => [a.min.x, a.min.y, a.min.z, a.max.x, a.max.y, a.max.z]);
  b.sort((p, q) => { for (let k = 0; k < 6; k++) if (p[k] !== q[k]) return p[k] < q[k] ? -1 : 1; return 0; });
  return [pas, forage ? forage.x : null, b.length, new Float64Array(b.flat())];
}

// géométrie → tableaux (noms, tableaux, tailles et versions des attributs, dans l'ordre), et retour
const donneesGeo = g => ({ a: Object.keys(g.attributes).map(n => { const a = g.attributes[n]; return [n, a.array, a.itemSize, a.normalized, a.version]; }), i: [g.index.array, g.index.version] });
function geoDe(d) {
  const g = new THREE.BufferGeometry();
  for (const [nom, tableau, taille, normalise, version] of d.a) { const a = new THREE.BufferAttribute(tableau, taille, normalise); a.version = version; g.setAttribute(nom, a); }
  const i = d.i[0] instanceof Uint32Array ? new THREE.Uint32BufferAttribute(d.i[0], 1) : new THREE.Uint16BufferAttribute(d.i[0], 1);
  i.version = d.i[1]; g.setIndex(i);
  return g;
}
const FORME_ROC = [['position', Float32Array, 3, false], ['uv', Float32Array, 2, false], ['normal', Float32Array, 3, false], ['color', Float32Array, 3, false], ['aHum', Uint8Array, 1, true]];
const FORME_TREILLIS = [['position', Float32Array, 3, false], ['uv', Float32Array, 2, false], ['color', Float32Array, 3, false], ['normal', Float32Array, 3, false]];
/** Un résultat de calculeGalerie relu de la réserve a-t-il bien la forme attendue ? (sinon on recalcule) */
export function galerieValide(d) {
  const geo = (g, forme) => {
    if (!g || !Array.isArray(g.a) || g.a.length !== forme.length || !Array.isArray(g.i) || g.i.length !== 2) return false;
    const n = g.a[0]?.[1]?.length / 3;
    if (!(n > 0) || !Number.isInteger(n)) return false;
    for (let k = 0; k < forme.length; k++) {
      const x = g.a[k], f = forme[k];
      if (!Array.isArray(x) || x.length !== 5 || x[0] !== f[0] || !(x[1] instanceof f[1]) || x[1].constructor !== f[1] || x[2] !== f[2] || x[3] !== f[3] || x[1].length !== n * f[2] || !Number.isInteger(x[4])) return false;
    }
    const idx = g.i[0];
    if (!(idx instanceof Uint16Array || idx instanceof Uint32Array) || !idx.length || idx.length % 3 || !Number.isInteger(g.i[1])) return false;
    for (let q = 0; q < idx.length; q++) if (idx[q] >= n) return false;
    return true;
  };
  return !!d && d.v === 1 && Number.isInteger(d.nb) && d.nb >= 0 && geo(d.roc, FORME_ROC) && geo(d.treillis, FORME_TREILLIS)
    && d.matrices instanceof Float32Array && d.matrices.length === d.nb * 16
    && (d.nb ? d.couleurs instanceof Float32Array && d.couleurs.length === d.nb * 3 : d.couleurs === null);
}

/** Le calcul de la galerie : { v, nb, roc, treillis, matrices, couleurs } (voir monteGalerie). */
export function calculeGalerie({ pas = 0.07, ancres = [], forage = null } = {}) {
  const { W, x0, x1 } = PROFIL;
  const humidite = (x, y, z) => humiditeParoi(x, y, z, forage);
  const P = profil(pas), ns = P.length, nx = Math.round((x1 - x0) / pas) + 1, dx = (x1 - x0) / (nx - 1);
  const X = i => x0 + i * dx;
  const ancre = (x, y, z) => {   // 0..1 : proximité d'un objet accroché du même côté
    let w = 0;
    for (const b of ancres) {
      if (Math.sign(b.min.z + b.max.z) !== Math.sign(z) || Math.abs(z) < 2.2) continue;
      const ex = Math.max(b.min.x - x, 0, x - b.max.x), ey = Math.max(b.min.y - y, 0, y - b.max.y);
      w = Math.max(w, 1 - ss(0.08, 0.45, Math.hypot(ex, ey)));
    }
    return w;
  };

  // --- champ de hors-profil D (m, vers le roc) ---
  const D = new Float32Array(nx * ns), ID = new Float32Array(nx * ns), A = new Float32Array(nx * ns);
  for (let i = 0; i < nx; i++) {
    const x = X(i);
    for (let j = 0; j < ns; j++) {
      const { z, y } = P[j];
      let d = 0.11 + 0.15 * fbm(x * 0.33, y * 0.33, z * 0.33, 3);
      const [f1, id] = facettes(x / 0.95, y / 0.95, z / 0.95);
      const [f2] = facettes(x / 0.38, y / 0.38, z / 0.38, 11);
      const [f0] = facettes(x / 2.1, y / 2.1, z / 2.1, 23);
      d += 0.1 * f0 + 0.11 * f1 + 0.045 * f2 + 0.01 * fbm(x * 6, y * 6, z * 6, 2);
      // demi-canons de la volée (traces verticales des trous du contour, tous les ~0,8 m) visibles par endroits
      const bc = Math.abs(fr(x / 0.82 + 0.3 * fbm(y * 0.4, 1, z * 0.4, 2)) - 0.5);
      d -= 0.018 * ss(0.12, 0, bc) * ss(0.2, 0.5, fbm(x * 0.2, y * 0.5, z * 0.2, 2));
      const toit = y > PROFIL.Yepaule + 0.2;
      const lo = toit ? -0.1 : y > 1.9 ? -0.1 : y > 0.5 ? 0.0 : -0.04, hi = toit ? 0.5 : 0.34;
      d = smax(smin(d, hi, 0.06), lo, 0.04);
      // pied de paroi : roc concassé tombé (bourrelet vers la galerie, peu profond)
      const pied = 1 - ss(0.05, 0.55, y);
      if (pied > 0) d = d * (1 - pied) + pied * (-0.04 - 0.05 * Math.max(0, fbm(x * 2.2, y * 3, z, 3)) + 0.025 * f2);
      const a = ancre(x, y, z); A[i * ns + j] = a;
      if (a > 0) d = d * (1 - a) + a * 0.16;
      D[i * ns + j] = d; ID[i * ns + j] = id;
    }
  }

  // --- maillage du roc ---
  const pos = new Float32Array(nx * ns * 3), uv = new Float32Array(nx * ns * 2);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ns; j++) {
    const k = i * ns + j, p = P[j], d = D[k];
    pos[k * 3] = X(i); pos[k * 3 + 1] = p.y + p.ny * d; pos[k * 3 + 2] = p.z + p.nz * d;
    uv[k * 2] = X(i); uv[k * 2 + 1] = p.s;
  }
  const idx = [];
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ns - 1; j++) {
    const a = i * ns + j, b = a + ns, c = a + 1, e = b + 1;
    idx.push(a, c, b, c, e, b);
  }
  const roc = new THREE.BufferGeometry();
  roc.setAttribute('position', new THREE.BufferAttribute(pos, 3)); roc.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  roc.setIndex(idx); roc.computeVertexNormals();
  // normales vers la galerie (clef de voûte : normale vers le bas)
  if (roc.attributes.normal.getY(Math.floor(ns / 2)) > 0) { roc.index.array.reverse(); roc.computeVertexNormals(); }
  // couleurs (linéaires) : gris foncé, blocs de teinte un peu différente, dessus poussiéreux, bas mouillé et boueux
  const N = roc.attributes.normal, col = new Float32Array(nx * ns * 3), hum = new Uint8Array(nx * ns);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ns; j++) {
    const k = i * ns + j, x = X(i), y = pos[k * 3 + 1], z = pos[k * 3 + 2], id = ID[k];
    let v = 0.085 * (0.8 + 0.45 * fbm(x * 1.1, y * 1.1, z * 1.1, 3)) * (0.82 + 0.36 * id);
    let r = v * (0.98 + 0.06 * id), g = v, b = v * (1.04 - 0.06 * id);
    // taches de rouille / oxydation (rares)
    const ox = ss(0.45, 0.7, fbm(x * 0.5 + 3, y * 0.7, z * 0.5, 3)) * 0.6;
    r = r * (1 - ox) + ox * v * 1.45; g = g * (1 - ox) + ox * v * 1.08; b = b * (1 - ox) + ox * v * 0.75;
    // poussière sur les faces tournées vers le haut (côté galerie : normale.y < 0 = face au-dessus du vide ; > 0 = rebord)
    const pous = ss(0.3, 0.8, N.getY(k)) * 0.55;   // rebord tourné vers le haut
    r += (0.095 - r) * pous; g += (0.095 - g) * pous; b += (0.093 - b) * pous;
    // bas de paroi : boue grise projetée et humidité
    const bas = 1 - ss(0.1, 1.1 + 0.4 * fbm(x * 0.8, 0, z, 2), y);
    r += (0.075 - r) * bas * 0.7; g += (0.075 - g) * bas * 0.7; b += (0.074 - b) * bas * 0.7;
    // (v69) l'assombrissement du roc mouillé n'est plus cuit ici : le matériau le fait là où la paroi est humide (aHum)
    col[k * 3] = r; col[k * 3 + 1] = g; col[k * 3 + 2] = b;
    hum[k] = Math.round(255 * humidite(x, y, z));
  }
  roc.setAttribute('color', new THREE.BufferAttribute(col, 3));
  roc.setAttribute('aHum', new THREE.BufferAttribute(hum, 1, true));

  // fonds de galerie (fronts) aux deux bouts : disque bosselé raccordé au premier / dernier anneau
  const fonds = [];
  for (const [i, sens] of [[0, -1], [nx - 1, 1]]) {
    const nr = 16, cy = PROFIL.Ybas, cz = 0, fp = [], fi = [];   // centre au bas : le profil ouvert (sol) est entièrement couvert
    for (let r = 0; r <= nr; r++) for (let j = 0; j < ns; j++) {
      const t = 1 - r / nr, k = i * ns + j;
      const by = pos[k * 3 + 1], bz = pos[k * 3 + 2];
      const y = cy + (by - cy) * t, z = cz + (bz - cz) * t;
      const [f] = facettes(y / 0.7, z / 0.7, sens * 3.3, 5);
      const creux = (1 - t) ** 0.5 * (0.25 + 0.1 * f + 0.05 * fbm(y * 3, z * 3, sens, 2));
      fp.push(X(i) + sens * creux * (r === 0 ? 0 : 1), y, z);
    }
    for (let r = 0; r < nr; r++) for (let j = 0; j < ns - 1; j++) {
      const a = r * ns + j, b = a + ns, c = a + 1, e = b + 1;
      if (sens < 0) fi.push(a, b, c, c, b, e); else fi.push(a, c, b, c, e, b);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); g.setIndex(fi); g.computeVertexNormals();
    if (g.attributes.normal.getX(nr * ns + Math.floor(ns / 2)) * sens > 0) { g.index.array.reverse(); g.computeVertexNormals(); }   // normale vers la galerie
    const c = new Float32Array(fp.length); for (let q = 0; q < c.length; q += 3) { const v = 0.055 * (0.8 + 0.4 * fbm(fp[q] * 1.3, fp[q + 1] * 1.3, fp[q + 2] * 1.3, 3)); c[q] = v; c[q + 1] = v; c[q + 2] = v * 1.02; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(fp.length / 3 * 2), 2));
    const hf = new Uint8Array(fp.length / 3); for (let q = 0; q < hf.length; q++) hf[q] = Math.round(255 * humidite(fp[q * 3], fp[q * 3 + 1], fp[q * 3 + 2]));
    g.setAttribute('aHum', new THREE.BufferAttribute(hf, 1, true));
    fonds.push(g);
  }
  const rocGeo = mergeGeometries([roc, ...fonds]);
  // (v68) triangles rangés par voisinage plutôt qu'anneau par anneau : pointer un objet n'essaie plus que les triangles
  // des paquets de roc que le rayon traverse (pointage.js) ; mêmes triangles, seul leur ordre change
  rangeTriangles(rocGeo);

  // --- boulons d'ancrage : rangées sur le profil, quinconce le long de la galerie ---
  const jTreillisBas = P.findIndex(p => p.y >= 1.2), jTreillisHaut = ns - 1 - [...P].reverse().findIndex(p => p.y >= 1.2);
  const boulons = [];
  const sRangees = [];
  { const s0 = P[jTreillisBas].s + 0.35, s1 = P[jTreillisHaut].s - 0.35, n = Math.round((s1 - s0) / 1.15); for (let r = 0; r <= n; r++) sRangees.push(s0 + (s1 - s0) * r / n); }
  sRangees.forEach((s, r) => {
    for (let x = x0 + 0.5 + (r % 2) * 0.6; x < x1 - 0.3; x += 1.2) {
      const xb = x + (h3(x, r, 1) - 0.5) * 0.22, sb = s + (h3(x, r, 2) - 0.5) * 0.2;
      const i = Math.round((xb - x0) / dx), j = Math.round(sb / pas);
      if (i < 1 || i >= nx - 1 || j < 1 || j >= ns - 1) continue;
      if (A[i * ns + j] > 0.3) continue;   // pas de plaque derrière un objet accroché
      boulons.push({ i, j });
    }
  });

  // --- treillis : enveloppe lissée du roc (posé sur les bosses, bombé au-dessus des creux), plaqué aux boulons ---
  const j0 = jTreillisBas, j1 = jTreillisHaut, mj = j1 - j0 + 1;
  const T = minimumCarre(D, nx, ns, j0, mj, 4);   // minimum glissant (rayon 4 mailles)
  { // puis double flou de boîte
    const R = 4, tmp = new Float32Array(nx * mj);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < nx; i++) for (let j = 0; j < mj; j++) { let s = 0, n = 0; for (let a = -R; a <= R; a++) { const ii = i + a; if (ii < 0 || ii >= nx) continue; s += T[ii * mj + j]; n++; } tmp[i * mj + j] = s / n; }
      for (let i = 0; i < nx; i++) for (let j = 0; j < mj; j++) { let s = 0, n = 0; for (let b = -R; b <= R; b++) { const jj = j + b; if (jj < 0 || jj >= mj) continue; s += tmp[i * mj + jj]; n++; } T[i * mj + j] = s / n; }
    }
  }
  const serrage = serrageBoulons(boulons, nx, dx, pas, j0);
  for (let i = 0; i < nx; i++) for (let j = 0; j < mj; j++) {
    const k = i * ns + j0 + j, x = X(i), s = P[j0 + j].s;
    let t = T[i * mj + j] - 0.035;   // le treillis lâche pend un peu en avant du roc
    const w = serrage(i, j);
    t = t + (D[k] - 0.02 - t) * w;
    if (A[k] > 0) t = t + (0.0 - t) * A[k];      // derrière un objet accroché : treillis plaqué à la paroi nominale
    t = Math.min(t, D[k] - 0.018);
    // bord bas du treillis : légèrement retroussé vers la galerie
    t -= 0.04 * (1 - ss(0, 0.25, s - P[j0].s)) * (0.5 + 0.5 * h3(Math.floor(x / 1.5), 2, 3));
    T[i * mj + j] = t;
  }
  // feuilles de 1,6 m de large posées tous les 1,5 m (recouvrement d'une maille) ; feuilles impaires par-dessus
  const feuilles = [], LARG = 1.6, PASF = 1.5, sousX = 2;
  for (let f = 0, xa = x0 + 0.05; xa < x1 - 0.1; f++, xa += PASF) {
    const xb = Math.min(xa + LARG, x1 - 0.05), ia = Math.ceil((xa - x0) / dx), ib = Math.floor((xb - x0) / dx);
    const cols = []; for (let i = ia; i <= ib; i += sousX) cols.push(i); if (cols[cols.length - 1] !== ib) cols.push(ib);
    const lignes = []; for (let j = 0; j < mj; j += 2) lignes.push(j); if (lignes[lignes.length - 1] !== mj - 1) lignes.push(mj - 1);
    const dessus = f % 2 ? -0.012 : 0, phU = h3(f, 1, 1) * 0.4, phV = h3(f, 2, 2) * 0.4;
    const fp = [], fu = [], fc = [], fi = [];
    for (const i of cols) for (const j of lignes) {
      const p = P[j0 + j], t = T[i * mj + j] + dessus;
      fp.push(X(i), p.y + p.ny * t, p.z + p.nz * t);
      fu.push((X(i) - xa + phU) / 0.4, (p.s + phV) / 0.4);
      // galvanisé terni, rouille par plaques et coulures
      const x = X(i), rr = ss(0.5, 0.85, fbm(x * 0.9 + f, p.y * 1.4, p.z * 0.9, 3));
      const pous = 0.75 + 0.25 * fbm(x * 3, p.y * 3, p.z * 3, 2);
      fc.push(pous * (1 - rr) + rr * 0.55, pous * (1 - rr) + rr * 0.33, pous * (1 - rr) + rr * 0.2);
    }
    const nl = lignes.length;
    for (let a = 0; a < cols.length - 1; a++) for (let b = 0; b < nl - 1; b++) { const q = a * nl + b; fi.push(q, q + 1, q + nl, q + 1, q + nl + 1, q + nl); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(fu, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3)); g.setIndex(fi); g.computeVertexNormals();
    feuilles.push(g);
  }
  const treillisGeo = mergeGeometries(feuilles);

  // --- boulons : place de chaque plaque (l'écrou, la rondelle et le bout de tige sont posés pareil) et sa teinte ---
  const matrices = new Float32Array(boulons.length * 16), couleurs = boulons.length ? new Float32Array(boulons.length * 3).fill(1) : null;
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), pp = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), cc = new THREE.Color();
  boulons.forEach((b, n) => {
    const p = P[b.j], t = T[b.i * mj + b.j - j0];
    // normale : moyenne locale des normales du roc (vers la galerie), légèrement de travers
    nrm.set(0, 0, 0); for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { const k = Math.min(nx - 1, Math.max(0, b.i + a)) * ns + Math.min(ns - 1, Math.max(0, b.j + c)); nrm.x += N.getX(k); nrm.y += N.getY(k); nrm.z += N.getZ(k); }
    nrm.normalize().lerp(new THREE.Vector3(0, -p.ny, -p.nz), 0.4).normalize();
    nrm.x += (h3(n, 1, 9) - 0.5) * 0.15; nrm.y += (h3(n, 2, 9) - 0.5) * 0.15; nrm.normalize();
    q.setFromUnitVectors(up, nrm); q2.setFromAxisAngle(up, h3(n, 3, 9) * Math.PI / 2); q.multiply(q2);
    pp.set(X(b.i), p.y + p.ny * (t - 0.003), p.z + p.nz * (t - 0.003));
    mtx.compose(pp, q, one); mtx.toArray(matrices, n * 16);
    const ru = h3(n, 4, 9); cc.setRGB(1, 1, 1); if (ru > 0.6) cc.setRGB(0.85, 0.62, 0.45); else if (ru < 0.25) cc.setRGB(0.7, 0.7, 0.7);
    cc.toArray(couleurs, n * 3);
  });
  libereMemoires();   // (v72) la mémoire des hachages n'a servi qu'à la construction
  return { v: 1, nb: boulons.length, roc: donneesGeo(rocGeo), treillis: donneesGeo(treillisGeo), matrices, couleurs };
}

/**
 * Les maillages de la galerie d'après le résultat de calculeGalerie (calculé à l'instant ou relu de la réserve) :
 * { groupe, roc, treillis, plaques, ecrous, nbBoulons }. Les tableaux du résultat deviennent ceux des maillages.
 */
export function monteGalerie(d) {
  const rocGeo = geoDe(d.roc), treillisGeo = geoDe(d.treillis);
  // --- plaques carrées 15 cm bombées + écrou, rondelle et bout de tige ---
  const plaque = new THREE.BoxGeometry(0.15, 0.006, 0.15, 6, 1, 6);
  { const p = plaque.attributes.position; for (let q = 0; q < p.count; q++) { const x = p.getX(q) / 0.075, z = p.getZ(q) / 0.075, r2 = Math.min(1, (x * x + z * z) / 1.6); p.setY(q, p.getY(q) + 0.013 * (1 - r2) ** 1.5); } plaque.computeVertexNormals(); }
  const rondelle = new THREE.CylinderGeometry(0.024, 0.024, 0.004, 14).translate(0, 0.018, 0);
  const ecrou = new THREE.CylinderGeometry(0.019, 0.019, 0.022, 6).translate(0, 0.031, 0);
  const tige = new THREE.CylinderGeometry(0.0095, 0.0095, 0.05, 10).translate(0, 0.045, 0);
  const quincaillerie = mergeGeometries([rondelle, ecrou, tige]);
  const matPlaque = new THREE.MeshStandardMaterial({ color: 0x7d8083, metalness: 0.55, roughness: 0.6, name: 'Plaque_Boulon_Galv' });
  const matEcrou = new THREE.MeshStandardMaterial({ color: 0x4a4a48, metalness: 0.7, roughness: 0.5, name: 'Ecrou_Boulon' });
  const iPl = new THREE.InstancedMesh(plaque, matPlaque, d.nb), iEc = new THREE.InstancedMesh(quincaillerie, matEcrou, d.nb);
  iPl.instanceMatrix.array.set(d.matrices); iEc.instanceMatrix.array.set(d.matrices);
  if (d.couleurs) iPl.instanceColor = new THREE.InstancedBufferAttribute(d.couleurs, 3);
  iPl.name = 'Galerie_Plaques'; iEc.name = 'Galerie_Ecrous';

  const matRoc = materiauRoc();
  const matTreillis = new THREE.MeshStandardMaterial({
    map: texturesTreillis(), vertexColors: true, transparent: false, alphaTest: 0.35, alphaToCoverage: true,
    metalness: 0.5, roughness: 0.55, side: THREE.DoubleSide, name: 'Treillis_Genere', envMapIntensity: 0.6,
  });
  const mRoc = new THREE.Mesh(rocGeo, matRoc); mRoc.name = 'Galerie_Roc'; mRoc.receiveShadow = true; mRoc.castShadow = false;
  const mTr = new THREE.Mesh(treillisGeo, matTreillis); mTr.name = 'Galerie_Treillis'; mTr.receiveShadow = true; mTr.castShadow = false;
  for (const o of [iPl, iEc]) { o.receiveShadow = true; o.castShadow = false; o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
  if (iPl.instanceColor) iPl.instanceColor.needsUpdate = true;
  const groupe = new THREE.Group(); groupe.name = 'Galerie_Generee';
  groupe.add(mRoc, mTr, iPl, iEc);
  return { groupe, roc: mRoc, treillis: mTr, plaques: iPl, ecrous: iEc, nbBoulons: d.nb };
}
