// sol.js : matériau du sol généré (même logique que M_Sol_Chantier / sol.hlsl d'Unreal, simplifiée pour le web).
// Attributs : uv1.x = mouillé, uv1.y = fines, uv2.x = boue. Mode 0 = sol, 1 = éclats, 2 = trou (alésage).
import * as THREE from '../vendor/three.module.min.js';

const BRUIT = /* glsl */`
float h1(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x), mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x), mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x), f.y), f.z); }
float fbm(vec3 p){ float a=0.5, s=0.0; for(int k=0;k<4;k++){ s+=a*n3(p); p=p*2.03+17.1; a*=0.5; } return s/0.9375; }
vec2 cel(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); float d=8.0; float id=0.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 o=vec2(h1(vec3(i+g,1.3)), h1(vec3(i+g,7.1))); vec2 r=g+o-f; float e=dot(r,r); if(e<d){ d=e; id=h1(vec3(i+g,3.7)); } }
  return vec2(sqrt(d), id); }
// distance au bord de cellule (F2 - F1) : fissures de croûte de boue séchée
float bord(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); float d1=8.0, d2=8.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); vec2 o=vec2(h1(vec3(i+g,1.3)), h1(vec3(i+g,7.1))); vec2 r=g+o-f; float e=dot(r,r); if(e<d1){ d2=d1; d1=e; } else if(e<d2) d2=e; }
  return sqrt(d2)-sqrt(d1); }
`;

// ---------- dénivelé du sol (v36) ----------
// Un chantier de forage n'est jamais nivelé : seule la chargeuse-navette (scoop) vient y nettoyer, la niveleuse ne passe
// pas. Le sol ondule, un cordon de déblais longe le pied des parois, la lame du godet laisse des bourrelets et les pneus
// de la chargeuse des ornières. Le relief est appliqué dans le vertex shader des trois maillages du sol ; un masque
// vu de dessus (construit par Chantier.reliefSol) le ramène à zéro sous et autour de tout ce qui est posé au sol
// (machines, cônes, collets, boyaux, travailleurs), pour que rien ne flotte ni ne s'enfonce.
export const RELIEF = {
  uMasque: { value: null },                          // hauteur du sol (m) cuite : relief brut × masque (v37)
  uMasqueZone: { value: new THREE.Vector4(-0.5, -3.0, 37.5, 3.0) },   // xmin, zmin, xmax, zmax (m, repère three)
  uRelief: { value: 0 },                              // 0 tant que la carte n'est pas prête
  uEau: { value: null },                             // eau de forage qui coule du collet vers les creux (v37)
  // (v46) arrosage : état de la simulation de lavage (arrosage.js) — canal bleu = sol mouillé par le boyau, 0 sec … 1 détrempé
  uLavEtat: { value: null },
  uLavZone: { value: new THREE.Vector4(0, 0, 0, 0) },  // x0, z0, 1/largeur, 1/profondeur de la zone simulée (0 : pas encore prête)
  uLavTexel: { value: new THREE.Vector2(1, 1) },       // (v50) 1/nx, 1/nz : lecture lissée du mouillé (le bord ne suit plus les cases)
  // (v55) roc de fond mis à nu par le lavage : scan Poly Haven « Rock Boulder Dry » (CC0), couleur et hauteur
  uRocLave: { value: null }, uRocLaveH: { value: null },
};
// La carte de hauteur est calculée une fois sur le processeur (5 cm) puis multipliée par le masque : le vertex shader
// et la marche du visiteur (hauteurSol) lisent exactement la même hauteur. Codage : octet → -0,10 à +0,50 m.
export const H_MIN = -0.1, H_ETENDUE = 0.6;
const RELIEF_GLSL = /* glsl */`
uniform sampler2D uMasque; uniform vec4 uMasqueZone; uniform float uRelief;
float reliefSol(vec2 p){
  vec2 uv = (p - uMasqueZone.xy) / (uMasqueZone.zw - uMasqueZone.xy);
  return uRelief * (texture2D(uMasque, clamp(uv, 0.0, 1.0)).r * ${H_ETENDUE.toFixed(2)} + ${H_MIN.toFixed(2)});
}
`;

