// amenagement.js : aménager la place de travail (v28).
// Catalogue des équipements du chantier : on les ajoute, on les choisit dans la scène, on les glisse au sol,
// on les tourne et on les retire. Rien n'est détruit : un équipement retiré est seulement rangé (caché) et
// revient dans le même état quand on l'ajoute de nouveau. L'aménagement est gardé dans ce navigateur.
//
// Chaque équipement est une « racine » posée à la racine de la scène :
//  - les équipements d'origine sont regroupés dans une enveloppe (Groupe à l'identité au départ), créée avant
//    memorise() : les acteurs du jeu gardent leurs coordonnées et les erreurs D01–D20 restent justes tant
//    que rien n'est déplacé ;
//  - les travailleurs sont déplacés directement (leur pose de départ, etatInitial, suit le déplacement) ;
//  - les équipements ajoutés (RodBot, R-110, copies) sont chargés à la demande.
// Les pièces de la Cubex qui suivent le mât (Cubex_Suit_Mat, Cubex_Suit_Chariot, boyaux du mât) restent à la racine :
// elles se recalculent à chaque image depuis la position monde du mât, donc elles suivent l'enveloppe.
import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries, toCreasedNormals } from '../vendor/BufferGeometryUtils.js';
import { poseLigne } from './boyaux_sol.js';
import { Solide, SolidePieton, empriseSol, coinsSol, ecartSol } from './solides.js';
import { accelerePointage } from './pointage.js';
import { repareNormales } from './normales.js';
import { creeConfirmation } from './demarrage.js';
import { fr } from './typo.js';

// lignes de boyaux au sol (boyaux_sol.js) et bout du câble 600 V (electricite.js) : machine du départ, machine de
// l'arrivée (null = mur, fixe)
const LIGNES = { hp: ['surcompresseur', 'cubex'], bp: ['r55', 'surcompresseur'], eau: [null, 'cubex'], cable: [null, 'cubex'] };

const RAD = Math.PI / 180;
const CLE = 'chantierCubex.amenagement.v1';
const BORNES = { xmin: 0.1, xmax: 36.4, zmin: -2.62, zmax: 2.62 };   // entre les treillis (± 2,74 m), sol de la galerie
// (v82) Places d'origine changées (scene.js) : les compresseurs à 7 m de la foreuse, le ruban et ce qui est à l'entrée ont suivi.
// PLACES dit pour lesquelles un aménagement est gardé ; BIDON : de combien (m) celui d'origine a avancé, ses copies partent de lui.
const PLACES = 82, REPLACES = ['r55', 'surcompresseur', 'barricade', 'extincteur', 'trousse', 'bidon'], BIDON = 1.3;

// axe de fonctionnement du RodBot (voir axeRodbot plus bas)
const AXE_RODBOT = { pivot: [-0.81, 0, 0], r0: 1.9, r1: 3.02, angle: 165, haut: 2.4 };

// Catalogue : id, nom, catégorie, nombre maximum. fichier = GLB chargé à la demande ; copie = on peut en ajouter d'autres.
// Seulement des équipements qui existent au chantier (photos, manuels) : rien d'inventé.
export const CATALOGUE = [
  { id: 'cubex', nom: 'Foreuse Cubex MRI 5200', cat: 'Foreuse', max: 1, solide: true, note: 'Une seule foreuse par scène.' },
  { id: 'r55', nom: 'Compresseur R-55', cat: 'Compresseurs', max: 1, solide: true },
  { id: 'r110', nom: 'Compresseur double R-110', cat: 'Compresseurs', max: 1, solide: true, fichier: 'SM_Compresseur_R110.glb' },
  { id: 'surcompresseur', nom: 'Surcompresseur R-55 Booster', cat: 'Compresseurs', max: 1, solide: true },
  { id: 'rodbot', nom: 'RodBot LP (manipulateur de tiges)', cat: 'Tiges', max: 1, solide: true, fichier: 'SM_RodBot_LP_v6.glb', creux: true, axe: AXE_RODBOT },
  { id: 'rack', nom: 'Rack à tiges (tiges 3 1/2 po)', cat: 'Tiges', max: 1 },
  { id: 'chariot', nom: 'Chariot à marteau (marteau 6 po, driver sub)', cat: 'Outillage', max: 1 },
  { id: 'bit6', nom: 'Bit 6 po', cat: 'Outillage', max: 1 },
  { id: 'bit10', nom: 'Bit 10 po', cat: 'Outillage', max: 1 },
  { id: 'cassebit', nom: 'Casse-bit 6 po', cat: 'Outillage', max: 1 },
  { id: 'chevalet', nom: 'Chevalet, boîte à clés et chiffon', cat: 'Outillage', max: 1 },
  { id: 'chaudiere', nom: 'Chaudière à graisse', cat: 'Produits', max: 3, copie: true },
  { id: 'bidon', nom: 'Bidon d\'huile 20 L', cat: 'Produits', max: 4, copie: true },
  { id: 'extincteur', nom: 'Extincteur 5 lb', cat: 'Sécurité', max: 1 },
  { id: 'trousse', nom: 'Trousse de premiers soins', cat: 'Sécurité', max: 1 },
  { id: 'barricade', nom: 'Barricade (ruban DANGER et affiches)', cat: 'Sécurité', max: 1 },
  { id: 'foreur', nom: 'Foreur', cat: 'Travailleurs', max: 1 },
  { id: 'aide', nom: 'Aide-foreur', cat: 'Travailleurs', max: 1 },
];
const TYPE = Object.fromEntries(CATALOGUE.map(t => [t.id, t]));

// boîte d'un équipement sans ses tracés au sol (zone de travail du RodBot : elle déborde de la machine)
const _b = new THREE.Box3();
export function boite(o, b = new THREE.Box3()) {
  b.makeEmpty(); o.updateWorldMatrix(true, true);
  const v = o => { if (o.userData.horsBoite) return; if (o.isMesh) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); b.union(_b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); } for (const c of o.children) v(c); };
  v(o); return b;
}

