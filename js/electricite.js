// electricite.js : le circuit 600 V du chantier, sans aucun bout coupé.
// L'armoire de la console, où le câble et le fil de l'arrêt d'urgence arrivaient, a été retirée de la scène (archive/LISEZMOI.md).
// Les deux finissaient depuis dans le vide, coupés net le long du mur. Le circuit va maintenant d'un bout à l'autre :
//   réseau de la mine (le câble sort par le fond de la galerie, côté entrée) → crochets au mur → boîte de défaut à la terre
//   → crochets au mur → il monte et passe au-dessus du passage → entrée de câble du panneau électrique principal de la Cubex
//   (pièce 18 du réservoir, manuel P15125-MRI : js/p3d/models/cubex-mri-5200/tank.js).
// Le fil de l'arrêt d'urgence entre dans la boîte de défaut à la terre : l'arrêt coupe le 600 V de toutes les extensions
// (PRO-OP-ITH-004, point 6 ; fiche D03).
// Hauteur du câble au mur : à la poitrine, 4 à 5 pi du banc, soit 1,2 à 1,5 m (PRO-OP-ITH-004, point 6 ; fiche D02, étape E09).
// Toutes les pièces du mur sont appuyées sur le treillis (elles restaient de 4 à 27 cm devant), devant un passage libre : la
// boîte de défaut à la terre était coincée derrière le surcompresseur, dans 22 cm, sa manivelle au travers.
import * as THREE from '../vendor/three.module.min.js';
import { hauteurSol } from './sol.js';

const R = 0.024, RFIL = 0.0065;                      // rayon du câble 600 V et du fil de commande (m)
const HAUT = 1.417, MUR = -2.652;                    // axe du câble dans un crochet : hauteur, z monde (paroi de droite)
const FLECHE = 0.11;                                 // creux du câble entre deux crochets
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FIN = 37.1;                                    // au-delà du fond de la galerie (36,85) : le bout est dans le roc
const GEANT = V(2.75, 2.28, MUR);                    // dernier crochet, plus haut : le câble passe au-dessus des têtes
const ENTREE = [-0.535, 0.88, -0.52];                // dessus du presse-étoupe du panneau, dans le repère de la pièce 18

// tube le long de points ; u = mètres (l'inscription de la gaine garde sa grandeur), comme les boyaux au sol
function tube(pts, r, pas, radial) {
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), L = c.getLength();
  const g = new THREE.TubeGeometry(c, Math.max(4, Math.round(L / pas)), r, radial, false), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L, 1 - uv.getY(i));
  return g;
}
// portée entre deux crochets : elle pend, et s'écarte un peu du treillis entre les deux
const portee = (a, b, f = FLECHE, n = 6) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, k = 4 * t * (1 - t); return a.clone().lerp(b, t).add(V(0, -f * k, 0.03 * k)); });
const suite = (...L) => L.flatMap((l, i) => (i ? l.slice(1) : l));
// une pièce peinte par une palette (seize couleurs dans une petite image) garde partout la case p : étalées le long d'un tube, ses
// coordonnées prenaient toutes les couleurs, et le fil noir de l'arrêt d'urgence avait l'air d'un collier de perles (JC-G14)
const uneCase = (g, p) => { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, p.x, p.y); return g; };
// géométrie en coordonnées monde → repère du maillage m
function mets(m, g) {
  m.updateWorldMatrix(true, false); g.applyMatrix4(m.matrixWorld.clone().invert()); g.computeBoundingBox(); g.computeBoundingSphere();
  const v = m.geometry; m.geometry = g; if (v !== g) v?.dispose(); return m;
}

/**
 * Lot électricité (SM_AEE_P03) : pièces replacées au mur, câble et fil retracés. Rend, sur ch :
 *   cable600     l'acteur « câble 600 V » (tout ce qui est au mur, à hauteur de poitrine) ;
 *   cableTroncon le tronçon entre le premier et le dernier des trois crochets d'origine, décroché par l'erreur D02 ;
 *   cable600Haut la montée vers le dernier crochet, puis, plus tard, le bout branché à la foreuse (brancheCubex).
 */
