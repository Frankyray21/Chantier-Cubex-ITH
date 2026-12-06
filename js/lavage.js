// lavage.js — nettoyage des cuttings à l'arrosage : cœur de simulation (aucune dépendance, ni three ni DOM).
//
// Une zone rectangulaire du sol autour du trou en cours est découpée en cases de quelques centimètres. Chaque case
// porte : le sol dur b (m, jamais emporté), la couche de cuttings s (m), l'eau w (m) et les cuttings en suspension
// dans cette eau c (m). L'eau suit le modèle des « tuyaux virtuels » (eau peu profonde) : elle coule vers le voisin
// plus bas, freinée par le fond d'autant plus qu'elle est mince. Le jet de la lance ajoute de l'eau, pousse la lame
// d'eau dans le sens où il pointe, chasse le gravier devant lui (charriage) et l'arrache ; l'eau emporte le gravier tant
// qu'elle va vite et le redépose là où elle ralentit. Le gravier sec s'éboule à son angle de talus.
//
// Simulation continue : rien n'est créé ni détruit. Le volume total de cuttings (au sol + en suspension) ne change que
// par ajouteCuttings (le forage en sort du trou) et ajoute (saleté tombée de la foreuse) ; bilan() le vérifie.

const G = 9.81;
const FROT_FOND = 0.0075;   // frottement de fond : κ = FROT_BASE + FROT_FOND / (w + W0)   [1/s]
const FROT_BASE = 0.45;
const W0 = 0.0005;
const V_SEUIL = 0.13;       // m/s : sous cette vitesse l'eau ne porte plus le gravier (il se dépose)
const K_CAP = 0.55;         // capacité de transport : c_max = K_CAP · min(w, W_CAP) · (v − V_SEUIL + V_JET · force)
const W_CAP = 0.006;
const V_JET = 3.2;          // équivalent en vitesse de l'impact direct du jet
const C_MAX = 0.55;         // l'eau porte au plus 55 % de son volume en gravier (coulis épais)
const K_ARRACHE = 20;       // 1/s : un jet immobile creuse ≈ 2 cm de gravier par seconde
const K_DEPOT = 2.2;        // 1/s
const V_POUSSE = 2.6;       // m/s : vitesse donnée à la lame d'eau sous le jet, dans le sens du jet
const V_CHARRIE = 1.1;      // m/s : vitesse du gravier chassé devant le jet (charriage), au centre de l'impact
const TALUS_SEC = 0.70;     // pente limite du gravier sec (≈ 35°)
const TALUS_EAU = 0.45;     // sous l'eau (≈ 24°)
const INFILTRE = 0.000008;  // m/s : le sol boit lentement les flaques
const FILM = 0.0004;        // m : une pellicule plus mince que ça est bue en quelques secondes
const SECHAGE = 1 / 900;    // 1/s : le sol mouillé met ≈ 15 min à redevenir sec en surface
// Écume (aspect seulement, hors bilan) : l'air entraîné par le jet et par l'eau qui bouillonne fait des bulles que le
// courant emporte ; elles crèvent en une seconde ou deux. m = part de la surface couverte (0 … 1, plus là où elle s'amasse).
const K_ECUME_JET = 4;      // 1/s : sous le jet, l'eau blanchit en un quart de seconde
const K_ECUME_VIT = 1.2;    // 1/s par m/s au-dessus de V_ECUME : eau rapide sur fond rugueux
const V_ECUME = 0.8;        // m/s
const T_ECUME = 0.45;       // s : durée de vie des bulles (eau boueuse : elles crèvent vite)
const ECUME_MAX = 1.2;
// Fines (silt et argile de forage) : l'eau du premier arrosage sort grise et s'éclaircit à mesure que la surface se lave
// (« premier flot » : la charge lessivée décroît à mesure que la réserve de fines en surface s'épuise). Les fines ne
// pèsent rien dans le bilan : c'est la teinte de l'eau. Elles décantent lentement (dizaines de secondes) en eau calme.
const K_FINES = 1.6;        // 1/s par m/s de « moteur » : vitesse à laquelle l'eau se charge sur une surface sale
const F_SAT = 1;            // concentration maximale (indice de trouble, 1 = eau grise opaque)
const K_LAVE = 0.11;        // 1/s par m/s de moteur : la surface s'épuise en fines (sous le jet : lavée en ≈ 3 s)
const F_GRAVIER = 6;        // le gravier arraché libère ses fines : indice ajouté par m de gravier mis en suspension / m d'eau
const T_DECANTE = 28;       // s : décantation des fines en eau calme (plus lente quand l'eau coule)