// ---- relief brut (m) en (x, z) three, calculé en JavaScript ----
const fr = x => x - Math.floor(x);
const rh1 = (x, y) => { let h = Math.imul((x | 0) ^ 0x9e3779b1, 0x85ebca6b) ^ Math.imul((y | 0) ^ 0xc2b2ae35, 0x27d4eb2f); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };
const rn = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = rh1(ix, iy), b = rh1(ix + 1, iy), c = rh1(ix, iy + 1), d = rh1(ix + 1, iy + 1); return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; };
const rfbm = (x, y) => { let a = 0.5, s = 0; for (let k = 0; k < 4; k++) { s += a * rn(x, y); x = x * 2.07 + 13.3; y = y * 2.07 + 13.3; a *= 0.5; } return s / 0.9375; };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function reliefBrut(x, y) {
  let h = 0.11 * rfbm(x * 0.22, y * 0.45) + 0.05 * rfbm(x * 0.8 + 7, y * 0.8 + 7) - 0.06;            // ondulation générale
  const paroi = ss(1.55, 2.3, Math.abs(y));                                                           // cordon de déblais au pied des parois
  h += paroi * (0.10 + 0.14 * rfbm(x * 0.5 + 3, y * 1.5 + 3));
  const c = 0.25 * Math.sin(x * 0.13 + 0.7), e = Math.abs(Math.abs(y - c) - 1.25);                     // passes du godet (2,4 m) : bourrelets aux bords
  h += 0.045 * Math.exp(-e * e / 0.012) * ss(0.3, 0.6, rfbm(x * 0.3, 5));
  h += 0.03 * ss(0.55, 0.8, rfbm(x * 1.6 + 11, y * 1.6 + 11));                                        // mottes, éclats tassés
  h += 0.16 * ss(0.62, 0.85, rfbm(x * 0.35 + 21, y * 0.6 + 21));                                      // tas de déblais échappés du godet
  h -= 0.05 * ss(0.6, 0.85, rfbm(x * 0.5 + 31, y * 0.5 + 31)) * (1 - paroi);                          // creux où l'eau de forage s'accumule
  // (v40) ornières des pneus de la chargeuse-navette, creusées dans le sol (mêmes bandes que le shader) avec bourrelet de bord
  const ypn = Math.abs(Math.abs(y + 0.25 * Math.sin(x * 0.13 + 0.7)) - 1.05), usure = 0.6 + 0.4 * rfbm(x * 0.4 + 37, 37);
  h += (-0.045 * ss(0.32, 0.18, ypn) + 0.018 * Math.exp(-((ypn - 0.36) ** 2) / 0.004)) * usure * (1 - paroi);
  return h;
}
// hauteur du sol (m) sous un point (x, z) : même carte que le vertex shader (interpolation bilinéaire)
export function hauteurSol(x, z) {
  const t = RELIEF.uMasque.value; if (!t || !RELIEF.uRelief.value) return 0;
  const Z = RELIEF.uMasqueZone.value, W = t.image.width, Hh = t.image.height, d = t.image.data;
  const u = Math.min(W - 1, Math.max(0, (x - Z.x) / (Z.z - Z.x) * W - 0.5)), v = Math.min(Hh - 1, Math.max(0, (z - Z.y) / (Z.w - Z.y) * Hh - 0.5));
  const i = Math.floor(u), j = Math.floor(v), i1 = Math.min(W - 1, i + 1), j1 = Math.min(Hh - 1, j + 1), fx = u - i, fy = v - j;
  const g = (a, b) => d[b * W + a] / 255;
  const r = (g(i, j) * (1 - fx) + g(i1, j) * fx) * (1 - fy) + (g(i, j1) * (1 - fx) + g(i1, j1) * fx) * fy;
  return r * H_ETENDUE + H_MIN;
}

