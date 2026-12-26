// Boyaux au sol (air BP, air HP + tressé inox, eau 1 po) : chaque bout sur son raccord.
// Les trajets viennent de donnees/boyaux_sol.json, drapés hors ligne par outils/draper_boyaux_sol.py + outils/routes_boyaux_sol.py
// (solveur PBD statique : longueur constante, raideur, gravité, frottement au sol, obstacles, boyaux qui se croisent ;
// bouts des boyaux d'air et boyau d'eau : courbes souples, du raccord au sol).
// On garde les maillages d'origine (matériaux, acteurs, erreurs D04–D06) et on remplace seulement leur géométrie ;
// joints et whip checks suivent le boyau ; les bouts reçoivent une tige (griffe du surcompresseur)
// ou un raccord complet tige + écrou à oreilles + embout (R-55, vannes de la Cubex, piquage d'eau).
import * as THREE from '../vendor/three.module.min.js';

const Y = new THREE.Vector3(0, 1, 0);

// Repère orthonormé (axe, haut) -> matrice de rotation
function base(axe) {
  const a = axe.clone().normalize();
  const h = Math.abs(a.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : Y.clone();
  const c = new THREE.Vector3().crossVectors(a, h).normalize();
  const u = new THREE.Vector3().crossVectors(c, a).normalize();
  return new THREE.Matrix4().makeBasis(a, u, c);
}

// Déplace un objet rigidement : (origine o0, axe a0) -> (origine o1, axe a1)
function deplace(obj, o0, a0, o1, a1) {
  obj.updateWorldMatrix(true, true);
  const R = base(a1).multiply(base(a0).transpose());
  const M = new THREE.Matrix4().makeTranslation(o1.x, o1.y, o1.z).multiply(R).multiply(new THREE.Matrix4().makeTranslation(-o0.x, -o0.y, -o0.z));
  const w = M.multiply(obj.matrixWorld);
  const loc = new THREE.Matrix4().copy(obj.parent.matrixWorld).invert().multiply(w);
  loc.decompose(obj.position, obj.quaternion, obj.scale);
  obj.updateWorldMatrix(false, true);
}

const centre = o => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
const vide = o => new THREE.Box3().setFromObject(o).isEmpty();
// étendue d'un ensemble d'objets le long d'un axe passant par o
function etendue(objs, o, a) {
  let mn = Infinity, mx = -Infinity; const v = new THREE.Vector3();
  for (const ob of objs) ob.traverse(m => {
    if (!m.isMesh) return; const p = m.geometry.attributes.position; m.updateWorldMatrix(true, false);
    for (let i = 0; i < p.count; i++) { const s = v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).sub(o).dot(a); mn = Math.min(mn, s); mx = Math.max(mx, s); }
  });
  return [mn, mx];
}

// Courbe d'un trajet + abscisse curviligne
class Trajet {
  constructor(pts) {
    this.p = pts.map(q => new THREE.Vector3(...q));
    this.s = [0]; for (let i = 1; i < this.p.length; i++) this.s.push(this.s[i - 1] + this.p[i].distanceTo(this.p[i - 1]));
    this.L = this.s[this.s.length - 1];
  }
  point(s) {
    s = Math.min(Math.max(s, 0), this.L); let i = 1; while (i < this.s.length - 1 && this.s[i] < s) i++;
    const t = (s - this.s[i - 1]) / Math.max(this.s[i] - this.s[i - 1], 1e-9); return this.p[i - 1].clone().lerp(this.p[i], t);
  }
  tangente(s, d = 0.12) { return this.point(s + d).sub(this.point(s - d)).normalize(); }
  // points de s0 à s1 (pas ~4 cm), avec bouts remplacés au besoin
  sous(s0, s1) { const n = Math.max(2, Math.round((s1 - s0) / 0.04)); const r = []; for (let i = 0; i <= n; i++) r.push(this.point(s0 + (s1 - s0) * i / n)); return r; }
}

