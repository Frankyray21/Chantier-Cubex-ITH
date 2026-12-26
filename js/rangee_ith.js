// rangee_ith.js : équipements de la place de travail type « Typical Cubex Work Place » (dessin M.R.I.), contre la paroi +Y :
// support grillagé au front (pile de panneaux de grillage de la cage, pieces-3d grillage-cage), puis à côté du surcompresseur :
// conteneur rouge, palette de rétention avec trois barils, coffre à outils ITH (pieces-3d coffre-dd, dessin 087).
// Le conteneur, la palette, les barils et le support sont construits ici (pas de modèle pieces-3d) : tôles pliées,
// charnières, poignées, cerclages des barils, caillebotis de la palette. Peinture rouge usée et sale (jamais pâle).
import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const IN = 0.0254;
const mat = (couleur, rug = 0.6, met = 0.2, extra = {}) => new THREE.MeshStandardMaterial({ color: couleur, roughness: rug, metalness: met, ...extra });
const M = {
  rouge: mat(0x5a0c0b, 0.62, 0.25),        // rouge de chantier terni (couleur sRGB déjà assombrie)
  rougeSale: mat(0x43100d, 0.72, 0.2),
  acier: mat(0x3a3c3e, 0.45, 0.85),
  acierNu: mat(0x6c6a66, 0.38, 0.9),
  noir: mat(0x151617, 0.7, 0.3),
  jaune: mat(0x8a6a08, 0.55, 0.0),         // polyéthylène jaune de la palette de rétention, sali
  caoutchouc: mat(0x111111, 0.85, 0),
  baril: mat(0x6f7174, 0.5, 0.55),         // baril d'acier gris
  barilHaut: mat(0x585a5d, 0.45, 0.6),
  galva: mat(0x77797a, 0.5, 0.8),
  boue: mat(0x2a2825, 0.9, 0),
  etiquette: mat(0xb9b3a2, 0.7, 0),
};

function boite(l, h, p, m, x = 0, y = 0, z = 0) { const g = new THREE.Mesh(new THREE.BoxGeometry(l, h, p), m); g.position.set(x, y, z); return g; }
function cyl(r, h, m, seg = 24, x = 0, y = 0, z = 0, rx = 0, rz = 0) {
  const g = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m); g.position.set(x, y, z); g.rotation.set(rx, 0, rz); return g;
}
// tube rectangulaire creux (cadre) : 4 boîtes autour d'un axe
function cadreRect(L, a, b, ep, m, axe = 'x') {
  const g = new THREE.Group();
  const dims = axe === 'x' ? [[L, ep, b], [L, ep, b], [L, a, ep], [L, a, ep]] : axe === 'y' ? [[ep, L, b], [ep, L, b], [a, L, ep], [a, L, ep]] : [[ep, b, L], [ep, b, L], [a, ep, L], [a, ep, L]];
  const pos = axe === 'x' ? [[0, (a - ep) / 2, 0], [0, -(a - ep) / 2, 0], [0, 0, (b - ep) / 2], [0, 0, -(b - ep) / 2]]
    : axe === 'y' ? [[(a - ep) / 2, 0, 0], [-(a - ep) / 2, 0, 0], [0, 0, (b - ep) / 2], [0, 0, -(b - ep) / 2]]
      : [[(a - ep) / 2, 0, 0], [-(a - ep) / 2, 0, 0], [0, (b - ep) / 2, 0], [0, -(b - ep) / 2, 0]];
  dims.forEach((d, i) => g.add(boite(...d, m, ...pos[i])));
  return g;
}