// (v50) lecture lissée (B-spline cubique, 4 lectures bilinéaires) de l'état du lavage, et des cartes cuites à un canal
// (hauteur du sol, eau de forage : cases de 5 cm) dont un seuil net dessinait le bord des flaques en escalier
const LAV_LISSE = /* glsl */`
float carteLisse(sampler2D t, vec2 uv) {
  vec2 tx = 1.0 / vec2(textureSize(t, 0));
  vec2 st = uv / tx - 0.5, i = floor(st), f = st - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, p0 = (i + w1 / g0 - 0.5) * tx, p1 = (i + w3 / g1 + 1.5) * tx;
  return g0.y * (g0.x * texture2D(t, p0).r + g1.x * texture2D(t, vec2(p1.x, p0.y)).r) + g1.y * (g0.x * texture2D(t, vec2(p0.x, p1.y)).r + g1.x * texture2D(t, p1).r);
}
vec4 lavLisse(vec2 uv) {
  vec2 st = uv / uLavTexel - 0.5, i = floor(st), f = st - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, p0 = (i + w1 / g0 - 0.5) * uLavTexel, p1 = (i + w3 / g1 + 1.5) * uLavTexel;
  return g0.y * (g0.x * texture2D(uLavEtat, p0) + g1.x * texture2D(uLavEtat, vec2(p1.x, p0.y))) + g1.y * (g0.x * texture2D(uLavEtat, vec2(p0.x, p1.y)) + g1.x * texture2D(uLavEtat, p1));
}
`;

// Relief peint du sol (m), d'après p (x, y horizontaux), wet0 (mouillé d'origine), cut (fines), sl (boue). Partagé par le
// sol affiché et par le relief fin cuit pour l'eau de l'arrosage (materiauReliefFin) : l'eau suit exactement les éclats dessinés.
const RELIEF_PEINT = /* glsl */`
  // ---- relief (m) : ondulation, boue étalée, ornières de chenilles et de pneus, fissures ----
  float v = fbm(vec3(p*2.2, 1.0));
  vec2 q = p + vec2(fbm(vec3(p*0.9, 21.0)), fbm(vec3(p*0.9, 23.0)))*0.8;      // déformation : boue poussée, étalée
  float bourr = fbm(vec3(q*vec2(3.0, 7.0), 2.5));                              // bourrelets de boue plastique
  // chenilles (Cubex) : 2 bandes de 0,40 m, crampons tous les 0,17 m ; pneus de la chargeuse-navette : 2 bandes de 0,55 m, voie 2,1 m
  float ych = abs(abs(p.y + 0.15 + 0.08*sin(p.x*0.35)) - 0.78);
  float bandeC = smoothstep(0.22, 0.17, ych) * smoothstep(0.25, 0.45, fbm(vec3(p*0.5, 31.0)));
  float crampon = smoothstep(0.35, 0.5, abs(fract(p.x/0.17) - 0.5));
  float ypn = abs(abs(p.y + 0.25*sin(p.x*0.13 + 0.7)) - 1.05);
  float bandeP = smoothstep(0.29, 0.22, ypn) * smoothstep(0.3, 0.5, fbm(vec3(p*0.4, 37.0)));
  float chevron = smoothstep(0.3, 0.45, abs(fract((p.x + ypn*1.2)/0.16) - 0.5));
  float trace = max(bandeC, bandeP);
  // croûte séchée fissurée là où la boue a séché (peu mouillé, beaucoup de fines)
  float sec = smoothstep(0.5, 0.8, clamp(cut*1.2 + sl*0.6 - wet0*1.1, 0.0, 1.0)) * smoothstep(0.6, 0.75, fbm(vec3(p*0.7, 41.0)));
  float fis = (1.0 - smoothstep(0.0, 0.02, bord(q*9.0))) * sec;
  // gravier de roc fracassé (le marteau ITH fracture la roche : éclats anguleux, pas une boue fine comme au diamant)
  // cellules de Voronoï = éclats polygonaux ; F2-F1 = biseau entre les éclats
  float zoneG = clamp(smoothstep(0.45, 0.7, fbm(vec3(p*0.4, 51.0))) + 0.15 - sl*0.9 - cut*0.4, 0.0, 1.0);
  vec2 qa = p*16.0 + vec2(fbm(vec3(p*5.0, 61.0)))*0.6, qb = p*40.0;
  float ga = smoothstep(0.0, 0.2, bord(qa)), gb = smoothstep(0.0, 0.2, bord(qb));
  float ida = cel(qa).y, idb = cel(qb).y;
  float presA = step(0.95 - zoneG*0.55, ida), presB = step(0.88 - zoneG*0.45, idb);
  float grav = max(ga*presA, gb*presB*0.6);
  float grain = fbm(vec3(q*14.0, 6.0));
  float Hs = 0.02*v + 0.03*bourr*(0.25 + sl + cut*0.5) + 0.008*grain
          - 0.04*bandeC*(0.5 + 0.5*crampon) - 0.025*bandeP*(0.5 + 0.5*chevron)
          - 0.01*fis;
  // traces de bottes dans la boue autour des postes de travail (foreuse, console, rack) : semelles crantées
  float zoneB = (1.0 - smoothstep(1.5, 3.2, length((p - vec2(6.4, -0.3))*vec2(0.8, 1.0)))) * clamp(sl + cut*0.6 + wet0*0.5 + 0.25, 0.0, 1.0);
  vec2 cb = floor(p/0.42); vec2 ob = p/0.42 - cb;
  float rb = h1(vec3(cb, 4.2)), ab = (h1(vec3(cb, 5.3)) - 0.5)*2.6 + 1.57;
  vec2 lb = mat2(cos(ab), -sin(ab), sin(ab), cos(ab)) * ((ob - vec2(0.3 + 0.4*h1(vec3(cb, 6.1)), 0.3 + 0.4*h1(vec3(cb, 7.7))))*0.42);
  float sem = 1.0 - smoothstep(0.85, 1.0, length(lb/vec2(0.14, 0.05)));
  float talon = smoothstep(0.035, 0.05, abs(lb.x + 0.035));
  float botte = sem * talon * step(rb, 0.55) * zoneB * smoothstep(0.3, 0.7, fbm(vec3(p*0.9, 71.0)));
  float cran = step(0.5, fract(lb.x*55.0));
  Hs -= 0.012*botte*(0.7 + 0.3*cran);
  float H = Hs + 0.014*ga*presA*(0.5 + 0.5*ida)*(1.0 - botte) + 0.003*gb*presB*(1.0 - botte);
`;

