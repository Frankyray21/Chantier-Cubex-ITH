// calculs-gardes.js (v77) : les calculs du lancement que la réserve garde d'une visite à l'autre (js/reserve.js).
//
// Trois calculs refaits à chaque lancement donnaient toujours le même résultat : l'usure de la Cubex (arêtes et hauteur
// de ses 2,5 millions de sommets), la galerie (roc, treillis, boulons) et la mise en place des boyaux du mât. Chacun est
// maintenant : entrées → clé → résultat relu de la réserve, sinon calculé comme avant puis gardé.
//   - La clé porte l'empreinte de TOUTES les entrées du calcul, nombre par nombre, celle du code du jeu et celle de
//     l'arithmétique du navigateur : un résultat n'est relu que pour un calcul qui aurait donné exactement le même.
//   - Un résultat relu est contrôlé (forme, tailles) avant de servir ; s'il ne convient pas, on calcule.
//   - Sans réserve (première visite, navigateur sans service worker, espace plein), on calcule : rien d'autre ne change.
// reserve : la réserve, une promesse de réserve, ou null.
import * as THREE from '../vendor/three.module.min.js';
import { Hacheur } from './reserve.js';
import { usureCubex, cuireUsure, libereTamponsUsure } from './p3d/viewer/usure.js';
import { calculeGalerie, entreesGalerie, galerieValide, monteGalerie } from './galerie.js';

/**
 * Le résultat d'un calcul : relu de la réserve s'il y est (et s'il passe le contrôle), sinon calculé puis gardé.
 * entrees : tout ce dont le résultat dépend (nombres, textes, tableaux typés, listes) ; calcule() → résultat fait de
 * tableaux typés, nombres et listes ; valide(résultat relu) → booléen. Promesse du résultat.
 */
export async function garde(reserve, nom, entrees, calcule, valide = null) {
  const r = await reserve, cle = r ? r.cle(nom, entrees) : null;
  if (cle) {
    await r.lis([cle]);
    const v = r.prend(cle);
    if (v !== undefined) { if (!valide || valide(v)) return v; r.refuse(cle); }
  }
  const v = calcule();
  if (cle) r.note(cle, v);
  return v;
}

// ------------------------------------------------------------------------------------------------------------- usure
// Empreinte des entrées d'une cuisson (cuireUsure(g, m4, solY, haut)) : sommets, normales, présence d'un index (la
// cuisson n'en lit pas le contenu), matrice vers le repère de référence, hauteur du sol, hauteur imposée.
function empreinteCuisson({ g, m4, solY, haut }) {
  const P = g.attributes.position, N = g.attributes.normal;
  if (!P || P.isInterleavedBufferAttribute || N?.isInterleavedBufferAttribute) throw new TypeError('attribut entrelacé');
  return new Hacheur().ajoute([P.count, P.itemSize, P.normalized, P.array, N ? [N.itemSize, N.normalized, N.array] : null, !!g.index, m4.elements, solY, haut ?? null]).fin();
}

/**
 * usureCubex(racine, opts), les cuissons gardées d'une visite à l'autre : même parcours, mêmes matériaux, mêmes
 * attributs aUsure. Les cuissons d'un appel font un seul résultat (tous les aUsure bout à bout), rangé dans l'ordre des
 * empreintes de leurs entrées : la clé ne dépend pas de l'ordre des maillages dans la scène, et chaque cuisson ne
 * dépend que de ses propres entrées. Promesse du nombre de maillages traités, comme usureCubex.
 */
export async function usureGardee(reserve, racine, opts = {}) {
  const taches = [];
  // les cuissons sont notées au passage et faites (ou relues) juste après ; la géométrie est marquée tout de suite,
  // comme le fait cuireUsure, pour qu'une géométrie partagée ne soit cuite qu'une fois, par son premier maillage
  const nb = usureCubex(racine, { ...opts, cuit: (g, m4, solY, haut) => { g.userData.usure = true; taches.push({ g, m4: m4.clone(), solY, haut }); } });
  if (!taches.length) return nb;
  const cuisTout = () => { for (const t of taches) cuireUsure(t.g, t.m4, t.solY, t.haut); libereTamponsUsure(); };
  const r = await reserve;
  let cle = null, rang = null, total = 0;
  if (r) {
    try {
      for (const t of taches) { t.e = empreinteCuisson(t); t.n = t.g.attributes.position.count; total += t.n; }
      rang = taches.slice().sort((a, b) => (a.e < b.e ? -1 : a.e > b.e ? 1 : a.n - b.n));
      cle = r.cle('usure', [rang.length, total, rang.map(t => t.e)]);
    } catch (_) { cle = null; }
  }
  if (cle) {
    await r.lis([cle]);
    const v = r.prend(cle);
    if (v !== undefined) {
      if (v && v.n === total && v.u instanceof Uint16Array && v.u.length === total * 4) {
        let o = 0;
        for (const t of rang) { t.g.setAttribute('aUsure', new THREE.BufferAttribute(v.u.slice(o, o + t.n * 4), 4, true)); o += t.n * 4; }   // (déjà marquées au passage)
        return nb;
      }
      r.refuse(cle);
    }
  }
  cuisTout();
  if (cle) {
    const u = new Uint16Array(total * 4); let o = 0, bon = true;
    for (const t of rang) { const a = t.g.attributes.aUsure?.array; if (!(a instanceof Uint16Array) || a.length !== t.n * 4) { bon = false; break; } u.set(a, o); o += a.length; }
    if (bon) r.note(cle, { n: total, u });
  }
  return nb;
}

// ----------------------------------------------------------------------------------------------------------- galerie
/** construitGalerie(opts), le calcul gardé d'une visite à l'autre. Promesse de { groupe, roc, treillis, plaques, ecrous, nbBoulons }. */
export async function galerieGardee(reserve, opts) {
  return monteGalerie(await garde(reserve, 'galerie', entreesGalerie(opts), () => calculeGalerie(opts), galerieValide));
}

// ------------------------------------------------------------------------------------------------------------ boyaux
/**
 * sys.stabilise(s), la pose gardée d'une visite à l'autre (sys : SystemeBoyaux de js/boyaux.js). Promesse de true si la
 * pose a été relue, false si elle a été calculée.
 */
export async function poseGardee(reserve, sys, s) {
  const r = await reserve, cle = r ? r.cle('boyaux', sys.entrees(s)) : null;
  if (cle) {
    await r.lis([cle]);
    const v = r.prend(cle);
    if (v !== undefined) { if (sys.reprend(v)) return true; r.refuse(cle); }
  }
  sys.stabilise(s);
  if (cle) r.note(cle, sys.pose());
  return false;
}