// Tube le long de points ; u = mètres (texture répétée comme sur les boyaux d'origine)
function tube(pts, r, radial) {
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const L = c.getLength(), n = Math.max(4, Math.round(L / 0.035));
  const g = new THREE.TubeGeometry(c, n, r, radial, false);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L, 1 - uv.getY(i));   // inscription à l'endroit
  return g;
}
function remplaceGeo(mesh, gMonde) {
  mesh.updateWorldMatrix(true, false);
  gMonde.applyMatrix4(new THREE.Matrix4().copy(mesh.matrixWorld).invert());
  gMonde.computeBoundingSphere(); gMonde.computeBoundingBox();
  mesh.geometry.dispose(); mesh.geometry = gMonde;
}

// Whip check du joint d'origine, relevé dans le repère du joint : s le long du boyau (0 au milieu), h vers le haut, c de côté.
function formeWhip(objet, o, a) {
  const R = [], M = new THREE.Matrix4(), N = new THREE.Matrix3(), v = new THREE.Vector3();
  const inv = base(a).setPosition(o).invert();
  objet.updateWorldMatrix(true, true);
  objet.traverse(m => {
    if (!m.isMesh) return;
    const g = m.geometry, P = g.attributes.position, Q = g.attributes.normal, pos = new Float32Array(P.count * 3), nor = new Float32Array(P.count * 3);
    M.multiplyMatrices(inv, m.matrixWorld); N.getNormalMatrix(M);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M).toArray(pos, i * 3); if (Q) v.fromBufferAttribute(Q, i).applyMatrix3(N).normalize().toArray(nor, i * 3); }
    R.push({ pos, nor, uv: g.attributes.uv, index: g.index, matiere: m.material });
  });
  return R;
}
// Copie de ce whip check au raccord d'une machine, ajoutée à g : une boucle sur la sortie de la machine, l'autre sur le boyau.
// F : bout du raccord où le boyau commence ; t : sens machine → boyau ; trajet(s) : point du boyau à s mètres de F.
// Le câble suit le coude du boyau (repère transporté le long du trajet), au lieu de rester droit dans le vide.
function coucheWhip(whip, g, F, t, trajet) {
  const PAS = 0.01, S0 = -0.4, n = 81, C = [], T = [], H = [], v = new THREE.Vector3();
  const point = s => (s <= 0 ? F.clone().addScaledVector(t, s) : trajet(s));
  for (let i = 0; i < n; i++) {
    const s = S0 + i * PAS; C.push(point(s)); T.push(point(s + 0.03).sub(point(s - 0.03)).normalize());
    H.push((i ? H[i - 1] : Y).clone().addScaledVector(T[i], -(i ? H[i - 1] : Y).dot(T[i])).normalize());
  }
  const W = T.map((a, i) => new THREE.Vector3().crossVectors(a, H[i]));
  const groupe = new THREE.Group(); groupe.name = 'WHIP_CHECK_machine'; g.add(groupe); groupe.updateWorldMatrix(true, false);
  const inv = groupe.matrixWorld.clone().invert();
  for (const { pos, nor, uv, index, matiere } of whip) {
    const p = new Float32Array(pos.length), q = new Float32Array(nor.length);
    for (let o = 0; o < pos.length; o += 3) {
      const u = Math.min(n - 1.001, Math.max(0, (pos[o] - S0) / PAS)), i = Math.floor(u), f = u - i;
      v.copy(C[i]).lerp(C[i + 1], f).addScaledVector(H[i], pos[o + 1]).addScaledVector(W[i], pos[o + 2]).toArray(p, o);
      v.set(0, 0, 0).addScaledVector(T[i], nor[o]).addScaledVector(H[i], nor[o + 1]).addScaledVector(W[i], nor[o + 2]).toArray(q, o);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(q, 3));
    if (uv) geo.setAttribute('uv', uv); if (index) geo.setIndex(index);
    const m = new THREE.Mesh(geo.applyMatrix4(inv), matiere); m.castShadow = m.receiveShadow = true; groupe.add(m);
  }
  return groupe;
}

