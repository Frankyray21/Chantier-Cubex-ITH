// Usure normale d'une foreuse en service sous terre (Cubex MRI 5200) : prépare les maillages (arêtes
// vives convexes, hauteur au-dessus du sol au repos) et remplace leurs matériaux par des variantes usées
// (shader : usure-shader.js, injecté par materials.js). Rien n'est ajouté ni retiré : seulement l'aspect.
//
// usureCubex(racine, { solY, profils, ton }) :
//   racine : l'objet à user (la Cubex entière ou un sous-assemblage déjà en place) ;
//   solY   : hauteur du sol dans le repère de reference (par défaut le bas de la boîte de racine) ;
//   reference : objet dont le repère sert à mesurer les hauteurs (par défaut racine) ;
//   ton    : assombrit les dépôts (boue, poussière) pour un éclairage de mine baissé (jeu : 0,6) ;
//   feuilles : profils par assemblage d'un autre modèle, { P05: { graisse: 0.8, frotte: 1 } } ;
//   neuve  : machine neuve et un peu sale (peinture intacte, ni éclats ni rouille ; simulateur DU).
// Un objet peut fixer sa hauteur d'usure (userData.hautUsure, m) : pièces instanciées en hauteur.
import * as THREE from 'three';
import { withFinish } from './materials.js';

const BORD_MAX = 2;   // m : plage de la distance aux arêtes (entiers 16 bits)
const HAUT_MAX = 8;   // m : plage de la hauteur

// Feuilles du manuel où la graisse et l'huile abondent (mât, tables, chariot, tête ; moteurs de chenille).
const GRAISSE = { F14: 0.75, F15: 0.9, F16: 0.9, F17: 0.7, F18: 0.85, F07: 0.55, F05: 0.25, F06: 0.2 };
// Chenilles : les maillons frottent sur le roc, arêtes polies au lieu d'écaillées.
const FROTTE = { F05: 1, F06: 1 };

