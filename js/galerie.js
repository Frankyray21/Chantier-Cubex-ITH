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
function bruit(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = lisse(x - ix), fy = lisse(y - iy), fz = lisse(z - iz);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => h3(ix + dx, iy + dy, iz + dz);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), fx), L(c(0, 1, 0), c(1, 1, 0), fx), fy),
           L(L(c(0, 0, 1), c(1, 0, 1), fx), L(c(0, 1, 1), c(1, 1, 1), fx), fy), fz) * 2 - 1;
}
function fbm(x, y, z, oct = 4) { let s = 0, a = 0.5, n = 0; for (let k = 0; k < oct; k++) { s += a * bruit(x, y, z); n += a; x = x * 2.03 + 17.1; y = y * 2.03 + 5.3; z = z * 2.03 + 9.7; a *= 0.5; } return s / n; }
// facettes : cellules de Voronoï, chacune un plan incliné au hasard → blocs anguleux avec des marches nettes
function facettes(x, y, z, sel = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let best = 9, v = 0, id = 0;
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
const BRUIT_GLSL = /* glsl */`
float gh1(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float gn3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(gh1(i),gh1(i+vec3(1,0,0)),f.x), mix(gh1(i+vec3(0,1,0)),gh1(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(gh1(i+vec3(0,0,1)),gh1(i+vec3(1,0,1)),f.x), mix(gh1(i+vec3(0,1,1)),gh1(i+vec3(1,1,1)),f.x), f.y), f.z); }
float gfbm(vec3 p){ float a=0.5, s=0.0; for(int k=0;k<4;k++){ s+=a*gn3(p); p=p*2.03+17.1; a*=0.5; } return s/0.9375; }
`;
// roc : couleur de grande échelle par sommet (cuite), grain fin et relief fin calculés au pixel (bruit 3D monde)
export function materiauRoc() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, envMapIntensity: 0.3 });
  m.name = 'Roc_Galerie_Genere';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMondeR;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMondeR = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMondeR;\n' + BRUIT_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float gr = gfbm(vMondeR*9.0), gf = gn3(vMondeR*55.0);
  diffuseColor.rgb *= mix(0.8, 1.15, gr) * mix(0.94, 1.06, gf);
  // fines veines et éclats plus pâles (quartz, poussière dans les fissures)
  float ve = smoothstep(0.035, 0.0, abs(gfbm(vMondeR*vec3(2.2,3.1,2.6)) - 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.7 + 0.01, ve*0.45);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(0.95 - smoothstep(0.55,0.8,gr)*0.25 - (1.0 - smoothstep(0.0, 0.6, vMondeR.y))*0.35, 0.45, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    // relief fin du roc (fissures, petites écailles) : bump calculé par dérivées écran
    float hb = gfbm(vMondeR*5.0)*0.35 + gfbm(vMondeR*16.0)*0.08;
    vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
    float dhx = dFdx(hb), dhy = dFdy(hb);
    vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
    normal = normalize(abs(det) * normal - grad * 0.6);
  }`);
  };
  m.customProgramCacheKey = () => 'roc_galerie';
  return m;
}

// ---------- construction ----------
// ancres : boîtes (THREE.Box3, monde) des objets accrochés à une paroi ; la paroi y est plate (treillis plaqué à W).
export function construitGalerie({ pas = 0.07, ancres = [] } = {}) {
  const { W, x0, x1 } = PROFIL;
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
  const N = roc.attributes.normal, col = new Float32Array(nx * ns * 3);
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
    const mouille = (1 - ss(0.0, 0.5, y)) * 0.5;
    r *= 1 - mouille; g *= 1 - mouille; b *= 1 - mouille;
    col[k * 3] = r; col[k * 3 + 1] = g; col[k * 3 + 2] = b;
  }
  roc.setAttribute('color', new THREE.BufferAttribute(col, 3));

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
  const T = new Float32Array(nx * mj);
  { // minimum glissant (rayon 4 mailles) puis double flou de boîte
    const R = 4, tmp = new Float32Array(nx * mj);
    for (let i = 0; i < nx; i++) for (let j = 0; j < mj; j++) {
      let m = 9; for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { const ii = Math.min(nx - 1, Math.max(0, i + a)), jj = Math.min(ns - 1, Math.max(0, j0 + j + b)); m = Math.min(m, D[ii * ns + jj]); }
      T[i * mj + j] = m;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < nx; i++) for (let j = 0; j < mj; j++) { let s = 0, n = 0; for (let a = -R; a <= R; a++) { const ii = i + a; if (ii < 0 || ii >= nx) continue; s += T[ii * mj + j]; n++; } tmp[i * mj + j] = s / n; }
      for (let i = 0; i < nx; i++) for (let j = 0; j < mj; j++) { let s = 0, n = 0; for (let b = -R; b <= R; b++) { const jj = j + b; if (jj < 0 || jj >= mj) continue; s += tmp[i * mj + jj]; n++; } T[i * mj + j] = s / n; }
    }
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < mj; j++) {
    const k = i * ns + j0 + j, x = X(i), s = P[j0 + j].s;
    let t = T[i * mj + j] - 0.035;   // le treillis lâche pend un peu en avant du roc
    let w = 0; for (const b of boulons) { const ddx = (b.i - i) * dx, dds = (b.j - j0 - j) * pas; if (Math.abs(ddx) > 0.6 || Math.abs(dds) > 0.6) continue; w = Math.max(w, Math.exp(-(ddx * ddx + dds * dds) / (0.2 * 0.2))); }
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

  // --- plaques carrées 15 cm bombées + écrou, rondelle et bout de tige ---
  const plaque = new THREE.BoxGeometry(0.15, 0.006, 0.15, 6, 1, 6);
  { const p = plaque.attributes.position; for (let q = 0; q < p.count; q++) { const x = p.getX(q) / 0.075, z = p.getZ(q) / 0.075, r2 = Math.min(1, (x * x + z * z) / 1.6); p.setY(q, p.getY(q) + 0.013 * (1 - r2) ** 1.5); } plaque.computeVertexNormals(); }
  const rondelle = new THREE.CylinderGeometry(0.024, 0.024, 0.004, 14).translate(0, 0.018, 0);
  const ecrou = new THREE.CylinderGeometry(0.019, 0.019, 0.022, 6).translate(0, 0.031, 0);
  const tige = new THREE.CylinderGeometry(0.0095, 0.0095, 0.05, 10).translate(0, 0.045, 0);
  const quincaillerie = mergeGeometries([rondelle, ecrou, tige]);
  const matPlaque = new THREE.MeshStandardMaterial({ color: 0x7d8083, metalness: 0.55, roughness: 0.6, name: 'Plaque_Boulon_Galv' });
  const matEcrou = new THREE.MeshStandardMaterial({ color: 0x4a4a48, metalness: 0.7, roughness: 0.5, name: 'Ecrou_Boulon' });
  const iPl = new THREE.InstancedMesh(plaque, matPlaque, boulons.length), iEc = new THREE.InstancedMesh(quincaillerie, matEcrou, boulons.length);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), pp = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), cc = new THREE.Color();
  boulons.forEach((b, n) => {
    const p = P[b.j], t = T[b.i * mj + b.j - j0];
    // normale : moyenne locale des normales du roc (vers la galerie), légèrement de travers
    nrm.set(0, 0, 0); for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { const k = Math.min(nx - 1, Math.max(0, b.i + a)) * ns + Math.min(ns - 1, Math.max(0, b.j + c)); nrm.x += N.getX(k); nrm.y += N.getY(k); nrm.z += N.getZ(k); }
    nrm.normalize().lerp(new THREE.Vector3(0, -p.ny, -p.nz), 0.4).normalize();
    nrm.x += (h3(n, 1, 9) - 0.5) * 0.15; nrm.y += (h3(n, 2, 9) - 0.5) * 0.15; nrm.normalize();
    q.setFromUnitVectors(up, nrm); q2.setFromAxisAngle(up, h3(n, 3, 9) * Math.PI / 2); q.multiply(q2);
    pp.set(X(b.i), p.y + p.ny * (t - 0.003), p.z + p.nz * (t - 0.003));
    mtx.compose(pp, q, one); iPl.setMatrixAt(n, mtx); iEc.setMatrixAt(n, mtx);
    const ru = h3(n, 4, 9); cc.setRGB(1, 1, 1); if (ru > 0.6) cc.setRGB(0.85, 0.62, 0.45); else if (ru < 0.25) cc.setRGB(0.7, 0.7, 0.7);
    iPl.setColorAt(n, cc);
  });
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
  return { groupe, roc: mRoc, treillis: mTr, plaques: iPl, ecrous: iEc, nbBoulons: boulons.length };
}