// Distance au sol (m) entre un point et le mât. Le mât va de l'axe des tiges (axe) à son repère (ch.mat) : 60 cm d'épaisseur
// debout, et tout son trajet quand il est couché.
export function ecartMat(ch, p, axe = ch.animCubex?.axe() || ch.mat) {
  const B = ch.mat || axe, dx = B.x - axe.x, dz = B.z - axe.z, l2 = dx * dx + dz * dz || 1;
  const t = Math.min(1, Math.max(0, ((p.x - axe.x) * dx + (p.z - axe.z) * dz) / l2)); return Math.hypot(p.x - axe.x - t * dx, p.z - axe.z - t * dz);
}
// Distance au sol (m) entre la foreuse, mât et tête compris, et une autre machine : d'un bord à l'autre (0 : elles se touchent)
export function ecartForeuse(ch, o) {
  const emprise = (x, r) => { const E = empriseSol(x, r); return E && coinsSol(E, r.matrixWorld); }, B = emprise(o, o);
  const bord = (P, Q) => Math.min(...P.flatMap(p => Q.map((q, i) => {   // des coins de P aux côtés de Q
    const r = Q[(i + 1) % 4], x = r.x - q.x, z = r.z - q.z, t = Math.min(1, Math.max(0, ((p.x - q.x) * x + (p.z - q.z) * z) / (x * x + z * z || 1)));
    return Math.hypot(p.x - q.x - t * x, p.z - q.z - t * z);
  })));
  return Math.min(...[ch.cubex, ch.suitChariot, ch.suitMat].map(x => x && emprise(x, ch.cubex)).filter(A => A && B).map(A => (ecartSol(A, B) <= 0 ? 0 : Math.min(bord(A, B), bord(B, A)))));
}
// première personne à moins de 1,5 m du mât (PRO-OP-ITH-004, point 15), le joueur d'abord ; null : personne
export function presDuMat(ch, axe, joueur) {
  const la = p => ecartMat(ch, p, axe) < 1.5;
  return la(joueur) ? 'Vous êtes' : ch.aide?.visible && la(ch.aide.position) ? 'L\'aide-foreur est' : ch.foreur?.visible && la(ch.foreur.position) ? 'Le foreur est' : null;
}

// 1,48 m ne se lit pas « 1,5 m », ni 6,97 m « 7,0 m » : sous la règle (min), le nombre écrit ne l'atteint jamais
export const metres = (d, min = 1.5) => (d < min && +d.toFixed(1) >= min ? `moins de ${min}` : d.toFixed(1)).replace('.', ',');
// La règle vaut aussi PENDANT une manœuvre : distance du joueur au mât (m, écrite) s'il est à moins de 1,5 m, null sinon. Lui
// seul marche pendant ce temps : l'aide et le foreur gardent la place contrôlée au lancement. axes : où est l'axe des tiges et,
// quand le mât se relève ou se couche, où il se pose debout.
export function entreZone(ch, joueur, axes) { const d = Math.min(...axes.map(a => ecartMat(ch, joueur, a))); return d < 1.5 ? metres(d) : null; }

// Axe de fonctionnement du RodBot LP (manuel OM 10667, voir rodbot-3d) : pivot ± 165°, portée 1,9 m télescope rentré,
// 119 po (3,02 m) sorti. pivot = axe de la tourelle dans le GLB (CTRL_TURRET_Z), en m ; le bras au repos pointe vers +x.
// Tracé au sol sans texte, couleurs de sécurité : rouge = toujours atteint par le bras (télescope rentré),
// orange = atteint télescope sorti, bord rayé rouge et blanc = limite de la zone. Rien n'est coloré là où le bras ne va pas
// (les 30° derrière la tourelle, hors des butées). Axe du bras au repos : tirets blancs ; axe de pivot : cercle jaune et noir.
function axeRodbot(A) {
  const g = new THREE.Group(); g.name = 'RodBot_Axe_Fonctionnement'; g.userData.horsBoite = true;
  const y = 0.03, th0 = -A.angle * RAD, th = 2 * A.angle * RAD, r00 = 0.32;
  const mat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, fog: true });
  const sol = (geo, m, h = y) => { const x = new THREE.Mesh(geo, m); x.rotation.x = -Math.PI / 2; x.position.y = h; x.renderOrder = 2; g.add(x); return x; };
  // zones (anneaux qui ne se chevauchent pas)
  sol(new THREE.RingGeometry(r00, A.r0, 96, 1, th0, th), mat(0xd42a1c, 0.34));
  sol(new THREE.RingGeometry(A.r0, A.r1, 96, 1, th0, th), mat(0xff8a00, 0.34));
  // limite rayée rouge et blanc : arc extérieur et deux bords des butées
  const rouge = [], blanc = [], pas = 0.22, e = 0.07;
  const n = Math.max(2, Math.round(A.r1 * th / pas));
  for (let i = 0; i < n; i++) (i % 2 ? blanc : rouge).push(new THREE.RingGeometry(A.r1 - e, A.r1, 4, 1, th0 + th * i / n, th / n));
  for (const a of [th0, th0 + th]) {
    const m = Math.max(2, Math.round((A.r1 - r00) / pas));
    for (let i = 0; i < m; i++) {
      const l = (A.r1 - r00) / m, r = r00 + l * (i + 0.5), q = new THREE.PlaneGeometry(l, e);
      q.rotateZ(a); q.translate(Math.cos(a) * r, Math.sin(a) * r, 0);
      (i % 2 ? blanc : rouge).push(q);
    }
  }
  const plat = l => mergeGeometries(l.map(x => x.index ? x.toNonIndexed() : x));
  sol(plat(rouge), mat(0xd42a1c, 1), y + 0.004); sol(plat(blanc), mat(0xf4f4f0, 1), y + 0.004);
  // axe du bras au repos : tirets blancs
  const tir = [];
  for (let x = r00 + 0.05; x < A.r1 - 0.12; x += 0.25) { const q = new THREE.PlaneGeometry(0.14, 0.035); q.translate(x + 0.07, 0, 0); tir.push(q); }
  sol(plat(tir), mat(0xffffff, 0.9), y + 0.006);
  // axe de pivotement : cercle jaune et noir au sol, tige jaune verticale
  const jn = [[], []];
  for (let i = 0; i < 8; i++) jn[i % 2].push(new THREE.RingGeometry(0.2, r00, 6, 1, i * Math.PI / 4, Math.PI / 4));
  sol(plat(jn[0]), mat(0xf2c230, 1), y + 0.004); sol(plat(jn[1]), mat(0x111111, 1), y + 0.004);
  const pv = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, A.haut, 8), new THREE.MeshBasicMaterial({ color: 0xf2c230 }));
  pv.position.y = A.haut / 2; g.add(pv);
  g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = false; o.raycast = () => {}; } });
  g.position.set(A.pivot[0], 0, A.pivot[2]);
  return g;
}