export async function raccordeBoyauxSol(ch) {
  const { lignes } = await fetch('donnees/boyaux_sol.json').then(r => r.json());
  const L = Object.fromEntries(lignes.map(l => [l.id, l]));
  const radial = ch.mobile ? 10 : 16;
  const air = ch.lotAir, eau = ch.lotEau;
  const nom = (lot, n) => lot.getObjectByName(n);
  const boyaux = {
    bp1: nom(air, 'SM_AEE_P01_01_BOYAU_D_AIR_BASSE_PRESSION_2_po_1'), bp2: nom(air, 'SM_AEE_P01_01_BOYAU_D_AIR_BASSE_PRESSION_2_po_2'),
    tresse: nom(air, 'SM_AEE_P01_04_BOYAU_TRESSE_INOX_2_po_1'), hp: nom(air, 'SM_AEE_P01_02_BOYAU_D_AIR_HAUTE_PRESSION_2_po_1'),
    eau1: nom(eau, 'SM_AEE_P02_01_BOYAU_D_EAU_1_po_1'), eau2: nom(eau, 'SM_AEE_P02_01_BOYAU_D_EAU_1_po_2'),
  };
  const gaine = nom(air, 'SM_AEE_P01_03_GAINE_SPIRALEE_de_protection_1');
  ch.scene.updateMatrixWorld(true);

  // ---------- joints d'origine (tiges, écrou, embout, whip check) regroupés autour de chaque raccord
  const pieces = lot => { const r = []; lot.traverse(o => { if (o.type === 'Group' && /TIGE|ECROU|EMBOUT|WHIP/.test(o.name) && !vide(o)) r.push(o); }); return r; };
  // centre approx. de chaque joint dans la pose du lot ; « avant » = côté du boyau parcouru en premier sur la ligne
  const joints = {
    hp: { lot: air, pres: boyaux.tresse, apres: boyaux.hp },
    bp: { lot: air, pres: boyaux.bp2, apres: boyaux.bp1 },
    eau: { lot: eau, pres: boyaux.eau1, apres: boyaux.eau2 },
  };
  const bout = (m, autre) => {   // bout du maillage le plus proche de l'autre boyau
    const b = new THREE.Box3().setFromObject(m), c = centre(autre);
    const p1 = new THREE.Vector3(b.min.x, (b.min.y + b.max.y) / 2, 0), p2 = new THREE.Vector3(b.max.x, p1.y, 0);
    return Math.abs(p1.x - c.x) < Math.abs(p2.x - c.x) ? b.min.x : b.max.x;
  };
  for (const [id, j] of Object.entries(joints)) {
    const xa = bout(j.pres, j.apres), xb = bout(j.apres, j.pres), xc = (xa + xb) / 2;
    const grp = pieces(j.lot).filter(g => Math.abs(centre(g).x - xc) < 0.4);
    const tiges = grp.filter(g => /TIGE/.test(g.name));
    const sens = Math.sign(xb - xa) || 1;   // de « pres » vers « apres »
    tiges.sort((a, b) => (centre(a).x - centre(b).x) * sens);
    const a0 = centre(tiges[tiges.length - 1]).sub(centre(tiges[0])).normalize();
    const o0 = centre(tiges[0]).add(centre(tiges[tiges.length - 1])).multiplyScalar(0.5);
    // pose d'origine de chaque pièce : les raccords sont clonés depuis cette pose, même après le déplacement du joint
    const pose = new Map(grp.map(g => [g, [g.position.clone(), g.quaternion.clone(), g.scale.clone()]]));
    Object.assign(j, { grp, tiges, a0, o0, pose, whip: grp.filter(g => /WHIP/.test(g.name)).flatMap(g => formeWhip(g, o0, a0)) });
  }

  // ---------- raccords des bouts (clones des pièces du joint de la même ligne)
  const raccord = (j, type, P, t) => {
    // pièces côté « apres » : tige + écrou + embout (complet) ou tige seule (griffe)
    const tigeB = j.tiges[j.tiges.length - 1];
    const choix = type === 'griffe' ? [tigeB] : j.grp.filter(g => !/WHIP/.test(g.name) && g !== j.tiges[0]);
    const parent = tigeB.parent;
    const g = new THREE.Group(); g.name = 'Raccord_' + type; parent.add(g); g.updateWorldMatrix(true, false);
    // clones remis dans la pose d'origine du joint (le joint lui-même a pu être déplacé sur son trajet)
    const clones = choix.map(p => { const c = p.clone(true); g.add(c); const [po, q, sc] = j.pose.get(p); c.position.copy(po); c.quaternion.copy(q); c.scale.copy(sc); return c; });
    g.updateWorldMatrix(false, true);
    const [mn, mx] = etendue(clones, j.o0, j.a0);
    const face = j.o0.clone().addScaledVector(j.a0, mn);       // face côté machine
    deplace(g, face, j.a0, new THREE.Vector3(...P), new THREE.Vector3(...t));
    j.dernier = g;
    return mx - mn;   // longueur du raccord
  };

  // bouts libres d'origine (tiges, écrous, embouts aux anciens bouts des boyaux) : remplacés par les raccords posés plus bas
  const utilises = new Set(Object.values(joints).flatMap(j => j.grp));
  for (const lot of [air, eau]) for (const g of pieces(lot)) if (!utilises.has(g)) g.removeFromParent();

  // boyau d'air du mât (simulé) : son bout fixe pend sous une patte soudée à l'aile arrière du mât, à côté de la course de
  // la tête. Avant, le raccord était au pied du mât : tables fermées, il restait seul en l'air, à 40 cm de toute pièce.
  // Hauteur estimée d'après la photo du chantier (la boucle remonte vers le haut du mât) : place exacte à confirmer.
  const pied = [6.17, 2.74, 0.12];
  raccord(joints.bp, 'complet', pied, [0, -1, 0]);
  joints.bp.dernier.attach(patteMat(...pied));
  // il est vissé dans le mât : il suit le mât quand on le replie pour le transport
  if (ch.suitMat && joints.bp.dernier) {
    joints.bp.dernier.traverse(o => { if (o.isMesh) o.userData.anime = true; });
    ch.suitMat.updateWorldMatrix(true, false); ch.suitMat.attach(joints.bp.dernier);
  }

  // Chaque ligne est regroupée (boyaux, joint, whip check, raccords des bouts) dans un groupe à l'identité dans son lot :
  // l'aménagement (amenagement.js) la recalcule quand on déplace une machine et la cache quand on retire une machine.
  ch.boyauxSol = [];
  for (const l of lignes) {
    const j = joints[l.id];
    const [m0, m1] = etendue(j.tiges, j.o0, j.a0);
    const La = raccord(j, l.depart.raccord, l.depart.P, l.depart.t), gA = j.dernier;
    const Lb = raccord(j, l.arrivee.raccord, l.arrivee.P, l.arrivee.t), gB = j.dernier;
    const grp = new THREE.Group(); grp.name = 'Boyau_' + l.id; j.lot.add(grp); grp.updateWorldMatrix(true, false);
    const tubes = l.troncons.map(t => boyaux[t]), tr0 = new Trajet(l.pts);
    // air : un whip check à chaque connexion d'une machine, pas seulement au joint du milieu (PRO-OP-ITH-004, points 8 et 9)
    if (l.id !== 'eau' && j.whip.length) {
      const bout = (r, La) => new THREE.Vector3(...r.P).addScaledVector(new THREE.Vector3(...r.t), La);
      coucheWhip(j.whip, gA, bout(l.depart, La), new THREE.Vector3(...l.depart.t), s => tr0.point(s));
      const w = coucheWhip(j.whip, gB, bout(l.arrivee, Lb), new THREE.Vector3(...l.arrivee.t), s => tr0.point(tr0.L - s));
      if (l.id === 'hp') ch.whipCubex = w;   // connexion à la foreuse : c'est lui qui manque dans l'erreur D05
    }
    const L = { l, j, J: m1 - m0, La, Lb, gA, gB, grp, tubes, gaine: l.gaine ? gaine : null, radial, o: j.o0.clone(), a: j.a0.clone(), tr0 };
    for (const o of [...j.grp, gA, gB, ...tubes, L.gaine]) if (o) grp.attach(o);
    // pièces qui bougent : jamais fusionnées avec le décor fixe (fusionneDecor)
    grp.traverse(o => { if (o.isMesh) o.userData.anime = true; });
    L.WA0 = gA.matrixWorld.clone(); L.WB0 = gB.matrixWorld.clone();
    poseLigne(L);
    if (l.piquage) piquage(eau, l.piquage);
    ch.boyauxSol.push(L);
  }
}

