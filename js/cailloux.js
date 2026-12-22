// cailloux.js — (v53) petit gravier sorti du trou par le forage (éclats de moins de 5 mm), que le jet et le courant déplacent.
// Même fichier dans le jeu du chantier Cubex (Chantier-Cubex-ITH, js/cailloux.js) et le simulateur DU : THREE est passé
// en paramètre.
//
// Rien n'apparaît ni ne disparaît : les éclats sont dans le trou au départ (cachés), le forage les rejette au collet
// (ils volent, retombent, roulent un peu) et ils restent ensuite où ils s'arrêtent. Le jet les pousse : la poussée
// de l'eau sur un éclat croît avec sa section (r²) et sa masse avec son volume (r³), donc les petits filent loin et
// les gros bougent à peine. Le courant de la nappe (lavage.js, u, v, w) les entraîne là où l'eau est assez profonde.
// Frottement de glissement et seuil d'arrachement (frottement statique) : un éclat ne bouge que si la poussée le
// dépasse, puis il ralentit et s'arrête. Il roule en avançant (rotation = distance / rayon) et bute sur les
// obstacles (cases solides du calcul).

const G = 9.81;
const MU_SEC = 0.55, MU_MOUILLE = 0.4;    // frottement de glissement, sol sec / sol mouillé
const ARRACHE = 1.25;                       // seuil d'arrachement = ARRACHE × frottement de glissement
const A_JET = 26;                           // m/s² : poussée du jet sur un éclat de 1 cm au cœur de la nappe d'impact
const A_COURANT = 18;                       // m/s² : traînée d'un courant de 1 m/s sur un éclat de 1 cm tout immergé

