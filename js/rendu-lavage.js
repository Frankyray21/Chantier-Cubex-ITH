// rendu-lavage.js — affichage three.js de la simulation de lavage (lavage.js) : cuttings, eau, jet de la lance.
// THREE est passé en paramètre : le module sert tel quel au jeu du chantier Cubex et au simulateur DU.
//
//   const couche = new CoucheLavage(THREE, sim, renderer, { textures });   scene.add(couche.groupe);
//   à chaque image : sim.avance(dt); couche.maj(temps);
//
// Deux textures flottantes suivent la simulation : tEtat (cuttings, eau, mouillé, charge) et tFond (sol dur, vitesse).
// Les maillages sont de simples grilles : la hauteur est lue dans les textures par le vertex shader et la normale
// calculée par pixel, donc aucune géométrie n'est refaite sur le processeur.

const GLSL_COMMUN = /* glsl */`
uniform sampler2D tEtat, tFond, tSurf;
uniform vec4 uZone;      // x0, z0, 1/largeur, 1/profondeur
uniform vec2 uTexel;     // 1/nx, 1/nz
uniform float uPas;      // côté d'une case (m)
uniform float uDecal;
vec2 uvZone(vec3 pm) { return (pm.xz - uZone.xy) * uZone.zw; }
float hSol(vec2 uv) { return texture2D(tFond, uv).r + texture2D(tEtat, uv).r; }
`;

// Lecture lissée (B-spline cubique, 4 lectures bilinéaires) : les contours de la nappe ne suivent plus les cases.
const GLSL_BICUB = /* glsl */`
vec4 lvBicub(sampler2D t, vec2 uv) {
  vec2 st = uv / uTexel - 0.5, i = floor(st), f = st - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, p0 = (i + w1 / g0 - 0.5) * uTexel, p1 = (i + w3 / g1 + 1.5) * uTexel;
  return g0.y * (g0.x * texture2D(t, p0) + g1.x * texture2D(t, vec2(p1.x, p0.y))) + g1.y * (g0.x * texture2D(t, vec2(p0.x, p1.y)) + g1.x * texture2D(t, p1));
}
`;

// tirage reproductible (mulberry32)
// Charge visible que donnent les fines en suspension (indice 1 de la simulation) : eau grise laiteuse, presque opaque
// sur quelques millimètres. L'eau qui a fini de laver une surface ne garde que la charge de fond (uAbsorbe.z).
const TROUBLE_FINES = 0.2;