const I4 = new THREE.Matrix4();
const lisse = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
// Pose (ou repose) une ligne de boyau. MA, MB : déplacement monde de la machine du départ et de celle de l'arrivée
// depuis leur place d'origine (matrices d'enveloppe de l'aménagement ; identité = trajet drapé d'origine).
// Le trajet d'origine est déformé : les bouts suivent rigidement leur machine sur 0,9 m, le reste glisse au sol
// entre les deux déplacements (le boyau traîne derrière la machine).
export function poseLigne(L, MA = I4, MB = I4) {
  const { l, j, tr0 } = L;
  const PA0 = new THREE.Vector3(...l.depart.P), PB0 = new THREE.Vector3(...l.arrivee.P);
  const dA = PA0.clone().applyMatrix4(MA).sub(PA0), dB = PB0.clone().applyMatrix4(MB).sub(PB0);
  const pts = tr0.p.map((p, i) => {
    const s = tr0.s[i], u = s / tr0.L, q = p.clone().addScaledVector(dA, 1 - u).addScaledVector(dB, u);
    const kA = lisse(1 - s / 0.9), kB = lisse(1 - (tr0.L - s) / 0.9);
    if (kA > 0) q.lerp(p.clone().applyMatrix4(MA), kA);
    if (kB > 0) q.lerp(p.clone().applyMatrix4(MB), kB);
    q.y = Math.max(q.y, Math.min(p.y, l.r));
    return q.toArray();
  });
  const tr = new Trajet(pts), k = tr.L / tr0.L, sj = l.ruptures[0] * k;
  const PA = PA0.clone().applyMatrix4(MA), tA = new THREE.Vector3(...l.depart.t).transformDirection(MA);
  const PB = PB0.clone().applyMatrix4(MB), tB = new THREE.Vector3(...l.arrivee.t).transformDirection(MB);
  // joint (tiges, écrou, whip check) : du centre et de l'axe actuels vers le trajet
  const cj = tr.point(sj), tj = tr.tangente(sj, 0.2);
  for (const g of j.grp) deplace(g, L.o, L.a, cj, tj);
  L.o.copy(cj); L.a.copy(tj);
  // raccords des bouts : suivent leur machine
  const pose = (g, W0, M) => { g.parent.updateWorldMatrix(true, false); const w = M.clone().multiply(W0); w.premultiply(g.parent.matrixWorld.clone().invert()).decompose(g.position, g.quaternion, g.scale); g.updateWorldMatrix(false, true); };
  pose(L.gA, L.WA0, MA); pose(L.gB, L.WB0, MB);
  // tronçon 1 : du raccord de départ au joint ; tronçon 2 : du joint au raccord d'arrivée (bouts glissés dans les tiges de 1 cm)
  const FA = PA.clone().addScaledVector(tA, L.La), FB = PB.clone().addScaledVector(tB, L.Lb);
  const p1 = tr.sous(0, sj - L.J / 2 + 0.01); p1[0] = FA.clone().addScaledVector(tA, -0.01);
  const p2 = tr.sous(sj + L.J / 2 - 0.01, tr.L); p2[p2.length - 1] = FB.clone().addScaledVector(tB, -0.01);
  remplaceGeo(L.tubes[0], tube(p1, l.r, L.radial));
  remplaceGeo(L.tubes[1], tube(p2, l.r, L.radial));
  if (L.gaine) remplaceGeo(L.gaine, tube(tr.sous(l.gaine[0] * k + 0.02, l.gaine[1] * k), l.r + 0.006, L.radial));
}