// k : facteur d'albédo (les valeurs d'Unreal sont pour un éclairage beaucoup plus fort)
export function materiauSol(mode = 0, k = 2.6) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.25 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, RELIEF);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uv1;\nattribute vec2 uv2;\nvarying vec3 vMonde;\nvarying vec3 vDonnees;\nvarying vec3 vNm;\nvarying float vRelief;\n' + RELIEF_GLSL)
      // dénivelé : la normale suit la pente (différences finies), le sommet monte de la hauteur du relief
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  vec2 pr = (modelMatrix * vec4(position, 1.0)).xz;
  float hr = reliefSol(pr);
  ${mode === 0 ? `float dhx = (reliefSol(pr + vec2(0.08, 0.0)) - reliefSol(pr - vec2(0.08, 0.0))) / 0.16;
  float dhz = (reliefSol(pr + vec2(0.0, 0.08)) - reliefSol(pr - vec2(0.0, 0.08))) / 0.16;
  objectNormal = normalize(objectNormal + vec3(-dhx, 0.0, -dhz) * length(objectNormal));` : '// éclats et trous : déplacés seulement (840 k sommets), leurs normales restent'}
  vRelief = hr;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += hr / length(modelMatrix[1].xyz);')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMonde = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvDonnees = vec3(uv1, uv2.x);\nvNm = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMonde;\nvarying vec3 vDonnees;\nvarying vec3 vNm;\nvarying float vRelief;\nuniform sampler2D uEau;\nuniform sampler2D uMasque;\nuniform float uRelief;\nuniform vec4 uMasqueZone;\nuniform sampler2D uLavEtat;\nuniform vec4 uLavZone;\nuniform vec2 uLavTexel;\nuniform sampler2D uRocLave;\nuniform sampler2D uRocLaveH;\nfloat solH = 0.0, solK = 1.0;\n' + BRUIT + LAV_LISSE)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  // repère Unreal : x, y horizontaux (m), z vertical
  vec3 P = vec3(vMonde.x, vMonde.z, vMonde.y); vec2 p = P.xy;
  float wet = clamp(vDonnees.x,0.0,1.0), cut = clamp(vDonnees.y,0.0,1.0), sl = clamp(vDonnees.z,0.0,1.0);
  // (v46) sol arrosé au boyau : mouillé là où l'eau de la simulation est passée (il sèche lentement).
  // (v50) lecture lissée et seuil irrégulier : le bord du mouillé ne suit plus les cases du calcul, et le sol sèche par plaques.
  float arrose = 0.0, pellicule = 0.0, wet0 = wet, aNu = 0.0;
  { vec2 ul = (p - uLavZone.xy) * uLavZone.zw;
    if (uLavZone.z > 0.0 && ul.x > 0.0 && ul.y > 0.0 && ul.x < 1.0 && ul.y < 1.0) {
      vec4 lvL = lavLisse(ul); float hum = lvL.b, seuil = 0.12 + 0.42*fbm(vec3(p*5.0, 81.0)) + 0.14*n3(vec3(p*38.0, 83.0));
      arrose = smoothstep(seuil, seuil + 0.22, hum);
      pellicule = arrose * smoothstep(0.8, 0.97, hum);          // les deux premières minutes : l'eau luit encore entre les grains
      // (v55) roc mis à nu : le jet a emporté les cuttings et la poussière (bords irréguliers, comme le mouillé)
      aNu = arrose * (1.0 - smoothstep(0.0004, 0.0025 + 0.002*fbm(vec3(p*6.0, 87.0)), lvL.r));
    } }
  vec3 col; float rug;
  ${mode === 0 ? `
${RELIEF_PEINT}
  // ---- couleurs : résidus de forage gris pâle, roche foncée, boue grise ----
  vec3 base = vec3(0.034, 0.0335, 0.033) * mix(0.75, 1.25, v);                   // roc concassé compacté
  vec3 fines = vec3(0.060, 0.061, 0.062) * mix(0.8, 1.2, fbm(vec3(p*7.0, 2.0)));  // sable de forage gris pâle
  vec3 boue = vec3(0.050, 0.050, 0.048) * mix(0.75, 1.25, bourr);                 // boue de forage grise
  float brun = smoothstep(0.55, 0.8, fbm(vec3(p*0.6, 9.0)));
  base = mix(base, base*vec3(1.15,1.0,0.82), brun*0.6);
  col = mix(base, fines, clamp(cut*0.9 + 0.25*smoothstep(0.4,0.7,fbm(vec3(p*0.35, 13.0))), 0.0, 1.0));
  // éclats : roc foncé à gris moyen, arêtes plus claires (fraîchement cassées), poussiérés de fines
  vec3 roc = mix(vec3(0.012, 0.0125, 0.013), vec3(0.06, 0.06, 0.062), fract(ida*7.3)) * mix(0.8, 1.2, n3(vec3(qa*3.0, 8.0)));
  roc = mix(roc, fines*0.9, cut*0.3);
  vec3 rocB = mix(vec3(0.015), vec3(0.055), idb);
  col = mix(col, rocB, gb*presB*0.45*(1.0 - ga*presA));
  col = mix(col, roc, ga*presA);
  col = mix(col, boue, sl*(1.0 - grav*0.5));
  col = mix(col, col*0.78, trace*0.5);                    // ornières : boue tassée, plus foncée
  col = mix(col, col*0.6, fis);                           // fissures
  // eau : flaques laiteuses dans les creux (ornières, autour des collets), les éclats en émergent
  // eau de forage : coule du collet en cours de forage vers les creux (carte cuite par Chantier.majReliefSol)
  vec2 uvm = clamp((p - uMasqueZone.xy) / (uMasqueZone.zw - uMasqueZone.xy), 0.0, 1.0);
  float eau = carteLisse(uEau, uvm);
  float hrL = uRelief * (carteLisse(uMasque, uvm) * ${H_ETENDUE.toFixed(2)} + ${H_MIN.toFixed(2)});   // hauteur du sol lissée (m)
  col = mix(col, col*0.8, botte);
  // (v41) l'air du marteau souffle une poussière grise pâle qui se dépose sur les bosses sèches ; les creux restent humides et foncés
  float sechesse = smoothstep(0.03, 0.14, vRelief) * (1.0 - sl) * (1.0 - eau);
  col = mix(col, fines*1.15, sechesse*0.55*(1.0 - ga*presA*0.5));
  wet = max(wet, smoothstep(-0.01, -0.06, vRelief)*0.7);
  float w = clamp(max(max(wet, sl*0.85), eau) + (fbm(vec3(p*1.2, 5.0))-0.5)*0.9 + 0.1 + trace*0.25 + botte*0.3, 0.0, 1.0);
  // (v50) bords des flaques adoucis selon la taille du pixel : un seuil net sur un relief plus fin que le pixel crénelait.
  // Seuls les gros éclats émergent d'une flaque, et seulement de près : les petits (2,5 cm, presque carrés) y dessinaient
  // des reflets en damier, et de loin tout éclat plus petit que quelques pixels fourmillait.
  float pxm = max(fwidth(p.x), fwidth(p.y)), loin = smoothstep(0.004, 0.011, pxm);          // m par pixel
  float Hfl = mix(Hs + 0.014*ga*presA*(0.5 + 0.5*ida)*(1.0 - botte), Hs, loin);
  float aF = w*0.8 + (0.02 - Hs)*9.0 + trace*0.15 - hrL*6.0, lF = max(0.03, fwidth(aF)*0.7), lH = max(0.0075, fwidth(Hfl)*0.7);
  float flaque = smoothstep(0.83 - lF, 0.83 + lF, aF) * clamp(sl + wet + trace*0.8, 0.0, 1.0);
  flaque *= 1.0 - smoothstep(0.0275 - lH, 0.0275 + lH, Hfl);
  flaque = max(flaque, smoothstep(0.45, 0.75, eau) * (1.0 - smoothstep(0.02, 0.04, Hfl - Hs)));   // filet d'eau, éclats émergés
  // (v55) roc de fond lavé : scan de roc gris (Poly Haven, CC0) à l'échelle 1,2 m, désaturé et ramené aux teintes du
  // roc concassé ; ses creux et fissures sont ceux du relief (solH plus bas) et gardent un peu de fines grises.
  float rlH = 0.5, rlNu = 0.0;
  if (aNu > 0.001) {
    vec2 ur = p / 1.2 + vec2(0.37, 0.11);
    vec3 rc = texture2D(uRocLave, ur).rgb; rlH = texture2D(uRocLaveH, ur).r;
    float lum = dot(rc, vec3(0.2126, 0.7152, 0.0722));
    vec3 rocNu = mix(vec3(lum), rc, 0.25) * vec3(0.095, 0.096, 0.1) * mix(0.85, 1.15, fbm(vec3(p*0.8, 91.0)));
    rocNu = mix(rocNu, fines*0.95, smoothstep(0.45, 0.2, rlH) * 0.6);   // fines restées dans les creux
    rlNu = aNu;
    col = mix(col, rocNu, aNu);
  }
  // (v50) l'arrosage mouille le sol sans y peindre de flaque : l'eau qui reste est celle du calcul (arrosage.js)
  w = max(w, arrose);
  col *= mix(1.0, 0.6, w);
  col *= mix(1.0, 0.7, arrose);                                     // (v51) poussière de roc détrempée : nettement plus foncée
  rug = mix(0.95, 0.45, w);
  rug = mix(rug, 0.3, arrose*0.6);
  rug = mix(rug, mix(0.75, 0.35, w), ga*presA);
  rug = mix(rug, mix(0.3, 0.2, ga*presA), pellicule*0.85);
  rug = clamp(rug * mix(1.0, mix(0.85, 1.15, n3(vec3(p*120.0, 0.0))), 1.0 - smoothstep(0.002, 0.006, pxm)), 0.0, 1.0);   // grain fin : de près seulement
  rug = mix(rug, 0.1 + 0.08*n3(vec3(p*9.0, 3.0)), flaque); col = mix(col, vec3(0.042, 0.041, 0.036), flaque*0.8);   // eau grise laiteuse chargée de fines
  // (v50) relief qui dévie les reflets. Avant : solH = H × (1 − flaque), dont la pente se calcule par blocs de 2 × 2 pixels ;
  // au bord d'une flaque la hauteur tombait à zéro en quelques pixels, et ce bord (un miroir) se dessinait en escalier.
  // Maintenant la flaque atténue la pente (solK) sans creuser de marche, et les détails plus fins que le pixel
  // (grain, fissures, crans des semelles, biseau des éclats) s'effacent avant de fourmiller.
  float presGros = 1.0 - smoothstep(0.005, 0.012, pxm), presFin = 1.0 - smoothstep(0.002, 0.005, pxm);
  solH = Hs - (1.0 - presGros)*0.008*grain + (1.0 - presFin)*(0.01*fis + 0.0036*botte*cran)
       + (0.014*ga*presA*(0.5 + 0.5*ida)*presGros + 0.003*gb*presB*presFin)*(1.0 - botte);
  solK = 1.0 - flaque;
  solH = mix(solH, solH*0.35 + (rlH - 0.5)*0.012*presGros + (rlH - 0.5)*0.004*(1.0 - presGros), rlNu);   // relief du roc lavé
  rug = mix(rug, mix(0.55, 0.32, arrose) + (0.5 - rlH)*0.15, rlNu*0.8);` : mode === 1 ? `
  vec3 p3 = P;
  float id = h1(floor(P*25.0) + 0.37);
  float v = fbm(p3*60.0);
  col = mix(vec3(0.014,0.0145,0.016), vec3(0.075,0.075,0.078), clamp(id*0.8 + v*0.4 - 0.1, 0.0, 1.0));
  col = mix(col, col*vec3(1.2,1.05,0.85), smoothstep(0.7,0.9,n3(p3*30.0))*0.5);
  float fi = smoothstep(0.45, 0.75, fbm(p3*45.0 + 3.0)) * (0.35 + 0.4*cut);
  col = mix(col, vec3(0.055,0.056,0.058), fi);
  float w = clamp(wet + (n3(p3*20.0)-0.5)*0.4, 0.0, 1.0);
  col *= mix(1.0, 0.65, w);
  rug = mix(mix(0.7, 0.5, id), 0.2, w);` : `
  float d = clamp((-P.z) / 0.25, 0.0, 1.0);
  col = mix(vec3(0.012), vec3(0.002), d) * mix(0.7, 1.3, fbm(P*40.0));
  rug = 0.75;`}
  diffuseColor.rgb = col * ${k.toFixed(2)};
  roughnessFactor = rug;`)
      // relief du sol par dérivées écran (bump), estompé au loin pour éviter le scintillement
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec2 dH = vec2(dFdx(solH), dFdy(solH)) * solK * (1.0 - smoothstep(6.0, 14.0, length(vViewPosition)));
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
    normal = normalize(abs(det)*normal - sign(det)*(dH.x*r1 + dH.y*r2));
  }`);
  };
  m.customProgramCacheKey = () => 'sol' + mode;
  return m;
}