export function poseElectricite(ch, lot) {
  const n = nom => ch.noeud(lot, 'SM_AEE_P03_' + nom), W = lot.getWorldPosition(V(0, 0, 0));   // le lot n'est ni tourné ni étiré
  const place = (o, x, y, dz) => { if (o) o.position.set(x - W.x, y, dz - 0.092); return o; };   // dz : profondeur d'origine dans le lot ; 9,2 cm plus près du mur
  // ---- crochets d'acier : les trois du modèle, et leurs copies sur le reste du mur
  const crochets = [9.3, 10.8, 12.3].map((x, i) => place(n('02_CROCHET_AU_MUR_' + (i + 1)), x, 1.42, 0.074));
  const crochet = (x, y = 1.42) => { const c = crochets[0].clone(); c.name = 'Crochet_600V'; lot.add(c); return place(c, x, y, 0.074); };
  const aval = [7.7, 6.1, 4.5], amont = [14.4, 17.5, 20.5, 23.5, 26.5, 29.5, 32.5, 35.5];
  for (const x of [...aval, ...amont]) crochet(x);
  crochet(GEANT.x, GEANT.y + 0.003);
  // ---- boîte de défaut à la terre, arrêt d'urgence, crochets de plastique
  const boite = V(12.85, 1.485, 0); place(n('08_BOITE_DE_DEFAUT_A_LA_TERRE_1'), boite.x, boite.y, 0.118);
  const urgence = V(10.1, 1.62, 0); place(n('09_ARRET_D_URGENCE_1'), urgence.x, urgence.y, 0.062);
  // les deux crochets de plastique jaunes pendent au treillis, à plus de 3 m de l'aide de l'erreur D03, qui ne s'en sert pas
  place(n('10_CROCHET_DE_PLASTIQUE_jaune_1'), 8.72, 1.62, 0.052); place(n('10_CROCHET_DE_PLASTIQUE_jaune_2'), 8.55, 1.62, 0.052);

  // ---- câble 600 V
  const au = x => V(x, HAUT, MUR), le = (nom, geo, mat) => { const m = new THREE.Mesh(geo, mat); m.name = nom; m.castShadow = m.receiveShadow = true; return m; };
  const trouve = nom => { let m = null; n(nom)?.traverse(o => { if (!m && o.isMesh) m = o; }); return m; };
  const troncon = trouve('01_CABLE_MINIER_600_V_1'), autre = trouve('01_CABLE_MINIER_600_V_2'); if (!troncon) return;
  const cable = new THREE.Group(); cable.name = 'Cable_600V'; troncon.parent.add(cable); cable.add(troncon); if (autre) cable.add(autre);
  for (const m of [troncon, autre]) if (m) { m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1); }
  const radial = ch.mobile ? 8 : 12, sortie = dx => [V(boite.x + dx, 1.215, -2.612), V(boite.x + dx, 1.13, -2.612)];   // presse-étoupes sous la boîte
  mets(troncon, tube(suite(portee(au(9.3), au(10.8)), portee(au(10.8), au(12.3))), R, 0.09, radial));
  // vers la foreuse : de la boîte au troisième crochet, puis du premier crochet au bout du mur
  const reste = le('Cable_600V_Reste', tube([...sortie(-0.1), V(12.66, 1.085, -2.62), V(12.52, 1.16, -2.64), au(12.3)], R, 0.04, radial), troncon.material);
  const versFront = le('Cable_600V_Front', tube(suite(...[9.3, ...aval].map((x, i, L) => (i ? portee(au(L[i - 1]), au(x)) : [au(x)]))), R, 0.12, radial), troncon.material);
  cable.add(reste, versFront);
  for (const m of [reste, versFront]) mets(m, m.geometry);
  // du réseau de la mine à la boîte : derrière le surcompresseur, puis d'un crochet à l'autre jusqu'au fond de la galerie
  const g2 = tube(suite([...sortie(0.1), V(13.04, 1.09, -2.62), V(13.2, 1.11, -2.64), V(13.75, 1.27, -2.645), au(amont[0])],
    ...amont.slice(1).map((x, i) => portee(au(amont[i]), au(x), FLECHE + 0.03, 8)), portee(au(amont.at(-1)), au(FIN), 0.04, 4)), R, 0.12, radial);
  if (autre) mets(autre, g2);
  // un long tube n'est pas une pièce accrochée : la paroi ne s'aplatit que derrière ses crochets (galerieGeneree)
  for (const m of [troncon, reste, versFront, autre]) if (m) m.userData.sansAncre = true;
  ch.cable600 = cable; ch.cableTroncon = troncon;
  // montée vers le dernier crochet, au-dessus du passage qui mène à l'arrière de la foreuse
  const haut = new THREE.Group(); haut.name = 'Cable_600V_Haut'; lot.add(haut); ch.cable600Haut = haut;
  const montee = le('Cable_600V_Montee', tube(portee(au(aval.at(-1)), GEANT, 0.05), R, 0.09, radial), troncon.material); montee.userData.sansAncre = true;
  haut.add(montee); mets(montee, montee.geometry);

  // ---- fil de l'arrêt d'urgence : droit au-dessus du câble, attaché au treillis, jusque dans le côté de la boîte
  const fil = trouve('11_CABLE_DE_COMMANDE_de_l_arret_d_urgence_1'), y = 1.535, zf = -2.707;
  if (fil) {
    fil.position.set(0, 0, 0); fil.quaternion.identity(); fil.scale.set(1, 1, 1);
    const teinte = new THREE.Vector2().fromBufferAttribute(fil.geometry.attributes.uv, 0);   // la case noire, celle du modèle
    const cote = boite.x - 0.235, attaches = [10.55, 11.05, 11.55, 12.05, 12.45], L = [V(urgence.x, 1.56, -2.672), V(urgence.x, 1.535, -2.675), V(10.16, y - 0.012, -2.69), V(10.3, y - 0.006, zf)];
    attaches.forEach((x, i) => { if (i) L.push(V((x + attaches[i - 1]) / 2, y - 0.014, zf)); L.push(V(x, y, zf)); });
    L.push(V(cote - 0.07, y - 0.005, -2.68), V(cote - 0.02, y, -2.66), V(cote + 0.015, y, -2.66));
    mets(fil, uneCase(tube(L, RFIL, 0.035, 6), teinte)); fil.userData.sansAncre = true;
    const noir = fil.material, pose = (geo, x, py, z) => { const m = le('Attache_Fil', uneCase(geo, teinte), noir); m.position.set(x - W.x, py, z - W.z); lot.add(m); return m; };
    for (const x of attaches) pose(new THREE.BoxGeometry(0.012, 0.022, 0.024), x, y, -2.711);
    pose(new THREE.CylinderGeometry(0.012, 0.014, 0.022, 8).rotateZ(Math.PI / 2), cote - 0.01, y, -2.66);   // presse-étoupe du côté de la boîte
  }
}