// ---------- préparation dans Chantier.construit(), avant la fusion du décor et memorise() ----------
export function prepareEquipements(ch) {
  const S = ch.scene;
  S.updateMatrixWorld(true);
  const parFichier = (f, filtre = () => true) => S.children.filter(o => o.userData.fichier === f && filtre(o));
  const parNom = n => S.children.find(o => o.name === n);
  ch.equipements = []; ch.racinesMobiles = [];
  const enveloppe = (id, objets, corps) => {
    objets = objets.filter(Boolean);
    if (!objets.length) { console.warn('équipement absent', id); return; }
    const g = new THREE.Group(); g.name = 'Equipement_' + id; g.userData.equipement = id; S.add(g);
    for (const o of objets) g.attach(o);
    ch.racinesMobiles.push(g);
    ch.equipements.push({ id, type: id, racine: g, corps: corps || g, origine: null, ajoute: false });
  };
  // la Cubex : châssis et mât, console, détails d'Unreal (décalques, panier, capot…), cible de la lampe du mât
  const cible = ch.suitChariot?.children.find(o => o.isSpotLight)?.target;
  enveloppe('cubex', [ch.cubex, ch.console, ch.detailsUnreal, cible?.parent === S ? cible : null], ch.cubex);
  ch.mat0 = ch.mat.clone();
  enveloppe('r55', [ch.acteurs.r55?.objet]);
  enveloppe('surcompresseur', [ch.acteurs.surcompresseur?.objet]);
  enveloppe('rack', [ch.rackTiges]);
  enveloppe('chariot', [ch.chariot, ch.chaine, ch.marteau, ch.driverSub]);
  // bascule du chariot (chariot.js) : groupe à l'identité entre l'enveloppe et ses pièces ; il pivote autour de l'essieu
  // quand on roule le chariot, et le marteau, le driver sub et la chaîne basculent avec lui
  const ec = ch.equipements.find(x => x.id === 'chariot');
  if (ec) {
    const b = new THREE.Group(); b.name = 'Chariot_Bascule'; ec.racine.add(b);
    for (const o of [...ec.racine.children]) if (o !== b) b.attach(o);
    ch.chariotBascule = b;
  }
  enveloppe('bit6', [ch.bit6]);
  enveloppe('bit10', parFichier('SM_Bit_10po.glb'));
  enveloppe('cassebit', parFichier('SM_CasseBit_6po.glb'));
  enveloppe('chevalet', [...parFichier('SM_Chevalet_Bois.glb'), ...parFichier('SM_Boite_Cles.glb'), ...parFichier('SM_Chiffon.glb')]);
  enveloppe('chaudiere', parFichier('SM_Chaudiere_Graisse.glb'));
  // le bidon visible près du R-55 (l'autre, caché, sert à l'erreur D01 : il reste un acteur à part)
  enveloppe('bidon', parFichier('SM_Bidon_Huile_20L.glb', o => o !== ch.bidonEntree && o.visible));
  enveloppe('extincteur', [ch.extincteur]);
  enveloppe('trousse', [parNom('pivot_SM_SEC_Trousse_Premiers_Soins_1')]);
  enveloppe('barricade', [ch.acteurs.barricade?.objet]);
  // travailleurs : déplacés directement
  for (const [id, o] of [['foreur', ch.foreur], ['aide', ch.aide]]) if (o) (o.userData.equipement = id, ch.equipements.push({ id, type: id, racine: o, corps: o, ajoute: false, travailleur: true }));
  ch.pietons = ch.console ? [new SolidePieton().calcule(ch.console, 0.03)] : [];
  // boîtes de collision du joueur déjà créées pour les grosses machines
  for (const e of ch.equipements) {
    // l'emprise est posée sur le corps (Cubex) ou sur la machine dans son enveloppe (R-55, surcompresseur) ;
    // avant la v37, celle des compresseurs n'était pas retrouvée et restait à leur place de départ quand on les déplaçait
    let s = null; e.corps.traverse(o => { if (!s && o.userData.solide) s = o.userData.solide; });
    if (s) e.solide = s;
    // (v81) à pied, on passait au travers de tout le reste : on bute maintenant dessus et on glisse le long. À part de ch.solides :
    // la foreuse qui roule et le boyau d'arrosage ont leurs propres règles. Le ruban de la barricade ferme toute la largeur : il
    // reste franchissable, le visiteur arrive de l'autre côté.
    else if (e.travailleur) ch.pietons.push(new SolidePieton().personne(e.racine));
    else if (['rack', 'chariot', 'chevalet'].includes(e.id)) ch.pietons.push(new SolidePieton().calcule(e.racine, 0.03));
    e.origine = { p: e.racine.position.clone(), q: e.racine.quaternion.clone() };
  }
}

// géométrie d'un maillage en Float32, sans index, dans le repère inv × monde (les GLB compressés ont des attributs quantifiés)
function enFlottants(m, inv) {
  const src = m.geometry, g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) {
    const a = src.attributes[k]; if (!a) continue;
    const n = a.count, t = a.itemSize, out = new Float32Array(n * t);
    for (let i = 0; i < n; i++) for (let c = 0; c < t; c++) out[i * t + c] = a.getComponent(i, c);
    g.setAttribute(k, new THREE.BufferAttribute(out, t));
  }
  if (src.index) g.setIndex(Array.from(src.index.array));
  const mat = inv.clone().multiply(m.matrixWorld);
  const r = g.index ? g.toNonIndexed() : g;
  r.applyMatrix4(mat);
  if (mat.determinant() < 0) {   // miroir : on retourne les triangles
    for (const a of Object.values(r.attributes)) {
      const t = a.itemSize, x = a.array;
      for (let i = 0; i < a.count; i += 3) for (let c = 0; c < t; c++) { const k = (i + 1) * t + c, l = (i + 2) * t + c; [x[k], x[l]] = [x[l], x[k]]; }
    }
  }
  return r;
}

// fusion par matériau d'un équipement chargé (moins d'appels de dessin) ; creux = normales absentes, recalculées à arêtes vives
function fusionneModele(racine, creux) {
  racine.updateMatrixWorld(true);
  const inv = racine.matrixWorld.clone().invert(), parMat = new Map();
  racine.traverse(m => {
    if (!m.isMesh || m.isSkinnedMesh || Array.isArray(m.material)) return;
    let g = enFlottants(m, inv);
    if (creux || !g.attributes.normal) g = toCreasedNormals(g, 35 * RAD);
    const sig = Object.keys(g.attributes).sort().join(','), cle = m.material.uuid + '|' + sig;
    if (!parMat.has(cle)) parMat.set(cle, { mat: m.material, geos: [] });
    parMat.get(cle).geos.push(g);
  });
  const out = new THREE.Group();
  for (const { mat, geos } of parMat.values()) {
    const geo = mergeGeometries(geos); if (!geo) continue;
    if (mat.flatShading) { mat.flatShading = false; mat.needsUpdate = true; }
    // même ton que les autres machines du chantier : peinture ternie, poussière sombre (comme la Cubex, scene.js)
    if (!mat.userData.terni && mat.color) { mat.userData.terni = true; mat.color.multiplyScalar(0.5); if (mat.metalness < 0.5) mat.roughness = Math.min(1, Math.max(mat.roughness, 0.62)); }
    const r = new THREE.Mesh(geo, mat); r.castShadow = r.receiveShadow = true; out.add(r);
  }
  return out;
}