const tirage = graine => { let g = graine | 0; return () => { g = (g + 0x6D2B79F5) | 0; let t = Math.imul(g ^ (g >>> 15), g | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/**
 * Bruits de l'eau, dans une texture qui se répète sans couture : r, g = pentes de petites rides (somme de sinusoïdes) ;
 * b = bulles d'écume (amas ronds, deux tailles) ; a = bruit doux (traînées d'eau trouble).
 */
export function textureOndes(THREE, n = 256, graine = 20261204) {
  const d = new Uint8Array(n * n * 4), alea = tirage(graine), T = 6.283185307;
  const ondes = [];
  for (let i = 0; i < 34; i++) { const a = alea() * T, k = 4 + 20 * Math.pow(alea(), 1.25); ondes.push([Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), alea() * T, 1 / Math.pow(k, 1.15)]); }
  const px = new Float32Array(n * n), pz = new Float32Array(n * n); let max = 1e-9;
  const cu = new Float32Array(n * 64), su = new Float32Array(n * 64);   // cos et sin de (k · u) pour k de -32 à 31
  for (let i = 0; i < n; i++) for (let k = -32; k < 32; k++) { cu[i * 64 + k + 32] = Math.cos(k * i / n * T); su[i * 64 + k + 32] = Math.sin(k * i / n * T); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let sx = 0, sz = 0;
    for (const [kx, kz, ph, am] of ondes) {   // cos(kx u + kz v + ph), développé pour ne pas rappeler Math.cos
      const a = i * 64 + kx + 32, b = j * 64 + kz + 32, c = (cu[a] * cu[b] - su[a] * su[b]) * Math.cos(ph) - (su[a] * cu[b] + cu[a] * su[b]) * Math.sin(ph);
      sx += c * am * kx; sz += c * am * kz;
    }
    px[j * n + i] = sx; pz[j * n + i] = sz; if (Math.abs(sx) > max) max = Math.abs(sx); if (Math.abs(sz) > max) max = Math.abs(sz);
  }
  // bulles : amas ronds autour de points semés au hasard (la tuile se répète), de tailles inégales
  const bulles = nc => { const pts = new Float32Array(nc * nc * 3); for (let k = 0; k < pts.length; k++) pts[k] = alea(); const r = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i / n * nc, y = j / n * nc, cx = Math.floor(x), cy = Math.floor(y); let m = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const qx = ((cx + a) % nc + nc) % nc, qy = ((cy + b) % nc + nc) % nc, q = (qy * nc + qx) * 3, ex = cx + a + pts[q] - x, ey = cy + b + pts[q + 1] - y, ray = 0.3 + 0.45 * pts[q + 2], v = 1 - Math.sqrt(ex * ex + ey * ey) / ray; if (v > m) m = v; }
      r[j * n + i] = m; }
    return r; };
  const b1 = bulles(13), b2 = bulles(31);
  // bruit doux : valeurs au hasard sur des grilles de 4, 8, 16 et 32 mailles par tuile
  const grilles = [4, 8, 16, 32].map(m => { const g = new Float32Array(m * m); for (let k = 0; k < g.length; k++) g[k] = alea(); return [m, g]; });
  const doux = (i, j) => { let s = 0, am = 0.5;
    for (const [m, g] of grilles) { const x = i / n * m, y = j / n * m, ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const A = g[(iy % m) * m + ix % m], B = g[(iy % m) * m + (ix + 1) % m], C = g[((iy + 1) % m) * m + ix % m], D = g[((iy + 1) % m) * m + (ix + 1) % m];
      s += am * (A + (B - A) * fx + (C - A) * fy + (A - B - C + D) * fx * fy); am *= 0.5; }
    return s / 0.9375; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, q = k * 4;
    d[q] = Math.round(127.5 + 127 * px[k] / max); d[q + 1] = Math.round(127.5 + 127 * pz[k] / max);
    d[q + 2] = Math.round(255 * Math.min(1, Math.max(b1[k], 0.85 * b2[k]))); d[q + 3] = Math.round(255 * doux(i, j)); }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** Codage du relief fin du sol (texture lue par l'eau) : r = hauteur de -2,5 à +2,5 cm ; g, b = pentes en x et en z, de -4 à +4. */
export const MICRO = { h0: -0.025, etendue: 0.05, pente: 8 };

/**
 * Relief fin du sol par défaut, quand le sol n'en donne pas (bac à sable, sol texturé) : grain de quelques millimètres
 * et éclats plats épars, dans une texture qui se répète (cote : mètres par tuile).
 */
export function textureMicro(THREE, n = 512, cote = 1.6, graine = 77) {
  const alea = tirage(graine), H = new Float32Array(n * n);
  const grilles = [6, 13, 27, 55].map(m => { const g = new Float32Array(m * m); for (let k = 0; k < g.length; k++) g[k] = alea(); return [m, g]; });
  const nc = 22, pts = new Float32Array(nc * nc * 3); for (let k = 0; k < pts.length; k++) pts[k] = alea();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let s = 0, am = 0.5;
    for (const [m, g] of grilles) { const x = i / n * m, y = j / n * m, ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const A = g[(iy % m) * m + ix % m], B = g[(iy % m) * m + (ix + 1) % m], C = g[((iy + 1) % m) * m + ix % m], D = g[((iy + 1) % m) * m + (ix + 1) % m];
      s += am * (A + (B - A) * fx + (C - A) * fy + (A - B - C + D) * fx * fy); am *= 0.5; }
    // éclats : une cellule sur trois porte un éclat plat de 6 à 14 mm, au bord biseauté
    const x = i / n * nc, y = j / n * nc, cx = Math.floor(x), cy = Math.floor(y); let d1 = 9, d2 = 9, id = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const qx = ((cx + a) % nc + nc) % nc, qy = ((cy + b) % nc + nc) % nc, q = (qy * nc + qx) * 3, ex = cx + a + pts[q] - x, ey = cy + b + pts[q + 1] - y, e = ex * ex + ey * ey; if (e < d1) { d2 = d1; d1 = e; id = pts[q + 2]; } else if (e < d2) d2 = e; }
    const biseau = Math.min(1, (Math.sqrt(d2) - Math.sqrt(d1)) / 0.2);
    H[j * n + i] = 0.008 * s / 0.9375 + (id > 0.66 ? (0.006 + 0.008 * (id - 0.66) / 0.34) * biseau * biseau * (3 - 2 * biseau) : 0);
  }
  const d = new Uint8Array(n * n * 4), dx = cote / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, q = k * 4;
    const gx = (H[j * n + (i + 1) % n] - H[j * n + (i + n - 1) % n]) / (2 * dx), gz = (H[((j + 1) % n) * n + i] - H[((j + n - 1) % n) * n + i]) / (2 * dx);
    d[q] = Math.round(255 * Math.min(1, Math.max(0, (H[k] - MICRO.h0) / MICRO.etendue)));
    d[q + 1] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + gx / MICRO.pente))); d[q + 2] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + gz / MICRO.pente))); d[q + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  t.userData.cote = cote;
  return t;
}

