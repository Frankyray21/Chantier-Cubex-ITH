// salete.js — (v47) saleté lavable de la foreuse : cœur du calcul (aucune dépendance, ni three ni DOM).
//
// Les foreurs arrosent entre chaque tige pour nettoyer la foreuse. Ici, un volume de petites cases (5 cm, 8 cm sur
// téléphone) couvre toute la machine. Chaque case porte quatre octets, qui sont aussi la texture 3D lue par le shader
// d'usure (p3d/viewer/usure-shader.js, USURE_SALETE) à la position de chaque fragment :
//   r  fond de saleté de la machine (crasse, boue séchée, poussière de roc) : 255 = jamais lavé, 0 = lavé ;
//   g  cuttings frais projetés par le forage (0 = rien, 255 = croûte épaisse) ;
//   b  mouillé : au-dessus de 200 l'eau coule encore (filets et gouttes du shader, quelques secondes après le jet) ;
//      en dessous la surface est seulement mouillée et sèche lentement (0 = sec) ;
//   a  255 si une surface de la machine passe dans la case, 128 si ce n'est qu'une surface « tenace » (chenilles) :
//      seules ces cases portent un volume de saleté (bilan). Le shader ne lit pas ce canal.
// Les champs r, g, b sont écrits dans toutes les cases, occupées ou non : lus avec interpolation, ils restent lisses,
// et une pièce qui bouge (tête de rotation, tige) prend la saleté de l'endroit où elle passe.
//
// Simulation continue : rien n'apparaît ni ne disparaît. Ce que le jet arrache (lave) est rendu en m³ à l'appelant,
// qui le fait tomber au sol avec l'eau (lavage.js : ajoute) ; ce que le forage colle sur la machine (depose) est pris
// sur les cuttings qui sortent du trou. volume() fait l'inventaire.

const E_FRAIS = 0.0004;        // m : épaisseur de la croûte de cuttings frais quand g = 255
const E_FOND_BAS = 0.00025;    // m : fond de boue séchée dans le bas de la machine (r = 255)
const E_FOND_HAUT = 0.00003;   // m : simple voile de poussière en hauteur
const R_LAVE = 0.13;           // m : rayon nettoyé autour du point d'impact du jet
const R_MOUILLE = 0.22;        // m : rayon mouillé (éclaboussures)
const R_COULE = 0.11;          // m : rayon de l'eau qui dégouline sous l'impact…
const ETALE = 0.07;            // … et qui s'étale en descendant (m de rayon par mètre de chute)
const K_FRAIS = 9;             // 1/s : les cuttings frais partent en une passe du jet
const K_FOND = 3.2;            // 1/s : la boue séchée demande d'insister
const T_SEC = 240;             // s : une surface mouillée met ≈ 4 min à sécher (air humide de la mine)
const B_COULE = 200;           // octet b au-dessus duquel l'eau coule encore sur la surface
const T_COULE = 5;             // s : l'eau finit de ruisseler quelques secondes après le passage du jet
const R_DEPOT = 1.9;           // m : les cuttings soufflés collent jusqu'à 1,9 m du trou…
const H_DEPOT = 1.7;           // m : … et jusqu'à 1,7 m de haut
const K_DEPOT = 0.85 / 1.524;  // par mètre foré : une tige de 5 pi encroûte presque (0,85) ce qui touche le collet
const TENACE = 0.85;           // part de la boue des chenilles que le jet n'enlève pas (même valeur dans le shader : salFond ≥ 0,85 × frottement)
const A_TENACE = 128;          // octet a d'une case que seules des surfaces tenaces traversent

export class Salete {
  /** boite : [x0, y0, z0, x1, y1, z1] (monde, m) ; pas : côté d'une case (m). */
  constructor({ boite, pas = 0.05 }) {
    const [x0, y0, z0, x1, y1, z1] = boite;
    this.pas = pas; this.x0 = x0; this.y0 = y0; this.z0 = z0;
    const nx = this.nx = Math.max(3, Math.ceil((x1 - x0) / pas)), ny = this.ny = Math.max(3, Math.ceil((y1 - y0) / pas)), nz = this.nz = Math.max(3, Math.ceil((z1 - z0) / pas));
    const n = this.n = nx * ny * nz, d = this.d = new Uint8Array(n * 4);
    for (let q = 0; q < d.length; q += 4) d[q] = 255;
    this.capF = E_FRAIS * pas * pas;                       // m³ de cuttings frais d'une case occupée à g = 255
    this.capL = new Float32Array(ny);                      // m³ de fond d'une case occupée à r = 255, selon la hauteur
    for (let j = 0; j < ny; j++) { const t = Math.min(1, Math.max(0, (y0 + (j + 0.5) * pas - 0.3) / 1.0)); this.capL[j] = (E_FOND_BAS + (E_FOND_HAUT - E_FOND_BAS) * t) * pas * pas; }
    this.occupees = 0;
    this.sale = null;        // boîte de cases modifiées depuis le dernier envoi à la carte graphique [i0, j0, k0, i1, j1, k1]
    this.mouillees = null;   // boîte des cases mouillées (séchage)
    this.coulantes = null;   // boîte des cases où l'eau coule encore (b > 200)
    this._g = 0x9e3779b9 | 0; this._depot = null;
  }