// ---------- éditeur ----------
export class Amenagement {
  constructor(ch, ctl, { camera, majOmbres, toast, enPartie = () => false }) {
    this.enPartie = enPartie;   // un autre mode que la visite libre ou « Aménager » est commencé
    this.ch = ch; this.ctl = ctl; this.cam = camera; this.majOmbres = majOmbres; this.toast = toast;
    this.actif = false; this.sel = null; this.prise = null;
    this.ray = new THREE.Raycaster(); this.ndc = new THREE.Vector2();
    this.sol = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.cadre = new THREE.Box3Helper(new THREE.Box3(), 0xf2c230); this.cadre.visible = false; this.cadre.renderOrder = 10;
    this.cadre.material.depthTest = false; this.cadre.material.transparent = true;
    ch.scene.add(this.cadre);
    this.modeles = new Map();   // fichier → Promise(objet fusionné à copier)
    this.ui();
    // le contrôleur demande d'abord à l'éditeur s'il prend le geste (glisser un équipement) ; sinon la vue tourne
    ctl.onSaisie = (x, y) => this.saisit(x, y);
    ctl.onGlisse = (x, y) => this.glisse(x, y);
    ctl.onLache = () => this.lache();
  }

  get liste() { return this.ch.equipements; }
  nom(id) { const e = this.liste.find(x => x.id === id); return e ? TYPE[e.type].nom : id; }
  presents(type) { return this.liste.filter(e => e.type === type && e.racine.visible && e.racine.parent); }
  // le chantier n'est plus celui du départ : équipement déplacé, tourné, rangé ou ajouté (pour une personne, la place choisie)
  modifie() {
    return !!this.attendus?.length || this.liste.some(({ racine: r, origine: o, ajoute, travailleur, choisie }) => {
      if (ajoute) return r.visible;
      if (!r.visible) return true;
      const { p, q } = travailleur && choisie || { p: r.position, q: r.quaternion };
      return Math.hypot(p.x - o.p.x, p.z - o.p.z) > 0.01 || q.angleTo(o.q) > 0.01;
    });
  }

  // ---------- interface ----------
  ui() {
    const $ = s => document.querySelector(s);
    this.panneau = $('#amenager'); this.zoneSel = $('#am-sel'); this.zoneCat = $('#am-catalogue');
    $('#am-gauche').onclick = () => this.tourne(15);
    $('#am-droite').onclick = () => this.tourne(-15);
    $('#am-devant').onclick = () => { if (this.sel) { this.poseDevant(this.sel); this.fin(); this.distances(this.sel); } };
    $('#am-retirer').onclick = () => this.retire(this.sel);
    this.flottant = $('#am-flottant'); this.flottant.onclick = () => this.retire(this.sel);
    $('#am-desel').onclick = () => this.choisit(null);
    $('#am-origine').onclick = () => this.demandeOrigine();
    addEventListener('keydown', e => {
      if (!this.actif || !this.sel || e.target.closest?.('input,textarea')) return;
      if (e.code === 'Delete' || e.code === 'Backspace') { e.preventDefault(); this.retire(this.sel); }
      else if (e.code === 'KeyR') this.tourne(e.shiftKey ? 15 : -15);
      else if (e.code === 'Escape') this.choisit(null);
    });
    this.majCatalogue();
  }

  ouvre() {
    this.actif = true; this.panneau.hidden = false; document.body.classList.add('amenager');
    for (const e of this.liste.filter(x => x.aPoser)) this.pose(e);   // arrivé pendant une partie : posé maintenant
    this.majCatalogue(); this.majZones();
    if (this.revenues) { this.revenues = false; this.toast('Le chantier d\'origine a changé : les compresseurs sont à 7 m au moins de la foreuse. Les compresseurs et le ruban ont repris leur place. Le reste de votre chantier est gardé.', 7000); }
  }
  ferme() { this.actif = false; this.panneau.hidden = true; this.flottant.hidden = true; document.body.classList.remove('amenager'); this.choisit(null); this.prise = null; this.majZones(); }

  // (v49) la zone de travail du RodBot au sol ne sert qu'à l'installer : visible seulement pendant l'aménagement
  // de la place de travail, cachée le reste du temps (visite libre, pilotage, arrosage). Le RodBot, lui, reste en place.
  majZones() {
    this.ch.scene.traverse(o => { if (o.name === 'RodBot_Axe_Fonctionnement') o.visible = this.actif; });
  }

  majCatalogue() {
    // la liste est refaite : le focus du clavier revient au même bouton (il repartait en haut de la page à chaque ajout)
    const z = this.zoneCat, a = document.activeElement, tenu = z.contains(a) ? a.dataset.k : null; z.replaceChildren();
    let cat = null;
    for (const t of CATALOGUE) {
      if (t.cat !== cat) { cat = t.cat; const h = document.createElement('h3'); h.textContent = cat; z.appendChild(h); }
      const n = this.presents(t.id).length, plein = n >= t.max, foreuse = t.cat === 'Foreuse';
      const ligne = document.createElement('div'); ligne.className = 'am-ligne' + (n ? ' present' : '');
      const nom = document.createElement('button'); nom.className = 'am-nom lien';
      nom.innerHTML = `<span></span><small>${n ? `Dans la scène${t.max > 1 ? ` : ${n} / ${t.max}` : ''}` : 'Rangé'}</small>`;
      nom.firstChild.textContent = fr(t.nom);
      nom.title = n ? 'Choisir cet équipement' : 'Pas dans la scène';
      nom.disabled = !n;
      nom.onclick = () => { const e = this.presents(t.id).at(-1); if (e) { this.choisit(e); this.toast(`${t.nom} : glissez-le au sol, ou « Devant moi ».`, 2600); } };
      const aj = document.createElement('button'); aj.className = 'sec am-ajout'; aj.textContent = 'Ajouter';
      aj.disabled = plein;
      aj.title = plein ? (foreuse ? t.note : `Maximum ${t.max} dans la scène`) : 'Ajouter devant vous';
      aj.onclick = () => this.ajoute(t.id);
      nom.dataset.k = 'nom ' + t.id; aj.dataset.k = 'ajout ' + t.id;
      ligne.append(nom, aj); z.appendChild(ligne);
      if (tenu === aj.dataset.k || tenu === nom.dataset.k) (tenu === aj.dataset.k && !aj.disabled || nom.disabled ? aj : nom).focus({ preventScroll: true });
    }
  }