export class CoucheLavage {
  /**
   * @param {object} o  textures : { boue, boueN, cuttings, cuttingsN } (répétées, 2,6 m et 1,3 m par tuile) ;
   *   (+ boueR, cuttingsR : rugosité) ;
   *   recouvre : false = le maillage dessine aussi le sol dur (bac à sable) ; true = seulement là où il y a des
   *   cuttings, par-dessus le sol du jeu ; subdivisions : sommets de la grille d'affichage par côté ;
   *   centres : un sommet au centre de chaque case (la couche suit alors exactement le sol dur donné à la simulation) ;
   *   decal : en mode recouvre, la couche est dessinée ce peu plus haut (m) pour ne pas se battre avec le sol du jeu ;
   *   couvert : Float32Array, une valeur par case : hauteur (m) du dessus d'un boyau ou d'un câble posé là (0 : rien).
   *   La couche et l'eau ne sont pas dessinées sous lui tant qu'elles sont plus basses (elles restent dans le calcul) ;
   *   micro : texture du relief fin du sol (codage MICRO) et microZone : vrai si elle couvre la zone simulée (cuite
   *   d'après le sol du jeu, voir arrosage.js), sinon elle se répète tous les micro.userData.cote mètres ;
   *   simple : rendu allégé de l'eau (téléphone) ; tonEau : [clair, trouble] (multiplicateurs de couleur) ;
   *   fines : charge de fond de l'eau propre (0,025 ; les fines lessivées s'y ajoutent, 0,2 : grise laiteuse) ; reflets : force des reflets de l'environnement.
   */
  constructor(THREE, sim, renderer, o = {}) {
    this.THREE = THREE; this.sim = sim; this.couvert = o.couvert || null; this.simple = !!o.simple; this.reflets = o.reflets ?? 2.5;
    const { nx, nz, pas } = sim, n = nx * nz;
    const lin = renderer.capabilities.isWebGL2 && renderer.extensions.has('OES_texture_float_linear');
    this.demi = !lin;   // sans filtrage des flottants 32 bits : demi-flottants (filtrage garanti en WebGL 2)
    const T = this.demi ? THREE.HalfFloatType : THREE.FloatType, Tab = this.demi ? Uint16Array : Float32Array;
    this.etat = new Tab(n * 4); this.fond = new Tab(n * 4); this.surf = new Tab(n * 4); this._h = new Float32Array(n);
    const tex = d => { const t = new THREE.DataTexture(d, nx, nz, THREE.RGBAFormat, T); t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t; };
    this.tEtat = tex(this.etat); this.tFond = tex(this.fond); this.tSurf = tex(this.surf);
    const micro = o.micro || textureMicro(THREE, this.simple ? 256 : 512);
    this.uniforms = {
      tEtat: { value: this.tEtat }, tFond: { value: this.tFond }, tSurf: { value: this.tSurf },
      uZone: { value: new THREE.Vector4(sim.x0, sim.z0, 1 / (nx * pas), 1 / (nz * pas)) },
      uTexel: { value: new THREE.Vector2(1 / nx, 1 / nz) }, uPas: { value: pas }, uTemps: { value: 0 },
      tBoue: { value: o.textures?.boue || null }, tBoueN: { value: o.textures?.boueN || null },
      tCut: { value: o.textures?.cuttings || null }, tCutN: { value: o.textures?.cuttingsN || null },
      tBoueR: { value: o.textures?.boueR || null }, tCutR: { value: o.textures?.cuttingsR || null },
      uTon: { value: new THREE.Vector2(o.tonSol ?? 1, o.tonCuttings ?? 1) }, uDecal: { value: o.recouvre ? (o.decal ?? 0.0015) : 0 },
      tOndes: { value: o.ondes || textureOndes(THREE, this.simple ? 128 : 256) },
      tMicro: { value: micro }, uMicro: { value: new THREE.Vector2(o.microZone ? 1 : 0, 1 / (micro.userData?.cote || 1.6)) },
      uJet: { value: new THREE.Vector4(0, 0, 0, 0) },                 // x, z de l'impact du jet, force (0 : fermé)
      uEauClair: { value: new THREE.Color(0.040, 0.040, 0.037).multiplyScalar(o.tonEau?.[0] ?? 1) },
      uEauTrouble: { value: new THREE.Color(0.125, 0.121, 0.11).multiplyScalar(o.tonEau?.[1] ?? 1) },
      // x, y : absorption (1/m) de l'eau claire, et par unité de charge en gravier ; z : charge de fond (l'eau d'une
      // mine n'est jamais limpide ; les fines lessivées par le jet s'ajoutent case par case, voir lavage.js)
      uAbsorbe: { value: new THREE.Vector3(26, 1700, o.fines ?? 0.025) },
    };
    const sub = o.subdivisions || Math.min(nx, 220), L = nx * pas, P = nz * pas;
    // d : un sommet sur d (1 : grille complète). Les hauteurs viennent des textures : la sphère englobante de la grille
    // plate est élargie de 60 cm, et la couche n'est plus dessinée quand elle est hors du champ (v67).
    const grille = (d = 1) => {
      const g = o.centres ? new THREE.PlaneGeometry(L - pas, P - pas, Math.ceil((nx - 1) / d), Math.ceil((nz - 1) / d)) : new THREE.PlaneGeometry(L, P, Math.ceil(sub / d), Math.ceil(Math.round(sub * P / L) / d));
      g.rotateX(-Math.PI / 2); g.translate(sim.x0 + L / 2, 0, sim.z0 + P / 2); g.computeBoundingSphere(); g.boundingSphere.radius += 0.6; return g;
    };
    this.groupe = new THREE.Group(); this.groupe.name = 'Lavage';
    this.sol = new THREE.Mesh(grille(), this._matSol(!!o.recouvre)); this.sol.name = 'Lavage_Cuttings'; this.sol.receiveShadow = true;
    this.eau = new THREE.Mesh(grille(), this._matEau()); this.eau.name = 'Lavage_Eau'; this.eau.renderOrder = 3; this.eau.receiveShadow = true;
    this.groupe.add(this.sol, this.eau);
    // (v67) o.loin : les deux mêmes couches avec un sommet sur deux, pour les dessiner de loin (4 fois moins de
    // triangles ; les hauteurs et tout le détail viennent des mêmes textures). Sur la couche 1 (non dessinée) au départ :
    // l'appelant passe de l'une à l'autre selon la distance, par les couches, sans toucher à .visible.
    if (o.loin) {
      this.solLoin = new THREE.Mesh(grille(2), this.sol.material); this.solLoin.name = 'Lavage_Cuttings_loin'; this.solLoin.receiveShadow = true;
      this.eauLoin = new THREE.Mesh(grille(2), this.eau.material); this.eauLoin.name = 'Lavage_Eau_loin'; this.eauLoin.renderOrder = 3; this.eauLoin.receiveShadow = true;
      this.solLoin.layers.set(1); this.eauLoin.layers.set(1);
      this.groupe.add(this.solLoin, this.eauLoin);
    }
    this.maj(0, true);
  }