/**
 * (v50) Matériau qui « cuit » le relief fin du sol vu de dessus (éclats, grain, fissures, traces de bottes : tout ce que
 * le shader peint à moins de 2 cm), pour que l'eau de l'arrosage coule entre les éclats dessinés. Sortie : r = hauteur,
 * g, b = pentes en x et en z (codage h0, etendue, pente : celui de rendu-lavage.js). mpp : mètres par pixel de la cible.
 * La caméra regarde vers le bas, le haut de l'image vers −z.
 */
export function materiauReliefFin({ h0, etendue, pente }, mpp) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`attribute vec2 uv1; attribute vec2 uv2; varying vec3 vMonde; varying vec3 vDonnees;
      void main() { vec4 pm = modelMatrix * vec4(position, 1.0); vMonde = pm.xyz; vDonnees = vec3(uv1, uv2.x); gl_Position = projectionMatrix * viewMatrix * pm; }`,
    fragmentShader: /* glsl */`varying vec3 vMonde; varying vec3 vDonnees;
      ${BRUIT}
      void main() {
        vec2 p = vMonde.xz;
        float wet0 = clamp(vDonnees.x, 0.0, 1.0), cut = clamp(vDonnees.y, 0.0, 1.0), sl = clamp(vDonnees.z, 0.0, 1.0);
        ${RELIEF_PEINT}
        float fin = 0.008*grain - 0.01*fis - 0.012*botte*(0.7 + 0.3*cran) + (H - Hs);
        gl_FragColor = vec4(clamp((fin - (${h0.toFixed(4)})) / ${etendue.toFixed(4)}, 0.0, 1.0),
          clamp(0.5 + dFdx(fin) / ${(mpp * pente).toFixed(6)}, 0.0, 1.0), clamp(0.5 - dFdy(fin) / ${(mpp * pente).toFixed(6)}, 0.0, 1.0), 1.0);
      }`,
  });
}