/** Arêtes vives convexes et hauteur, en attribut aUsure (Uint16 normalisés), pour une géométrie non indexée. */
export function cuireUsure(geo, versRef = null, solY = 0, hautFixe = null) {
  if (geo.index) return cuireHauteur(geo, versRef, solY, hautFixe);
  const P = geo.attributes.position, N = geo.attributes.normal;
  const p = P.array, n = N ? N.array : null;
  const nv = P.count, nt = nv / 3;
  // Sommets soudés par position (0,2 mm), puis arêtes par paire de sommets soudés.
  const ids = new Uint32Array(nv), map = new Map();
  for (let v = 0; v < nv; v++) {
    const o = v * 3;
    const k = (Math.round(p[o] * 5e3) + 32768) * 4294967296 + (Math.round(p[o + 1] * 5e3) + 32768) * 65536 + (Math.round(p[o + 2] * 5e3) + 32768);
    let id = map.get(k);
    if (id === undefined) map.set(k, (id = map.size));
    ids[v] = id;
  }
  const aretes = new Map();   // clé → liste de (t * 3 + k), k = arête opposée au sommet k
  const cle = (a, b) => (a < b ? a * 67108864 + b : b * 67108864 + a);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const a = ids[t * 3 + (k + 1) % 3], b = ids[t * 3 + (k + 2) % 3];
    if (a === b) continue;
    const c = cle(a, b);
    const l = aretes.get(c);
    if (l) l.push(t * 3 + k); else aretes.set(c, [t * 3 + k]);
  }
  const out = new Uint16Array(nv * 4);
  const fn = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Vector3();
  const nrm = (v, dst) => (n ? dst.set(n[v * 3], n[v * 3 + 1], n[v * 3 + 2]) : dst.copy(fn));
  const na = new THREE.Vector3(), nb = new THREE.Vector3();
  for (let t = 0; t < nt; t++) {
    const o = t * 9;
    e1.set(p[o + 3] - p[o], p[o + 4] - p[o + 1], p[o + 5] - p[o + 2]);
    e2.set(p[o + 6] - p[o], p[o + 7] - p[o + 1], p[o + 8] - p[o + 2]);
    fn.crossVectors(e1, e2);
    const aire2 = fn.length();
    if (aire2 > 0) fn.multiplyScalar(1 / aire2);
    for (let k = 0; k < 3; k++) {
      const va = t * 3 + (k + 1) % 3, vb = t * 3 + (k + 2) % 3;
      const lab = Math.hypot(p[vb * 3] - p[va * 3], p[vb * 3 + 1] - p[va * 3 + 1], p[vb * 3 + 2] - p[va * 3 + 2]);
      const h = lab > 0 ? aire2 / lab : 0;   // hauteur du sommet k au-dessus de l'arête k
      const l = aretes.get(cle(ids[va], ids[vb])) || [];
      let convexe = l.length <= 1;           // bord libre (tôle) : compte comme une arête vive
      for (const u3 of l) {
        const u = (u3 / 3) | 0;
        if (u === t) continue;
        // Normales des deux triangles aux mêmes sommets : continues = surface lisse, pas une arête.
        let lisse = true;
        for (const vv of [va, vb]) {
          for (let j = 0; j < 3; j++) if (ids[u * 3 + j] === ids[vv]) {
            nrm(vv, na); nrm(u * 3 + j, nb);
            if (na.dot(nb) < 0.97) lisse = false;
          }
        }
        if (lisse) continue;
        const wk = u * 3 + (u3 % 3);   // sommet du voisin opposé à l'arête
        w.set(p[wk * 3] - p[va * 3], p[wk * 3 + 1] - p[va * 3 + 1], p[wk * 3 + 2] - p[va * 3 + 2]);
        if (w.dot(fn) < -1e-5 * (lab + 1e-3)) convexe = true;
      }
      for (let j = 0; j < 3; j++) {
        const d = convexe ? (j === k ? h : 0) : BORD_MAX;
        out[(t * 3 + j) * 4 + k] = Math.round(Math.min(d / BORD_MAX, 1) * 65535);
      }
    }
  }
  for (let v = 0; v < nv; v++) {
    let y;
    if (hautFixe != null) y = hautFixe;
    else {
      q.set(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]);
      if (versRef) q.applyMatrix4(versRef);
      y = q.y - solY;
    }
    out[v * 4 + 3] = Math.round(THREE.MathUtils.clamp(y / HAUT_MAX, 0, 1) * 65535);
  }
  geo.setAttribute('aUsure', new THREE.BufferAttribute(out, 4, true));
  geo.userData.usure = true;
  return geo;
}

/** Géométrie indexée gardée telle quelle (caoutchouc, boyaux repris par la simulation) : hauteur seulement, pas d'arêtes. */
function cuireHauteur(geo, versRef, solY, hautFixe) {
  const P = geo.attributes.position, out = new Uint16Array(P.count * 4).fill(65535), q = new THREE.Vector3();
  for (let v = 0; v < P.count; v++) {
    let y = hautFixe;
    if (y == null) { q.fromBufferAttribute(P, v); if (versRef) q.applyMatrix4(versRef); y = q.y - solY; }
    out[v * 4 + 3] = Math.round(THREE.MathUtils.clamp(y / HAUT_MAX, 0, 1) * 65535);
  }
  geo.setAttribute('aUsure', new THREE.BufferAttribute(out, 4, true));
  geo.userData.usure = true;
  return geo;
}