  majSelection() {
    const e = this.sel, z = this.zoneSel;
    z.hidden = !e;
    if (!e) { this.cadre.visible = false; return; }
    z.querySelector('b').textContent = fr(TYPE[e.type].nom);
    this.majCadre();
  }
  // bouton « Supprimer de la scène » à côté de l'équipement : au-dessus du centre du haut de sa boîte, à chaque image
  majFlottant() {
    const f = this.flottant, b = this.cadre.box;
    if (!this.actif || !this.sel || !this.cadre.visible || b.isEmpty()) { f.hidden = true; return; }
    const p = new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2).project(this.cam);
    if (p.z > 1 || p.z < -1) { f.hidden = true; return; }
    f.hidden = false;
    const w = f.offsetWidth, h = f.offsetHeight, mx = this.panneau.getBoundingClientRect();
    let x = (p.x + 1) / 2 * innerWidth - w / 2, y = (1 - p.y) / 2 * innerHeight - h - 10;
    // reste à l'écran et hors du panneau
    // (v71) panneau à droite ou en bas : lu sur le panneau lui-même (un téléphone à l'horizontale l'a à droite, même étroit)
    const aDroite = mx.left > 60;
    const xmax = (aDroite ? mx.left : innerWidth) - w - 8, ymax = (aDroite ? innerHeight : mx.top) - h - 8;
    x = Math.max(8, Math.min(xmax, x)); y = Math.max(56, Math.min(ymax, y));
    // et hors de la manette tactile : sur téléphone il en couvrait le haut
    const j = document.querySelector('#manette')?.getBoundingClientRect();
    if (j?.width && x < j.right + 8 && x + w > j.left - 8 && y < j.bottom && y + h > j.top - 8) y = Math.max(56, j.top - h - 8);
    f.style.transform = `translate(${x}px, ${y}px)`;
  }
  majCadre() {
    if (!this.sel) return;
    boite(this.sel.racine, this.cadre.box).expandByScalar(0.03); this.cadre.visible = true;
  }

  // ---------- choisir ----------
  // équipement sous le pointeur (null sinon). La galerie ne masque pas : on choisit ce qu'on voit au centre du geste.
  vise(x, y) {
    this.ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); this.ray.setFromCamera(this.ndc, this.cam); this.ray.far = 30;
    const racines = new Map(this.liste.filter(e => e.racine.visible && e.racine.parent).map(e => [e.racine, e]));
    const h = this.ray.intersectObjects([...racines.keys()], true).find(i => { for (let v = i.object; v; v = v.parent) if (!v.visible) return false; return true; });
    if (!h) return null;
    for (let o = h.object; o; o = o.parent) if (racines.has(o)) return { e: racines.get(o), point: h.point };
    return null;
  }
  choisit(e) {
    const avant = this.sel; this.sel = e; this.majSelection();
    // rappel de sécurité quand on prend le chariot à marteau dans l'aménagement (le poids du marteau, chariot.js)
    if (e && e !== avant && e.type === 'chariot' && this.actif) this.toast('Marteau 6 po : 211 lb (95,7 kg). Ne jamais le déplacer à bras : toujours avec le chariot, chaîne attachée.', 4200);
  }

  // ---------- glisser au sol ----------
  pointSol(x, y) {
    this.ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); this.ray.setFromCamera(this.ndc, this.cam);
    return this.ray.ray.intersectPlane(this.sol, new THREE.Vector3());
  }
  saisit(x, y) {
    if (!this.actif && !this.seul) return false;
    const v = this.vise(x, y); if (!v) return false;
    // visite libre : seul l'équipement ouvert par son icône (chariot à marteau, chariot.js) se déplace
    if (!this.actif && v.e !== this.seul) return false;
    if (this.sel !== v.e) this.choisit(v.e);
    // plan horizontal à la hauteur du point touché : l'objet reste sous le doigt
    this.sol.constant = -Math.min(v.point.y, 1.2);
    const p = this.pointSol(x, y); if (!p) return false;
    const bx = boite(v.e.racine);
    this.prise = { e: v.e, dernier: p, boite: bx, depart: v.e.racine.position.clone(), bouge: false, t: 0 };
    return true;
  }
  glisse(x, y) {
    const P = this.prise; if (!P) return;
    const p = this.pointSol(x, y); if (!p) return;
    const d = p.clone().sub(P.dernier); d.y = 0;
    if (d.lengthSq() > 25) return;   // point à l'horizon : on ignore
    P.dernier.copy(p);
    const r = P.e.racine; r.position.add(d); P.boite.translate(d);
    const c = this.borne(P.boite); r.position.add(c); P.boite.translate(c);
    if (P.e.travailleur) this.ch.posture(r, r.userData.posture || 'debout');   // posé sur le relief du sol
    this.onBouge?.(P.e, d.add(c));
    P.bouge = true;
    this.cadre.box.copy(P.boite).expandByScalar(0.03);
    this.majBoyaux(P.e);   // les boyaux suivent la machine en temps réel
    const t = performance.now(); if (t - P.t > 250) { P.t = t; this.majOmbres(); }
  }
  lache() {
    const P = this.prise; this.prise = null; this.sol.constant = 0;
    if (P?.bouge) { this.fin(P.e); this.distances(P.e); }
  }

  // décalage qui ramène une boîte entre les parois et dans la longueur de la galerie
  borne(b) {
    const c = new THREE.Vector3(), B = BORNES;
    const fit = (mn, mx, lo, hi) => mx - mn > hi - lo ? (lo + hi) / 2 - (mn + mx) / 2 : mn < lo ? lo - mn : mx > hi ? hi - mx : 0;
    c.x = fit(b.min.x, b.max.x, B.xmin, B.xmax); c.z = fit(b.min.z, b.max.z, B.zmin, B.zmax);
    return c;
  }
  // remet l'équipement entre les parois après un changement
  recale(e) { const b = boite(e.racine), c = this.borne(b); e.racine.position.add(c); }

  tourne(deg) {
    const e = this.sel; if (!e) return;
    const r = e.racine, b = boite(r), c = b.getCenter(new THREE.Vector3()); c.y = r.position.y;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), deg * RAD);
    r.position.sub(c).applyQuaternion(q).add(c); r.quaternion.premultiply(q);
    r.updateMatrixWorld(true); this.recale(e); this.fin(e); this.distances(e, false);
  }

  // place d'une personne, d'un compresseur ou de la foreuse : la distance est mesurée et dite, avec sa règle. La barricade n'est
  // pas mesurée ici : question posée à François.
  distances(e, confirme = true) {
    if (!this.presents('cubex').length) return;
    const foreuse = e.type === 'cubex', gens = x => x.type === 'foreur' || x.type === 'aide', proche = L => L.reduce((a, b) => (b.d < a.d ? b : a), { d: Infinity }), autour = f => this.liste.filter(x => x.racine.visible && (foreuse || x === e) && f(x));
    const p = proche(autour(gens).map(x => ({ nom: TYPE[x.type].nom, d: ecartMat(this.ch, x.racine.position) }))), m = metres(p.d), regle = '(PRO-OP-ITH-004, point 15)';
    if (p.d < 1.5) { this.toast(`${p.nom} à ${m} m du mât : trop près. Quand une pièce bouge, personne à moins de 1,5 m, de tous les côtés ${regle}.`, 5600); return; }
    if (gens(e)) { if (confirme && p.d < Infinity) this.toast(`${p.nom} à ${m} m du mât : c'est correct. Il faut au moins 1,5 m quand une pièce bouge ${regle}.`, 3600); return; }
    // (v82) 7 m entre la foreuse et un compresseur : le standard nomme le surcompresseur, la procédure 007 le compresseur
    const c = proche(autour(x => TYPE[x.type].cat === 'Compresseurs').map(x => ({ type: x.type, nom: TYPE[x.type].nom, d: ecartForeuse(this.ch, x.racine) })));
    if (c.d === Infinity || (c.d >= 7 && (foreuse || !confirme))) return;
    const dit = `${c.nom} à ${metres(c.d, 7)} m de la foreuse`, source = c.type === 'surcompresseur' ? 'Standard de positionnement des équipements' : 'PRO-OP-ITH-007, point 6';
    this.toast(c.d < 7 ? `${dit} : trop près. Il faut au moins 7 m entre les deux (${source}).` : `${dit} : c'est correct. Il faut au moins 7 m (${source}).`, c.d < 7 ? 5600 : 3600);
  }

  // pose l'équipement au sol, devant le visiteur, à la première place libre (sans chevaucher un autre équipement)
  poseDevant(e) {
    const r = e.racine; r.updateMatrixWorld(true);
    const b = boite(r), c = b.getCenter(new THREE.Vector3()), t = b.getSize(new THREE.Vector3());
    const av = new THREE.Vector3(); this.cam.getWorldDirection(av); av.y = 0;
    if (av.lengthSq() < 1e-6) av.set(-1, 0, 0); av.normalize();
    const cote = new THREE.Vector3(-av.z, 0, av.x);
    const autres = [...this.liste.filter(x => x !== e && x.racine.visible && x.racine.parent).map(x => x.racine), ...this.fixes()].map(o => boite(o));
    const moi = new THREE.Vector3(this.cam.position.x, 0.5, this.cam.position.z);
    const d0 = Math.max(t.x, t.z) / 2 + 1.2;
    let choix = null;
    // devant d'abord, de plus en plus loin ; derrière le visiteur seulement si c'est plus près (2 m de pénalité)
    const ds = []; for (let k = 0; k <= 30; k++) ds.push(d0 + k * 0.5, -(d0 + k * 0.5));
    ds.sort((a, b) => (a < 0 ? 2 - a : a) - (b < 0 ? 2 - b : b));
    for (const d of ds) {
      if (choix) break;
      for (const l of [0, 1, -1, 2, -2]) {
        const cible = this.cam.position.clone().addScaledVector(av, d).addScaledVector(cote, l * 0.8);
        const bb = b.clone().translate(new THREE.Vector3(cible.x - c.x, 0, cible.z - c.z));
        bb.translate(this.borne(bb));
        const marge = bb.clone().expandByScalar(0.1);
        if (marge.containsPoint(moi) || autres.some(a => a.intersectsBox(marge))) continue;
        choix = bb; break;
      }
    }
    if (!choix) { const cible = this.cam.position.clone().addScaledVector(av, d0); choix = b.clone().translate(new THREE.Vector3(cible.x - c.x, 0, cible.z - c.z)); }
    const cc = choix.getCenter(new THREE.Vector3());
    r.position.x += cc.x - c.x; r.position.z += cc.z - c.z;
    r.updateMatrixWorld(true); this.recale(e);
  }

  // ---------- ajouter, retirer ----------
  async ajoute(type) {
    const t = TYPE[type];
    if (this.presents(type).length >= t.max) { this.toast(t.cat === 'Foreuse' ? t.note : `Maximum ${t.max} dans la scène.`); return; }
    // d'abord un équipement rangé du même type (il revient dans l'état où on l'a laissé)
    let e = this.liste.find(x => x.type === type && !x.racine.visible);
    if (e) e.racine.visible = true;
    else {
      if (this.charge) { this.toast('Un équipement se charge : attendez qu\'il soit posé.', 2600); return; }
      this.charge = true;
      try { e = await this.cree(type); } finally { this.charge = false; }
      if (!e) return;
      this.attendus = this.attendus?.filter(s => s.type !== type);
      // (v81) une partie est commencée pendant le chargement : rien n'apparaît devant le joueur, il sera posé au retour dans « Aménager »
      if (this.enPartie?.()) { e.aPoser = true; e.racine.visible = false; this.fin(e); return; }
    }
    this.pose(e);
  }

  pose(e) {
    const t = TYPE[e.type]; e.aPoser = false; e.racine.visible = true;
    this.poseDevant(e);
    // « Terminer » touché pendant le chargement : l'équipement est posé, sans rester choisi (cadre jaune) hors du panneau
    this.fin(e); if (this.actif) this.choisit(e); this.majCatalogue();
    this.toast(`${t.nom} ajouté devant vous.${this.actif ? ' Glissez-le pour le placer.' : ''}`, 2800);
    this.distances(e, false);
  }

  async cree(type) {
    const t = TYPE[type], ch = this.ch;
    let objet;
    if (t.fichier) {
      if (!this.modeles.has(t.fichier)) {
        this.toast(`Chargement : ${t.nom}…`, 6000);
        this.modeles.set(t.fichier, ch.charge(t.fichier).then(g => {
          const m = fusionneModele(g.scene, t.creux);
          // pivot au bas-centre, posé sur le sol
          const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3());
          m.position.set(-c.x, -b.min.y, -c.z);
          // le plus long côté le long de la galerie (x), comme les autres machines
          const dim = b.getSize(new THREE.Vector3()), p = new THREE.Group(), q = new THREE.Group(); q.add(m); p.add(q);
          // tracé au sol de l'axe de fonctionnement, dans le repère du modèle (il suit la machine)
          if (t.axe) { const a = axeRodbot(t.axe); a.position.add(m.position).setY(0); q.add(a); }
          if (dim.z > dim.x) q.rotation.y = Math.PI / 2;
          return p;
        }).catch(err => { console.error(err); this.modeles.delete(t.fichier); return null; }));
      }
      const m = await this.modeles.get(t.fichier);
      if (!m) { this.toast(`${t.nom} : chargement impossible.`); return null; }
      objet = m.clone();
      objet.traverse(o => { if (o.name === 'RodBot_Axe_Fonctionnement') o.visible = this.actif; });
    } else if (t.copie) {
      // copie d'un équipement d'origine (géométries et matériaux partagés), remise à l'identité
      const src = this.liste.find(x => x.type === type && !x.ajoute);
      if (!src) return null;
      objet = src.racine.clone(); objet.position.copy(src.origine.p); objet.quaternion.copy(src.origine.q);
    } else return null;
    const g = new THREE.Group(); g.name = 'Equipement_' + type; g.userData.equipement = type; g.add(objet);
    ch.scene.add(g);
    accelerePointage([g]);   // (v68) une copie ne garde pas le pointage par blocs de son modèle : il est reposé ici
    repareNormales(g);       // (v71) un modèle chargé en cours de jeu passe le même contrôle que la scène (normales.js)
    const n = this.liste.filter(x => x.type === type).length;
    const e = { id: `${type}#${n}`, type, racine: g, corps: g, ajoute: true, origine: { p: new THREE.Vector3(), q: new THREE.Quaternion() } };
    if (t.solide) { e.solide = new Solide().calcule(g, 0.05); ch.solides.push(e.solide); }
    this.liste.push(e);
    this.majOmbres();
    return e;
  }

  retire(e) {
    if (!e) return;
    const t = TYPE[e.type];
    if (['cubex', 'foreur', 'aide', 'rack'].includes(e.type) && (this.ch.animCubex?.enCours() || this.ch.repliCubex?.enCours())) { this.toast('Manœuvre en cours : attendez qu\'elle finisse.'); return; }
    e.racine.visible = false;
    if (this.sel === e) this.choisit(null);
    this.fin(e); this.majCatalogue();
    this.toast(`${t.nom} retiré de la scène (gardé au catalogue).`, 2400);
  }

  // après un changement : collisions, pose de départ des acteurs, repère du mât, ombres, sauvegarde
  fin(e) {
    const ch = this.ch;
    for (const x of e ? [e] : this.liste) {
      const r = x.racine; r.updateMatrixWorld(true);
      if (x.solide) { if (r.visible) x.solide.remet(); else x.solide.vide(); }   // l'emprise suit la machine (repère)
      if (x.travailleur && r.visible) ch.posture(r, r.userData.posture || 'debout');   // posé sur le relief du sol
      // travailleur : sa nouvelle place devient celle que les modes du jeu remettent (restaure) ; la place choisie par
      // le joueur est celle qu'on garde (pas celle où une manœuvre l'a laissé)
      const ei = ch.etatInitial.get(r); if (ei) { ei.p.copy(r.position); ei.q.copy(r.quaternion); ei.v = r.visible; }
      if (x.travailleur && (x === e || !e)) x.choisie = { p: r.position.clone(), q: r.quaternion.clone() };
      if (x.type === 'cubex') {
        if (ch.mat0) ch.mat.copy(ch.mat0).applyMatrix4(r.matrixWorld);
        // ce qui suit le mât hors de l'enveloppe (tête rouge, boyaux du mât) disparaît et revient avec la foreuse
        for (const o of [ch.suitChariot, ch.suitMat, ch.scene.getObjectByName('Cubex_Boyaux_Simules')]) if (o) o.visible = r.visible;
        // le foreur suit sa console quand la foreuse est déplacée ou tournée
        const f = this.liste.find(y => y.type === 'foreur'), P = ch.prisesConsole?.();
        if (e === x && f?.racine.visible && P && P.g.clone().add(P.d).multiplyScalar(0.5).setY(0).distanceTo(f.racine.position.clone().setY(0)) > 1.0) {
          ch.placeForeur(); const fi = ch.etatInitial.get(f.racine); if (fi) { fi.p.copy(f.racine.position); fi.q.copy(f.racine.quaternion); }
          f.choisie = { p: f.racine.position.clone(), q: f.racine.quaternion.clone() };
        }
      }
    }
    this.majBoyaux(e);
    if (this.sel) this.majCadre();
    this.majOmbres(); this.sauve(); this.onFin?.();
  }

  // Boyaux au sol branchés sur les machines déplacées (e = équipement changé ; sans e : toutes les lignes).
  // Machine retirée : la ligne est débranchée et rangée avec elle (cachée). Le joint et les raccords gardent leur nouvelle
  // place comme pose de départ des modes du jeu (restaure).
  majBoyaux(e) {
    const ch = this.ch; if (!ch.boyauxSol) return;
    const orig = id => this.liste.find(x => x.id === id);
    for (const L of ch.boyauxSol) {
      const ids = LIGNES[L.l.id]; if (!ids) continue;
      if (e && !ids.includes(e.id)) continue;
      const m = ids.map(id => { const x = id && orig(id); if (!x) return { M: new THREE.Matrix4(), v: true }; x.racine.updateMatrixWorld(true); return { M: x.racine.matrixWorld, v: x.racine.visible }; });
      L.grp.visible = m[0].v && m[1].v;
      if (L.enroule) L.enroule.visible = !L.grp.visible;   // foreuse rangée : le câble reste enroulé à son crochet
      if (!L.grp.visible) continue;
      if (L.pose) { L.pose(m[0].M, m[1].M); continue; }
      poseLigne(L, m[0].M, m[1].M);
      L.grp.traverse(o => { const ei = ch.etatInitial.get(o); if (ei) { ei.p.copy(o.position); ei.q.copy(o.quaternion); } });
    }
  }

  // ---------- sauvegarde dans ce navigateur ----------
  etat() {
    const arr = v => v.toArray().map(n => Math.round(n * 1e4) / 1e4);
    const o = { places: PLACES, e: {}, a: [] };
    for (const e of this.liste) {
      const c = e.travailleur && e.choisie ? e.choisie : { p: e.racine.position, q: e.racine.quaternion };
      const s = { p: arr(c.p), q: arr(c.q), v: e.racine.visible, ...(e.aPoser && { aPoser: true }) };
      if (e.ajoute) o.a.push({ type: e.type, ...s }); else o.e[e.id] = s;
    }
    if (this.attendus) o.a.push(...this.attendus);   // pas encore chargés, ou modèle qui n'est pas arrivé
    return o;
  }
  sauve() { try { localStorage.setItem(CLE, JSON.stringify(this.etat())); } catch (_) { /* stockage indisponible */ } }

  // au démarrage : remet l'aménagement gardé
  async restaure() {
    let o = null; try { o = JSON.parse(localStorage.getItem(CLE) || 'null'); } catch (_) { o = null; }
    if (!o) return;
    // (v82) gardé avant que les places d'origine changent : les compresseurs, le ruban et ce qui l'entoure prennent leur nouvelle
    // place ; ce que la personne a ajouté ou mis ailleurs y reste, une copie du bidon aussi (sa place part de celui d'origine)
    const vieux = o.places !== PLACES, neuve = e => vieux && REPLACES.includes(e.id);
    const applique = (e, s) => {
      e.racine.visible = s.v !== false; if (neuve(e)) return;
      e.racine.position.fromArray(s.p); e.racine.quaternion.fromArray(s.q);
      if (vieux && s.type === 'bidon') e.racine.position.sub(new THREE.Vector3(BIDON, 0, 0).applyQuaternion(e.racine.quaternion));
    };
    for (const e of this.liste) if (!e.ajoute && o.e?.[e.id]) applique(e, o.e[e.id]);
    this.revenues = this.liste.some(e => { const s = o.e?.[e.id]; return s && neuve(e) && (Math.hypot(...s.p) > 0.01 || Math.abs(s.q[3]) < 0.9999); });   // dit au prochain « Aménager »
    // équipement ajouté puis retiré (v === false) : rien à recharger. (v81) Modèle qui n'arrive pas (réseau coupé) : l'équipement
    // reste dans la place gardée, et il revient à un prochain démarrage ; il en sortait pour de bon.
    // (v82) Arrivé en pleine partie, puis jeu fermé (aPoser) : il attend toujours, caché, le prochain « Aménager » ; il était oublié.
    this.attendus = (o.a || []).filter(s => TYPE[s.type] && (s.v !== false || s.aPoser));
    for (const s of [...this.attendus]) {
      const e = await this.cree(s.type); if (e) { applique(e, s); e.aPoser = !!s.aPoser; this.attendus.splice(this.attendus.indexOf(s), 1); }
    }
    if (vieux) for (const e of this.liste) if (e.racine.visible && !neuve(e)) this.degage(e);
    this.fin(); this.majCatalogue();
  }
  // Un équipement ou une personne là où un compresseur, le ruban, le conteneur, les barils ou le coffre viennent d'arriver : glissé
  // le long de la galerie jusqu'à la première place libre, jamais sur le visiteur (sa place de départ).
  degage(e) {
    const B = o => boite(o).expandByScalar(-0.02), r = e.racine, b = e.travailleur ? new THREE.Box3().setFromCenterAndSize(r.position.clone().setY(1), new THREE.Vector3(0.5, 1.8, 0.5)) : B(r);
    const neufs = [...this.liste.filter(x => x !== e && REPLACES.includes(x.id)).map(x => x.racine), ...this.fixes()].filter(o => o.visible).map(B); if (!neufs.some(n => n.intersectsBox(b))) return;
    const tous = [...neufs, ...this.liste.filter(x => x !== e && !REPLACES.includes(x.id) && x.racine.visible).map(x => B(x.racine))].map(n => n.clone().expandByScalar(0.15));   // sans les frôler
    const [X, Z] = this.ch.depart || []; if (X) tous.push(new THREE.Box3(new THREE.Vector3(X - 0.9, 0, Z - 0.9), new THREE.Vector3(X + 0.9, 2, Z + 0.9)));
    for (let k = 1; k < 300; k++) {
      const c = b.clone().translate(new THREE.Vector3((k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.25, 0, 0));
      if (c.min.x > BORNES.xmin && c.max.x < BORNES.xmax && !tous.some(n => n.intersectsBox(c))) { r.position.x += c.min.x - b.min.x; return; }
    }
  }
  // le conteneur, les barils et le coffre restent où ils sont : rien ne se pose dedans
  fixes() { return ['conteneurRouge', 'paletteBarils', 'coffreITH'].map(k => this.ch[k]).filter(Boolean); }

  /** La place est celle du départ : rien d'ajouté, de retiré, de déplacé ni de tourné par le joueur. */
  dOrigine() {
    return !this.attendus?.length && this.liste.every(e => {
      if (e.ajoute) return !e.racine.visible && !e.aPoser;                // ajouté puis retiré : rien à perdre
      if (!e.racine.visible) return false;
      // travailleur : la place choisie par le joueur, pas celle où une manœuvre l'a laissé
      const c = e.travailleur ? e.choisie || e.origine : { p: e.racine.position, q: e.racine.quaternion };
      return Math.hypot(c.p.x - e.origine.p.x, c.p.z - e.origine.p.z) < 0.02 && c.q.angleTo(e.origine.q) < 0.02;
    });
  }

  // (v82) une place de travail aménagée partait d'un seul toucher, sans retour : on demande d'abord
  demandeOrigine() {
    if (!this.dOrigine()) {
      const c = (this.confirme ??= creeConfirmation())('origine');
      if (c === 'avertir') this.toast('Tout ce que vous avez ajouté, retiré ou déplacé sera oublié. Touchez encore « Remettre le chantier d\'origine » pour le faire.', 8000);
      if (c !== 'oui') return;
    }
    this.origine();
  }

  // remet le chantier d'origine : chaque équipement à sa place de départ, les équipements ajoutés rangés
  origine() {
    this.attendus = [];
    for (const e of this.liste.filter(x => x.ajoute)) {
      e.racine.removeFromParent(); this.liste.splice(this.liste.indexOf(e), 1);
      // son emprise sort de la liste des obstacles (elle y restait, vide, à chaque remise à l'origine)
      const k = this.ch.solides.indexOf(e.solide); if (k >= 0) this.ch.solides.splice(k, 1);
    }
    for (const e of this.liste) { e.racine.position.copy(e.origine.p); e.racine.quaternion.copy(e.origine.q); e.racine.visible = true; }
    this.choisit(null); this.fin(); this.majCatalogue();
    this.toast('Chantier d\'origine remis.', 2200);
  }
}
