// rendu-jet.js — (v51) jet de la lance d'arrosage.
// Le filet d'eau garde la mémoire du geste : chaque tranche d'eau quitte la buse avec la visée du moment et suit sa
// propre trajectoire. Le jet se courbe donc quand on balaie, son front avance quand on ouvre la vanne et sa queue finit
// de tomber quand on la ferme : l'eau arrive au sol un temps de vol après avoir quitté la buse (maj() renvoie où).
// Près de la buse le filet est lisse comme du verre ; plus loin il blanchit et se défait. Autour de lui : gouttes
// étirées par leur vitesse, éclaboussures et brume à l'arrivée, grains de gravier arrachés par le jet. Les gouttes, la
// brume et les grains sont de vraies particules (position, vitesse, durée) : elles ne suivent pas le jet quand il
// bouge, elles tombent où elles ont été lancées. Les grains qui se posent rejoignent la couche du calcul (lavage.js),
// qui porte déjà leur volume : rien n'est créé ni perdu.
// THREE est passé en paramètre : le module sert tel quel au jeu du chantier Cubex et au simulateur DU.

const G = -9.81, NH = 160;
const GOUTTE = 0, BRUME = 1, GRAIN = 2;

export class JetLance {
  /**
   * @param {object} o  sol(x, z) : hauteur du sol (m) ; ondes : texture de bruits (textureOndes de rendu-lavage.js) ;
   *   vitesse : vitesse de l'eau à la buse (m/s) ; gouttes, brume, grains : nombres de particules ;
   *   debitGouttes : gouttes par seconde autour du filet ; eclabousse : gouttes par seconde à l'arrivée.
   */
  constructor(THREE, o = {}) {
    this.THREE = THREE; this.vitesse = o.vitesse ?? 14; this.sol = o.sol || (() => 0);
    this.nG = o.gouttes ?? 1500; this.nB = o.brume ?? 70; this.nS = o.grains ?? 500; this.n = this.nG + this.nB + this.nS;
    this.debitGouttes = o.debitGouttes ?? 420; this.eclabousse = o.eclabousse ?? 950;
    this.temps = 0;
    // mémoire du geste : une entrée par image (buse, vitesse de départ, durée du vol, vanne)
    this.hT = new Float64Array(NH); this.hB = new Float32Array(NH * 3); this.hV = new Float32Array(NH * 3); this.hD = new Float32Array(NH); this.hE = new Uint8Array(NH);
    this.hi = -1; this.hn = 0;
    this.chute = { actif: false, x: 0, y: 0, z: 0, dx: 1, dz: 0, pousse: 1, objet: false, portee: true, vx: 0, vy: 0, vz: 0 };
    this._tr = { on: false, objet: false, portee: true, bx: 0, by: 0, bz: 0, vx: 0, vy: 0, vz: 0, D: 0 };
    this._alea = 0x1f2e3d4c; this.accG = 0; this.accE = 0; this.accB = 0; this.accS = 0;
    this.groupe = new THREE.Group(); this.groupe.name = 'Jet';
    this._filetInit(o.ondes); this._particulesInit(); this._couronneInit(o.ondes);
  }

