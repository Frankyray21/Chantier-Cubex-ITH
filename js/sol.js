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
`;

// k : facteur d'albédo (les valeurs d'Unreal sont pour un éclairage beaucoup plus fort)
export function materiauSol(mode = 0, k = 2.6) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.25 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uv1;\nattribute vec2 uv2;\nvarying vec3 vMonde;\nvarying vec3 vDonnees;\nvarying vec3 vNm;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMonde = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvDonnees = vec3(uv1, uv2.x);\nvNm = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMonde;\nvarying vec3 vDonnees;\nvarying vec3 vNm;\n' + BRUIT)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  // repère Unreal : x, y horizontaux (m), z vertical
  vec3 P = vec3(vMonde.x, vMonde.z, vMonde.y); vec2 p = P.xy;
  float wet = clamp(vDonnees.x,0.0,1.0), cut = clamp(vDonnees.y,0.0,1.0), sl = clamp(vDonnees.z,0.0,1.0);
  vec3 col; float rug;
  ${mode === 0 ? `
  float v = fbm(vec3(p*2.2, 1.0));
  vec3 base = vec3(0.024, 0.0235, 0.023) * mix(0.75, 1.25, v);
  vec3 fines = vec3(0.045, 0.046, 0.047) * mix(0.8, 1.2, fbm(vec3(p*7.0, 2.0)));
  vec3 boue = vec3(0.055, 0.055, 0.053) * mix(0.9, 1.1, fbm(vec3(p*1.5, 3.0)));
  float brun = smoothstep(0.55, 0.8, fbm(vec3(p*0.6, 9.0)));
  base = mix(base, base*vec3(1.15,1.0,0.82), brun*0.6);
  col = mix(base, fines, cut*0.85);
  vec2 v1 = cel(p*38.0);
  float cail = smoothstep(0.36, 0.2, v1.x) * step(0.7 - 0.4*cut, v1.y) * smoothstep(0.3,0.6,fbm(vec3(p*6.0,4.0)));
  col = mix(col, col*mix(0.7, 1.25, v1.y), cail*0.3*(1.0-sl));
  col = mix(col, boue, sl);
  float w = clamp(max(wet, sl*0.85) + (fbm(vec3(p*1.2, 5.0))-0.5)*0.9 + 0.12, 0.0, 1.0);
  col *= mix(1.0, 0.6, w);
  rug = mix(0.95, 0.5, w);
  float miroir = smoothstep(0.62, 0.72, fbm(vec3(p*1.8, 11.0))) * clamp(sl + wet*0.6, 0.0, 1.0);
  rug = mix(rug, 0.3, miroir); col *= mix(1.0, 0.8, miroir);
  rug = clamp(rug * mix(0.85, 1.15, n3(vec3(p*120.0, 0.0))), 0.0, 1.0);` : mode === 1 ? `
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
  roughnessFactor = rug;`);
  };
  m.customProgramCacheKey = () => 'sol' + mode;
  return m;
}
