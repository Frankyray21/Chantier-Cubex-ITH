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
  uMasque: { value: null },                          // R = 1 : relief permis ; 0 : sol plat (objet posé)
  uMasqueZone: { value: new THREE.Vector4(-0.5, -3.0, 37.5, 3.0) },   // xmin, zmin, xmax, zmax (m, repère three)
  uRelief: { value: 0 },                              // 0 tant que le masque n'est pas prêt
};
const RELIEF_GLSL = /* glsl */`
uniform sampler2D uMasque; uniform vec4 uMasqueZone; uniform float uRelief;
float rh1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rn(vec2 x){ vec2 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(rh1(i), rh1(i+vec2(1,0)), f.x), mix(rh1(i+vec2(0,1)), rh1(i+vec2(1,1)), f.x), f.y); }
float rfbm(vec2 p){ float a = 0.5, s = 0.0; for (int k = 0; k < 4; k++) { s += a*rn(p); p = p*2.07 + 13.3; a *= 0.5; } return s/0.9375; }
// hauteur du relief (m) en (x, z) three
float reliefBrut(vec2 p){
  float y = p.y;
  float h = 0.11*rfbm(p*vec2(0.22, 0.45)) + 0.05*rfbm(p*0.8 + 7.0) - 0.06;          // ondulation générale
  float paroi = smoothstep(1.55, 2.3, abs(y));                                       // cordon de déblais au pied des parois
  h += paroi * (0.10 + 0.14*rfbm(p*vec2(0.5, 1.5) + 3.0));
  float c = 0.25*sin(p.x*0.13 + 0.7);                                                 // passes du godet (2,4 m), bourrelets aux bords
  float e = abs(abs(y - c) - 1.25);
  h += 0.045*exp(-e*e/0.012) * smoothstep(0.3, 0.6, rfbm(vec2(p.x*0.3, 5.0)));
  h += 0.03*smoothstep(0.55, 0.8, rfbm(p*1.6 + 11.0));                                // mottes, éclats tassés
  h += 0.16*smoothstep(0.62, 0.85, rfbm(p*vec2(0.35, 0.6) + 21.0));                 // tas de déblais échappés du godet
  h -= 0.05*smoothstep(0.6, 0.85, rfbm(p*0.5 + 31.0)) * (1.0 - paroi);               // creux où l'eau de forage s'accumule
  return h;
}
float masqueSol(vec2 p){
  vec2 uv = (p - uMasqueZone.xy) / (uMasqueZone.zw - uMasqueZone.xy);
  return texture2D(uMasque, clamp(uv, 0.0, 1.0)).r;
}
float reliefSol(vec2 p){ return uRelief * reliefBrut(p) * masqueSol(p); }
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
      .replace('#include <common>', '#include <common>\nvarying vec3 vMonde;\nvarying vec3 vDonnees;\nvarying vec3 vNm;\nvarying float vRelief;\nfloat solH = 0.0;\n' + BRUIT)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  // repère Unreal : x, y horizontaux (m), z vertical
  vec3 P = vec3(vMonde.x, vMonde.z, vMonde.y); vec2 p = P.xy;
  float wet = clamp(vDonnees.x,0.0,1.0), cut = clamp(vDonnees.y,0.0,1.0), sl = clamp(vDonnees.z,0.0,1.0);
  vec3 col; float rug;
  ${mode === 0 ? `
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
  float sec = smoothstep(0.5, 0.8, clamp(cut*1.2 + sl*0.6 - wet*1.1, 0.0, 1.0)) * smoothstep(0.6, 0.75, fbm(vec3(p*0.7, 41.0)));
  float fis = (1.0 - smoothstep(0.0, 0.02, bord(q*9.0))) * sec;
  // gravier de roc fracassé (le marteau ITH fracture la roche : éclats anguleux, pas une boue fine comme au diamant)
  // cellules de Voronoï = éclats polygonaux ; F2-F1 = biseau entre les éclats
  float zoneG = clamp(smoothstep(0.45, 0.7, fbm(vec3(p*0.4, 51.0))) + 0.15 - sl*0.9 - cut*0.4, 0.0, 1.0);
  vec2 qa = p*16.0 + vec2(fbm(vec3(p*5.0, 61.0)))*0.6, qb = p*40.0;
  float ga = smoothstep(0.0, 0.2, bord(qa)), gb = smoothstep(0.0, 0.2, bord(qb));
  float ida = cel(qa).y, idb = cel(qb).y;
  float presA = step(0.95 - zoneG*0.55, ida), presB = step(0.88 - zoneG*0.45, idb);
  float grav = max(ga*presA, gb*presB*0.6);
  float Hs = 0.02*v + 0.03*bourr*(0.25 + sl + cut*0.5) + 0.008*fbm(vec3(q*14.0, 6.0))
          - 0.04*bandeC*(0.5 + 0.5*crampon) - 0.025*bandeP*(0.5 + 0.5*chevron)
          - 0.01*fis;
  float H = Hs + 0.014*ga*presA*(0.5 + 0.5*ida) + 0.003*gb*presB;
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
  float w = clamp(max(wet, sl*0.85) + (fbm(vec3(p*1.2, 5.0))-0.5)*0.9 + 0.1 + trace*0.25, 0.0, 1.0);
  float flaque = smoothstep(0.80, 0.86, w*0.8 + (0.02 - Hs)*9.0 + trace*0.15 - vRelief*6.0) * clamp(sl + wet + trace*0.8, 0.0, 1.0);
  flaque *= 1.0 - smoothstep(0.02, 0.035, H);
  col *= mix(1.0, 0.6, w);
  rug = mix(0.95, 0.45, w);
  rug = mix(rug, mix(0.75, 0.35, w), ga*presA);
  rug = clamp(rug * mix(0.85, 1.15, n3(vec3(p*120.0, 0.0))), 0.0, 1.0);
  rug = mix(rug, 0.06, flaque); col = mix(col, vec3(0.042, 0.041, 0.036), flaque*0.8);   // eau grise laiteuse chargée de fines
  solH = H * (1.0 - flaque);` : mode === 1 ? `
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
    vec2 dH = vec2(dFdx(solH), dFdy(solH)) * (1.0 - smoothstep(6.0, 14.0, length(vViewPosition)));
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
    normal = normalize(abs(det)*normal - sign(det)*(dH.x*r1 + dH.y*r2));
  }`);
  };
  m.customProgramCacheKey = () => 'sol' + mode;
  return m;
}
