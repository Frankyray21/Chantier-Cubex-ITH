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
uniform sampler2D tEtat, tFond;
uniform vec4 uZone;      // x0, z0, 1/largeur, 1/profondeur
uniform vec2 uTexel;     // 1/nx, 1/nz
uniform float uPas;      // côté d'une case (m)
uniform float uDecal;
vec2 uvZone(vec3 pm) { return (pm.xz - uZone.xy) * uZone.zw; }
float hSol(vec2 uv) { return texture2D(tFond, uv).r + texture2D(tEtat, uv).r; }
float hEau(vec2 uv) { vec4 e = texture2D(tEtat, uv); return texture2D(tFond, uv).r + e.r + e.g; }
`;

export class CoucheLavage {
  /**
   * @param {object} o  textures : { boue, boueN, cuttings, cuttingsN } (répétées, 2,6 m et 1,3 m par tuile) ;
   *   (+ boueR, cuttingsR : rugosité) ;
   *   recouvre : false = le maillage dessine aussi le sol dur (bac à sable) ; true = seulement là où il y a des
   *   cuttings, par-dessus le sol du jeu ; subdivisions : sommets de la grille d'affichage par côté ;
   *   centres : un sommet au centre de chaque case (la couche suit alors exactement le sol dur donné à la simulation) ;
   *   decal : en mode recouvre, la couche est dessinée ce peu plus haut (m) pour ne pas se battre avec le sol du jeu ;
   *   couvert : Float32Array, une valeur par case : hauteur (m) du dessus d'un boyau ou d'un câble posé là (0 : rien).
   *   La couche et l'eau ne sont pas dessinées sous lui tant qu'elles sont plus basses (elles restent dans le calcul).
   */
  constructor(THREE, sim, renderer, o = {}) {
    this.THREE = THREE; this.sim = sim; this.couvert = o.couvert || null;
    const { nx, nz, pas } = sim, n = nx * nz;
    const lin = renderer.capabilities.isWebGL2 && renderer.extensions.has('OES_texture_float_linear');
    this.demi = !lin;   // sans filtrage des flottants 32 bits : demi-flottants (filtrage garanti en WebGL 2)
    const T = this.demi ? THREE.HalfFloatType : THREE.FloatType, Tab = this.demi ? Uint16Array : Float32Array;
    this.etat = new Tab(n * 4); this.fond = new Tab(n * 4);
    const tex = d => { const t = new THREE.DataTexture(d, nx, nz, THREE.RGBAFormat, T); t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t; };
    this.tEtat = tex(this.etat); this.tFond = tex(this.fond);
    this.uniforms = {
      tEtat: { value: this.tEtat }, tFond: { value: this.tFond },
      uZone: { value: new THREE.Vector4(sim.x0, sim.z0, 1 / (nx * pas), 1 / (nz * pas)) },
      uTexel: { value: new THREE.Vector2(1 / nx, 1 / nz) }, uPas: { value: pas }, uTemps: { value: 0 },
      tBoue: { value: o.textures?.boue || null }, tBoueN: { value: o.textures?.boueN || null },
      tCut: { value: o.textures?.cuttings || null }, tCutN: { value: o.textures?.cuttingsN || null },
      tBoueR: { value: o.textures?.boueR || null }, tCutR: { value: o.textures?.cuttingsR || null },
      uTon: { value: new THREE.Vector2(o.tonSol ?? 1, o.tonCuttings ?? 1) }, uDecal: { value: o.recouvre ? (o.decal ?? 0.0015) : 0 },
    };
    const sub = o.subdivisions || Math.min(nx, 220), L = nx * pas, P = nz * pas;
    const grille = () => { const g = o.centres ? new THREE.PlaneGeometry(L - pas, P - pas, nx - 1, nz - 1) : new THREE.PlaneGeometry(L, P, sub, Math.round(sub * P / L)); g.rotateX(-Math.PI / 2); g.translate(sim.x0 + L / 2, 0, sim.z0 + P / 2); return g; };
    this.groupe = new THREE.Group(); this.groupe.name = 'Lavage';
    this.sol = new THREE.Mesh(grille(), this._matSol(!!o.recouvre)); this.sol.name = 'Lavage_Cuttings'; this.sol.receiveShadow = true; this.sol.frustumCulled = false;
    this.eau = new THREE.Mesh(grille(), this._matEau()); this.eau.name = 'Lavage_Eau'; this.eau.renderOrder = 3; this.eau.frustumCulled = false; this.eau.receiveShadow = true;
    this.groupe.add(this.sol, this.eau);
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

  _matEau() {
    const THREE = this.THREE, U = this.uniforms;
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.0 });
    m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4;
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMondeL;\n' + GLSL_COMMUN)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec3 pm = (modelMatrix * vec4(position, 1.0)).xyz; transformed.y += hEau(uvZone(pm)) + 0.0004 + uDecal; }`)
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMondeL = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vMondeL;
uniform sampler2D tCutN;
uniform float uTemps;
vec2 lvUv; float lvEcume = 0.0;
${GLSL_COMMUN}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
  lvUv = uvZone(vMondeL);
  vec4 lvE = texture2D(tEtat, lvUv); vec4 lvF = texture2D(tFond, lvUv);
  float lvProf = lvE.g;
  if (lvProf < 0.00025 || lvE.r + lvE.g < lvF.a - 0.004) discard;
  float lvVit = length(lvF.gb);
  float lvCharge = clamp(lvE.a * 2.2, 0.0, 1.0);
  // eau de forage : grise laiteuse, vite opaque ; plus claire quand elle porte du gravier
  vec3 lvCol = mix(vec3(0.215, 0.205, 0.18), vec3(0.27, 0.262, 0.24), lvCharge);
  float lvBruit = texture2D(tCutN, vMondeL.xz * 0.9 - lvF.gb * uTemps * 0.6).b;
  lvEcume = smoothstep(0.7, 1.7, lvVit + (lvBruit - 0.75) * 1.2) * smoothstep(0.0005, 0.003, lvProf);
  lvCol = mix(lvCol, vec3(0.5, 0.51, 0.52), lvEcume * 0.6);
  diffuseColor.rgb = lvCol;
  diffuseColor.a = smoothstep(0.00025, 0.0022, lvProf) * mix(0.5, 0.97, max(smoothstep(0.0015, 0.02, lvProf), max(lvCharge * 0.8, lvEcume)));`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(0.06, 0.5, lvEcume);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec2 ex = vec2(uTexel.x, 0.0), ez = vec2(0.0, uTexel.y);
    vec3 nW = normalize(vec3(hEau(lvUv - ex) - hEau(lvUv + ex), 2.0 * uPas, hEau(lvUv - ez) - hEau(lvUv + ez)));
    // rides entraînées par le courant (deux phases fondues, pour ne jamais étirer la texture)
    vec2 cour = texture2D(tFond, lvUv).gb; float vit = length(cour);
    float p0 = fract(uTemps * 0.7), p1 = fract(uTemps * 0.7 + 0.5);
    vec2 base = vMondeL.xz * 2.3;
    vec3 r0 = texture2D(tCutN, base - cour * p0 * 0.9).xyz * 2.0 - 1.0, r1 = texture2D(tCutN, base + 0.37 - cour * p1 * 0.9).xyz * 2.0 - 1.0;
    vec3 ri = mix(r0, r1, abs(1.0 - 2.0 * p0));
    float amp = 0.02 + 0.45 * smoothstep(0.03, 0.7, vit);
    nW = normalize(vec3(nW.x + ri.x * amp, nW.y, nW.z + ri.y * amp));
    normal = normalize(mat3(viewMatrix) * nW);
  }`);
    };
    m.customProgramCacheKey = () => 'lavage-eau';
    return m;
  }

  /** Recopie l'état de la simulation dans les textures. tout : aussi le sol dur (à refaire s'il change). */
  maj(temps, tout = false) {
    const { sim, etat, fond } = this, { s, w, c, mouille, b, u, v } = sim, n = sim.nx * sim.nz;
    this.uniforms.uTemps.value = temps;
    if (this.demi) {
      const h = this.THREE.DataUtils.toHalfFloat;
      for (let k = 0, q = 0; k < n; k++, q += 4) {
        const wk = w[k]; etat[q] = h(s[k]); etat[q + 1] = h(wk); etat[q + 2] = h(mouille[k]); etat[q + 3] = h(wk > 1e-6 ? Math.min(1, c[k] / wk) : 0);
        if (tout) { fond[q] = h(b[k]); fond[q + 3] = h(this.couvert ? this.couvert[k] : 0); } fond[q + 1] = h(u[k]); fond[q + 2] = h(v[k]);
      }
    } else {
      for (let k = 0, q = 0; k < n; k++, q += 4) {
        const wk = w[k]; etat[q] = s[k]; etat[q + 1] = wk; etat[q + 2] = mouille[k]; etat[q + 3] = wk > 1e-6 ? Math.min(1, c[k] / wk) : 0;
        if (tout) { fond[q] = b[k]; fond[q + 3] = this.couvert ? this.couvert[k] : 0; } fond[q + 1] = u[k]; fond[q + 2] = v[k];
      }
    }
    this.tEtat.needsUpdate = true; this.tFond.needsUpdate = true;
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
        ta[n] = 0.012 + 0.022 * c * e; al[n] = (n / this.nG < force ? 0.95 : 0) * Math.min(1, f * 8);
      } else {             // panache : monte et s'étale
        const vie = 0.9 + 0.9 * c, f = (a + temps / vie) % 1, ang = dir + (b + e - 1) * ouv, r = 0.1 + (0.25 + 0.7 * e) * f;
        p[3 * n] = x + Math.cos(ang) * r; p[3 * n + 1] = y + 0.05 + (0.25 + 0.5 * c) * f; p[3 * n + 2] = z + Math.sin(ang) * r;
        ta[n] = 0.2 + 0.5 * f; al[n] = (eau ? 0.1 : 0.22) * force * Math.sin(Math.PI * f);
      }
    }
    const A = this.points.geometry.attributes; A.position.needsUpdate = true; A.aTaille.needsUpdate = true; A.aAlpha.needsUpdate = true;
  }
}