export class SimLavage {
  /**
   * @param {object} o  nx, nz : nombre de cases ; pas : côté d'une case (m) ; x0, z0 : coin de la zone (m, monde).
   *   Le tour de la zone est un mur (ni eau ni gravier n'en sortent). puitsX / puitsZ : les bords en x / en z laissent
   *   au contraire l'eau s'en aller plus loin (elle quitte la simulation) ; le gravier qu'elle portait se dépose avant.
   */
  constructor({ nx = 160, nz = 160, pas = 0.025, x0 = -2, z0 = -2, puitsX = false, puitsZ = false } = {}) {
    Object.assign(this, { nx, nz, pas, x0, z0, puitsX, puitsZ });
    const n = nx * nz, F = () => new Float32Array(n);
    this.b = F(); this.s = F(); this.w = F(); this.c = F();
    this.fL = F(); this.fR = F(); this.fT = F(); this.fB = F();   // débits sortants (m³/s) vers −x, +x, −z, +z
    this.u = F(); this.v = F();                                   // vitesse de l'eau (m/s)
    this.mouille = F();                                           // 0 sec … 1 détrempé (aspect seulement)
    this.force = F(); this.px = F(); this.pz = F();               // jet : arrachement et poussée, remis à zéro à chaque pas
    this.m = F();                                                 // écume (0 … 1,6), emportée par le courant
    this.h = F(); this.cc = F(); this.w2 = F(); this.c2 = F(); this.ds = F();   // tampons
    this.cm = F(); this.m2 = F();
    this.f = F(); this.cf = F(); this.f2 = F();                   // fines en suspension (indice × hauteur d'eau), emportées par le courant
    this.lave = F();                                              // 0 surface sale (fines à lessiver) … 1 lavée
    this.solide = new Uint8Array(n);                              // 1 : obstacle (tubage, chenille…), ni eau ni gravier
    this.puits = new Uint8Array(n);                               // 1 : case de bord où l'eau quitte la zone
    this._bords();
    this.jet = { actif: false, x: 0, z: 0, dx: 0, dz: -1, pousse: 1, debit: 0.001, rayon: 0.07 };
    this.boite = [nx, nz, -1, -1];                                // cases actives (i0, j0, i1, j1), vide au départ
    this.boiteJet = null;
    this.t = 0; this.pair = 0; this.agite = 0;
    this.apports = 0;                                             // cuttings ajoutés depuis le début (m³), pour le bilan
    // compteurs cumulés (m³), pour l'affichage : gravier arraché par le jet (mis en suspension) et chassé devant lui
    this.arrache = 0; this.charrie = 0;
  }

  // ---------- repères ----------
  i(x) { return Math.floor((x - this.x0) / this.pas); }
  j(z) { return Math.floor((z - this.z0) / this.pas); }
  x(i) { return this.x0 + (i + 0.5) * this.pas; }
  z(j) { return this.z0 + (j + 0.5) * this.pas; }
  dans(i, j) { return i >= 0 && j >= 0 && i < this.nx && j < this.nz; }

  // le tour de la zone : mur, et rangée de puits juste à l'intérieur sur les bords ouverts
  _bords() {
    const { nx, nz, solide, puits } = this; puits.fill(0);
    for (let i = 0; i < nx; i++) { solide[i] = solide[(nz - 1) * nx + i] = 1; if (this.puitsZ) puits[nx + i] = puits[(nz - 2) * nx + i] = 1; }
    for (let j = 0; j < nz; j++) { solide[j * nx] = solide[j * nx + nx - 1] = 1; if (this.puitsX) puits[j * nx + 1] = puits[j * nx + nx - 2] = 1; }
  }