// ---------------------------------------------------------------- conteneur rouge (armoire d'entreposage soudée)
// 63 × 39 × 63 po : caisse en tôle 12 ga sur patins, deux portes battantes à l'avant (côté allée, +z local),
// raidisseurs embossés, charnières à piano, poignée à came et moraillon, oreilles de levage sur le dessus, fourches au bas.
export function conteneur() {
  const g = new THREE.Group(); g.name = 'Conteneur_Rouge';
  const L = 63 * IN, P = 39 * IN, H = 63 * IN, Y0 = 4 * IN, t = 0.003;
  // patins (UPN) et fourreaux de fourche
  for (const s of [-1, 1]) g.add(boite(L, Y0, 3 * IN, M.acier, 0, Y0 / 2, s * (P / 2 - 1.5 * IN)));
  for (const s of [-1, 1]) { const f = cadreRect(P, 2.5 * IN, 7 * IN, 0.005, M.acier, 'z'); f.position.set(s * L * 0.27, Y0 - 1.25 * IN, 0); g.add(f); }
  // caisse : fond, dos, côtés, toit (un peu plus large : larmier)
  g.add(boite(L, t, P, M.rouge, 0, Y0 + t / 2, 0));
  g.add(boite(L, H, t, M.rouge, 0, Y0 + H / 2, -P / 2 + t / 2));
  for (const s of [-1, 1]) g.add(boite(t, H, P, M.rouge, s * (L / 2 - t / 2), Y0 + H / 2, 0));
  g.add(boite(L + 0.03, 0.004, P + 0.03, M.rouge, 0, Y0 + H + 0.002, 0));
  // raidisseurs embossés sur les côtés et le dos (bandes en saillie)
  for (const s of [-1, 1]) for (const k of [-1, 0, 1]) g.add(boite(0.012, H - 0.12, 0.05, M.rouge, s * (L / 2 + 0.004), Y0 + H / 2, k * P * 0.3));
  for (const k of [-2, -1, 0, 1, 2]) g.add(boite(0.05, H - 0.12, 0.012, M.rouge, k * L * 0.19, Y0 + H / 2, -P / 2 - 0.004));
  // cadre de porte et deux portes (fermées) avec charnières à piano
  const zf = P / 2;
  // (v81) un seul panneau, 1 mm plus large que la caisse : il y en avait deux confondus, au ras des côtés, et leurs deux rouges se
  // disputaient la même surface (bande de 3 cm qui scintillait sur chaque arête)
  g.add(boite(L + 0.002, H - 0.002, 0.03, M.rougeSale, 0, Y0 + H / 2, zf - 0.014));
  for (const s of [-1, 1]) {
    const porte = new THREE.Group(); porte.position.set(s * (L / 2 - 0.03), Y0 + H / 2, zf + 0.004);
    const lp = L / 2 - 0.035;
    porte.add(boite(lp, H - 0.07, 0.004, M.rouge, -s * lp / 2, 0, 0));
    // rebord plié et 3 raidisseurs horizontaux de porte
    for (const yy of [-0.32, 0, 0.32]) porte.add(boite(lp - 0.06, 0.04, 0.014, M.rouge, -s * lp / 2, yy * H, 0.008));
    porte.add(cyl(0.008, H - 0.1, M.acier, 10, 0, 0, 0.004));   // charnière à piano
    g.add(porte);
  }
  // poignée à came, moraillon et cadenas
  g.add(boite(0.03, 0.22, 0.02, M.acierNu, 0.06, Y0 + H * 0.52, zf + 0.02));
  g.add(boite(0.13, 0.025, 0.035, M.acierNu, 0.06, Y0 + H * 0.52, zf + 0.04));
  g.add(boite(0.05, 0.07, 0.025, M.acier, -0.02, Y0 + H * 0.45, zf + 0.025));
  const cad = new THREE.Mesh(new THREE.TorusGeometry(0.015, 0.004, 8, 16, Math.PI), M.acierNu); cad.position.set(-0.02, Y0 + H * 0.43, zf + 0.04); g.add(cad);
  g.add(boite(0.04, 0.035, 0.018, mat(0x7a1414, 0.5, 0.3), -0.02, Y0 + H * 0.405, zf + 0.04));
  // oreilles de levage
  for (const s of [-1, 1]) for (const k of [-1, 1]) {
    const o = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 8, 16, Math.PI), M.acier); o.position.set(s * L * 0.38, Y0 + H + 0.004, k * P * 0.32); g.add(o);
  }
  // étiquette d'identification et boue sèche au bas
  g.add(boite(0.24, 0.12, 0.002, M.etiquette, L * 0.2, Y0 + H * 0.78, zf + 0.012));
  g.add(boite(L + 0.004, 0.09, P + 0.004, M.boue, 0, Y0 + 0.045, 0));
  g.userData.dims = { L, P, H: H + Y0 };
  return g;
}

// ---------------------------------------------------------------- baril d'acier de 205 L (45 gal impérial / 55 gal US)
export function baril() {
  const g = new THREE.Group(); g.name = 'Baril_205L';
  const R = 0.2925, H = 0.88;
  const pts = [];
  // profil : jable (rebord serti) en bas et en haut, deux bourrelets de roulement
  const prof = [[0, 0], [R - 0.01, 0], [R + 0.004, 0.006], [R + 0.004, 0.022], [R - 0.002, 0.03], [R, 0.04]];
  for (const yy of [0.29, 0.59]) prof.push([R, yy - 0.02], [R + 0.012, yy - 0.008], [R + 0.012, yy + 0.008], [R, yy + 0.02]);
  prof.push([R, H - 0.04], [R - 0.002, H - 0.03], [R + 0.004, H - 0.022], [R + 0.004, H - 0.006], [R - 0.01, H], [0, H - 0.008]);
  for (const [x, y] of prof) pts.push(new THREE.Vector2(x, y));
  g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 40), M.baril));
  // bondes 2 po et 3/4 po sur le couvercle
  g.add(cyl(0.03, 0.012, M.barilHaut, 16, 0.18, H - 0.002, 0));
  g.add(cyl(0.016, 0.01, M.barilHaut, 12, -0.18, H - 0.002, 0.03));
  // étiquette de produit et coulures sombres
  const et = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.0015, R + 0.0015, 0.2, 24, 1, true, 0.2, 1.1), M.etiquette); et.position.y = 0.45; g.add(et);
  const cou = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.002, R + 0.002, 0.3, 24, 1, true, 2.4, 0.5), M.boue); cou.position.y = 0.72; g.add(cou);
  return g;
}