  // tirage reproductible (xorshift32) dans [0, 1[
  _alea() { let g = this._g; g ^= g << 13; g ^= g >>> 17; g ^= g << 5; this._g = g; return (g >>> 0) / 4294967296; }
  _touche(B, i0, j0, k0, i1, j1, k1) {
    if (!B) return [i0, j0, k0, i1, j1, k1];
    if (i0 < B[0]) B[0] = i0; if (j0 < B[1]) B[1] = j0; if (k0 < B[2]) B[2] = k0; if (i1 > B[3]) B[3] = i1; if (j1 > B[4]) B[4] = j1; if (k1 > B[5]) B[5] = k1;
    return B;
  }
  // bornes d'un intervalle [a, b] (m) sur un axe, en cases intérieures (le bord du volume n'est jamais modifié)
  _borne(a, b, o, n) { return [Math.max(1, Math.floor((a - o) / this.pas)), Math.min(n - 2, Math.floor((b - o) / this.pas))]; }

  /**
   * Surfaces de la machine : triangles en coordonnées du monde (P : x, y, z par sommet ; idx : indices ou null).
   * Marque les cases traversées (un grand triangle est parcouru point par point). tenace : chenilles et train de
   * roulement, dont la boue ne part presque pas au jet ; une surface ordinaire dans la même case l'emporte.
   */
  occupe(P, idx = null, tenace = false) {
    const { nx, ny, nz, pas, x0, y0, z0, d } = this, inv = 1 / pas, nt = idx ? idx.length : P.length / 3;
    const X1 = x0 + nx * pas, Y1 = y0 + ny * pas, Z1 = z0 + nz * pas; let nb = 0;
    for (let t = 0; t < nt; t += 3) {
      const a = (idx ? idx[t] : t) * 3, b = (idx ? idx[t + 1] : t + 1) * 3, c = (idx ? idx[t + 2] : t + 2) * 3;
      const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
      if ((ax < x0 && bx < x0 && cx < x0) || (ax > X1 && bx > X1 && cx > X1) || (ay < y0 && by < y0 && cy < y0) || (ay > Y1 && by > Y1 && cy > Y1) || (az < z0 && bz < z0 && cz < z0) || (az > Z1 && bz > Z1 && cz > Z1)) continue;
      const l = Math.max(Math.abs(bx - ax), Math.abs(by - ay), Math.abs(bz - az), Math.abs(cx - ax), Math.abs(cy - ay), Math.abs(cz - az), Math.abs(cx - bx), Math.abs(cy - by), Math.abs(cz - bz));
      const s = l > pas * 0.7 ? Math.min(400, Math.ceil(l / (pas * 0.7))) : 1;
      for (let u = 0; u <= s; u++) for (let w = 0; w <= s - u; w++) {
        const fu = u / s, fw = w / s, x = ax + (bx - ax) * fu + (cx - ax) * fw, y = ay + (by - ay) * fu + (cy - ay) * fw, z = az + (bz - az) * fu + (cz - az) * fw;
        const i = Math.floor((x - x0) * inv), j = Math.floor((y - y0) * inv), k = Math.floor((z - z0) * inv);
        if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) continue;
        const q = ((k * ny + j) * nx + i) * 4 + 3, o = d[q];
        if (!o) { d[q] = tenace ? A_TENACE : 255; nb++; } else if (o === A_TENACE && !tenace) d[q] = 255;
      }
    }
    this.occupees += nb; this._depot = null;
    return nb;
  }

  /**
   * Le jet frappe en (px, py, pz) pendant dt secondes. Autour de l'impact : cuttings frais et fond de saleté arrachés,
   * tout est mouillé. coule : l'eau dégouline sous l'impact (mouille et rince lentement ce qui est dessous).
   * Renvoie le volume de saleté arraché (m³), à faire tomber au sol avec l'eau.
   */
  lave(px, py, pz, dt, force = 1, coule = true) {
    const { nx, ny, nz, pas, x0, y0, z0, d, capL } = this, cF = this.capF / 255;
    const [i0, i1] = this._borne(px - R_MOUILLE, px + R_MOUILLE, x0, nx), [j0, j1] = this._borne(py - R_MOUILLE, py + R_MOUILLE, y0, ny), [k0, k1] = this._borne(pz - R_MOUILLE, pz + R_MOUILLE, z0, nz);
    if (i0 > i1 || k0 > k1 || (j0 > j1 && !coule)) return 0;
    const R2 = R_LAVE * R_LAVE, M2 = R_MOUILLE * R_MOUILLE, C2 = R_COULE * R_COULE, aF = K_FRAIS * dt * force * 255, aL = K_FOND * dt * force * 255;
    let vol = 0, change = false;
    for (let k = k0; k <= k1; k++) { const dz = z0 + (k + 0.5) * pas - pz;
      for (let j = j0; j <= j1; j++) { const dy = y0 + (j + 0.5) * pas - py, cL = capL[j] / 255;
        for (let i = i0; i <= i1; i++) { const dx = x0 + (i + 0.5) * pas - px, r2 = dx * dx + dy * dy + dz * dz; if (r2 >= M2) continue;
          const q = ((k * ny + j) * nx + i) * 4, m = Math.min(255, (420 * (1 - r2 / M2)) | 0);
          if (m > d[q + 2]) { d[q + 2] = m; change = true; }
          if (r2 >= R2) continue;
          const w = 1 - r2 / R2; let a = d[q + 1];
          if (a) { const e = Math.min(a, Math.floor(aF * w + this._alea())); if (e) { d[q + 1] = a - e; change = true; if (d[q + 3]) vol += e * cF; } }
          a = d[q];
          if (a) { const e = Math.min(a, Math.floor(aL * w + this._alea())); if (e) { d[q] = a - e; change = true; const o = d[q + 3]; if (o) vol += e * cL * (o === A_TENACE ? 1 - TENACE : 1); } }
        } } }
    let jb = j0, ia = i0, ib = i1, ka = k0, kb = k1;
    if (coule) {   // ruissellement : une colonne sous l'impact, jusqu'au bas du volume ; l'eau s'étale en descendant
      const rMax = R_COULE + ETALE * Math.max(0, py - y0), R2max = rMax * rMax;
      const [c0, c1] = this._borne(px - rMax, px + rMax, x0, nx), [e0, e1] = this._borne(pz - rMax, pz + rMax, z0, nz), jh = Math.min(ny - 2, Math.floor((py - R_LAVE * 0.5 - y0) / pas));
      jb = 1; ia = Math.min(ia, c0); ib = Math.max(ib, c1); ka = Math.min(ka, e0); kb = Math.max(kb, e1);
      for (let k = e0; k <= e1; k++) { const dz = z0 + (k + 0.5) * pas - pz;
        for (let i = c0; i <= c1; i++) { const dx = x0 + (i + 0.5) * pas - px, r2 = dx * dx + dz * dz; if (r2 >= R2max) continue;
          for (let j = 1; j <= jh; j++) { const q = ((k * ny + j) * nx + i) * 4, rc = R_COULE + ETALE * Math.max(0, py - (y0 + (j + 0.5) * pas)), c2 = rc * rc; if (r2 >= c2) continue;
            const w = 1 - r2 / c2, m = (255 * Math.min(1, w * 3)) | 0;
            if (m > d[q + 2]) { d[q + 2] = m; change = true; }
            let a = d[q + 1];
            if (a) { const e = Math.min(a, Math.floor(aF * 0.22 * w + this._alea())); if (e) { d[q + 1] = a - e; change = true; if (d[q + 3]) vol += e * cF; } }
            a = d[q];
            if (a) { const e = Math.min(a, Math.floor(aL * 0.07 * w + this._alea())); if (e) { d[q] = a - e; change = true; const o = d[q + 3]; if (o) vol += e * capL[j] / 255 * (o === A_TENACE ? 1 - TENACE : 1); } }
          } } }
    }
    if (change && ia <= ib && ka <= kb) { const hj = Math.max(j1, jb), bj = Math.min(jb, j0); this.sale = this._touche(this.sale, ia, bj, ka, ib, hj, kb); this.mouillees = this._touche(this.mouillees, ia, bj, ka, ib, hj, kb); this.coulantes = this._touche(this.coulantes, ia, bj, ka, ib, hj, kb); }
    return vol;
  }

  // poids du dépôt de cuttings autour du trou (x, z), dont le collet est à la hauteur yBas : par colonne et par couche
  _poids(x, z, yBas) {
    const D = this._depot; if (D && D.x === x && D.z === z && D.y === yBas) return D;
    const { nx, ny, nz, pas, x0, y0, z0, d } = this;
    const [i0, i1] = this._borne(x - R_DEPOT, x + R_DEPOT, x0, nx), [k0, k1] = this._borne(z - R_DEPOT, z + R_DEPOT, z0, nz), [j0, j1] = this._borne(yBas - 0.1, yBas + H_DEPOT, y0, ny);
    const li = Math.max(0, i1 - i0 + 1), lk = Math.max(0, k1 - k0 + 1), col = new Float32Array(li * lk), couche = new Float32Array(Math.max(0, j1 - j0 + 1));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      const dx = x0 + (i + 0.5) * pas - x, dz = z0 + (k + 0.5) * pas - z, r = Math.hypot(dx, dz); if (r >= R_DEPOT) continue;
      const bord = Math.min(1, (R_DEPOT - r) / 0.4), cote = 0.78 + 0.22 * (r > 1e-6 ? dx / r : 1);   // un peu plus du côté ouvert des tables (+x)
      col[(k - k0) * li + (i - i0)] = (r < 0.12 ? 1 : Math.exp(-(r - 0.12) / 0.5)) * bord * cote;
    }
    for (let j = j0; j <= j1; j++) { const h = y0 + (j + 0.5) * pas - yBas; couche[j - j0] = h < 0.6 ? 1 : Math.max(0, 1 - (h - 0.6) / (H_DEPOT - 0.6)); }
    let somme = 0;   // somme des poids des cases occupées : volume déposé par unité de g quand rien n'est saturé
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) { const cj = couche[j - j0]; if (!cj) continue;
      for (let i = i0; i <= i1; i++) if (d[((k * ny + j) * nx + i) * 4 + 3]) somme += col[(k - k0) * li + (i - i0)] * cj; }
    return (this._depot = { x, z, y: yBas, i0, i1, j0, j1, k0, k1, li, col, couche, somme });
  }

  /**
   * Le forage avance de `metres` : les cuttings soufflés du collet (x, yBas, z) collent sur ce qui l'entoure. Au plus
   * volMax (m³) est déposé ; mouille : ils sortent mouillés (injection d'eau). Renvoie le volume déposé (m³).
   */
  depose(x, z, yBas, metres, volMax = Infinity, mouille = true) {
    if (!(metres > 0) || !(volMax > 0)) return 0;
    const D = this._poids(x, z, yBas); if (!D.somme) return 0;
    const { nx, ny, d } = this, { i0, i1, j0, j1, k0, k1, li, col, couche } = D, cF = this.capF / 255;
    let gain = metres * K_DEPOT * 255; const prevu = gain * D.somme * cF; if (prevu > volMax) gain *= volMax / prevu;
    let vol = 0, g = this._g;
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      const wc = col[(k - k0) * li + (i - i0)]; if (!wc) continue;
      const m = mouille ? (150 * Math.min(1, wc * 2.5)) | 0 : 0;
      for (let j = j0; j <= j1; j++) { const w = wc * couche[j - j0]; if (!w) continue;
        const q = ((k * ny + j) * nx + i) * 4, a = d[q + 1];
        if (a < 255) { g ^= g << 13; g ^= g >>> 17; g ^= g << 5; const e = Math.min(255 - a, Math.floor(gain * w + (g >>> 0) / 4294967296)); if (e) { d[q + 1] = a + e; if (d[q + 3]) vol += e * cF; } }
        if (m > d[q + 2]) d[q + 2] = m;
      } }
    this._g = g;
    this.sale = this._touche(this.sale, i0, j0, k0, i1, j1, k1);
    if (mouille) this.mouillees = this._touche(this.mouillees, i0, j0, k0, i1, j1, k1);
    return vol;
  }

  /**
   * L'eau finit de couler : les cases « ruisselantes » (b > 200) redescendent à « mouillé » en quelques secondes.
   * dt en secondes (appel plusieurs fois par seconde tant qu'il en reste : vrai tant qu'il y a des cases à suivre).
   */
  ecoule(dt) {
    const B = this.coulantes; if (!B) return false;
    const { nx, ny, d } = this, x = (255 - B_COULE) * dt / T_COULE; let n0 = null;
    for (let k = B[2]; k <= B[5]; k++) for (let j = B[1]; j <= B[4]; j++) for (let i = B[0]; i <= B[3]; i++) {
      const q = ((k * ny + j) * nx + i) * 4 + 2, a = d[q]; if (a <= B_COULE) continue;
      const v = Math.max(B_COULE, a - Math.floor(x + this._alea())); d[q] = v;
      if (v > B_COULE) n0 = this._touche(n0, i, j, k, i, j, k);
    }
    this.sale = this._touche(this.sale, ...B); this.coulantes = n0;
    return true;
  }

  /**
   * Points d'où l'eau s'égoutte sous l'impact (px, py, pz) : dessous des pièces mouillées de la colonne où l'eau
   * dégouline (une case occupée et ruisselante au-dessus de deux cases vides). Renvoie [x, y, z, h, …] dans le repère
   * du volume ; h : hauteur libre sous le point (m) jusqu'à la pièce suivante, 9 s'il n'y a plus rien jusqu'au sol.
   */
  egouts(px, py, pz, max = 8) {
    const { nx, ny, pas, x0, y0, z0, d } = this, pts = [], L = nx * 4;
    const [c0, c1] = this._borne(px - R_COULE, px + R_COULE, x0, nx), [e0, e1] = this._borne(pz - R_COULE, pz + R_COULE, z0, this.nz), jh = Math.min(ny - 2, Math.floor((py + R_LAVE - y0) / pas));
    for (let k = e0; k <= e1; k++) for (let i = c0; i <= c1; i++) for (let j = jh; j >= 2; j--) {
      const q = ((k * ny + j) * nx + i) * 4;
      if (!d[q + 3] || d[q + 2] <= 150 || d[q - L + 3] || d[q - 2 * L + 3]) continue;
      let jj = j - 3; while (jj >= 0 && !d[q - (j - jj) * L + 3]) jj--;
      pts.push(x0 + (i + 0.2 + 0.6 * this._alea()) * pas, y0 + j * pas, z0 + (k + 0.2 + 0.6 * this._alea()) * pas, jj >= 0 ? (j - jj - 1) * pas : 9);
    }
    while (pts.length > max * 4) pts.splice(Math.floor(this._alea() * (pts.length / 4)) * 4, 4);
    return pts;
  }

  /**
   * Séchage : dt en secondes. Appel toutes les secondes environ, ou plusieurs fois par seconde tant que de l'eau coule
   * (coulantes) : le ruissellement s'éteint en douceur, le séchage lent n'est refait qu'une fois par seconde.
   */
  seche(dt) {
    if (this.coulantes) this.ecoule(dt);
    this._accS = (this._accS || 0) + dt; if (this._accS < 1 && this.coulantes) return true;
    dt = this._accS; this._accS = 0;
    const B = this.mouillees; if (!B) return false;
    const { nx, ny, d } = this, x = B_COULE * dt / T_SEC; let n0 = null;
    for (let k = B[2]; k <= B[5]; k++) for (let j = B[1]; j <= B[4]; j++) for (let i = B[0]; i <= B[3]; i++) {
      const q = ((k * ny + j) * nx + i) * 4 + 2, a = d[q]; if (!a) continue;
      if (a > B_COULE) { n0 = this._touche(n0, i, j, k, i, j, k); continue; }   // l'eau y coule encore (ecoule)
      const v = Math.max(0, a - Math.floor(x + this._alea())); d[q] = v;
      if (v) n0 = this._touche(n0, i, j, k, i, j, k);
    }
    this.sale = this._touche(this.sale, ...B); this.mouillees = n0;
    return true;
  }

  /** Inventaire (m³) de la saleté portée par la machine : { fond, frais, total }. */
  volume() {
    const { nx, ny, nz, d, capL } = this, cF = this.capF / 255; let fond = 0, frais = 0;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) { const cL = capL[j] / 255; let q = (k * ny + j) * nx * 4;
      for (let i = 0; i < nx; i++, q += 4) { const o = d[q + 3]; if (!o) continue;
        fond += (o === A_TENACE ? 255 * TENACE + d[q] * (1 - TENACE) : d[q]) * cL; frais += d[q + 1] * cF; } }
    return { fond, frais, total: fond + frais };
  }

  /** Case (indice) du point (x, y, z), ou -1 hors du volume. */
  indice(x, y, z) {
    const i = Math.floor((x - this.x0) / this.pas), j = Math.floor((y - this.y0) / this.pas), k = Math.floor((z - this.z0) / this.pas);
    return i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz ? -1 : (k * this.ny + j) * this.nx + i;
  }
}