// Type d'usure d'un matériau : 0 peinture, 1 acier nu, 2 caoutchouc / plastique ; null = laissé tel quel.
const CAOU = /^(rubber|hose|plastic|cream|urethane|braid|caoutchouc|spirale|spiralenoire|plastique)/i;
function typeDe(m) {
  if (!(m.isMeshStandardMaterial) || m.map || m.transparent || m.wireframe) return null;
  if (m.emissive && m.emissiveIntensity > 0 && m.emissive.getHex() !== 0) return null;
  const f = m.userData.fin;
  if (CAOU.test(m.name) || f === 'rubber' || f === 'plastic') return 2;
  if (m.metalness >= 0.5) return 1;
  return 0;
}

const variantes = new Map();
/** Variante usée (mise en cache) d'un matériau, pour un profil donné. */
function variante(base, type, graisse, frot, ton, neuve = false) {
  const cle = `${base.uuid}|${graisse}|${frot}|${ton}|${neuve ? 'n' : ''}`;
  let v = variantes.get(cle);
  if (v) return v;
  v = base.clone();
  v.name = base.name;
  const f = base.userData.fin;
  const preset = typeof f === 'string' ? f : type === 1 ? 'machined' : type === 2 ? 'rubber' : 'paint';
  const reglages = typeof f === 'object' && f ? { ...f } : {};
  reglages.usure = { v: [type + (neuve ? 4 : 0), graisse, frot, ton] };
  withFinish(v, preset, reglages);
  v.userData.usee = true;
  variantes.set(cle, v);
  return v;
}

/** Feuille du manuel (F05, F14…) dont fait partie un objet. */
function feuille(o, arret, extra = null) {
  for (let p = o; p && p !== arret?.parent; p = p.parent) {
    const id = p.userData.assemblyId || (p.userData.isAssembly ? p.name : null);
    if (id && (id in GRAISSE || id in FROTTE || (extra && id in extra))) return id;
  }
  return null;
}

/**
 * Use un objet (et ses enfants) : cuisson des attributs et matériaux usés.
 * Retourne le nombre de maillages traités.
 */
export function usureCubex(racine, opts = {}) {
  const ref = opts.reference || racine;
  ref.updateMatrixWorld(true);
  racine.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(ref.matrixWorld).invert();
  let solY = opts.solY;
  if (solY == null) {
    const b = new THREE.Box3().setFromObject(ref);
    solY = b.min.clone().applyMatrix4(inv).y;
    // boîte monde → repère ref : le bas de la boîte suffit (ref non tourné en pratique)
  }
  const ton = opts.ton ?? 1;
  let nb = 0;
  const m4 = new THREE.Matrix4();
  racine.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.userData.isEdges) return;
    const mats = [].concat(o.material);
    const types = mats.map((m) => (m.userData?.usee ? -1 : typeDe(m)));
    if (types.every((t) => t == null || t === -1)) return;
    let g = o.geometry;
    const fe = feuille(o, racine, opts.feuilles) || opts.feuille || null;
    const prof = opts.feuilles?.[fe];
    if (!g.userData.usure) {
      // Arêtes : il faut des triangles à sommets propres ; le caoutchouc garde sa géométrie indexée.
      if (g.index && !types.includes(2)) { g = g.toNonIndexed(); o.geometry = g; }
      m4.multiplyMatrices(inv, o.matrixWorld);
      // Maillons de chenille (instanciés ou F06) : boue sur tout le tour, même au brin du haut.
      cuireUsure(g, m4, solY, o.userData.hautUsure ?? (o.isInstancedMesh || fe === 'F06' ? 0.08 : null));
    }
    const graisse = (opts.graisse ?? prof?.graisse ?? (fe ? GRAISSE[fe] : 0.12)) || 0.12;
    const frot = prof?.frotte ?? (fe && FROTTE[fe] ? 1 : 0);
    const nouveaux = mats.map((m, i) => (types[i] == null || types[i] === -1 ? m : variante(m, types[i], graisse, frot, ton, !!opts.neuve)));
    o.material = Array.isArray(o.material) ? nouveaux : nouveaux[0];
    if (o.userData.baseMaterial) o.userData.baseMaterial = o.material;
    nb++;
  });
  return nb;
}