  /** Sol dur : f(x, z) → hauteur (m). */
  definisSol(f) { for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) this.b[j * this.nx + i] = f(this.x(i), this.z(j)); }
  /** Obstacles : f(x, z) → vrai si la case est occupée par un objet posé au sol. Le gravier qui s'y trouvait est repoussé autour. */
  definisObstacles(f) {
    if (typeof f === 'function') for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) this.solide[j * this.nx + i] = f(this.x(i), this.z(j)) ? 1 : 0;
    else this.solide.set(f);   // masque déjà calculé (une valeur par case)
    this._bords();
  }
  /** Couche de cuttings de départ : f(x, z) → épaisseur (m). */
  definisCuttings(f, eboulements = 30) {
    let v = 0; const a = this.pas * this.pas;
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) { const k = j * this.nx + i; this.s[k] = this.solide[k] ? 0 : Math.max(0, f(this.x(i), this.z(j))); v += this.s[k] * a; }
    this.apports += v; this.eboule(eboulements, true);
  }

  /** Couche de cuttings de départ donnée case par case (m) : le bourrelet déjà présent au collet. */
  chargeCuttings(tab) {
    let v = 0; const a = this.pas * this.pas;
    for (let k = 0; k < tab.length; k++) { const e = this.solide[k] ? 0 : Math.max(0, tab[k]); this.s[k] = e; v += e * a; }
    this.lave.fill(0);
    this.apports += v; return v;
  }

  // Gravier frais posé sur une case : il apporte ses fines, la surface redevient sale en proportion.
  _salit(k, e) { const a = this.s[k] + 0.001; this.lave[k] *= a / (a + e); }

  _etend(i0, j0, i1, j1) { const B = this.boite; if (i0 < B[0]) B[0] = i0; if (j0 < B[1]) B[1] = j0; if (i1 > B[2]) B[2] = i1; if (j1 > B[3]) B[3] = j1; }

  /**
   * Le forage sort des cuttings au collet : volume (m³) déposé en couronne autour de (x, z), entre les rayons r0 et r1,
   * plus épais près du trou. irreg(angle) → 0..1 module l'étalement (jamais symétrique sur le terrain) ;
   * humide 0..1 : les cuttings sortent mouillés.
   */
  ajouteCuttings(x, z, volume, r0 = 0.16, r1 = 0.5, irreg = null, humide = 0) {
    const { nx, pas: l } = this, R = Math.ceil(r1 / l) + 1, ci = this.i(x), cj = this.j(z); let somme = 0; const ks = [], qs = [];
    for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
      if (!this.dans(i, j)) continue; const k = j * nx + i; if (this.solide[k]) continue;
      const ddx = this.x(i) - x, ddz = this.z(j) - z, r = Math.hypot(ddx, ddz);
      const ext = irreg ? r0 + (r1 - r0) * (0.45 + 0.55 * irreg(Math.atan2(ddz, ddx))) : r1;
      if (r < r0 || r > ext) continue;
      const t = (r - r0) / (ext - r0), q = (1 - t) * (1 - t) * (0.25 + Math.min(1, t * 6));   // crête juste après le bord, puis décroît
      ks.push(k); qs.push(q); somme += q;
    }
    if (!somme) return 0;
    for (let n = 0; n < ks.length; n++) { const e = volume * qs[n] / somme / (l * l); this._salit(ks[n], e); this.s[ks[n]] += e; if (humide > this.mouille[ks[n]]) this.mouille[ks[n]] = humide; }
    this.apports += volume; this._eboulis = { i0: Math.max(1, ci - R - 2), j0: Math.max(1, cj - R - 2), i1: Math.min(nx - 2, ci + R + 2), j1: Math.min(this.nz - 2, cj + R + 2) };
    this._eboule(this._eboulis, 2, false);
    return volume;
  }

  // Cases libres d'un petit disque autour de (x, z). Si le point tombe sur un obstacle (sous une chenille, dans
  // l'emprise d'un pied) ou hors de la zone, le disque glisse jusqu'à la case libre la plus proche, cherchée jusqu'à
  // `cherche` mètres. Renvoie null si rien n'est libre.
  _disque(x, z, rayon, cherche) {
    const { nx, pas: l } = this, R = Math.ceil(rayon / l); let ci = this.i(x), cj = this.j(z); const ks = [];
    if (!this.dans(ci, cj) || this.solide[cj * nx + ci]) {   // anneaux de plus en plus larges autour du point
      let trouve = false; const M = Math.ceil(cherche / l);
      for (let r = 1; r <= M && !trouve; r++) { let mieux = 1e9, bi = 0, bj = 0;
        for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) { if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || !this.dans(i, j) || this.solide[j * nx + i]) continue;
          const d = (i - ci) * (i - ci) + (j - cj) * (j - cj); if (d < mieux) { mieux = d; bi = i; bj = j; } }
        if (mieux < 1e9) { ci = bi; cj = bj; trouve = true; } }
      if (!trouve) return null;
    }
    for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) if (this.dans(i, j) && !this.solide[j * nx + i] && Math.hypot(i - ci, j - cj) <= R + 0.5) ks.push(j * nx + i);
    if (!ks.length) return null;
    ks.ci = ci; ks.cj = cj; ks.R = R;
    return ks;
  }

  /**
   * Eau et saleté tombées de la foreuse en (x, z) : volumes en m³, étalés sur un petit disque. Sur un obstacle, l'eau
   * ruisselle jusqu'à la case libre la plus proche. Renvoie faux si rien n'a pu être déposé (hors zone).
   */
  ajoute(x, z, eau, sediments = 0, rayon = 0.05, cherche = 0.8) {
    const ks = this._disque(x, z, rayon, cherche); if (!ks) return false;
    const a = this.pas * this.pas * ks.length;
    for (const k of ks) { this.w[k] += eau / a; this.c[k] += sediments / a; this.f[k] += F_GRAVIER * sediments / a; }
    this.apports += sediments; this._etend(ks.ci - ks.R, ks.cj - ks.R, ks.ci + ks.R, ks.cj + ks.R);
    return true;
  }

  /**
   * Gravier sec projeté en (x, z) (cuttings soufflés hors du trou par l'air du marteau) : volume en m³, posé sur un
   * petit disque. Sur un obstacle, il retombe sur la case libre la plus proche. humide 0..1 : il sort mouillé (injection
   * d'eau). Renvoie faux si rien n'a pu être posé.
   */
  seme(x, z, volume, rayon = 0.06, cherche = 0.8, humide = 0) {
    const ks = this._disque(x, z, rayon, cherche); if (!ks) return false;
    const e = volume / (this.pas * this.pas * ks.length), m = this.mouille;
    for (const k of ks) { this._salit(k, e); this.s[k] += e; if (humide > m[k]) m[k] = humide; }
    this.apports += volume;
    return true;
  }

  // ---------- éboulement du gravier (angle de talus) ----------
  eboule(iter = 1, partout = false) { this._eboule({ i0: 1, j0: 1, i1: this.nx - 2, j1: this.nz - 2 }, iter, partout); }
  _eboule(B, iter, _partout) {
    const { nx, s, b, w, solide, pas: l } = this, lsec = TALUS_SEC * l, leau = TALUS_EAU * l;
    for (let it = 0; it < iter; it++) {
      const sens = (this.pair++ & 1) === 0;
      for (let jj = B.j0; jj <= B.j1; jj++) { const j = sens ? jj : B.j1 - (jj - B.j0);
        for (let ii = B.i0; ii <= B.i1; ii++) { const i = sens ? ii : B.i1 - (ii - B.i0), k = j * nx + i;
          let sk = s[k]; if (sk <= 0 || solide[k]) continue;
          const lim = w[k] > 0.002 ? leau : lsec, hk = b[k] + sk;
          let kk = k + 1, d;
          if (!solide[kk] && (d = hk - b[kk] - s[kk] - lim) > 0) { const m = Math.min(sk, d * 0.25); sk -= m; s[kk] += m; }
          kk = k - 1; if (!solide[kk] && (d = b[k] + sk - b[kk] - s[kk] - lim) > 0) { const m = Math.min(sk, d * 0.25); sk -= m; s[kk] += m; }
          kk = k + nx; if (!solide[kk] && (d = b[k] + sk - b[kk] - s[kk] - lim) > 0) { const m = Math.min(sk, d * 0.25); sk -= m; s[kk] += m; }
          kk = k - nx; if (!solide[kk] && (d = b[k] + sk - b[kk] - s[kk] - lim) > 0) { const m = Math.min(sk, d * 0.25); sk -= m; s[kk] += m; }
          s[k] = sk;
        } }
    }
  }

  // ---------- jet de la lance ----------
  _jet(dt) {
    const J = this.jet, { nx, nz, pas: l, w, force, px, pz, solide } = this;
    const r = J.rayon, long = 1 + 2.4 * J.pousse, R = Math.ceil(r * long * 1.7 / l) + 1;
    const ci = (J.x - this.x0) / l - 0.5, cj = (J.z - this.z0) / l - 0.5;
    const i0 = Math.max(1, Math.floor(ci - R)), i1 = Math.min(nx - 2, Math.ceil(ci + R)), j0 = Math.max(1, Math.floor(cj - R)), j1 = Math.min(nz - 2, Math.ceil(cj + R));
    if (i0 > i1 || j0 > j1) return;
    let somme = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i; if (solide[k]) continue;
      const ex = (i - ci) * l, ez = (j - cj) * l, d2 = (ex * ex + ez * ez) / (r * r);
      if (d2 < 4) somme += Math.exp(-d2);
      const al = ex * J.dx + ez * J.dz, tr = -ex * J.dz + ez * J.dx, ra = al > 0 ? r * long : r;
      const q = Math.exp(-(tr * tr) / (r * r) - (al * al) / (ra * ra));
      if (q > 0.02) { force[k] = q; px[k] = q * J.dx * J.pousse; pz[k] = q * J.dz * J.pousse; }
    }
    if (somme > 0) { const vol = J.debit * dt / (l * l) / somme;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i; if (solide[k]) continue;
        const ex = (i - ci) * l, ez = (j - cj) * l, d2 = (ex * ex + ez * ez) / (r * r); if (d2 < 4) w[k] += vol * Math.exp(-d2); } }
    // charriage : le jet chasse le gravier devant lui, case par case, dans le sens où il pointe (schéma amont, conservatif)
    const kb = Math.min(0.5, V_CHARRIE * dt / l) * J.pousse, ax = Math.abs(J.dx), az = Math.abs(J.dz), sx = J.dx > 0 ? 1 : -1, sz = J.dz > 0 ? nx : -nx, ds = this.ds, s = this.s;
    if (kb > 0) {
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i, q = force[k]; if (q < 0.05 || s[k] <= 0) continue;
        const m = s[k] * kb * q, mx = solide[k + sx] ? 0 : m * ax / (ax + az), mz = solide[k + sz] ? 0 : m * az / (ax + az);
        ds[k] -= mx + mz; ds[k + sx] += mx; ds[k + sz] += mz; this.charrie += (mx + mz) * l * l; }
      for (let j = j0 - 1; j <= j1 + 1; j++) for (let k = j * nx + i0 - 1, kf = j * nx + i1 + 1; k <= kf; k++) if (ds[k] !== 0) { s[k] += ds[k]; ds[k] = 0; }
    }
    this.boiteJet = [i0, j0, i1, j1]; this._etend(i0, j0, i1, j1);
  }

  // ---------- un pas de simulation ----------
  /** dt en secondes (≤ 1/60 conseillé pour des cases de 2,5 cm). */
  avance(dt) {
    const { nx, nz, pas: l, b, s, w, c, fL, fR, fT, fB, u, v, force, px, pz, solide, puits, h, cc, w2, c2, mouille, m, cm, m2, f, cf, f2, lave } = this;
    if (this.boiteJet) { const [a, bb, cI, d] = this.boiteJet; for (let j = bb; j <= d; j++) { const k0 = j * nx; force.fill(0, k0 + a, k0 + cI + 1); px.fill(0, k0 + a, k0 + cI + 1); pz.fill(0, k0 + a, k0 + cI + 1); } this.boiteJet = null; }
    if (this.jet.actif) this._jet(dt);
    this.t += dt;
    const B = this.boite;
    if (B[2] < B[0]) { this._seche(dt); return; }
    const i0 = Math.max(1, B[0] - 2), j0 = Math.max(1, B[1] - 2), i1 = Math.min(nx - 2, B[2] + 2), j1 = Math.min(nz - 2, B[3] + 2);
    const aire = l * l, gdt = G * l * dt, volMax = aire / dt;
    // niveau de l'eau et concentration, avec une case de marge
    for (let j = j0 - 1; j <= j1 + 1; j++) for (let k = j * nx + i0 - 1, kf = j * nx + i1 + 1; k <= kf; k++) {
      h[k] = b[k] + s[k] + w[k]; const wk = w[k]; if (wk > 1e-7) { cc[k] = Math.min(c[k] / wk, C_MAX); cm[k] = m[k] / wk; cf[k] = f[k] / wk; } else { cc[k] = 0; cm[k] = 0; cf[k] = 0; }
    }
    // 1. débits sortants
    for (let j = j0; j <= j1; j++) for (let k = j * nx + i0, kf = j * nx + i1; k <= kf; k++) {
      const wk = w[k];
      if (wk <= 0 || solide[k]) { fL[k] = fR[k] = fT[k] = fB[k] = 0; continue; }
      const hk = h[k], fr = 1 / (1 + dt * (FROT_BASE + FROT_FOND / (wk + W0)));
      let a = solide[k - 1] ? 0 : (fL[k] + gdt * (hk - h[k - 1])) * fr; if (a < 0) a = 0;
      let d = solide[k + 1] ? 0 : (fR[k] + gdt * (hk - h[k + 1])) * fr; if (d < 0) d = 0;
      let t = solide[k - nx] ? 0 : (fT[k] + gdt * (hk - h[k - nx])) * fr; if (t < 0) t = 0;
      let q = solide[k + nx] ? 0 : (fB[k] + gdt * (hk - h[k + nx])) * fr; if (q < 0) q = 0;
      if (force[k] > 0) {   // le jet chasse la lame d'eau devant lui
        const pv = V_POUSSE * wk * l, ax = px[k] * pv, az = pz[k] * pv;
        if (ax > 0) { if (!solide[k + 1] && d < ax) d = ax; } else if (!solide[k - 1] && a < -ax) a = -ax;
        if (az > 0) { if (!solide[k + nx] && q < az) q = az; } else if (!solide[k - nx] && t < -az) t = -az;
      }
      const tot = a + d + t + q, dispo = wk * volMax;
      if (tot > dispo) { const K = dispo / tot; a *= K; d *= K; t *= K; q *= K; }
      fL[k] = a; fR[k] = d; fT[k] = t; fB[k] = q;
    }
    // 2. eau et gravier en suspension déplacés ensemble (schéma amont, conservatif), vitesses
    const kdt = dt / aire;
    let ni0 = nx, nj0 = nz, ni1 = -1, nj1 = -1, agite = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i; if (solide[k]) { w2[k] = 0; c2[k] = 0; m2[k] = 0; f2[k] = 0; continue; }
      const eL = fR[k - 1], eR = fL[k + 1], eT = fB[k - nx], eB = fT[k + nx], sort = fL[k] + fR[k] + fT[k] + fB[k];
      if (eL + eR + eT + eB + sort === 0) { w2[k] = w[k]; c2[k] = c[k]; m2[k] = m[k]; f2[k] = f[k]; u[k] = 0; v[k] = 0; if (w[k] > 1e-6) { if (i < ni0) ni0 = i; if (i > ni1) ni1 = i; if (j < nj0) nj0 = j; if (j > nj1) nj1 = j; } continue; }
      let wn = w[k] + kdt * (eL + eR + eT + eB - sort); if (wn < 0) wn = 0;
      let cn = c[k] + kdt * (eL * cc[k - 1] + eR * cc[k + 1] + eT * cc[k - nx] + eB * cc[k + nx] - sort * cc[k]); if (cn < 0) cn = 0;
      let mn = m[k] + kdt * (eL * cm[k - 1] + eR * cm[k + 1] + eT * cm[k - nx] + eB * cm[k + nx] - sort * cm[k]); if (mn < 0) mn = 0;
      let fn = f[k] + kdt * (eL * cf[k - 1] + eR * cf[k + 1] + eT * cf[k - nx] + eB * cf[k + nx] - sort * cf[k]); if (fn < 0) fn = 0;
      w2[k] = wn; c2[k] = cn; m2[k] = mn; f2[k] = fn;
      const wm = Math.max(0.0006, 0.5 * (w[k] + wn));
      u[k] = (eL - fL[k] + fR[k] - eR) * 0.5 / (l * wm); v[k] = (eT - fT[k] + fB[k] - eB) * 0.5 / (l * wm);
      if (wn > 0.0004 && Math.abs(u[k]) + Math.abs(v[k]) > 0.03) agite++;
      if (wn > 1e-6) { if (i < ni0) ni0 = i; if (i > ni1) ni1 = i; if (j < nj0) nj0 = j; if (j > nj1) nj1 = j; }
    }
    // 3. arrachement et dépôt du gravier, infiltration, sol mouillé
    const perteM = Math.exp(-dt / T_ECUME), decCalme = Math.exp(-dt / T_DECANTE), decCourant = Math.exp(-dt / (3 * T_DECANTE)); let arr = 0;
    for (let j = j0; j <= j1; j++) for (let k = j * nx + i0, kf = j * nx + i1; k <= kf; k++) {
      if (solide[k]) continue;
      let wk = w2[k], ck = c2[k], sk = s[k], mk = m2[k], fk2 = f2[k];
      if (force[k] > 0) lave[k] += (1 - lave[k]) * Math.min(1, K_LAVE * V_JET * force[k] * dt);   // l'impact lave même sans lame d'eau
      if (wk > 0) {
        let vit = Math.sqrt(u[k] * u[k] + v[k] * v[k]); if (vit > 3) vit = 3;
        const fk = force[k], moteur = Math.max(0, vit - V_SEUIL) + V_JET * fk;
        let cap = K_CAP * (wk < W_CAP ? wk : W_CAP) * moteur; const plafond = C_MAX * wk; if (cap > plafond) cap = plafond;
        if (cap > ck) { let q = K_ARRACHE * (cap - ck) * dt; if (q > sk) q = sk; sk -= q; ck += q; if (fk > 0) arr += q; fk2 += F_GRAVIER * q * (1 - 0.7 * lave[k]); }
        else { const q = Math.min(ck, K_DEPOT * (ck - cap) * dt); sk += q; ck -= q; }
        // écume : faite sous le jet et par l'eau rapide, elle crève peu à peu (plus vite sur une pellicule)
        // fines : l'eau qui frotte une surface encore sale se charge, et la surface s'épuise ; elles décantent lentement
        if (moteur > 0) {
          const sale = (1 - lave[k]) * (sk > 0.002 ? 1 : 0.35 + 0.65 * sk / 0.002), sat = F_SAT * wk;
          if (sale > 0 && fk2 < sat) { fk2 += Math.min(sat - fk2, K_FINES * moteur * sale * wk * dt); }
          if (fk <= 0) lave[k] += (1 - lave[k]) * Math.min(1, K_LAVE * moteur * dt);
        }
        fk2 *= vit > 0.15 || fk > 0 ? decCourant : decCalme; if (fk2 > F_SAT * 1.5 * wk) fk2 = F_SAT * 1.5 * wk;
        mk = (mk + dt * (K_ECUME_JET * fk + (vit > V_ECUME && wk > 0.001 ? K_ECUME_VIT * (vit - V_ECUME) : 0))) * (wk < 0.0008 ? perteM * perteM : perteM);
        if (mk > ECUME_MAX) mk = ECUME_MAX; else if (mk < 0.002) mk = 0;
        { const w0 = wk; wk -= (wk < FILM ? 25 : 1) * INFILTRE * dt; if (wk > 0) fk2 *= wk / w0; }   // l'eau bue laisse ses fines au sol
        if (puits[k]) { const kp = Math.max(0, 1 - 9 * dt); wk *= kp; fk2 *= kp; sk += ck; ck = 0; }   // bord ouvert : l'eau continue plus loin, sans son gravier
        if (wk <= 1e-7) { wk = 0; sk += ck; ck = 0; mk = 0; fk2 = 0; }
        const hum = wk > 0.0012 ? 1 : wk / 0.0012; if (hum > mouille[k]) mouille[k] += (hum - mouille[k]) * Math.min(1, dt * 12);
      } else { mk = 0; fk2 = 0; if (ck > 0) { sk += ck; ck = 0; } }
      w[k] = wk; c[k] = ck; s[k] = sk; m[k] = mk; f[k] = fk2;
    }
    this.arrache += arr * aire;
    // 4. le gravier miné par l'eau s'éboule
    this._eboule({ i0, j0, i1, j1 }, 1, false);
    if (this._eboulis) { this._eboule(this._eboulis, 1, false); if (++this._eboulis.n > 40) this._eboulis = null; }
    this._seche(dt);
    this.boite = [ni0, nj0, ni1, nj1];
    this.agite = agite;   // cases où l'eau coule encore (au-dessous de quelques-unes, la nappe est au repos)
  }

  /**
   * Nappe au repos : plus rien ne coule, il ne reste qu'à laisser le sol boire les flaques et sécher. Remplace avance()
   * tant que rien ne vient troubler l'eau (jet, apport, obstacle déplacé) ; dt peut être long (une seconde).
   */
  repos(dt) {
    const { nx, nz, w, c, s, u, v, mouille, m, f } = this, B = this.boite, perteM = Math.exp(-dt / (0.5 * T_ECUME)), dec = Math.exp(-dt / T_DECANTE); this.t += dt;
    if (B[2] >= B[0]) {
      const i0 = Math.max(1, B[0]), j0 = Math.max(1, B[1]), i1 = Math.min(nx - 2, B[2]), j1 = Math.min(nz - 2, B[3]);
      let ni0 = nx, nj0 = nz, ni1 = -1, nj1 = -1;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * nx + i; let wk = w[k]; if (m[k] > 0) m[k] = wk > 0 && m[k] > 0.01 ? m[k] * perteM : 0; if (f[k] > 0) f[k] = wk > 0 && f[k] > 1e-6 * wk ? f[k] * dec : 0; if (wk <= 0) continue;
        if (c[k] > 0) { s[k] += c[k]; c[k] = 0; }
        const w0 = wk; wk -= (wk < FILM ? 25 : 1) * INFILTRE * dt; u[k] = 0; v[k] = 0; if (wk > 0) f[k] *= wk / w0;
        if (wk <= 1e-7) { wk = 0; f[k] = 0; } else { if (i < ni0) ni0 = i; if (i > ni1) ni1 = i; if (j < nj0) nj0 = j; if (j > nj1) nj1 = j; if (wk > 0.0012) mouille[k] = 1; }
        w[k] = wk;
      }
      this.boite = [ni0, nj0, ni1, nj1];
    }
    for (let n = 0; n < 8; n++) this._seche(dt / 8);
  }

  _seche(dt) {   // une case sur 8 par pas : le séchage est lent, inutile de tout parcourir à chaque fois
    const { mouille, w } = this, n = mouille.length, pasS = 8, d = SECHAGE * dt * pasS;
    for (let k = (this._ks = ((this._ks || 0) + 1) % pasS); k < n; k += pasS) if (mouille[k] > 0 && w[k] <= 0) mouille[k] = Math.max(0, mouille[k] - d);
  }

  /** Hauteur du dessus des cuttings (m) en (x, z), interpolée : pour poser les pieds ou un objet. */
  hauteur(x, z) {
    const { nx, nz, pas: l, b, s } = this, fx = Math.min(nx - 1.001, Math.max(0, (x - this.x0) / l - 0.5)), fz = Math.min(nz - 1.001, Math.max(0, (z - this.z0) / l - 0.5));
    const i = Math.floor(fx), j = Math.floor(fz), a = fx - i, c = fz - j, k = j * nx + i;
    return (b[k] + s[k]) * (1 - a) * (1 - c) + (b[k + 1] + s[k + 1]) * a * (1 - c) + (b[k + nx] + s[k + nx]) * (1 - a) * c + (b[k + nx + 1] + s[k + nx + 1]) * a * c;
  }

  /**
   * Inventaire en litres. zones : { nom: (x, z) => bool } ; chaque case compte dans la première zone qui l'accepte,
   * sinon dans « ailleurs ». ecart = total − apports : doit rester nul (rien n'apparaît, rien ne disparaît).
   */
  bilan(zones = {}) {
    const { nx, nz, s, c, w } = this, a = this.pas * this.pas * 1000, noms = Object.keys(zones), r = { ailleurs: 0, suspension: 0, eau: 0 };
    for (const n of noms) r[n] = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i; r.suspension += c[k] * a; r.eau += w[k] * a; if (s[k] <= 0) continue;
      const x = this.x(i), z = this.z(j); let mis = false;
      for (const n of noms) if (zones[n](x, z)) { r[n] += s[k] * a; mis = true; break; }
      if (!mis) r.ailleurs += s[k] * a;
    }
    r.total = r.ailleurs + r.suspension + noms.reduce((t, n) => t + r[n], 0);
    r.apports = this.apports * 1000; r.ecart = r.total - r.apports;
    return r;
  }
}