// ---------- bout branché à la foreuse ----------
/**
 * Du dernier crochet au panneau électrique principal de la Cubex. Ajoute la ligne « cable » à ch.boyauxSol : quand la foreuse
 * est déplacée (aménagement, chenilles), son bout la suit et le câble descend du crochet et traîne au sol derrière elle,
 * comme les boyaux ; quand elle est rangée, il reste enroulé au crochet, sans bout qui pend.
 */
export function brancheCubex(ch) {
  let panneau = null;   // pièce 18 (panneau électrique principal) du réservoir, pièce 3 de la vue d'ensemble F04
  const cherche = (o, ref) => { const f = [o]; while (f.length) for (const c of f.shift().children) { if (c.userData.partRef === ref) return c; f.push(c); } return null; };
  const reservoir = ch.cubex && cherche(ch.cubex, '3'); if (reservoir) panneau = cherche(reservoir, '18');
  if (!panneau || !ch.cable600Haut || !ch.boyauxSol) return null;
  panneau.updateWorldMatrix(true, false);
  const G = panneau.localToWorld(V(...ENTREE)).add(V(0, 0.012, 0)), haut = ch.cable600Haut, radial = ch.mobile ? 8 : 12;
  const mat = ch.cableTroncon.material, grp = new THREE.Group(); grp.name = 'Cable_600V_Cubex'; haut.add(grp);
  const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.name = 'Cable_600V_Bout'; m.castShadow = m.receiveShadow = true;
  m.userData.anime = m.userData.sansAncre = true; grp.add(m);
  // en l'air, foreuse à sa place : au-dessus des têtes, puis sous l'auvent des leviers et tout droit dans le presse-étoupe
  const air = [GEANT, V(2.47, 2.17, -2.2), V(2.2, 2.12, -1.72), V(2.0, 2.1, -1.3), V(1.915, 2.05, -1.04), V(1.9, 1.96, -0.935), G];
  // foreuse déplacée : au pied du mur, au sol derrière elle, puis le long de son arrière jusqu'au panneau
  const sol = [GEANT, V(2.74, 1.2, -2.6), V(2.7, 0.05, -2.36), V(2.02, 0.03, -1.62), V(2.0, 1.1, -1.42), V(1.93, 2.03, -1.1), G], suit = [0, 0, 0, 1, 1, 1, 1];
  // enroulé au crochet, foreuse rangée : trois tours, les bouts dans le rouleau
  const tours = []; for (let i = 0; i <= 72; i++) { const a = Math.PI / 2 + i / 72 * 6 * Math.PI, r = 0.2 - 0.006 * Math.sin(i * 1.7); tours.push(V(GEANT.x + r * Math.cos(a), GEANT.y - 0.2 + r * Math.sin(a), MUR + 0.05 * (i / 72 - 0.5))); }
  const rouleau = new THREE.Mesh(tube(tours, R, 0.05, radial), mat); rouleau.name = 'Cable_600V_Enroule'; rouleau.castShadow = rouleau.receiveShadow = true;
  rouleau.userData.anime = rouleau.userData.sansAncre = true; rouleau.visible = false; haut.add(rouleau); mets(rouleau, rouleau.geometry);
  const L = {
    l: { id: 'cable' }, grp, enroule: rouleau,
    pose(MA, MB) {
      const B = G.clone().applyMatrix4(MB), d = Math.min(1, B.distanceTo(G) / 1.2), k = d * d * (3 - 2 * d);
      const pts = air.map((p, i) => p.clone().lerp(p.clone().applyMatrix4(MB), i / (air.length - 1)).lerp(suit[i] ? sol[i].clone().applyMatrix4(MB) : sol[i], k));
      // ce qui traîne suit le relief du sol : tendu d'un seul trait, le câble passait sous les bosses
      const auSol = p => { p.y += (hauteurSol(p.x, p.z) + R + 0.008 - p.y) * k; return p; }, a = auSol(pts[2]), b = auSol(pts[3]), n = Math.max(4, Math.round(a.distanceTo(b) / 0.4));
      pts.splice(3, 0, ...Array.from({ length: n }, (_, i) => auSol(a.clone().lerp(b, (i + 1) / (n + 1)))));
      pts.push(B.clone().add(V(0, -0.02, 0))); mets(m, tube(pts, R, 0.05, radial));
    },
  };
  L.pose(null, new THREE.Matrix4()); ch.boyauxSol.push(L); return L;
}