export class Cailloux {
  /**
   * @param {object} sim  SimLavage (lavage.js)
   * @param {object} o    n : nombre d'éclats ; sol(x, z) : hauteur du sol ; parMetre : éclats rejetés par mètre foré ;
   *                       rayonJet : demi-largeur de la nappe d'impact (m) ; graine
   */
  constructor(THREE, sim, o = {}) {
    this.THREE = THREE; this.sim = sim; this.sol = o.sol || ((x, z) => sim.hauteur(x, z));
    const n = this.n = o.n ?? 300; this.parMetre = o.parMetre ?? 260; this.rayonJet = o.rayonJet ?? 0.08;
    // levée de la couche de cuttings affichée (rendu.js : decal, leve) : l'éclat se pose dessus, pas dedans
    this.decal = o.decal ?? 0.0015; this.leve = o.leve ?? 0;
    this.x = new Float32Array(n); this.y = new Float32Array(n); this.z = new Float32Array(n);
    this.vx = new Float32Array(n); this.vy = new Float32Array(n); this.vz = new Float32Array(n);
    this.r = new Float32Array(n); this.etat = new Uint8Array(n);   // 0 dans le trou, 1 en vol, 2 au sol, 3 au sol et qui glisse
    this.q = new Float32Array(n * 4); this.ech = new Float32Array(n * 3);
    this._g = (o.graine ?? 20261205) | 0;
    for (let i = 0; i < n; i++) {
      // tailles : les cuttings du marteau ITH sont du petit gravier, moins de 5 mm (François, 2026-12-04). r : demi-taille ;
      // le plus grand côté d'un éclat, forme et étirement compris, reste sous 5 mm (ils faisaient de 1 à 4 cm)
      this.r[i] = 0.001 + 0.0007 * this.rnd();
      this.ech[i * 3] = 0.8 + 0.5 * this.rnd(); this.ech[i * 3 + 1] = 0.45 + 0.35 * this.rnd(); this.ech[i * 3 + 2] = 0.7 + 0.5 * this.rnd();   // plats, anguleux
      this._quatAlea(i);
    }
    this.sortis = 0; this.reste = 0; this.bougent = 0;
    // un éclat anguleux : icosaèdre aux sommets déplacés, facettes franches
    const geo = new THREE.IcosahedronGeometry(1, 0), P = geo.attributes.position, cle = new Map();
    for (let k = 0; k < P.count; k++) {
      const id = `${P.getX(k).toFixed(3)},${P.getY(k).toFixed(3)},${P.getZ(k).toFixed(3)}`;
      if (!cle.has(id)) cle.set(id, 0.72 + 0.4 * this.rnd());
      const f = cle.get(id); P.setXYZ(k, P.getX(k) * f, P.getY(k) * f, P.getZ(k) * f);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x4e4b47, roughness: 0.78, metalness: 0, flatShading: true });
    const m = this.mesh = new THREE.InstancedMesh(geo, mat, n); m.name = 'Cailloux_Forage';
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true;
    // teinte de chaque éclat : roc gris plus ou moins foncé
    const c = new THREE.Color(); for (let i = 0; i < n; i++) { const t = 0.55 + 0.6 * this.rnd(); m.setColorAt(i, c.setRGB(t, t * 0.98, t * 0.95)); }
    this._m = new THREE.Matrix4(); this._qq = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._ax = new THREE.Vector3(); this._dq = new THREE.Quaternion();
    this.raz();
  }

  rnd() { let t = (this._g = (this._g + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  _quatAlea(i) {
    const u1 = this.rnd(), u2 = this.rnd() * 6.2832, u3 = this.rnd() * 6.2832, a = Math.sqrt(1 - u1), b = Math.sqrt(u1), q = this.q, k = i * 4;
    q[k] = a * Math.sin(u2); q[k + 1] = a * Math.cos(u2); q[k + 2] = b * Math.sin(u3); q[k + 3] = b * Math.cos(u3);
  }

  /** Départ : tous les éclats sont dans le trou. */
  raz() {
    this.etat.fill(0); this.vx.fill(0); this.vy.fill(0); this.vz.fill(0); this.sortis = 0; this.reste = 0; this.bougent = 0;
    for (let i = 0; i < this.n; i++) this._pose(i);
    this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /**
   * Le forage rejette des éclats au collet (x, z) : `metres` forés, rayon du taillant, direction moyenne du souffle
   * (angle dans le plan, radians). immediat : posés tout de suite (départ d'un scénario : la tige d'avant est forée).
   */
  ejecte(x, z, metres, rayon = 0.08, dir = 0, immediat = false) {
    this.reste += metres * this.parMetre;
    while (this.reste >= 1 && this.sortis < this.n) {
      this.reste -= 1; const i = this.sortis++;
      // l'air du marteau les souffle hors du trou, surtout du côté ouvert, à 0,3–1,5 m/s, quelques-uns plus loin
      const an = dir + (this.rnd() + this.rnd() - 1) * 2.2, v = (0.4 + 1.6 * Math.pow(this.rnd(), 1.8)) * (0.006 / Math.max(0.004, this.r[i])) ** 0.35;
      const ca = Math.cos(an), sa = Math.sin(an), r0 = rayon + 0.01;
      this.x[i] = x + ca * r0; this.z[i] = z + sa * r0; this.y[i] = this.sol(this.x[i], this.z[i]) + 0.03;
      this.vx[i] = ca * v; this.vz[i] = sa * v; this.vy[i] = 0.8 + 1.6 * this.rnd();
      this.etat[i] = 1;
      if (immediat) { for (let k = 0; k < 240 && this.etat[i] !== 2; k++) this._un(i, 1 / 60, null); }
    }
    if (immediat) { for (let i = 0; i < this.sortis; i++) this._pose(i); this.mesh.instanceMatrix.needsUpdate = true; }
  }

  /**
   * Un pas. jet : { actif, x, z, dx, dz, pousse } (lavage.js sim.jet) ou null. Renvoie vrai si un éclat a bougé.
   */
  pas(dt, jet) {
    if (!this.sortis) return false;
    const J = jet && jet.actif ? jet : null; let bouge = 0;
    const R = this.rayonJet * 3.5;
    for (let i = 0; i < this.sortis; i++) {
      const e = this.etat[i]; if (e === 0) continue;
      if (e === 2 && !(J && Math.abs(this.x[i] - J.x) < R && Math.abs(this.z[i] - J.z) < R) && !this._courant(i)) continue;
      if (this._un(i, dt, J)) { bouge++; this._pose(i); }
    }
    this.bougent = bouge;
    if (bouge) this.mesh.instanceMatrix.needsUpdate = true;
    return bouge > 0;
  }

  // la nappe coule assez vite et assez profond là où est l'éclat pour peut-être l'emporter
  _courant(i) {
    const S = this.sim, ii = S.i(this.x[i]), jj = S.j(this.z[i]); if (!S.dans(ii, jj)) return false;
    const k = jj * S.nx + ii; return S.w[k] > this.r[i] * 0.5 && Math.hypot(S.u[k], S.v[k]) > 0.25;
  }

  _un(i, dt, J) {
    const S = this.sim, r = this.r[i];
    if (this.etat[i] === 1) {   // en vol
      this.vy[i] -= G * dt; this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt;
      this._garde(i);
      const ys = this._sol(this.x[i], this.z[i]);
      if (this.y[i] <= ys + r * 0.5) {
        this.y[i] = ys + r * 0.5;
        if (this.vy[i] < -1.2) { this.vy[i] *= -0.25; this.vx[i] *= 0.55; this.vz[i] *= 0.55; }   // un rebond
        else { this.vy[i] = 0; this.etat[i] = 3; }
      }
      this._roule(i, dt);
      return true;
    }
    // au sol : poussées du jet et du courant, frottement
    let ax = 0, az = 0;
    const ii = S.i(this.x[i]), jj = S.j(this.z[i]), dedans = S.dans(ii, jj), k = dedans ? jj * S.nx + ii : -1;
    const mouille = dedans && (S.w[k] > 0.0005 || S.mouille[k] > 0.3);
    const echelle = 0.01 / r;   // poussée ∝ r², masse ∝ r³
    if (J) {
      const ex = this.x[i] - J.x, ez = this.z[i] - J.z, rj = this.rayonJet, long = 1 + 2.4 * J.pousse;
      const al = ex * J.dx + ez * J.dz, tr = -ex * J.dz + ez * J.dx, ra = al > 0 ? rj * long : rj;
      const q = Math.exp(-(tr * tr) / (rj * rj) - (al * al) / (ra * ra));
      if (q > 0.01) {
        // le jet pousse dans son sens ; quand il frappe de haut, l'eau part dans tous les sens depuis l'impact
        const d = Math.hypot(ex, ez) || 1, rad = 1 - J.pousse;
        let px = J.dx * J.pousse + ex / d * rad * 0.8, pz = J.dz * J.pousse + ez / d * rad * 0.8; const lp = Math.hypot(px, pz) || 1;
        const a = A_JET * q * echelle * (0.5 + 0.5 * J.pousse + 0.3 * rad); ax += px / lp * a; az += pz / lp * a;
      }
    }
    if (dedans && S.w[k] > 0.0005) {
      const imm = Math.min(1, S.w[k] / (2 * r)), du = S.u[k] - this.vx[i], dv = S.v[k] - this.vz[i], m = Math.hypot(du, dv);
      const a = A_COURANT * echelle * imm * m; ax += du * a; az += dv * a;
    }
    const mu = (mouille ? MU_MOUILLE : MU_SEC) * G, v = Math.hypot(this.vx[i], this.vz[i]), fa = Math.hypot(ax, az);
    if (v < 1e-3) {
      if (fa <= mu * ARRACHE) { this.vx[i] = this.vz[i] = 0; if (this.etat[i] === 3) { this.etat[i] = 2; return true; } return false; }
      this.etat[i] = 3;
    }
    this.vx[i] += ax * dt; this.vz[i] += az * dt;
    const v2 = Math.hypot(this.vx[i], this.vz[i]);
    if (v2 > 1e-6) { const f = Math.max(0, v2 - mu * dt) / v2; this.vx[i] *= f; this.vz[i] *= f; }
    const vmax = 3.5; const v3 = Math.hypot(this.vx[i], this.vz[i]); if (v3 > vmax) { this.vx[i] *= vmax / v3; this.vz[i] *= vmax / v3; }
    const x0 = this.x[i], z0 = this.z[i];
    this.x[i] += this.vx[i] * dt; this.z[i] += this.vz[i] * dt;
    // bute sur les obstacles (pieds de la machine, roues) : il s'arrête contre eux
    const i2 = S.i(this.x[i]), j2 = S.j(this.z[i]);
    if (!S.dans(i2, j2) || S.solide[j2 * S.nx + i2]) { this.x[i] = x0; this.z[i] = z0; this.vx[i] *= -0.2; this.vz[i] *= -0.2; }
    this._garde(i);
    this.y[i] = this._sol(this.x[i], this.z[i]) + r * 0.45;
    this._roule(i, dt);
    if (Math.hypot(this.vx[i], this.vz[i]) < 1e-3 && fa <= mu * ARRACHE) { this.vx[i] = this.vz[i] = 0; this.etat[i] = 2; }
    return true;
  }

  // dessus de la couche telle qu'elle est affichée
  _sol(x, z) {
    const S = this.sim, i = S.i(x), j = S.j(z); let l = this.decal;
    if (this.leve && S.dans(i, j)) { const t = Math.min(1, Math.max(0, (S.s[j * S.nx + i] - 0.0003) / 0.0022)); l += this.leve * t * t * (3 - 2 * t); }
    return this.sol(x, z) + l;
  }

  // reste dans la zone du calcul
  _garde(i) {
    const S = this.sim, m = S.pas * 1.5, x1 = S.x0 + S.nx * S.pas - m, z1 = S.z0 + S.nz * S.pas - m;
    if (this.x[i] < S.x0 + m) { this.x[i] = S.x0 + m; this.vx[i] = 0; } else if (this.x[i] > x1) { this.x[i] = x1; this.vx[i] = 0; }
    if (this.z[i] < S.z0 + m) { this.z[i] = S.z0 + m; this.vz[i] = 0; } else if (this.z[i] > z1) { this.z[i] = z1; this.vz[i] = 0; }
  }

  // il roule : rotation autour de l'axe couché perpendiculaire au mouvement, angle = distance / rayon
  _roule(i, dt) {
    const v = Math.hypot(this.vx[i], this.vz[i]); if (v < 1e-4) return;
    this._ax.set(this.vz[i] / v, 0, -this.vx[i] / v);
    this._dq.setFromAxisAngle(this._ax, v * dt / this.r[i] * 0.7);
    const q = this.q, k = i * 4; this._qq.set(q[k], q[k + 1], q[k + 2], q[k + 3]).premultiply(this._dq).normalize();
    q[k] = this._qq.x; q[k + 1] = this._qq.y; q[k + 2] = this._qq.z; q[k + 3] = this._qq.w;
  }

  _pose(i) {
    const k = i * 4, r = this.r[i], e = this.etat[i] === 0 ? 0 : 1, s = this.ech;
    this._qq.set(this.q[k], this.q[k + 1], this.q[k + 2], this.q[k + 3]);
    this._p.set(this.x[i], this.etat[i] === 0 ? -50 : this.y[i], this.z[i]);
    this._s.set(r * s[i * 3] * e, r * s[i * 3 + 1] * e, r * s[i * 3 + 2] * e);
    this._m.compose(this._p, this._qq, this._s); this.mesh.setMatrixAt(i, this._m);
  }

  /** Pour les essais : position et état d'un éclat. */
  lis(i) { return { x: this.x[i], y: this.y[i], z: this.z[i], r: this.r[i], etat: this.etat[i] }; }
  /** Pour les essais : pose un éclat au sol en (x, z), immobile. */
  place(i, x, z) { this.x[i] = x; this.z[i] = z; this.y[i] = this._sol(x, z) + this.r[i] * 0.45; this.vx[i] = this.vy[i] = this.vz[i] = 0; this.etat[i] = 2; if (i >= this.sortis) this.sortis = i + 1; this._pose(i); this.mesh.instanceMatrix.needsUpdate = true; }
}