  rnd() { let t = (this._alea = (this._alea + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

  // ---------- filet d'eau ----------
  _filetInit(ondes) {
    const THREE = this.THREE, SEG = this.SEG = 46, COT = this.COT = 10, nv = (SEG + 1) * (COT + 1);
    this.fPos = new Float32Array(nv * 3); this.fNor = new Float32Array(nv * 3); this.fJet = new Float32Array(nv * 3);
    const uv = new Float32Array(nv * 2), idx = [];
    for (let s = 0; s <= SEG; s++) for (let k = 0; k <= COT; k++) { uv[(s * (COT + 1) + k) * 2] = k / COT; uv[(s * (COT + 1) + k) * 2 + 1] = s / SEG; }
    for (let s = 0; s < SEG; s++) for (let k = 0; k < COT; k++) { const a = s * (COT + 1) + k, b = a + 1, c = a + COT + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.fPos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.fNor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aJet', new THREE.BufferAttribute(this.fJet, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 2.0 });
    const U = { tOndes: { value: ondes || null } };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aJet; varying vec3 vJet; varying float vTour;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvJet = aJet; vTour = uv.x;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vJet; varying float vTour; uniform sampler2D tOndes;\nfloat ljBlanc = 0.0; vec4 ljB2;')
        .replace('#include <map_fragment>', `#include <map_fragment>
  // vJet : distance à la buse (m), instant du départ (s), tranche encore en l'air. Le motif voyage avec l'eau.
  float ljMousse = smoothstep(0.03, 0.35, vJet.x);                            // verre au sortir de la buse, blanc dès 30 cm
  vec2 ljQ = vec2(vJet.y * 62.0, vTour);
  vec4 ljB1 = texture2D(tOndes, ljQ); ljB2 = texture2D(tOndes, ljQ * vec2(2.0, 2.0) + 0.37);
  float ljFace = abs(dot(normalize(vNormal), normalize(vViewPosition)));      // 1 au milieu du filet, 0 au bord
  // le filet se défait : son bord est rongé de plus en plus loin de la buse
  float ljRonge = 0.62 * smoothstep(0.35, 3.2, vJet.x) * (0.3 + 1.4 * ljB1.a);
  float ljCorps = smoothstep(ljRonge, ljRonge + 0.28, ljFace + (ljB2.a - 0.5) * 0.55 * ljMousse);
  ljBlanc = ljMousse * (0.6 + 0.4 * ljB2.a);
  // l'eau blanche renvoie la lumière dans tous les sens (bulles, gouttes) : plus claire qu'une surface mate
  // l'eau claire renvoie ce qu'il y a derrière (réfraction) : claire sur un sol clair, jamais une tige grise ; un trait
  // lumineux court au milieu du filet (lentille cylindrique)
  diffuseColor.rgb = mix(vec3(0.55, 0.57, 0.6) + 0.9 * pow(ljFace, 8.0), vec3(1.9, 1.93, 1.95), ljBlanc);
  diffuseColor.a = vJet.z * ljCorps * mix(0.3 + 0.6 * pow(1.0 - ljFace, 2.0), 0.7 + 0.3 * ljB1.b, ljMousse);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(0.06, 0.5, ljBlanc);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(normal + vec3(ljB2.rg - 0.5, 0.0) * (0.3 + 1.1 * ljBlanc));')
        // les reflets ne sont pas atténués par la transparence (le verre brille même là où on voit au travers)
        .replace('#include <opaque_fragment>', `{
    vec3 ljSp = min(totalSpecular, vec3(5.0)) * vJet.z * ljCorps;
    float ljA = diffuseColor.a, ljLs = clamp(dot(ljSp, vec3(0.2126, 0.7152, 0.0722)) * 1.6, 0.0, 1.0), ljAo = ljA + (1.0 - ljA) * ljLs;
    outgoingLight = (totalDiffuse * ljA + ljSp + totalEmissiveRadiance) / max(ljAo, 1e-4);
    diffuseColor.a = ljAo;
  }
  #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'jet-filet-1';
    this.filet = new THREE.Mesh(g, m); this.filet.name = 'Jet_Filet'; this.filet.frustumCulled = false; this.filet.renderOrder = 4; this.filet.visible = false;
    this.groupe.add(this.filet);
  }

  // tranche d'eau partie il y a `age` secondes : entrées voisines de la mémoire, mêlées
  _tranche(age, o) {
    const te = this.temps - age, { hT, hB, hV, hD, hE, hn, hi } = this; o.on = false;
    if (hn < 1 || age < 0) return o;
    let a = hi, b = hi;
    for (let k = 0; k < hn; k++) { b = (hi - k + NH) % NH; if (hT[b] <= te) break; a = b; if (k === hn - 1) return o; }   // plus vieille que la mémoire
    const dt = hT[a] - hT[b], w = dt > 1e-9 ? (te - hT[b]) / dt : 0, w1 = 1 - w, e = w >= 0.5 ? hE[a] : hE[b];
    // entre une image où la vanne était fermée et une où elle était ouverte : on prend l'entrée ouverte, sans mêler
    const ea = hE[a] & 1, eb = hE[b] & 1; let wa = w, wb = w1; if (ea !== eb) { if (ea) { wa = 1; wb = 0; } else { wa = 0; wb = 1; } }
    o.on = !!(e & 1); o.objet = !!(e & 2); o.portee = !!(e & 4);
    o.bx = hB[a * 3] * wa + hB[b * 3] * wb; o.by = hB[a * 3 + 1] * wa + hB[b * 3 + 1] * wb; o.bz = hB[a * 3 + 2] * wa + hB[b * 3 + 2] * wb;
    o.vx = hV[a * 3] * wa + hV[b * 3] * wb; o.vy = hV[a * 3 + 1] * wa + hV[b * 3 + 1] * wb; o.vz = hV[a * 3 + 2] * wa + hV[b * 3 + 2] * wb;
    o.D = hD[a] * wa + hD[b] * wb;
    return o;
  }

  _filet() {
    const { SEG, COT, fPos: P, fNor: N, fJet: J, hT, hD, hE, hn, hi, temps } = this, tr = this._tr;
    // âge de la plus vieille tranche encore en l'air
    let amax = 0, vivant = false;
    for (let k = 0; k < hn; k++) { const i = (hi - k + NH) % NH, age = temps - hT[i]; if (age > 1.6) break; if (hE[i] & 1) { amax = Math.max(amax, Math.min(age, hD[i])); if (age <= hD[i] + 0.02) vivant = true; } }
    this.filet.visible = vivant; this.longueur = 0; if (!vivant) return;
    let ux = 0, uy = 1, uz = 0;
    for (let s = 0; s <= SEG; s++) {
      const age = amax * s / SEG; this._tranche(age, tr);
      const t = Math.min(age, tr.D), on = tr.on && age <= tr.D + 1e-4;
      const dist = this.vitesse * t, te = temps - age;
      let x = tr.bx + tr.vx * t, y = tr.by + tr.vy * t + 0.5 * G * t * t, z = tr.bz + tr.vz * t;
      let tx = tr.vx, ty = tr.vy + G * t, tz = tr.vz; const lt = Math.hypot(tx, ty, tz) || 1; tx /= lt; ty /= lt; tz /= lt;
      // repère transporté le long du filet
      let d = ux * tx + uy * ty + uz * tz; ux -= d * tx; uy -= d * ty; uz -= d * tz; let lu = Math.hypot(ux, uy, uz);
      if (lu < 1e-4) { ux = Math.abs(ty) < 0.9 ? 0 : 1; uy = Math.abs(ty) < 0.9 ? 1 : 0; uz = 0; d = ux * tx + uy * ty + uz * tz; ux -= d * tx; uy -= d * ty; uz -= d * tz; lu = Math.hypot(ux, uy, uz); }
      ux /= lu; uy /= lu; uz /= lu;
      const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux;
      // le filet ondule un peu en s'éloignant (le motif part avec l'eau) et s'épaissit
      const amp = 0.0016 * dist * Math.min(dist, 2.5), o1 = (Math.sin(te * 31) + 0.6 * Math.sin(te * 53 + 1.3)) * amp, o2 = (Math.sin(te * 37 + 2.1) + 0.6 * Math.sin(te * 61 + 0.4)) * amp;
      x += ux * o1 + wx * o2; y += uy * o1 + wy * o2; z += uz * o1 + wz * o2;
      const loin = Math.min(1, dist / 0.5), r = (0.0068 * (1 + 0.6 * loin * loin * (3 - 2 * loin)) + 0.012 * dist) * (1 + 0.14 * Math.sin(te * 87) * Math.min(1, dist));
      if (on) this.longueur = dist;
      for (let k = 0; k <= COT; k++) { const an = k / COT * 6.283185307, c = Math.cos(an), sn = Math.sin(an), q = (s * (COT + 1) + k) * 3, nx = ux * c + wx * sn, ny = uy * c + wy * sn, nz = uz * c + wz * sn;
        N[q] = nx; N[q + 1] = ny; N[q + 2] = nz; P[q] = x + nx * r; P[q + 1] = y + ny * r; P[q + 2] = z + nz * r;
        J[q] = dist; J[q + 1] = te % 16; J[q + 2] = on ? 1 : 0; }
    }
    const A = this.filet.geometry.attributes; A.position.needsUpdate = true; A.normal.needsUpdate = true; A.aJet.needsUpdate = true;
  }

  // ---------- gouttes, brume, grains ----------
  _particulesInit() {
    const THREE = this.THREE, n = this.n;
    this.pP = new Float32Array(n * 3); this.pV = new Float32Array(n * 3); this.pVie = new Float32Array(n); this.pVie0 = new Float32Array(n).fill(1);
    this.pTaille = new Float32Array(n); this.pAlpha = new Float32Array(n); this.pEtat = new Uint8Array(n); this.pGraine = new Float32Array(n);
    this.curseur = [0, 0, 0]; this.vivantes = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.iVel = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.iPar = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.iPos); g.setAttribute('iVel', this.iVel); g.setAttribute('iPar', this.iPar); g.instanceCount = n;
    const mat = this.matP = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, { uPose: { value: 1 / 70 }, uEcran: { value: 400 } }]),
      lights: true, transparent: true, depthWrite: false,
      vertexShader: /* glsl */`
#include <common>
#include <lights_pars_begin>
attribute vec3 iPos; attribute vec3 iVel; attribute vec4 iPar;   // iPar : taille (m), opacité, sorte (0 goutte, 1 brume, 2 grain), hasard
uniform float uPose, uEcran;
varying vec2 vCoin; varying vec3 vLum; varying vec3 vPar; varying float vAllonge;
void main() {
  vec4 mv = viewMatrix * vec4(iPos, 1.0);
  vec3 vv = mat3(viewMatrix) * iVel;
  float sorte = iPar.z, taille = iPar.x, l = length(vv.xy);
  vec2 ax = l > 1e-4 ? vv.xy / l : vec2(1.0, 0.0);
  float px = uEcran / max(0.05, -mv.z);                     // pixels par mètre à cette distance
  float larg = max(taille, 1.25 / px), fin = taille / larg; // jamais plus fine qu'un pixel : on baisse l'opacité à la place
  // une goutte rapide laisse une traînée (temps de pose) ; la brume n'en laisse pas, un grain à peine
  float demiL = 0.5 * (larg + l * uPose * (sorte < 0.5 ? 1.0 : sorte < 1.5 ? 0.0 : 0.35));
  mv.xy += ax * position.x * demiL + vec2(-ax.y, ax.x) * position.y * 0.5 * larg;
  gl_Position = taille > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
  vCoin = position.xy; vAllonge = demiL / (0.5 * larg);
  // tout près de l'œil, une goutte est floue : large à l'écran, elle devient transparente au lieu de faire une barre blanche
  float flou = sorte < 0.5 ? min(1.0, 2.6 / (larg * px)) * smoothstep(0.1, 0.4, -mv.z) : 1.0;
  vPar = vec3(iPar.y * fin * flou * (sorte < 0.5 ? min(1.0, 0.3 + 3.5 / vAllonge) : 1.0), sorte, iPar.w);
  // lumière reçue de toutes les lampes (sans ombre) : une goutte brille de tous les côtés
  vec3 lum = ambientLightColor; IncidentLight dl;
  #if NUM_POINT_LIGHTS > 0
  for (int i = 0; i < NUM_POINT_LIGHTS; i++) { getPointLightInfo(pointLights[i], mv.xyz, dl); lum += dl.color; }
  #endif
  #if NUM_SPOT_LIGHTS > 0
  for (int i = 0; i < NUM_SPOT_LIGHTS; i++) { getSpotLightInfo(spotLights[i], mv.xyz, dl); lum += dl.color; }
  #endif
  #if NUM_HEMI_LIGHTS > 0
  for (int i = 0; i < NUM_HEMI_LIGHTS; i++) lum += 0.5 * (hemisphereLights[i].skyColor + hemisphereLights[i].groundColor);
  #endif
  vLum = lum;
}`,
      fragmentShader: /* glsl */`
#include <common>
varying vec2 vCoin; varying vec3 vLum; varying vec3 vPar; varying float vAllonge;
void main() {
  // forme : gélule (bouts ronds), en demi-largeurs
  float dx = max(0.0, abs(vCoin.x) * vAllonge - (vAllonge - 1.0)), d = length(vec2(dx, vCoin.y)), a; vec3 col;
  if (vPar.y < 0.5) { a = smoothstep(1.0, 0.3, d) * vPar.x; col = vLum * (0.42 + 0.3 * smoothstep(0.6, 0.0, d)); }   // reflet au cœur                                     // goutte : éclat blanc
  else if (vPar.y < 1.5) { a = exp(-d * d * 3.4) * (1.0 - smoothstep(0.75, 1.0, d)) * vPar.x; col = vLum * 0.06; }    // brume : voile doux
  else { a = smoothstep(1.0, 0.72, d) * vPar.x; col = vLum * RECIPROCAL_PI * mix(0.16, 0.42, vPar.z); }               // grain : gravier mouillé
  if (a < 0.003) discard;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    this.points = new THREE.Mesh(g, mat); this.points.name = 'Jet_Gouttes'; this.points.frustumCulled = false; this.points.renderOrder = 5; this.points.visible = false;
    const v2 = new THREE.Vector2();
    this.points.onBeforeRender = (r, _s, cam) => { mat.uniforms.uEcran.value = cam.projectionMatrix.elements[5] * r.getDrawingBufferSize(v2).y * 0.5; };
    this.groupe.add(this.points);
  }

  _nait(sorte, x, y, z, vx, vy, vz, vie, taille, alpha) {
    const debut = sorte === GOUTTE ? 0 : sorte === BRUME ? this.nG : this.nG + this.nB, nb = sorte === GOUTTE ? this.nG : sorte === BRUME ? this.nB : this.nS;
    if (nb < 1) return;
    const i = debut + this.curseur[sorte]; this.curseur[sorte] = (this.curseur[sorte] + 1) % nb;
    const P = this.pP, V = this.pV, q = i * 3;
    P[q] = x; P[q + 1] = y; P[q + 2] = z; V[q] = vx; V[q + 1] = vy; V[q + 2] = vz;
    this.pVie[i] = this.pVie0[i] = vie; this.pTaille[i] = taille; this.pAlpha[i] = alpha; this.pEtat[i] = 0; this.pGraine[i] = this.rnd();
  }

  // ---------- couronne d'éclaboussure ----------
  // À l'arrivée du jet, l'eau ne se contente pas de gouttes : elle s'étale en une nappe mince qui jaillit du point
  // d'impact, plus loin vers l'avant (sens du jet) au sol, en corolle renvoyée vers l'arrière sur une pièce. La nappe
  // se déchire en doigts à son bord, d'où partent les gouttes (particules plus haut). Grille polaire (rayon × angle)
  // déformée dans le vertex shader : rien n'est refait sur le processeur, seuls les uniforms changent.
  _couronneInit(ondes) {
    const THREE = this.THREE, NR = 14, NA = 48, pos = [], idx = [];
    for (let a = 0; a <= NA; a++) for (let r = 0; r <= NR; r++) pos.push(r / NR, a / NA, 0);
    for (let a = 0; a < NA; a++) for (let r = 0; r < NR; r++) { const i = a * (NR + 1) + r, j = i + NR + 1; idx.push(i, j, i + 1, i + 1, j, j + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    this.uCour = { uC: { value: new THREE.Vector3() }, uAx: { value: new THREE.Vector3(0, 1, 0) }, uDir: { value: new THREE.Vector3(1, 0, 0) },
      uP: { value: new THREE.Vector4(0.3, 0.12, 0, 0) }, uT: { value: 0 }, tOndes: { value: ondes || null } };
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, {}]), lights: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */`
#include <common>
#include <lights_pars_begin>
uniform vec3 uC, uAx, uDir; uniform vec4 uP; uniform float uT;   // uP : rayon (m), hauteur (m), force 0…1, part vers l'avant
varying vec2 vRA; varying vec3 vLum; varying float vVue;
void main() {
  float s = position.x, an = position.y * 6.2831853;
  vec3 w = normalize(cross(uAx, uDir)), u = cross(w, uAx);
  float c = cos(an);
  // portée de la nappe selon la direction : longue vers l'avant, courte vers l'arrière ; elle bat un peu
  float R = uP.x * (1.0 - uP.w + uP.w * (0.55 + 0.45 * c) * (0.55 + 0.45 * c) * 1.9) * (0.85 + 0.15 * sin(an * 5.0 + uT * 9.0));
  float r = R * s;
  float h = uP.y * (0.35 + 0.65 * (1.0 - uP.w * 0.6 * (1.0 + c) * 0.5)) * 4.0 * s * (1.0 - 0.72 * s);   // parabole : monte puis retombe
  vec3 p = uC + (u * c + w * sin(an)) * r + uAx * h;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vRA = vec2(s, position.y);
  vec3 n = normalize(uAx - (u * c + w * sin(an)) * 0.6);
  vVue = abs(dot(normalize(mat3(viewMatrix) * n), normalize(-mv.xyz)));
  vec3 lum = ambientLightColor; IncidentLight dl;
  #if NUM_POINT_LIGHTS > 0
  for (int i = 0; i < NUM_POINT_LIGHTS; i++) { getPointLightInfo(pointLights[i], mv.xyz, dl); lum += dl.color; }
  #endif
  #if NUM_SPOT_LIGHTS > 0
  for (int i = 0; i < NUM_SPOT_LIGHTS; i++) { getSpotLightInfo(spotLights[i], mv.xyz, dl); lum += dl.color; }
  #endif
  #if NUM_HEMI_LIGHTS > 0
  for (int i = 0; i < NUM_HEMI_LIGHTS; i++) lum += 0.5 * (hemisphereLights[i].skyColor + hemisphereLights[i].groundColor);
  #endif
  vLum = lum;
}`,
      fragmentShader: /* glsl */`
#include <common>
uniform sampler2D tOndes; uniform vec4 uP; uniform float uT;
varying vec2 vRA; varying vec3 vLum; varying float vVue;
void main() {
  float s = vRA.x;
  // le motif part du centre avec l'eau : stries rayonnantes, déchirures en doigts au bord
  vec4 b1 = texture2D(tOndes, vec2(vRA.y * 3.0, s * 0.35 - uT * 1.7));
  vec4 b2 = texture2D(tOndes, vec2(vRA.y * 7.0 + 0.31, s * 0.6 - uT * 2.6));
  float stries = 0.55 + 0.9 * (b2.a - 0.5) + 0.5 * (b1.a - 0.5);
  float bord = smoothstep(1.0, 0.45 + 0.4 * b1.b, s + 0.25 * (b2.b - 0.5));      // le bord se déchire
  float coeur = smoothstep(0.0, 0.12, s);
  float a = uP.z * coeur * bord * clamp(stries, 0.0, 1.0) * mix(0.85, 0.45, s);
  a *= mix(0.55, 1.0, 1.0 - vVue);                                                 // vue par la tranche : plus dense
  if (a < 0.004) discard;
  // eau aérée : blanche et lumineuse, avec des reflets là où la nappe se présente de biais
  vec3 col = vLum * (0.55 + 0.35 * pow(1.0 - vVue, 3.0) + 0.25 * b2.b);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    });
    Object.assign(mat.uniforms, this.uCour);
    this.couronne = new THREE.Mesh(g, mat); this.couronne.name = 'Jet_Couronne'; this.couronne.frustumCulled = false; this.couronne.renderOrder = 5; this.couronne.visible = false;
    this.forceC = 0;
    this.groupe.add(this.couronne);
  }

  _couronne(dt, C) {
    const U = this.uCour; U.uT.value = this.temps % 64;
    // la nappe s'établit en un dixième de seconde et retombe en deux dixièmes quand l'eau cesse d'arriver
    this.forceC += ((C.actif ? 1 : 0) - this.forceC) * (1 - Math.exp(-dt / (C.actif ? 0.06 : 0.12)));
    if (this.forceC < 0.01) { this.couronne.visible = false; return; }
    this.couronne.visible = true;
    if (C.actif) {
      const v = Math.hypot(C.vx, C.vy, C.vz) || 1;
      U.uC.value.set(C.x, C.y + 0.004, C.z);
      if (C.objet) {   // sur une pièce : corolle autour de l'axe du jet, ouverte vers l'arrière
        U.uAx.value.set(-C.vx / v, -C.vy / v, -C.vz / v);
        const ax = U.uAx.value; U.uDir.value.set(Math.abs(ax.y) < 0.9 ? 0 : 1, Math.abs(ax.y) < 0.9 ? 1 : 0, 0);
        U.uP.value.set(0.14, 0.06, 0, 0.15);
      } else {         // au sol : éventail vers l'avant, d'autant plus long que le jet est rasant
        U.uAx.value.set(0, 1, 0); U.uDir.value.set(C.dx, 0, C.dz);
        U.uP.value.set(0.22 + 0.4 * C.pousse, 0.07 + 0.1 * (1 - C.pousse), 0, 0.35 + 0.6 * C.pousse);
      }
    }
    U.uP.value.z = this.forceC * 0.9;
  }

  _particules(dt) {
    const { pP: P, pV: V, pVie, pVie0, pTaille, pAlpha, pEtat, pGraine, nG, nB, n } = this, ip = this.iPos.array, iv = this.iVel.array, ia = this.iPar.array, sol = this.sol;
    let vivantes = 0;
    for (let i = 0; i < n; i++) {
      const q = i * 3, a = i * 4; let vie = pVie[i];
      if (vie <= 0) { ia[a] = 0; continue; }
      vie -= dt; pVie[i] = vie; if (vie <= 0) { ia[a] = 0; continue; }
      const sorte = i < nG ? GOUTTE : i < nG + nB ? BRUME : GRAIN, f = 1 - vie / pVie0[i];
      let taille = pTaille[i], alpha = pAlpha[i];
      if (sorte === BRUME) {            // freinée par l'air, elle monte un peu et s'étale
        const k = Math.exp(-2.6 * dt); V[q] *= k; V[q + 1] = V[q + 1] * k + 0.25 * dt; V[q + 2] *= k;
        taille *= 1 + 2.6 * f; alpha *= Math.pow(Math.sin(Math.PI * f), 0.7);
      } else if (!pEtat[i] || sorte === GOUTTE) {
        V[q + 1] += G * dt; if (sorte === GOUTTE) { const k = 1 - 0.35 * dt; V[q] *= k; V[q + 2] *= k; alpha *= 1 - f * f * f * f; }
      }
      if (sorte !== GRAIN || pEtat[i] < 2) { P[q] += V[q] * dt; P[q + 1] += V[q + 1] * dt; P[q + 2] += V[q + 2] * dt; }
      if (sorte !== BRUME && V[q + 1] < 0) {
        const ys = sol(P[q], P[q + 2]);
        if (P[q + 1] < ys) {
          if (sorte === GOUTTE) { pVie[i] = 0; ia[a] = 0; continue; }          // la goutte rejoint le sol mouillé
          P[q + 1] = ys + 0.002;
          if (pEtat[i] === 0 && V[q + 1] < -0.8) { V[q + 1] *= -0.28; V[q] *= 0.5; V[q + 2] *= 0.5; pEtat[i] = 1; }   // un rebond
          else { pEtat[i] = 2; V[q] = V[q + 1] = V[q + 2] = 0; if (vie > 0.45) pVie[i] = pVie0[i] = vie = 0.45; }       // posé : il rejoint la couche
        }
      }
      if (sorte === GRAIN && pEtat[i] === 2) taille *= Math.max(0, vie / 0.45);
      ip[q] = P[q]; ip[q + 1] = P[q + 1]; ip[q + 2] = P[q + 2]; iv[q] = V[q]; iv[q + 1] = V[q + 1]; iv[q + 2] = V[q + 2];
      ia[a] = taille; ia[a + 1] = alpha; ia[a + 2] = sorte; ia[a + 3] = pGraine[i]; vivantes++;
    }
    this.vivantes = vivantes; this.points.visible = vivantes > 0;
    this.iPos.needsUpdate = true; this.iVel.needsUpdate = true; this.iPar.needsUpdate = true;
  }

  /**
   * À chaque image. buse, vise : Vector3 (monde) ; ouvert : la vanne est ouverte ; objet : le point visé est sur un
   * objet (et non au sol) ; portee : il est à portée du jet.
   * Renvoie l'arrivée de l'eau à cet instant (elle a quitté la buse un temps de vol plus tôt) :
   * { actif, x, y, z, dx, dz (sens horizontal), pousse (part horizontale de la vitesse), objet, portee }.
   */
  maj(dt, temps, buse, vise, ouvert, objet = false, portee = true) {
    this.temps = temps;
    // 1) la tranche d'eau qui part maintenant
    const i = this.hi = (this.hi + 1) % NH; if (this.hn < NH) this.hn++;
    const dx = vise.x - buse.x, dy = vise.y - buse.y, dz = vise.z - buse.z, D = Math.max(0.04, Math.hypot(dx, dy, dz) / this.vitesse);
    this.hT[i] = temps; this.hB[i * 3] = buse.x; this.hB[i * 3 + 1] = buse.y; this.hB[i * 3 + 2] = buse.z;
    this.hV[i * 3] = dx / D; this.hV[i * 3 + 1] = dy / D - 0.5 * G * D; this.hV[i * 3 + 2] = dz / D; this.hD[i] = D;
    this.hE[i] = (ouvert ? 1 : 0) | (objet ? 2 : 0) | (portee ? 4 : 0);
    // 2) la tranche qui arrive maintenant : la plus jeune dont le vol vient de finir
    const C = this.chute, fen = Math.max(dt * 1.6, 0.03); C.actif = false;
    for (let k = 0; k < this.hn; k++) {
      const j = (this.hi - k + NH) % NH, age = temps - this.hT[j]; if (age > 1.6) break;
      if (!(this.hE[j] & 1) || age < this.hD[j] || age >= this.hD[j] + fen) continue;
      const T = this.hD[j], vx = this.hV[j * 3], vy = this.hV[j * 3 + 1] + G * T, vz = this.hV[j * 3 + 2], vh = Math.hypot(vx, vz), v3 = Math.hypot(vx, vy, vz) || 1;
      C.actif = true; C.x = this.hB[j * 3] + this.hV[j * 3] * T; C.y = this.hB[j * 3 + 1] + this.hV[j * 3 + 1] * T + 0.5 * G * T * T; C.z = this.hB[j * 3 + 2] + this.hV[j * 3 + 2] * T;
      C.dx = vh > 1e-3 ? vx / vh : 1; C.dz = vh > 1e-3 ? vz / vh : 0; C.pousse = vh / v3; C.objet = !!(this.hE[j] & 2); C.portee = !!(this.hE[j] & 4);
      C.vx = vx; C.vy = vy; C.vz = vz;
      break;
    }
    this._filet();
    // 3) gouttes arrachées au filet, de plus en plus nombreuses en s'éloignant de la buse
    const tr = this._tr;
    if (this.filet.visible && this.longueur > 0.25) {
      this.accG += this.debitGouttes * dt * Math.min(1, this.longueur / 1.5);
      while (this.accG >= 1) { this.accG -= 1;
        const age = (0.12 + 0.88 * Math.sqrt(this.rnd())) * this.longueur / this.vitesse; this._tranche(age, tr); if (!tr.on || age > tr.D) continue;
        const dist = this.vitesse * age, e = (0.25 + 0.5 * dist) * (0.4 + this.rnd()), a1 = this.rnd() * 6.283, c1 = Math.cos(a1), s1 = Math.sin(a1), k = 0.9 + 0.1 * this.rnd();
        const vx = tr.vx, vy = tr.vy + G * age, vz = tr.vz, lv = Math.hypot(vx, vy, vz) || 1, tx = vx / lv, ty = vy / lv, tz = vz / lv;
        // deux directions perpendiculaires au filet
        let ax = -tz, ay = 0, az = tx; const la = Math.hypot(ax, az) || 1; ax /= la; az /= la; const bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax;
        const rx = ax * c1 + bx * s1, ry = ay * c1 + by * s1, rz = az * c1 + bz * s1, r0 = 0.006 + 0.004 * dist;
        this._nait(GOUTTE, tr.bx + tr.vx * age + rx * r0, tr.by + tr.vy * age + 0.5 * G * age * age + ry * r0, tr.bz + tr.vz * age + rz * r0, vx * k + rx * e, vy * k + ry * e, vz * k + rz * e, 0.1 + 0.22 * this.rnd(), 0.002 + 0.0036 * this.rnd(), 0.8);
      }
    } else this.accG = 0;
    // 4) à l'arrivée : éclaboussures (basses et vers l'avant au sol, renvoyées par un objet) et brume
    if (C.actif) {
      this.accE += this.eclabousse * dt; this.accB += 26 * dt;
      const vin = Math.hypot(C.vx, C.vy, C.vz) || 1, ix = C.vx / vin, iy = C.vy / vin, iz = C.vz / vin;
      while (this.accE >= 1) { this.accE -= 1;
        let vx, vy, vz;
        if (!C.objet) {
          const tour = this.rnd() < 0.16, an = tour ? this.rnd() * 6.283 : (this.rnd() + this.rnd() + this.rnd() - 1.5) * 1.5, c = Math.cos(an), s = Math.sin(an);
          const hx = C.dx * c - C.dz * s, hz = C.dx * s + C.dz * c, u = (0.8 + 4.6 * Math.pow(this.rnd(), 1.7)) * (tour ? 0.55 : 0.5 + 0.5 * C.pousse), el = 0.1 + 0.85 * Math.pow(this.rnd(), 2.2) + (1 - C.pousse) * 0.5;
          vx = hx * u * Math.cos(el); vy = u * Math.sin(el) + 0.3; vz = hz * u * Math.cos(el);
        } else {   // sur un objet : renvoyées vers l'arrière et les côtés, puis elles retombent
          const u = 0.8 + 3.4 * Math.pow(this.rnd(), 1.5), a1 = this.rnd() * 6.283, c2 = 2 * this.rnd() - 1, s2 = Math.sqrt(1 - c2 * c2), k = 0.15 + 0.75 * this.rnd();
          vx = (-ix * k + s2 * Math.cos(a1) * 0.8) * u; vy = (-iy * k + c2 * 0.8 + 0.25) * u; vz = (-iz * k + s2 * Math.sin(a1) * 0.8) * u;
        }
        const j = 0.035;
        this._nait(GOUTTE, C.x + (this.rnd() - 0.5) * j - ix * 0.02, C.y + 0.012 + this.rnd() * 0.02 - (C.objet ? iy * 0.02 : 0), C.z + (this.rnd() - 0.5) * j - iz * 0.02, vx, vy, vz, 0.25 + 0.6 * this.rnd(), 0.0022 + 0.0048 * Math.pow(this.rnd(), 1.5), 0.85);
      }
      while (this.accB >= 1) { this.accB -= 1;
        const a1 = this.rnd() * 6.283, u = 0.25 + 0.6 * this.rnd();
        this._nait(BRUME, C.x + (this.rnd() - 0.5) * 0.1, C.y + 0.05 + 0.1 * this.rnd(), C.z + (this.rnd() - 0.5) * 0.1,
          (C.objet ? -ix : C.dx) * u * 0.9 + Math.cos(a1) * 0.35, 0.35 + 0.7 * this.rnd(), (C.objet ? -iz : C.dz) * u * 0.9 + Math.sin(a1) * 0.35, 1.0 + 1.3 * this.rnd(), 0.1 + 0.08 * this.rnd(), 0.06 + 0.05 * this.rnd());
      }
    } else { this.accE = 0; this.accB = 0; }
    this._couronne(dt, C);
    this._particules(dt);
    return C;
  }

  /** Gravier arraché par le jet depuis la dernière image (m³) : des grains giclent du point d'arrivée, vers l'avant. */
  grains(volume, dt) {
    const C = this.chute; if (!C.actif || C.objet || !(volume > 0)) { this.accS = 0; return; }
    this.accS += Math.min(520, volume / dt * 1.6e6) * dt;
    while (this.accS >= 1) { this.accS -= 1;
      const an = (this.rnd() + this.rnd() - 1) * 1.25, c = Math.cos(an), s = Math.sin(an), hx = C.dx * c - C.dz * s, hz = C.dx * s + C.dz * c;
      const u = (1.0 + 3.2 * Math.pow(this.rnd(), 1.6)) * (0.45 + 0.55 * C.pousse), el = 0.15 + 0.8 * this.rnd() + (1 - C.pousse) * 0.4;
      this._nait(GRAIN, C.x + (this.rnd() - 0.5) * 0.09, C.y + 0.01, C.z + (this.rnd() - 0.5) * 0.09, hx * u * Math.cos(el), u * Math.sin(el), hz * u * Math.cos(el), 1.6, 0.003 + 0.002 * Math.pow(this.rnd(), 1.8), 1);   // petit gravier : 3 à 5 mm
    }
  }

  /**
   * Une goutte se détache en (x, y, z) et tombe : eau qui s'égoutte d'une pièce qu'on vient de laver.
   * chute : hauteur libre sous elle (m) ; au-delà, elle tombe jusqu'au sol.
   */
  goutte(x, y, z, chute = 9) {
    const vie = Math.min(1.0, Math.sqrt(2 * Math.max(0.03, chute) / -G) * 1.08);
    this._nait(GOUTTE, x, y, z, (this.rnd() - 0.5) * 0.08, -0.05 - 0.15 * this.rnd(), (this.rnd() - 0.5) * 0.08, vie, 0.0028 + 0.0026 * this.rnd(), 0.85);
  }

  /** Remise à zéro (départ d'un scénario du simulateur DU) : plus d'eau en l'air ni de particules. */
  raz() {
    this.hi = -1; this.hn = 0; this.chute.actif = false; this.accG = this.accE = this.accB = this.accS = 0;
    this.pVie.fill(0); this.vivantes = 0; this.forceC = 0; this.couronne.visible = false; this.points.visible = false; this.filet.visible = false; this.longueur = 0;
    const ia = this.iPar.array; for (let a = 0; a < ia.length; a += 4) ia[a] = 0; this.iPar.needsUpdate = true;
  }

  /** vrai tant qu'il reste de l'eau en l'air ou des particules en vol */
  get actif() { return this.filet.visible || this.vivantes > 0 || this.couronne.visible; }
}