  _matSol(recouvre) {
    const THREE = this.THREE, U = this.uniforms;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.3 });
    if (recouvre) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2; }
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMondeL;\n' + GLSL_COMMUN)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec3 pm = (modelMatrix * vec4(position, 1.0)).xyz; transformed.y += hSol(uvZone(pm)) + uDecal; }`)
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMondeL = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vMondeL;
uniform sampler2D tBoue, tBoueN, tCut, tCutN, tBoueR, tCutR;
uniform vec2 uTon;
float lvCouv = 0.0, lvHum = 0.0; vec2 lvUv, lvUvB, lvUvC;
${GLSL_COMMUN}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
  lvUv = uvZone(vMondeL); lvUvB = vMondeL.xz / 2.6; lvUvC = vMondeL.xz / 1.3;
  vec4 lvE = texture2D(tEtat, lvUv);
  vec3 lvCut = texture2D(tCut, lvUvC).rgb;
  // bord de la couche : les grains clairs dépassent d'abord, la couche se referme vers 2 mm d'épaisseur (une épaisseur de grains)
  lvCouv = smoothstep(0.0, 1.0, (lvE.r - 0.0003) / 0.0018 + (dot(lvCut, vec3(0.333)) - 0.14) * 2.2);
  ${recouvre ? 'if (lvCouv < 0.5 || lvE.r < texture2D(tFond, lvUv).a - 0.004) discard; lvCouv = 1.0;' : ''}
  lvHum = lvE.b;
  vec3 lvSol = texture2D(tBoue, lvUvB).rgb * uTon.x;
  vec3 lvCol = mix(lvSol, lvCut * uTon.y, lvCouv);
  lvCol *= mix(1.0, mix(0.74, 0.58, lvCouv), lvHum);                 // mouillé : plus foncé
  {   // ombre de contact : au pied d'un bourrelet de gravier, les cases voisines plus hautes cachent la lumière
    float h0 = hSol(lvUv), occ = 0.0;
    for (int a = 0; a < 8; a++) { float an = float(a) * 0.7854; vec2 d = vec2(cos(an), sin(an)) * uTexel;
      occ += max(0.0, hSol(lvUv + d * 1.5) - h0 - 0.002) + 0.6 * max(0.0, hSol(lvUv + d * 3.5) - h0 - 0.004); }
    lvCol *= 1.0 - 0.55 * clamp(occ * 14.0, 0.0, 1.0);
  }
  diffuseColor.rgb = lvCol;`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix(texture2D(tBoueR, lvUvB).g, texture2D(tCutR, lvUvC).g, lvCouv);
  roughnessFactor = mix(roughnessFactor, mix(0.28, 0.4, lvCouv), lvHum * 0.9);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec2 ex = vec2(uTexel.x, 0.0), ez = vec2(0.0, uTexel.y);
    vec3 nW = normalize(vec3(hSol(lvUv - ex) - hSol(lvUv + ex), 2.0 * uPas, hSol(lvUv - ez) - hSol(lvUv + ez)));
    vec3 nB = texture2D(tBoueN, lvUvB).xyz * 2.0 - 1.0, nC = texture2D(tCutN, lvUvC).xyz * 2.0 - 1.0;
    vec3 nd = mix(nB * vec3(0.8, 0.8, 1.0), nC * vec3(1.3, 1.3, 1.0), lvCouv) * mix(1.0, 0.75, lvHum);
    nW = normalize(vec3(nW.x + nd.x, nW.y, nW.z + nd.y));
    normal = normalize(mat3(viewMatrix) * nW);
  }`);
    };
    m.customProgramCacheKey = () => 'lavage-sol-' + recouvre;
    return m;
  }

  // Eau : une nappe transparente posée sur le sol. Sa profondeur (calcul, lissée) est comparée au relief fin du sol :
  // une eau mince ne remplit que les creux, en filets entre les éclats ; elle les recouvre en montant. Les rides sont
  // entraînées par le courant, l'eau chargée de gravier devient laiteuse et opaque, l'écume suit le courant. Les
  // reflets restent francs même là où l'eau est transparente (ils ne sont pas multipliés par l'opacité).
  _matEau() {
    const THREE = this.THREE, U = this.uniforms, simple = this.simple, o_env = this.reflets;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: o_env });
    m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4;
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMondeL;\n' + GLSL_COMMUN)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec3 pm = (modelMatrix * vec4(position, 1.0)).xyz; transformed.y += texture2D(tSurf, uvZone(pm)).r + 0.0004 + uDecal; }`)
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMondeL = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vMondeL;
uniform sampler2D tCut, tOndes, tMicro;
uniform float uTemps;
uniform vec2 uMicro; uniform vec3 uAbsorbe;
uniform vec4 uJet;
uniform vec3 uEauClair, uEauTrouble;
vec2 lvUv, lvPente, lvRides; vec3 lvMi; float lvEcume = 0.0, lvCouv = 0.0, lvLoc = 0.0, lvVit = 0.0;
${GLSL_COMMUN}${GLSL_BICUB}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
  lvUv = uvZone(vMondeL);
  vec4 lvE = ${simple ? 'texture2D(tEtat, lvUv)' : 'lvBicub(tEtat, lvUv)'};
  vec4 lvF = texture2D(tFond, lvUv), lvS = texture2D(tSurf, lvUv);
  float lvProf = lvE.g;
  if (lvProf < 0.00015 || lvE.r + lvProf < lvF.a - 0.004) discard;
  // relief fin du sol sous l'eau (sur les cuttings : celui des grains)
  vec4 lvMt = uMicro.x > 0.5 ? texture2D(tMicro, vec2(lvUv.x, 1.0 - lvUv.y)) : texture2D(tMicro, vMondeL.xz * uMicro.y);
  lvMi = vec3(lvMt.r * ${MICRO.etendue.toFixed(3)} + (${MICRO.h0.toFixed(3)}), (lvMt.gb - 0.5) * ${MICRO.pente.toFixed(1)});
  // relief de la zone (cuit) : sa moyenne sur une case est déjà dans le sol de la simulation, on n'en garde que l'écart
  if (uMicro.x > 0.5) lvMi.x -= texture2D(tMicro, vec2(lvUv.x, 1.0 - lvUv.y), 3.0).r * ${MICRO.etendue.toFixed(3)} + (${MICRO.h0.toFixed(3)});
  float lvGrav = smoothstep(0.0008, 0.004, lvE.r);
  lvMi = mix(lvMi, vec3((dot(texture2D(tCut, vMondeL.xz / 1.3).rgb, vec3(0.333)) - 0.12) * 0.012, 0.0, 0.0), lvGrav);
  // l'eau emplit d'abord les creux : niveau atteint par une lame d'épaisseur moyenne lvProf sur un relief de 8 mm
  float lvNiv = lvProf < 0.004 ? sqrt(0.016 * lvProf) : lvProf + 0.004;
  lvLoc = lvNiv - lvMi.x;
  lvCouv = smoothstep(-0.0003, 0.0008, lvLoc) * smoothstep(0.00015, 0.0005, lvProf);
  if (lvCouv < 0.012) discard;
  // courant : bruits entraînés, deux phases fondues pour ne jamais étirer la texture
  // (le motif avance à la vitesse de l'eau ; la phase varie d'un endroit à l'autre pour que le fondu ne batte pas partout ensemble)
  vec2 lvVel = lvF.gb; lvVit = length(lvVel); lvVel *= min(1.0, 1.6 / max(lvVit, 1e-3));
  float lvPh = uTemps * 1.05 + 0.4 * sin(vMondeL.x * 1.9 + 1.3 * sin(vMondeL.z * 2.3));
  float lvP0 = fract(lvPh), lvP1 = fract(lvPh + 0.5), lvFo = abs(1.0 - 2.0 * lvP0);
  vec2 lvD0 = lvVel * (lvP0 - 0.5) * 0.952, lvD1 = lvVel * (lvP1 - 0.5) * 0.952;
  vec4 lvFin = mix(texture2D(tOndes, (vMondeL.xz - lvD0) / 0.43), texture2D(tOndes, (vMondeL.xz - lvD1) / 0.43 + 0.37), lvFo);
  ${simple ? 'vec4 lvGros = lvFin.grba;' : 'vec4 lvGros = mix(texture2D(tOndes, (vMondeL.xz - lvD0) / 1.37 + 0.11), texture2D(tOndes, (vMondeL.xz - lvD1) / 1.37 + 0.71), lvFo);'}
  float lvComp = 1.0 / sqrt(lvFo * lvFo + (1.0 - lvFo) * (1.0 - lvFo));       // le fondu de deux phases aplatit les rides : on compense
  // sous le jet : bouillon d'écume et ondes qui s'écartent de l'impact
  vec2 lvDj = vMondeL.xz - uJet.xy; float lvRj = length(lvDj), lvBouil = uJet.z * exp(-lvRj * lvRj / 0.02);
  // écume : eau blanche de bulles fines. Dense, elle est presque continue ; en se défaisant elle se troue, puis il ne
  // reste que des bulles isolées que le courant emporte (chaque phase du courant est seuillée à part : l'écume ne bat pas)
  float lvMousse = clamp(lvS.g + lvBouil * 1.2, 0.0, 1.15), lvSeuil = 1.05 - lvMousse * 0.9;
  ${simple ? 'lvEcume = smoothstep(lvSeuil, lvSeuil + 0.4, lvFin.b * 0.8 + lvFin.a * 0.3);' : `float lvB0 = texture2D(tOndes, (vMondeL.xz - lvD0) / 0.19 + 0.53).b, lvB1 = texture2D(tOndes, (vMondeL.xz - lvD1) / 0.19 + 0.17).b;
  lvEcume = mix(smoothstep(lvSeuil, lvSeuil + 0.4, lvB0 * 0.8 + lvGros.a * 0.3), smoothstep(lvSeuil, lvSeuil + 0.4, lvB1 * 0.8 + lvGros.a * 0.3), lvFo);`}
  lvEcume *= smoothstep(0.02, 0.12, lvMousse);
  // eau claire : on voit le fond ; chargée de gravier et de fines : grise laiteuse, vite opaque. Le trouble s'étire en
  // traînées dans le sens du courant (trois lectures le long du courant, par phase) : c'est lui qui montre que l'eau coule
  ${simple ? 'float lvTrain = lvFin.a;' : `vec2 lvDir = lvVel / max(length(lvVel), 1e-3) * 0.05 * smoothstep(0.03, 0.3, lvVit), lvQ0 = (vMondeL.xz - lvD0) / 0.61 + 0.23, lvQ1 = (vMondeL.xz - lvD1) / 0.61 + 0.67;
  lvDir /= 0.61;
  float lvT0 = texture2D(tOndes, lvQ0 - lvDir).a + texture2D(tOndes, lvQ0).a + texture2D(tOndes, lvQ0 + lvDir).a;
  float lvT1 = texture2D(tOndes, lvQ1 - lvDir).a + texture2D(tOndes, lvQ1).a + texture2D(tOndes, lvQ1 + lvDir).a;
  float lvTrain = clamp(0.5 + (mix(lvT0, lvT1, lvFo) / 3.0 - 0.5) * lvComp * 1.5, 0.0, 1.0);`}
  float lvCharge = (lvE.a + uAbsorbe.z) * (0.3 + 1.4 * lvTrain);
  float lvTurb = clamp(lvCharge * 3.2, 0.0, 1.0);
  float lvOpac = 1.0 - exp(-max(lvLoc, 0.0) * (uAbsorbe.x + uAbsorbe.y * lvCharge));
  vec3 lvCol = mix(uEauClair, uEauTrouble, lvTurb);
  lvCol = mix(lvCol, vec3(0.62, 0.63, 0.63), lvEcume * 0.9);
  diffuseColor.rgb = lvCol;
  diffuseColor.a = lvCouv * max(lvOpac, lvEcume * 0.85);
  // pentes : surface calculée, rides du courant, fond qui affleure sous une eau mince, ondes de l'impact, ménisque au bord
  float lvAf = (0.035 + 0.5 * smoothstep(0.05, 0.9, lvVit) + 1.1 * lvBouil) * lvComp, lvAg = (0.03 + 0.22 * smoothstep(0.02, 0.5, lvVit)) * lvComp;
  lvRides = (lvFin.rg - 0.5) * 2.0 * lvAf + (lvGros.rg - 0.5) * 2.0 * lvAg;
  float lvMince = exp(-max(lvLoc, 0.0) / 0.004);
  lvPente = lvS.ba + lvRides + lvMi.yz * lvMince * (0.12 + 0.5 * smoothstep(0.0, 0.5, lvVit));
  lvPente += (lvDj / max(lvRj, 1e-3)) * sin(lvRj * 58.0 - uTemps * 24.0) * 0.32 * uJet.z * exp(-lvRj * 3.2) * smoothstep(0.03, 0.12, lvRj);
  lvPente -= normalize(lvMi.yz + vec2(1e-4)) * (1.0 - lvCouv) * 0.3;`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix(0.085 + 0.1 * smoothstep(0.6, 2.2, lvVit), 0.7, lvEcume);
  {   // rides plus fines qu'un pixel (au loin) : on élargit le reflet au lieu de le laisser scintiller
    vec2 lvDx = dFdx(lvPente), lvDy = dFdy(lvPente); float lvAl = roughnessFactor * roughnessFactor;
    roughnessFactor = sqrt(sqrt(lvAl * lvAl + min(0.5 * (dot(lvDx, lvDx) + dot(lvDy, lvDy)), 0.06)));
  }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = normalize(mat3(viewMatrix) * normalize(vec3(-lvPente.x, 1.0, -lvPente.y)));`)
        // les reflets ne sont pas atténués par la transparence : une pellicule d'eau claire brille autant qu'une flaque
        .replace('#include <opaque_fragment>', `{
    vec3 lvSp = min(totalSpecular, vec3(6.0)) * lvCouv * lvCouv;
    float lvA = diffuseColor.a, lvLs = clamp(dot(lvSp, vec3(0.2126, 0.7152, 0.0722)) * 1.6, 0.0, 1.0);
    float lvAo = lvA + (1.0 - lvA) * lvLs;
    outgoingLight = (totalDiffuse * lvA + lvSp + totalEmissiveRadiance) / max(lvAo, 1e-4);
    diffuseColor.a = lvAo;
  }
  #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'lavage-eau-5' + (simple ? 's' : '');
    return m;
  }

  /** Impact du jet (ondes et bouillon dans l'eau) : force 0 … 1, 0 quand la vanne est fermée. */
  jet(x, z, force) { this.uniforms.uJet.value.set(x, z, force, 0); }

  /** Recopie l'état de la simulation dans les textures. tout : aussi le sol dur (à refaire s'il change). */
  maj(temps, tout = false) {
    const { sim, etat, fond, surf, _h: H } = this, { s, w, c, mouille, b, u, v, m, f, solide, nx, nz } = sim, n = nx * nz, inv = 0.5 / sim.pas;
    this.uniforms.uTemps.value = temps;
    for (let k = 0; k < n; k++) H[k] = b[k] + s[k] + w[k];
    const h = this.demi ? this.THREE.DataUtils.toHalfFloat : null;
    let wmax = 0;
    for (let j = 0, k = 0, q = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++, q += 4) {
      const wk = w[k], hk = H[k]; let px = 0, pz = 0;
      if (wk > wmax) wmax = wk;
      if (wk > 1e-5 && i > 0 && j > 0 && i < nx - 1 && j < nz - 1) {   // pente de la surface de l'eau, entre cases mouillées seulement (pas de marche au rivage)
        px = ((w[k + 1] > 1e-5 && !solide[k + 1] ? H[k + 1] : hk) - (w[k - 1] > 1e-5 && !solide[k - 1] ? H[k - 1] : hk)) * inv;
        pz = ((w[k + nx] > 1e-5 && !solide[k + nx] ? H[k + nx] : hk) - (w[k - nx] > 1e-5 && !solide[k - nx] ? H[k - nx] : hk)) * inv;
        if (px > 1.2) px = 1.2; else if (px < -1.2) px = -1.2; if (pz > 1.2) pz = 1.2; else if (pz < -1.2) pz = -1.2;
      }
      const ch = wk > 1e-6 ? Math.min(1, (c[k] + (f ? TROUBLE_FINES * f[k] : 0)) / wk) : 0, mk = m ? m[k] : 0;
      if (h) {
        etat[q] = h(s[k]); etat[q + 1] = h(wk); etat[q + 2] = h(mouille[k]); etat[q + 3] = h(ch);
        if (tout) { fond[q] = h(b[k]); fond[q + 3] = h(this.couvert ? this.couvert[k] : 0); } fond[q + 1] = h(u[k]); fond[q + 2] = h(v[k]);
        surf[q] = h(hk); surf[q + 1] = h(mk); surf[q + 2] = h(px); surf[q + 3] = h(pz);
      } else {
        etat[q] = s[k]; etat[q + 1] = wk; etat[q + 2] = mouille[k]; etat[q + 3] = ch;
        if (tout) { fond[q] = b[k]; fond[q + 3] = this.couvert ? this.couvert[k] : 0; } fond[q + 1] = u[k]; fond[q + 2] = v[k];
        surf[q] = hk; surf[q + 1] = mk; surf[q + 2] = px; surf[q + 3] = pz;
      }
    }
    this.tEtat.needsUpdate = true; this.tFond.needsUpdate = true; this.tSurf.needsUpdate = true;
    // (v67) sol sec partout : la nappe d'eau n'a rien à montrer (le shader écarte tout pixel sous 0,15 mm d'eau), elle
    // n'est donc pas dessinée du tout ; elle revient dès qu'il y a de l'eau quelque part
    this.eau.visible = wmax >= 0.00015; if (this.eauLoin) this.eauLoin.visible = this.eau.visible;
  }
}

/**
 * Jet de la lance : filet d'eau (tube courbé par la gravité), gouttes du filet qui se défait, gerbe d'éclaboussures
 * et brume à l'impact. Sans état : chaque goutte est placée par formule à partir du temps, de la buse et de l'impact.
 */
export class JetEau {
  constructor(THREE, { gouttes = 900, vitesse = 14 } = {}) {
    this.THREE = THREE; this.vitesse = vitesse; this.n = gouttes;
    this.groupe = new THREE.Group(); this.groupe.name = 'Jet'; this.groupe.visible = false;
    this.pos = new Float32Array(gouttes * 3); this.taille = new Float32Array(gouttes); this.alpha = new Float32Array(gouttes);
    this.graine = Float32Array.from({ length: gouttes * 4 }, () => Math.random());
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aTaille', new THREE.BufferAttribute(this.taille, 1)); geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uEchelle: { value: 400 }, uCouleur: { value: new THREE.Color(0.62, 0.67, 0.71) } }, transparent: true, depthWrite: false,
      vertexShader: /* glsl */`attribute float aTaille, aAlpha; uniform float uEchelle; varying float vA;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = max(1.0, aTaille * uEchelle / -mv.z); vA = aAlpha * min(1.0, aTaille * uEchelle / -mv.z); }`,
      fragmentShader: /* glsl */`uniform vec3 uCouleur; varying float vA;
        void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.25, d) * vA; if (a < 0.004) discard; gl_FragColor = vec4(uCouleur, a); }`,
    });
    this.points = new THREE.Points(geo, mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
    this.points.onBeforeRender = (r, _s, cam) => { mat.uniforms.uEchelle.value = cam.projectionMatrix.elements[5] * r.getDrawingBufferSize(new THREE.Vector2()).y * 0.5; };
    // filet : 14 tronçons, 7 côtés, rayon qui s'ouvre ; la géométrie est réécrite à chaque image
    this.SEG = 14; this.COT = 7;
    const tg = new THREE.BufferGeometry(), nv = (this.SEG + 1) * this.COT; this.tpos = new Float32Array(nv * 3); this.talpha = new Float32Array(nv);
    tg.setAttribute('position', new THREE.BufferAttribute(this.tpos, 3)); tg.setAttribute('aAlpha', new THREE.BufferAttribute(this.talpha, 1));
    const idx = []; for (let s = 0; s < this.SEG; s++) for (let k = 0; k < this.COT; k++) { const a = s * this.COT + k, b = s * this.COT + (k + 1) % this.COT, cI = a + this.COT, d = b + this.COT; idx.push(a, cI, b, b, cI, d); }
    tg.setIndex(idx);
    const mt = new THREE.MeshBasicMaterial({ color: 0x9aa7b0, transparent: true, opacity: 0.55, depthWrite: false });
    mt.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAlpha; varying float vA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aAlpha;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vA;'); };
    this.filet = new THREE.Mesh(tg, mt); this.filet.frustumCulled = false; this.filet.renderOrder = 4;
    this.groupe.add(this.filet, this.points);
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._c = new THREE.Vector3();
    this._haut = new THREE.Vector3(0, 1, 0); this._tan = new THREE.Vector3(); this._n1 = new THREE.Vector3(); this._n2 = new THREE.Vector3();
  }

  /** buse, impact : Vector3 (monde). actif : le jet coule. */
  maj(temps, buse, impact, actif) {
    this.groupe.visible = actif; if (!actif) return;
    const d = this._a.copy(impact).sub(buse), dist = d.length(), T = Math.max(0.05, dist / this.vitesse), g = -9.81;
    const vx = d.x / T, vy = d.y / T - 0.5 * g * T, vz = d.z / T;
    const at = (t, o) => o.set(buse.x + vx * t, buse.y + vy * t + 0.5 * g * t * t, buse.z + vz * t);
    // filet
    const P = this._b, Q = this._c, haut = this._haut, tan = this._tan, n1 = this._n1, n2 = this._n2;
    for (let s = 0; s <= this.SEG; s++) {
      const f = s / this.SEG, t = f * T; at(t, P); at(t + 0.004, Q); tan.copy(Q).sub(P).normalize(); n1.crossVectors(tan, haut).normalize(); n2.crossVectors(n1, tan);
      const r = 0.005 + 0.017 * f * f + 0.002 * Math.sin(temps * 43 + s * 1.7);
      for (let k = 0; k < this.COT; k++) { const a = k / this.COT * 6.2832, q = (s * this.COT + k) * 3, cx = Math.cos(a) * r, sy = Math.sin(a) * r;
        this.tpos[q] = P.x + n1.x * cx + n2.x * sy; this.tpos[q + 1] = P.y + n1.y * cx + n2.y * sy; this.tpos[q + 2] = P.z + n1.z * cx + n2.z * sy; this.talpha[s * this.COT + k] = 1 - 0.8 * f; }
    }
    this.filet.geometry.attributes.position.needsUpdate = true; this.filet.geometry.attributes.aAlpha.needsUpdate = true;
    // gouttes : 40 % le long du filet, 52 % en gerbe à l'impact, 8 % de brume
    const dh = Math.hypot(d.x, d.z) || 1, hx = d.x / dh, hz = d.z / dh, nF = Math.floor(this.n * 0.4), nG = Math.floor(this.n * 0.92), G = this.graine, p = this.pos, ta = this.taille, al = this.alpha;
    for (let n = 0; n < this.n; n++) {
      const a = G[4 * n], b = G[4 * n + 1], c = G[4 * n + 2], e = G[4 * n + 3];
      if (n < nF) {            // le filet se défait en gouttes à mesure qu'il s'éloigne de la buse
        const f = (a + temps / T * 0.9) % 1, t = f * T, o = 0.003 + 0.045 * f * f; at(t, P);
        p[3 * n] = P.x + (b - 0.5) * o; p[3 * n + 1] = P.y + (c - 0.5) * o; p[3 * n + 2] = P.z + (e - 0.5) * o; ta[n] = 0.007 + 0.012 * e; al[n] = 0.5 * Math.min(1, f * 4);
      } else if (n < nG) {     // gerbe : basse et rasante, surtout vers l'avant du jet
        const vie = 0.16 + 0.3 * c, f = (a + temps / vie) % 1, t = f * vie, ang = (b - 0.5) * (b - 0.5) * (b < 0.5 ? -1 : 1) * 9.5, vh = 0.5 + 3.0 * e, vv = 0.3 + 1.7 * G[4 * ((n * 7) % this.n) + 1] * (1.2 - e);
        const cx = Math.cos(ang), sx = Math.sin(ang), ux = hx * cx - hz * sx, uz = hx * sx + hz * cx;
        p[3 * n] = impact.x + ux * vh * t; p[3 * n + 1] = Math.max(impact.y, impact.y + vv * t + 0.5 * g * t * t); p[3 * n + 2] = impact.z + uz * vh * t;
        ta[n] = 0.006 + 0.014 * c; al[n] = 0.55 * (1 - f * f);
      } else {                 // brume fine qui monte un peu autour de l'impact
        const vie = 0.7 + 0.6 * c, f = (a + temps / vie) % 1, ang = b * 6.2832, r = 0.05 + 0.3 * f * (0.4 + e);
        p[3 * n] = impact.x + Math.cos(ang) * r + hx * 0.25 * f; p[3 * n + 1] = impact.y + 0.05 + 0.3 * f * c; p[3 * n + 2] = impact.z + Math.sin(ang) * r + hz * 0.25 * f;
        ta[n] = 0.1 + 0.16 * f; al[n] = 0.09 * Math.sin(Math.PI * f);
      }
    }
    const A = this.points.geometry.attributes; A.position.needsUpdate = true; A.aTaille.needsUpdate = true; A.aAlpha.needsUpdate = true;
  }
}

/**
 * Gerbe de cuttings pendant le forage : l'air du marteau souffle le gravier hors du trou, au ras du sol, du côté ouvert
 * des tables ; panache gris au-dessus (poussière si le forage est à sec, embruns s'il y a de l'eau).
 * Sans état, comme le jet : chaque grain est placé par formule (le gravier lui-même est déposé par la simulation).
 */
export class GerbeCuttings {
  constructor(THREE, { grains = 700, ouverture = 2.6 } = {}) {
    this.n = grains; this.ouverture = ouverture; this.nG = Math.floor(grains * 0.86);
    this.pos = new Float32Array(grains * 3); this.taille = new Float32Array(grains); this.alpha = new Float32Array(grains);
    this.graine = Float32Array.from({ length: grains * 4 }, () => Math.random());
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aTaille', new THREE.BufferAttribute(this.taille, 1)); geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    const mat = this.mat = new THREE.ShaderMaterial({
      uniforms: { uEchelle: { value: 400 }, uCouleur: { value: new THREE.Color(0.5, 0.49, 0.46) } }, transparent: true, depthWrite: false,
      vertexShader: /* glsl */`attribute float aTaille, aAlpha; uniform float uEchelle; varying float vA; varying float vGrain;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = max(1.5, aTaille * uEchelle / -mv.z); vA = aAlpha; vGrain = step(aTaille, 0.08); }`,
      fragmentShader: /* glsl */`uniform vec3 uCouleur; varying float vA; varying float vGrain;
        void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, mix(0.1, 0.55, vGrain), d) * vA; if (a < 0.004) discard; gl_FragColor = vec4(uCouleur * mix(1.25, 0.8, vGrain), a); }`,
    });
    this.points = new THREE.Points(geo, mat); this.points.name = 'Gerbe_Cuttings'; this.points.frustumCulled = false; this.points.renderOrder = 5; this.points.visible = false;
    this.points.onBeforeRender = (r, _s, cam) => { mat.uniforms.uEchelle.value = cam.projectionMatrix.elements[5] * r.getDrawingBufferSize(new THREE.Vector2()).y * 0.5; };
  }

  /** (x, y, z) : bouche du trou ; force 0..1 : vitesse de pénétration ; eau : injection d'eau ouverte ; dir : milieu du côté ouvert (rad). */
  maj(temps, x, y, z, actif, force = 1, eau = true, dir = 0) {
    this.points.visible = actif; if (!actif) return;
    if (eau) this.mat.uniforms.uCouleur.value.setRGB(0.4, 0.39, 0.37); else this.mat.uniforms.uCouleur.value.setRGB(0.6, 0.585, 0.55);   // mouillé : plus foncé
    const G = this.graine, p = this.pos, ta = this.taille, al = this.alpha, g = -9.81, ouv = this.ouverture;
    for (let n = 0; n < this.n; n++) {
      const a = G[4 * n], b = G[4 * n + 1], c = G[4 * n + 2], e = G[4 * n + 3];
      if (n < this.nG) {   // grains : vol tendu, retombent entre 0,3 et 2,4 m du trou
        const b2 = G[4 * ((n * 7) % this.n) + 1], vv = 0.5 + 1.6 * c, vie = -2 * vv / g, f = (a + temps / vie) % 1, t = f * vie, vh = 1.0 + 5.0 * e * e, ang = dir + (b + b2 - 1) * ouv, r = 0.09 + vh * t;
        p[3 * n] = x + Math.cos(ang) * r; p[3 * n + 1] = y + vv * t + 0.5 * g * t * t; p[3 * n + 2] = z + Math.sin(ang) * r;
        ta[n] = 0.003 + 0.002 * c * e; al[n] = (n / this.nG < force ? 0.95 : 0) * Math.min(1, f * 8);   // petit gravier : 3 à 5 mm
      } else {             // panache : monte et s'étale
        const vie = 0.9 + 0.9 * c, f = (a + temps / vie) % 1, ang = dir + (b + e - 1) * ouv, r = 0.1 + (0.25 + 0.7 * e) * f;
        p[3 * n] = x + Math.cos(ang) * r; p[3 * n + 1] = y + 0.05 + (0.25 + 0.5 * c) * f; p[3 * n + 2] = z + Math.sin(ang) * r;
        ta[n] = 0.2 + 0.5 * f; al[n] = (eau ? 0.1 : 0.22) * force * Math.sin(Math.PI * f);
      }
    }
    const A = this.points.geometry.attributes; A.position.needsUpdate = true; A.aTaille.needsUpdate = true; A.aAlpha.needsUpdate = true;
  }
}