// Patte du raccord d'air sur le mât : cornière qui part de l'aile arrière (z -0,155) et passe à côté du vérin ; (x, y, z) =
// face du raccord, sous la cornière ; l'embout la traverse et un contre-écrou le tient.
function patteMat(x, y, z) {
  const acier = new THREE.MeshStandardMaterial({ color: 0x3b3d3f, metalness: 0.6, roughness: 0.6 }), g = new THREE.Group(); g.name = 'Patte_Boyau_Air';
  const z0 = -0.17, z1 = z + 0.05, L = z1 - z0, pose = (geo, px, py, pz) => { const m = new THREE.Mesh(geo, acier); m.position.set(px, py, pz); m.castShadow = m.receiveShadow = true; g.add(m); };
  pose(new THREE.BoxGeometry(0.07, 0.01, L), x, y + 0.005, (z0 + z1) / 2);
  pose(new THREE.BoxGeometry(0.008, 0.05, L), x - 0.031, y + 0.035, (z0 + z1) / 2);
  pose(new THREE.CylinderGeometry(0.036, 0.036, 0.02, 6), x + 0.006, y + 0.02, z);
  return g;
}

// Piquage du réseau d'eau de la mine : mamelon galvanisé sortant du mur, vanne à bille 1 po (poignée jaune).
function piquage(parent, { P, mur }) {
  const g = new THREE.Group(); g.name = 'Piquage_Eau_Mine';
  const galva = new THREE.MeshStandardMaterial({ color: 0x9a9d98, metalness: 0.75, roughness: 0.45 });
  const laiton = new THREE.MeshStandardMaterial({ color: 0xa8873e, metalness: 0.85, roughness: 0.35 });
  const jaune = new THREE.MeshStandardMaterial({ color: 0xd9a51c, roughness: 0.55 });
  const [x, y, z] = P, cyl = (r, l, m, zc) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 20), m); c.rotation.x = Math.PI / 2; c.position.set(x, y, zc); g.add(c); return c; };
  cyl(0.0167, z - 0.05 - (mur - 0.05), galva, (z - 0.05 + mur - 0.05) / 2);      // mamelon scellé dans le roc
  cyl(0.026, 0.012, galva, mur + 0.06);                                          // collet au mur
  const corps = new THREE.Mesh(new THREE.SphereGeometry(0.026, 20, 14), laiton); corps.scale.set(1, 1, 1.25); corps.position.set(x, y, z - 0.035); g.add(corps);
  for (const dz of [-0.065, -0.005]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.016, 6), laiton); h.rotation.x = Math.PI / 2; h.position.set(x, y, z + dz); g.add(h); }
  const tige = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.03, 8), galva); tige.position.set(x, y + 0.035, z - 0.035); g.add(tige);
  const poignee = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.11), jaune); poignee.position.set(x, y + 0.05, z - 0.035 + 0.045); g.add(poignee);  // ouverte : dans l'axe
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  parent.updateWorldMatrix(true, false); const inv = new THREE.Matrix4().copy(parent.matrixWorld).invert();
  g.applyMatrix4(inv); parent.add(g);
}