// ---------------------------------------------------------------- palette de rétention 4 barils (polyéthylène) avec 3 barils
export function paletteBarils() {
  const g = new THREE.Group(); g.name = 'Palette_Barils';
  const C = 1.3, H = 0.3;
  // bac : fond, parois inclinées (boîtes), coins arrondis simulés par des cylindres
  g.add(boite(C - 0.06, 0.04, C - 0.06, M.jaune, 0, 0.02, 0));
  for (const s of [-1, 1]) { g.add(boite(C, H, 0.05, M.jaune, 0, H / 2, s * (C / 2 - 0.025))); g.add(boite(0.05, H, C, M.jaune, s * (C / 2 - 0.025), H / 2, 0)); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.05, H, M.jaune, 12, sx * (C / 2 - 0.05), H / 2, sz * (C / 2 - 0.05)));
  // fourreaux de fourche (creux noirs) sur deux faces
  for (const s of [-1, 1]) g.add(boite(0.22, 0.08, C + 0.004, M.noir, s * 0.33, 0.07, 0));
  // caillebotis noir (deux grilles) : barres croisées
  const barres = [];
  for (let i = 0; i <= 24; i++) { const x = -C / 2 + 0.06 + i * (C - 0.12) / 24; barres.push(new THREE.BoxGeometry(0.012, 0.03, C - 0.12).translate(x, H - 0.015, 0)); }
  for (let i = 0; i <= 8; i++) { const z = -C / 2 + 0.06 + i * (C - 0.12) / 8; barres.push(new THREE.BoxGeometry(C - 0.12, 0.012, 0.012).translate(0, H - 0.024, z)); }
  g.add(new THREE.Mesh(mergeGeometries(barres), M.noir));
  // trois barils (une place libre au coin avant droit, comme sur le dessin)
  const pos = [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3]];
  pos.forEach(([x, z], i) => { const b = baril(); b.position.set(x, H, z); b.rotation.y = i * 1.3; g.add(b); });
  // flaque d'huile sombre dans le bac, sous le caillebotis
  g.add(new THREE.Mesh(new THREE.CircleGeometry(0.25, 24).rotateX(-Math.PI / 2).translate(0.32, 0.045, 0.3), mat(0x0d0c0a, 0.08, 0.1)));
  g.userData.dims = { L: C, P: C, H: H + 0.88 };
  return g;
}

// ---------------------------------------------------------------- support grillagé : berceau d'acier rouge avec panneaux de grillage
// Le berceau (comme sur le dessin) : base en U au sol, dossier incliné à 12°, montants avant ; panneaux de 92 3/4 × 70 po debout,
// appuyés sur le dossier ; contreventement noir derrière.
export function supportGrillage(panneau, n = 7) {
  const g = new THREE.Group(); g.name = 'Support_Grillage';
  const Lb = 2.5, Pb = 0.7, T = 0.06, incl = 12 * Math.PI / 180;
  // base en U (tube carré 2 po)
  g.add(boite(Lb, T, T, M.rouge, 0, T / 2, Pb / 2));
  g.add(boite(Lb, T, T, M.rouge, 0, T / 2, -Pb / 2));
  for (const s of [-1, 0, 1]) g.add(boite(T, T, Pb, M.rouge, s * (Lb / 2 - T / 2) * (s ? 1 : 0), T / 2, 0));
  // talon avant qui retient le pied des panneaux
  g.add(boite(Lb, 0.1, 0.04, M.rouge, 0, 0.05 + T, Pb / 2 - 0.02));
  // dossier incliné (deux montants + 3 traverses)
  const dos = new THREE.Group(); dos.position.set(0, T, -Pb / 2); dos.rotation.x = -incl;
  for (const s of [-1, 1]) dos.add(boite(T, 1.85, T, M.rouge, s * (Lb / 2 - 0.15), 0.925, 0));
  for (const y of [0.4, 1.05, 1.7]) dos.add(boite(Lb - 0.2, T * 0.8, T * 0.8, M.rouge, 0, y, 0));
  g.add(dos);
  // contreventement noir derrière (jambes de force)
  for (const s of [-1, 1]) { const j = boite(0.05, 1.5, 0.05, M.noir, s * (Lb / 2 - 0.15), 0.72, -Pb / 2 - 0.28); j.rotation.x = 0.42; g.add(j); }
  // panneaux debout, du dossier vers l'avant, chacun un peu moins incliné
  if (panneau) {
    for (let i = 0; i < n; i++) {
      const p = panneau.clone(true);
      // panneaux parallèles au dossier, serrés (le pli en V fait 8 cm d'épaisseur)
      p.rotation.x = -incl; p.position.set(0, T + 0.01, -Pb / 2 + 0.07 + i * 0.085);
      g.add(p);
    }
  }
  g.userData.dims = { L: Lb, P: Pb + 0.6, H: 2.0 };
  return g;
}
